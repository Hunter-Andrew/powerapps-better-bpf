# Solutions to import for the spike

Temporary copies of build output, so they can be downloaded without building. Remove after the spike.

**Current, 0.2.1:**

1. `BetterBPF_0_2_1_0.zip`: the component. Import first.
2. `BetterBPFTest_0_2_1_0.zip`: the test config and the test table setup page.

**Old names, 0.1.0:** `ProcessPane_0_1_0_0.zip` and `ProcessPaneTest_0_1_0_0.zip`. Only for finishing a test
already started. They have a known bug: during a save the panel can briefly show the new stage before it is saved.

The test config's source is [config/test.bpf.json](../../config/test.bpf.json). It is already inside
`BetterBPFTest`. After changing code or config, run `npm run build:all` and copy the new zips here from `dist/`.

Steps: [docs/spike-test.md](../../docs/spike-test.md)
