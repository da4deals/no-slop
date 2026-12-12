# security

Load when: touching secrets, env, auth, permissions, payments, migrations, or user input; running a security audit.

- Secrets go only in `.env` (gitignored) or the deploy secret store. Keep `.env.example` current with names only. Never put a secret in code, logs, tests or fixtures.
- Read env only through `src/platform/env`, which validates it.
- Validate input at the boundary (platform/ or the request handler) into typed values. String-built SQL, `eval`, `new Function` and `dangerouslySetInnerHTML` are banned.
- Check permissions on the server. A UI-only check is not a check.
- Auth, sessions, crypto, hashing and sanitization come only from approved packages (`references/dependencies.md`).
- Changes to auth, payments, permissions or migrations always need human review.
- Security audit: reproduce each finding with a test or script before fixing it. A finding you cannot reproduce goes under `unverified` and is not fixed.
