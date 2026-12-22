# Better BPF

A configurable replacement for business process flows (BPF) in Power Apps
model-driven apps: a panel on the form showing the stages a record has been through, where it is
now, and the path ahead, which updates as its values change.

- **Generic.** Tables, columns, stages, fields and conditions come from a config
  file, one per primary entity (the table the BPF runs on). Each project keeps its own config in its own repo and does
  not fork this one.
- **Config ships in the solution.** A JSON file is built into a script web resource
  and added to the form. Changing it needs a deployment, not a code change here.
- **Checks are client-side only.** Flows, imports and API calls can move stages and
  finish records without any check. An app that needs a rule that cannot be skipped
  must add its own server logic.

**Status: spike.** The rules, saving and stage moves work in Power Apps. The panel has since
moved from a side pane onto the form, so that it works in the mobile app. That version has only
run against a fake form. The next step is testing it in a real environment: [docs/spike-test.md](docs/spike-test.md).

| Document | Contents |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Requirements (R1 to R21), architecture, config format, rules, spike, testing |
| [docs/open-questions.md](docs/open-questions.md) | Decisions needed before building, with their answers |
| [docs/spike-test.md](docs/spike-test.md) | How to import and test in a dev environment |
| [docs/mockup/process-pane-collapsed.png](docs/mockup/process-pane-collapsed.png) | Approved look, collapsed state |
| [docs/mockup/process-pane-mockup.dc.html](docs/mockup/process-pane-mockup.dc.html) | Mockup source: reference only, not production code, and does not run standalone |

Where the mockup and the spec disagree, the spec wins.

## Code

| Folder | Contents |
|---|---|
| `src/core` | Rules, config validation, path and stage moves. No Power Apps code |
| `src/form` | Form script: runs the BPF, reads and writes the form |
| `src/panel` | The panel UI (React). Draws what the form script sends; holds no BPF logic |
| `src/bridge` | Messages between the two |
| `BPFPanel` | The PCF, a thin host around `src/panel` |
| `config` | The test table's BPF |
| `spike` | Page that creates the test table. Throwaway |
| `dev` | Fake form and browser tests |

```
npm ci
npm run dev                # fake form at http://127.0.0.1:8123/dev/index.html 
npm test                   # rules, config and stage moves
npm run build:all          # solution zips in dist/ (needs the Power Platform CLI, pac)
npm run test:browser       # form script and panel together in Chromium (needs Playwright; run build:all first)
npm run test:setup         # the test table setup page
npm run build:config -- path/to/name.bpf.json   # config web resource for a form
```

Not built yet: JSON Schema for the config, checking column names against an environment,
detecting that another user moved the record, a second table to prove it is generic, and
the full setup and configuration guide.
