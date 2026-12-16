# app-driver

Drive the running app the way a user does, from one browser session that persists across calls. Agents use it to look at their work instead of writing throwaway scripts.

```bash
node tools/app-driver/app-driver.mjs doctor
node tools/app-driver/app-driver.mjs start --serve "npm run dev"
node tools/app-driver/app-driver.mjs fill "Invoice number" 42
node tools/app-driver/app-driver.mjs click button Save
node tools/app-driver/app-driver.mjs snapshot
node tools/app-driver/app-driver.mjs console
node tools/app-driver/app-driver.mjs flow invoices:save-invoice
node tools/app-driver/app-driver.mjs stop
```

`--url` (or `APP_URL`) targets any environment. `--json` for machine-readable output, `--dry-run` to preview. Run `--help` for every command. Add commands here, each with a case in `app-driver.test.mjs`.
