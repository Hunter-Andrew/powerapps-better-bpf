# Open questions

Nothing here is decided until the Answer column is filled in. "Source" says whether
the question comes from spec section 10 or was raised by Claude in review. Defaults on
review questions are Claude's suggestions, not the owner's.

## Round 1

| # | Source | Question | Suggested default | Answer |
|---|---|---|---|---|
| 1 | Review | What does the first build cover? | The spike, plus the rules engine and pane UI running locally against a fake form. Nothing else until the spike passes. | |
| 2 | Review | If the PCF in a custom page fails the spike, may the pane move to an HTML web resource? | Yes. Keep the React UI independent of its host so the switch is small. | |
| 3 | Spec 1 | Which table is first? | A throwaway test table using the mockup's stages, not a real table. | |
| 4 | Review | Is record type a choice or a lookup? Lookup IDs can differ between environments, but the config is the same everywhere. | Choice. Lookup conditions support only is empty / is not empty. | |
| 5 | Spec 2 | Which column types must the pane edit? | Text, multiline text, whole number, decimal, currency, choice, yes/no, date, date and time, single-table lookup. | |
| 6 | Spec 3 | Who deploys? | Claude builds a solution zip; the owner imports it. No credentials needed. | |
| 7 | Spec 3 | Which publisher prefix? | A dedicated publisher for the component, prefix `ppn`. | |
| 8 | Review | When is the first stage written? An unset record has only a computed stage, so editing a value could change it, which conflicts with R16. | Write it as part of the first save of a new record. Existing unset records stay unset until a stage button is used. | |
| 9 | Spec 4 | Do stage buttons save immediately? | Yes, including pending edits. If the save fails, the stage does not change. On an unsaved record, Next creates it already at the next stage. | |
| 10 | Spec 5 | Who may move backwards? | Anyone with write access. No required-field check; nothing resets. | |
| 11 | Spec 6, 7 | Are past and future stages editable, and does an earlier stage with empty required fields lose its checkmark? | Yes to both. | |
| 12 | Spec 8 | How is a finished process reopened? | Active: Set as active stage clears completed on, and also appears on the last stage. Deactivated: read-only until reactivated. Reactivating does not clear completed on. | |
| 13 | Review | What if a current stage that no longer applies is the last one left? | It counts in "Stage X of Y", and shows Finish when no later stage applies. | |
| 14 | Review | What if a configured column is not on the form? | Show an error naming it, and block Next and Finish while it affects the current stage. | |
| 15 | Review | What if a required field is read-only for this user? | The pane follows the form's locked state. Next stays blocked and says the user cannot edit the field. | |
| 16 | Review | How do conditions treat empty values? | Empty is not zero. Equals, greater, less and in are false; not equals is true. "No" on a yes/no field counts as filled in. | |
| 17 | Review | How does the pane open and close? | Opens with the form, can be collapsed but not closed, and is removed on leaving the record. | |
| 18 | Spec 9 | Do views show stage names or keys? | Keys, using readable ones. | |
| 19 | Spec 10 | Must system tables that close through special actions be supported? | No. | |
| 20 | Spec 11 | Is there an existing BPF to retire, and does anything report on it? | None that affects this build. | |

## Working assumptions

Say so if any of these are wrong.

- Button text and messages are English only. Field labels come from the form.
- Finish with deactivation saves the form first, then sets completed on and status together in one update, so a failure cannot leave the record half finished.
- How project repos consume the config build step is decided after the spike.

## To verify in the spike

- Whether a custom page in a side pane can exchange messages with the form in a supported way. Microsoft's PCF reference says calling `Xrm` methods the framework does not expose is unsupported.
- Whether the custom page must be created by hand in Power Apps Studio, and which environment settings it needs.
