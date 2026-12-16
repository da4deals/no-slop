# tooling

Load when: repeating a manual step, needing to drive the app, or considering a tool, plugin, MCP server or skill.

## Rules
- Check `tools/README.md` first. Keep a simple command when it suffices. Extend an existing tool before adding one; build a new CLI only for a demonstrated time saving or repeated error that justifies maintaining it.
- One tool = `tools/<name>/` with a CLI, `--help`, a README (purpose + one example), and `*.test.mjs`.
- Exit codes: 0 ok, 1 problems found, 2 run error. Text output, or JSON with `--json`.
- Design for agents: subcommands that reveal functionality gradually, rich `--help`, `--dry-run` on anything with side effects, and errors that name the next step (`next: …`).
- Use stdlib and packages approved for this purpose in `docs/deps.md` only.
- Add a row to `tools/README.md`.
- Third-party plugins, skills and MCP servers go through the package proposal flow (`references/dependencies.md`).

## Existing
| Tool | Purpose |
| --- | --- |
| tools/no-slop/new-feature.mjs | feature folder + map row |
| tools/no-slop/check-deps.mjs | direct declarations vs approved categories, versions and limit; review actual use separately |
| tools/no-slop/check-tests.mjs | deleted test files, count reductions and skip markers vs main |
| tools/no-slop/check-feature-map.mjs | feature structure; `--run unit` or `--run smoke` verifies execution against the map |
| tools/no-slop/stop-verify.mjs | Stop hook: verify:fast |
| tools/no-slop/check-risk.mjs | low/medium/high from docs/merge-policy.json |
| tools/no-slop/merge-gate.mjs | CI merge decision from evidence + risk + stage |
| tools/no-slop/check-overlap.mjs | open PRs touching the same files |
| tools/no-slop/check-drift.mjs | near-limit files, duplicate blocks (maintenance) |
| tools/eslint-rules/ | project lint rules |
| tools/app-driver/ | drive the running app from one persistent session |

## app-driver

Installed by `init`, built on the approved `@playwright/test`. It is the agent's lever on the app: use it instead of writing throwaway click scripts.

- `doctor`: Playwright, browser, app URL and session health, each with the next step
- `start [--serve "npm run dev"]` / `stop`: one browser session that persists across calls (private per-project session state under `~/.no-slop/app-driver/`, screenshots under `artifacts/app-driver/`)
- `open`, `snapshot` (accessibility tree), `screenshot`, `console` (exit 1 on errors)
- `click <role> <name>`, `fill <label> <text>`, `press <key>`
- `flow <feature:flow-id>`: runs the matching `@smoke` test, so each flow has one definition
- `--url <base>` or `APP_URL`: an authorized target. Remote flow verification requires `--build <id>` and a read-only `@deploy-safe` case; `--json`, `--dry-run`

`playwright.config` must read `APP_URL` for `baseURL` and start its own `webServer` only when it is unset. Keep `*.config.*` out of `tsconfig.json`'s `include` (lint ignores them too); typechecking `process.env` there would need `@types/node`, another dependency to approve. Extend the driver when the app needs more (seed data, sign in as a test user, feature flags, traces) rather than adding a second tool; each new command gets a case in `app-driver.test.mjs`.
