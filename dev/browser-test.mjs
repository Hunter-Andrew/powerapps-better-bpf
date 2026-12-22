// Runs the built form script and panel together in Chromium against the fake form.
// Run "npm run build" first.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const shots = process.env.SHOTS;
const site = await serve();
const browser = await chromium.launch();
const errors = [];

async function until(check, what) {
  const end = Date.now() + 8000;
  let last;
  while (Date.now() < end) {
    if (errors.length) throw new Error(`Page error while waiting for ${what}: ${errors[0]}`);
    try { if (await check()) return; } catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out: ${what}${last ? ` (${last.message})` : ""}`);
}

async function openPage(host, query = "", context) {
  const page = await (context ?? (await browser.newContext({ viewport: { width: 1280, height: 860 } }))).newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${site.url}/dev/index.html?host=${host}&${query}`);
  const panel = page.frameLocator("#panel iframe");
  const t = {
    page, panel,
    summary: (text) => until(async () => (await panel.locator(".ach-bpf-summary").first().innerText()) === text, `summary "${text}"`),
    names: () => panel.locator(".ach-bpf-name").allInnerTexts(),
    path: (expected) => until(async () => JSON.stringify(await t.names()) === JSON.stringify(expected), `path ${expected}`),
    open: (name) => panel.locator(".ach-bpf-head", { hasText: name }).click(),
    button: (name) => panel.getByRole("button", { name, exact: true }),
    field: (label) => panel.locator(".ach-bpf-field", { hasText: label }).locator("input,select,textarea").first(),
    form: (column) => page.locator(`#form [name=ach_${column}]`),
    value: (column) => page.evaluate((c) => fake.form.getAttribute(`ach_${c}`).getValue(), column),
    fill: async (label, text) => { await t.field(label).fill(text); await t.field(label).blur(); },
    alert: (pattern) => until(async () => pattern.test((await panel.getByRole("alert").allInnerTexts()).join(" ")), `alert ${pattern}`),
  };
  return t;
}

