# Feature map

Use one row per feature. List comma-separated flow IDs matching the bullets under `## Flows` in `FEATURE.md` (example: `save-invoice: submit a draft → saved invoice appears`). Use `none` for no screens or flows, with `- none` under `## Flows` for a non-UI feature. Use the same names in tests and `app-driver`.

Replace all template prompts. Add a colocated `<name>.test.ts` (or `.tsx`, `.js`, `.jsx`) that demonstrates real behavior. For each flow put `@smoke [feature:flow-id]` in the Playwright title under `e2e/`, e.g. `@smoke [invoices:save-invoice] keeps the amount`. The map check alone checks structure. Verification also checks fresh runner results, not approval or assertion quality.

| Feature | Folder | Screens | Key flows |
| --- | --- | --- | --- |
