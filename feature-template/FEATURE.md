# __NAME__

Purpose: {{who needs this and what they can accomplish}}

Out of scope: {{adjacent behavior this feature does not own}}

## Contract

| Decision | Choice | Alternative and cost to change later |
| --- | --- | --- |
| Public API (`index.ts`) | {{inputs, outputs and errors}} | {{trade-off}} |
| Data ownership | {{state owned here and external effects, or none}} | {{trade-off}} |

Owner approval: {{date and reference for the agreed contract}}

## Flows (each has an @smoke [__NAME__:flow-id] e2e test)

- {{flow-id}}: {{starting state → action → observable outcome}}

## Invariants (check each across inputs)

- {{what must remain true, including on failure}}

## Failure behavior

- {{failure or boundary → user-visible result and state left behind}}

## How to reach (agent-maintained)

- {{user path to each screen and the app-driver commands that drive it, or none}}

## Gotchas (agent-maintained)

- none

## Flags (each: name · owner · removal date)

- none
