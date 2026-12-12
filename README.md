# no-slop

A skill for a safe agent software factory on TypeScript/JS projects. It runs four loops: task → PR → merge gate, after-deploy verification, weekly maintenance, and knowledge. The agent-facing content is `SKILL.md` and `references/`.

Install:
- Claude Code: `ln -s ~/Projects/no-slop ~/.claude/skills/no-slop`
- Other agents with skills: link this folder into their skills directory.
- Agents without skills: the `AGENTS.md` that `init` installs is enough.

| Path | Contents |
| --- | --- |
| `SKILL.md` | loops, workflow, events, Artifacts block, knowledge map, human-only decisions, commands |
| `references/` | one file per topic; each starts with `Load when:` |
| `templates/` | copied into a project by `init` (`dot-x` → `.x`): AGENTS.md, CI (verify + merge gate, maintenance), CODEOWNERS, merge policy, configs, docs |
| `feature-template/` | used by `new-feature` |
| `scripts/` | Node 18+, no dependencies of their own (`check-quality` uses the project's `typescript-eslint`), `--help` on each; exit 0 ok / 1 problems / 2 error |
| `tests/` | `npm install && npm test`: skill scripts, the template lint config and lint rules (not copied into projects) |

```bash
node scripts/init.mjs ~/Projects/my-app
node scripts/new-feature.mjs invoice-list ~/Projects/my-app
node scripts/check-risk.mjs .                     # low / medium / high
node scripts/merge-gate.mjs . --body pr.md --verify passed
node scripts/check-overlap.mjs .                  # needs gh
node scripts/check-drift.mjs .
node scripts/check-quality.mjs . --list           # needs typescript-eslint in the project
node scripts/check-deps.mjs .
node scripts/check-tests.mjs . --base main
node scripts/check-feature-map.mjs .
node scripts/stop-verify.mjs --root .
```
