---
name: no-slop
description: Workflow and checks for a safe agent software factory on TypeScript/JS projects. Load when any of these apply - starting or initializing a project; writing, reviewing or auditing code in a repo that has tools/no-slop/ or an AGENTS.md mentioning no-slop; opening or updating a PR or answering review comments; being corrected by the user; about to add a dependency, a comment, a timer, a test skip or a workaround; declaring a task done; running scheduled maintenance; handling a deploy or incident; the user says "no-slop" or "/no-slop".
---

# no-slop

Read the target project's `AGENTS.md` first. Its engineering constitution defines decision authority, the engineering workflow and handoff. This skill supplies procedures, not permission to override project rules. Before installation or if the constitution is missing, consult this skill's `templates/AGENTS.md`. Preserve local instructions and surface conflicts for the owner before adopting different rules.

## Engineering workflow (loop 1)

Follow the constitution's **Engineering workflow** and **Review and handoff**. Use the following resources as needed. A task is not permission to open a PR, merge or deploy.

| When | Procedure |
| --- | --- |
| Investigating | Read the caller, state owner, effects, tests and any relevant feature contract or decision. For new features use `/no-slop new-feature` to draft the contract and map row, not to start implementation. |
| Defining outcomes | Restate the problem in your own words first. Write the change brief in the task or existing PR template. Example: given invoice 42 for $10, saving 42 for $20 returns a conflict and rereading 42 still yields $10. Checking just the conflict would miss an overwrite. |
| Choosing a design | Sketch the API from the caller's side; settle open technical questions with 2–3 prototypes in `prototypes/` and screenshots or measurements. Check actual effects and `planRequired` in `docs/merge-policy.json`. For an owner decision use the new feature contract for its own API or `docs/decisions/000-template.md` for a broader decision. Wait for scoped approval. Routine work needs neither. |
| Locating code | `references/structure.md` for imports and wrappers. Reuse an approved capability in scope before building another. A missing wrapper is a design decision, not permission to add a layer. |
| Testing or simplifying | `references/testing.md` for the first failing case, characterization, property tests and controlled retirement. Use the smallest real boundary that exposes a wrong outcome. |
| Verifying | `references/verification.md` for evidence by change type. `verify:setup` is not product verification. Inspect the actual cases and effects on the final revision. |
| Reviewing | `references/git-pr.md` → Reviewing a change. Check behavior against the request first, then the diff. Use `/no-slop review` for a requested review. Don't turn a review request into edits. |
| Opening or updating a PR | `references/git-pr.md` for overlap, risk and the review-fix loop. Use the handoff below. |

## Events

| Event | Action |
| --- | --- |
| `check-quality` regression | Run it with `--list`. Address the cause, not the number. The ratchet only tightens. Escalate any need for a separate policy change to the owner. |
| Failed check or correction | `references/enforcement.md`. Distinguish a blocking rule from an advisory. Never silently loosen a check. |
| Setup tools, third-party packages, upgrades, copied code, expanded use or a failed dependency check | `references/dependencies.md` for ownership, proposal and register migration. Verify, propose and wait for approval. |
| Secrets, env, auth, permissions, payments, migrations, user input | `references/security.md` |
| Repeated manual work | `references/tooling.md`. Keep a simple command unless a tool earns its maintenance cost. |
| Stop hook blocks or a command cannot run | Investigate the failure. While waiting for the owner or unable to finish, start a line with `awaiting decision` or `incomplete` and keep the failure in the handoff; the hook then lets you stop. A hook that stops retrying does not mean verification passed. Report unresolved errors under `unverified`. |
| Deploy or incident (loop 2) | `references/post-deploy.md` |
| Scheduled maintenance (loop 3) | `references/maintenance.md` |
| Requested change in autonomy | `references/automation.md` |

## Handoff and Artifacts

For a local task give the status, observed results, reproduction steps and any open decision or missing proof. Keep a small handoff short. For a PR use `.github/pull_request_template.md` (source: `templates/dot-github/pull_request_template.md`). Carry the original examples forward; don't rewrite acceptance criteria to match the result.

- `criteria`: one line per `ACn`, with one `→` between the example and the named check plus observed result. Include before and after for a fix. A path alone isn't proof.
- `plan`: `none` or the path of the relevant approved decision or feature contract, never a temporary execution plan in `docs/plans/`. Link related records rather than duplicating the decision.
- `ran` and `files`: actual commands and results; paths to supporting screenshots, video or statecharts where relevant.
- `tests added` and `tests changed`: names; for changed expectations include the reason and independent evidence.
- `deps` and `new checks`: versions, scope and approval; rules or APIs and violations addressed.
- `unverified`: missing step and reason. Use `none` only when true. An incomplete criterion stays visible and blocks readiness.

The merge gate checks structure and paths, not the validity of evidence or approval. A passing gate cannot resolve an outstanding decision.

## Knowledge (loop 4)

Record agreed product behavior in `FEATURE.md`, indexed by `docs/feature-map.md`, and keep its `How to reach` and `Gotchas` sections current as you work; lasting design decisions in the relevant contract or `docs/decisions/`; incidents in `docs/incidents/`. Capture behavioral defects in regression tests. Use `references/enforcement.md` for recurring mistakes. Don't create a parallel task diary or turn a one-off correction into a global rule.

## Commands

| Command | Action |
| --- | --- |
| `/no-slop init [path] [--no-ui or --workspace-root]` | `node <skill>/scripts/init.mjs <path> [profile flag]` preserves existing files. Use `--dry-run --json` to compare an upgrade. After installation run the doctor and report open items from the checklist. |
| `/no-slop new-feature <name>` | `node tools/no-slop/new-feature.mjs <name>`; before init, `node <skill>/scripts/new-feature.mjs <name> <path>`. |
| `/no-slop review` | Run `npm run verify` and `node tools/no-slop/check-risk.mjs`. Review the requested diff as above. Report findings by consequence with location, violated guarantee, reproducer and smallest correction. Separate open questions and missing evidence from confirmed defects. If none, say so and note remaining risks. |
| `/no-slop audit` | Apply the review across the repo plus `check-quality.mjs --list`. Look for workarounds, deprecated or dead code, duplicates and patterns likely to spread. Rank by impact and recurrence; distinguish advisory findings. |
| `/no-slop maintain` | `references/maintenance.md` |

Scripts: Node 22+ (the template's `.nvmrc`; `test:tools` and dependency-cruiser need it), use the project's TypeScript for the test guard and typescript-eslint for quality checks, `--help` on each. Exit codes: 0 = ok, 1 = problems found (for `merge-gate`: blocked), 2 = run error (for `stop-verify`: verify red).
