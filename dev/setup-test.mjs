// Runs the packed test setup page against a stand-in for the Dataverse Web API.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const html = await readFile(new URL("../build/solutions/BetterBPFTest/WebResources/ach_/betterbpf/setup.html", import.meta.url), "utf8");
const config = await readFile(new URL("../config/test.bpf.json", import.meta.url), "utf8");
const FORM = `<form><tabs><tab name="general"><columns><column width="100%"><sections><section name="s"><rows><row><cell id="{1}"><control id="ach_name" classid="{4273EDBD-AC1D-40D3-9FB2-095C621B552D}" datafieldname="ach_name" /></cell></row></rows></section></sections></column></columns></tab></tabs></form>`;

const state = { table: false, columns: new Set(), reasons: [1, 2], form: FORM, posts: [], fail: null };
const browser = await chromium.launch();
const page = await browser.newPage();
await page.route("https://org.example/**", async (route) => {
  const request = route.request();
  const path = decodeURIComponent(new URL(request.url()).pathname);
  const body = request.postDataJSON();
  const json = (value, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
  if (path.endsWith("setup.html")) return route.fulfill({ contentType: "text/html", body: html });
  if (!path.startsWith("/api/")) return route.fulfill({ status: 404 });
  if (request.method() !== "GET") state.posts.push({ path, body, headers: request.headers() });
  if (state.fail && path.includes(state.fail)) return json({ error: { message: "Simulated: no permission" } }, 403);
  if (path.endsWith("/organizations")) return json({ value: [{ languagecode: 1033 }] });
  if (path.endsWith("/EntityDefinitions")) {
    if (request.method() === "POST") { state.table = true; state.columns.add("ach_name"); return route.fulfill({ status: 204 }); }
    return json({ value: state.table ? [{}] : [] });
  }
  if (path.endsWith("StatusAttributeMetadata")) return json({ value: [{ OptionSet: { Options: state.reasons.map((Value) => ({ Value })) } }] });
  if (path.endsWith("/InsertStatusValue")) { state.reasons.push(body.Value); return json({ NewOptionValue: body.Value }); }
  if (path.endsWith("/Attributes")) {
    if (request.method() === "POST") { state.columns.add(body.SchemaName.toLowerCase()); return route.fulfill({ status: 204 }); }
    return json({ value: [...state.columns].map((LogicalName) => ({ LogicalName })) });
  }
  if (path.endsWith("/RelationshipDefinitions")) { state.columns.add(body.Lookup.SchemaName.toLowerCase()); return route.fulfill({ status: 204 }); }
  if (path.includes("/systemforms(")) { state.form = body.formxml; return route.fulfill({ status: 204 }); }
  if (path.endsWith("/systemforms")) return json({ value: [{ formid: "f", name: "Information", formxml: state.form }] });
  if (path.endsWith("/PublishXml")) return route.fulfill({ status: 204 });
  return json({}, 404);
});

const run = async (expected) => {
  await page.goto("https://org.example/WebResources/ach_/betterbpf/setup.html");
  await page.getByRole("button").click();
  await page.locator("li", { hasText: expected }).waitFor({ timeout: 5000 });
};

state.fail = "RelationshipDefinitions";
await run("Stopped. POST RelationshipDefinitions: 403 Simulated: no permission");
state.fail = null;
await run("The test table is ready");

assert.ok(state.reasons.includes(JSON.parse(config).finish.statusReason), "the configured status reason exists");
const used = new Set(config.match(/ach_[a-z]+/g).filter((n) => n !== "ach_bpftest"));
const onForm = [...state.form.matchAll(/datafieldname="([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual([...used].filter((n) => !onForm.includes(n)), [], "every configured column is on the form");
const ids = [...state.form.matchAll(/<control id="([^"]+)"/g)].map((m) => m[1]);
assert.equal(new Set(ids).size, ids.length, "control IDs are unique");
assert.deepEqual(ids.filter((n) => /^ach_activestage\d$/.test(n)).length, 2, "a panel on each of two tabs");
const uniqueIds = [...state.form.matchAll(/uniqueid="([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual([...state.form.matchAll(/forControl="([^"]+)"/g)].map((m) => m[1]).sort(), uniqueIds.sort());
const manifest = await readFile(new URL("../build/solutions/BetterBPF/Controls/ach_ach.BPFPanel/ControlManifest.xml", import.meta.url), "utf8");
assert.match(manifest, /property name="stage"[^>]*usage="bound"/);
assert.equal((state.form.match(/name="ach_ach\.BPFPanel"><parameters><stage>ach_activestage<\/stage>/g) ?? []).length, 6, "for browser, phone and tablet");
assert.deepEqual([...state.form.matchAll(/<column width="(\d+)%"/g)].map((m) => m[1]), ["70", "30", "30", "70"]);
assert.ok(!state.form.includes("classid=\"{undefined}\""));
assert.equal((state.form.match(/<Library /g) ?? []).length, 2);
assert.match(state.form, /<Handler functionName="ach\.BetterBPF\.onLoad" libraryName="ach_\/betterbpf\/form\.js"[^>]*passExecutionContext="true"/);
assert.ok(state.posts.filter((p) => /Definitions/.test(p.path)).every((p) => p.headers["mscrm.solutionuniquename"] === "BetterBPFTest"));
assert.equal(state.posts.filter((p) => p.path.endsWith("/EntityDefinitions")).length, 1, "a second run does not create the table again");

assert.match(state.form, /<Handler [^>]*parameters=""/);
const before = state.form;
state.form = before.replace('parameters=""', 'parameters="{&quot;debug&quot;: true}"');
state.posts = [];
await run("The test table is ready");
assert.equal(state.form, before, "running again changes nothing on the form");
assert.deepEqual(state.posts.map((p) => p.path.split("/").pop()), ["systemforms(f)", "PublishXml"]);
await browser.close();
console.log("Setup page tests passed");
