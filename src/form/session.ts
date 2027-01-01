import { openFormLink, type FormLink } from "../bridge/channel";
import type { Command, FieldView, Snapshot, StageView, WireValue } from "../bridge/protocol";
import { ConditionError } from "../core/conditions";
import { bpfColumns, findStage } from "../core/config";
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
import {
  canClear,
  formControl,
  getAttribute,
  inputType,
  isLocked,
  label,
  locate,
  options,
  pickLookup,
  polymorphicTable,
  readFieldValue,
  readWireValue,
  writeWireValue,
} from "./fields";
import { inactiveStateFor, readStatusReasons, type StatusReasons } from "./status";
import { tableName } from "./tables";

const FORM_CREATE = 1;
const FORM_EDITABLE = 2;
const FORM_READ_ONLY = 3;
const FORM_INACTIVE = 4;

const POLL_MS = 500;
const PING_MS = 2000;
const UNWATCHED_MS = 10_000;
const STATE_CHECK_MS = 3000;

function messageOf(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : String(error);
}

/** A value from the panel that the form refused. */
interface Rejection {
  value: WireValue;
  error: string;
  /** What the form held instead. Once that changes, the refused value no longer matters. */
  formValue: WireValue;
}

/** Runs the BPF for one load of one form, and serves its panels. */
export class FormSession {
  private readonly link: FormLink;
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private readonly refresh = () => this.publish();
  private readonly onSave = () => {
    this.stampFirstStage();
    this.clearOldCompletion();
  };
  private readonly watched: { removeOnChange(handler: () => void): void }[] = [];
  private readonly rejections = new Map<string, Rejection>();
  private readonly read: ReadField = (column) => readFieldValue(this.form, column);

  private lastHeard = Date.now();
  private lastSent = "";
  private lastSnapshot: Snapshot | null = null;
  private message: string | null = null;
  private attempted = false;
  private busy = false;
  /** Whether the record is inactive, as last read from the server. Null until read; then the form type decides. */
  private inactive: boolean | null = null;
  /** The record was inactive and became active while this form was open. */
  private sawReactivation = false;
  private lastFormType: number;
  private lastStateCheck = 0;
  private readonly onDataLoad = () => void this.readState();
  private statusProblem: string | null = null;
  private statusReasons: StatusReasons | null = null;
  private restoreSubmitModes: (() => void) | null = null;

  constructor(
    session: string,
    private readonly form: Xrm.FormContext,
    private readonly config: BPFConfig | null,
    private readonly configProblems: string[],
    columns: string[],
    private readonly debug: boolean,
  ) {
    this.link = openFormLink(session);
    this.link.onMessage = (message) => {
      const resumed = this.isUnwatched();
      this.lastHeard = Date.now();
      if (message.type === "command") void this.run(message.command);
      else if (message.type === "hello" || resumed) this.publish(true);
    };
    for (const column of columns) {
      const attribute = getAttribute(form, column);
      attribute?.addOnChange(this.refresh);
      if (attribute) this.watched.push(attribute);
    }
    form.data.entity.addOnSave(this.onSave);
    form.data.addOnLoad?.(this.onDataLoad);
    this.lastFormType = form.ui.getFormType();
    if (this.lastFormType === FORM_INACTIVE || (config && getAttribute(form, config.columns.bpfCompletedOn)?.getValue())) void this.readState();
    // Catches what raises no event: values set by other scripts, locked fields, saves, business rules.
    this.timers.push(setInterval(() => (!this.isUnwatched() || this.restoreSubmitModes) && this.publish(), POLL_MS));
    this.timers.push(setInterval(() => !this.isUnwatched() && this.link.send({ type: "ping" }), PING_MS));
    if (config?.finish?.deactivate) void this.checkStatusReason();
    this.publish(true);
  }

  dispose(): void {
    this.timers.forEach(clearInterval);
    this.watched.forEach((a) => a.removeOnChange(this.refresh));
    this.form.data.entity.removeOnSave(this.onSave);
    this.form.data.removeOnLoad?.(this.onDataLoad);
    this.link.send({ type: "closed" });
    this.link.close();
  }

  /** No panel is on show: the user has left the form, or is on a form tab without one. */
  private isUnwatched(): boolean {
    return Date.now() - this.lastHeard > UNWATCHED_MS;
  }

  // --- What the panel shows ---

  private publish(always = false): void {
    this.watchState();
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
    return bpfColumns(this.config as BPFConfig).filter((c) => !getAttribute(this.form, c));
  }

  private isReadOnly(): boolean {
    const type = this.form.ui.getFormType() as number;
    return type === FORM_READ_ONLY || this.isInactive();
  }

  private isInactive(): boolean {
    return this.inactive ?? this.form.ui.getFormType() === (FORM_INACTIVE as number);
  }

