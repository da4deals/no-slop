# post-deploy (loop 2)

Load when: deploying, verifying a deploy, adding a feature flag, or handling a production bug, alert or outage.

## Gate (all must hold before an agent acts on production)
- [ ] `src/platform/logger` emits structured JSON logs with `feature` and `flow` fields named as in `docs/feature-map.md`
- [ ] `src/platform/flags` wraps feature flags; every flag has an owner and a removal date in the feature's `FEATURE.md`
- [ ] The owner has authorized specific read-only `@deploy-safe` cases. Obtain the expected build ID independently from the deployment record. The target exposes it in `<meta name="build-id">`.
- [ ] the human has written the allowed production actions into `docs/decisions/` (default: flag-off only)

If any item fails, report the gaps and do not act on production. Design approval is not production authorization.

## After every deploy
1. Run only authorized cases with `node tools/app-driver/app-driver.mjs flow <feature:id> --url <deploy> --build <id>`. Keep writes, payments, notifications and destructive operations in isolated test environments. If the build, origin or permission is uncertain, stop and report the gap. Save screenshots and console errors.
2. Read the logs and error metrics for the features the deploy touched, from deploy time onward. Compare them with the same window before the deploy.
3. If both are clean, report it with evidence. If either regressed, follow Incident.

## Incident
1. Contain: if the change is behind a flag and flag-off is approved, turn the flag off and report it. Anything else (rollback, data fix) goes to the human with evidence.
2. Reproduce: write a failing test or app-driver flow that shows the bug.
3. Fix it in a `fix` PR that includes the regression test.
4. Record what prevents recurrence (`enforcement.md` → Correction). Open a separate check change if the regression test leaves a recurring, reliably detectable pattern uncovered.
5. Record it: copy `docs/incidents/000-template.md` to the next free number and fill in every field.
