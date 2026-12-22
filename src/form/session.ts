import { openFormLink, type FormLink } from "../bridge/channel";
import type { Command, FieldView, Snapshot, StageView } from "../bridge/protocol";
import { ConditionError } from "../core/conditions";
import { findStage } from "../core/config";
import {
  backIndex,
  currentKey,
  nextStageKey,
  parsePath,
  pathAhead,
  planMove,
  stageFields,
  type FieldState,
  type Move,
  type Position,
} from "../core/bpf";
import type { BPFConfig, ReadField, StageConfig } from "../core/types";
import { getAttribute, inputType, isLocked, label, options, pickLookup, readFieldValue, readWireValue, writeWireValue } from "./fields";
import { inactiveStateFor } from "./status";
import type { PanelWidth } from "./width";

const FORM_CREATE = 1;
const FORM_READ_ONLY = 3;
const FORM_INACTIVE = 4;

const POLL_MS = 500;
const PING_MS = 2000;

function messageOf(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : String(error);
}

/** Runs the BPF for one load of one form, and serves its panel. */
export class FormSession {
  private readonly link: FormLink;
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private readonly refresh = () => this.publish();
  private readonly onSave = () => this.stampFirstStage();
  private readonly watched: { removeOnChange(handler: () => void): void }[] = [];
  private readonly fieldErrors = new Map<string, string>();
  private readonly read: ReadField = (column) => readFieldValue(this.form, column);

  private lastSent = "";
  private lastSnapshot: Snapshot | null = null;
  private message: string | null = null;
  private attempted = false;
  private busy = false;
  /** Set after Finish deactivates the record, until the form reloads. */
  private deactivated = false;
  private statusProblem: string | null = null;
  private restoreSubmitModes: (() => void) | null = null;

  constructor(
    session: string,
    private readonly form: Xrm.FormContext,
    private readonly config: BPFConfig | null,
    private readonly configProblems: string[],
    columns: string[],
    private readonly debug: boolean,
    private readonly width: PanelWidth,
  ) {
    this.link = openFormLink(session);
    this.link.onMessage = (message) => {
      if (message.type === "hello") this.publish(true);
      else if (message.type === "layout") width.show(message.stageOpen);
      else if (message.type === "width") width.measured(message.width);
      else void this.run(message.command);
    };
    for (const column of columns) {
      const attribute = getAttribute(form, column);
      attribute?.addOnChange(this.refresh);
      if (attribute) this.watched.push(attribute);
    }
    form.data.entity.addOnSave(this.onSave);
    // Catches what raises no event: values set by other scripts, locked fields, saves, business rules.
    this.timers.push(setInterval(() => this.publish(), POLL_MS));
    this.timers.push(setInterval(() => this.link.send({ type: "ping" }), PING_MS));
    if (config?.finish?.deactivate) void this.checkStatusReason();
    this.publish(true);
  }

  dispose(): void {
    this.timers.forEach(clearInterval);
    this.width.dispose();
    this.watched.forEach((a) => a.removeOnChange(this.refresh));
    this.form.data.entity.removeOnSave(this.onSave);
    this.link.send({ type: "closed" });
    this.link.close();
  }

  // --- What the panel shows ---

  private publish(always = false): void {
    if (!this.busy && this.restoreSubmitModes && this.form.ui.getFormType() !== FORM_CREATE) {
      this.restoreSubmitModes();
      this.restoreSubmitModes = null;
    }
    // During a move the form already holds the new stage, but it is not saved yet and may be put back.
    const snapshot = this.busy && this.lastSnapshot ? { ...this.lastSnapshot, busy: true, message: null } : this.snapshot();
    this.lastSnapshot = snapshot;
    const text = JSON.stringify(snapshot);
    if (!always && text === this.lastSent) return;
    this.lastSent = text;
    this.link.send({ type: "snapshot", snapshot });
  }

  private position(): Position {
    const { columns } = this.config as BPFConfig;
    const text = (column: string) => (getAttribute(this.form, column)?.getValue() ?? null) as string | null;
    return { activeStageKey: text(columns.activeStageKey), traversedPath: text(columns.traversedPath) };
  }

  private missingColumns(): string[] {
    return Object.values((this.config as BPFConfig).columns).filter((c) => !getAttribute(this.form, c));
  }

  private isReadOnly(): boolean {
    const type = this.form.ui.getFormType() as number;
    return this.deactivated || type === FORM_READ_ONLY || type === FORM_INACTIVE;
  }

  private isCompleted(): boolean {
    return Boolean(getAttribute(this.form, (this.config as BPFConfig).columns.completedOn)?.getValue());
  }

