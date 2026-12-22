# Solutions to import for the spike

Temporary copies of build output, so they can be downloaded without building. Remove after the spike.

**Current, 0.3.2:**

1. `BetterBPF_0_3_2_0.zip`: the component. Import first.
2. `BetterBPFTest_0_3_2_0.zip`: the test config and the test table setup page.

The test config's source is [config/test.bpf.json](../../config/test.bpf.json). It is already inside
`BetterBPFTest`. After changing code or config, run `npm run build:all` and copy the new zips here from `dist/`.

Steps: [docs/spike-test.md](../../docs/spike-test.md)
