# Spike test guide

> For version **0.3.2**: the BPF Panel is a PCF **on the form**. Up to 0.2.4 it was in a side pane, which
> does not work in the mobile app. The guide for that is in git history.

This checks the riskiest assumptions: that the PCF finds its form's script, and that it can stay in view while
the form scrolls. Everything has run only against a **fake form** so far, so any step here may fail. Please report
what you see, including error text.

Use a dev environment. You need the System Customizer or System Administrator role.

## 1. Import

1. In [make.powerapps.com](https://make.powerapps.com), pick the dev environment.
2. Download the zips from [spike/solutions](../spike/solutions). **Solutions > Import solution**: import `BetterBPF_0_3_2_0.zip`, then `BetterBPFTest_0_3_2_0.zip`.
3. **Publish all customizations**. This also publishes anyone else's unpublished work in that environment.
4. Open `https://<your-org>.crm.dynamics.com/WebResources/ach_/betterbpf/setup.html` (your environment's own
   address). Select **Create the test table** and wait for "The test table is ready". If you already have the test table
   and the BPF Panel is on its form, **skip this step**. It adds the BPF Panel to the form, on the right of the first form tab and on the left of a
   new "Second Tab". If it says "Stopped", copy the message.
5. First time only: in the **Better BPF Test** solution, select **New > App > Model-driven app**, name it
   "Better BPF Test App", add the **BPF Test** table, then save and publish.
6. Refresh the app.

If step 4 stops at the form, add the panel by hand: edit the BPF Test main form, add the **Active Stage** column
where you want it, then **Components > + Component > Get more components > BPF Panel**, and tick web, mobile and tablet.

## 2. Test on desktop

| # | Do this | Expect | Result |
|---|---|---|---|
| B1 | Open a test record | The BPF shows on the right of the form, all stages closed | |
| B2 | Scroll down the form | The BPF stays in view. Its section may be as tall as the form beside it. If it scrolls away, see below | |
| B3 | While scrolled down, open a stage and edit a field | It stays in view, and the edit reaches the form | |
| B3a | Open **Manager review**, which has 14 fields. Scroll with the mouse over the BPF | The BPF fits in the window and scrolls inside, down to Closing Notes and the buttons | |
| B4 | Go to **Second Tab** | The BPF is there too, on the left, at the same stage. Nothing is left over from the first form tab | |
| B5 | Move between records, then to a list, then to a user record | The BPF always matches the record, and is gone elsewhere | |
| B6 | New record: fill in Name, Request Type, Amount and Description, then **Next stage** | One save, then "Stage 2" | |
| B7 | Open two records in two browser tabs; edit one | The other does not change | |
| B8 | Make the browser window narrow | Once the BPF is no longer beside the fields, it scrolls with the form | |
| B9 | Finish a record, then **Reactivate** in Close out | A pop-up asks for the status reason. The BPF reopens at Close out | |
| B10 | Open a drop-down or the command bar menu near the BPF while scrolled down | The menu is on top of the BPF | |

If the BPF does not stay in view: edit the form, **Events > On Load > ach.BetterBPF.onLoad**, set the parameters to
`{"debug": true}`, save and publish. Scroll down on a record, scroll back up, and send the "stays in view" line from the bottom of the BPF.

## 3. Test in the mobile app

Open the app in the Power Apps mobile app and open a test record.

| # | Do this | Expect | Result |
|---|---|---|---|
| M1 | Find the BPF on both form tabs | Every stage shows, as on desktop | |
| M2 | Open a stage, edit a text, a date and the Requester lookup | All reach the form | |
| M3 | **Next stage** | Saves and moves | |
| M4 | Finish and reactivate | Same as on desktop | |

If the BPF says it "has not started" or "cannot reach the form", copy the details under the message.

## Results so far

Reported by the owner on the side pane version, up to 0.2.4. The rules, saving and stage moves have not changed since.

| Check | Result |
|---|---|
| New record straight to Next; first save writes Intake; lookup and dates; switching records; two tabs; failed save | Works |
| Changing values later never changes current or past stages | Works |
| Finish with and without deactivation; reactivating from the panel and the command bar | Works |
| Side pane in the mobile app | **Not possible.** Power Apps blocks side panes there |
| Side pane narrower than about 300px | **Not possible** by script |
| BPF on the form, on desktop and in the mobile app (0.3.0) | Works |
| BPF staying in view on desktop | Works since 0.3.1 |

## 4. Clean up

Delete the "Better BPF Test App" app, the **BPF Test** table, then the two solutions.
