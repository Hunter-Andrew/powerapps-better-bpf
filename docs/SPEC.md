# Process Pane: build handoff

A generic, reusable replacement for business process flows (BPF) in Power Apps model-driven apps.

## 0. How to work

1. Read this whole document and `mockup/` before writing code.
2. **Ask the questions in section 10 (plus your own) and wait for answers before building.**
3. Do the spike in section 7 first. Report the result before building the rest.
4. Verify Microsoft platform behaviour against current Microsoft Learn docs. Statements here are design assumptions, not tested facts.
5. Only change the dev environment the owner names. Ask before importing, publishing or deleting anything.
6. In your final report, mark each requirement done, partial or not done, and say what you could not test.

## 1. Why this exists

Around 10 record types share some stages of one process but not others. Out-of-the-box BPF branching handles this badly.

Users must **see the accurate path ahead**, several stages in advance, updating as record values change.

Example: a purchase over $10,000 shows a Director approval stage before the user gets there. Lower the amount and it disappears from the path. The record's current stage stays where it is.

All stage names, fields and values in this document and the mockup are examples. **Hardcode none of them.** Table names, column names, stage names, stage counts and status values all come from configuration. App-specific behaviour does not belong in the component.

## 2. Requirements

### Pane
- R1. A right-hand side pane (`Xrm.App.sidePanes`) that stays visible while scrolling and switching form tabs. The form header cannot host this. No DOM or CSS hacks against the host app.
- R2. Vertical list of only the stages that apply to the current record, showing completed, current and future states, and "Stage X of Y".
- R3. Stages start collapsed. Clicking opens or closes one; one open at a time.
- R4. The pane updates or closes correctly when the user changes record, table or page. Never show one record's process against another.

### Fields in stages
- R5. An open stage shows its fields with current values, **editable in the pane**.
- R6. Pane and form stay in sync both ways, including unsaved values. There is one unsaved copy: pane edits go through the form (`setValue`, and make sure on-change handlers run), not direct Web API writes.
- R7. Required fields show a red asterisk, not the word "Required". Expose required state to screen readers too.
- R8. Fields can be conditionally shown or hidden.
- R9. Fields can be conditionally required. "Required" means **required to advance only**. It never blocks saving. Do not use `setRequiredLevel` for it.
- R10. A hidden field is never required. Hiding a field does not clear its value.
- R11. No "viewed" or "reviewed" tracking.

### Stage movement
- R12. **Next stage** and **Back** sit inside the current stage, under its fields, so the user must open the stage before advancing.
- R13. Back is hidden on the first applicable stage. On the last, **Finish** replaces Next.
- R14. Next is blocked while a visible required field in the current stage is empty. Name and highlight the missing fields.
- R15. An open previous stage has **Set as active stage**, which moves the record back to it.
- R16. **Changing values never changes the current stage.** Only Next, Back, Set as active stage, or a direct write to the stage column does.
- R17. If the current stage's condition becomes false, it stays current and visible, marked as no longer applicable. Next goes to the next applicable stage by order, Back to the previous one.

### Finish
- R18. Finish applies the same required-field check as Next, then records completion and saves.
- R19. A per-process setting says whether Finish **deactivates the record**, and if so which **status reason integer** to set. It must belong to the table's inactive state; fail visibly if not. If deactivation is off, the record stays active and the pane shows it as complete.

### Configuration
- R20. An admin specifies the stages (any number, names, order), the fields in each, and for each field a visible-when and required-when condition. Stages can have a visible-when condition, which gives different record types different paths.
- R21. Configuration travels **in the solution**, not as Dataverse rows or environment variables. Changing it needs a deployment, not a code change to the component.

## 3. Enforcement scope

**Checks are client-side only. Do not build a plug-in.** Flows, imports and API calls can move stages and finish records without any check. This is accepted. State it in the README. An app that needs a rule that cannot be skipped adds its own server logic.

## 4. UI reference

See `mockup/`. The owner approved the look. The screenshot shows the collapsed state. The `.dc.html` file is design-tool source: read it for layout and behaviour; do not run or copy it as production code. Its nav, command bar and form sections only imitate Power Apps. You are building the pane.

Open current stage:

```
(2) Manager review                     Current
    Justification *   [                     ]
    Cost center *     [ CC-100              ]
    Priority          [ Normal              ]
    [ <- Back ]  [        Next stage ->     ]
```

Accent `#0f5c9c`, required/error `#b10e1c`, Segoe UI, pane about 360px wide. Use Fluent UI if it fits. Keyboard accessible.

Where the mockup differs, this spec wins:
- It has no Finish button.
- It tracks the current stage by list position. Use the stage key.
- Every field is a text box. Real controls must match the column type.

## 5. Architecture

