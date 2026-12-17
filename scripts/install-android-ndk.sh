#!/usr/bin/env bash
set -euo pipefail

# Expo inherits the React Native version catalog's NDK pin.
ndk_version="$(sed -nE 's/^ndkVersion[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/p' node_modules/react-native/gradle/libs.versions.toml)"
if [[ ! "$ndk_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error::Could not read the React Native NDK version"
  exit 1
fi
ndk_path="${ANDROID_HOME:?}/ndk/$ndk_version"
is_installed() {
  [[ -x "$1/toolchains/llvm/prebuilt/linux-x86_64/bin/clang" ]] &&
    [[ -r "$1/source.properties" ]] &&
    [[ "$(sed -nE 's/^Pkg\.Revision[[:space:]]*=[[:space:]]*([^[:space:]]+)[[:space:]]*$/\1/p' "$1/source.properties")" == "$ndk_version" ]]
}
if is_installed "$ndk_path"; then exit 0; fi

# The runner provisions the SDK manager here, not necessarily on PATH.
sdkmanager="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
if [[ ! -x "$sdkmanager" || ! -f "$sdkmanager" ]]; then
  echo "::error::Android SDK manager not found or not executable at $sdkmanager"
  exit 1
fi

# A fresh SDK root for every attempt avoids reusing incomplete downloads.
staging="$(mktemp -d "$ANDROID_HOME/.khie-ndk.XXXXXX")"
trap 'rm -rf -- "$staging"' EXIT
for attempt in 1 2 3; do
  sdk="$staging/$attempt"
  mkdir -p "$sdk/user"
  cp -R "$ANDROID_HOME/licenses" "$sdk/"
  if ANDROID_USER_HOME="$sdk/user" timeout 5m /bin/sh "$sdkmanager" --sdk_root="$sdk" --install "ndk;$ndk_version" &&
      is_installed "$sdk/ndk/$ndk_version"; then
    mkdir -p "$ANDROID_HOME/ndk"
    if [[ -e "$ndk_path" || -L "$ndk_path" ]]; then
      mv -- "$ndk_path" "$staging/incomplete-ndk"
    fi
    mv -- "$sdk/ndk/$ndk_version" "$ndk_path"
    exit 0
  fi
  echo "::warning::Android NDK installation attempt $attempt failed"
  rm -rf -- "$sdk"
  if (( attempt < 3 )); then sleep "$((attempt * 5))"; fi
done
echo "::error::Could not install Android NDK $ndk_version"
exit 1
