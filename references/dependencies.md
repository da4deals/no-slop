# dependencies

Load when: you need a package, or `check-deps` fails.

## Own code by default (shared/ or platform/)
Utilities (debounce, merge, format, validators, classnames), wrappers for fetch, storage and timers, a small store, small UI components, CLIs, generators, lint rules.

## Always a vetted package, never your own code
Auth, sessions, crypto, password hashing, HTML sanitization. These still need a proposal.

## Proposal (then stop and wait for the human)
1. Confirm the package exists: `npm view <name> name version maintainers time.modified dependencies license`. If the command fails, the name is invalid. Never propose a name you have not checked.
2. Send:
   ```
   Package: <name>@<exact version>
   Need:
   Why not own code / stdlib / native:
   npm view: maintainers · last publish · direct deps count · license
   ```
3. After approval: `npm install --save-exact <name>@<version>`, then add a row to `docs/deps.md`: `| name | dep or dev | why | approved <date> |`.

`docs/deps.md` changes only through step 3. Only the human raises `limit:`.

## Rules
- `check-deps` fails on any package not in `docs/deps.md`, or when direct `dependencies` exceed `limit:`.
- `.npmrc`: `ignore-scripts=true`, `save-exact=true`, `engine-strict=true`. Commit the lockfile; CI runs `npm ci`.
- Upgrades are their own PR.
- Run tools only with `npm run <script>` or `./node_modules/.bin/<bin>`. Never use `npx <name>`: bin names differ from package names, and npm squatters own those names.
