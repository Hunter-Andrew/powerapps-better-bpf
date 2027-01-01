import { describe, expect, it } from "vitest";
import { ConditionError, evaluate } from "../src/core/conditions";
import type { Condition, FieldValue } from "../src/core/types";

const A = "11111111-2222-3333-4444-555555555555";
const fields: Record<string, FieldValue> = {
  amount: { kind: "number", value: 12000 },
  zero: { kind: "number", value: 0 },
  limit: { kind: "number", value: 10000 },
  noNumber: { kind: "number", value: null },
  noNumber2: { kind: "number", value: null },
  name: { kind: "text", value: "Replacement Laptops" },
  blank: { kind: "text", value: "  " },
  type: { kind: "choice", value: 2 },
  yes: { kind: "boolean", value: true },
  no: { kind: "boolean", value: false },
  day: { kind: "date", value: "2026-05-10" },
  noDay: { kind: "date", value: null },
  when: { kind: "datetime", value: new Date(2026, 4, 10, 15, 30).getTime() },
  owner: { kind: "lookup", value: `{${A.toUpperCase()}}` },
  owner2: { kind: "lookup", value: A },
  noOwner: { kind: "lookup", value: null },
  tags: { kind: "unsupported", type: "multiselectoptionset" },
};
const run = (c: Condition) => evaluate(c, (column) => fields[column]);
const is = (column: string, op: string, value: unknown) => run({ column, op, value } as Condition);
const vs = (column: string, op: string, otherColumn: string) => run({ column, op, otherColumn } as Condition);

describe("comparing with a fixed value", () => {
  it.each([
    ["amount", "gt", 10000, true],
    ["amount", "gt", 12000, false],
    ["amount", "gte", 12000, true],
    ["amount", "lt", 12000, false],
    ["amount", "lte", 12000, true],
    ["amount", "in", [1, 12000], true],
    ["name", "eq", "replacement laptops", true],
    ["name", "contains", "LAPTOP", true],
    ["name", "beginsWith", "laptop", false],
    ["type", "eq", 2, true],
    ["type", "in", [1, 3], false],
    ["no", "eq", false, true],
    ["day", "lt", "2026-05-11", true],
    ["when", "eq", "2026-05-10", true],
    ["when", "gt", "2020-01-01T00:00:00Z", true],
    ["owner", "eq", A, true],
    ["owner", "in", [A], true],
    ["owner", "neq", "99999999-2222-3333-4444-555555555555", true],
  ])("%s %s %j is %s", (column, op, value, expected) => expect(is(column, op, value)).toBe(expected));
});

describe("empty values", () => {
  it.each(["noNumber", "blank", "noDay", "noOwner"])("%s has no data", (column) => {
    expect(is(column, "eq", null)).toBe(true);
    expect(is(column, "neq", null)).toBe(false);
  });
  it.each(["amount", "zero", "no", "name", "owner"])("%s has data", (column) => {
    expect(is(column, "eq", null)).toBe(false);
    expect(is(column, "neq", null)).toBe(true);
  });
  it("is not zero, and is never greater or less", () => {
    expect(is("noNumber", "eq", 0)).toBe(false);
    expect(is("noNumber", "neq", 0)).toBe(true);
    for (const op of ["gt", "gte", "lt", "lte"]) expect(is("noNumber", op, 0)).toBe(false);
    expect(is("noNumber", "in", [0])).toBe(false);
    expect(is("blank", "contains", "a")).toBe(false);
  });
  it("counts two empty fields as equal", () => {
    expect(vs("noNumber", "eq", "noNumber2")).toBe(true);
    expect(vs("noNumber", "eq", "amount")).toBe(false);
    expect(vs("amount", "gt", "noNumber")).toBe(false);
  });
});

describe("comparing two fields", () => {
  it("works for each kind", () => {
    expect(vs("amount", "gt", "limit")).toBe(true);
    expect(vs("owner", "eq", "owner2")).toBe(true);
    expect(vs("day", "eq", "when")).toBe(true);
    expect(vs("when", "gt", "day")).toBe(false);
  });
  it("refuses different kinds, even when empty", () => {
    expect(() => vs("amount", "eq", "name")).toThrow(ConditionError);
    expect(() => vs("noNumber", "eq", "noDay")).toThrow(ConditionError);
  });
});

describe("groups", () => {
  const T: Condition = { column: "yes", op: "eq", value: true };
  const F: Condition = { column: "yes", op: "eq", value: false };
  it("nests to any depth", () => {
    expect(run({ all: [{ any: [F, T] }, { not: { all: [T, F] } }] })).toBe(true);
    expect(run({ not: { not: { any: [F, { all: [T, F] }] } } })).toBe(false);
  });
  it("treats not as plain negation, including for empty fields", () =>
    expect(run({ not: { column: "noNumber", op: "gt", value: 1 } })).toBe(true));
  it("reports a broken part even when the rest already decides the result", () => {
    const broken: Condition = { column: "missing", op: "eq", value: 1 };
    expect(() => run({ any: [T, broken] })).toThrow(/"missing"/);
    expect(() => run({ all: [F, broken] })).toThrow(/"missing"/);
  });
});

describe("mistakes are errors, never false", () => {
  it.each([
    ["amount", "eq", "12000"],
    ["amount", "contains", 1],
    ["type", "gt", 1],
    ["yes", "eq", 1],
    ["day", "eq", "2026-02-31"],
    ["day", "eq", "10/05/2026"],
    ["when", "gt", "2026-05-10T10:00"],
    ["owner", "eq", "Contoso"],
    ["tags", "neq", null],
  ])("%s %s %j", (column, op, value) => expect(() => is(column, op, value)).toThrow(ConditionError));
});