  private snapshot(): Snapshot {
    const base: Snapshot = {
      problems: [...this.configProblems],
      message: this.message,
      stages: [],
      position: 0,
      total: 0,
      completed: false,
      readOnly: this.isReadOnly(),
      busy: this.busy,
      showMissing: this.attempted,
      actions: { back: false, next: false, finish: false },
      debug: this.debug,
    };
    if (!this.config || base.problems.length > 0) return base;
    const config = this.config;

    const missing = this.missingColumns();
    if (missing.length > 0) {
      base.problems.push(...missing.map((c) => `Column "${c}" must be on the form (it can be hidden).`));
      return base;
    }
    if (this.statusProblem) base.problems.push(this.statusProblem);

    const position = this.position();
    const past = parsePath(position.traversedPath);
    const key = currentKey(config, position);
    const current = findStage(config, key);
    const ahead = current ? pathAhead(config, current, this.read) : { stages: [] };
    if (!current)
      base.problems.push(`This record's current stage, "${key}", is not in the BPF. Contact an administrator to correct it.`);
    if ("error" in ahead && ahead.error) base.problems.push(ahead.error);

    const completed = this.isCompleted();
    const canAct = !base.readOnly;
    const entries: { key: string; stage?: StageConfig; state: StageView["state"] }[] = [
      ...past.map((k) => ({ key: k, stage: findStage(config, k), state: "past" as const })),
      { key, stage: current, state: "current" },
      ...ahead.stages.map((stage) => ({ key: stage.key, stage, state: "future" as const })),
    ];
    base.stages = entries.map(({ key: k, stage, state }, index) => {
      const fields = stage ? stageFields(stage, this.read) : [];
      const reached = state === "past" || (state === "current" && completed);
      return {
        index,
        key: k,
        name: stage?.name ?? k,
        state,
        known: Boolean(stage),
        complete: reached && Boolean(stage) && fields.every((f) => !f.missing && !f.error),
        fields: fields.map((f) => this.fieldView(f, base.readOnly)),
        // On the last stage of a finished BPF this reopens it.
        canSetActive: canAct && Boolean(stage) && reached,
      };
    });
    base.position = past.length + 1;
    base.total = entries.length;
    base.completed = completed;
    if (canAct && !completed) {
      base.actions.back = backIndex(config, position) >= 0;
      if (current) {
        const last = this.isLast(current);
        base.actions.finish = last === true;
        base.actions.next = last !== true;
      }
    }
    if (this.attempted && current && !this.message) base.message = this.blockers(current);
    return base;
  }

  /** Undefined when the rules cannot be evaluated. */
  private isLast(stage: StageConfig): boolean | undefined {
    try {
      return nextStageKey(stage, this.read) === null;
    } catch (e) {
      if (e instanceof ConditionError) return undefined;
      throw e;
    }
  }

  private fieldView(state: FieldState, readOnly: boolean): FieldView {
    const { column } = state;
    const attribute = getAttribute(this.form, column);
    const type = attribute && inputType(attribute);
    if (!type)
      return { column, label: column, type: "text", value: null, required: false, missing: false, readOnly: true, error: state.error };
    return {
      column,
      label: label(attribute, column),
      type,
      value: readWireValue(attribute),
      required: state.required,
      missing: state.missing,
      readOnly: readOnly || isLocked(this.form, attribute),
      options: options(attribute),
      maxLength: attribute.getMaxLength?.(),
      error: state.error ?? this.fieldErrors.get(column),
    };
  }

  /** Why the current stage cannot be left forwards, or null. */
  private blockers(stage: StageConfig): string | null {
    const fields = stageFields(stage, this.read);
    const broken = fields.find((f) => f.error);
    if (broken) return `This stage has a setup problem. ${broken.error}`;
    const missing = fields.filter((f) => f.missing);
    if (missing.length === 0) return null;
    const name = (f: FieldState) => label(getAttribute(this.form, f.column), f.column);
    const locked = missing.filter((f) => isLocked(this.form, getAttribute(this.form, f.column)));
    const text = `Fill in: ${missing.map(name).join(", ")}.`;
    return locked.length ? `${text} You cannot edit ${locked.map(name).join(", ")}, so someone with access must do it.` : text;
  }

  // --- What the panel asks for ---

  private async run(command: Command): Promise<void> {
    if (this.busy) return;
    this.message = null;
    try {
      switch (command.kind) {
        case "setValue":
          this.fieldErrors.delete(command.column);
          if (this.isReadOnly()) break;
          try {
            writeWireValue(this.form, command.column, command.value);
          } catch (e) {
            this.fieldErrors.set(command.column, messageOf(e));
          }
          break;
        case "pickLookup":
          this.fieldErrors.delete(command.column);
          if (!this.isReadOnly()) await pickLookup(this.form, command.column);
          break;
        case "move":
          await this.exclusively(() => this.move(command.move));
          break;
        case "finish":
          await this.exclusively(() => this.finish());
          break;
      }
    } catch (e) {
      this.message = messageOf(e);
    }
    this.publish(true);
  }

  private async exclusively(action: () => Promise<void>): Promise<void> {
    if (!this.config || this.configProblems.length > 0 || this.missingColumns().length > 0) return;
    if (this.isReadOnly()) throw new Error("This record is read-only.");
    this.busy = true;
    this.publish();
    try {
      await action();
    } finally {
      this.busy = false;
    }
  }

