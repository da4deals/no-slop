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

An active session supplies the default target. Stop it before switching URLs. Session credentials live outside the checkout under `~/.no-slop/app-driver/`. Tests use private temporary sessions. A flow starts a separate Playwright context at that target and requires fresh passing evidence for its mapped smoke ID. Interactive login state does not transfer.

Use `--url` or `APP_URL` only for an authorized target. `--json` for machine-readable output, `--dry-run` to preview. Run `--help` for every command. Add commands here, each with a case in `app-driver.test.mjs`.

## Smoke evidence

Use the shared fixture in each smoke spec. Keep the page open until teardown. One title can cover one mapped ID. Multiple cases may exercise the same ID.

```ts
import { expect, test } from "../tools/app-driver/smoke";

test("@smoke [invoices:list] @deploy-safe lists invoices", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
});
```

The fixture checks the configured target before handing over the page, records the observed origin, fails on browser errors and captures the final screenshot. The application assertion remains your responsibility. For a local build run `npm run verify` with `APP_URL` unset.

Remote verification requires an explicitly authorized, read-only `@deploy-safe` flow and an independently obtained release identifier. Use `flow invoices:list --url https://preview.example.org --build <id>`. The app must expose `<meta name="build-id" content="...">` on the starting and final pages. Check the observed build before interacting. A tag cannot authorize production writes.
