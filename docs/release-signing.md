# Android release signing

GitHub Release APKs use the Android package `com.hanssen0.khiemobile` and are
signed by a dedicated PKCS#12 release key. The key is an update identity: keep
it for the lifetime of this package name. Losing it prevents direct APK updates;
leaking it lets an attacker create an APK that Android accepts as an update.

## Generate the key offline

Generate the key on an offline or otherwise trusted machine. Do not place the
keystore in this repository, a shell history, or a shared cloud folder.

```sh
umask 077
mkdir -p "$HOME/khie-signing"
keytool -genkeypair -v \
  -keystore "$HOME/khie-signing/khie-mobile-release.p12" \
  -storetype PKCS12 \
  -alias khie-mobile-release \
  -keyalg RSA -keysize 4096 -sigalg SHA256withRSA \
  -validity 10950
```

Use a randomly generated, unique password when `keytool` prompts. PKCS#12 uses
the keystore password for the key as well. The alias is fixed as
`khie-mobile-release`. Confirm the key and record its public SHA-256 certificate
fingerprint:

```sh
keytool -list -v -storetype PKCS12 \
  -keystore "$HOME/khie-signing/khie-mobile-release.p12" \
  -alias khie-mobile-release
```

Make two offline encrypted backups of the `.p12` file, stored separately from
the password. Retain the fingerprint and alias in the project records; neither
is secret.

## GitHub Actions encryption and secrets

The PKCS#12 file encrypts the private key using its password. For CI, its binary
contents are base64-encoded and stored as a GitHub **environment secret**;
base64 is transport encoding, not another layer of encryption. GitHub encrypts
the secret at rest and only exposes it after environment approval. The workflow
decodes it into the ephemeral runner temp directory, uses it for Gradle signing,
verifies the produced APK certificate, then removes the temporary file.

Create an environment named `production-android-release` and add these secrets:

| Secret | Value |
| --- | --- |
| `KHIE_ANDROID_RELEASE_KEYSTORE_BASE64` | One-line base64 form of `khie-mobile-release.p12` |
| `KHIE_ANDROID_RELEASE_PASSWORD` | PKCS#12 password |

On GNU/Linux, set the binary secret without writing its base64 form to disk:

```sh
base64 -w 0 < "$HOME/khie-signing/khie-mobile-release.p12" \
  | gh secret set --env production-android-release KHIE_ANDROID_RELEASE_KEYSTORE_BASE64
```

Use `gh secret set --env production-android-release KHIE_ANDROID_RELEASE_PASSWORD`
to enter the password interactively. Never use repository-wide secrets for this
signing material.

## Approval policy

Configure `production-android-release` in GitHub Settings → Environments:

1. Restrict deployments to the `dev` branch. When migrating from the old
   workflow, replace the `master` rule with an exact `dev` branch rule.
2. Require approval before deployment. With a second trusted maintainer, require
   that person; while this is a one-person project, require the repository owner
   and leave self-review enabled so each release remains an explicit decision.
3. Keep signing secrets only on this environment, not as repository secrets.
4. Protect `dev`: require pull requests and passing CI, and limit who can
   change workflow files.

The workflow runs on `dev` pushes and normally selects only the exact merge
commit of the Changesets version PR. It first verifies that source without
signing secrets. The signing job then waits for approval before it receives the signing
key. Check the commit, release version and workflow before approval.

## Verification

The workflow fails if release credentials are unavailable or if the universal
APK does not carry the expected certificate. Each GitHub Release includes both
APK checksums and `<version>.certificate.sha256`, and its description publishes
the signing certificate fingerprint.

The former development APK uses a different debug certificate. It cannot update
to this release identity. Before uninstalling it, users must back up their
mnemonic; uninstalling clears the app's local wallet data.

## Release procedure

1. Include a Changeset for each app change that should ship. The workflow on
   `dev` opens the version PR and updates the app version, Android build number,
   and changelog.
2. Merge the generated version PR on its own. Wait until its signed APK and
   checksums appear in GitHub Releases before merging anything else into `dev`.
3. Promote the released commit to `master`. This does not publish again.

If a release fails before creating the tag, rerun the failed job on the
original eligible `dev` run. If the tag or a draft already exists, inspect and finish that
release manually; the workflow never reuses or overwrites either. The version
workflow does not publish to npm. GitHub Actions must be allowed to create PRs;
its version PR may require approval before CI starts.
