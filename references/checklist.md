# checklist

Load when: after `init`, or when asked what setup is missing. Check each item against the repo and report the open ones.

## Day 0: environment
- [ ] For an upgrade, run the distribution’s `node scripts/init.mjs <project> --dry-run --json` and reconcile missing, changed, conflicting and obsolete files.
- [ ] Run `node tools/no-slop/doctor.mjs --json` and reconcile script differences with existing tests and builds. Check remote settings separately.
- [ ] For npm workspaces, each member has a reviewed `docs/deps.md` and a working `verify` script. Verify root and members. Use explicit paths or whole-segment wildcards such as `packages/*`.
- [ ] Adopt in a dedicated installation PR reviewed under existing protections. Require at least one independent approval and dismiss stale approvals. Activate required checks after the trusted gate lands.
- [ ] `AGENTS.md` includes the engineering constitution. If `init` preserved different project instructions, compare them with `templates/AGENTS.md` and resolve conflicts with the owner; never overwrite local policy.
- [ ] git repo with a committed `main` (check-tests needs a base)
- [ ] `package.json` scripts reconciled with `tools/no-slop/package.scripts.json`
- [ ] owner approved exact tool versions and scopes before installation (`dependencies.md`); existing projects migrated the register and checker together
- [ ] packages installed with `--save-exact`; `typescript` inside the approved `typescript-eslint` version's peer range; `node tools/no-slop/check-deps.mjs` passes; lockfile reviewed and committed; `.npmrc` present
- [ ] For a root product, extend `tsconfig.strict.json` and include `src` plus web tests where relevant. Keep tool configs out of the application typecheck. Use NodeNext for unbundled Node ESM.
- [ ] `eslint.config.mjs` and `.dependency-cruiser.cjs` at the root
- [ ] `.gitignore` covers `.env`, `artifacts/` and `prototypes/`; `.env.example` and `.prettierignore` exist
- [ ] gitleaks approved with the toolchain and installed locally; CI pins its version and checksum, and pins GitHub Actions by commit SHA
- [ ] `npm run verify:setup` passes; report setup only, not product verification
- [ ] Stop hook in `.claude/settings.json` fires
- [ ] With `--no-ui`, confirm `test:built` loads the emitted library entry or exercises the running compiled service.
- [ ] Web projects only. `npm run dev` serves the app, `playwright.config` uses `APP_URL` for a named target and `NO_SLOP_BUILT` for the local preview, and `node tools/app-driver/app-driver.mjs doctor` passes
- [ ] dev data is scripted where the app needs it (seed, test users, auth) and has a test
- [ ] `.github/workflows/verify.yml` and `maintenance.yml` present; `.nvmrc` matches your Node version
- [ ] `main` protected: require the `verify` and `gate` checks, PRs only, squash merge
- [ ] CODEOWNERS: `OWNER` replaced; "Require review from Code Owners" on
- [ ] `docs/merge-policy.json` high/medium/low and `planRequired` globs match this repo's real auth, payment, schema and migration paths; `stage` is `block`

## Day 1: verification

For a workspace-only root, check product requirements in the members. Run the root verification as well.
- [ ] `docs/feature-map.md` lists screens and flows
- [ ] first feature created via `new-feature`, contract agreed, first behavior demonstrated by a failing then passing test
- [ ] `node tools/no-slop/check-quality.mjs --write` run once code exists; `docs/quality-baseline.json` committed with the human's approval
- [ ] each feature with a screen lists a flow; every declared flow has an `@smoke [feature:flow-id]` case in `e2e/` using `tools/app-driver/smoke` with one mapped ID per test
- [ ] `npm run verify` passes with the expected cases executed on the final revision

## Ongoing
- [ ] corrections have proportionate prevention (`enforcement.md` → Correction)
- [ ] maintenance issue handled weekly (`maintenance.md`)
- [ ] every incident has a `docs/incidents/` record, a regression test and a prevention decision
- [ ] Review the last 20 merged PRs monthly using `npm run metrics` and the automation checklist. Only the owner changes stage.
