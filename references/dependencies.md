# dependencies

Load when: adopting, upgrading or expanding the scope of third-party code, or `check-deps` fails.

## Choose what to own

1. Can the requirement be met by removing work, reusing existing project code or using the standard library or runtime? Prefer that. Reuse an approved dependency only within its recorded purpose.
2. Own small, understandable product rules locally. For example, implement the agreed invoice ordering directly; don't import an entire utility library for it. Don't copy an external implementation and call it original.
3. If maintaining a correct implementation would require specialist work, compare a vetted dependency with the owned alternative. For auth, sessions, crypto, password hashing and HTML sanitization use only vetted, approved packages. If none fits, stop and propose one.
4. Keep third-party types and calls local to the responsible boundary (`structure.md`). Don't introduce a wrapper or layer solely because a package exists. New wrapper APIs require their own design approval.

## Before adoption or expansion

This includes initial tools, upgrades, category changes and new uses of an installed package. A fixture library is not approved for a build step just because both are development uses. A transitive dependency is not permission to import it directly.

Check the exact candidate with `npm view <name>@<version> name version maintainers time.modified dependencies license`. Compare the name and version with the proposal. Check maintenance, license, known advisories, transitive cost and required privileges. A failed lookup means **unverified**, not an invalid package; report what failed and don't adopt it. Don't execute an unapproved tool to evaluate it.

Present the owner with the options, recommendation, exact version, category, intended callers, evidence, maintenance owner and replacement cost. One scoped decision can cover a set of named tool versions at setup. Wait for explicit approval before adding, installing or using them. Never record a proposal as an approval.

For copied or vendored code, record source, exact revision, license, destination, purpose, update owner and removal cost in an owner-approved decision before inclusion. Review the actual diff against that decision. Don't invent a manifest entry for code that isn't a package.

## Record and check

In `docs/deps.md` use one row per declared name and type. Example only: `| @example/fixture | dev | 1.2.3 | invoice test fixtures | approved 2026-01-12 #42 |`. Use the actual approval date and a traceable issue number, HTTPS link or decision path. Link the existing decision instead of transcribing it. Only the owner changes `limit:`; it still counts `dependencies` only.

| Type | Manifest section |
| --- | --- |
| dep | dependencies |
| dev | devDependencies |
| optional | optionalDependencies |
| peer | peerDependencies |

- Pin the exact approved version in the intended section. For example, `npm install --save-exact <name>@<version>` for a runtime dependency or add `--save-dev` for development. Review the resulting manifest and lockfile, including indirect changes. Remove retired rows with their declarations. Upgrades get their own PR.
- Run `node tools/no-slop/check-deps.mjs` and the relevant tests. The boundary check rejects undeclared package imports and development-only runtime imports from product source. Test code and type-only imports can use approved development packages. The offline check matches root and npm workspace manifest declarations against separate registers in each package. It supports literal paths and whole-segment wildcards. It matches declarations to rows and checks scope presence, approval **format** and limit. It cannot authenticate the reference, prove actual usage, inspect copied code, check transitive packages or verify registry safety. Review those separately. Matching edits to both files are not authorization.
- `.npmrc`: `ignore-scripts=true`, `save-exact=true`, `engine-strict=true`. Commit the lockfile; CI runs `npm ci`.
- Run installed tools with `npm run <script>` or `./node_modules/.bin/<bin>`, not `npx <name>`.

## Migrate an existing project

1. `init` preserves both the old register and the installed checker. Compare them with the skill's `templates/docs/deps.md` and `scripts/check-deps.mjs`. Review and update both together; preserve the project limit and local rules.
2. Inventory all four sections of the root manifest. Match each declaration to its prior decision and lockfile. An old name, a resolved version or `no-slop template` is not approval. Ask the owner to settle missing versions, scopes or references. Don't silently pin a range, especially a published peer compatibility range. If exact pins conflict with a public contract, stop for a policy decision.
3. Replace the old table with the five-column format, keeping only current, explicitly approved declarations. Run the updated checker and review the register, manifest and lockfile diff together. Do not regenerate approval rows from installed packages.
