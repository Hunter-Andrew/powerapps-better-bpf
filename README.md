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

**To set up a BPF, read the [guide](docs/guide.md)** and start from the [sample config](config/sample.bpf.json).

**Status:** tested in Power Apps up to 0.3.2, on desktop and in the mobile app, with one test table.
The config check page and the narrow layout (0.4.0) have only run in local tests.

| Document | Contents |
|---|---|
| [docs/guide.md](docs/guide.md) | How to set up a BPF, and the config reference |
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
| `src/check` | Page that checks a config against an environment |
| `config` | Config schema, sample, and the test table's BPF |
| `spike` | Page that creates the test table. Throwaway |
| `dev` | Fake form and browser tests |

```
npm ci
npm run dev                # fake form at http://127.0.0.1:8123/dev/index.html 
npm test                   # rules, config and stage moves
npm run build:all          # solution zips in dist/ (needs the Power Platform CLI, pac)
npm run test:browser       # form script and panel together in Chromium (needs Playwright; run build:all first)
npm run test:setup         # the setup page and the config check page (run build:all first)
npm run build:config -- path/to/name.bpf.json   # config web resource, without the check page
```
