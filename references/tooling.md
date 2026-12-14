# tooling

Load when: repeating a manual step, needing to drive the app, or considering a tool, plugin, MCP server or skill.

## Rules
- Check `tools/README.md` first. Keep a simple command when it suffices. Extend an existing tool before adding one; build a new CLI only for a demonstrated time saving or repeated error that justifies maintaining it.
- One tool = `tools/<name>/` with a CLI, `--help`, a README (purpose + one example), and `*.test.mjs`.
- Exit codes: 0 ok, 1 problems found, 2 run error. Text output, or JSON with `--json`.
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
| tools/app-driver/ | per project; not created by init |

## app-driver (web) spec
Built on `@playwright/test`. Commands:
- `start`: boot the app, print the URL
- `open <screen>`: navigate by feature-map screen name
- `do <flow>`: run a flow by feature-map flow name
- `screenshot <file>`
- `--url <base>`: target a deployed environment (post-deploy loop)
- `console`: print console errors, exit 1 if there are any

Its test starts the app, opens one screen, and asserts zero console errors.
