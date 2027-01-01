# Better BPF

Read `docs/SPEC.md`, `docs/open-questions.md` and `docs/mockup/` before writing code.

- Do not build until the owner has answered `docs/open-questions.md`. Record answers there; they override the spec.
- Touch only the dev environment the owner names. Ask before importing, publishing or deleting anything in it.
- Never commit credentials.
- After changing code, copy both new zips (unmanaged and `_managed`) from `dist/` to `solutions/`, replacing the old ones.
- Never hardcode table, column, stage or status values. Names in the spec and mockup are examples.
- Changing field values must never change a record's current or past stages (R16, R17). Past stages come from the stored traversed path, which is trusted even if impossible.
- Checks are client-side only: no plug-ins and no configuration tables (spec sections 3 and 9).
- Invalid config must show an error naming the bad entry. Never silently skip a requirement.
- Check platform behaviour against Microsoft Learn; the spec's statements about it are untested assumptions.
- The mockup is a visual reference. Do not run it or copy its code; the spec wins where they differ.
- Say "primary entity" / "primary record" for the table and row the BPF runs on. The config setting is `primaryEntityLogicalName`.
- The spike (spec section 7) passed in a real environment (0.3.2).
- Keep `config/bpf.schema.json`, `validateConfig`, `config/sample.bpf.json`, `src/diagram` and `docs/guide.md` in step. Keep the guide short.
- Run `npm test`, `npm run build:all`, then `npm run typecheck`, `npm run lint` and `npm run build:config -- config/sample.bpf.json build/sample.config.js` before committing code. Add a test for every bug fixed.
- Add what only Power Apps can show to `docs/test-script.md`.
- Column names use proper case: display name "Request Type", schema name `ach_RequestType`. Config files still use the logical name, which Dataverse always makes lowercase (`ach_requesttype`).
- Naming: "Better BPF" for the solution, web resources (`ach_/betterbpf/`) and form handler (`ach.BetterBPF.onLoad`). "BPF" and "BPF Panel" everywhere else. Do not use "process" or "process pane". The one exception is the panel's heading, "Business process flow". Say "out-of-the-box BPF" for Microsoft's.
