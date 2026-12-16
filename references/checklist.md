# checklist

Load when: after `init`, or when asked what setup is missing. Check each item against the repo and report the open ones.

## Day 0: environment
- [ ] `AGENTS.md` includes the engineering constitution. If `init` preserved different project instructions, compare them with `templates/AGENTS.md` and resolve conflicts with the owner; never overwrite local policy.
- [ ] git repo with a committed `main` (check-tests needs a base)
- [ ] `package.json` scripts merged from `templates/package.scripts.json`
- [ ] owner approved exact tool versions and scopes before installation (`dependencies.md`); existing projects migrated the register and checker together
- [ ] packages installed with `--save-exact`; `typescript` inside the approved `typescript-eslint` version's peer range; `node tools/no-slop/check-deps.mjs` passes; lockfile reviewed and committed; `.npmrc` present
- [ ] `tsconfig.json` extends `tsconfig.strict.json` and includes `src` and `e2e`, not `*.config.*`
- [ ] `eslint.config.mjs` and `.dependency-cruiser.cjs` at the root
- [ ] `.gitignore` covers `.env`, `artifacts/` and `prototypes/`; `.env.example` and `.prettierignore` exist
- [ ] gitleaks approved with the toolchain and installed locally; CI pins its version and checksum, and pins GitHub Actions by commit SHA
- [ ] `npm run verify:setup` passes; report setup only, not product verification
- [ ] Stop hook in `.claude/settings.json` fires
- [ ] `npm run dev` serves the app, `playwright.config` reads `APP_URL`, and `node tools/app-driver/app-driver.mjs doctor` passes
- [ ] dev data is scripted where the app needs it (seed, test users, auth) and has a test
- [ ] `.github/workflows/verify.yml` and `maintenance.yml` present; `.nvmrc` matches your Node version
- [ ] `main` protected: require the `verify` and `gate` checks, PRs only, squash merge
- [ ] CODEOWNERS: `OWNER` replaced; "Require review from Code Owners" on
- [ ] `docs/merge-policy.json` high/medium/low and `planRequired` globs match this repo's real auth, payment, schema and migration paths; `stage` is `block`

## Day 1: verification
- [ ] `docs/feature-map.md` lists screens and flows
- [ ] first feature created via `new-feature`, contract agreed, first behavior demonstrated by a failing then passing test
- [ ] `node tools/no-slop/check-quality.mjs --write` run once code exists; `docs/quality-baseline.json` committed with the human's approval
- [ ] each feature with a screen lists a flow; every declared flow has an `@smoke [feature:flow-id]` case in `e2e/` with the evidence in `verification.md`
- [ ] `npm run verify` passes with the expected cases executed on the final revision

## Ongoing
- [ ] corrections have proportionate prevention (`enforcement.md` → Correction)
- [ ] maintenance issue handled weekly (`maintenance.md`)
- [ ] every incident has a `docs/incidents/` record, a regression test and a prevention decision
- [ ] `automation.md` gates reviewed monthly
