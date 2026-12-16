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
| each flow in `FEATURE.md` | Playwright test under `e2e/` using `tools/app-driver/smoke` and one `@smoke [feature:flow-id]` per title |
| bug fix | a failing test first, then the fix |
| platform/ wrapper | contract test |
| tool or lint rule in `tools/` | `*.test.mjs` (node:test) |
| parser, algorithm, invariant | check a property across inputs as described below |

Module mocking (`vi.mock`, `jest.mock`, `doMock`, `unstable_mockModule`) is a lint error. Pass dependencies in, or fake them behind their `src/platform/` wrapper.

## Properties without a mandatory package

State the guarantee independently of the implementation. For a small finite domain, enumerate every case with the existing test runner. For example, check each state and action against the agreed transition table, including denied transitions and their unchanged state. A few handpicked examples are not exhaustive.

For a large or open domain, include boundaries and generate reproducible inputs. For sorting, check order **and** preservation of the input multiset; returning an empty list must fail. Report the failing input and seed where applicable. Keep a minimal regression example. Prefer an existing approved generator; propose a library such as `fast-check` if generation or shrinking would otherwise require substantial custom code. Don't build a testing framework or adopt an unapproved package. Existing project mandates still apply until changed by the owner.

## `check-tests` fails (compared with the merge-base of main) when
- a test file is deleted
- a changed test file has fewer tests
- `skip`, `only`, `todo`, `xit`, `xdescribe`, `fit`, `fdescribe` or `@pytest.mark.skip`/`xfail` is added

The guard checks imported aliases, common chained modifiers, conditional skips, expected failures and Playwright fixmes. Changes to an existing test file also require human review. The TypeScript parser counts literal `it.each([...])` and `test.each([...])` rows. Dynamic tables count as one declaration. Inspect the runner output and review retained guarantees whenever cases move or change. This is a source-level guard, not a test runner. Counts cannot detect every replacement or weakened assertion. Review the diff even when counts match. If an expectation was wrong, cite the requirement and independent evidence under `tests changed`. Do not add filler to keep counts stable.

## Test retirement

Before removal or consolidation, use the retirement section of `docs/decisions/000-template.md` in a separate owner decision. Name the exact tests, the behavior being retired, what still needs protection, and how the reviewer can reproduce that protection. For a pure refactor, retain the same characterization cases. A decision to remove a product feature does not implicitly retire its tests.

The record is **not a waiver**. Neither its path, status, presence on the base branch nor an approval comment makes a failing check pass. If the current guard blocks the change, preserve the tests and report the conflict. Any future exception mechanism requires its own owner-approved policy change with negative tests for wrong paths, unrelated cases, stale scope and reuse. Never add a skip, change the baseline or pad counts to complete a retirement.
