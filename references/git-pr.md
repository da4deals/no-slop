# git-pr

Load when: committing, opening or updating a PR, answering review comments, or merging.

## Shape
- One PR has one purpose: feature, fix, refactor, check change, tool, deps, or remediation.
- Keep it low risk: one feature, ≤ `maxChangedLines` (400) changed lines excluding lockfiles. Split anything bigger into stacked PRs.
- Branch `<type>/<feature>-<short>`, using a Conventional Commits type (`feat`, `fix`, `refactor`, `test`, `chore`, `build`, `ci`, `docs`).

## Before opening
1. `npm run verify` is green.
2. `node tools/no-slop/check-overlap.mjs`. If it exits 1, name the overlapping PRs in the Purpose line and rebase once they merge.
3. `node tools/no-slop/check-risk.mjs`. If the risk is higher than the task needs, split the PR. It also prints added, deleted and net lines: if net is positive, look for code to delete first. If it lists plan-required files, the PR needs `plan:` (SKILL.md → Plan).
4. Fill in the body from `.github/pull_request_template.md`: Purpose plus the Artifacts block (SKILL.md format).

## Merge gate (CI: `.github/workflows/verify.yml`)
CI runs verify, then `merge-gate.mjs` taken from the base branch, using the base branch's `docs/merge-policy.json`. Neither can be changed by the PR under review.

| Decision | When | What happens |
| --- | --- | --- |
| blocked | verify red, Artifacts block missing or incomplete, no criteria, a criterion without proof, a `planRequired` path changed with `plan: none`, plan file missing | CI fails. Fix the cause and push, or edit the body. |
| human-review | risk medium or high; `stage` is `block`; a non-`none` value in `unverified`, `tests changed`, `deps` or `new checks`; the plan file is new in this PR (an approved plan merged earlier does not need this) | labeled `risk:*`; wait for the human |
| auto-approve | risk low, evidence clean, `stage` is `approve` | CI approves; a human merges |
| auto-merge | risk low, evidence clean, `stage` is `merge` | CI approves and enables squash automerge |

Risk is computed by `check-risk.mjs` from `docs/merge-policy.json` globs, plus deleted tests, changed assertions, 2+ features touched, and size. CODEOWNERS makes a human approval mandatory for policy, CI, config, tooling, auth and migrations.

You never merge by hand, never change `stage`, and never edit the PR body to hide evidence.

## Review-fix loop
For each review comment (human or AI):
1. If it is valid: fix it. If the same mistake could recur, also open a check change.
2. If it is already addressed: reply with the commit SHA or test name that proves it.
3. If you think it is wrong: reply with evidence (output, test). Do not change code to silence it.
4. Re-run `npm run verify`, push, and update the Artifacts block.

Stop after 3 rounds that leave the same comment unresolved, and hand that thread to the human.