  /** The required-field check for Next and Finish. Returns the current stage if it may be left. */
  private leaveCurrentStage(): StageConfig | null {
    const config = this.config as BPFConfig;
    if (this.isCompleted()) throw new Error("This BPF is already complete.");
    const key = currentKey(config, this.position());
    const stage = findStage(config, key);
    if (!stage) throw new Error(`The current stage, "${key}", is not in the BPF.`);
    if (this.blockers(stage)) {
      this.attempted = true;
      return null;
    }
    return stage;
  }

  private async move(move: Move): Promise<void> {
    const config = this.config as BPFConfig;
    const { columns } = config;
    const position = this.position();

    if (move.kind === "next" && !this.leaveCurrentStage()) return;
    if (move.kind === "back" && this.isCompleted()) throw new Error("This BPF is already complete.");

    const reopening = move.kind === "setActive" && this.isCompleted() && move.index === parsePath(position.traversedPath).length;
    const changes: [string, unknown][] = [[columns.completedOn, null]];
    if (!reopening) {
      const to = planMove(config, position, move, this.read);
      changes.push([columns.activeStageKey, to.stage.key], [columns.activeStage, to.stage.name], [columns.traversedPath, to.traversedPath || null]);
    }
    await this.saveWith(changes);
    this.attempted = false;
  }

  private async finish(): Promise<void> {
    const config = this.config as BPFConfig;
    const { columns } = config;
    const stage = this.leaveCurrentStage();
    if (!stage) return;
    if (nextStageKey(stage, this.read) !== null) throw new Error("This is not the last stage.");

    const here: [string, unknown][] = [
      [columns.activeStageKey, stage.key],
      [columns.activeStage, stage.name],
    ];
    if (!config.finish?.deactivate) {
      await this.saveWith([...here, [columns.completedOn, new Date()]]);
      this.attempted = false;
      return;
    }

    const status = config.finish.statusReason as number;
    const entity = config.primaryEntityLogicalName;
    const state = await inactiveStateFor(entity, status);
    await this.saveWith(here);
    this.attempted = false;
    // Completion and status go in one update, so the record cannot end up with only one of them.
    await Xrm.WebApi.updateRecord(entity, this.form.data.entity.getId().replace(/[{}]/g, ""), {
      [columns.completedOn]: new Date().toISOString(),
      statecode: state,
      statuscode: status,
    });
    this.deactivated = true;
    try {
      await this.form.data.refresh(false);
    } catch {
      this.message = "The BPF is finished. Refresh the page to see it.";
    }
  }

  /** Sets columns and saves the form, pending edits included. If the save fails the columns are put back. */
  private async saveWith(changes: [string, unknown][]): Promise<void> {
    const before = changes.map(([column]) => [column, getAttribute(this.form, column).getValue() ?? null] as [string, unknown]);
    const restoreModes = this.write(changes);
    try {
      if (this.form.data.isValid?.() === false) throw new Error("Some fields on the form need attention before it can be saved.");
      await this.form.data.save();
      if (changes.some(([column]) => this.stillDirty(column))) throw new Error("The form did not save.");
    } catch (e) {
      for (const [column, value] of before) getAttribute(this.form, column).setValue(value);
      throw new Error(`Nothing was changed: the record could not be saved. ${messageOf(e)}`);
    } finally {
      restoreModes();
    }
  }

  private stillDirty(column: string): boolean {
    try {
      return getAttribute(this.form, column)?.getIsDirty() === true;
    } catch {
      return false; // The form reloaded after creating the record.
    }
  }

  /** Writes BPF columns, making sure they are sent even if the form has them locked. Returns an undo for that. */
  private write(changes: [string, unknown][]): () => void {
    const undo = changes.map(([column, value]) => {
      const attribute = getAttribute(this.form, column);
      const mode = attribute.getSubmitMode();
      attribute.setSubmitMode("always");
      attribute.setValue(value);
      return () => attribute.setSubmitMode(mode);
    });
    return () => undo.forEach((u) => u());
  }

  /** A new record gets its first stage as part of its first save. */
  private stampFirstStage(): void {
    if (!this.config || this.configProblems.length > 0 || this.missingColumns().length > 0) return;
    if (this.form.ui.getFormType() !== FORM_CREATE || this.position().activeStageKey) return;
    const { columns, startStage } = this.config;
    const start = findStage(this.config, startStage) as StageConfig;
    this.restoreSubmitModes = this.write([
      [columns.activeStageKey, start.key],
      [columns.activeStage, start.name],
    ]);
  }

  private async checkStatusReason(): Promise<void> {
    const config = this.config as BPFConfig;
    try {
      await inactiveStateFor(config.primaryEntityLogicalName, config.finish?.statusReason as number);
    } catch (e) {
      this.statusProblem = messageOf(e);
      this.publish();
    }
  }
}
