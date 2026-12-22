// Runs the built form script and panel together in Chromium against the fake form.
// Run "npm run build:all" first.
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

async function openPage(query = "", context) {
  const page = await (context ?? (await browser.newContext({ viewport: { width: 1280, height: 860 } }))).newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${site.url}/dev/index.html?${query}`);
  const panel = page.locator(".page").last().locator(".tab:not([hidden]) .host");
  const t = {
    page, panel,
    summary: (text) => until(async () => (await panel.locator(".ach-bpf-summary").first().innerText()) === text, `summary "${text}"`),
    names: () => panel.locator(".ach-bpf-name").allInnerTexts(),
    path: (expected) => until(async () => JSON.stringify(await t.names()) === JSON.stringify(expected), `path ${expected}`),
    open: (name) => panel.locator(".ach-bpf-head", { hasText: name }).click(),
    button: (name) => panel.getByRole("button", { name, exact: true }),
    field: (label) => panel.locator(".ach-bpf-field", { hasText: label }).locator("input,select,textarea").first(),
    form: (column) => page.locator(".page").last().locator(`.fields [name=ach_${column}]`),
    value: (column) => page.evaluate((c) => fake.form.getAttribute(`ach_${c}`).getValue(), column),
    fill: async (label, text) => { await t.field(label).fill(text); await t.field(label).blur(); },
    alert: (pattern) => until(async () => pattern.test((await panel.getByRole("alert").allInnerTexts()).join(" ")), `alert ${pattern}`),
  };
  return t;
}

const PURCHASE = ["Intake", "Manager review", "Director approval", "Procurement", "Close out"];
const tests = {
  async "path, syncing and stage moves"() {
    const t = await openPage();
    await t.summary("Stage 2 of 5");
    await t.path(PURCHASE);
    if (shots) await t.page.screenshot({ path: `${shots}/collapsed.png` });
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
    if (shots) await t.page.screenshot({ path: `${shots}/blocked.png` });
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

  async "every field type"() {
    const t = await openPage();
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

  async "new record"() {
    const t = await openPage("record=new");
    await t.summary("Stage 1 of 4");
    assert.equal(await t.page.evaluate(() => ["activestage", "activestagekey", "traversedpath"].some((c) => fake.form.getAttribute(`ach_${c}`).getIsDirty())), false, "opening writes nothing");
    await t.open("Intake");
    await t.button("Next stage →").click();
    await t.alert(/Request Type, Amount, Description/);
    await t.page.getByRole("button", { name: "Save", exact: true }).click();
    await until(async () => (await t.value("activestagekey")) === "intake", "first save writes the first stage");
    assert.equal(await t.value("activestage"), "Intake");
    await until(() => t.page.evaluate(() => fake.form.getAttribute("ach_activestagekey").getSubmitMode() === "dirty"), "submit mode restored");

    const u = await openPage("record=new");
    await u.summary("Stage 1 of 4");
    await u.open("Intake");
    await u.field("Request Type").selectOption({ label: "Purchase" });
    await u.fill("Amount", "5"); await u.fill("Description", "Pens");
    await u.button("Next stage →").click();
    await u.summary("Stage 2 of 4");
    assert.deepEqual([await u.value("activestagekey"), await u.value("traversedpath"), await u.page.evaluate(() => fake.saves)], ["manager_review", "intake", 1]);
  },

  async "save failure changes nothing"() {
    const t = await openPage();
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

  async "moving between records, leaving, and two tabs"() {
    const context = await browser.newContext();
    const [a, b] = await Promise.all([openPage("", context), openPage("", context)]);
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
    assert.equal(await a.page.locator(".ach-bpf").count(), 0, "the panel goes with the form");
    await b.summary("Stage 2 of 5");
  },

  async "stays in view while the form scrolls"() {
    const t = await openPage("", await browser.newContext({ viewport: { width: 1280, height: 600 } }));
    const box = () => t.panel.locator(".ach-bpf").boundingBox();
    const scroll = (y) => t.page.evaluate((y) => (document.querySelector(".scroll").scrollTop = y), y);
    const view = await t.page.locator(".scroll").boundingBox();
    const near = (actual, expected, what) => until(async () => Math.abs((await actual()) - expected) <= 1, what);
    await t.summary("Stage 2 of 5");
    const start = await box();
    await scroll(200);
    await near(async () => (await box()).y, view.y + 8, "held at the top");
    const held = await box();
    assert.deepEqual([held.x, held.width], [start.x, start.width], "same place and width across");
    if (shots) await t.page.screenshot({ path: `${shots}/pinned.png` });

    // It works while held, and a long stage scrolls inside it.
    await t.open("Manager review");
    await t.fill("Justification", "Typed while held");
    await until(async () => (await t.value("justification")) === "Typed while held", "edit while held");
    await near(async () => (await box()).y, view.y + 8, "still held with a stage open");
    const open = await box();
    assert.ok(open.y + open.height <= 600, "fits in the window");

    // A narrower window, then back to the top.
    await t.page.setViewportSize({ width: 1000, height: 600 });
    await until(async () => { const [b, h] = [await box(), await t.panel.boundingBox()]; return Math.abs(b.x - h.x) <= 1 && Math.abs(b.width - h.width) <= 1; }, "follows its column");
    await scroll(0);
    await near(async () => (await box()).y, start.y, "back in its place");
    assert.equal(await t.panel.locator(".ach-bpf").evaluate((e) => e.style.position), "");

    // On another form tab the first one must not stay on top.
    await scroll(200);
    await until(() => t.panel.locator(".ach-bpf").evaluate((e) => e.style.position === "fixed"), "held again");
    await t.page.getByRole("button", { name: "More" }).click();
    assert.equal(await t.page.locator(".ach-bpf:visible").count(), 1);
  },

  async "stays in view however the page is built"() {
    const cases = {
      "moved by the page": ["following", () => (document.querySelector(".tab").style.transform = "translateX(0)")],
      "clipped by the page": ["following", () => (document.querySelector(".column.bpf .section").style.clipPath = "inset(0)")],
      "clipped, without hidden overflow": ["sticky", () => Object.assign(document.querySelector(".column.bpf .section").style, { clipPath: "inset(0)", overflow: "visible" })],
      "column no taller than its content": ["following", () => { document.querySelector(".tab").style.alignItems = "flex-start"; document.querySelector(".tab").style.transform = "translateX(0)"; }],
      "its own box scrolls": ["following", () => { document.querySelector(".column.bpf .section").style.overflow = "auto"; document.querySelector(".tab").style.transform = "translateX(0)"; }],
    };
    await Promise.all(Object.entries(cases).map(async ([name, [way, change]]) => {
      const t = await openPage("debug", await browser.newContext({ viewport: { width: 1280, height: 600 } }));
      const box = () => t.panel.locator(".ach-bpf").boundingBox();
      const scroll = (y) => t.page.evaluate((y) => (document.querySelector(".scroll").scrollTop = y), y);
      const size = () => t.page.evaluate(() => document.querySelector(".scroll").scrollHeight);
      const near = (expected, what) => until(async () => Math.abs((await box()).y - expected) <= 2, `${name}: ${what}`);
      const view = await t.page.locator(".scroll").boundingBox();
      await t.summary("Stage 2 of 5");
      const [start, before] = [await box(), await size()];
      await t.page.evaluate(change);
      await scroll(200); await near(view.y + 8, "in view");
      await scroll(350); await near(view.y + 8, "in view further down");
      assert.match(await t.panel.innerText(), new RegExp(`stays in view: ${way}`), name);
      assert.equal(await size(), before, `${name}: the form is no taller`);
      if (shots && name === "moved by the page") await t.page.screenshot({ path: `${shots}/following.png` });
      await t.open("Manager review"); await t.fill("Justification", name);
      await until(async () => (await t.value("justification")) === name, `${name}: still works`);
      await new Promise((r) => setTimeout(r, 1200));
      await near(view.y + 8, "in view with a stage open");
      // The form gets shorter: the panel's place must not keep it tall.
      await t.page.evaluate(() => [...document.querySelectorAll(".fields label")].slice(-3).forEach((l) => l.remove()));
      await until(async () => (await size()) < before - 100, `${name}: the form can get shorter`);
      await scroll(0); await near(start.y, "back in its place");
    }));
  },

  async "labels go above fields in a narrow column"() {
    const t = await openPage();
    await t.open("Manager review");
    const place = () => t.panel.locator(".ach-bpf-field").evaluateAll((all) => all.map((f) => {
      const [label, input] = [f.querySelector("label"), f.querySelector("input,select,textarea,.ach-bpf-lookup")].map((e) => e.getBoundingClientRect());
      return { above: label.bottom <= input.top, share: input.width / f.clientWidth };
    }));
    const narrow = await place();
    assert.equal(narrow.length, 14);
    assert.ok(narrow.every((f) => f.above && f.share > 0.99), "above, and the field takes the full width");
    await t.page.setViewportSize({ width: 2200, height: 860 });
    await until(async () => (await place()).every((f) => !f.above && f.share < 0.9), "beside when there is room");
  },

  async "a stage taller than the window"() {
    // On a long form and a short one, whether or not the page allows the panel to be held.
    for (const [short, transform] of [[false, ""], [false, "translateX(0)"], [true, ""], [true, "translateX(0)"]]) {
      const name = `${short ? "short" : "long"} form, ${transform ? "following" : "held"}`;
      const t = await openPage("", await browser.newContext({ viewport: { width: 1280, height: 600 } }));
      await t.summary("Stage 2 of 5");
      await t.page.evaluate(([short, transform]) => {
        document.querySelector(".tab").style.transform = transform;
        if (!short) return;
        [...document.querySelectorAll(".fields label")].slice(4).forEach((l) => l.remove());
        document.querySelector(".tab").style.padding = 0; // So that the form only scrolls because of the panel.
      }, [short, transform]);
      const panel = t.panel.locator(".ach-bpf");
      await t.open("Manager review");
      if (!short) await t.page.evaluate(() => (document.querySelector(".scroll").scrollTop = 200));
      await new Promise((r) => setTimeout(r, 1300));
      const size = () => panel.evaluate((e) => [e.offsetHeight, e.scrollHeight > e.clientHeight]);
      const [height, inner] = await size();
      assert.ok(inner && height < 600, `${name}: fits, and scrolls inside (${height})`);
      const seen = await panel.evaluate(async (e) => { const all = new Set(); for (let i = 0; i < 60; i++) { all.add(e.offsetHeight); await new Promise(requestAnimationFrame); } return all.size; });
      assert.equal(seen, 1, `${name}: does not flicker`);
      // The wheel reaches the last field and the buttons.
      const b = await panel.boundingBox();
      await t.page.mouse.move(b.x + 40, b.y + 200);
      await t.page.mouse.wheel(0, 5000);
      const next = t.button("Next stage →");
      await until(async () => { const n = await next.boundingBox(); return n.y >= b.y && n.y + n.height <= 600; }, `${name}: Next can be reached`);
      if (shots) await t.page.screenshot({ path: `${shots}/tall-${short ? "short" : "long"}-${transform ? "following" : "held"}.png` });
      await t.fill("Closing Notes", name);
      await until(async () => (await t.value("closingnotes")) === name, `${name}: last field works`);
      await next.click();
      await t.alert(/Fill in: Justification/);
      await t.fill("Justification", "x"); await next.click();
      await t.summary("Stage 3 of 5");
    }
  },

  async "keeps clear of a header drawn over the form"() {
    for (const change of ["", "translateX(0)"]) {
      const t = await openPage("", await browser.newContext({ viewport: { width: 1280, height: 600 } }));
      await t.summary("Stage 2 of 5");
      const view = await t.page.locator(".scroll").boundingBox();
      await t.page.evaluate((c) => {
        document.querySelector(".tab").style.transform = c;
        document.querySelector(".page").insertAdjacentHTML("beforeend", '<div id="cover" style="position:absolute;inset:29px 0 auto;height:60px;z-index:2;background:#ddd"></div>');
        document.querySelector(".scroll").scrollTop = 300;
      }, change);
      await until(async () => { const y = (await t.panel.locator(".ach-bpf").boundingBox()).y - view.y; return y >= 60 && y <= 80; }, `below the header (${change || "held"})`);
    }
  },

  async "phone"() {
    const { devices } = createRequire(import.meta.url)("playwright");
    const { defaultBrowserType: _, ...phone } = devices["iPhone 13"];
    const t = await openPage("finish=302570001", await browser.newContext(phone));
    await t.summary("Stage 2 of 5");
    await t.path(PURCHASE); // Every stage shows straight away.
    await t.panel.locator(".ach-bpf").scrollIntoViewIfNeeded();
    if (shots) await t.page.screenshot({ path: `${shots}/phone.png` });
    await t.open("Manager review");
    await t.fill("Justification", "From a phone");
    await t.button("Next stage →").tap();
    await t.summary("Stage 3 of 5");
    await t.open("Director approval");
    assert.ok(await t.panel.locator(".ach-bpf").evaluate((e) => e.scrollWidth <= e.clientWidth), "nothing is cut off");
    await t.page.evaluate(() => (document.querySelector(".scroll").scrollTop = 1e4));
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await t.panel.locator(".ach-bpf").evaluate((e) => e.style.position), "", "not held on a phone");
  },

  async "on more than one form tab"() {
    const t = await openPage();
    await t.summary("Stage 2 of 5");
    await t.open("Manager review"); await t.fill("Justification", "First tab");
    await t.page.getByRole("button", { name: "More" }).click();
    await t.summary("Stage 2 of 5");
    await t.open("Manager review");
    await until(async () => (await t.field("Justification").inputValue()) === "First tab", "unsaved edits show on both");
    await t.button("Next stage →").click();
    await t.summary("Stage 3 of 5");
    await t.page.getByRole("button", { name: "General" }).click();
    await t.summary("Stage 3 of 5");
  },

  async "a record in a dialog over another"() {
    const t = await openPage("debug");
    await t.summary("Stage 2 of 5");
    const behind = t.page.locator(".page").first().locator(".tab:not([hidden]) .ach-bpf");
    await t.page.evaluate(() => fake.open("AAAAAAAA-0000-4000-8000-000000000002", { dialog: true }));
    await t.path(["Intake", "Manager review", "Security check", "Close out"]);
    await new Promise((r) => setTimeout(r, 700));
    assert.match(await behind.innerText(), /Stage 2 of 5/, "the record behind keeps its own BPF");
    await t.open("Intake"); await t.fill("Description", "In the dialog");
    await until(async () => (await t.value("description")) === "In the dialog", "edits go to the dialog's record");
    await t.page.evaluate(() => fake.leave());
    await t.summary("Stage 2 of 5");
    await t.open("Intake");
    assert.equal(await t.field("Description").inputValue(), "Replacement laptops");
  },

  async "starting in any order, and moving on"() {
    const FIRST = "AAAAAAAA-0000-4000-8000-000000000001", SECOND = "AAAAAAAA-0000-4000-8000-000000000002";
    // The controls start before the form's script, with and without the platform saying which record they are on.
    for (const query of ["late", "late&nocontext", "nocontext"]) {
      const t = await openPage(query);
      await t.summary("Stage 2 of 5");
      await t.page.evaluate((id) => fake.open(id), SECOND);
      await t.summary("Stage 1 of 4");
      await t.page.evaluate((id) => fake.open(id), FIRST);
      await t.summary("Stage 2 of 5");
    }
    // The same control is kept for the next record. It must not show the last one while the script starts.
    const t = await openPage("late");
    await t.summary("Stage 2 of 5");
    await t.page.evaluate((id) => fake.open(id, { reuse: true }), SECOND);
    await until(async () => /Loading/.test(await t.panel.innerText()), "nothing shown for the last record");
    await t.summary("Stage 1 of 4");
    await t.page.evaluate(() => fake.open(null, { reuse: true }));
    await until(async () => /Loading/.test(await t.panel.innerText()), "nor for a new record");
    await t.summary("Stage 1 of 4");

    // Saving a new record gives it an ID, which the control may never be told.
    for (const query of ["record=new", "record=new&stale"]) {
      const n = await openPage(query);
      await n.summary("Stage 1 of 4");
      await n.page.getByRole("button", { name: "Save", exact: true }).click();
      await until(async () => (await n.value("activestagekey")) === "intake", "saved");
      await new Promise((r) => setTimeout(r, 700));
      await n.summary("Stage 1 of 4");
      await n.open("Intake"); await n.fill("Description", "After saving");
      await until(async () => (await n.value("description")) === "After saving", `${query}: still connected`);
    }

    // Many records in one visit do not pile up.
    await t.page.evaluate(async (ids) => { for (let i = 0; i < 24; i++) await fake.open(ids[i % 2]); }, [FIRST, SECOND]);
    assert.ok((await t.page.evaluate(() => window.ach_betterbpf_forms.length)) <= 10);
  },

  async "the form's script is missing"() {
    const t = await openPage("noscript");
    await until(async () => /Loading/.test(await t.panel.innerText()), "waits first");
    await new Promise((r) => setTimeout(r, 4000));
    await until(async () => /has not started on this form[^]*ach_bpftest/.test(await t.panel.innerText()), "says so, with details");
  },

  async "finish and reopen"() {
    const t = await openPage();
    await t.summary("Stage 2 of 5");
    await t.page.evaluate(() => { const s = (c, v) => fake.form.getAttribute(`ach_${c}`).setValue(v); s("activestagekey", "close_out"); s("traversedpath", "intake,procurement"); });
    await t.summary("Stage 3 of 3");
    await t.open("Close out");
    assert.equal(await t.button("Next stage →").count(), 0);
    await t.button("Finish").click();
    await t.summary("Complete");
    assert.ok(await t.page.evaluate(() => fake.form.getAttribute("ach_completedon").getValue() instanceof Date));
    if (shots) await t.page.screenshot({ path: `${shots}/complete.png` });
    await t.open("Close out"); await t.button("Set as active stage").click();
    await t.summary("Stage 3 of 3");
    assert.deepEqual([await t.value("completedon"), await t.value("traversedpath")], [null, "intake,procurement"]);
  },

  async "finish with deactivation"() {
    const atEnd = () => { const s = (c, v) => fake.form.getAttribute(`ach_${c}`).setValue(v); s("activestagekey", "close_out"); };
    const t = await openPage("finish=2");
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
    if (shots) await t.page.screenshot({ path: `${shots}/reactivate.png` });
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
    const only = await openPage("finish=302570001&record=none");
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
      const u = await openPage(`finish=${status}`);
      await u.alert(reason);
      await u.page.evaluate(atEnd);
      await u.summary("Stage 2 of 2");
      await u.open("Close out"); await u.button("Finish").click();
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await u.page.evaluate(() => fake.lastUpdate), null);
    }
  },

  async "bad data and setup"() {
    const t = await openPage();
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
      openPage("omit=ach_costcenter"), openPage("omit=ach_traversedpath"), openPage("omit=ach_requesttype"),
    ]);
    await u.summary("Stage 2 of 5");
    await u.open("Manager review"); await u.button("Next stage →").click();
    await u.alert(/ach_costcenter.*not on the form/);
    assert.equal(await u.page.evaluate(() => fake.saves), 0);
    await v.alert(/ach_traversedpath.*must be on the form/);
    assert.equal((await v.names()).length, 0);
    await w.alert(/path after "Manager review" is unknown.*ach_requesttype/);

    const x = await openPage();
    await x.summary("Stage 2 of 5");
    await x.page.evaluate(() => { fake.readOnly = true; });
    await x.summary("Stage 2 of 5 (read-only)");
    await x.open("Manager review");
    assert.ok(await x.field("Cost Center").isDisabled());
    assert.equal(await x.button("Next stage →").count(), 0);
  },
};

const jobs = Object.entries(tests).map(([name, run]) => ({ name, run }));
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
