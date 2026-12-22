// Runs the packed config check page against a stand-in for the Dataverse Web API.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const file = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [html, sample] = await Promise.all([file("../build/solutions/BetterBPF/WebResources/ach_/betterbpf/check.html"), file("../config/sample.bpf.json")]);
const c = (LogicalName, AttributeType, more) => ({ LogicalName: `contoso_${LogicalName}`, AttributeType, DisplayName: { UserLocalizedLabel: { Label: LogicalName } }, ...more });
const options = (...list) => ({ OptionSet: { Options: list.map(([Value, State]) => ({ Value, State })) } });
const TYPED = {
  String: ["description", "costcenter", "overbudgetreason", "activestage", "activestagekey"].map((n) => c(n, "String", { MaxLength: 100 })),
  Memo: ["latebookingreason", "justification", "closingnotes", "traversedpath"].map((n) => c(n, "Memo", { MaxLength: 2000 })),
  DateTime: [c("tripstart", "DateTime", { Format: "DateOnly" }), c("bookby", "DateTime", { Format: "DateOnly" }), c("completedon", "DateTime", { Format: "DateAndTime" })],
  Picklist: [c("requesttype", "Picklist", options([1], [2], [3]))],
  State: [{ ...c("", "State", options([0], [1])), LogicalName: "statecode" }],
  Status: [{ ...c("", "Status", options([1, 0], [2, 1])), LogicalName: "statuscode" }],
};
const ALL = [...Object.values(TYPED).flat(), c("amount", "Money"), c("budget", "Money"), c("vendor", "Lookup"), c("contractapproved", "Boolean"),
  c("tags", "Virtual", { AttributeTypeName: { Value: "MultiSelectPicklistType" } }), c("vendorname", "String", { AttributeOf: "contoso_vendor" })];

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("https://org.example/**", async (route) => {
  const url = decodeURIComponent(route.request().url());
  assert.equal(route.request().method(), "GET", "changes nothing");
  if (url.endsWith("check.html")) return route.fulfill({ contentType: "text/html", body: html });
  if (!url.includes("/api/")) return route.fulfill({ status: 404 });
  if (!url.includes("'contoso_request'")) return route.fulfill({ status: 404, json: {} });
  const type = /CRM\.(\w+)AttributeMetadata/.exec(url)?.[1];
  return route.fulfill({ json: { value: type ? TYPED[type] : ALL } });
});
await page.goto("https://org.example/WebResources/ach_/betterbpf/check.html");
const choose = async (text, expected) => {
  await page.locator("#file").setInputFiles({ name: "request.bpf.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await page.locator("#result", { hasText: expected }).waitFor({ timeout: 5000 });
};

await choose("{ nope", "not valid JSON");
await choose(sample.replace('"startStage": "intake"', '"startStage": "intak"'), '"startStage" is "intak", which does not exist');
await choose(sample.replace("contoso_request\"", "contoso_other\""), "The table does not exist in this environment");
await choose(sample.replaceAll("contoso_vendor", "contoso_tags").replace("contoso_closingnotes", "contoso_closing"), 'Column "contoso_closing" does not exist');
assert.match(await page.locator("#result").innerText(), /MultiSelectPicklist cannot be shown/);
assert.equal(await page.locator("#result a").count(), 0, "no script while there are problems");

await choose(sample, "No problems found");
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/check.png`, fullPage: true });
assert.match(await page.locator("#result").innerText(), /bookby \(contoso_bookby\)/);
const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#result a").click()]);
assert.equal(download.suggestedFilename(), "request.bpf.config.js");
const window = {};
new Function("window", await readFile(await download.path(), "utf8"))(window);
const { $schema: _, ...expected } = JSON.parse(sample);
assert.deepEqual(window.BetterBPFConfigs, { contoso_request: expected });
assert.deepEqual(errors, []);
await browser.close();
console.log("Config check page tests passed");
