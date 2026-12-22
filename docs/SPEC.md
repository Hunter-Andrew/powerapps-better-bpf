# Process Pane: build handoff

A custom replacement for business process flows (BPF) in Power Apps model-driven apps.

**It is a generic, reusable component.** Stage names, number of stages, fields and conditions are all configuration. It must work on any table in any app. App-specific behaviour (approval rules, automatic stage changes) does not belong in it.

## 0. How to work

1. Read this whole document and `mockup/` before writing code.
2. **Ask the questions in section 10 (plus your own) and wait for answers before building.**
3. Do the spike in section 7 first. Report the result before building the rest.
4. Verify Microsoft API behaviour against current Microsoft Learn docs. Statements here about platform behaviour are design assumptions, not tested facts.
5. Do not change any environment other than the dev environment the owner names. Ask before importing, publishing or deleting anything.
6. Label each requirement's status in your final report: done, partial, not done. Say what you could not test.

## 1. Why this exists

Around 10 record types share some stages of one process but not others. Some stages apply to one type, some to two, some to all. Out-of-the-box BPF branching handles this badly.

Users must be able to **see the accurate path ahead**, several stages in advance, updating as record values change. Moving the active stage by script after the fact does not meet this need.

Example: a purchase over $10,000 shows a Director approval stage before the user gets there. Lower the amount and it disappears from the path. The record's current stage stays where it is.

All stage names, fields and values in this document and the mockup are examples only. Never hardcode them.

## 2. Requirements

### Pane
- R1. A right-hand side pane (`Xrm.App.sidePanes`) that stays visible while scrolling and switching form tabs. The form header cannot host this (PCF is not supported in the high-density header). No DOM or CSS hacks against the host app.
- R2. Vertical list of only the stages that apply to the current record. Show completed, current and future states, and "Stage X of Y".
- R3. Stages start collapsed. Clicking opens or closes one; one open at a time.
- R4. The pane updates or closes correctly when the user changes record, table or page. Never show one record's process against another.

### Fields in stages
- R5. An open stage shows its fields with their current values, **editable in the pane**.
- R6. Pane and form stay in sync both ways, including unsaved values. There must be one unsaved copy: pane edits go through the form (`setValue`, then make sure on-change handlers run), not direct Web API writes.
- R7. Required fields show a red asterisk, not the word "Required". Also expose required state to screen readers.
- R8. Fields can be conditionally shown or hidden.
- R9. Fields can be conditionally required. "Required" means **required to advance stage only**. It must never block saving. Do not use `setRequiredLevel` for this.
- R10. A hidden field is never required. Hiding a field does not clear its value.
- R11. No "viewed" or "reviewed" tracking.

### Stage movement
- R12. **Next stage** and **Back** sit inside the current stage, under its fields. So the user has to open the current stage before advancing.
- R13. Back is hidden on the first stage. On the last applicable stage, **Finish** replaces Next.
- R14. Next is blocked if a visible required field in the current stage is empty. Name the missing fields and highlight them.
- R15. An open previous stage has **Set as active stage**, which moves the record back to it.
- R16. Stage movement rules are enforced server-side too, so imports, flows and API calls cannot skip them.

### Configuration
- R17. Configuration is Dataverse data. An admin specifies the stages (any number, any names, order), the fields in each stage, and for each field a visible-when and a required-when condition. Stages can also have a visible-when condition, which covers differing paths per record type. No code change is needed for any of this.

### No automatic stage changes
- R18. **Changing values never changes the record's current stage**, in the pane, form script or plug-in. Only Next, Back, Set as active stage, or a direct write to the stage column does. Conditions change only what is displayed and what a user's next action checks.
- R19. If the current stage's condition becomes false, it stays current and visible, marked as no longer applicable. Next goes to the next applicable stage by order, Back to the previous applicable one. An earlier stage that becomes applicable simply appears in the path.

### Finish
- R20. Finish applies the same required-field check as Next, then marks the process complete and saves.
- R21. A per-process setting says whether Finish **deactivates the record**. If yes, the config holds the **status reason integer** to set. Validate that it is a status reason of the target table's inactive state; fail visibly if not. If no, the record stays active and the pane shows the process as complete.

## 3. UI reference

See `mockup/`. The owner approved the look. The screenshot shows the collapsed state. The `.dc.html` file is design-tool source: read it for layout and behaviour, do not run or copy it as production code. The left nav, command bar and form sections in it only imitate Power Apps; you are building the pane.

Open current stage:

```
(2) Manager review                     Current
    Justification *   [                     ]
    Cost center *     [ CC-100              ]
    Priority          [ Normal              ]
    [ <- Back ]  [        Next stage ->     ]
```

Accent `#0f5c9c`, required/error `#b10e1c`, Segoe UI, pane about 360px wide. Use Fluent UI if it fits. Keyboard accessible.

