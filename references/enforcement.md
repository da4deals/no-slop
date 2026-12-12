# enforcement

Load when: a lint, type or boundary check fails; you are corrected; you are writing a lint rule.

## A check fails
1. Read the message; it names the fix.
2. Fix the cause. Inline disables do nothing (`noInlineConfig: true`). `@ts-ignore`, `@ts-expect-error` and `@ts-nocheck` are lint errors.
3. You believe the rule is wrong, or a wrapper is missing → stop and propose the config or API change to the human with a concrete example. Never edit lint, tsconfig, dependency-cruiser or CI config to loosen a rule.

## Correction → check change
Runs after you have fixed the current instance. The check change is separate from the feature change.
1. If an API or structure change can make the mistake unwritable, make it.
2. Otherwise, choose a lint rule:
   - a simple pattern → add an entry to `no-restricted-syntax`, `-globals`, `-properties` or `-imports` in `eslint.config.mjs`;
   - anything else → `tools/eslint-rules/<name>.mjs`, exported from `tools/eslint-rules/index.mjs` and enabled in `eslint.config.mjs`, with `<name>.test.mjs` (`node:test` + ESLint `RuleTester`). Copy the pattern of `no-comments.mjs` and `no-comments.test.mjs`.
3. Message format: `<what is wrong>. <what to do instead>, see <path>.`
4. The rule's test includes the original mistake as an invalid case.
5. Fix every existing violation in the same check change. Leave no exceptions.
6. `npm run verify` is green.

Adding or tightening rules is allowed. Loosening one needs the human.

## Comments
`no-slop/no-comments` bans comments in `src/`. Allowed forms are `// see docs/decisions/NNN-x.md`, `// see #123`, `// see https://…`, and `/// <reference …>`. A "why" goes in a new ADR: copy `docs/decisions/000-template.md` to the next free number and link it from the code. TODOs and hack notes are not allowed. If you cannot fix the cause now, stop and tell the human.

## Types
`tsconfig.strict.json`: strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`. No `any`. Outside `src/platform/` and tests, lint bans type assertions (`as const` is allowed), `unknown` parameters and return types (except a parameter named `cause` or `error`), `Record<string, unknown>`-style dictionaries and `Reflect.get`. Parse external data in platform/ into typed values.

## Formatting
Prettier owns formatting: `./node_modules/.bin/prettier --write <files>`. Never hand-format code.
