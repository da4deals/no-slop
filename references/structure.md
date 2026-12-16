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
| `src/features/<f>/FEATURE.md` | owner-approved contract (purpose, API, flows, invariants) plus agent-maintained navigation and gotchas |
| `src/shared/` | code used by 2+ features; timer and effect wrappers |
| `src/platform/` | the only outside-world contact: http, storage, env, logger, flags |
| `tools/` | project CLIs and lint rules |
| `prototypes/` | gitignored throwaway sketches; never imported, never merged |
| `docs/feature-map.md`, `docs/deps.md`, `docs/decisions/NNN-*.md` | map, dependency approvals, ADRs |

## Imports (dependency-cruiser enforces these)
| From | Allowed | Forbidden |
| --- | --- | --- |
| app/ | features/*/index.ts, shared/, platform/ | feature internals |
| features/X | own files, shared/, platform/ | other features, app/ |
| shared/ | shared/, platform/ | features/, app/ |
| platform/ | platform/, packages approved for this use | features/, shared/, app/ |

These rules include type-only edges. The root boundary command checks the root and each workspace with a `src/` directory against the common rules. No circular imports.

## Nuanced APIs (product code)
| API | Wrapper location |
| --- | --- |
| fetch | platform/http |
| localStorage, sessionStorage | platform/storage |
| process.env | platform/env (validates) |
| console.* | platform/logger |
| setTimeout, setInterval, requestAnimationFrame, requestIdleCallback | shared/; platform/ may use them for its own I/O timeouts and retries. Never use a timer to fix a timing bug; find the cause |
| useEffect, useLayoutEffect | a hook in shared/ |

Use the wrapper for its specific responsibility. Shared code consumes platform APIs; it is not a second I/O layer. For a new wrapper API, write the caller's usage sketch and type signatures first, name the failure mode it prevents (for the first `fetch`, storage access or effect, the lint rule that requires the wrapper is enough), and obtain design approval. An approved wrapper needs a contract test.

## Moves
- Create features only with `new-feature`.
- Except for the designated timer and effect wrappers, keep helpers local until two features need the same policy. Similar-looking code that should evolve independently stays separate.
- Before removing a feature, resolve behavior, data disposition and test retirement separately (`testing.md` → Test retirement). If active checks block removal, stop. Otherwise remove its folder, wiring and map row together; preserve tests for behavior that remains.
- Size limits (file 300 lines, function 50 lines, complexity 10, depth 3) are lint errors. Remove redundant paths first. Extract a cohesive responsibility with a name that explains its role, not numbered helpers to satisfy a metric. If the limit forces a worse design, show the trade-off to the owner.
