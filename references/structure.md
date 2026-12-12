# structure

Load when: creating a file or folder, adding an import, or using a nuanced API.

## Layout
| Path | Contains |
| --- | --- |
| `src/app/` | composition and routing only; imports features through their `index.ts` |
| `src/features/<f>/index.ts` | the feature's only public entry |
| `src/features/<f>/ui/` | rendering |
| `src/features/<f>/model/` | state and business logic, no UI |
| `src/features/<f>/api/` | requests through `platform/http` |
| `src/features/<f>/<f>.test.ts` | the feature's unit tests |
| `src/features/<f>/FEATURE.md` | flows and invariants |
| `src/shared/` | code used by 2+ features; timer and effect wrappers |
| `src/platform/` | the only outside-world contact: http, storage, env, logger, flags |
| `tools/` | project CLIs and lint rules |
| `docs/feature-map.md`, `docs/deps.md`, `docs/decisions/NNN-*.md` | map, dependency allowlist, ADRs |

## Imports (dependency-cruiser enforces these)
| From | Allowed | Forbidden |
| --- | --- | --- |
| app/ | features/*/index.ts, shared/, platform/ | feature internals |
| features/X | own files, shared/, platform/ | other features, app/ |
| shared/ | shared/, platform/ | features/, app/ |
| platform/ | allowlisted packages | anything in src/ |

No circular imports.

## Nuanced APIs (lint allows these only in platform/ and shared/)
| API | Wrapper location |
| --- | --- |
| fetch | platform/http |
| localStorage, sessionStorage | platform/storage |
| process.env | platform/env (validates) |
| console.* | platform/logger |
| setTimeout, setInterval, requestAnimationFrame, requestIdleCallback | shared/. Never use a timer to fix a timing bug; find the cause |
| useEffect, useLayoutEffect | a hook in shared/ |

An API that is easy to misuse but is not listed here is handled as a check change: add the ban to `eslint.config.mjs`, write the wrapper, and migrate every call site.

## Moves
- Create features only with `new-feature`.
- Move code into shared/ only when a second feature needs it.
- Delete a feature by removing its folder, its wiring in app/ and its map row. If anything else has to change, a boundary was broken: fix that first.
- Size limits (file 300 lines, function 50 lines, complexity 10, depth 3) are lint errors. Split the code to fit.
