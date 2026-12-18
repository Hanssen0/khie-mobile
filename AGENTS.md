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
