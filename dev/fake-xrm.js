// Imitates the parts of the model-driven app client API the form script uses.
// It behaves as the documentation describes, which is not proof the real platform does.
(() => {
  const params = new URLSearchParams(location.search);
  const CHOICES = [[1, "Purchase"], [2, "Contract"], [3, "System access"]].map(([value, text]) => ({ value, text }));
  const P = "ach_";
  const COLUMNS = {
    [P + "name"]: ["string", "Name", { max: 100 }],
    [P + "requesttype"]: ["optionset", "Request Type", { options: CHOICES }],
    [P + "amount"]: ["decimal", "Amount", { min: 0, max: 1e9, precision: 2 }],
    [P + "description"]: ["string", "Description", { max: 100 }],
    [P + "justification"]: ["memo", "Justification", { max: 2000 }],
    [P + "costcenter"]: ["string", "Cost Center", { max: 20 }],
    [P + "requester"]: ["lookup", "Requester", { entityTypes: ["systemuser"] }],
    [P + "neededby"]: ["datetime", "Needed By", { format: "date" }],
    [P + "budget"]: ["money", "Budget", { min: 0, max: 1e9, precision: 2 }],
    [P + "overbudgetreason"]: ["string", "Over Budget Reason", { max: 200 }],
    [P + "counterparty"]: ["string", "Counterparty", { max: 100 }],
    [P + "termmonths"]: ["integer", "Term (Months)", { min: 0, max: 120 }],
    [P + "securityapproved"]: ["boolean", "Security Approved", { options: [{ value: 0, text: "No" }, { value: 1, text: "Yes" }] }],
    [P + "meetingon"]: ["datetime", "Meeting On", { format: "datetime" }],
    [P + "closingnotes"]: ["memo", "Closing Notes", { max: 2000 }],
    [P + "activestage"]: ["string", "Active Stage", { max: 200, hidden: true }],
    [P + "activestagekey"]: ["string", "Active Stage Key", { max: 200, hidden: true }],
    [P + "traversedpath"]: ["memo", "Traversed Path", { max: 100000, hidden: true }],
    [P + "completedon"]: ["datetime", "Completed On", { format: "datetime", hidden: true }],
  };
  const omit = (params.get("omit") ?? "").split(",");
  const ENTITY = "ach_bpftest";
  const SAMPLE = { [P + "name"]: "Sample request", [P + "requesttype"]: 1, [P + "amount"]: 18000, [P + "description"]: "Replacement laptops", [P + "costcenter"]: "CC-100" };
  const records = {
    "AAAAAAAA-0000-4000-8000-000000000001": { ...SAMPLE, [P + "activestagekey"]: "manager_review", [P + "activestage"]: "Manager review", [P + "traversedpath"]: "intake" },
    "AAAAAAAA-0000-4000-8000-000000000002": { ...SAMPLE, [P + "name"]: "Second request", [P + "requesttype"]: 3 },
  };

  const fake = { records, failNextSave: false, saveDelay: 50, inactive: new Set(), saves: 0, lastUpdate: null, form: null, readOnly: false, locked: new Set() };
  window.fake = fake;

  let Control;
  window.ComponentFramework = { registerControl: (name, c) => (Control = c) };
  const pages = [];

  /** A page with two form tabs, the BPF beside the fields on both. `place` is what the platform tells the PCF. */
  function drawPage(place, dialog) {
    if (!dialog) fake.leave();
    const page = document.createElement("div");
    page.className = dialog ? "page dialog" : "page";
    page.innerHTML = `<div class="tabs"><button>General</button> <button>More</button></div><div class="scroll">
      <div class="tab"><div class="column"><div class="section fields"></div></div><div class="column bpf"><div class="section"><div class="host"></div></div></div></div>
      <div class="tab" hidden><div class="column bpf"><div class="section"><div class="host"></div></div></div><div class="column"><div class="section" style="height:1500px"></div></div></div></div>`;
    const controls = [];
    const tabs = [...page.querySelectorAll(".tab")];
    const show = (n) => {
      tabs.forEach((t, i) => (t.hidden = i !== n));
      if (controls[n]) return; // Controls on other tabs are only created when first shown.
      const control = (controls[n] = new Control());
      const info = { parameters: { stage: { raw: null } }, mode: { trackContainerResize() {}, ...(!params.has("nocontext") && { contextInfo: place }) } };
      control.init(info, () => {}, {}, tabs[n].querySelector(".host"));
      control.updateView(info);
    };
    page.querySelectorAll(".tabs button").forEach((b, i) => (b.onclick = () => show(i)));
    page.show = show;
    const remove = page.remove.bind(page);
    page.remove = () => { controls.forEach((c) => c.destroy()); remove(); };
    document.querySelector("main").append(page);
    pages.push(page);
    return page;
  }

  function openForm(id, { dialog = false, reuse = false } = {}) {
    let recordId = id;
    const stored = { ...(id ? records[id] : {}) };
    const attributes = {};
    const saveHandlers = new Set();
    const loadHandlers = new Set();
    // Power Apps may keep the page and its controls when moving between records of a table.
    const place = reuse ? pages.at(-1).place : {};
    Object.assign(place, { entityTypeName: ENTITY, entityId: id ?? undefined });
    const page = reuse ? pages.at(-1) : drawPage(place, dialog);
    page.place = place;
    const forms = page.querySelector(".fields");
    forms.replaceChildren();

    for (const [name, [type, text, info]] of Object.entries(COLUMNS)) {
      if (omit.includes(name)) continue;
      let value = stored[name] ?? null;
      let mode = "dirty";
      const handlers = new Set();
      const control = {
        getLabel: () => text,
        getDisabled: () => fake.locked.has(name),
        ...(info.entityTypes && { getEntityTypes: () => info.entityTypes }),
      };
      let draw = () => undefined;
      const attribute = {
        getAttributeType: () => type,
        getFormat: () => info.format ?? null,
        getValue: () => value,
        setValue: (v) => { value = v; draw(); },
        getIsDirty: () => JSON.stringify(value) !== JSON.stringify(stored[name] ?? null),
        addOnChange: (h) => handlers.add(h),
        removeOnChange: (h) => handlers.delete(h),
        fireOnChange: () => handlers.forEach((h) => h()),
        getSubmitMode: () => mode,
        setSubmitMode: (m) => (mode = m),
        getUserPrivilege: () => ({ canRead: true, canUpdate: true, canCreate: true }),
        getOptions: () => info.options,
        getMaxLength: () => info.max,
        getMin: () => info.min,
        getMax: () => info.max,
        getPrecision: () => info.precision,
        controls: { get: () => [control] },
      };
      attributes[name] = attribute;

      if (info.hidden) continue;
      const row = document.createElement("label");
      row.textContent = text;
      const input = document.createElement(info.options ? "select" : "input");
      input.name = name;
      if (info.options) input.append(new Option("---", ""), ...info.options.map((o) => new Option(o.text, o.value)));
      else if (type === "datetime") input.type = info.format === "date" ? "date" : "datetime-local";
      if (type === "lookup") input.readOnly = true;
      const p = (n) => String(n).padStart(2, "0");
      draw = () => {
        const d = value;
        input.value =
          d === null ? "" : type === "boolean" ? String(Number(d)) : type === "lookup" ? d[0].name
          : type === "datetime" ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}${info.format === "date" ? "" : `T${p(d.getHours())}:${p(d.getMinutes())}`}`
          : d;
      };
      input.onchange = () => {
        const v = input.value;
        value = v === "" ? null : type === "boolean" ? v === "1" : ["decimal", "money", "integer", "optionset"].includes(type) ? Number(v)
          : type === "datetime" ? new Date(info.format === "date" ? `${v}T00:00` : v) : v;
        attribute.fireOnChange();
      };
      draw();
      row.append(input);
      forms.append(row);
    }

    const form = {
      getAttribute: (name) => attributes[name] ?? null,
      ui: { getFormType: () => (!recordId ? 1 : (fake.staleFormType ?? fake.inactive.has(recordId)) ? 4 : fake.readOnly ? 3 : 2) },
      data: {
        isValid: () => true,
        async save() {
          saveHandlers.forEach((h) => h());
          await new Promise((r) => setTimeout(r, fake.saveDelay));
          fake.saves++;
          if (fake.failNextSave) {
            fake.failNextSave = false;
            throw { errorCode: 1, message: "Simulated save failure." };
          }
          recordId ??= `BBBBBBBB-0000-4000-8000-${String(Date.now()).slice(-12).padStart(12, "0")}`;
          for (const [name, a] of Object.entries(attributes)) stored[name] = a.getValue();
          records[recordId] = { ...records[recordId], ...stored };
          if (!params.has("stale")) place.entityId = recordId;
        },
        addOnLoad: (h) => loadHandlers.add(h),
        removeOnLoad: (h) => loadHandlers.delete(h),
        async refresh() {
          for (const [name, a] of Object.entries(attributes)) { stored[name] = records[recordId][name] ?? null; a.setValue(stored[name]); }
          loadHandlers.forEach((h) => h());
        },
        entity: {
          getEntityName: () => ENTITY,
          getId: () => (recordId ? `{${recordId}}` : ""),
          addOnSave: (h) => saveHandlers.add(h),
          removeOnSave: (h) => saveHandlers.delete(h),
        },
      },
    };
    fake.form = form;
    if (!reuse) page.show(0);
    const start = () => ach.BetterBPF.onLoad({ getFormContext: () => form }, { debug: params.has("debug") });
    if (params.has("noscript")) return;
    // The form's scripts and its controls start in no particular order.
    if (params.has("late")) setTimeout(start, 700);
    else start();
  }

  fake.open = openForm;
  // The command bar's Activate: refreshes the form's data without loading the form again.
  fake.activate = async (id) => { fake.inactive.delete(id); await fake.form.data.refresh(); };
  // The platform removes the page. It does not tell the form script.
  fake.leave = () => { pages.pop()?.remove(); };

  window.Xrm = {
    Utility: {
      getGlobalContext: () => ({ getClientUrl: () => location.origin }),
      lookupObjects: async (o) => { fake.lookupOptions = o; return [{ id: "{CCCCCCCC-0000-4000-8000-000000000001}", name: "Sample person", entityType: o.entityTypes[0] }]; },
    },
    WebApi: { async retrieveRecord(entity, id) { return { statecode: fake.inactive.has(id) ? 1 : 0 }; },
    async updateRecord(entity, id, data) {
      if (fake.failNextUpdate) { fake.failNextUpdate = false; throw { message: "Simulated update failure." }; }
      fake.lastUpdate = { entity, id, data };
      if ("ach_completedon" in data) records[id].ach_completedon = data.ach_completedon && new Date(data.ach_completedon);
      if (data.statecode === 1) fake.inactive.add(id);
      if (data.statecode === 0) fake.inactive.delete(id);
    } },
  };

  window.addEventListener("load", () => {
    BetterBPFConfigs[ENTITY].finish = params.has("finish") ? { deactivate: true, statusReason: Number(params.get("finish")) } : { deactivate: false };
    const start = params.get("record");
    if (start === "none") return;
    openForm(start === "new" ? null : start === "2" ? "AAAAAAAA-0000-4000-8000-000000000002" : "AAAAAAAA-0000-4000-8000-000000000001");
  });
})();
