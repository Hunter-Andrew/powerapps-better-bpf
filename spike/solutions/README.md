# Solutions to import for the spike

Temporary copies of build output, so they can be downloaded without building. Remove after the spike.

1. `ProcessPane_0_1_0_0.zip`: the component. Import first.
2. `ProcessPaneTest_0_1_0_0.zip`: the test config and the test table setup page.

The test config's source is [config/test.process.json](../../config/test.process.json). It is already inside the
second zip. After changing code or config, run `npm run build:all` and copy the new zips here from `dist/`.

Steps: [docs/spike-test.md](../../docs/spike-test.md)
