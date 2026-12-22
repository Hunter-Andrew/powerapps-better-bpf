// Creates the throwaway test table through the Dataverse Web API, as the signed-in user.
(() => {
  const API = "/api/data/v9.2/";
  const ENTITY = "ach_bpftest";
  const SOLUTION = "BetterBPFTest";
  const LIBRARIES = ["ach_/betterbpf/test.config.js", "ach_/betterbpf/form.js"];
  const HANDLER = { fn: "ach.BetterBPF.onLoad", library: "ach_/betterbpf/form.js" };
  const PANEL = "ach_ach.BPFPanel";
  const STAGE = "ach_activestage";
  const T = "Microsoft.Dynamics.CRM.";
  let language = 1033;

  const log = (text, bad) => {
    const item = document.createElement("li");
    item.textContent = text;
    if (bad) item.className = "bad";
    document.getElementById("log").append(item);
  };

  async function call(method, path, body) {
    const response = await fetch(API + path, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "OData-Version": "4.0",
        "OData-MaxVersion": "4.0",
        ...(method === "POST" && /Definitions/.test(path) && { "MSCRM.SolutionUniqueName": SOLUTION }),
      },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    if (response.ok) return text ? JSON.parse(text) : null;
    let message = text;
    try { message = JSON.parse(text).error.message; } catch { /* not JSON */ }
    throw new Error(`${method} ${path.split("?")[0]}: ${response.status} ${message}`);
  }

  const label = (text) => ({ LocalizedLabels: [{ Label: text, LanguageCode: language }] });
  const attribute = (type, schema, text, extra) => ({
    "@odata.type": `${T}${type}AttributeMetadata`,
    SchemaName: schema,
    DisplayName: label(text),
    RequiredLevel: { Value: "None" },
    ...extra,
  });
  const string = (schema, text, MaxLength) => attribute("String", schema, text, { MaxLength, FormatName: { Value: "Text" } });
  const memo = (schema, text, MaxLength = 2000) => attribute("Memo", schema, text, { MaxLength, Format: "TextArea" });

  // Control class IDs are the platform's fixed identifiers for form controls.
  const CONTROL = {
    String: "4273EDBD-AC1D-40D3-9FB2-095C621B552D",
    Memo: "E0DECE4B-6FC8-4A8F-A065-082708572369",
    Decimal: "C3EFE0C3-0EC6-42BE-8349-CBD9079DFD8E",
    Integer: "C6D124CA-7EDA-4A60-AEA9-7FB8D318B68F",
    Money: "533B9E00-756B-4312-95A0-DC888637AC78",
    Picklist: "3EF39988-22BB-4F0B-BBBE-64B5A3748AEE",
    Boolean: "67FAC785-CD58-4F9F-ABB3-4B7DDC6ED5ED",
    DateTime: "5B773807-9FB2-42DB-97C3-7A91EFF8ADFF",
    Lookup: "270BD3DB-D9AF-4782-9025-509E298DEC0A",
  };

  const columns = () => [
    attribute("Picklist", "ach_RequestType", "Request Type", {
      OptionSet: {
        "@odata.type": `${T}OptionSetMetadata`,
        IsGlobal: false,
        OptionSetType: "Picklist",
        Options: ["Purchase", "Contract", "System access"].map((text, i) => ({ Value: i + 1, Label: label(text) })),
      },
    }),
    attribute("Decimal", "ach_Amount", "Amount", { MinValue: 0, MaxValue: 1000000000, Precision: 2 }),
    string("ach_Description", "Description", 100),
    memo("ach_Justification", "Justification"),
    string("ach_CostCenter", "Cost Center", 20),
    attribute("DateTime", "ach_NeededBy", "Needed By", { Format: "DateOnly", DateTimeBehavior: { Value: "DateOnly" } }),
    attribute("Money", "ach_Budget", "Budget", { MinValue: 0, MaxValue: 1000000000, PrecisionSource: 2 }),
    string("ach_OverBudgetReason", "Over Budget Reason", 200),
    string("ach_Counterparty", "Counterparty", 100),
    attribute("Integer", "ach_TermMonths", "Term (Months)", { Format: "None", MinValue: 0, MaxValue: 120 }),
    attribute("Boolean", "ach_SecurityApproved", "Security Approved", {
      DefaultValue: false,
      OptionSet: {
        "@odata.type": `${T}BooleanOptionSetMetadata`,
        TrueOption: { Value: 1, Label: label("Yes") },
        FalseOption: { Value: 0, Label: label("No") },
      },
    }),
    attribute("DateTime", "ach_MeetingOn", "Meeting On", { Format: "DateAndTime", DateTimeBehavior: { Value: "UserLocal" } }),
    memo("ach_ClosingNotes", "Closing Notes"),
    string("ach_ActiveStage", "Active Stage", 200),
    string("ach_ActiveStageKey", "Active Stage Key", 200),
    memo("ach_TraversedPath", "Traversed Path", 10000),
    attribute("DateTime", "ach_CompletedOn", "Completed On", { Format: "DateAndTime", DateTimeBehavior: { Value: "UserLocal" } }),
  ];
  const HIDDEN = ["ach_activestagekey", "ach_traversedpath", "ach_completedon"];

  const requester = () => ({
    "@odata.type": `${T}OneToManyRelationshipMetadata`,
    SchemaName: "ach_systemuser_bpftest_requester",
    ReferencedEntity: "systemuser",
    ReferencedAttribute: "systemuserid",
    ReferencingEntity: ENTITY,
    CascadeConfiguration: { Assign: "NoCascade", Delete: "RemoveLink", Merge: "NoCascade", Reparent: "NoCascade", Share: "NoCascade", Unshare: "NoCascade" },
    Lookup: attribute("Lookup", "ach_Requester", "Requester"),
  });

  /** Beside the fields on the first form tab, on the right, and on a second form tab, on the left. */
  function addPanels({ form, sections, add, child, id }) {
    const labels = (parent, value) => add(add(parent, "labels"), "label", { description: value, languagecode: language });
    const section = (column, name, text) => {
      const element = add(add(column, "sections"), "section", { name, showlabel: text ? "true" : "false", showbar: "false", id: id(), IsUserDefined: "0", layout: "varwidth", columns: "1" });
      labels(element, text || "BPF");
      return add(element, "rows");
    };
    const field = (rows, name, controlId, type, text) => {
      const cell = add(add(rows, "row"), "cell", { id: id(), showlabel: text ? "true" : "false" });
      labels(cell, text || "BPF");
      return add(cell, "control", { id: controlId, classid: `{${CONTROL[type]}}`, datafieldname: name, disabled: "false" });
    };
    const panel = (column, n) => {
      const control = field(section(column, `ach_bpf_panel_${n}`), STAGE, `${STAGE}${n}`, "String");
      const uniqueid = id();
      control.setAttribute("uniqueid", uniqueid);
      const description = add(child("controlDescriptions"), "controlDescription", { forControl: uniqueid });
      const setting = (attributes, name) => (add(add(add(description, "customControl", attributes), "parameters"), name).textContent = STAGE);
      setting({ id: `{${CONTROL.String}}` }, "datafieldname");
      // Browser, phone and tablet.
      for (const formFactor of ["0", "1", "2"]) setting({ formFactor, name: PANEL }, "stage");
    };
    if (form.querySelector('section[name="ach_bpf_panel_1"]')) return;

    const columns = sections.parentElement.parentElement;
    for (const column of columns.children) column.setAttribute("width", `${Math.round(parseFloat(column.getAttribute("width")) * 0.7)}%`);
    panel(add(columns, "column", { width: "30%" }), 1);

    const tab = add(form.querySelector("tabs"), "tab", { name: "ach_bpf_tab_2", id: id(), IsUserDefined: "0", showlabel: "true", expanded: "true", verticallayout: "true" });
    labels(tab, "Second Tab");
    const second = add(tab, "columns");
    panel(add(second, "column", { width: "30%" }), 2);
    const rows = section(add(second, "column", { width: "70%" }), "ach_bpf_more", "More Fields");
    field(rows, "ach_description", "ach_description1", "String", "Description");
    field(rows, "ach_justification", "ach_justification1", "Memo", "Justification");
  }

  /** Adds the BPF Panel to two form tabs, a section with every column, the script libraries and the OnLoad handler. */
  function editForm(xml) {
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    if (doc.querySelector("parsererror")) throw new Error("The form definition could not be read.");
    const form = doc.documentElement;
    const id = () => `{${crypto.randomUUID()}}`;
    const add = (parent, tag, attributes = {}) => {
      const element = doc.createElement(tag);
      for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
      parent.append(element);
      return element;
    };
    const child = (tag) => [...form.children].find((c) => c.tagName === tag) ?? add(form, tag);

    const sections = form.querySelector("tabs > tab > columns > column > sections");
    if (!sections) throw new Error("The form has no section to add fields to.");
    const present = new Set([...form.querySelectorAll("control[datafieldname]")].map((c) => c.getAttribute("datafieldname")));
    const fields = [...columns(), requester().Lookup]
      .map((c) => ({ name: c.SchemaName.toLowerCase(), type: c["@odata.type"].slice(T.length, -"AttributeMetadata".length), text: c.DisplayName.LocalizedLabels[0].Label }))
      .filter((c) => !present.has(c.name));
    if (fields.length) {
      const section = add(sections, "section", { name: "ach_bpf_fields", showlabel: "true", showbar: "false", id: id(), IsUserDefined: "0", layout: "varwidth", columns: "11" });
      const text = (parent, value) => add(add(parent, "labels"), "label", { description: value, languagecode: language });
      text(section, "BPF Test Fields");
      const rows = add(section, "rows");
      for (const field of fields) {
        const cell = add(add(rows, "row"), "cell", { id: id(), showlabel: "true", ...(HIDDEN.includes(field.name) && { visible: "false" }) });
        text(cell, field.text);
        add(cell, "control", { id: field.name, classid: `{${CONTROL[field.type]}}`, datafieldname: field.name, disabled: "false" });
      }
    }

    addPanels({ form, sections, add, child, id });

    const libraries = child("formLibraries");
    for (const name of LIBRARIES)
      if (![...libraries.children].some((l) => l.getAttribute("name") === name)) add(libraries, "Library", { name, libraryUniqueId: id() });
    const events = child("events");
    const onload = [...events.children].find((e) => e.getAttribute("name") === "onload") ?? add(events, "event", { name: "onload", application: "false", active: "false" });
    const handlers = [...onload.children].find((c) => c.tagName === "Handlers") ?? add(onload, "Handlers");
    const handler = [...handlers.children].find((h) => h.getAttribute("functionName") === HANDLER.fn);
    // Left over from testing earlier versions.
    if (/"customPage"|^\{"debug": true\}$/.test(handler?.getAttribute("parameters") ?? "")) handler.setAttribute("parameters", "");
    if (!handler)
      add(handlers, "Handler", { functionName: HANDLER.fn, libraryName: HANDLER.library, handlerUniqueId: id(), enabled: "true", parameters: "", passExecutionContext: "true" });
    return new XMLSerializer().serializeToString(doc);
  }

  async function run() {
    language = (await call("GET", "organizations?$select=languagecode")).value[0].languagecode;

    const found = await call("GET", `EntityDefinitions?$select=LogicalName&$filter=LogicalName eq '${ENTITY}'`);
    if (found.value.length) log("The table already exists.");
    else {
      await call("POST", "EntityDefinitions", {
        "@odata.type": `${T}EntityMetadata`,
        SchemaName: "ach_BPFTest",
        DisplayName: label("BPF Test"),
        DisplayCollectionName: label("BPF Tests"),
        Description: label("Throwaway table for testing the BPF Panel."),
        OwnershipType: "UserOwned",
        IsActivity: false,
        HasActivities: false,
        HasNotes: false,
        Attributes: [{ ...string("ach_Name", "Name", 100), IsPrimaryName: true }],
      });
      log("Created the table.");
    }

    const existing = await call("GET", `EntityDefinitions(LogicalName='${ENTITY}')/Attributes?$select=LogicalName`);
    const names = new Set(existing.value.map((a) => a.LogicalName));
    for (const column of columns()) {
      if (names.has(column.SchemaName.toLowerCase())) continue;
      await call("POST", `EntityDefinitions(LogicalName='${ENTITY}')/Attributes`, column);
      log(`Added the column ${column.DisplayName.LocalizedLabels[0].Label}.`);
    }
    if (!names.has("ach_requester")) {
      await call("POST", "RelationshipDefinitions", requester());
      log("Added the column Requester.");
    }

    const status = await call("GET", `EntityDefinitions(LogicalName='${ENTITY}')/Attributes/${T}StatusAttributeMetadata?$select=LogicalName&$expand=OptionSet($select=Options)`);
    const reasons = new Set(status.value[0].OptionSet.Options.map((o) => o.Value));
    for (const [Value, StateCode, text] of [[302570000, 0, "On Hold"], [302570001, 1, "Completed"]]) {
      if (reasons.has(Value)) continue;
      await call("POST", "InsertStatusValue", { AttributeLogicalName: "statuscode", EntityLogicalName: ENTITY, Value, StateCode, Label: label(text), SolutionUniqueName: SOLUTION });
      log(`Added the status reason ${text} (${StateCode === 0 ? "active" : "inactive"}).`);
    }

    const forms = await call("GET", `systemforms?$select=formid,name,formxml&$filter=objecttypecode eq '${ENTITY}' and type eq 2`);
    if (!forms.value.length) throw new Error("The table has no main form.");
    for (const form of forms.value) {
      await call("PATCH", `systemforms(${form.formid})`, { formxml: editForm(form.formxml) });
      log(`Set up the form "${form.name}".`);
    }
    await call("POST", "PublishXml", { ParameterXml: `<importexportxml><entities><entity>${ENTITY}</entity></entities></importexportxml>` });
    log("Published. The test table is ready.");
  }

  document.getElementById("where").textContent = location.host;
  const button = document.getElementById("go");
  button.onclick = async () => {
    button.disabled = true;
    document.getElementById("log").replaceChildren();
    try { await run(); } catch (e) { log(`Stopped. ${e.message}`, true); }
    button.disabled = false;
  };
})();
