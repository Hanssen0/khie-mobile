# Khie contributor guidance

## Changesets

Before committing changes that should ship in an Android release, add a
changeset with `pnpm exec changeset`. Select `khie-wallet`, choose the
appropriate SemVer bump, and write a short user-facing summary. Include the
changeset with the relevant change; a PR's related commits do not each need
a separate changeset.

Changes that affect the shipped app, including user-visible fixes and runtime
dependency changes, generally need one. Documentation, tests, CI-only changes,
and refactors that don't affect the shipped app usually don't. Don't bump
release versions by hand; the Changesets version PR updates the package and
Expo versions, the Android build number, and the changelog together.

## Reviewed Dependabot updates

Only the designated review bot may post a new, exact
`/dependabot-merge <full-head-sha>` comment. Before authorizing, complete
independent reviews on that head and resolve all actionable findings.

- Inspect the entire diff. Confirm only stable, compatible npm patch or minor
  bumps, including resolved lockfile versions. Exclude 0.0.x and pre-1.0
  minor bumps. Check scripts, file modes, transitive changes and runtime
  impact. Keep anything needing a Changeset or further investigation manual.
- Check the latest PR runs for each workflow listed in the merge workflow.
  Match the PR number, current dev SHA and head SHA in the run names. Verify
  that all required jobs actually ran and passed, including both APK
  architectures. Check partial reruns. Missing, skipped, cancelled, pending,
  failed or ambiguous required jobs block authorization even on a green run.

Automation checks the signed Dependabot commit, root manifest and lockfile
paths, and overall workflow results. It relies on reviewers for the content
and individual jobs. After a CI rerun, verify again and post a fresh command.
If dev or the head moves, wait for Dependabot to update, review again and
require fresh CI. Never bypass protection.

The built-in token advances dev directly to the reviewed child without
force, a merge commit or downstream push CI. GitHub cannot atomically check
the PR and CI alongside the ref write.
