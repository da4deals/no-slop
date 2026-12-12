---
name: no-slop
description: Workflow and checks for a safe agent software factory on TypeScript/JS projects. Load when any of these apply - starting or initializing a project; writing, reviewing or auditing code in a repo that has tools/no-slop/ or an AGENTS.md mentioning no-slop; opening or updating a PR or answering review comments; being corrected by the user; about to add a dependency, a comment, a timer, a test skip or a workaround; declaring a task done; running scheduled maintenance; handling a deploy or incident; the user says "no-slop" or "/no-slop".
---

# no-slop

The repo's checks (types, lint, boundaries, tests, `npm run verify`, the merge gate) are the rules. Their error messages state the fix. Existing code is the example you copy, so never leave a bad example behind. This file is the workflow; each reference holds the details for one step. Where `AGENTS.md` and this file differ, this file wins.

## Terms

- **platform layer**: `src/platform/`, the only code that touches the outside world.
- **native**: features built into the runtime, browser or database. Not the same thing as the platform layer.
- **check change**: a separate PR that adds or tightens a check and fixes every existing violation.
- **criteria**: the task's acceptance criteria `AC1..ACn`, each a user-observable outcome.
- **plan**: an ADR in `docs/decisions/` with `Status: proposed`, written before code for a change that is costly to undo.
- **evidence**: the Artifacts block. The merge gate reads it, so its format is exact.
- **human**: the user. "Human" means stop and ask.

## The four loops

| Loop | Runs | Where |
| --- | --- | --- |
| 1. task → PR → merge | every task | Workflow below; `references/git-pr.md` |
| 2. after deploy | every deploy, once its gate passes | `references/post-deploy.md` |
| 3. maintenance | weekly (CI cron + `/no-slop maintain`) | `references/maintenance.md` |
| 4. knowledge | whenever something is learned | the Knowledge section below |

## Workflow (loop 1, every task)

1. **Orient.** Read the code you will change and trace the real call flow; never infer behavior from file names. Find the task's row in `docs/feature-map.md`.
   - New feature → `node tools/no-slop/new-feature.mjs <kebab-name>`, then fill in `FEATURE.md` and the map row.
   - No row fits and it is not a new feature → ask the human which feature it belongs to.
2. **Criteria.** Write `AC1..ACn` from the ticket or request: observable outcomes, each provable by a test, a command or a screenshot. If the request is ambiguous, ask the human before writing code.
3. **Plan.** Size the planning by expected pain: how likely the thing is to change, times what changing it later costs.
   - Costly to undo → write a plan, show it to the human and stop until it is approved. This covers data schemas and migrations, persisted or external data formats, public APIs of `src/platform/` and of features (for a new feature, the filled-in `FEATURE.md` is the plan), a new layer, wrapper or package, and auth or permissions. `planRequired` in `docs/merge-policy.json` lists the paths the merge gate enforces this for.
   - The plan is `docs/decisions/000-template.md` filled in: options with their cost to change later, the choice, and a visual the human can check at a glance (a table, a mermaid diagram, or an HTML mockup for UI).
   - Cheap to undo (copy, styling, internal code behind a stable API) → no plan; write `plan: none`.
4. **Decide.** For product code, take the first option that solves the task:
   1. not needed
   2. reuse existing repo code
   3. stdlib
   4. native
   5. a few lines of your own in the right layer
   6. a package already in `docs/deps.md`
   7. a new package: follow `references/dependencies.md`, which stops for the human

   Tests, checks and tools always skip this list.
5. **Place.** Put code where `references/structure.md` says. Nuanced APIs go only through their wrapper. If the wrapper is missing, add it with a test.
6. **Implement.** No comments, no disables, no skipped tests (`references/enforcement.md`, `references/testing.md`). A bug fix starts with a failing test. Prefer the smallest diff: delete what your change makes unused in the same PR, and remove code before you add code.
7. **Prove.** `npm run verify` must be green. Add the runtime proof for each criterion (`references/verification.md`).
8. **Report.** End the reply with the Artifacts block. For a PR, follow `references/git-pr.md`: overlap check, risk, open the PR, then the review-fix loop.

## Events (handle these when they happen, at any step)

