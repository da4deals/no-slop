# testing

Load when: adding, changing, removing or failing a test, or fixing a bug.

## Required
| Code | Test |
| --- | --- |
| feature `model/` | unit test in `<f>.test.ts` (vitest) |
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

If a test is wrong, fix it so it asserts the correct behavior; keep the test count. When an existing assertion changes, `check-risk` marks the PR high risk. List it under `tests changed` with the evidence (output or screenshot) that the new expectation is right. A red `check-tests` blocks the merge, and only a human can override it.
