import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findStage } from "../src/core/config";
import { backIndex, pathAhead, planMove, stageFields } from "../src/core/process";
import type { FieldValue, ProcessConfig, ReadField, StageConfig } from "../src/core/types";

const config: ProcessConfig = JSON.parse(readFileSync("config/test.process.json", "utf8"));
const stage = (key: string) => findStage(config, key) as StageConfig;
const values = (type: number | null, amount: number | null, extra: Record<string, FieldValue> = {}): ReadField => {
  const all: Record<string, FieldValue> = {
    ach_requesttype: { kind: "choice", value: type },
    ach_amount: { kind: "number", value: amount },
    ...extra,
  };
  return (column) => all[column];
};
const ahead = (from: string, read: ReadField) => pathAhead(config, stage(from), read).stages.map((s) => s.key);

describe("path ahead", () => {
  it.each([
    [1, 500, ["manager_review", "procurement", "close_out"]],
    [1, 20000, ["manager_review", "director_approval", "procurement", "close_out"]],
    [2, 500, ["manager_review", "legal_review", "procurement", "close_out"]],
    [2, 20000, ["manager_review", "director_approval", "legal_review", "procurement", "close_out"]],
    [3, 20000, ["manager_review", "security_check", "close_out"]],
    [null, null, ["manager_review", "procurement", "close_out"]],
  ])("type %s, amount %s", (type, amount, expected) => expect(ahead("intake", values(type, amount))).toEqual(expected));

  it("stops with a reason when a rule's column is not on the form", () => {
    const result = pathAhead(config, stage("intake"), () => undefined);
    expect(result.stages.map((s) => s.key)).toEqual(["manager_review"]);
    expect(result.error).toMatch(/Manager review.*ach_amount/);
  });
});

describe("moves", () => {
  const read = values(1, 500);
  const at = (activeStageKey: string | null, traversedPath: string | null) => ({ activeStageKey, traversedPath });

  it("goes forward and records the stage left", () =>
    expect(planMove(config, at("manager_review", "intake"), { kind: "next" }, read)).toEqual({
      stage: stage("procurement"),
      traversedPath: "intake,manager_review",
    }));
  it("starts from the start stage when nothing is stored", () =>
    expect(planMove(config, at(null, null), { kind: "next" }, read).traversedPath).toBe("intake"));
  it("goes back along the traversed path, not the rules", () => {
    const to = planMove(config, at("procurement", "intake,security_check"), { kind: "back" }, read);
    expect(to).toEqual({ stage: stage("security_check"), traversedPath: "intake" });
  });
  it("drops the stage moved to and all later ones", () =>
    expect(planMove(config, at("close_out", "intake,manager_review,procurement"), { kind: "setActive", index: 0 }, read)).toEqual({
      stage: stage("intake"),
      traversedPath: "",
    }));
  it("cannot go past the ends", () => {
    expect(() => planMove(config, at("close_out", ""), { kind: "next" }, read)).toThrow("no next stage");
    expect(() => planMove(config, at("close_out", ""), { kind: "back" }, read)).toThrow("no earlier stage");
  });
  it("copes with an impossible traversed path", () => {
    const odd = at("intake", " close_out, ,typo,close_out,,typo ");
    expect(backIndex(config, odd)).toBe(2);
    expect(planMove(config, odd, { kind: "back" }, read)).toEqual({ stage: stage("close_out"), traversedPath: "close_out,typo" });
    expect(() => planMove(config, odd, { kind: "setActive", index: 1 }, read)).toThrow();
    expect(planMove(config, odd, { kind: "next" }, read).traversedPath).toBe("close_out,typo,close_out,typo,intake");
  });
  it("can go back from an unknown current stage, but not forward", () => {
    expect(planMove(config, at("typo", "intake"), { kind: "back" }, read).stage.key).toBe("intake");
    expect(() => planMove(config, at("typo", "intake"), { kind: "next" }, read)).toThrow(/typo/);
  });
});

describe("stage fields", () => {
  const director = (amount: number, budget: number | null, reason: string | null = null) =>
    stageFields(stage("director_approval"), values(1, amount, {
      ach_budget: { kind: "number", value: budget },
      ach_overbudgetreason: { kind: "text", value: reason },
    }));
  it("never requires a hidden field", () => expect(director(100, 200).map((f) => f.column)).toEqual(["ach_budget"]));
  it("requires it once shown", () =>
    expect(director(300, 200)[1]).toEqual({ column: "ach_overbudgetreason", required: true, missing: true }));
  it("counts No as filled in", () => {
    const security = (value: boolean | null) =>
      stageFields(stage("security_check"), values(3, 1, { ach_securityapproved: { kind: "boolean", value } }))[0].missing;
    expect([security(false), security(null)]).toEqual([false, true]);
  });
  it("reports fields that are not on the form", () =>
    expect(stageFields(stage("procurement"), () => undefined)[0].error).toMatch(/ach_meetingon.*not on the form/));
});
