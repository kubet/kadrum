#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SITE_ROOT="$(cd "$ROOT/.." && pwd)"
JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
SDK="${ANDROID_SDK_ROOT:-/opt/homebrew/share/android-commandlinetools}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
KADRUM_URL="${KADRUM_URL:-https://kadrum.dev/}"
OUT_APK="${OUT_APK:-$ROOT/build/kadrum.apk}"
KEYSTORE="${KADRUM_ANDROID_KEYSTORE:-$HOME/.android/debug.keystore}"
KEY_ALIAS="${KADRUM_ANDROID_KEY_ALIAS:-androiddebugkey}"
KEYSTORE_PASS="${KADRUM_ANDROID_KEYSTORE_PASS:-android}"
KEY_PASS="${KADRUM_ANDROID_KEY_PASS:-$KEYSTORE_PASS}"
BUILD="$ROOT/build"

export PATH="$JAVA_HOME/bin:$BT:$PATH"

rm -rf "$BUILD"
mkdir -p "$BUILD/res" "$BUILD/gen/dev/kadrum/app" "$BUILD/obj" "$BUILD/dex" "$(dirname "$OUT_APK")" "$ROOT/res/mipmap-xxxhdpi" "$ROOT/res/drawable-xhdpi"

cp "$SITE_ROOT/packages/directory/src/brand/icon-192.png" "$ROOT/res/mipmap-xxxhdpi/ic_launcher.png"

# Generate local debug keystore automatically if using default dev keystore
mkdir -p "$(dirname "$KEYSTORE")"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v -keystore "$KEYSTORE" -storepass "$KEYSTORE_PASS" \
    -keypass "$KEY_PASS" -alias "$KEY_ALIAS" -keyalg RSA -keysize 2048 \
    -validity 10000 -dname "CN=Kadrum, O=Kadrum, C=US"
fi

cat > "$BUILD/gen/dev/kadrum/app/BuildConfig.java" <<EOF
package dev.kadrum.app;
public final class BuildConfig {
    public static final String KADRUM_URL = "$KADRUM_URL";
}
EOF

aapt2 compile --dir "$ROOT/res" -o "$BUILD/res.zip"

aapt2 link -o "$BUILD/unaligned.apk" \
  -I "$PLATFORM" \
  --manifest "$ROOT/AndroidManifest.xml" \
  --java "$BUILD/gen" \
  -R "$BUILD/res.zip" \
  --auto-add-overlay

javac --release 11 -classpath "$PLATFORM" -d "$BUILD/obj" \
  "$ROOT/src/dev/kadrum/app/MainActivity.java" \
  "$BUILD/gen/dev/kadrum/app/BuildConfig.java" \
  "$BUILD/gen/dev/kadrum/app/R.java"

"$BT/d8" --min-api 24 --lib "$PLATFORM" --output "$BUILD/dex" \
  $(find "$BUILD/obj" -name '*.class')

(cd "$BUILD/dex" && zip -q -u "$BUILD/unaligned.apk" classes.dex)

zipalign -f 4 "$BUILD/unaligned.apk" "$BUILD/aligned.apk"
"$BT/apksigner" sign \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEYSTORE_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --out "$OUT_APK" \
  "$BUILD/aligned.apk"

"$BT/apksigner" verify --verbose "$OUT_APK"
ls -lh "$OUT_APK"
