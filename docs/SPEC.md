# Better BPF: build handoff

> Revised with the owner's answers in `open-questions.md`. The original handoff is in git history.
>
> **BPF** here means ours. Microsoft's is "the out-of-the-box BPF".
>
> **Primary entity**: the table the BPF runs on, whose form shows the panel. **Primary record**: one row of it.

A generic, reusable replacement for business process flows (BPF) in Power Apps model-driven apps.

## 0. How to work

1. Read this whole document and `mockup/` before writing code.
2. **Ask the questions in `open-questions.md` (plus your own) and wait for answers before building.**
3. Do the spike in section 7 first. Report the result before building the rest.
4. Verify Microsoft platform behaviour against current Microsoft Learn docs. Statements here are design assumptions, not tested facts.
5. Only change the dev environment the owner names. Ask before importing, publishing or deleting anything.
6. In your final report, mark each requirement done, partial or not done, and say what you could not test.

## 1. Why this exists

Around 10 record types share some stages of one BPF but not others. Out-of-the-box BPF branching handles this badly.

Users must **see the accurate path ahead**, several stages in advance, updating as record values change.

Example: a purchase over $10,000 shows a Director approval stage before the user gets there. Lower the amount and it disappears from the path. The record's current stage stays where it is.

All stage names, fields and values in this document and the mockup are examples. **Hardcode none of them.** Table names, column names, stage names, stage counts and status values all come from configuration. App-specific behaviour does not belong in the component.

## 2. Requirements

### Panel
- R1. A PCF on the form, placed on the Active Stage column of each form tab that needs it, ideally in a column of its own. Beside the fields, it stays in view while the form scrolls, if need be by making its place on the form as tall as the fields beside it. It styles only its own elements, never the host app; if the page prevents pinning, it scrolls with the form. Not a side pane (`Xrm.App.sidePanes`): Power Apps blocks those in the mobile app.
- R1a. It must work in the mobile app. Every stage always shows. With no room beside the fields, as on a phone, it scrolls with the form.
- R2. Vertical list of three parts: past stages from the traversed path, the current stage, and future stages worked out from the branching rules and current values. Show "Stage X of Y", where Y counts all three.
- R3. Stages start collapsed. Clicking opens or closes one; one open at a time.
- R4. The panel updates correctly when the user changes record, table or page. Never show one record's BPF against another.

### Fields in stages
- R5. An open stage shows its fields with current values, **editable in the panel**.
- R6. Panel and form stay in sync both ways, including unsaved values. There is one unsaved copy: panel edits go through the form (`setValue`, and make sure on-change handlers run), not direct Web API writes.
- R7. Required fields show a red asterisk, not the word "Required". Expose required state to screen readers too.
- R8. Fields can be conditionally shown or hidden.
- R9. Fields can be conditionally required. "Required" means **required to advance only**. It never blocks saving. Do not use `setRequiredLevel` for it.
- R10. A hidden field is never required. Hiding a field does not clear its value.
- R11. No "viewed" or "reviewed" tracking.

### Stage movement
- R12. **Next stage** and **Back** sit inside the current stage, under its fields, so the user must open the stage before advancing.
- R13. Back is hidden when the traversed path is empty. When the current stage leads nowhere (`"next": null`), **Finish** replaces Next.
- R14. Next is blocked while a visible required field in the current stage is empty. Name and highlight the missing fields.
- R15. An open previous stage has **Set as active stage**, which moves the record back to it.
- R16. **Changing values never changes the current stage.** Only Next, Back, Set as active stage, or a direct write to the stage column does.
- R17. **Changing values never changes past stages either**; only the future part of the path is recalculated. Next follows the current stage's own rules. Back goes to the last stage in the traversed path. Going back removes the stage moved to, and everything after it, from the traversed path.
- R17a. The traversed path is trusted as it is, even if it could not happen under the rules (for example after a manual or automated edit). It must never make the panel fail.

### Finish
- R18. Finish applies the same required-field check as Next, then records completion and saves.
- R18a. When Finish deactivates the record, making the record active again by any means reopens the BPF at the stage it finished on. The panel's Reactivate lets the user pick a status reason if the table has more than one active one.
- R19. A per-BPF setting says whether Finish **deactivates the record**, and if so which **status reason integer** to set. It must belong to the table's inactive state; fail visibly if not. If deactivation is off, the record stays active and the panel shows it as complete.