The mockup cuts corners and has no Finish button (this spec wins). Do not copy these:
- It tracks the current stage by list position. Store the stage record's ID.
- Every field is a text box. Real controls must match column type.
- All data, stages and rules in it are invented examples.

## 4. Proposed architecture

Change it if the spike or docs show a better way, and say why.

| Part | Proposal |
|---|---|
| Pane UI | PCF control (TypeScript + React) hosted in a custom page in a side pane. Confirm hosting in the spike. |
| Form script | TypeScript. Opens the pane on load, reads and writes form values, pushes changes to the pane, runs Next/Back. |
| Bridge | A small typed message interface between form script and pane (see section 7). |
| Server | C# plug-in validating stage changes. |
| Config | Dataverse tables below. |
| Packaging | One solution, deployable with `pac` CLI. |

Keep everything generic: no table, column or stage names, stage counts or status values hardcoded. The owner intends the UI to be a PCF control; use a plain web resource only if the spike shows a reason and the owner agrees.

## 5. Data model (proposed, confirm names and publisher prefix)

- **Process**: name, target table, active, deactivate-on-finish (yes/no), finish status reason (integer, required when deactivating).
- **Stage**: process, name, order, show-when condition (record type is just a column in a condition).
- **Stage field**: stage, column logical name, order, show-when condition, required-mode (never, always, conditional), required-when condition.
- **On the target table**: lookup to the current Stage, and a way to record completion (for example a completed-on date).
- **Stage history** (optional, ask first): record, stage, who, when, direction.

## 6. Rules

Conditions are structured JSON: column, operator, value, with one level of AND/OR. No expression language.

```json
{ "all": [ { "column": "new_amount", "op": "gt", "value": 10000 } ] }
```

- Define operators per column type (equals, not equals, greater, less, in, is empty, is not empty). Define null behaviour explicitly.
- Evaluate in the client (display) and plug-in (enforcement). Keep **one shared set of JSON test cases** run against both the TypeScript and C# evaluators.
- Plug-in: evaluate the merged pre-image plus incoming changes, **only when the stage or completion is being changed**. It validates and may reject; it never picks or changes the stage. Forward moves go to the next applicable stage and require the current stage's visible required fields. Backward moves may go to any earlier applicable stage. Finish gets the same check.
- New records start at the first applicable stage. Check direct creates that try to start later. An existing record with no stage shows the first applicable one and writes nothing until the user acts.
- Invalid or missing config must fail visibly, naming the bad row. Do not silently skip a requirement.

## 7. Spike first (biggest risk)

A side pane web resource is not handed the form's `formContext`. Prove, in the dev environment, with a throwaway version:

1. The form script opens the pane and they can exchange messages (`BroadcastChannel` is one idea; it is not a documented Power Apps pattern, so compare alternatives).
2. Editing in either place updates the other before save.
3. It still works after changing tabs, moving to another record, new unsaved records, and with two browser tabs open (messages must not cross between them).
4. Lookups and choices can be edited from the pane in an acceptable, supported way.

If any of these fail, stop and present options.

## 8. Testing and done

- Unit tests: rule evaluator, path calculation, stage movement.
- Manual test script for the owner covering R1 to R21.
- Edge cases: record type changes mid-process, no applicable stages, field on the stage but not on the form, read-only or column-secured fields, user without write access, save failure during Next, concurrent edit by another user.
- README: setup, deploy, how to add the pane to a new table, and how to configure stages, fields, conditions and finish behaviour.
- Test that editing any value never changes the current stage.
- Test Finish with deactivation on and off, and with an invalid status reason.
- Prove it is generic: configure two different tables with different stage counts without code changes.

## 9. Out of scope unless the owner says otherwise

Parallel stages, stages spanning several tables, stage duration reports, approval routing and notifications, mobile and offline, a custom admin UI (use model-driven forms for config), migrating existing BPF instances.

## 10. Open questions

Each has a suggested default; confirm before relying on it.

1. Which table will you test on first? Please give example stages, fields and conditions.
2. Which column types must the pane edit?
3. Dev environment, publisher prefix, and how will you authenticate `pac`? (Never put credentials in the repo.)
4. Should Next, Back and Set as active stage save immediately? Default: yes, including pending form edits; if the save fails, the stage does not change.
5. Who may move backwards? Default: anyone with write access; nothing resets.
6. Are fields in past and future stages editable in the pane? Default: yes, as in the mockup.
7. Should an earlier stage with empty required fields lack its checkmark? Default: yes, display only.
8. After Finish, can the process be reopened? Default: if still active, Set as active stage clears completion; if deactivated, the pane is read-only until the record is reactivated.
9. Is entering conditions as JSON acceptable for admins, or is a condition builder needed? Default: JSON with validation.
10. Do integrations or bulk imports need to set stages directly without checks? Default: no bypass.
11. Some system tables close records through special actions, not a status update. Must any be supported? Default: no, custom tables first.
