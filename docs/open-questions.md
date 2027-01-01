# Open questions

Nothing here is decided until the Answer column is filled in. "Yes" accepts the
suggested default. Answers here override `SPEC.md` where they differ. "Source" says whether
the question comes from spec section 10 or was raised by Claude in review. Defaults on
review questions are Claude's suggestions, not the owner's.

## Round 1

| # | Source | Question | Suggested default | Answer |
|---|---|---|---|---|
| 1 | Review | What does the first build cover? | The spike, plus the rules engine and pane UI running locally against a fake form. Nothing else until the spike passes. | Yes |
| 2 | Review | If the PCF in a custom page fails the spike, may the pane move to an HTML web resource? | Yes. Keep the React UI independent of its host so the switch is small. | Yes |
| 3 | Spec 1 | Which table is first? | A throwaway test table using the mockup's stages, not a real table. | Yes |
| 4 | Review | Is record type a choice or a lookup? Lookup IDs can differ between environments, but the config is the same everywhere. | Choice. Lookup conditions support only is empty / is not empty. | Open: owner asked for an explanation. See round 2. |
| 5 | Spec 2 | Which column types must the pane edit? | Text, multiline text, whole number, decimal, currency, choice, yes/no, date, date and time, single-table lookup. | Yes |
| 6 | Spec 3 | Who deploys? | Claude builds a solution zip; the owner imports it. No credentials needed. | Yes |
| 7 | Spec 3 | Which publisher prefix? | A dedicated publisher for the component, prefix `ppn`. | **Changed:** publisher `AndrewHunter`, prefix `ach`. |
| 8 | Review | When is the first stage written? An unset record has only a computed stage, so editing a value could change it, which conflicts with R16. | Write it as part of the first save of a new record. Existing unset records stay unset until a stage button is used. | **Partly open:** the pane and first stage should appear before the record is saved, like an out-of-the-box BPF. See round 2. |
| 9 | Spec 4 | Do stage buttons save immediately? | Yes, including pending edits. If the save fails, the stage does not change. On an unsaved record, Next creates it already at the next stage. | Yes |
| 10 | Spec 5 | Who may move backwards? | Anyone with write access. No required-field check; nothing resets. | Yes |
| 11 | Spec 6, 7 | Are past and future stages editable, and does an earlier stage with empty required fields lose its checkmark? | Yes to both. | Yes |
| 12 | Spec 8 | How is a finished process reopened? | Active: Set as active stage clears completed on, and also appears on the last stage. Deactivated: read-only until reactivated. Reactivating does not clear completed on. | Yes |
| 13 | Review (superseded by 25) | What if a current stage that no longer applies is the last one left? | It counts in "Stage X of Y", and shows Finish when no later stage applies. | Yes |
| 14 | Review | What if a configured column is not on the form? | Show an error naming it, and block Next and Finish while it affects the current stage. | Yes |
| 15 | Review | What if a required field is read-only for this user? | The pane follows the form's locked state. Next stays blocked and says the user cannot edit the field. | Yes |
| 16 | Review | How do conditions treat empty values? | Empty is not zero. Equals, greater, less and in are false; not equals is true. "No" on a yes/no field counts as filled in. | Yes |
| 17 | Review | How does the pane open and close? | Opens with the form, can be collapsed but not closed, and is removed on leaving the record. | Yes |
| 18 | Spec 9 | Do views show stage names or keys? | Keys, using readable ones. | **Changed:** an "Active Stage" column must show the display name, not the key. See round 2 for how. |
| 19 | Spec 10 | Must system tables that close through special actions be supported? | No. | Yes |
| 20 | Spec 11 | Is there an existing BPF to retire, and does anything report on it? | None that affects this build. | Yes |

## Round 2

| # | Source | Question | Suggested default | Answer |
|---|---|---|---|---|
| 21 | Q4 | Can branches depend on which row a lookup points to? | No. | **Changed:** yes. Fixed values are GUIDs; two lookups compare by GUID. |
| 22 | Q8 | Does every record start at the same stage and branch from there? The pane shows it before the first save. | Yes. | Yes |
| 23 | Q18 | How is the display name stored? | Two text columns: Active Stage (name, for people) and a stage key (hidden, used by the component). Both are written together. After a stage is renamed, a record shows the old name until its next stage move. | Yes |

## Round 3: branching

