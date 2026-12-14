# testing

Load when: adding, changing, removing or failing a test, or fixing a bug.

## Start with the behavior

1. Name the observable contract: starting state, action, result and effects that must **not** happen. Use the smallest real boundary that exposes a wrong implementation.
2. For a fix or new behavior, run the focused test before implementing the behavior. Reuse an existing failing case when it already captures the requirement. For a new approved API with no callable entry point, write the test first, then add only enough of the agreed interface to exercise the assertion. A broken import, fixture or service is not the intended failure. If a reported bug cannot be reproduced, narrow the conditions or report the gap; do not make a speculative fix. For a refactor, start with passing characterization tests.
3. Implement, rerun the same case, then simplify while it stays green. Check a relevant counterexample (boundary, denial, retry or failure) where the contract has one. Keep assertions independent of internal call order unless order is itself observable.
4. Review the test: what plausible wrong implementation would still pass? Strengthen the assertion rather than adding cases to reach a count. An import, a truthy object or a snapshot alone does not establish behavior.

Example: a duplicate invoice number must be rejected. Start with an existing invoice, submit a different amount under the same number, assert the conflict **and** read back the unchanged original. A test that checks only the error misses destructive writes. Try a different number too: rejecting every save must not pass.

## Required
| Code | Test |
| --- | --- |
| feature | a colocated `<f>.test.ts` (or matching JS/JSX/TSX equivalent) exercising the contract; test model rules directly |
| behavior spanning modules or persistence | integration test through the real public interface, isolating external services at the platform boundary |
| each flow in `FEATURE.md` | e2e test tagged `@smoke` (Playwright) |
| bug fix | a failing test first, then the fix |
| platform/ wrapper | contract test |
| tool or lint rule in `tools/` | `*.test.mjs` (node:test) |
| parser, algorithm, invariant | property-based test (`references/verification.md`) |

Module mocking (`vi.mock`, `jest.mock`, `doMock`, `unstable_mockModule`) is a lint error. Pass dependencies in, or fake them behind their `src/platform/` wrapper.

## `check-tests` fails (compared with the merge-base of main) when
- a test file is deleted
- a changed test file has fewer tests
- `skip`, `only`, `todo`, `xit`, `xdescribe`, `fit`, `fdescribe` or `@pytest.mark.skip`/`xfail` is added

This is a source-level guard, not a test runner. Counts do not establish coverage. If an expectation was wrong, cite the requirement and independent evidence under `tests changed`. Do not add filler to keep counts stable. For intentional removal or consolidation, identify the retired behavior or replacement coverage and stop for a human decision. A red check still blocks; do not bypass it.