### Configuration
- R20. An admin specifies the stages (any number, names), the fields in each, and for each field a visible-when and required-when condition. Each stage lists conditional next stages, which gives full branching.
- R21. Configuration travels **in the solution**, not as Dataverse rows or environment variables. Changing it needs a deployment, not a code change to the component.

## 3. Enforcement scope

**Checks are client-side only. Do not build a plug-in.** Flows, imports and API calls can move stages and finish records without any check. This is accepted. State it in the README. An app that needs a rule that cannot be skipped adds its own server logic.

## 4. UI reference

See `mockup/`. The owner approved the look. The screenshot shows the collapsed state. The `.dc.html` file is design-tool source: read it for layout and behaviour; do not run or copy it as production code. Its nav, command bar and form sections only imitate Power Apps. You are building the panel.

Open current stage:

```
(2) Manager review                     Current
    Justification *   [                     ]
    Cost center *     [ CC-100              ]
    Priority          [ Normal              ]
    [ <- Back ]  [        Next stage ->     ]
```

Accent `#0f5c9c`, required/error `#b10e1c`, Segoe UI. The form's layout sets the width. Use Fluent UI if it fits. Keyboard accessible.

Where the mockup differs, this spec wins:
- It has no Finish button.
- It tracks the current stage by list position. Use the stage key.
- Every field is a text box. Real controls must match the column type.

## 5. Architecture

| Part | Plan |
|---|---|
| Panel UI | PCF control (TypeScript + React) on the form, bound to the Active Stage column, which it never writes. |
| Form script | TypeScript form library. Reads the config, reads and writes form values, runs Next, Back and Finish. |
| Bridge | The form script lists its form on the app's window, where the PCF finds it by table and row ID. The PCF gets those from `context.mode.contextInfo`, which Microsoft does not document. Then a small typed message interface between form script and panel. The form script runs the rules and sends the panel a finished view to draw, so the logic exists in one place. |
| Config | Script web resource generated from JSON, added to the form as a library. |
| Data | Four columns on each primary entity. No new tables. |
| Packaging | Solution-based, deployable with `pac` CLI. |

**Repos:** this repo holds the generic component. Each project keeps only its own config JSON in its own repo, without forking code. Make the config build step and schema usable from there, and document how.

### Columns on each primary entity
- **Active Stage**: single line of text, holds the stage's display name, for views and reports.
- **Active Stage Key**: single line of text. The component's source of truth for the current stage.
- **Traversed Path**: single line of text (4000 characters, the most Dataverse allows), comma-separated keys of past stages in the order visited. Excludes the current stage, so it cannot contradict the stage key.
- **BPF Completed On**: date and time. Distinguishes "on the last stage" from "finished".

All four must be on the form (they can be hidden) and are written in the same save as the stage move. After a stage is renamed, Active Stage shows the old name until the record's next move.

The traversed path is not an audit log: anyone with write access can edit it, and a flow that moves a stage without updating it leaves a gap.

### Config

Source of truth: `<name>.bpf.json`, validated by a JSON Schema. A build step generates `<name>.bpf.config.js`:

```js
// Generated from project.bpf.json. Do not edit.
window.BetterBPFConfigs = window.BetterBPFConfigs || {};
window.BetterBPFConfigs["ach_project"] = { /* the JSON */ };
```

Example source:

```json
{
  "primaryEntityLogicalName": "ach_project",
  "columns": {
    "activeStage": "ach_activestage",
    "activeStageKey": "ach_activestagekey",
    "traversedPath": "ach_traversedpath",
    "bpfCompletedOn": "ach_bpfcompletedon"
  },
  "finish": { "deactivate": true, "statusReason": 2 },
  "startStage": "intake",
  "stages": [
    { "key": "intake", "name": "Intake",
      "fields": [
        { "column": "ach_budget", "requiredWhen": true },
        { "column": "ach_justification",
          "visibleWhen": { "column": "ach_budget", "op": "gt", "value": 5000 } } ],
      "next": [
        { "when": { "any": [
            { "column": "ach_projecttype", "op": "eq", "value": 1 },
            { "column": "ach_budget", "op": "gt", "value": 1000000 } ] },
          "goTo": "capital" },
        { "goTo": "minor_capital" } ] },
    { "key": "capital", "name": "Capital", "next": "close" },
    { "key": "minor_capital", "name": "Minor capital", "next": "close" },
    { "key": "close", "name": "Close", "next": null }
  ]
}
```

