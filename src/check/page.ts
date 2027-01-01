import { allColumns, validateConfig } from "../core/config";
import { checkForm } from "../core/form";
import { checkRecords } from "../core/records";
import { configScript } from "../core/script";
import { checkAgainstTable, type Table } from "../core/table";
import type { BPFConfig } from "../core/types";
import { readForms, readLostRecords, readTable } from "./environment";

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const result = element("result");

function show(title: string, items: string[], kind: "good" | "bad" | "" = "bad"): void {
  const heading = document.createElement("h2");
  heading.textContent = title;
  heading.className = kind;
  const list = document.createElement("ul");
  for (const item of items) list.appendChild(document.createElement("li")).textContent = item;
  result.append(heading, list);
}

/** The script can be downloaded whatever this finds: the config may be meant for another environment. */
async function showRecords(config: BPFConfig, table: Table): Promise<void> {
  try {
    const problems = checkRecords(config, await readLostRecords(config, table));
    if (problems.length === 0) return show("No records you can read are on a stage this config lacks", [], "good");
    show("Do not deploy this here yet: some records would be stuck", [...problems, "Move these records to another stage first, or keep the stage in the config until they have left it."]);
  } catch (e) {
    show("The records could not be counted", [(e as Error).message]);
  }
}

/** The script can be downloaded whatever this finds: a form is often set up only afterwards. */
async function showForms(config: BPFConfig): Promise<void> {
  let forms;
  try {
    forms = (await readForms(config.primaryEntityLogicalName)).filter((f) => f.handler);
  } catch (e) {
    return show("The forms were not checked", [(e as Error).message]);
  }
  if (forms.length === 0) show("No published form runs the BPF yet", ["Set one up and publish it, then choose the file again to check it."], "");
  for (const form of forms) {
    const problems = checkForm(config, form);
    show(problems.length ? `Fix these on the form "${form.name}", then publish it` : `The form "${form.name}" has what the BPF needs`, problems, problems.length ? "bad" : "good");
  }
}

async function check(file: File): Promise<void> {
  let config: BPFConfig;
  try {
    config = JSON.parse(await file.text());
  } catch (e) {
    return show("This file is not valid JSON", [(e as Error).message]);
  }
  const problems = validateConfig(config);
  if (problems.length) return show("Fix these, then choose the file again", problems);

  const table = await readTable(config.primaryEntityLogicalName);
  const mismatches = checkAgainstTable(config, table);
  if (mismatches.length) return show("Fix these, then choose the file again", mismatches);

  show("The config matches the table", [], "good");
  await showRecords(config, table);
  const link = document.createElement("a");
  link.className = "button";
  link.download = `${file.name.replace(/(\.bpf)?\.json$/i, "")}.bpf.config.js`;
  link.textContent = `Download ${link.download}`;
  link.href = URL.createObjectURL(new Blob([configScript(config, file.name)], { type: "text/javascript" }));
  result.append(link);
  show("These columns must be on the form (they can be hidden)", allColumns(config).map((c) => `${table.columns.get(c)?.label} (${c})`), "");
  await showForms(config);
}

element("where").textContent = location.host;
const input = element<HTMLInputElement>("file");
input.onchange = async () => {
  const file = input.files?.[0];
  if (!file) return;
  result.replaceChildren();
  try {
    await check(file);
  } catch (e) {
    show("The check could not finish", [(e as Error).message]);
  }
  input.value = ""; // So that the same file can be chosen again after a fix.
};
