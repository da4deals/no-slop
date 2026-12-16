# git-pr

Load when: committing, opening or updating a PR, answering review comments, or merging.

## Shape
- One PR has one purpose: feature, fix, refactor, check change, tool, deps, or remediation.
- Aim for one feature and ≤ `maxChangedLines` (400) changed lines excluding lockfiles. These are review thresholds, not permission to split an atomic change into broken intermediate states. Split independent work; explain inseparable cross-feature migrations to the reviewer.
- Branch `<type>/<feature>-<short>`, using a Conventional Commits type (`feat`, `fix`, `refactor`, `test`, `chore`, `build`, `ci`, `docs`).

## Before opening
1. Run `npm run verify`. For a first installation run `node tools/no-slop/ci-verify.mjs --base main` instead. It includes uncommitted files and selects setup plus security only for installation-only changes. Report the selected mode.
2. `node tools/no-slop/check-overlap.mjs`. If it exits 1, name the overlapping PRs in the Purpose line and rebase once they merge.
3. `node tools/no-slop/check-risk.mjs`. Remove unrelated scope rather than splitting to lower a score. If a plan-required file or lasting commitment was missed, stop and report the oversight. Do not backdate approval or substitute a different plan.
4. Fill in `.github/pull_request_template.md` from the original task. Use the feature and flow names from the map where applicable. Keep the brief proportional: combine short answers and omit inapplicable prompts outside Artifacts. Link existing contracts and decisions rather than copying them. Include reproduction steps, actual review performed and the complete Artifacts block (`SKILL.md` → Handoff and Artifacts).

## Reviewing a change
1. Start with the request and approved contract. Derive a case that could expose a false success. For example, when two invoices have the same amount, verify which ID changed, not just how many changed. Reproduce the result independently of the author's summary. Report any evidence you couldn't obtain.
2. Inspect the diff, including changed tests. Check the failure path, state owner, compatibility, dependency scope and code that can be removed. Name a concrete consequence and reproducer for each defect. Label suggestions separately; don't invent a check to justify one. Review code, prototypes and observed behavior rather than plan prose; a risk without a plausible reproducer is a question, not a finding.
3. A missed guarantee goes back to a regression test. A new product requirement goes to the owner. After edits, recheck the original examples and counterexample on the final revision. A self-review cannot stand in for required human review.

## Merge gate (CI: `.github/workflows/verify.yml`)
Require independent approval, dismissal of stale approvals, CODEOWNERS review and the two required checks `verify` and `gate`. Both jobs have read-only access. The gate uses the exact event base SHA for its code and policy. Only `publish` can label or approve. It runs without checkout on same-repository, non-draft PRs, compares the current head, base and body to the event, and binds approval and merge to the reviewed head. Protect workflow edits and keep bot approvals disabled until the owner opts in.

On first adoption, verify setup and security in a separate installation PR under the existing protections. Product edits trigger full verification. When neither gate nor policy exists on the base, CI requires stage `block` and hands the installation to a human. It never runs the proposed gate with write access. Enable both required checks once installed.

Use the exact path of the owning feature contract or an accepted numbered decision. Record `Owner approval: YYYY-MM-DD #123` or a dated HTTPS reference. Decisions must list exact comma-separated files under `Approved paths:`, including every plan-required file on both sides of a rename. Each new feature must carry dated approval in its own contract and the PR must name a plan. A feature contract covers only its own API. Every plan-required path needs a numbered decision even inside a feature. Link that decision in the PR when both apply. Confirm the reference, scope and timing independently.

| Decision | When | What happens |
| --- | --- | --- |
| blocked | verify red, Artifacts block missing or incomplete, no criteria, a criterion without proof, a `planRequired` path changed with `plan: none`, missing or out-of-scope plan, invalid policy or unverified work | CI fails. Fix the cause and push, or edit the body. |
| human-review | risk medium or high; `stage` is `block`; a plan is supplied or tests changed, dependencies or new checks are declared | labeled `risk:*`; wait for the human |
| auto-approve | risk low, evidence clean, `stage` is `approve` | CI approves; a human merges |
| auto-merge | risk low, evidence clean, `stage` is `merge` | CI approves and enables squash automerge |

Editing an existing test file requires human review even when the assertion count stays the same. A new regression test in its own file can still qualify for low risk. Browser tests always require review under the default policy. This classification cannot grant design approval. `human-review` requests review, not proof of approval. Check actual owner coverage and branch protections rather than assuming the template enforces them.

You never merge by hand, never change `stage`, and never edit the PR body to hide evidence.

## Review-fix loop
For each review comment (human or AI):
1. If it is valid: fix it and choose proportionate prevention (`enforcement.md` → Correction).
2. If it is already addressed: reply with the commit SHA or test name that proves it.
3. If you think it is wrong: reply with evidence (output, test). Do not change code to silence it.
4. Re-run `npm run verify`, push, and update the Artifacts block.

Stop after 3 rounds that leave the same comment unresolved, and hand that thread to the human.
