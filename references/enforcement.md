# enforcement

Load when: a lint, type or boundary check fails; you are corrected; you are writing a lint rule.

## A check fails
1. Read the diagnostic and reproduce the failure. Distinguish an active check from a maintenance suggestion.
2. Fix the cause. Inline disables do nothing (`noInlineConfig: true`). `@ts-ignore`, `@ts-expect-error` and `@ts-nocheck` are lint errors.
3. If the rule conflicts with a requirement, apply `AGENTS.md` → Conflicts and exceptions. Show the smallest failing example, the guarantee at risk and a safe alternative. A discussion is not a waiver. Never weaken a check inside the change it evaluates.

## Correction
Fix the instance first. Capture a product clarification in `FEATURE.md`, a behavioral defect in a regression test with the fix, and an invalid state in a type or an approved API. A one-off judgment call does not need a global rule.

## Check change
Use a separate change only when the pattern is likely to recur, can be detected reliably and isn't already prevented. For a broad migration, agree on a sequence with the owner and migrate callers before enabling the rule. Never suppress violations.
1. Prefer a structure or API that prevents the mistake, subject to plan approval.
2. Otherwise, choose a lint rule:
   - a simple pattern → add an entry to `no-restricted-syntax`, `-globals`, `-properties` or `-imports` in `eslint.config.mjs`;
   - anything else → `tools/eslint-rules/<name>.mjs`, exported from `tools/eslint-rules/index.mjs` and enabled in `eslint.config.mjs`, with `<name>.test.mjs` (`node:test` + ESLint `RuleTester`). Copy the pattern of `no-comments.mjs` and `no-comments.test.mjs`.
3. Message format: `<what is wrong>. <what to do instead>, see <path>.`
4. Test the original mistake as an invalid case and the nearest legitimate use as a valid case.
5. Fix any remaining violations in the enabling change. Do not enable a partially migrated rule with suppressions.
6. `npm run verify` is green.

An agent may propose or implement a tightening in scope. The owner decides any loosening in a separate policy change. Existing requirements apply until the change is accepted and in force.

## Comments
`no-slop/no-comments` bans comments in `src/`. Allowed forms are `// see docs/decisions/NNN-x.md`, `// see #123`, `// see https://…`, and `/// <reference …>`. Link an existing decision where necessary. Use `docs/decisions/000-template.md` for a new, broader owner decision, not to explain routine code. TODOs and hack notes are not allowed. If you cannot fix the cause now, stop and tell the human.

## Types
`tsconfig.strict.json`: strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`. No `any`. Outside `src/platform/` and tests, lint bans type assertions (`as const` is allowed), `unknown` parameters and return types (except a parameter named `cause` or `error`), `Record<string, unknown>`-style dictionaries and `Reflect.get`. Parse external data in platform/ into typed values. If correct code seems to need a cast or `unknown` outside platform/, treat it as a design signal: revisit the type or boundary rather than reaching for an escape hatch.

## Formatting
Prettier owns formatting: `./node_modules/.bin/prettier --write <files>`. Never hand-format code.
