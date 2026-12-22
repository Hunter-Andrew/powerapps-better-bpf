# powerapps-better-bpf

A configurable replacement for business process flows (BPF) in Power Apps
model-driven apps: a side pane showing only the stages that apply to the current
record, updating as its values change. Stages, fields and conditions are
Dataverse configuration, so it works on any table without code changes.

**Status: not built yet.** The next steps are answering the open questions, then the
spike in section 7 of the spec.

| Document | Contents |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Requirements (R1 to R21), architecture, data model, rules, spike, testing |
| [docs/open-questions.md](docs/open-questions.md) | Decisions needed before building, with their answers |
| [docs/mockup/process-pane-collapsed.png](docs/mockup/process-pane-collapsed.png) | Approved look, collapsed state |
| [docs/mockup/process-pane-mockup.dc.html](docs/mockup/process-pane-mockup.dc.html) | Mockup source: reference only, not production code, and does not run standalone |

Where the mockup and the spec disagree, the spec wins.
