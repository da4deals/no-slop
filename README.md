# no-slop

A TypeScript/JS engineering workflow for agents. The owner decides what the product should do and approves costly design decisions. The agent delivers the smallest coherent change and demonstrates its behavior. Passing checks is necessary, not sufficient.

## Engineering workflow

Work [one observable outcome at a time](templates/AGENTS.md#engineering-workflow). Trace the current behavior, agree on examples and resolve any owner decision. Demonstrate the gap, fix it, simplify while the test stays green, then verify and review the final change. For a refactor, the same characterization tests must pass before and after.

### Example: a conflict that still overwrites an invoice

Use the request itself as the brief for a small fix. Carry the same examples into the [PR template](templates/dot-github/pull_request_template.md) if opening a PR. No separate task file.

- **Current:** saving the same number again returns a conflict, but reading it back shows the new amount. The existing test only checks the response.
- **Change:** reject the duplicate without writing. Preserve valid saves and the public API. Repairing previously overwritten data is outside this fix.
- **AC1:** given invoice 42 for $10, retry it for $20. Expect a conflict and read back $10. Observe the incorrect $20 before fixing the write, then rerun the same test.
- **Review:** could an implementation reject every save and still pass? Save a different number and read back both amounts. Then check the diff for unrelated changes or weakened assertions.

Run the relevant cases and `npm run verify` in the target project. Tell the owner how to reproduce the result and what remains unverified. A failing or missing required check means **incomplete**, even if the focused test passed. **Ready for review** is not owner acceptance.

## Who decides?

The [engineering constitution](templates/AGENTS.md) is installed as the project's `AGENTS.md`. Agents with and without the skill use the same decision rules. `SKILL.md` and `references/` provide procedures, not additional authority. These are instructions for agents and reviewers, not automated proof of approval.

- **Routine:** fix numeric sorting against the existing contract without a design meeting.
- **Behavior change:** if the owner asks to hide paid invoices, clarify whether exports change only if the request and existing contract leave that open.
- **Owner decision:** if the change needs a migration, stop before implementing it. Present alternatives, data impact and recovery. A green check cannot approve a design.

If mandatory requirements conflict, pause the affected work and ask for a specific decision. When only design preferences compete, choose the simplest option that preserves the guarantees. See [decision scenarios](tests/decision-authority.md) for examples to try with either entry point.

## Setup

Install:
- Claude Code: `ln -s ~/Projects/no-slop ~/.claude/skills/no-slop`
- Other agents with skills: link this folder into their skills directory.
- Agents without skills: the `AGENTS.md` that `init` installs is enough.

Existing projects: `init` never overwrites files. If it warns about a different `AGENTS.md`, compare the files and reconcile the constitution with local constraints before adoption. Review the changes before updating installed tools. Remove the old `tools/no-slop/feature-template/__NAME__.test.ts` scaffold, replace import-only feature tests with behavioral cases, and match the map's comma-separated flow IDs to `- id: behavior` bullets in each `FEATURE.md` (`none` / `- none` for non-UI features).

| Path | Contents |
| --- | --- |
| `SKILL.md` | routes to procedures, handoff, events and commands |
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
