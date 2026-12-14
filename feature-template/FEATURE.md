# __NAME__

Purpose: {{who needs this and what they can accomplish}}

Out of scope: {{adjacent behavior this feature does not own}}

## Contract

| Decision | Choice | Alternative and cost to change later |
| --- | --- | --- |
| Public API (`index.ts`) | {{inputs, outputs and errors}} | {{trade-off}} |
| Data ownership | {{state owned here and external effects, or none}} | {{trade-off}} |

Owner approval: {{date and reference for the agreed contract}}

## Flows (each has an @smoke e2e test)

- {{flow-id}}: {{starting state → action → observable outcome}}

## Invariants (each has a unit or property test)

- {{what must remain true, including on failure}}

## Failure behavior

- {{failure or boundary → user-visible result and state left behind}}

## Flags (each: name · owner · removal date)

- none
