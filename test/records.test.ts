import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { checkRecords, lostRecordsQuery } from "../src/core/records";
import type { BPFConfig } from "../src/core/types";

const config: BPFConfig = JSON.parse(readFileSync("config/sample.bpf.json", "utf8"));
const known = config.stages[0].key;

it("accepts records on stages the config has, spaces around the key included", () =>
  expect(checkRecords(config, [{ key: known, active: true, count: 3 }, { key: ` ${known} `, active: true, count: 1 }])).toEqual([]));

it("names each missing stage once, with its active and inactive records", () =>
  expect(
    checkRecords(config, [
      { key: "legal", active: true, count: 14 },
      { key: "legal", active: false, count: 2 },
      { key: "old", active: false, count: 1 },
    ]),
  ).toEqual([
    `Stage "legal" is not in this config, but 14 active and 2 inactive records are on it.`,
    `Stage "old" is not in this config, but 1 inactive record is on it.`,
  ]));

it("asks only for records on other stages", () => {
  const query = lostRecordsQuery(config, true);
  expect(query).toContain(`<entity name="${config.primaryEntityLogicalName}">`);
  for (const { key } of config.stages) expect(query).toContain(`<condition attribute="${config.columns.activeStageKey}" operator="ne" value="${key}"/>`);
  expect(query).toContain(`operator="not-null"`);
  expect(query).toContain("statecode");
  expect(lostRecordsQuery(config, false)).not.toContain("statecode");
});

it("escapes stage keys in the query", () =>
  expect(lostRecordsQuery({ ...config, stages: [{ key: `r&d"<`, name: "R&D", next: null }] }, true)).toContain(`value="r&amp;d&quot;&lt;"`));
