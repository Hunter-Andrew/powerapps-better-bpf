import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { conditionKinds, readTyped, tryOut } from "../src/diagram/trial";

it("trying out values without a table does not object to a lookup's view", () => {
  const config = JSON.parse(readFileSync("config/sample.bpf.json", "utf8"));
  config.stages[0].fields.push({ column: "contoso_site", view: "22222222-3333-4444-5555-666666666666" });
  const trial = tryOut(config, readTyped({}, conditionKinds(config, null)));
  expect(trial.fields.get("intake")?.get("contoso_site")?.error).toBeUndefined();
});
