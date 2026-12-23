import { allColumns, validateConfig } from "../core/config";
import { configScript } from "../core/script";
import { checkAgainstTable } from "../core/table";
import type { BPFConfig } from "../core/types";
import { readTable } from "./environment";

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

  show("No problems found", [], "good");
  const link = document.createElement("a");
  link.className = "button";
  link.download = `${file.name.replace(/(\.bpf)?\.json$/i, "")}.bpf.config.js`;
  link.textContent = `Download ${link.download}`;
  link.href = URL.createObjectURL(new Blob([configScript(config, file.name)], { type: "text/javascript" }));
  result.append(link);
  show("These columns must be on the form (they can be hidden)", allColumns(config).map((c) => `${table.columns.get(c)?.label} (${c})`), "");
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
