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
The config check page and the narrow layout (0.4.0), the owner field (0.6.0), the diagram page (0.8.0), the lookup's all records button (0.9.0) and finding a field from its label (0.11.1), and the handling of refused values, the completion date and the form check (0.12.0), the record check (0.13.0), and lookup views (0.14.0) have only run in local tests, not yet in Power Apps. The [test script](docs/test-script.md) covers them.

| Document | Contents |
|---|---|
| [docs/guide.md](docs/guide.md) | How to set up a BPF, and the config reference |
| [docs/test-script.md](docs/test-script.md) | What to test by hand in Power Apps before a release is used |
| [docs/SPEC.md](docs/SPEC.md) | Requirements (R1 to R21), architecture, config format, rules, spike, testing |
| [docs/open-questions.md](docs/open-questions.md) | Decisions needed before building, with their answers |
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
| `src/diagram` | Page that draws a config's stages, conditions and paths |
| `config` | Config schema and sample |
| `scripts` | Build steps |
| `test` | Automated tests of the rules, the config checks and the form script, with a stand-in for the form |
| `solutions` | The latest built solution, unmanaged and managed (`_managed`), ready to import |

```
npm ci
npm test
npm run build:pcf          # needed once before the two below
npm run typecheck
npm run lint
npm run build:all          # solution zips in dist/ (needs the Power Platform CLI, pac)
npm run build:config -- path/to/name.bpf.json   # config web resource, without the check page
```
