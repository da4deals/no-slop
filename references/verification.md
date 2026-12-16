# verification

Load when: proving a change works, or setting up verify.

## Commands
- `npm run verify:setup`: dependency register, test-source guard, feature structure and tool tests. Use to check installation before the first product case. Report **setup only**; this cannot establish product readiness.
- `npm run verify:fast`: typecheck → lint → boundaries → check:deps → check:tests → check:quality → test:tools → feature map with unit evidence. The Stop hook runs this for a completion claim. A clear `awaiting decision` or `incomplete` handoff can pause before running it. A pause provides no verification.
- `npm run verify`: verify:fast → format:check → build → feature map with smoke evidence → security (npm audit high + gitleaks). Required for product review readiness. Web verification uses the built preview. Node projects also run `test:built` after compilation. A workspace-only root runs common guards and every member’s verify command.

## Execution evidence

Use `npm test` or `npm run e2e` for focused iteration. The verification commands run these scripts with JSON reporting to a fresh temporary path. The scripts must forward runner arguments. Do not supply a saved report. A runner failure or missing or unreadable report blocks verification.

- `npm run check:feature-map -- --run unit` requires passing Vitest cases in each colocated feature test file. The runner requires a Vitest assertion in each case and rejects focused suites. Tests elsewhere do not substitute. Empty results, failed files and skipped cases fail.
- `npm run check:feature-map -- --run smoke` requires a passing Playwright case for every mapped flow. For one flow use `node tools/app-driver/app-driver.mjs flow feature:id`. It uses the same fresh Playwright report check and the active URL, with a separate browser context. Each feature with a screen needs at least one flow, even for a read-only view. Import `test` from `tools/app-driver/smoke` and put tests under `e2e/` with exactly one mapped marker in the title, e.g. `@smoke [invoices:save] retains the entered amount`. Skipped, flaky or expected-failure results don't qualify. Smoke is inapplicable only with no listed screens, no flows and no `e2e/` directory.
- Without `--run`, the map check is structural only. Matching a file or title proves selection and execution, not that assertions prove the requested behavior. Inspect the actual assertions and retained state for each `ACn`.

## Proof per criterion
Map each original `ACn` to a test or command **and its observed result** for the final revision. For a bug, include the failing observation before the fix and the passing result after it. For example: `AC1 saving 42 for $20 when 42 already holds $10 must conflict without overwriting → invoice.test.ts / preserves original: before $20 stored; after conflict, $10 retained`.

Check the runner output. Zero applicable tests, a skipped suite, a stale run or an absent artifact is not evidence even if the command exited successfully. `verify` selects only `@smoke` browser tests; run any other relevant suites explicitly. The Artifacts block is a report, not independent verification. Missing proof goes under `unverified`; do not declare the task done.

The shared fixture captures a screenshot under `test-results/` and checks the browser origin and errors. Keep the page open through teardown. Inspect the revision and test names in `artifacts/no-slop/` inside the Actions evidence artifact. For a targeted run, `--build <id>` checks the deployed page’s build metadata. Local app-driver files under `artifacts/` (gitignored) are supplementary only.

## Proof type by change
| Change | Required proof |
| --- | --- |
| browser UI | run the real flow locally in Playwright; assert the outcome and zero console errors, capture screenshots and include video for animations and transitions |
| API, CLI or persistence behavior | exercise the real public boundary; verify output, errors and resulting state |
| stateful user flow | statechart (mermaid `stateDiagram-v2`) plus the UI proof |
| pure logic | unit tests |
| parser, algorithm, invariant | state the property and show exhaustive or reproducibly generated cases (`testing.md` → Properties without a mandatory package) |
| multi-actor flow (sync, notifications, multi-device) | the above, and propose a TLA+ model to the human |
| behavior-preserving refactor | same characterization tests passing before and after, plus verify |
| no runtime effect (types, docs) | relevant type or document checks and verify; say why there is no runtime proof |

Name screens and flows in proofs exactly as `docs/feature-map.md` does.

While working, look at and drive the running app with `tools/app-driver` (`snapshot`, `screenshot`, `console`) rather than throwaway scripts. `flow <feature:flow-id>` runs the matching smoke test, so flows have one definition. When you repeat a manual step, extend the driver (`tooling.md`).

## Handoff

Give enough setup, inputs and commands for someone without the original conversation to repeat the check. Identify self-review versus independent review. Note any data impact and how to recover when relevant.

- If a required case fails, keep the observation, fix the cause in scope and rerun verification and review. A pre-existing failure is still a gap, not permission for unrelated repairs.
- If proof is missing, state the affected criterion, the missing observation and the smallest next step. Report `incomplete`, not a weaker substitute. If an owner decision is blocking progress, report `awaiting decision` and identify the remaining proof.
- Use `ready for review` only when the final revision satisfies the criteria and required checks. Acceptance belongs to the owner, not the test runner.
