# Open questions

Answers go in the "Answer" column or under the question. Until then, everything here is undecided.

## Blocking: needed before the spike

| # | Question | Answer |
|---|---|---|
| 1 | Which table is first? Give example stages, fields and conditions. | |
| 2 | Which column types must the pane edit? | |
| 3 | Dev environment URL, publisher prefix, and how `pac` will authenticate. (No credentials in the repo.) | |
| A | Who deploys to and tests in the dev environment? A Claude Code cloud session needs its network policy to allow the environment's Dataverse host, and `learn.microsoft.com` for checking docs (both were blocked when tested; Microsoft sign-in was reachable). Otherwise the owner deploys and reports results. | |

## Spec section 10: suggested defaults to confirm

| # | Question | Suggested default | Answer |
|---|---|---|---|
| 4 | Do Next, Back and Set as active stage save immediately? | Yes, including pending form edits. If the save fails, the stage does not change. | |
| 5 | Who may move backwards? | Anyone with write access; nothing resets. | |
| 6 | Are fields in past and future stages editable in the pane? | Yes. | |
| 7 | Does an earlier stage with empty required fields lose its checkmark? | Yes, display only. | |
| 8 | Can a finished process be reopened? | If still active, Set as active stage clears completion. If deactivated, read-only until the record is reactivated. | |
| 9 | Is JSON acceptable for entering conditions? | Yes, with validation. No condition builder. | |
| 10 | May integrations or imports set stages without checks? | No bypass. | |
| 11 | Must system tables that close through special actions be supported? | No, custom tables first. | |

## Raised while reviewing the handoff

These are gaps in the spec. The defaults are Claude's suggestions, not the owner's.

| # | Question | Suggested default | Answer |
|---|---|---|---|
| B | Can a table have more than one active process? The spec does not say how one would be chosen. | One active process per table; a second is rejected. | |
| C | What happens to a stage field that is not on the form? R6 routes edits through the form, which may not expose such a column. | Show a visible configuration error naming the field. Admins add it to the form, hidden if they like. | |
| D | What does Next do on a new, unsaved record? Creates must start at the first applicable stage. | Save the new record at the first stage, then move it. If the move fails, the record exists at the first stage. | |
| E | When the current stage no longer applies (R19), does it count in "Stage X of Y"? | Yes, since it is still shown. | |
| F | Is stage history (optional in section 5) wanted? | Not in the first version. | |
