# Set up a BPF

You need the System Customizer role, and to have imported and published the solution in [solutions](../solutions).

## 1. Prepare the table

Add four columns to the table. Any names work.

| Column | Type | Holds |
|---|---|---|
| Active Stage | Text | Name of the current stage, for views and reports |
| Active Stage Key | Text | Key of the current stage |
| Traversed Path | Text, maximum 4000 characters (the default is 100) | Keys of the past stages, separated by commas |
| BPF Completed On | Date and time | When the BPF was finished |

## 2. Write the config

1. Copy [sample.bpf.json](../config/sample.bpf.json) and [bpf.schema.json](../config/bpf.schema.json) into one folder in your project.
2. Rename the sample, such as `request.bpf.json`, and change it to fit your table. The [reference](#config-reference) is below.

In VS Code, the schema file gives suggestions and underlines mistakes as you type.

## 3. Check it

Open `https://<your-org>.crm.dynamics.com/WebResources/ach_/betterbpf/check.html` (your environment's own address) and choose your file.
It names anything that does not match the table. When all is well, it gives you a `.js` file and lists the columns the form needs.
It also counts the **records on stages your config does not have**. They could not move on, so move them first. Check in each environment you deploy to, production included, before you deploy: the records differ. Only records you can read are counted.

It checks every published main form that already runs the BPF, so **choose the file again after step 4** to check your form.

To see the BPF as a diagram, open `diagram.html` at the same address and choose the same file. It shows every stage, field, condition and path.
- **Try out values** shows the path a record with those values would take.
- **Logical names and raw values** switches from plain wording to what the JSON says.
- It also works without an environment: save the page to your computer (as "HTML only") and open it there. It then shows logical names only.

## 4. Add it to the form

1. In your solution, add the `.js` file as a **web resource** of type JavaScript.
2. Open the table's main form. Add every column the check page listed. They can be hidden.
3. Put **Active Stage** where the BPF should show, then **Components > + Component > Get more components > BPF Panel**. Tick web, mobile and tablet. Repeat on each form tab that needs it.
4. Under **Form libraries**, add `ach_/betterbpf/form.js` and your `.js` file.
5. Under **Events > On Load**, add the function `ach.BetterBPF.onLoad` from `ach_/betterbpf/form.js`, and tick **Pass execution context as first parameter**.
6. Save and publish.

To change the BPF later: edit the JSON, check it again, replace the web resource's file, and publish.

## Config reference

**Look at the [sample](../config/sample.bpf.json) first.** It is a request that takes a different path for travel, services and large amounts:

| To see | Look at |
|---|---|
| A path that branches | `next` in `intake` and `travel_review` |
| A branch with nested conditions | `next` in `manager_review` |
| A field that shows only sometimes | `contoso_vendor` in `intake` |
| A field required only sometimes | `contoso_justification` in `manager_review` |
| A lookup limited to a view | `contoso_vendor` in `intake` |
| Comparing two columns | `contoso_latebookingreason` in `travel_review` |
| Checking that a column has a value | `contoso_overbudgetreason` in `finance_review` |
| The record's owner, a user or a team | `ownerid` in `manager_review` |
| Ending early | `"goTo": null` in `travel_review` |

**Comments**
- Any `{ }` can have a `"comment"`, as in `travel_review`. The BPF ignores it, and it is left out of the `.js` file.

**Stages**
- `next` is a stage key, `null` for the end, or a list of rules. The first rule that matches wins. The last has no `when`: it is the "otherwise".
- The four columns from step 1 cannot be fields: only the stage buttons may change them.
- `visibleWhen` left out means always. `requiredWhen` left out means never. A hidden field is never required.
- `view`, on a lookup, lets users pick only that view's records. Left out, they can pick any.
  - Use the GUID of a **system view** of the table the lookup points to, not a personal one. Open the view in the app: the GUID follows `viewid=` in the address.
  - The view must exist with the same GUID in every environment, so create it once and deploy it in your solution.
  - A lookup that can hold several tables, such as the owner, then offers only the view's table.
  - It does not affect the field on the form, and the form's own view and filters do not affect the BPF.
- `finish` decides whether finishing makes the record inactive, and with which status reason.

**Conditions**

| Column type | `op` | `value` |
|---|---|---|
| Text | `eq` `neq` `in` `contains` `beginsWith` | Text. Upper and lower case are the same |
| Number, currency | `eq` `neq` `gt` `gte` `lt` `lte` `in` | A number |
| Choice | `eq` `neq` `in` | The choice's number, not its label |
| Yes/No | `eq` `neq` | `true` or `false` |
| Date | `eq` `neq` `gt` `gte` `lt` `lte` | `"2027-01-31"` |
| Lookup, owner | `eq` `neq` `in` | The row's GUID, which must be the same in every environment |

- Combine with `all`, `any` and `not`, as deep as you like.
- Use `otherColumn` instead of `value` to compare with another column.
- `"op": "eq", "value": null` means empty. `neq` with `null` means it has a value.
- An empty column is never greater, less, in, containing or beginning with anything.
- The owner's column is `ownerid`. The GUID is a user's or a team's, and these usually differ between environments, so prefer comparing it with another column, such as `createdby`.
- Multi-select choices, files and images are not supported.

## Good to know

- **Checks run only on the form.** Flows, imports and other apps can change stages without them.
- **Renaming a stage:** change `name`. Existing records show the new name in views after their next move.
- **Never change a stage's `key`.** To remove a stage, first move the records that are on it. The check page (step 3) counts them.
- **Moving a record from a flow:** set Active Stage and Active Stage Key, and add the old stage's key to the end of Traversed Path, after a comma. To finish it, set BPF Completed On. If `finish` has `"deactivate": true`, also deactivate the record **in the same update**: on an active record the BPF would count as reopened.
- **Turning on `deactivate` later:** records that were finished before, and are still active, reopen at their last stage. They keep their BPF Completed On until someone uses a stage button. Deactivate them first if they should stay finished.
- **Owner:** users can pick a user or a team, but not leave it empty. The new owner is saved with the record, or by the next stage move. A user who gives a record away may lose access to it, and then cannot move or finish it.
- **Finding a field:** clicking a field's label in the BPF goes to it on the form and highlights it, opening its form tab if needed. Hidden fields and fields in the form's header have no such link.
- **Two people on one record:** the last save wins, as for any other column.
