# Spike test guide

> For version **0.2.4** (Better BPF). If you started testing **0.1.0** (Process Pane), finish with
> [the guide for that version](https://github.com/Hunter-Andrew/powerapps-better-bpf/blob/9c717aa3cb368f71dafaec8e807b2206e5c135fb/docs/spike-test.md).
> The two are separate installs. Clean up 0.1.0 before importing this one, to avoid mixing them up.

This checks the riskiest assumption: that a side panel and a form can work together in a
real model-driven app. Everything has run only against a **fake form** so far, so any step
here may fail. Please report what you see, including error text.

There are two versions of the panel with the same UI and behaviour:

- **Part A, web page**: quick to set up. It shows whether the form script and messaging work.
- **Part B, PCF in a custom page**: the version we want. If A works and B does not, the problem is the custom page.

Use a dev environment. You need the System Customizer or System Administrator role.

## 1. Import

1. In [make.powerapps.com](https://make.powerapps.com), pick the dev environment.
2. If you already have a publisher with the prefix `ach`, check that its unique name is `AndrewHunter`
   (**Solutions > Publishers**). If it differs, stop and tell Claude: the import may clash with it.
3. Download the zips from [spike/solutions](../spike/solutions). **Solutions > Import solution**: import `BetterBPF_0_2_4_0.zip`, then `BetterBPFTest_0_2_4_0.zip`.
4. **Publish all customizations**. This also publishes anyone else's unpublished work in that environment.

## 2. Create the test table

1. Open `https://<your-org>.crm.dynamics.com/WebResources/ach_/betterbpf/setup.html`
   (use your environment's own address).
2. Select **Create the test table** and wait for "The test table is ready". It lists each step.
   If it says "Stopped", copy the message. You can run it again safely.
3. In make.powerapps.com, open the **Better BPF Test** solution. Select **New > App > Model-driven app**,
   name it "Better BPF Test App", add the **BPF Test** table, then save and publish.

## 3. Part A: web page version

Play the app, open **BPF Tests** and select **New**.

| # | Do this | Expect | Result |
|---|---|---|---|
| A1 | Look at the right side | Panel titled BPF: "Stage 1 of 4", Intake is current, all collapsed | |
| A2 | Leave the new form without typing | No "unsaved changes" warning; the panel goes away | |
| A3 | New again. Open Intake in the panel, fill in Request Type = Purchase, Amount = 18000, Description | Values appear on the form straight away, still unsaved. Director approval appears in the path | |
| A4 | Change Amount to 500 on the form, then back to 18000 | The panel follows; Director approval goes and comes back | |
| A5 | Fill in Name on the form, then **Next stage** in the panel | One save. "Stage 2 of 5", Intake has a checkmark | |
| A6 | Open Manager review, select **Next stage** | Blocked. Justification and Cost Center are named and highlighted | |
| A7 | Fill in the text, a date and the Requester lookup in the panel | All reach the form with the right date and person | |
| A8 | **Next stage**, then change Request Type to Contract and Amount to 10 on the form | Current stage stays Director approval and past stages stay. Legal review appears after it | |
| A9 | **Back**, then open Intake and **Set as active stage** | Moves back. Later stages are no longer shown as past | |
| A10 | Switch form tabs or scroll (use Related if there is one tab) | The panel stays and still works | |
| A11 | Create a second record. Switch between the two | The panel always matches the open record | |
| A12 | Open the two records in two browser tabs; edit one | The other tab's panel does not change | |
| A13 | With the panel showing, go to a list, then to a record of another table such as a user | The panel **and its button on the right** go away almost at once, and stay away | |
| A13a | Open and close a stage | The panel is wider while a stage is open and narrower when all are closed | |
| A13b | Drag the panel's edge with a stage open, wait a second, then do the same with all closed. Open and close stages, then refresh the page | Each of the two widths is remembered separately | |
| A13c | Collapse the side bar with Power Apps' own control, then open another test record, go to a list and come back | Only the thin bar shows, with the stage number on the BPF button, and it stays collapsed. Expand it: it stays expanded on the next record | |
| A14 | New record: fill in Name and save with the form's own **Save** | Active Stage becomes Intake in the list view (add the column to the view) | |
| A15 | Take a record to Close out, then **Finish** | Panel says "Complete (read-only)". The record is now Inactive with status reason Completed (set in the config; the table default is Inactive). In Close out, pick a **Status Reason** and **Reactivate**: the record is active with that status reason and the BPF reopens there. Finish again, then use **Activate** in the command bar: the panel reopens within a few seconds, without refreshing | |
| A16 | Set a date and time in the Procurement stage | The form shows the same time | |

If the panel says it "cannot reach the form", copy the details at the bottom of it.

## 4. Part B: PCF in a custom page

1. **Allow the PCF.** Power Platform admin center > your environment > **Settings > Product > Features** >
   turn on **Power Apps component framework for canvas apps**.
2. **Create the page.** In the Better BPF Test solution: **New > App > Page**, blank.
3. **Add the PCF.** **+ Add > Get more components > Code**, choose **BPF Panel** and import it. Then add it
   to the page from **Code components**.
4. **Set its properties:** Session ID = `Param("recordId")`, X = `0`, Y = `0`, Width = `Parent.Width`,
   Height = `Parent.Height`.
5. **Save and publish.** The panel will say "Waiting for a session ID" in the editor. That is expected.
6. **Add the page to the app:** edit the app, **Add page > Custom page**, choose yours, clear "Show in navigation",
   save and publish.
7. **Point the form at it.** Note the page's **Name** in the solution (such as `ach_page_a1b2c`). Edit the
   BPF Test main form: **Events > On Load > ach.BetterBPF.onLoad**, and set the parameters to the line
   below with your name in it. Save and publish.

   ```
   {"customPage": "ach_page_a1b2c", "debug": true}
   ```

Refresh the app and repeat A1 to A16. The details at the bottom of the panel should say `host: PCF`.
**Please send those details even if everything works.** They show how the custom page is hosted.

## Results so far

Reported by the owner on Part A (web page version). Part B has not been tested.

| Check | Result |
|---|---|
| New record straight to Next; first save writes Intake; lookup and dates; switching records; two tabs; failed save | Works |
| Finish and reopen, without deactivation | Works |
| Leaving the record | Works since 0.2.2, but took 1 to 2 seconds. Speed is good since 0.2.3 |
| Changing values later (A8), panel widths | Works |
| Finish with deactivation | Works |
| Reactivating, from the panel and from the command bar | Works since 0.2.3 |
| Panel narrower than about 300px | **Not possible.** Setting the width to 50 from a script does nothing |

## 5. Clean up

Delete the "Better BPF Test App" app, the custom page, the **BPF Test** table, then the two solutions.
