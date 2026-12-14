# dependencies

Load when: adopting, upgrading or expanding the scope of third-party code, or `check-deps` fails.

## Own the product logic
Prefer a local solution for ordinary utilities, domain rules and UI. Follow `structure.md` for placement. Reuse existing approved capabilities within their purpose rather than recreating them. A dev-only approval does not cover runtime use.

## Always a vetted package, never your own code
Auth, sessions, crypto, password hashing, HTML sanitization. If no suitable approved implementation exists, stop and propose one. Never write a custom substitute to avoid approval.

## Proposal (then stop and wait for the human)
For copied or vendored third-party code, identify its source, revision, license, purpose, maintenance owner and replacement cost. Obtain the same owner decision before inclusion; a missing package entry is not an exemption.

1. Check the exact candidate: `npm view <name>@<version> name version maintainers time.modified dependencies license`. A failed lookup means unverified, not necessarily an invalid name. Do not adopt an unverified candidate.
2. Send:
   ```
   Package: <name>@<exact version>
   Need and intended scope (runtime, build or test):
   Why not own code / stdlib / native:
   npm view: maintainers · last modified · direct deps count · license
   Maintenance and replacement cost:
   ```
3. After approval, install the exact version (`npm install --save-exact <name>@<version>`, adding `--save-dev` for development tools). Add or update its row in `docs/deps.md`: `| name | dep or dev | purpose and scope | approved <date> <reference> |`.

Outside initial pruning of unused template tools, change `docs/deps.md` only to reflect an owner decision. Only the human raises `limit:`.

## Rules
- `check-deps` checks allowlisted names and the direct dependency limit, not approval, version, provenance or intended use. Review those separately.
- `.npmrc`: `ignore-scripts=true`, `save-exact=true`, `engine-strict=true`. Commit the lockfile; CI runs `npm ci`.
- Upgrades are their own PR.
- Run tools only with `npm run <script>` or `./node_modules/.bin/<bin>`. Never use `npx <name>`: bin names differ from package names, and npm squatters own those names.