| Event | Action |
| --- | --- |
| `check-quality` reports a regression | run it with `--list` and fix the listed functions, exports or duplicates. The baseline only goes down; only the human raises it. |
| a check fails | fix the cause the message names. If you believe the rule is wrong, stop and propose the change to the human with an example. Never loosen a check yourself. |
| the human corrects you, or a review finds a mistake | fix the instance, then open a check change (`references/enforcement.md` → Correction) |
| review comments on your PR | `references/git-pr.md` → Review-fix loop |
| you need a package | `references/dependencies.md`: verify the package exists, write a proposal, and stop |
| you change or remove a test | `references/testing.md` |
| secrets, env, auth, permissions, payments, migrations, user input | `references/security.md` |
| you repeat a manual step a second time | write or extend a CLI in `tools/` (`references/tooling.md`) |
| the Stop hook blocks you | verify:fast is red: fix the cause. After 3 blocks it lets you stop. Then report verify as red under `unverified`. |
| a command cannot run (tool missing, no git base, no gh) | report it under `unverified` with the error. Never claim that step passed. |
| a production bug, alert or outage | `references/post-deploy.md` → Incident |
| asked to raise autonomy (approve/merge stage, unattended agents) | `references/automation.md` |

## Artifacts block (the last thing in every reply that changes code, and the PR body)

```
## Artifacts
- criteria:
  - AC1 <criterion> → <proof: test name | command → result | file path>
- plan: none | <docs/decisions/NNN-x.md>
- ran: <command → result>; ...
- files: none | <screenshot/video/statechart paths>
- tests added: none | <names>
- tests changed: none | <names + why the old expectation was wrong + evidence>
- deps: none | <name@version + approval>
- new checks: none | <rule or API + violations fixed>
- unverified: none | <step + reason>
```

`merge-gate` blocks the PR if the block is missing, a field is missing, there are no criteria, a criterion has no proof, or a `planRequired` path changed with `plan: none`. A plan file that is new in the PR, or any non-`none` value in `tests changed`, `deps`, `new checks` or `unverified` sends the PR to a human. Write `none` only when it is true.

## Knowledge (loop 4): where each kind of learning goes

| Learned | Goes to |
| --- | --- |
| a mistake a machine can detect | a check change: API, lint rule or test. Never prose. |
| what a feature must do, and its invariants | `FEATURE.md` + `docs/feature-map.md` |
| why a design or trade-off was chosen, including one agreed in chat | `docs/decisions/NNN-*.md` in the same PR, linked from code as `// see docs/decisions/NNN-x.md` |
| an incident | `docs/incidents/NNN-*.md` + regression test + check change |
| a business rule or product intent from the human | the feature's `FEATURE.md`; ask the human when it is unclear |

Read these before working on the feature they cover. Nothing else counts as knowledge: no notes files, no lessons lists, no additions to AGENTS.md.

## Human-only decisions ("dim, not dark")

High-risk changes; plans for changes that are costly to undo; architecture changes (new layer, wrapper or ADR); loosening any check or the merge policy; approving packages; raising `stage` in `docs/merge-policy.json`; rollbacks and incidents beyond the approved flag-off; product intent and trade-offs. Bring the evidence to the human; do not decide these yourself.

## Commands

| Command | Action |
| --- | --- |
| `/no-slop init [path]` | `node <skill>/scripts/init.mjs <path>` (never overwrites) → check each item in `references/checklist.md` → report the open items |
| `/no-slop new-feature <name>` | `node tools/no-slop/new-feature.mjs <name>`; before init, `node <skill>/scripts/new-feature.mjs <name> <path>` |
| `/no-slop review` | run `npm run verify` and `node tools/no-slop/check-risk.mjs`, then review the diff for logic, security, removed or weakened tests, boundary violations, new deps, workarounds, criteria without proof, and code the diff adds that could be deleted or that existing code already does. Output a table: `finding · location · fix · check that prevents it`. A row without a check is incomplete. |
| `/no-slop audit` | the review lens across the whole repo, plus `check-quality.mjs --list`, workarounds, deprecated code, dead code, duplicates and patterns that should not be copied. Output the same table, ranked by how often agents would copy the problem. Each fix is its own check change. |
| `/no-slop maintain` | `references/maintenance.md` |

Scripts: Node 18+, no dependencies of their own (`check-quality` uses the project's `typescript-eslint`), `--help` on each. Exit codes: 0 = ok, 1 = problems found (for `merge-gate`: blocked), 2 = run error (for `stop-verify`: verify red).