| Part | Plan |
|---|---|
| Pane UI | PCF control (TypeScript + React) in a custom page in the side pane. Confirm hosting in the spike. Use a plain HTML web resource only if the spike shows a reason and the owner agrees. |
| Form script | TypeScript form library. Opens the pane, reads the config, reads and writes form values, runs Next, Back and Finish. |
| Bridge | Small typed message interface between form script and pane. The form script passes the config to the pane. |
| Config | Script web resource generated from JSON, added to the form as a library. |
| Data | Two columns on each target table. No new tables. |
| Packaging | Solution-based, deployable with `pac` CLI. |

**Repos:** this repo holds the generic component. Each project keeps only its own config JSON in its own repo, without forking code. Make the config build step and schema usable from there, and document how.

### Columns on each target table
- **Current stage**: single line of text, holds the stage key.
- **Completed on**: date and time. Distinguishes "on the last stage" from "finished".

No traversed path: the path is computed from the config and current values.

### Config

Source of truth: `<name>.process.json`, validated by a JSON Schema. A build step generates `<name>.process.config.js`:

```js
// Generated from request.process.json. Do not edit.
window.ProcessPaneConfigs = window.ProcessPaneConfigs || {};
window.ProcessPaneConfigs["new_request"] = { /* the JSON */ };
```

Example source:

```json
{
  "table": "new_request",
  "stageColumn": "new_stage",
  "completedColumn": "new_completedon",
  "finish": { "deactivate": true, "statusReason": 2 },
  "stages": [
    { "key": "manager_review", "name": "Manager review",
      "fields": [
        { "column": "new_justification",
          "requiredWhen": { "all": [
            { "column": "new_amount", "op": "gt", "value": 5000 } ] } }
      ] },
    { "key": "director_approval", "name": "Director approval",
      "visibleWhen": { "all": [
        { "column": "new_amount", "op": "gt", "value": 10000 } ] },
      "fields": [ { "column": "new_budgetline", "requiredWhen": true } ] }
  ]
}
```

- Array order is display order. Omitted `visibleWhen` means always; omitted `requiredWhen` means never.
- One process per table.
- Stage keys are unique and permanent; names can change. A record holding an unknown key must show a visible error and write nothing. Document how to migrate records before removing a stage.
- The build fails on schema errors and duplicate keys. Offer an optional check of column names against the dev environment.
- Invalid config at runtime shows an error naming the bad entry. Never silently skip a requirement.

## 6. Rules

- Conditions are structured JSON (column, operator, value) with one level of `all` / `any`. No expression language, no `eval`.
- Define operators per column type (equals, not equals, greater, less, in, is empty, is not empty) and null behaviour.
- Conditions read current form values, including unsaved ones. A referenced column must be on the form; report it if missing.
- A new or unset record shows the first applicable stage and writes nothing until the user acts.

## 7. Spike first (biggest risk)

A side pane is not handed the form's `formContext`. With throwaway code in dev, prove:

1. The form script opens the pane and they exchange messages (`BroadcastChannel` is one idea; it is not a documented Power Apps pattern, so compare alternatives).
2. Edits in either place update the other before save.
3. It works after changing tabs, moving to another record, on new unsaved records, and with two browser tabs open (no cross-talk).
4. Lookups, choices and dates can be edited from the pane in an acceptable, supported way.
5. A PCF in a custom page is a workable host.

If any fail, stop and present options.

## 8. Testing and done

- Unit tests: rule evaluator, path calculation, stage movement, config validation.
- Manual test script for the owner covering R1 to R21.
- Edge cases: record type changes mid-process, no applicable stages, field not on the form, read-only or column-secured fields, user without write access, save failure during Next or Finish, concurrent edit.
- Test that editing any value never changes the current stage.
- Test Finish with deactivation on and off, and with an invalid status reason.
- Prove it is generic: two tables with different stage counts, no component code changes.
- README: setup, deploy, adding the pane to a table, config reference, enforcement limit, and how a flow moves or finishes a record (it must set stage, completed on and status itself).

## 9. Out of scope unless the owner says otherwise

Plug-ins or server enforcement, configuration tables, admin UI, stage history and duration reports, parallel stages, multi-table processes, approval routing and notifications, mobile and offline, migrating existing BPF instances.

## 10. Open questions

Suggested defaults; confirm before relying on them.

1. Which table is first? Please give example stages, fields and conditions.
2. Which column types must the pane edit?
3. Dev environment, publisher prefix, and how will you authenticate `pac`? (Never put credentials in the repo.)
4. Should Next, Back and Set as active stage save immediately? Default: yes, including pending form edits; if the save fails, the stage does not change.
5. Who may move backwards? Default: anyone with write access; nothing resets.
6. Are fields in past and future stages editable? Default: yes.
7. Should an earlier stage with empty required fields lack its checkmark? Default: yes, display only.
8. Can a finished process be reopened? Default: if still active, Set as active stage clears completed on; if deactivated, the pane is read-only until reactivated, and reactivating does not by itself clear completed on.
9. Should views show stage names instead of keys? Default: keys, using readable ones.
10. Some system tables close records through special actions. Must any be supported? Default: no.
11. Is there an existing BPF to retire, and does anything report on it?
