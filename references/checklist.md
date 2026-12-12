# checklist

Load when: after `init`, or when asked what setup is missing. Check each item against the repo and report the open ones.

## Day 0: environment
- [ ] git repo with a committed `main` (check-tests needs a base)
- [ ] `package.json` scripts merged from `templates/package.scripts.json`
- [ ] packages in `docs/deps.md` installed with `--save-exact`; lockfile committed; `.npmrc` present
- [ ] `tsconfig.json` extends `tsconfig.strict.json`
- [ ] `eslint.config.mjs` and `.dependency-cruiser.cjs` at the root
- [ ] `.gitignore` covers `.env` and `artifacts/`; `.env.example` exists
- [ ] gitleaks installed (`brew install gitleaks`)
- [ ] `npm run verify` passes on the empty project
- [ ] Stop hook in `.claude/settings.json` fires
- [ ] `.github/workflows/verify.yml` and `maintenance.yml` present; `.nvmrc` matches your Node version
- [ ] `main` protected: require the `verify` check, PRs only, squash merge
- [ ] CODEOWNERS: `OWNER` replaced; "Require review from Code Owners" on
- [ ] `docs/merge-policy.json` high/medium/low globs match this repo's real auth, payment and migration paths; `stage` is `block`

## Day 1: verification
- [ ] `docs/feature-map.md` lists screens and flows
- [ ] first feature created via `new-feature`
- [ ] `tools/app-driver` built to the spec in `tooling.md`, with its test
- [ ] first `@smoke` e2e test

## Ongoing
- [ ] every correction became a check change
- [ ] maintenance issue handled weekly (`maintenance.md`)
- [ ] every incident has a `docs/incidents/` record, a regression test and a check change
- [ ] `automation.md` gates reviewed monthly
