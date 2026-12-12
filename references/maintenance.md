# maintenance (loop 3)

Load when: running `/no-slop maintain`, or handling an issue labeled `maintenance`.

This loop catches what a PR cannot see: a rule added after code merged, a security advisory published after merge, and slow drift.

## Deterministic scan (CI `.github/workflows/maintenance.yml`, weekly)
`verify:fast` + `npm audit --audit-level=high` + `check-drift.mjs` on `main`. Findings go into one open issue labeled `maintenance`.

## `/no-slop maintain` (agent; scheduled or on demand)
1. On an up-to-date `main`, run `npm run verify`, `npm audit --audit-level=high`, `node tools/no-slop/check-drift.mjs`, `node tools/no-slop/check-quality.mjs --list`, and `/no-slop audit`. Read the open `maintenance` issue.
2. Rank the findings: security, then red verify, then copyable bad patterns, then dead code, then drift.
3. Open one remediation PR per finding (purpose `remediation`), with criteria such as "AC1 npm audit reports no high advisories → npm audit output":

   | Finding | Fix |
   | --- | --- |
   | vulnerable package | upgrade within the same major in its own `deps` PR. A major upgrade or a replacement needs a proposal (`dependencies.md`) |
   | file near the size limit | split by responsibility; behavior unchanged; tests unchanged |
   | duplicate block | extract within the feature; move to shared/ only if 2+ features use it |
   | rule violation on main | fix the cause; if the rule is new, every occurrence goes in one PR |
   | unused export | delete it, and whatever only it used |
   | complex or long function | split it; behavior unchanged; tests unchanged |
   | recurring pattern | check change |
4. After remediation PRs merge, `check-quality` reports improvements: run `check-quality.mjs --write` and open a check change that lowers `docs/quality-baseline.json`. The baseline only goes down.
5. Comment on the `maintenance` issue with the PR links. Close it once every finding has a PR or a human decision.

At most 5 remediation PRs open at a time. Never mix a remediation with a feature.
