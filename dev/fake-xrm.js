// Imitates the parts of the model-driven app client API the form script uses.
// It behaves as the documentation describes, which is not proof the real platform does.
(() => {
  const params = new URLSearchParams(location.search);
  const CHOICES = [[1, "Purchase"], [2, "Contract"], [3, "System access"]].map(([value, text]) => ({ value, text }));
  const P = "ach_";
  const COLUMNS = {
    [P + "name"]: ["string", "Name", { max: 100 }],
    [P + "requesttype"]: ["optionset", "Request type", { options: CHOICES }],
    [P + "amount"]: ["decimal", "Amount", { min: 0, max: 1e9, precision: 2 }],
    [P + "description"]: ["string", "Description", { max: 100 }],
    [P + "justification"]: ["memo", "Justification", { max: 2000 }],
    [P + "costcenter"]: ["string", "Cost center", { max: 20 }],
    [P + "requester"]: ["lookup", "Requester", { entityTypes: ["systemuser"] }],
    [P + "neededby"]: ["datetime", "Needed by", { format: "date" }],
    [P + "budget"]: ["money", "Budget", { min: 0, max: 1e9, precision: 2 }],
    [P + "overbudgetreason"]: ["string", "Over budget reason", { max: 200 }],
    [P + "counterparty"]: ["string", "Counterparty", { max: 100 }],
    [P + "termmonths"]: ["integer", "Term (months)", { min: 0, max: 120 }],
    [P + "securityapproved"]: ["boolean", "Security approved", { options: [{ value: 0, text: "No" }, { value: 1, text: "Yes" }] }],
    [P + "meetingon"]: ["datetime", "Meeting on", { format: "datetime" }],
    [P + "closingnotes"]: ["memo", "Closing notes", { max: 2000 }],
    [P + "activestage"]: ["string", "Active Stage", { max: 200, hidden: true }],
    [P + "activestagekey"]: ["string", "Active stage key", { max: 200, hidden: true }],
    [P + "traversedpath"]: ["memo", "Traversed path", { max: 100000, hidden: true }],
    [P + "completedon"]: ["datetime", "Completed on", { format: "datetime", hidden: true }],
  };
  const omit = (params.get("omit") ?? "").split(",");
  const ENTITY = "ach_processtest";
  const SAMPLE = { [P + "name"]: "Sample request", [P + "requesttype"]: 1, [P + "amount"]: 18000, [P + "description"]: "Replacement laptops", [P + "costcenter"]: "CC-100" };
  const records = {
    "AAAAAAAA-0000-4000-8000-000000000001": { ...SAMPLE, [P + "activestagekey"]: "manager_review", [P + "activestage"]: "Manager review", [P + "traversedpath"]: "intake" },
    "AAAAAAAA-0000-4000-8000-000000000002": { ...SAMPLE, [P + "name"]: "Second request", [P + "requesttype"]: 3 },
  };

  const fake = { records, failNextSave: false, inactive: new Set(), page: null, saves: 0, lastUpdate: null, form: null, readOnly: false, locked: new Set() };
  window.fake = fake;
  const forms = document.getElementById("form");

  function openForm(id) {
    let recordId = id;
    const stored = { ...(id ? records[id] : {}) };
    const attributes = {};
    const saveHandlers = new Set();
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
      ui: { getFormType: () => (!recordId ? 1 : fake.inactive.has(recordId) ? 4 : fake.readOnly ? 3 : 2) },
      data: {
        isValid: () => true,
        async save() {
          saveHandlers.forEach((h) => h());
          await new Promise((r) => setTimeout(r, 50));
          fake.saves++;
          if (fake.failNextSave) {
            fake.failNextSave = false;
            throw { errorCode: 1, message: "Simulated save failure." };
          }
          recordId ??= `BBBBBBBB-0000-4000-8000-${String(Date.now()).slice(-12).padStart(12, "0")}`;
          for (const [name, a] of Object.entries(attributes)) stored[name] = a.getValue();
          records[recordId] = { ...records[recordId], ...stored };
          fake.page = { pageType: "entityrecord", entityName: ENTITY, entityId: recordId };
        },
        async refresh() {
          for (const [name, a] of Object.entries(attributes)) { stored[name] = records[recordId][name] ?? null; a.setValue(stored[name]); }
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
    fake.page = { pageType: "entityrecord", entityName: ENTITY, ...(id && { entityId: id }) };
    const options = { debug: params.has("debug"), ...(params.get("host") === "pcf" && { customPage: "fake_page" }) };
    return ach.ProcessPane.onLoad({ getFormContext: () => form }, options);
  }

  fake.open = openForm;
  fake.leave = () => { fake.page = { pageType: "entitylist", entityName: ENTITY }; forms.replaceChildren(); };

  const paneHost = document.getElementById("pane");
  let pane = null;
  window.Xrm = {
    App: { sidePanes: {
      getPane: () => pane ?? undefined,
      async createPane(options) {
        fake.paneOptions = options;
        const frame = document.createElement("iframe");
        frame.title = options.title;
        paneHost.replaceChildren(frame);
        pane = {
          async navigate(page) {
            fake.navigated = page;
            frame.src = page.pageType === "custom" ? `/dev/pcf.html?recordId=${page.recordId}` : `/build/pane.html?data=${page.data}`;
          },
          close() { paneHost.replaceChildren(); pane = null; },
        };
        return pane;
      },
    } },
    Utility: {
      getPageContext: () => ({ input: fake.page }),
      getGlobalContext: () => ({ getClientUrl: () => location.origin }),
      lookupObjects: async (o) => { fake.lookupOptions = o; return [{ id: "{CCCCCCCC-0000-4000-8000-000000000001}", name: "Sample person", entityType: o.entityTypes[0] }]; },
    },
    WebApi: { async updateRecord(entity, id, data) {
      if (fake.failNextUpdate) { fake.failNextUpdate = false; throw { message: "Simulated update failure." }; }
      fake.lastUpdate = { entity, id, data };
      records[id].ach_completedon = new Date(data.ach_completedon);
      if (data.statecode === 1) fake.inactive.add(id);
    } },
  };

  window.addEventListener("load", () => {
    if (params.has("finish")) ProcessPaneConfigs[ENTITY].finish = { deactivate: true, statusReason: Number(params.get("finish")) };
    const start = params.get("record");
    if (start === "none") return;
    openForm(start === "new" ? null : start === "2" ? "AAAAAAAA-0000-4000-8000-000000000002" : "AAAAAAAA-0000-4000-8000-000000000001");
  });
})();
