# Test script

For the owner, in a dev environment. Automated tests cover the rules; this covers what only Power Apps can show.
**New** marks what has never run in Power Apps. Do those first. Write Works, or what happened instead, under Result.

## Before you start

1. Import the newest zip from [solutions](../solutions) and **publish**. Publishing everything also publishes other people's unpublished work.
2. Use a test table with a config that has: two stages or more with a branch, a number with a maximum, a required field, a date, a lookup, `ownerid`, and `"deactivate": true`. Set it up with the [guide](guide.md).
3. Put the BPF Panel on two form tabs.

## Setting up

| # | Do this | Expect | Result |
|---|---|---|---|
| S1 **New** | Open `check.html` and choose the config with a misspelt column | It names the column, and gives no `.js` file | |
| S2 **New** | Choose the correct config | "The config matches the table", a `.js` file, and the columns the form needs | |
| S2a **New** | Set a lookup's `view` to a GUID that is not a view, then to a view of another table | It names the field and the problem | |
| S3 **New** | Take a column used by the config off the form, publish, choose the file again | It names the column and the form. The `.js` file is still offered | |
| S4 **New** | Put it back, publish, choose the file again | "The form … has what the BPF needs" | |
| S5 **New** | Open `diagram.html`, choose the config, use **Try out values** | The path matches what the form shows for the same values | |
| S6 **New** | Save a record on a stage, remove that stage from a copy of the config, and choose the copy | It names the stage, with the right number of active and inactive records. The `.js` file is still offered | |
| S7 **New** | Choose the full config again | "No records you can read are on a stage this config lacks" | |

## Fields

| # | Do this | Expect | Result |
|---|---|---|---|
| F1 | Edit a field in the BPF, then on the form, without saving | Each shows the other's value | |
| F2 | Change a value that decides the branch | Only future stages change (R16, R17) | |
| F3 **New** | In the BPF, type a number above the maximum and click **Next stage** straight away | The stage does not change. "Correct: …" shows, with your number still in the field | |
| F4 **New** | Now type a valid number on the form instead | The error goes away and the BPF shows the new number | |
| F5 **New** | Change the owner to a team, then back to a user | The picker offers both, and the BPF shows which one it is. There is no clear button | |
| F6 **New** | Click a lookup, then its magnifying glass | The first opens on recent records, the second on all records | |
| F6a **New** | Set `view` on the lookup, then click it, then its magnifying glass | Both open on the view's records only. There is no other view to choose, and no recent records | |
| F6b **New** | In that picker, search for a record that exists but is not in the view | It is not found. **Please report if it is** | |
| F6c **New** | Use the same column with another view in another stage | Each stage offers its own view | |
| F6d **New** | Set `view` on `ownerid` to a view of users | Only users are offered, no teams | |
| F7 **New** | Click a field's label, for a field on the open form tab, then on another one | The form goes to the field and highlights it for 5 seconds | |
| F8 | Open a stage with a field you may not edit | The field is greyed out. If it is required and empty, Next says someone with access must fill it in | |

## Moving

| # | Do this | Expect | Result |
|---|---|---|---|
| M1 | New record: fill in the first stage, **Next stage** | One save, then stage 2 | |
| M2 | **Next stage** with a required field empty | Blocked. The field is named and highlighted | |
| M3 | **Back**, then **Set as active stage** on a past stage | The record moves there. Later stages leave the past | |
| M4 | Make a save fail, for example with an empty field the form itself requires, then **Next stage** | "Nothing was changed", and the stage stays | |
| M5 | Put an unknown key in Traversed Path | It shows as "Unknown stage". The rest works | |
| M6 | Use a record as someone without write access | Everything shows, nothing can be changed | |

## Finishing

| # | Do this | Expect | Result |
|---|---|---|---|
| E1 | **Finish** | The record is inactive with the right status reason, and the BPF is complete | |
| E2 | **Reactivate** in the last stage | The BPF reopens there. BPF Completed On is empty | |
| E3 **New** | Finish again. Use **Activate** in the command bar, then change a field and save | The BPF reopens. BPF Completed On is empty after the save. If it is not, it must be after the next stage button; please report which | |
| E4 **New** | Set BPF Completed On on an active record with a flow or Advanced Find. Open it, change a field and save | The BPF shows as open, but BPF Completed On is still there | |
| E5 | Set `deactivate` to `false`, and finish a record | The BPF is complete and the record stays active | |

## On screen

| # | Do this | Expect | Result |
|---|---|---|---|
| V1 | Scroll a long form on desktop, with a stage open | The BPF stays in view. Menus open on top of it | |
| V2 | Switch form tabs, records and tables | The BPF always matches the record | |
| V3 | Open two records in two browser tabs and edit one | The other does not change | |
| V4 **New** | Put the BPF in a narrow column | Labels go above the fields | |
| V5 | Use only the keyboard | Every stage, field and button can be reached and used | |
| V6 | Repeat F1, F3, F7, M1 and E1 in the mobile app | Same as on desktop. The BPF scrolls with the form | |

If something goes wrong, set the On Load handler's parameters to `{"debug": true}`, publish, and send the lines at the bottom of the BPF.