const PURCHASE = ["Intake", "Manager review", "Director approval", "Procurement", "Close out"];
const tests = {
  async "path, syncing and stage moves"(host) {
    const t = await openPage(host);
    await t.summary("Stage 2 of 5");
    await t.path(PURCHASE);
    if (shots) await t.page.screenshot({ path: `${shots}/${host}-collapsed.png` });
    assert.equal(await t.panel.locator(".ach-bpf-body").count(), 0, "starts collapsed");
    await t.open("Manager review");
    assert.equal(await t.field("Justification").getAttribute("aria-required"), "true");

    // Form to panel, unsaved.
    await t.form("amount").fill("400"); await t.form("amount").blur();
    await t.path(["Intake", "Manager review", "Procurement", "Close out"]);
    await until(async () => (await t.field("Justification").getAttribute("aria-required")) === null, "no longer required");
    await t.form("amount").fill("18000"); await t.form("amount").blur();
    await t.path(PURCHASE);
    // A script that sets a value without raising an event.
    await t.page.evaluate(() => fake.form.getAttribute("ach_costcenter").setValue("CC-7"));
    await until(async () => (await t.field("Cost Center").inputValue()) === "CC-7", "silent change picked up");

    // Blocked, then allowed.
    await t.button("Next stage →").click();
    await t.alert(/Fill in: Justification\./);
    assert.equal(await t.field("Justification").getAttribute("aria-invalid"), "true");
    if (shots) await t.page.screenshot({ path: `${shots}/${host}-blocked.png` });
    assert.equal(await t.value("activestagekey"), "manager_review");
    assert.equal(await t.page.evaluate(() => fake.saves), 0);

    // Panel to form, unsaved, running the form's own handlers.
    await t.page.evaluate(() => fake.form.getAttribute("ach_justification").addOnChange(() => (window.handlerRan = true)));
    await t.fill("Justification", "Old ones are failing");
    await until(async () => (await t.value("justification")) === "Old ones are failing", "panel edit reaches form");
    assert.equal(await t.page.evaluate(() => window.handlerRan), true);
    assert.equal(await t.page.evaluate(() => fake.saves), 0);
    await t.button("Next stage →").click();
    await t.summary("Stage 3 of 5");
    assert.equal(await t.panel.locator(".ach-bpf-body").count(), 0, "collapses after a move");
    const saved = await t.page.evaluate(() => fake.records["AAAAAAAA-0000-4000-8000-000000000001"]);
    assert.deepEqual([saved.ach_activestagekey, saved.ach_activestage, saved.ach_traversedpath, saved.ach_justification],
      ["director_approval", "Director approval", "intake,manager_review", "Old ones are failing"]);

    // Values change: past and current stay, only the future moves (R16, R17).
    await t.form("amount").fill("10"); await t.form("amount").blur();
    await t.form("requesttype").selectOption("3");
    await until(async () => (await t.value("amount")) === 10, "amount");
    await t.path(PURCHASE);
    await t.form("requesttype").selectOption("2");
    await t.path(["Intake", "Manager review", "Director approval", "Legal review", "Procurement", "Close out"]);
    assert.equal(await t.value("activestagekey"), "director_approval");

    // Back follows the traversed path; set active truncates it.
    await t.open("Director approval"); await t.button("← Back").click();
    await t.summary("Stage 2 of 5");
    assert.equal(await t.value("traversedpath"), "intake");
    await t.open("Intake"); await t.button("Set as active stage").click();
    await until(async () => (await t.value("activestagekey")) === "intake", "set active");
    assert.equal(await t.value("traversedpath"), null);
    await t.open("Intake");
    assert.equal(await t.button("← Back").count(), 0, "no Back on the first stage");
  },

  async "every field type"(host) {
    const t = await openPage(host);
    await t.summary("Stage 2 of 5");
    await t.open("Manager review");
    await t.fill("Needed By", "2027-03-04");
    await until(() => t.page.evaluate(() => fake.form.getAttribute("ach_neededby").getValue()?.getDate() === 4), "date");
    await t.panel.getByRole("button", { name: /Requester/ }).click();
    await until(async () => (await t.value("requester"))?.[0].name === "Sample person", "lookup");
    await t.button("Clear Requester").click();
    await until(async () => (await t.value("requester")) === null, "lookup cleared");
    await t.open("Procurement");
    assert.equal(await t.panel.locator(".ach-bpf-body").count(), 1, "one open at a time");
    await t.fill("Meeting On", "2027-03-04T14:30");
    await until(() => t.page.evaluate(() => fake.form.getAttribute("ach_meetingon").getValue()?.getHours() === 14), "date and time");
    await t.open("Intake");
    await t.field("Request Type").selectOption({ label: "Contract" });
    await until(async () => (await t.value("requesttype")) === 2, "choice");
    await t.fill("Amount", "-5");
    await until(async () => /Enter 0 or more/.test(await t.panel.locator(".ach-bpf-body").innerText()), "limit shown");
    assert.equal(await t.value("amount"), 18000);
    await t.fill("Amount", "12.345");
    await until(async () => (await t.value("amount")) === 12.35, "precision");
    await t.field("Request Type").selectOption({ label: "System access" });
    await t.path(["Intake", "Manager review", "Security check", "Close out"]);
    await t.open("Security check");
    await t.field("Security Approved").selectOption({ label: "No" });
    await until(async () => (await t.value("securityapproved")) === false, "yes/no");
    await t.open("Manager review");
    await t.page.evaluate(() => fake.locked.add("ach_costcenter"));
    await until(() => t.field("Cost Center").isDisabled(), "locked on the form means locked here");
    await t.page.evaluate(() => fake.form.getAttribute("ach_costcenter").setValue(null));
    await until(async () => (await t.field("Cost Center").inputValue()) === "", "cleared");
    await t.button("Next stage →").click();
    await t.alert(/Cost Center\. You cannot edit Cost Center/);
  },

  async "new record"(host) {
    const t = await openPage(host, "record=new");
    await t.summary("Stage 1 of 4");
    assert.equal(await t.page.evaluate(() => ["activestage", "activestagekey", "traversedpath"].some((c) => fake.form.getAttribute(`ach_${c}`).getIsDirty())), false, "opening writes nothing");
    await t.open("Intake");
    await t.button("Next stage →").click();
    await t.alert(/Request Type, Amount, Description/);
    await t.page.getByRole("button", { name: "Save", exact: true }).click();
    await until(async () => (await t.value("activestagekey")) === "intake", "first save writes the first stage");
    assert.equal(await t.value("activestage"), "Intake");
    await until(() => t.page.evaluate(() => fake.form.getAttribute("ach_activestagekey").getSubmitMode() === "dirty"), "submit mode restored");

    const u = await openPage(host, "record=new");
    await u.summary("Stage 1 of 4");
    await u.open("Intake");
    await u.field("Request Type").selectOption({ label: "Purchase" });
    await u.fill("Amount", "5"); await u.fill("Description", "Pens");
    await u.button("Next stage →").click();
    await u.summary("Stage 2 of 4");
    assert.deepEqual([await u.value("activestagekey"), await u.value("traversedpath"), await u.page.evaluate(() => fake.saves)], ["manager_review", "intake", 1]);
  },

  async "save failure changes nothing"(host) {
    const t = await openPage(host);
    await t.summary("Stage 2 of 5");
    await t.open("Manager review");
    await t.fill("Justification", "x");
    await until(async () => (await t.value("justification")) === "x", "edit");
    await t.page.evaluate(() => { fake.failNextSave = true; fake.saveDelay = 1500; });
    await t.button("Next stage →").click();
    // Long enough for the panel to refresh mid-save: it must not show the new stage before it is saved.
    await until(() => t.button("Next stage →").isDisabled(), "busy while saving");
    await until(async () => (await t.value("activestagekey")) === "director_approval", "new stage set on the form");
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(await t.panel.locator(".ach-bpf-summary").first().innerText(), "Stage 2 of 5");
    await t.alert(/Nothing was changed.*Simulated save failure/);
    assert.equal(await t.panel.locator(".ach-bpf-body").count(), 1, "the stage stays open");
    assert.deepEqual([await t.value("activestagekey"), await t.value("traversedpath"), await t.value("justification")], ["manager_review", "intake", "x"]);
    await t.button("Next stage →").click();
    await t.summary("Stage 3 of 5");
  },

  async "moving between records, leaving, and two tabs"(host) {
    const context = await browser.newContext();
    const [a, b] = await Promise.all([openPage(host, "", context), openPage(host, "", context)]);
    await Promise.all([a.summary("Stage 2 of 5"), b.summary("Stage 2 of 5")]);
    await a.page.bringToFront();
    await a.form("amount").fill("1"); await a.form("amount").blur();
    await a.path(["Intake", "Manager review", "Procurement", "Close out"]);
    await new Promise((r) => setTimeout(r, 700));
    assert.deepEqual(await b.names(), PURCHASE, "the other tab is not affected");
    assert.equal(await b.value("amount"), 18000);

    await a.page.evaluate(() => fake.open("AAAAAAAA-0000-4000-8000-000000000002"));
    await a.path(["Intake", "Manager review", "Security check", "Close out"]);
    await a.summary("Stage 1 of 4");
    await a.page.evaluate(() => fake.leave());
    await until(async () => (await a.page.locator("#panel iframe").count()) === 0, "panel closes on leaving");
    assert.equal(await b.page.locator("#panel iframe").count(), 1, "the other tab keeps its panel");
  },

  async "panel and button go away however the form is left"(host) {
    const ways = ["context", "list address", "other record address", "form throws", ...(host === "web" ? ["script stops"] : [])];
    await Promise.all(ways.map(async (how) => {
      const t = await openPage(host);
      await t.summary("Stage 2 of 5");
      assert.equal(await t.panel.locator(".ach-bpf-debug").count(), 0, "no connection details");
      // Staying put, including after the address gains this record's own ID, keeps it.
      await t.page.evaluate(() => history.replaceState(null, "", "?pagetype=entityrecord&etn=ach_bpftest&id=aaaaaaaa-0000-4000-8000-000000000001"));
      await new Promise((r) => setTimeout(r, 2200));
      assert.equal(await t.page.locator("#panel iframe").count(), 1, `${how}: stays while on the record`);
      if (how === "context") {
        // Leaving while the panel is still being created must not leave one behind.
        const u = await openPage(host, "slowpane=2500");
        await u.page.evaluate(() => fake.leave());
        await new Promise((r) => setTimeout(r, 3200));
        assert.equal(await u.page.locator("#panel iframe").count(), 0, "no panel after leaving early");
      }
      const left = Date.now();
      await t.page.evaluate((h) => fake.leave(h), how);
      await until(async () => (await t.page.locator("#panel iframe").count()) === 0, `${how}: panel removed`);
      if (how !== "script stops") assert.ok(Date.now() - left < 700, `${how}: took ${Date.now() - left} ms`);
      assert.equal(await t.page.evaluate(() => Xrm.App.sidePanes.getPane("ach_bpfpanel")), undefined);
    }));
  },

  async "width follows whether a stage is open"(host) {
    const t = await openPage(host);
    const width = (w) => until(async () => (await t.page.locator("#panel iframe").boundingBox()).width === w, `width ${w}`);
    await t.summary("Stage 2 of 5");
    await width(299); // 300 less the fake app's border
    await t.open("Manager review"); await width(399);
    if (shots) await t.page.screenshot({ path: `${shots}/${host}-wide.png` });
    await t.open("Intake"); await width(399);
    await t.open("Intake"); await width(299);
    if (shots) await t.page.screenshot({ path: `${shots}/${host}-narrow.png` });
    await t.open("Director approval"); await width(399);
    await t.form("amount").fill("1"); await t.form("amount").blur();
    await width(299);
    await t.open("Manager review"); await t.button("← Back").click();
    await t.summary("Stage 1 of 4"); await width(299);
    await t.open("Intake"); await width(399);
    await t.page.evaluate(() => fake.open("AAAAAAAA-0000-4000-8000-000000000002"));
    await t.path(["Intake", "Manager review", "Security check", "Close out"]);
    await width(299);
  },

  async "widths the user sets are remembered"(host) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const t = await openPage(host, "", context);
    const width = (u, w) => until(async () => (await u.page.locator("#panel iframe").boundingBox()).width === w - 1, `width ${w}`);
    const drag = (w) => t.page.evaluate((w) => fake.dragEdge(w), w);
    const saved = () => t.page.evaluate(() => JSON.parse(localStorage.getItem("ach_bpfpanel_widths")));
    const settle = () => new Promise((r) => setTimeout(r, 1000));
    await t.summary("Stage 2 of 5"); await settle();
    assert.equal(await saved(), null, "sizing it ourselves saves nothing");

    // Collapsing the pane, passing through smaller widths, is not a resize.
    await t.page.evaluate(() => (Xrm.App.sidePanes.state = 0)); await settle();
    await t.page.evaluate(() => (Xrm.App.sidePanes.state = 1)); await settle();
    const animate = (w) => t.page.evaluate((w) => Object.assign(document.getElementById("panel").style, { minWidth: w === 300 ? "" : "0", width: `${w}px` }), w);
    for (const w of [100, 1, 150, 260, 300]) { await animate(w); await new Promise((r) => setTimeout(r, w === 1 ? 1000 : 60)); }
    await settle();
    assert.equal(await saved(), null, "collapsing the pane saves nothing");
    // Neither is a change caused by the browser window.
    await t.page.setViewportSize({ width: 1000, height: 860 }); await drag(320); await settle();
    assert.equal(await saved(), null, "resizing the window saves nothing");
    await drag(300); await t.page.setViewportSize({ width: 1280, height: 860 }); await settle();

    await drag(340); await settle();
    await t.open("Manager review"); await width(t, 400); await settle();
    await drag(450); await new Promise((r) => setTimeout(r, 100)); await drag(520); await new Promise((r) => setTimeout(r, 100));
    await t.open("Manager review"); // Straight after dragging, before it has settled.
    await width(t, 340);
    await t.open("Manager review"); await width(t, 520);
    assert.deepEqual(await saved(), { open: 520, collapsed: 340 });
    const u = await openPage(host, "record=2", context);
    await u.summary("Stage 1 of 4"); await width(u, 340);
    await u.open("Intake"); await width(u, 520); await settle();
    assert.deepEqual(await saved(), { open: 520, collapsed: 340 }, "no drift");
  },

  async "narrower than the app allows"(host) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const t = await openPage(host, "", context);
    const frame = (u) => u.page.locator("#panel iframe").boundingBox();
    const width = (u, w) => until(async () => Math.abs((await frame(u)).width - w) <= 1, `width ${w}`);
    const saved = () => t.page.evaluate(() => JSON.parse(localStorage.getItem("ach_bpfpanel_widths")));
    const settle = () => new Promise((r) => setTimeout(r, 1000));
    const full = async (u) => assert.equal(await u.page.evaluate(() => Math.round(document.getElementById("form").getBoundingClientRect().right - document.getElementById("dock").getBoundingClientRect().left)), 0, "the form fills the space");
    const pull = async (u, by) => {
      const box = await frame(u);
      const [x, y] = [box.x + 4, box.y + 500];
      await u.page.mouse.move(x, y); await u.page.mouse.down();
      await u.page.mouse.move(x - by / 2, y, { steps: 4 }); await u.page.mouse.move(x - by, y, { steps: 4 });
      await u.page.mouse.up();
    };
    await t.summary("Stage 2 of 5"); await width(t, 299); await settle();

    await pull(t, -120); await width(t, 180); await full(t);
    await pull(t, -400); await width(t, 50); await full(t); await settle(); await width(t, 50);
    assert.equal((await saved()).collapsed, 50);
    const list = t.panel.locator(".ach-bpf");
    assert.ok(await list.evaluate((e) => e.scrollWidth <= e.clientWidth), "nothing is cut off");
    if (shots) await t.page.screenshot({ path: `${shots}/${host}-50px.png` });

    // Opening a stage gives its fields room, and closing it goes back.
    await t.panel.locator(".ach-bpf-mark").nth(1).click(); await width(t, 399); await full(t);
    await pull(t, 60); await width(t, 459); await settle();
    await pull(t, -400); await width(t, 299); await settle();
    assert.deepEqual(await saved(), { open: 300, collapsed: 50 });
    await t.open("Manager review"); await width(t, 50);

    // The next record does not jump back to the normal width while it loads.
    await t.page.evaluate(() => {
      window.widest = 0;
      const look = () => { const f = document.querySelector("#panel iframe"); window.widest = Math.max(window.widest, f.offsetWidth); requestAnimationFrame(look); };
      look();
      fake.open("AAAAAAAA-0000-4000-8000-000000000002");
    });
    await t.summary("Stage 1 of 4"); await settle();
    await width(t, 50);
    assert.equal(await t.page.evaluate(() => window.widest), 50);

    // Collapsing the whole side bar still works, and so does expanding it.
    await t.page.evaluate(() => (Xrm.App.sidePanes.state = 0)); await width(t, 0);
    await settle(); await width(t, 0);
    await t.page.evaluate(() => (Xrm.App.sidePanes.state = 1)); await width(t, 50);
    await settle();

    // The app's own edge takes over again when it is dragged wider.
    for (const w of [310, 340, 380]) { await t.page.evaluate((w) => fake.dragEdge(w), w); await new Promise((r) => setTimeout(r, 60)); }
    await width(t, 379); await settle();
    assert.ok(Math.abs((await saved()).collapsed - 380) <= 1, JSON.stringify(await saved()));

    // Keyboard, a new page, and leaving.
    await t.panel.getByRole("separator").focus();
    for (let i = 0; i < 10; i++) await t.page.keyboard.press("ArrowRight");
    await until(async () => (await saved()).collapsed < 190, "arrow keys");
    const u = await openPage(host, "", context);
    await u.summary("Stage 2 of 5"); await width(u, (await saved()).collapsed); await full(u);
    await u.page.evaluate(() => fake.leave());
    await until(async () => (await u.page.locator("#panel iframe").count()) === 0, "panel removed");
    await until(() => u.page.evaluate(() => !document.querySelector("[data-ach-bpf-narrow],#ach_bpfpanel_narrow")), "nothing left behind");
  },

  async "an app update that defeats the narrow width"(host) {
    const updates = {
      "minimum enforced harder": () => document.head.insertAdjacentHTML("beforeend", "<style>html body #dock #panel{min-width:300px!important}</style>"),
      "form no longer fills the space": () => (document.getElementById("form").style.flex = "0 0 932px"),
      "panes placed another way": () => { document.getElementById("dock").style.cssText = "position:absolute;left:932px;top:41px;bottom:0"; },
      "page cannot be changed": () => { document.head.append = () => { throw new Error("Simulated"); }; },
      "minimum enforced by script": () => { const p = document.getElementById("panel"); setInterval(() => p.style.setProperty("width", "300px", "important"), 50); },
    };
    await Promise.all(Object.entries(updates).map(async ([name, update]) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
      await context.addInitScript(() => localStorage.setItem("ach_bpfpanel_widths", JSON.stringify({ collapsed: 60, open: 400 })));
      const t = await openPage(host, "record=none", context);
      await t.page.evaluate(update);
      await t.page.evaluate(() => fake.open("AAAAAAAA-0000-4000-8000-000000000001"));
      await t.summary("Stage 2 of 5");
      await new Promise((r) => setTimeout(r, 3500));
      const width = async () => Math.round((await t.page.locator("#panel iframe").boundingBox()).width);
      assert.equal(await width(), 299, `${name}: normal width`);
      assert.equal(await t.page.evaluate(() => document.querySelectorAll("[data-ach-bpf-narrow],#ach_bpfpanel_narrow").length), 0, `${name}: nothing left behind`);
      await t.open("Manager review");
      await t.fill("Justification", "Still works");
      await until(async () => (await t.value("justification")) === "Still works", `${name}: panel still works`);
      if (name !== "minimum enforced by script") await until(async () => (await width()) === 399, `${name}: wider for a stage`);
    }));
  },

  async "a collapsed side bar stays collapsed"(host) {
    const t = await openPage(host);
    const state = () => t.page.evaluate(() => Xrm.App.sidePanes.state);
    const again = async () => {
      await t.page.evaluate(() => fake.leave());
      await until(async () => (await t.page.locator("#panel iframe").count()) === 0, "panel removed");
      await t.page.evaluate(() => fake.open("AAAAAAAA-0000-4000-8000-000000000001"));
      await t.summary("Stage 2 of 5");
      await new Promise((r) => setTimeout(r, 700));
    };
    await t.summary("Stage 2 of 5");
    assert.equal(await state(), 1);
    await t.page.evaluate(() => (Xrm.App.sidePanes.state = 0));
    await new Promise((r) => setTimeout(r, 700));
    await again(); assert.equal(await state(), 0);
    await again(); assert.equal(await state(), 0, "and does not forget");
    await t.page.evaluate(() => (Xrm.App.sidePanes.state = 1));
    await new Promise((r) => setTimeout(r, 700));
    await again(); assert.equal(await state(), 1);
  },

  async "finish and reopen"(host) {
    const t = await openPage(host);
    await t.summary("Stage 2 of 5");
    await t.page.evaluate(() => { const s = (c, v) => fake.form.getAttribute(`ach_${c}`).setValue(v); s("activestagekey", "close_out"); s("traversedpath", "intake,procurement"); });
    await t.summary("Stage 3 of 3");
    await t.open("Close out");
    assert.equal(await t.button("Next stage →").count(), 0);
    await t.button("Finish").click();
    await t.summary("Complete");
    assert.ok(await t.page.evaluate(() => fake.form.getAttribute("ach_completedon").getValue() instanceof Date));
    if (shots) await t.page.screenshot({ path: `${shots}/${host}-complete.png` });
    await t.open("Close out"); await t.button("Set as active stage").click();
    await t.summary("Stage 3 of 3");
    assert.deepEqual([await t.value("completedon"), await t.value("traversedpath")], [null, "intake,procurement"]);
  },

  async "finish with deactivation"(host) {
    const atEnd = () => { const s = (c, v) => fake.form.getAttribute(`ach_${c}`).setValue(v); s("activestagekey", "close_out"); };
    const t = await openPage(host, "finish=2");
    await t.summary("Stage 2 of 5");
    await t.page.evaluate(atEnd);
    await t.summary("Stage 2 of 2");
    await t.open("Close out");
    await t.page.evaluate(() => (fake.failNextUpdate = true));
    await t.button("Finish").click();
    await t.alert(/Simulated update failure/);
    await t.button("Finish").click();
    await t.summary("Complete (read-only)");
    const update = await t.page.evaluate(() => fake.lastUpdate.data);
    assert.deepEqual([update.statecode, update.statuscode], [1, 2]);
    await t.open("Close out");
    assert.equal(await t.button("Set as active stage").count(), 0);

    // Reactivate from the panel.
    await t.page.evaluate(() => (fake.failNextUpdate = true));
    const dialog = t.panel.getByRole("dialog");
    const confirm = () => dialog.getByRole("button", { name: "Reactivate" }).click();
    assert.equal(await t.panel.getByText("Status reason").count() && (await t.panel.getByText("Status reason").isVisible()), false, "no status reason until asked");
    await t.button("Reactivate").click();
    if (shots) await t.page.screenshot({ path: `${shots}/${host}-reactivate.png` });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await dialog.count(), 0, "cancel closes it");
    await t.summary("Complete (read-only)");
    await t.button("Reactivate").click(); await confirm();
    await t.alert(/Simulated update failure/);
    await t.button("Reactivate").click(); await confirm();
    await t.summary("Stage 2 of 2");
    const back = await t.page.evaluate(() => fake.lastUpdate.data);
    assert.deepEqual([back.statecode, back.statuscode, back.ach_completedon], [0, 1, null], "the default is offered first");

    // With another active status reason, and with another inactive one from the config.
    await t.open("Close out"); await t.button("Finish").click();
    await t.summary("Complete (read-only)");
    await t.open("Close out");
    await t.button("Reactivate").click();
    assert.deepEqual(await dialog.locator("option").allInnerTexts(), ["Active", "On Hold"]);
    await dialog.locator("select").selectOption({ label: "On Hold" });
    await confirm();
    await t.summary("Stage 2 of 2");
    assert.equal(await t.page.evaluate(() => fake.lastUpdate.data.statuscode), 302570000);

    // Activate from the command bar, whether or not the form keeps its type up to date.
    for (const stale of [undefined, false, true]) {
      await t.open("Close out"); await t.button("Finish").click();
      await t.summary("Complete (read-only)");
      await t.page.evaluate((s) => { fake.staleFormType = s; return fake.activate("AAAAAAAA-0000-4000-8000-000000000001"); }, stale);
      await t.summary("Stage 2 of 2");
      await t.page.evaluate(() => (fake.staleFormType = undefined));
    }
    assert.notEqual(await t.value("completedon"), null, "reactivating writes nothing by itself");
    await t.page.getByRole("button", { name: "Save", exact: true }).click();
    await until(async () => (await t.value("completedon")) === null, "the next save clears the old completion");
    await t.open("Close out"); await t.button("Finish").click();
    await t.summary("Complete (read-only)");

    // Only one active status reason: nothing to choose.
    const only = await openPage(host, "finish=302570001&record=none");
    await only.page.route("**/*StatusAttributeMetadata*", (route) => route.fulfill({ json: { value: [{ OptionSet: { Options: [{ Value: 1, State: 0 }, { Value: 302570001, State: 1 }] } }] } }));
    await only.page.evaluate(() => fake.open("AAAAAAAA-0000-4000-8000-000000000001"));
    await only.summary("Stage 2 of 5");
    await only.page.evaluate(atEnd);
    await only.summary("Stage 2 of 2");
    await only.open("Close out"); await only.button("Finish").click();
    await only.summary("Complete (read-only)");
    assert.equal(await only.page.evaluate(() => fake.lastUpdate.data.statuscode), 302570001);
    await only.open("Close out");
    await only.button("Reactivate").click(); // Nothing to choose, so it does not ask.
    await only.summary("Stage 2 of 2");

    for (const [status, reason] of [["99", /99 does not exist/], ["1", /not an inactive status/]]) {
      const u = await openPage(host, `finish=${status}`);
      await u.alert(reason);
      await u.page.evaluate(atEnd);
      await u.summary("Stage 2 of 2");
      await u.open("Close out"); await u.button("Finish").click();
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await u.page.evaluate(() => fake.lastUpdate), null);
    }
  },

  async "bad data and setup"(host) {
    const t = await openPage(host);
    await t.summary("Stage 2 of 5");
    const set = (c, v) => t.page.evaluate(([c, v]) => fake.form.getAttribute(`ach_${c}`).setValue(v), [c, v]);
    await set("traversedpath", "close_out,typo,,manager_review,close_out");
    await t.path(["Close out", "typo", "Manager review", "Close out", "Manager review", "Director approval", "Procurement", "Close out"]);
    await set("activestagekey", "wrong");
    await t.alert(/"wrong", is not in the BPF\. Contact an administrator/);
    await t.open("wrong");
    assert.equal(await t.button("Next stage →").count(), 0);
    await t.button("← Back").click();
    await until(async () => (await t.value("activestagekey")) === "close_out", "back from unknown stage");
    assert.equal(await t.value("traversedpath"), "close_out,typo,,manager_review,close_out".replace(",,", ",").replace(/,close_out$/, ""));

    const [u, v, w] = await Promise.all([
      openPage(host, "omit=ach_costcenter"), openPage(host, "omit=ach_traversedpath"), openPage(host, "omit=ach_requesttype"),
    ]);
    await u.summary("Stage 2 of 5");
    await u.open("Manager review"); await u.button("Next stage →").click();
    await u.alert(/ach_costcenter.*not on the form/);
    assert.equal(await u.page.evaluate(() => fake.saves), 0);
    await v.alert(/ach_traversedpath.*must be on the form/);
    assert.equal((await v.names()).length, 0);
    await w.alert(/path after "Manager review" is unknown.*ach_requesttype/);

    const x = await openPage(host);
    await x.summary("Stage 2 of 5");
    await x.page.evaluate(() => { fake.readOnly = true; });
    await x.summary("Stage 2 of 5 (read-only)");
    await x.open("Manager review");
    assert.ok(await x.field("Cost Center").isDisabled());
    assert.equal(await x.button("Next stage →").count(), 0);
  },
};

const jobs = ["web", "pcf"].flatMap((host) => Object.entries(tests).map(([name, run]) => ({ name: `${host}: ${name}`, run: () => run(host) })));
let failed = 0;
// A few at a time, so timing-sensitive tests are not starved.
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = jobs.shift()); ) {
    try { await job.run(); console.log(`ok    ${job.name}`); }
    catch (e) { failed++; console.log(`FAIL  ${job.name}\n      ${e.message}`); }
  }
}));
await browser.close();
site.close();
if (errors.length) console.log("Page errors:", [...new Set(errors)]);
console.log(failed || errors.length ? `${failed} failed` : "All browser tests passed");
process.exit(failed || errors.length ? 1 : 0);
