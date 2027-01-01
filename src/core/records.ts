import { findStage } from "./config";
import type { BPFConfig } from "./types";

/** How many records are on a stage, by whether they are active. */
export interface StageCount {
  key: string;
  active: boolean;
  count: number;
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/**
 * FetchXML that counts the records on stages the config does not have. Other records are filtered
 * out rather than counted, because Dataverse refuses to aggregate more than 50,000.
 * Dataverse ignores case, so a key whose case alone was changed is not found.
 */
export function lostRecordsQuery(config: BPFConfig, hasState: boolean): string {
  const column = escape(config.columns.activeStageKey);
  return [
    `<fetch aggregate="true"><entity name="${escape(config.primaryEntityLogicalName)}">`,
    `<attribute name="${column}" alias="stage" groupby="true"/>`,
    hasState ? `<attribute name="statecode" alias="state" groupby="true"/>` : "",
    `<attribute name="${column}" alias="records" aggregate="count"/>`,
    `<filter type="and"><condition attribute="${column}" operator="not-null"/>`,
    ...config.stages.map((s) => `<condition attribute="${column}" operator="ne" value="${escape(s.key)}"/>`),
    `</filter></entity></fetch>`,
  ].join("");
}

/** Names every stage that has records but is not in the config. Those records could not move on. */
export function checkRecords(config: BPFConfig, counts: StageCount[]): string[] {
  const lost = new Map<string, { active: number; inactive: number }>();
  for (const { key, active, count } of counts) {
    const name = key.trim(); // As the form script reads it.
    if (!name || findStage(config, name)) continue;
    const entry = lost.get(name) ?? { active: 0, inactive: 0 };
    entry[active ? "active" : "inactive"] += count;
    lost.set(name, entry);
  }
  return [...lost].map(([key, { active, inactive }]) => {
    const parts = [active && `${active} active`, inactive && `${inactive} inactive`].filter(Boolean).join(" and ");
    const one = active + inactive === 1;
    return `Stage "${key}" is not in this config, but ${parts} ${one ? "record is" : "records are"} on it.`;
  });
}
