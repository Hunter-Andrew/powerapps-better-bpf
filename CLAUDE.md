# Process Pane

Read `docs/SPEC.md`, `docs/open-questions.md` and `docs/mockup/` before writing code.

- Do not build until the blocking questions in `docs/open-questions.md` are answered. Record answers there.
- Do the spike (spec section 7) before the rest, and report its result. If any part fails, stop and present options.
- Touch only the dev environment the owner names. Ask before importing, publishing or deleting anything in it.
- Never commit credentials.
- Never hardcode table, column, stage or status values. Names in the spec and mockup are examples.
- Changing field values must never change a record's current stage (R18).
- Check platform behaviour against Microsoft Learn; the spec's statements about it are untested assumptions.
- The mockup is a visual reference. Do not run it or copy its code; the spec wins where they differ.
