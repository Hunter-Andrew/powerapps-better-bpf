import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pathAhead, stageFields } from "../src/core/bpf";
import { findStage, validateConfig } from "../src/core/config";
import { checkAgainstTable, type Table } from "../src/core/table";
import type { BPFConfig, FieldValue, StageConfig } from "../src/core/types";

const load = (): any => JSON.parse(readFileSync("config/sample.bpf.json", "utf8"));
/** The owner is the only column without a prefix. */
const p = (name: string) => (name === "ownerid" ? name : `contoso_${name}`);

const TYPES: Record<string, [string, FieldValue["kind"]]> = {
  requesttype: ["Picklist", "choice"], amount: ["Money", "number"], description: ["String", "text"], vendor: ["Lookup", "lookup"],
  tripstart: ["DateTime", "date"], bookby: ["DateTime", "date"], latebookingreason: ["Memo", "text"], costcenter: ["String", "text"],
  justification: ["Memo", "text"], contractapproved: ["Boolean", "boolean"], budget: ["Money", "number"], overbudgetreason: ["String", "text"],
  closingnotes: ["Memo", "text"], activestage: ["String", "text"], activestagekey: ["String", "text"], traversedpath: ["Memo", "text"], bpfcompletedon: ["DateTime", "datetime"], ownerid: ["Owner", "lookup"],
};
const VIEW = "22222222-3333-4444-5555-666666666666";
const table = (): Table => ({
  views: new Map([[VIEW, { name: "Active vendors", table: "contoso_vendor", active: true }]]),
  columns: new Map(Object.entries(TYPES).map(([n, [type, kind]]) => [p(n), { label: n, type, kind: kind as never, maxLength: /String|Memo/.test(type) ? 100 : undefined, options: type === "Picklist" ? [1, 2, 3] : undefined }])),
  statusReasons: [{ value: 1, state: 0 }, { value: 2, state: 1 }],
});

describe("the sample config", () => {
  it("is valid and fits its table", () => {
    expect(validateConfig(load())).toEqual([]);
    expect(checkAgainstTable(load(), table())).toEqual([]);
  });

  const config: BPFConfig = load();
  const reader = (values: Record<string, unknown>) => (column: string) =>
    ({ kind: TYPES[column.replace("contoso_", "")][1], value: values[column.replace("contoso_", "")] ?? null }) as FieldValue;
  const path = (values: Record<string, unknown>) => pathAhead(config, findStage(config, "intake") as StageConfig, reader(values)).stages.map((s) => s.key);
  const PREFERRED = "11111111-2222-3333-4444-555555555555";

  it.each<[string, Record<string, unknown>, string[]]>([
    ["cheap travel ends early", { requesttype: 3, amount: 200 }, ["travel_review"]],
    ["travel", { requesttype: 3, amount: 900 }, ["travel_review", "close_out"]],
    ["small equipment", { requesttype: 1, amount: 50 }, ["manager_review", "close_out"]],
    ["large equipment", { requesttype: 1, amount: 12000 }, ["manager_review", "finance_review", "close_out"]],
    ["services from another vendor", { requesttype: 2, amount: 50 }, ["manager_review", "legal_review", "close_out"]],
    ["services from the preferred vendor", { requesttype: 2, amount: 50, vendor: PREFERRED }, ["manager_review", "close_out"]],
    ["large services", { requesttype: 2, amount: 30000, vendor: PREFERRED }, ["manager_review", "legal_review", "finance_review", "close_out"]],
  ])("path: %s", (_name, values, expected) => expect(path(values)).toEqual(expected));

  it("shows and requires fields as its conditions say", () => {
    const fields = (stage: string, values: Record<string, unknown>) =>
      stageFields(findStage(config, stage) as StageConfig, reader(values)).map((f) => f.column.replace("contoso_", "") + (f.required ? "*" : ""));
    expect(fields("intake", { requesttype: 3, amount: 5000 })).toEqual(["requesttype*", "amount*", "description"]);
    expect(fields("intake", { requesttype: 1, amount: 5000 })).toContain("vendor*");
    expect(fields("manager_review", { amount: 1, description: "Very URGENT" })).toContain("justification*");
    expect(fields("travel_review", { tripstart: "2027-01-01", bookby: "2027-02-01" })).toContain("latebookingreason*");
    expect(fields("finance_review", { amount: 5 })).toEqual(["budget*"]);
    expect(fields("finance_review", { amount: 5, budget: 4 })).toEqual(["budget*", "overbudgetreason*"]);
  });
});

describe("checkAgainstTable", () => {
  it.each<[string, (c: any, t: Table) => void, RegExp]>([
    ["missing column", (c) => (c.stages[0].fields[2].column = "contoso_descripton"), /"contoso_descripton" does not exist on "contoso_request"/],
    ["schema name", (c) => (c.stages[0].fields[2].column = "contoso_Description"), /Use the logical name, "contoso_description"/],
    ["missing column in a condition", (_c, t) => t.columns.delete(p("bookby")), /"contoso_bookby" does not exist/],
    ["wrong value type", (c) => (c.stages[2].fields.find((f: any) => f.column === p("justification")).requiredWhen.any[0].value = "5000"), /Stage "manager_review", field "contoso_justification", requiredWhen: .*must be compared with a number/],
    ["operator the type does not allow", (c) => (c.stages[0].next[0].when.op = "gt"), /Stage "intake", next\[0\]: Operator "gt" cannot be used/],
    ["types that cannot be compared", (c) => (c.stages[1].fields[1].visibleWhen.otherColumn = p("amount")), /cannot be compared/],
    ["choice that does not exist", (c) => (c.stages[0].fields[3].visibleWhen.value = [1, 9]), /9 is not one of the choices of "contoso_requesttype"/],
    ["unsupported type", (_c, t) => Object.assign(t.columns.get(p("description"))!, { kind: null, type: "MultiSelectPicklist" }), /columns of type MultiSelectPicklist cannot be shown/],
    ["wrong BPF column type", (c) => (c.columns.traversedPath = p("amount")), /"traversedPath" column "contoso_amount" must be Memo or String, not Money/],
    ["path too long", (_c, t) => (t.columns.get(p("traversedpath"))!.maxLength = 50), /holds 50 characters, but a path through every stage needs \d+/],
    ["missing view", (_c, t) => t.views.clear(), /field "contoso_vendor": there is no system view "22222222/],
    ["view turned off", (_c, t) => (t.views.get(VIEW)!.active = false), /"Active vendors" is turned off/],
    ["view of another table", (_c, t) => (t.columns.get(p("vendor"))!.targets = ["account", "contact"]), /lists "contoso_vendor", but this lookup is for "account" or "contact"/],
    ["view on another type", (c) => (c.stages[0].fields[2].view = VIEW), /field "contoso_description": only a lookup/],
    ["unknown status reason", (c) => (c.finish.statusReason = 9), /status reason 9 does not exist/],
    ["active status reason", (c) => (c.finish.statusReason = 1), /status reason 1 is an active one/],
  ])("names the problem: %s", (_name, change, expected) => {
    const [config, columns] = [load(), table()];
    change(config, columns);
    expect(checkAgainstTable(config, columns).join("\n")).toMatch(expected);
  });
});
