# no-slop

A TypeScript/JS engineering workflow for agents. The owner decides what the product should do and approves costly design decisions. The agent delivers the smallest coherent change and demonstrates its behavior. Passing checks is necessary, not sufficient.

## Engineering workflow

Work [one observable outcome at a time](templates/AGENTS.md#engineering-workflow). Trace the current behavior, restate the problem in your own words, agree on examples and resolve any owner decision. Sketch public APIs from the caller's side and settle open design questions with throwaway prototypes rather than abstract plans. Demonstrate the gap, fix it, simplify while the test stays green, then verify and review the final change. For a refactor, the same characterization tests must pass before and after.

### Example: a conflict that still overwrites an invoice

Use the request itself as the brief for a small fix. Carry the same examples into the [PR template](templates/dot-github/pull_request_template.md) if opening a PR. No separate task file.

- **Current:** saving the same number again returns a conflict, but reading it back shows the new amount. The existing test only checks the response.
- **Change:** reject the duplicate without writing. Preserve valid saves and the public API. Repairing previously overwritten data is outside this fix.
- **AC1:** given invoice 42 for $10, retry it for $20. Expect a conflict and read back $10. Observe the incorrect $20 before fixing the write, then rerun the same test.
- **Review:** could an implementation reject every save and still pass? Save a different number and read back both amounts. Then check the diff for unrelated changes or weakened assertions.

Run the relevant cases and `npm run verify` in the target project. Tell the owner how to reproduce the result and what remains unverified. A failing or missing required check means **incomplete**, even if the focused test passed. **Ready for review** is not owner acceptance.

## What counts as evidence?

- **Installation:** `npm run verify:setup` checks the register, test guard, feature map and tool tests. An empty scaffold can pass setup, not product verification.
- **Product:** `npm run verify:fast` requires fresh Vitest results for the colocated feature cases. `npm run verify` also checks each mapped browser flow against a passing Playwright title such as `@smoke [invoices:save] retains the amount`. Review the assertions against the request, not just the file or title.
- **Retirement:** [record the exact cases and surviving guarantees](references/testing.md#test-retirement) before removing tests. The decision does not override a failing check.

Web tests import `test` and `expect` from [the smoke fixture](templates/tools/app-driver/smoke.ts). Give each case exactly one mapped ID. The fixture checks the browser origin, console and page errors and captures the outcome. CI keeps revision, selected cases, observed builds and screenshot paths in the evidence artifact. See [the example](templates/tools/app-driver/README.md).

## Who decides?

The [engineering constitution](templates/AGENTS.md) is installed as the project's `AGENTS.md`. Agents with and without the skill use the same decision rules. `SKILL.md` and `references/` provide procedures, not additional authority. These are instructions for agents and reviewers, not automated proof of approval.

- **Routine:** fix numeric sorting against the existing contract without a design meeting.
- **Behavior change:** if the owner asks to hide paid invoices, clarify whether exports change only if the request and existing contract leave that open.
- **Owner decision:** if the change needs a migration, stop before implementing it. Present alternatives, data impact and recovery. A green check cannot approve a design.

If mandatory requirements conflict, pause the affected work and ask for a specific decision. When only design preferences compete, choose the simplest option that preserves the guarantees. See [decision scenarios](tests/decision-authority.md) for examples to try with either entry point.

## Dependency ownership

Prefer existing capabilities, native APIs and small owned product logic. Use vetted implementations for security-sensitive primitives. [Compare alternatives and get approval](references/dependencies.md) before adopting third-party code, including development tools and copied source.

The [dependency register](templates/docs/deps.md) starts empty. Review the initial toolchain as a set of exact versions and scopes. The project checker matches each direct declaration by name, category and version, requires a scope and dated approval reference, and preserves the `dependencies` limit. A matching record cannot prove who approved it or where the package is used.

**Existing installations:** [migrate the old register and checker together](references/dependencies.md#migrate-an-existing-project). Rerunning `init` replaces neither. A name-only entry is not a version approval.

## Installation and upgrades

Choose the command that matches the project. Run it from this distribution. Existing files stay untouched.

| Project | Command | Final product check |
| --- | --- | --- |
| Web app | `node scripts/init.mjs <project>` | Vite build and Playwright against the local preview |
| Node library or service | `node scripts/init.mjs <project> --no-ui` | NodeNext build and `test:built` against the emitted entry |
| npm workspace with no root app | `node scripts/init.mjs <project> --workspace-root` | Root guards, module boundaries and each member's verification |

In the project, run `node tools/no-slop/doctor.mjs --json` and follow `tools/no-slop/checklist.md`. Reconcile the proposed scripts with existing coverage. Install only approved tools. For services, replace the default library import in `test:built` with an operation against the running compiled service and shut it down afterward.

All profiles recognize npm workspaces. Give each member a dependency register and a real `verify` script. Check a single member with `npm run verify --workspace <name>` while iterating. Root verification checks every member. Use literal paths or whole-segment wildcards such as `packages/*`.

**Preview an upgrade** with `node scripts/init.mjs <project> --dry-run --json`. The initial `tools/no-slop/installation.json` records the profile and SHA-256 hashes of the distributed files. The preview reports missing files, local edits, upstream updates, conflicts where both changed, and obsolete entries. Treat a first comparison with no manifest as a manual review. The preview covers managed files. It excludes empty source directories and the temporary script proposal. Reconcile differences in a dedicated PR. Keep local rules, review obsolete files manually and retain the original manifest for comparison.

**Existing installations** need the updated checker modules, boundary config, scripts, smoke fixture, Playwright config, workflow and policy together. Migrate each browser test to the fixture. Honor `APP_URL` for targeted runs and `NO_SLOP_BUILT` for the built preview. Use the installed profile's script reference on a fresh scaffold to compare with customized scripts. A repeated init only adds missing files.

Use a dedicated owner-reviewed installation PR. CI runs setup and security for first installation without product edits. After adoption require both checks and independent approval with stale reviews dismissed. See [merge decisions](references/git-pr.md) and [metrics](references/automation.md). Reconcile updated scripts, workflow, policy, CODEOWNERS and decision templates together on existing installations. A new checker needs its sibling modules, including `workspaces.mjs`.

Run `npm test` and `npm run test:workflow` here to test the distribution. The workflow suite installs pinned fixture tools, runs Chromium, introduces three deliberate defects and exercises a non-UI npm workspace. CI requires Gitleaks. Missing local Gitleaks marks full verification skipped.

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
| `templates/` | copied into a project by `init` (`dot-x` → `.x`): AGENTS.md, CI (verify + merge gate, maintenance), CODEOWNERS, merge policy, configs, docs, `tools/app-driver` |
| `feature-template/` | used by `new-feature` |
| `scripts/` | Node 22+, use the project's TypeScript for the test guard and typescript-eslint for quality checks, `--help` on each; exit 0 ok / 1 problems / 2 error |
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
