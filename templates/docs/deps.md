# Dependencies allowlist

Every package in `package.json` has a row here (`check-deps`). New rows only after human approval (no-slop `references/dependencies.md`). Remove rows for unused tools during init only. Only the human changes `limit:`.

limit: 15

| Package | Type | Why | Approved |
| --- | --- | --- | --- |
| typescript | dev | language, typecheck | no-slop template |
| eslint | dev | lint | no-slop template |
| typescript-eslint | dev | lint for TypeScript | no-slop template |
| prettier | dev | formatting | no-slop template |
| dependency-cruiser | dev | boundaries between features and layers | no-slop template |
| vitest | dev | unit tests | no-slop template |
| vite | dev | build (web) | no-slop template |
| @playwright/test | dev | e2e smoke and app-driver (web) | no-slop template |