- The form script detects the primary entity from the form and picks the config with that name.
- Every record starts at `startStage`.
- `next` is required on every stage: a stage key, `null` for the end, or a list of rules. Rules are checked in order and the first match wins. The last rule has no `when`; it is the "otherwise".
- The build fails if a `goTo` names a missing stage, a rule list has no "otherwise", a stage cannot be reached, or stages form a loop.
- Array order does not affect the path. Omitted `visibleWhen` on a field means always; omitted `requiredWhen` means never.
- One BPF per primary entity.
- Stage keys are unique, permanent and contain no commas; names can change. An unknown key in the traversed path is shown as its raw key and nothing else is affected. An unknown active stage key shows a visible error. It blocks Next and Finish and tells the user to contact an administrator; the user can still move back to a known past stage. Document how to migrate records before removing a stage.
- The build fails on schema errors and duplicate keys. Offer an optional check of column names against the dev environment.
- Invalid config at runtime shows an error naming the bad entry. Never silently skip a requirement.

## 6. Rules

- Conditions are structured JSON. No expression language, no `eval`.
- Groups: `all`, `any` and `not`, nested to any depth.
- A comparison has `column`, `op` and either `value` (a fixed value) or `otherColumn` (another field on the primary record).
- Operators: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `contains`, `beginsWith`. Each column type allows only those that make sense for it. Comparing incompatible types is an error.
- Has data / has no data: `neq` / `eq` with `"value": null`.
- Empty is not zero. An empty field is not equal to any actual value; `gt`, `gte`, `lt`, `lte`, `in`, `contains` and `beginsWith` are false if either side is empty. Two empty fields are equal. `not` is plain negation, so `not (budget > 1000000)` is true when budget is empty.
- Lookups compare by row GUID, ignoring case and braces. A fixed GUID must exist with the same value in every environment the config is deployed to; the README must say so.
- Text comparison ignores case.
- Conditions read current form values, including unsaved ones. Every referenced column must be on the form, visible or hidden. Report it if missing, and block Next and Finish while it affects the current stage.
- A new form shows the start stage before it is saved. Opening it writes nothing; the first save writes the stage. An existing record with no stage shows the start stage and writes nothing until a stage button is used.

## 7. Spike first (biggest risk)

A PCF is not handed the form's `formContext`. With throwaway code in dev, prove:

1. The PCF finds its form's script and they exchange messages (`BroadcastChannel` is one idea; it is not a documented Power Apps pattern, so compare alternatives).
2. Edits in either place update the other before save.
3. It works after changing tabs, moving to another record, on new unsaved records, and with two browser tabs open (no cross-talk).
4. Lookups, choices and dates can be edited from the panel in an acceptable, supported way.
5. The PCF stays in view while the form scrolls, and works in the mobile app.

If any fail, stop and present options.

## 8. Testing and done

- Unit tests: rule evaluator (including nesting, `not`, field-to-field and empty values), path calculation, traversed path (including impossible ones), stage movement, config validation.
- Manual test script for the owner covering R1 to R21.
- Edge cases: branching values change mid-process, traversed path edited by hand (unknown, repeated or out-of-order keys), field not on the form, read-only or column-secured fields, user without write access, save failure during Next or Finish, concurrent edit.
- Test that editing any value never changes the current stage or past stages.
- Test Finish with deactivation on and off, and with an invalid status reason.
- Prove it is generic: two primary entities with different stage counts, no component code changes.
- README: setup, deploy, adding the panel to a table, config reference, enforcement limit, and how a flow moves or finishes a record (it must set the stage key, Active Stage, traversed path, completed on and status itself).

## 9. Out of scope unless the owner says otherwise

Plug-ins or server enforcement, configuration tables, admin UI, stage history and duration reports, parallel stages, multi-table processes, approval routing and notifications, offline use, migrating existing BPF instances.

## 10. Open questions

See [open-questions.md](open-questions.md).