  /**
   * Activating a record from the command bar does not reload the form, so its form type can
   * be out of date. Asks the server whenever something suggests the state may have changed.
   */
  private watchState(): void {
    const type = this.form.ui.getFormType() as number;
    const changed = type !== this.lastFormType;
    this.lastFormType = type;
    const disagrees = this.inactive !== null && type !== FORM_READ_ONLY && this.inactive !== (type === FORM_INACTIVE);
    if (changed || (disagrees && Date.now() - this.lastStateCheck > STATE_CHECK_MS)) void this.readState();
  }

  private async readState(): Promise<void> {
    const id = this.recordId();
    if (!id || !this.config) return;
    this.lastStateCheck = Date.now();
    try {
      const record = await Xrm.WebApi.retrieveRecord(this.config.primaryEntityLogicalName, id, "?$select=statecode");
      const inactive = record.statecode !== 0;
      if (this.isInactive() && !inactive) this.sawReactivation = true;
      this.inactive = inactive;
    } catch {
      this.inactive = null; // Fall back on the form type.
    }
    this.publish();
  }

  private recordId(): string {
    return this.form.data.entity.getId().replace(/[{}]/g, "");
  }

  private isCompleted(): boolean {
    if (!getAttribute(this.form, (this.config as BPFConfig).columns.bpfCompletedOn)?.getValue()) return false;
    return !this.isReactivated();
  }

