# verification

Load when: proving a change works, or setting up verify.

## Commands
- `npm run verify:fast`: typecheck → lint → boundaries → check:deps → check:tests → check:feature-map → check:quality → test:tools → test. The Stop hook runs this.
- `npm run verify`: verify:fast → format:check → build → e2e (`@smoke`) → security (npm audit high + gitleaks). Done requires this one.

## Proof per criterion
Map each original `ACn` to a test or command **and its observed result** for the final revision. For a bug, include the failing observation before the fix and the passing result after it. For example: `AC1 saving 42 for $20 when 42 already holds $10 must conflict without overwriting → invoice.test.ts / preserves original: before $20 stored; after conflict, $10 retained`.

Check the runner output. Zero applicable tests, a skipped suite, a stale run or an absent artifact is not evidence even if the command exited successfully. `verify` selects only `@smoke` browser tests; run any other relevant suites explicitly. The Artifacts block is a report, not independent verification. Missing proof goes under `unverified`; do not declare the task done.

Take screenshots inside `@smoke` tests under `test-results/` or `playwright-report/` for the `evidence` workflow artifact. Local app-driver files under `artifacts/` (gitignored) are supplementary only.

## Proof type by change
| Change | Required proof |
| --- | --- |
| UI or user-visible behavior | an `@smoke` test for the flow that takes screenshots and asserts console errors = 0; drive it locally with `tools/app-driver` first; video for animations and transitions |
| stateful user flow | statechart (mermaid `stateDiagram-v2`) plus the UI proof |
| pure logic | unit tests |
| parser, algorithm, invariant | property-based tests with `fast-check`. If it is not in `docs/deps.md`, propose it first |
| multi-actor flow (sync, notifications, multi-device) | the above, and propose a TLA+ model to the human |
| behavior-preserving refactor | same characterization tests passing before and after, plus verify |
| no runtime effect (types, docs) | relevant type or document checks and verify; say why there is no runtime proof |

Name screens and flows in proofs exactly as `docs/feature-map.md` does.

If `tools/app-driver` is missing, build it first as its own change (`references/tooling.md`). Until it exists, list the UI proof under `unverified`.

## Handoff

Give enough setup, inputs and commands for someone without the original conversation to repeat the check. Identify self-review versus independent review. Note any data impact and how to recover when relevant.

- If a required case fails, keep the observation, fix the cause in scope and rerun verification and review. A pre-existing failure is still a gap, not permission for unrelated repairs.
- If proof is missing, state the affected criterion, the missing observation and the smallest next step. Report `incomplete`, not a weaker substitute. If an owner decision is blocking progress, report `awaiting decision` and identify the remaining proof.
- Use `ready for review` only when the final revision satisfies the criteria and required checks. Acceptance belongs to the owner, not the test runner.
