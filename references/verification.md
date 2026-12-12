# verification

Load when: proving a change works, or setting up verify.

## Commands
- `npm run verify:fast`: typecheck → lint → boundaries → check:deps → check:tests → check:feature-map → check:quality → test:tools → test. The Stop hook runs this.
- `npm run verify`: verify:fast → format:check → build → e2e (`@smoke`) → security (npm audit high + gitleaks). Done requires this one.

## Proof per criterion
Every `ACn` needs a proof in the Artifacts block. Use a test name whenever possible: CI re-runs every test on each push, so the proof is re-checked, and CI uploads `test-results/` and `playwright-report/` (screenshots, traces) as the `evidence` workflow artifact. Take screenshots inside `@smoke` tests so they land there. Local app-driver files under `artifacts/` (gitignored) are extra evidence only; never use one as the only proof.

## Proof type by change
| Change | Required proof |
| --- | --- |
| UI or user-visible behavior | an `@smoke` test for the flow that takes screenshots and asserts console errors = 0; drive it locally with `tools/app-driver` first; video for animations and transitions |
| stateful user flow | statechart (mermaid `stateDiagram-v2`) plus the UI proof |
| pure logic | unit tests |
| parser, algorithm, invariant | property-based tests with `fast-check`. If it is not in `docs/deps.md`, propose it first |
| multi-actor flow (sync, notifications, multi-device) | the above, and propose a TLA+ model to the human |
| no runtime effect (types, refactor) | verify only; say so in `files: none` |

Name screens and flows in proofs exactly as `docs/feature-map.md` does.

If `tools/app-driver` is missing, build it first as its own change (`references/tooling.md`). Until it exists, list the UI proof under `unverified`.

Spend whatever tokens verification takes; it is never the place to economize.
