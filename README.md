# powerapps-better-bpf

A configurable replacement for business process flows (BPF) in Power Apps
model-driven apps: a side pane showing the stages a record has been through, where it is
now, and the path ahead, which updates as its values change.

- **Generic.** Tables, columns, stages, fields and conditions come from a config
  file, one per primary entity (the table the process runs on). Each project keeps its own config in its own repo and does
  not fork this one.
- **Config ships in the solution.** A JSON file is built into a script web resource
  and added to the form. Changing it needs a deployment, not a code change here.
- **Checks are client-side only.** Flows, imports and API calls can move stages and
  finish records without any check. An app that needs a rule that cannot be skipped
  must add its own server logic.

**Status: not built yet.** The next steps are settling the open questions, then the
spike in section 7 of the spec.

| Document | Contents |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Requirements (R1 to R21), architecture, config format, rules, spike, testing |
| [docs/open-questions.md](docs/open-questions.md) | Decisions needed before building, with their answers |
| [docs/mockup/process-pane-collapsed.png](docs/mockup/process-pane-collapsed.png) | Approved look, collapsed state |
| [docs/mockup/process-pane-mockup.dc.html](docs/mockup/process-pane-mockup.dc.html) | Mockup source: reference only, not production code, and does not run standalone |

Where the mockup and the spec disagree, the spec wins.
