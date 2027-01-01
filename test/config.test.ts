import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateConfig } from "../src/core/config";

const load = () => JSON.parse(readFileSync("test/test.bpf.json", "utf8"));
const broken = (change: (config: any) => void) => {
  const config = load();
  change(config);
  return validateConfig(config).join("\n");
};

describe("validateConfig", () => {
  it("accepts the test config", () => expect(validateConfig(load())).toEqual([]));

  it.each<[string, (c: any) => void, RegExp]>([
    ["missing entity", (c) => delete c.primaryEntityLogicalName, /primaryEntityLogicalName/],
    ["missing column", (c) => delete c.columns.bpfCompletedOn, /"bpfCompletedOn" is missing/],
    ["column used twice", (c) => (c.columns.activeStage = c.columns.activeStageKey), /more than once/],
    ["deactivate without status", (c) => (c.finish = { deactivate: true }), /statusReason/],
    ["unknown start stage", (c) => (c.startStage = "nope"), /"nope", which does not exist/],
    ["duplicate key", (c) => c.stages.push({ ...c.stages[0] }), /stage "intake": this key is used by more than one/],
    ["comma in key", (c) => (c.stages[0].key = c.startStage = "a,b"), /must not contain commas/],
    ["unknown target", (c) => (c.stages[0].next = "nope"), /stage "intake": leads to "nope"/],
    ["missing next", (c) => delete c.stages[0].next, /"next" is missing/],
    ["no otherwise", (c) => (c.stages[1].next[3].when = { column: "x", op: "eq", value: 1 }), /it is the "otherwise"/],
    ["early otherwise", (c) => delete c.stages[1].next[0].when, /only the last rule/],
    ["unreachable stage", (c) => c.stages.push({ key: "lost", name: "Lost", next: null }), /"lost": can never be reached/],
    ["loop", (c) => (c.stages[5].next = "intake"), /loop back.*intake -> manager_review/],
    ["misspelt rule", (c) => (c.stages[0].fields[0].requireWhen = true), /field "ach_requesttype": unknown property "requireWhen"/],
    ["view that is not a GUID", (c) => (c.stages[0].fields[0].view = "Active vendors"), /field "ach_requesttype": "view" must be the GUID/],
    ["bad operator", (c) => (c.stages[1].fields[0].requiredWhen.op = ">"), /field "ach_justification", requiredWhen: "op"/],
    ["value and otherColumn", (c) => (c.stages[1].fields[0].requiredWhen.otherColumn = "x"), /exactly one/],
    ["empty group", (c) => (c.stages[1].fields[0].requiredWhen = { all: [] }), /at least one condition/],
    ["null with gt", (c) => (c.stages[1].fields[0].requiredWhen.value = null), /null can only/],
    ["the BPF's own column as a field", (c) => c.stages[0].fields.push({ column: c.columns.activeStageKey }), /is one of the BPF's own "columns"/],
    ["field listed twice", (c) => c.stages[0].fields.push({ column: "ach_amount" }), /listed more than once/],
  ])("names the problem: %s", (_name, change, expected) => expect(broken(change)).toMatch(expected));

  it("survives input of the wrong shape", () => {
    for (const bad of [null, [], "x", {}, { stages: [null, 1] }, { stages: [{ next: [null], fields: [null, {}] }] }])
      expect(validateConfig(bad).length).toBeGreaterThan(0);
  });
});
