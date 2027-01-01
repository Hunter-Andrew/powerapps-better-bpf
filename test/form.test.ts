import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { allColumns } from "../src/core/config";
import { checkForm, type BPFForm } from "../src/core/form";
import type { BPFConfig } from "../src/core/types";

const config: BPFConfig = JSON.parse(readFileSync("config/sample.bpf.json", "utf8"));
const good: BPFForm = { name: "Main", columns: allColumns(config), handler: { enabled: true, passesContext: true }, hasPanel: true };

it("accepts a complete form", () => expect(checkForm(config, good)).toEqual([]));

it.each<[string, Partial<BPFForm>, RegExp]>([
  ["column used only in a condition", { columns: good.columns.filter((c) => c !== "contoso_bookby") }, /^Column "contoso_bookby" is not on the form/],
  ["handler turned off", { handler: { enabled: false, passesContext: true } }, /turned off/],
  ["no execution context", { handler: { enabled: true, passesContext: false } }, /Pass execution context/],
  ["no panel", { hasPanel: false }, /BPF Panel is not on the form/],
])("names the problem: %s", (_name, change, expected) => {
  const problems = checkForm(config, { ...good, ...change });
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatch(expected);
});
