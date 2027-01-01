import { readFileSync } from "node:fs";
import Ajv from "ajv";
import { expect, it } from "vitest";
import { OPERATORS } from "../src/core/types";

const json = (name: string) => JSON.parse(readFileSync(name, "utf8"));
const schema = json("config/bpf.schema.json");
const valid = new Ajv().compile(schema);

it.each(["config/sample.bpf.json", "test/test.bpf.json"])("accepts %s", (name) => {
  valid(json(name));
  expect(valid.errors).toBeNull();
});

it("knows every operator", () => {
  const used = new Set(schema.definitions.condition.anyOf.flatMap((c: any) => c.properties.op?.enum ?? []));
  expect([...used].sort()).toEqual([...OPERATORS].sort());
});

it.each<[string, (c: any) => void]>([
  ["missing entity", (c) => delete c.primaryEntityLogicalName],
  ["missing column", (c) => delete c.columns.bpfCompletedOn],
  ["deactivate without status", (c) => (c.finish = { deactivate: true })],
  ["comma in key", (c) => (c.stages[0].key = "a,b")],
  ["missing next", (c) => delete c.stages[0].next],
  ["misspelt rule", (c) => (c.stages[0].fields[0].requireWhen = true)],
  ["view that is not a GUID", (c) => (c.stages[0].fields[0].view = "Active vendors")],
  ["bad operator", (c) => (c.stages[1].fields[0].requiredWhen.op = ">")],
  ["value and otherColumn", (c) => (c.stages[1].fields[0].requiredWhen.otherColumn = "x")],
  ["empty group", (c) => (c.stages[1].fields[0].requiredWhen = { all: [] })],
  ["null with gt", (c) => (c.stages[1].fields[0].requiredWhen.value = null)],
])("rejects %s", (_name, change) => {
  const config = json("test/test.bpf.json");
  change(config);
  expect(valid(config)).toBe(false);
});