  /** Finish deactivates in the same update that completes the BPF, so an active record has been reactivated since. */
  private isReactivated(): boolean {
    if (!this.config?.finish?.deactivate) return false;
    return this.inactive === false || (this.inactive === null && this.form.ui.getFormType() === (FORM_EDITABLE as number));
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
      actions: { back: false, next: false, finish: false, reactivate: false },
      activeStatusReasons: [],
      defaultStatusReason: null,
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
        fields: fields.map((f) => this.fieldView(f, base.readOnly, stage?.fields?.some((c) => c.column === f.column && c.view))),
        // On the last stage of a finished BPF this reopens it.
        canSetActive: canAct && Boolean(stage) && reached,
      };
    });
    base.position = past.length + 1;
    base.total = entries.length;
    base.completed = completed;
    const canWrite = (this.form.ui.getFormType() as number) !== FORM_READ_ONLY;
    base.actions.reactivate = canWrite && completed && this.isInactive() && config.finish?.deactivate === true;
    const reasons = this.activeStatusReasons();
    if (base.actions.reactivate && reasons.length > 1) {
      base.activeStatusReasons = reasons.map(({ value, text }) => ({ value, text }));
      base.defaultStatusReason = this.statusReasons?.defaultActive ?? null;
    }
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

  private fieldView(state: FieldState, readOnly: boolean, hasView?: boolean): FieldView {
    const { column } = state;
    const attribute = getAttribute(this.form, column);
    const type = attribute && inputType(attribute);
    if (!type)
      return { column, label: column, type: "text", value: null, required: false, missing: false, readOnly: true, canClear: false, error: state.error };
    const table = polymorphicTable(attribute);
    const rejection = this.rejection(column);
    return {
      column,
      label: label(attribute, column),
      type,
      // A refused value stays on show, so the user can see what to correct.
      value: rejection ? rejection.value : readWireValue(attribute),
      required: state.required,
      missing: state.missing,
      readOnly: readOnly || isLocked(this.form, attribute),
      canClear: canClear(attribute),
      tableName: table && tableName(table),
      hasView,
      formControl: formControl(attribute),
      options: options(attribute),
      maxLength: attribute.getMaxLength?.(),
      error: state.error ?? rejection?.error,
    };
  }

  /** The value the form last refused for a column, unless the form has been given another since or the user can no longer correct it. */
  private rejection(column: string): Rejection | undefined {
    const rejection = this.rejections.get(column);
    if (!rejection) return undefined;
    const attribute = getAttribute(this.form, column);
    if (attribute && !isLocked(this.form, attribute) && readWireValue(attribute) === rejection.formValue) return rejection;
    this.rejections.delete(column);
    return undefined;
  }

  private setValue(column: string, value: WireValue): void {
    this.rejections.delete(column);
    if (this.isReadOnly()) return;
    const attribute = getAttribute(this.form, column);
    const before = attribute && readWireValue(attribute);
    try {
      writeWireValue(this.form, column, value);
    } catch (e) {
      // If the form took the value, the error came from an on-change handler, which correcting the value may not solve.
      if (!attribute || isLocked(this.form, attribute) || readWireValue(attribute) !== before) throw e;
      this.rejections.set(column, { value, error: messageOf(e), formValue: before });
    }
  }

  /** Why the current stage cannot be left forwards, or null. */
  private blockers(stage: StageConfig): string | null {
    const fields = stageFields(stage, this.read);
    const broken = fields.find((f) => f.error);
    if (broken) return `This stage has a setup problem. ${broken.error}`;
    const name = (f: FieldState) => label(getAttribute(this.form, f.column), f.column);
    const rejected = fields.filter((f) => this.rejection(f.column));
    if (rejected.length > 0) return `Correct: ${rejected.map(name).join(", ")}.`;
    const missing = fields.filter((f) => f.missing);
    if (missing.length === 0) return null;
    const locked = missing.filter((f) => isLocked(this.form, getAttribute(this.form, f.column)));
    const text = `Fill in: ${missing.map(name).join(", ")}.`;
    return locked.length ? `${text} You cannot edit ${locked.map(name).join(", ")}, so someone with access must do it.` : text;
  }

  // --- What the panel asks for ---

  private async run(command: Command): Promise<void> {
    // Only looks, so it is allowed at any time and leaves messages as they are.
    if (command.kind === "locate") return locate(this.form, command.column);
    if (this.busy) return;
    this.message = null;
    try {
      switch (command.kind) {
        case "setValue":
          this.setValue(command.column, command.value);
          break;
        case "pickLookup":
          this.rejections.delete(command.column);
          if (!this.isReadOnly()) {
            const field = this.config && findStage(this.config, command.stage)?.fields?.find((f) => f.column === command.column);
            await pickLookup(this.form, command.column, command.all, field?.view);
          }
          break;
        case "move":
          await this.exclusively(() => this.move(command.move));
          break;
        case "finish":
          await this.exclusively(() => this.finish());
          break;
        case "reactivate":
          await this.exclusively(() => this.reactivate(command.statusReason), true);
          break;
      }
    } catch (e) {
      this.message = messageOf(e);
    }
    this.publish(true);
  }

  private async exclusively(action: () => Promise<void>, evenIfReadOnly = false): Promise<void> {
    if (!this.config || this.configProblems.length > 0 || this.missingColumns().length > 0) return;
    if (this.isReadOnly() && !evenIfReadOnly) throw new Error("This record is read-only.");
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
    const changes: [string, unknown][] = [[columns.bpfCompletedOn, null]];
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
      await this.saveWith([...here, [columns.bpfCompletedOn, new Date()]]);
      this.attempted = false;
      return;
    }

    const status = config.finish.statusReason as number;
    const entity = config.primaryEntityLogicalName;
    const state = await inactiveStateFor(entity, status);
    await this.saveWith(here);
    this.attempted = false;
    // Completion and status go in one update, so the record cannot end up with only one of them.
    await Xrm.WebApi.updateRecord(entity, this.recordId(), {
      [columns.bpfCompletedOn]: new Date().toISOString(),
      statecode: state,
      statuscode: status,
    });
    this.inactive = true;
    await this.reload("The BPF is finished. Refresh the page to see it.");
  }

  /** Makes the record active again and reopens the BPF at the stage it finished on. */
  private async reactivate(statusReason: number | null): Promise<void> {
    const config = this.config as BPFConfig;
    if (!this.isInactive()) return;
    const allowed = this.activeStatusReasons().map((r) => r.value);
    if (statusReason !== null && !allowed.includes(statusReason)) throw new Error("Choose one of the status reasons.");
    const status = statusReason ?? this.statusReasons?.defaultActive;
    await Xrm.WebApi.updateRecord(config.primaryEntityLogicalName, this.recordId(), {
      [config.columns.bpfCompletedOn]: null,
      statecode: 0,
      // Without a status reason, Dataverse uses the active state's default.
      ...(status !== undefined && { statuscode: status }),
    });
    this.inactive = false;
    await this.reload("The record is active again. Refresh the page to see it.");
  }

  private activeStatusReasons() {
    return this.statusReasons?.all.filter((r) => r.state === 0) ?? [];
  }

  private async reload(messageOnFailure: string): Promise<void> {
    try {
      await this.form.data.refresh(false);
    } catch {
      this.message = messageOnFailure;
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

  /**
   * After a reactivation from the command bar the old completion date is still there. The next save removes it.
   * Only if this form saw it happen: otherwise a flow may have set the date without deactivating the record, or
   * the record may have been finished before the config deactivated records. Those keep it until a stage button is used.
   */
  private clearOldCompletion(): void {
    if (!this.config || this.configProblems.length > 0 || this.missingColumns().length > 0) return;
    const { bpfCompletedOn } = this.config.columns;
    if (!this.sawReactivation || !this.isReactivated() || !getAttribute(this.form, bpfCompletedOn).getValue()) return;
    this.sawReactivation = false;
    this.restoreSubmitModes = this.write([[bpfCompletedOn, null]]);
  }

  private async checkStatusReason(): Promise<void> {
    const config = this.config as BPFConfig;
    try {
      this.statusReasons = await readStatusReasons(config.primaryEntityLogicalName);
      await inactiveStateFor(config.primaryEntityLogicalName, config.finish?.statusReason as number);
    } catch (e) {
      this.statusProblem = messageOf(e);
    }
    this.publish();
  }
}
