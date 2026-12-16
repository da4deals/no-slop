# git-pr

Load when: committing, opening or updating a PR, answering review comments, or merging.

## Shape
- One PR has one purpose: feature, fix, refactor, check change, tool, deps, or remediation.
- Aim for one feature and ≤ `maxChangedLines` (400) changed lines excluding lockfiles. These are review thresholds, not permission to split an atomic change into broken intermediate states. Split independent work; explain inseparable cross-feature migrations to the reviewer.
- Branch `<type>/<feature>-<short>`, using a Conventional Commits type (`feat`, `fix`, `refactor`, `test`, `chore`, `build`, `ci`, `docs`).

## Before opening
1. `npm run verify` is green.
2. `node tools/no-slop/check-overlap.mjs`. If it exits 1, name the overlapping PRs in the Purpose line and rebase once they merge.
3. `node tools/no-slop/check-risk.mjs`. Remove unrelated scope rather than splitting to lower a score. If a plan-required file or lasting commitment was missed, stop and report the oversight. Do not backdate approval or substitute a different plan.
4. Fill in `.github/pull_request_template.md` from the original task. Use the feature and flow names from the map where applicable. Keep the brief proportional: combine short answers and omit inapplicable prompts outside Artifacts. Link existing contracts and decisions rather than copying them. Include reproduction steps, actual review performed and the complete Artifacts block (`SKILL.md` → Handoff and Artifacts).

## Reviewing a change
1. Start with the request and approved contract. Derive a case that could expose a false success. For example, when two invoices have the same amount, verify which ID changed, not just how many changed. Reproduce the result independently of the author's summary. Report any evidence you couldn't obtain.
2. Inspect the diff, including changed tests. Check the failure path, state owner, compatibility, dependency scope and code that can be removed. Name a concrete consequence and reproducer for each defect. Label suggestions separately; don't invent a check to justify one. Review code, prototypes and observed behavior rather than plan prose; a risk without a plausible reproducer is a question, not a finding.
3. A missed guarantee goes back to a regression test. A new product requirement goes to the owner. After edits, recheck the original examples and counterexample on the final revision. A self-review cannot stand in for required human review.

## Merge gate (CI: `.github/workflows/verify.yml`)
CI runs two jobs. `verify` runs the PR's code with a read-only token and no stored credentials. `gate` then runs `merge-gate.mjs` taken from the base branch, using the base branch's `docs/merge-policy.json`, without executing PR code; only this job can label or approve. A PR can still edit `.github/workflows/`, so the guarantee depends on CODEOWNERS review for `.github/` and branch protection requiring both checks.

| Decision | When | What happens |
| --- | --- | --- |
| blocked | verify red, Artifacts block missing or incomplete, no criteria, a criterion without proof, a `planRequired` path changed with `plan: none`, plan file missing | CI fails. Fix the cause and push, or edit the body. |
| human-review | risk medium or high; `stage` is `block`; a non-`none` value in `unverified`, `tests changed`, `deps` or `new checks`; the plan file is new in this PR (an approved plan merged earlier does not need this) | labeled `risk:*`; wait for the human |
| auto-approve | risk low, evidence clean, `stage` is `approve` | CI approves; a human merges |
| auto-merge | risk low, evidence clean, `stage` is `merge` | CI approves and enables squash automerge |

Risk uses path globs, detected test changes, feature count and size. This classification cannot grant design approval. `human-review` requests review, not proof of approval. Check actual owner coverage and branch protections rather than assuming the template enforces them.

You never merge by hand, never change `stage`, and never edit the PR body to hide evidence.

## Review-fix loop
For each review comment (human or AI):
1. If it is valid: fix it and choose proportionate prevention (`enforcement.md` → Correction).
2. If it is already addressed: reply with the commit SHA or test name that proves it.
3. If you think it is wrong: reply with evidence (output, test). Do not change code to silence it.
4. Re-run `npm run verify`, push, and update the Artifacts block.

Stop after 3 rounds that leave the same comment unresolved, and hand that thread to the human.
