# Feature map

Use one row per feature. List comma-separated flow IDs matching the bullets under `## Flows` in `FEATURE.md` (example: `save-invoice: submit a draft → saved invoice appears`). Use `none` for no screens or flows, with `- none` under `## Flows` for a non-UI feature. Use the same names in tests and `app-driver`.

Replace all template prompts. Add a colocated `<name>.test.ts` (or `.tsx`, `.js`, `.jsx`) that demonstrates real behavior. `check-feature-map` checks structure, not approval, test execution or assertion quality.

| Feature | Folder | Screens | Key flows |
| --- | --- | --- | --- |
