# maintenance (loop 3)

Load when: running `/no-slop maintain`, or handling an issue labeled `maintenance`.

This loop catches what a PR cannot see: a rule added after code merged, a security advisory published after merge, and slow drift.

Reconcile the workflow metrics with actual merged PRs and incidents each week (see `automation.md`). CI prints the last 20 reviewed observations in its job summary.

## Deterministic scan (CI `.github/workflows/maintenance.yml`, weekly)
`verify:fast` + `npm audit --audit-level=high` + `check-drift.mjs` on `main`. Findings go into one open issue labeled `maintenance`.

## `/no-slop maintain` (agent; scheduled or on demand)
1. On an up-to-date `main`, run `npm run verify`, `npm audit --audit-level=high`, `node tools/no-slop/check-drift.mjs`, `node tools/no-slop/check-quality.mjs --list`, and `/no-slop audit`. Read the open `maintenance` issue. Drive each feature's `How to reach` with app-driver and fix stale steps or add gotchas in the same pass.
2. Rank the findings: security, then red verify, then copyable bad patterns, then dead code, then drift.
3. Separate failing checks from advisory findings. For each justified change, state the concrete defect or maintenance cost and open a focused remediation PR once required decisions are resolved. For an advisory with no useful change, record why in the issue. Do not edit code to reduce a metric alone.

   | Finding | Fix |
   | --- | --- |
   | vulnerable package | propose removal, upgrade or replacement to the owner (`dependencies.md`); an approved upgrade gets its own `deps` PR |
   | file near the size limit | check for unrelated responsibilities; proximity alone does not require a split |
   | duplicate block | share only a common responsibility (`structure.md` → Moves); escalate a blocking false positive rather than forcing an abstraction |
   | rule violation on main | fix the cause; coordinate broad migrations before enabling a new rule (`enforcement.md`) |
   | unused export | delete it, and whatever only it used |
   | complex or long function | remove redundant decisions first; extract cohesive responsibilities under passing characterization tests |
   | recurring pattern | choose proportionate prevention (`enforcement.md` → Correction) |
4. After remediation PRs merge, `check-quality` reports improvements: run `check-quality.mjs --write` and open a check change that lowers `docs/quality-baseline.json`. The baseline only goes down.
5. Comment on the `maintenance` issue with PR links and advisory dispositions. Keep it open for outstanding failures or owner decisions.

At most 5 remediation PRs open at a time. Never mix a remediation with a feature.