| # | Question | Suggested default | Answer |
|---|---|---|---|
| 24 | Does each stage list conditional next stages, replacing show-when on stages? | Yes. First match wins; the last rule is the "otherwise". | Yes |
| 25 | What if values change so the current stage is off the path? | Recalculate the path. | **Changed:** store a traversed path of visited stages. Past stages come from it, never from recalculation. It is trusted even if it makes no sense, and must not cause a failure. |
| 26 | Can condition groups be nested? | Yes. | Yes, plus `not` and has data / has no data. |
| 27 | Are fields on the primary record's form enough for conditions? | Yes. | Yes. Fields can be compared with fixed values or other fields. |

## Round 4: traversed path

| # | Question | Suggested default | Answer |
|---|---|---|---|
| 28 | Does moving back remove the later stages from the traversed path? | Yes. | Yes |
| 29 | Is the "no longer applicable" label dropped? | Yes. | Yes |
| 30 | If the active stage key is unknown, can the user still move back to a known past stage? | Yes. Show an error and block Next and Finish. | Yes, but this is not a full fix: the message must send the user to an administrator. |

## Round 5: naming

Raised by the owner during the spike. Applied in 0.2.0. Rounds above keep the old names, "process" and "process pane".

| # | Question | Suggested default | Answer |
|---|---|---|---|
| 31 | How are columns named? | | Proper case for display names and schema names. |
| 32 | What replaces "Process" and "Process Pane"? | "Better BPF" for the product and "BPF Panel" for the pane, to tell it apart from the out-of-the-box BPF. | "Better BPF" for the solution, web resources and form handler. "BPF" and "BPF Panel" everywhere else. |

## Round 6: from testing

| # | Request | Decision |
|---|---|---|
| 33 | No connection details at the bottom of the panel. | Off unless the form handler is given `"debug": true`. |
| 34 | Off the primary record's form, neither the panel nor its button may show. | The panel is closed, not hidden or collapsed, which removes its button too. |
| 35 | Panel width follows whether a stage is open. | 300px collapsed, 400px open. |
| 36 | Widths the user drags should persist, separately for each state. | Remembered in the browser, for all records and tables. Not carried to other browsers or devices. 300px is the minimum with a stage open. |
| 37 | Reactivating a finished record. Replaces the deactivated part of question 12. | A **Reactivate** button on the last stage activates the record and clears completed on. If the record is activated another way, the BPF reopens at the last stage by itself; the old completed on date is removed by the next save. |
| 38 | Smaller minimum width. | 50px with all stages collapsed, showing only the stage numbers. Power Apps documents a 300px minimum for side panes, so it may not allow less. |
| 39 | Which status reason, when a table has several? | Finish: `finish.statusReason` in the config. Reactivate: the user picks from the active ones, starting at the table's default; no list if there is only one. Microsoft documents no way to open its own Activate dialog from a script. |
| 40 | 50px panel. Replaces 38. | Power Apps does not allow it. Instead, a side bar the user collapses stays collapsed on later records, and its button shows the stage number. |
| 41 | Reactivate's status reason list, and the stage badge. Changes 39 and 40. | The list appears in a pop-up after clicking Reactivate. No badge. |
| 42 | Go below Power Apps' minimum side pane width by overriding its page styling. | Dropped: see 43. The code is in git history (`src/form/narrow.ts`). |
| 43 | Side panes do not work in the mobile app. Put the BPF on the form instead? **Replaces the side pane everywhere, so also 34 to 36, 38 and 40.** | Yes, on the form everywhere, added to each form tab that needs it. On desktop it should stay in view while the form scrolls; if Power Apps prevents that, it scrolls with the form. Most people use desktop. Mobile must work, but needs neither pinning nor a side-by-side layout. |
| 44 | One collapsed line on mobile? | No. Always show every stage. |
| 45 | Make the BPF's section taller so it can stay in view? | Yes, as tall as the form beside it, only on desktop. If it still does not work, leave it. |

## Round 7: after the spike

| # | Question | Decision |
|---|---|---|
| 46 | Detect that another person moved the record? | Not built, to stay consistent with Power Apps forms. The last save wins. Owner to confirm. |
| 47 | Test with a second table? | Skipped. The owner will see it when deploying to a real dev environment. |
| 48 | Setup guide | Short and clear, with a sample config that shows every capability. |
| 49 | Narrow columns | Labels go above the fields. |
| 50 | Traversed Path column type | Single line of text, 4000 characters, instead of multiline. Existing multiline columns still work. |
| 51 | Completed On column name | "BPF Completed On" (`bpfcompletedon` after the prefix). The config setting is `bpfCompletedOn`, so configs from before 0.5.0 must be changed. |

## Round 8: owner field and comments

