# Feature map

Use one row per feature. List comma-separated flow IDs matching the bullets under `## Flows` in `FEATURE.md` (example: `save-invoice: submit a draft → saved invoice appears`). If a feature lists a screen, include at least one flow, even for a read-only view (e.g. `open-arrivals: open the screen → current count appears`). For a non-UI feature with no flows use `none` in both columns and `- none` under `## Flows`. Use the same names in tests and `app-driver`.

Replace all template prompts. Add a colocated `<name>.test.ts` (or `.tsx`, `.js`, `.jsx`) that demonstrates real behavior. For each flow put `@smoke [feature:flow-id]` in the Playwright title under `e2e/`, e.g. `@smoke [invoices:save-invoice] keeps the amount`. The map check alone checks structure. Verification also checks fresh runner results, not approval or assertion quality.

| Feature | Folder | Screens | Key flows |
| --- | --- | --- | --- |
