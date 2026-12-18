# Changesets

For changes that should ship, run `pnpm exec changeset`, select `khie-wallet`,
and add a user-facing summary. CI collects changesets into one version pull
request against `dev`. Merge it to start the Android release workflow. After
the signed APK is published, promote the released commit to `master`; this
does not publish again. The private app is never published to npm.

The version PR updates both version fields, bumps the Android build number
once, and updates `CHANGELOG.md`. See [release signing](../docs/release-signing.md).