| # | Request | Decision |
|---|---|---|
| 52 | Support the owner as a BPF field. Extends question 5, which covered single-table lookups. | Use the column `ownerid`. It is a polymorphic lookup: the picker offers users and teams and opens on the current owner's type, and the panel shows which type the owner is. It cannot be cleared. Other polymorphic lookups, such as Customer, show the type too. Conditions compare the GUID, as for any lookup; there is none for "is a user" or "is a team". |
| 53 | Comments in the config. | A `comment` key, with any value, is allowed in every object. It is ignored, and left out of the generated script. |

## Round 9: diagram

| # | Question | Decision |
|---|---|---|
| 54 | Where does the diagram of a config live? | Its own page, `diagram.html`, beside the check page. It also opens as a plain file. |
| 55 | How are conditions worded? | In plain words with display names, with a switch to logical names and raw values. |
| 56 | What does a stage show? | Its fields, with their visible and required conditions. A switch hides them. |
| 57 | What else? | Trying out values to see the path, and showing comments. Not asked for: downloading an image, a print layout. |

## Round 10: lookups

| # | Request | Decision |
|---|---|---|
| 58 | Open lookups on all records, as the form's own lookups do from their magnifying glass. If not possible, always show all records. | A lookup has a magnifying glass on the right that opens the picker on all records. The rest of the box still opens it on recent records. |

## Round 11: panel heading

| # | Request | Decision |
|---|---|---|
| 59 | Replace the heading "BPF" and add an icon. Changes 32 for the heading only. | "Business process flow", with a flowchart icon in a blue tile. Chosen from five prototypes. |

## Round 12: finding a field

| # | Request | Decision |
|---|---|---|
| 60 | Click a field's label to find it on the form and highlight it for 5 seconds, if the field and its section are visible. | Yes, by moving the focus to it. Its form tab must be visible too, and is opened if needed. Otherwise the label is plain text. The highlight finds the field in the page, which Microsoft does not support; if that stops working, the focus still moves. |

## Round 13: fixes in 0.12.0

The owner asked for these fixes; the details are Claude's.

| # | Question | Decision |
|---|---|---|
| 61 | What happens to a value the form refuses, such as a number above the maximum? | It stays on show with the reason, and blocks Next and Finish in that stage until corrected. It is forgotten if the field gets another value on the form, or is locked. |
| 62 | When is an old completion date removed from an active record? Changes 37. | By the next save only if the open form saw the record being reactivated. Otherwise by the next stage button, so an ordinary save cannot wipe a date set by a flow, or from before `deactivate` was turned on. Such records still show as reopened. |
| 63 | May the BPF's own four columns be fields in a stage? | No. The config is refused. |
| 64 | Does the check page look at forms? | Yes, at published main forms that have the On Load handler: columns, handler settings and the BPF Panel. Problems do not hold back the `.js` file. |
| 65 | Automated tests | Back on the main line, and run on GitHub with the lint, type check and build. |

## Round 14: checking records

The owner asked for the check; the details are Claude's.

| # | Question | Decision |
|---|---|---|
| 66 | Does the check page look at records? | Yes, it counts those whose current stage is not in the config, active and inactive apart. It does not hold back the `.js` file, which may be for another environment. Unknown past stages are not reported, as they do not stop a record. |

## Round 15: lookup views

The owner asked for the setting; the details are Claude's.

| # | Question | Decision |
|---|---|---|
| 67 | How does a lookup show only certain records? | A `view` on the field in the config, the GUID of a system view. Not the form's view, as a field can be on the form more than once. |
| 68 | What happens with a view? | The picker offers only that view, never recent records, and only the view's table. Both parts of the lookup open it the same way. Changes 58 for these lookups. |
| 69 | What if the view is missing, turned off or for another table? | The check page names it. On the form, the picker does not open and the panel says why. |

## Terminology and primary entity (owner, round 2)

- **Primary entity**: the table the process runs on. It has the active stage and completed on columns, and its form shows the pane. **Primary record**: one row of it.
- The config setting is `primaryEntityLogicalName`, a text value. It replaces `table` in the spec's example.
- The owner accepts either a setting on the form or automatic detection. Chosen: automatic. The form script reads the entity's logical name from the form (`formContext.data.entity.getEntityName()`), finds the config with that name and passes it to the pane. The URL is not used.

## Working assumptions

Say so if any of these are wrong.

- Button text and messages are English only. Field labels come from the form.
- Finish with deactivation saves the form first, then sets completed on and status together in one update, so a failure cannot leave the record half finished.
- Project repos need only their config and a copy of the schema. The check page in the environment makes the script, so nothing has to be installed. The build command remains as an alternative.
