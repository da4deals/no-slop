# Direct dependency approvals

Start empty. Add one row per direct declaration to the table below, without blank lines, only after owner approval. Record the exact version, allowed use and `approved YYYY-MM-DD reference` (issue `#123`, HTTPS link or `docs/decisions/NNN-name.md`). A reference is a pointer for review, not proof of consent.

Types: `dep` = dependencies, `dev` = devDependencies, `optional` = optionalDependencies, `peer` = peerDependencies. A package in two categories needs two rows. No ranges, aliases or tags. Remove the matching row when retiring a declaration. Only the owner changes the limit, which counts `dependencies` only.

The template uses typescript, eslint, typescript-eslint, prettier, dependency-cruiser, vitest, vite and @playwright/test as development tools. Its CI also downloads gitleaks and uses GitHub Actions (checkout, setup-node, upload-artifact), pinned by checksum and commit SHA. These names do not grant approval. Review the exact versions and scopes with the owner before installation; CI tools need the same approval, recorded in a decision rather than this table.

limit: 15

| Package | Type | Version | Scope | Approval |
| --- | --- | --- | --- | --- |
