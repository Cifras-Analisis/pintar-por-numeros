#!/usr/bin/env bash
# build.sh — builds the Android app (APK) of "Pintar por números / Paint by numbers" with the Android SDK
# command-line tools only (aapt2, javac, d8, zipalign, apksigner): no Gradle, no libraries, no downloads.
#
# Needs: JDK 17, an Android SDK with "platforms;android-35" and "build-tools;35.0.0", and the offline page
# (run `python build.py` first). The GitHub Actions workflow .github/workflows/android.yml runs this script.
#
# Usage:
#   KEYSTORE=key.jks KS_PASS=... [KEY_ALIAS=ppn] [VERSION_CODE=1] [VERSION_NAME=1.0.1] android/build.sh [--debug]
# Output: android/build/pintar-por-numeros.apk
set -euo pipefail
cd "$(dirname "$0")/.."

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?set ANDROID_HOME to the Android SDK}}"
API=35
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-$API/android.jar"
OUT=android/build
VC="${VERSION_CODE:-1}"
VN="${VERSION_NAME:-1.0.$VC}"
DEBUG=()
if [ "${1:-}" = "--debug" ]; then DEBUG=(--debug-mode); fi
: "${KEYSTORE:?set KEYSTORE to the signing key store}" "${KS_PASS:?set KS_PASS}"

test -f pintar-por-numeros.html || { echo "pintar-por-numeros.html not found: run python build.py first" >&2; exit 1; }
rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex" "$OUT/assets"
cp pintar-por-numeros.html "$OUT/assets/index.html"

# resources + manifest -> base APK (and R.java)
"$BT/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest android/AndroidManifest.xml -A "$OUT/assets" \
  --java "$OUT/gen" --min-sdk-version 24 --target-sdk-version "$API" \
  --version-code "$VC" --version-name "$VN" "${DEBUG[@]}" "$OUT/res.zip"

# Java -> classes -> dex
find android/src "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
javac -source 1.8 -target 1.8 -bootclasspath "$JAR" -encoding UTF-8 -Xlint:-options -d "$OUT/classes" @"$OUT/sources.txt"
# shellcheck disable=SC2046
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

# add the code, align and sign
cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex" && zip -q -X -D ../unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KS_PASS --ks-key-alias "${KEY_ALIAS:-ppn}" --key-pass env:KS_PASS \
  --out "$OUT/pintar-por-numeros.apk" "$OUT/aligned.apk"

# checks
"$BT/apksigner" verify --verbose --print-certs "$OUT/pintar-por-numeros.apk"
"$BT/aapt2" dump badging "$OUT/pintar-por-numeros.apk" | grep -E "^(package|sdkVersion|targetSdkVersion|uses-permission|application-label|launchable-activity)" || true
if "$BT/aapt2" dump badging "$OUT/pintar-por-numeros.apk" | grep -q "uses-permission"; then
  echo "the APK must not request any permission" >&2; exit 1
fi
unzip -l "$OUT/pintar-por-numeros.apk" | grep -q "assets/index.html" || { echo "page missing from the APK" >&2; exit 1; }
ls -l "$OUT/pintar-por-numeros.apk"
