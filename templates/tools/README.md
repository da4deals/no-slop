# tools/

Project CLIs that agents reuse. Before writing a new one, extend an existing tool if it fits.

Rules: one folder per tool; a CLI with `--help`, a README and a `*.test.mjs` (`npm run test:tools`); exit codes 0 ok, 1 problems found, 2 run error; stdlib or `docs/deps.md` packages only.

| Tool | What it does |
| --- | --- |
| `no-slop/doctor.mjs` | inspect installation gaps and manual settings with `--json` |
| `no-slop/metrics.mjs` | summarize the last 20 PR observations in `docs/workflow-metrics.json` |
| `no-slop/new-feature.mjs` | feature folder + feature-map row |
| `no-slop/check-boundaries.mjs` | check runtime and type imports for each package with a source tree |
| `no-slop/check-deps.mjs` | match direct package names, categories and versions to `docs/deps.md`; check approval format and limit, not owner consent or actual usage |
| `no-slop/check-tests.mjs` | test-file deletions, count reductions and skip markers; no retirement bypass |
| `no-slop/check-feature-map.mjs` | compare features to the map; add `--run unit` or `--run smoke` for fresh execution evidence via `test-evidence.mjs` |
| `no-slop/stop-verify.mjs` | Claude Code Stop hook: verify:fast |
| `no-slop/check-risk.mjs` | low/medium/high from docs/merge-policy.json |
| `no-slop/merge-gate.mjs` | CI merge decision from evidence + risk + stage |
| `no-slop/check-overlap.mjs` | open PRs touching the same files |
| `no-slop/check-quality.mjs` | quality ratchet vs docs/quality-baseline.json (verify); `--list`, `--write` |
| `no-slop/check-drift.mjs` | near-limit files and duplicate blocks (maintenance) |
| `eslint-rules/` | project lint rules, each with a test |
| `app-driver/` | drive the running app from one session: doctor, start/stop, open, snapshot, screenshot, console, click, fill, press, flow; `--url`, `--json`, `--dry-run` |
