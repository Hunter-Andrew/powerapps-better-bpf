import { ConditionError, evaluate, isEmpty } from "./conditions";
import { findStage } from "./config";
import type { FieldConfig, BPFConfig, NextRule, ReadField, StageConfig } from "./types";

/** Where a record is, as stored on it. */
export interface Position {
  /** Empty on a record that has not been saved with a stage yet. */
  activeStageKey: string | null;
  traversedPath: string | null;
}

export type Move = { kind: "next" } | { kind: "back" } | { kind: "setActive"; index: number };

export interface Destination {
  stage: StageConfig;
  traversedPath: string;
}

export function parsePath(text: string | null): string[] {
  return (text ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter((k) => k !== "");
}

export function currentKey(config: BPFConfig, position: Position): string {
  return position.activeStageKey?.trim() || config.startStage;
}

/** The rules for leaving a stage. A fixed "next" is the same as a single "otherwise". */
export function nextRules(stage: StageConfig): NextRule[] {
  return Array.isArray(stage.next) ? stage.next : [{ goTo: stage.next }];
}

/** Which of the stage's rules applies now. Throws ConditionError. */
export function matchingRule(stage: StageConfig, readField: ReadField): number {
  const index = nextRules(stage).findIndex((rule) => rule.when === undefined || evaluate(rule.when, readField));
  if (index < 0) throw new ConditionError(`Stage "${stage.key}" has no "otherwise" rule.`);
  return index;
}

/** The next stage by the current rules, or null at the end. Throws ConditionError. */
export function nextStageKey(stage: StageConfig, readField: ReadField): string | null {
  return nextRules(stage)[matchingRule(stage, readField)].goTo;
}

/** Stages after the current one. If a rule cannot be evaluated the path stops there, with the reason. */
export function pathAhead(config: BPFConfig, from: StageConfig, readField: ReadField): { stages: StageConfig[]; error?: string } {
  const stages: StageConfig[] = [];
  let stage = from;
  try {
    for (;;) {
      const key = nextStageKey(stage, readField);
      if (key === null) return { stages };
      const next = findStage(config, key);
      // Validation rules both of these out; checked so a bad config cannot hang the panel.
      if (!next || stages.length > config.stages.length) return { stages, error: `Stage "${stage.key}" has a broken "next".` };
      stages.push(next);
      stage = next;
    }
  } catch (e) {
    if (e instanceof ConditionError) return { stages, error: `The path after "${stage.name}" is unknown. ${e.message}` };
    throw e;
  }
}

/** Position in the traversed path that Back leads to: the latest entry that is a known stage. */
export function backIndex(config: BPFConfig, position: Position): number {
  const path = parsePath(position.traversedPath);
  for (let i = path.length - 1; i >= 0; i--) if (findStage(config, path[i])) return i;
  return -1;
}

/** Works out where a move leads. Throws an Error with a message for the user if it is not possible. */
export function planMove(config: BPFConfig, position: Position, move: Move, readField: ReadField): Destination {
  const path = parsePath(position.traversedPath);
  if (move.kind === "next") {
    const key = currentKey(config, position);
    const stage = findStage(config, key);
    if (!stage) throw new Error(`The current stage "${key}" is not in the BPF.`);
    const next = nextStageKey(stage, readField);
    const target = next === null ? undefined : findStage(config, next);
    if (!target) throw new Error("There is no next stage.");
    return { stage: target, traversedPath: [...path, key].join(",") };
  }
  const index = move.kind === "back" ? backIndex(config, position) : move.index;
  const target = path[index] === undefined ? undefined : findStage(config, path[index]);
  if (!target) throw new Error("There is no earlier stage to go back to.");
  return { stage: target, traversedPath: path.slice(0, index).join(",") };
}

export interface FieldState {
  column: string;
  required: boolean;
  /** Visible, required and empty. */
  missing: boolean;
  /** Why this field cannot be handled. It must block advancing. */
  error?: string;
}

/** Visible fields of a stage. A field whose rules fail is included with its error. */
export function stageFields(stage: StageConfig, readField: ReadField): FieldState[] {
  const states: FieldState[] = [];
  for (const field of stage.fields ?? []) {
    const state = fieldState(field, readField);
    if (state) states.push(state);
  }
  return states;
}

function fieldState(field: FieldConfig, readField: ReadField): FieldState | null {
  const { column } = field;
  try {
    if (!evaluate(field.visibleWhen ?? true, readField)) return null;
    const value = readField(column);
    if (!value) return { column, required: false, missing: false, error: `Column "${column}" is not on the form.` };
    if (value.kind === "unsupported")
      return { column, required: false, missing: false, error: `Column "${column}" is of type "${value.type}", which the panel does not support.` };
    if (field.view !== undefined && value.kind !== "lookup")
      return { column, required: false, missing: false, error: `Column "${column}" has a "view", which only a lookup can have.` };
    const required = evaluate(field.requiredWhen ?? false, readField);
    return { column, required, missing: required && isEmpty(value) };
  } catch (e) {
    if (e instanceof ConditionError) return { column, required: false, missing: false, error: e.message };
    throw e;
  }
}
