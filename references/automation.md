# automation

Load when: asked to raise autonomy: move `stage` up, run agents unattended, schedule agents, or scale out parallel agents.

Only the human changes `stage` in `docs/merge-policy.json`. Your job is to report whether each gate holds, using data from `gh`.

## block → approve
- [ ] the last 20 merged PRs drew no human review findings that lacked a check
- [ ] no merged PR was reverted in the last 30 days
- [ ] `app-driver doctor` passes, every feature with a screen has a current `How to reach`, and the `@smoke` tests pass in CI
- [ ] CODEOWNERS is filled in, "Require review from Code Owners" is on, and Actions may approve PRs

## approve → merge
- [ ] 30 days at `approve` with a revert rate ≤ 5% among auto-approved PRs
- [ ] repo setting "Allow auto-merge" is on
- [ ] the maintenance loop has run for 4 weeks and its issues are handled

## Unattended agents (after `merge`)
1. Scheduled `/no-slop maintain` (`references/maintenance.md`).
2. Release fuzzing: an agent drives every feature-map flow on the new build and opens one remediation PR per bug, each with a regression test.
3. Raise the number of parallel agents only while the revert rate stays ≤ 5%. If it exceeds that limit, stop expanding, ask the owner to lower `stage` and investigate the cause.

Report each gate as a checklist with the evidence. If any item fails, do not build that stage.
