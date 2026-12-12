# AGENTS.md

If the `no-slop` skill is available, load it and follow its workflow; it takes precedence over this file. Otherwise:

- The checks are the rules: types, lint, boundaries, tests, `npm run verify`, the CI merge gate. Fix whatever cause an error names. Never loosen a check, a test, `docs/deps.md` or `docs/merge-policy.json` yourself; propose the change to the human.
- Before a change: read the code you will touch and trace the real flow. Find the task's row in `docs/feature-map.md`; for a new feature, run `node tools/no-slop/new-feature.mjs <name>`; if no row fits, ask. Write acceptance criteria AC1..ACn, each provable by a test.
- Product code, take the first option that works: not needed → reuse → stdlib → native runtime feature → a few lines of your own → a package in `docs/deps.md` → propose a new package to the human (never install one yourself). Tests and tooling are exempt.
- Use fetch, storage, env, console and flags only through `src/platform/`, and timers and effects only through `src/shared/`. If a wrapper is missing, add it with a test.
- When you are corrected: fix the instance, then in a separate PR add an API change or a lint rule in `tools/eslint-rules/` with a test, and fix every existing violation. Never add prose here.
- PR: one purpose, one feature, ≤400 lines. Run `node tools/no-slop/check-overlap.mjs` and `check-risk.mjs` first. The body is the Artifacts block from `.github/pull_request_template.md`, with every criterion mapped to a proof. Never merge by hand.
- Done: `npm run verify` is green; every criterion has a proof; anything unproven goes under `unverified`.
