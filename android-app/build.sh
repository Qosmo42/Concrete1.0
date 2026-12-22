#!/usr/bin/env bash
# Builds android-app/build/TocaLaTecla.apk with the plain Android SDK tools (no Gradle).
# Needs: Android SDK (platform + build-tools) and a JDK. Paths can be overridden with env vars.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=..
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
BT=${BUILD_TOOLS:-$SDK/build-tools/36.0.0}
JAR=${ANDROID_JAR:-$SDK/platforms/android-36/android.jar}
export JAVA_HOME=${JAVA_HOME:-/snap/android-studio/current/jbr}
export PATH="$JAVA_HOME/bin:$PATH"
VERSION_CODE=${VERSION_CODE:-$(( $(date +%s) / 60 ))}  # minutes since 1970: always increases
VERSION_NAME=${VERSION_NAME:-1.0.$VERSION_CODE}
KS=emipiano.keystore
PROPS=keystore.properties

# Signing key: created once, kept out of git. Keep a backup: updates must be signed with the same key.
# A new key makes an APK that cannot update the installed app, so it is only made when asked.
if [ ! -f "$KS" ]; then
  if [ -z "${NEW_KEY:-}" ]; then
    echo "No signing key in android-app/ ($KS + $PROPS). Copy the backup here." >&2
    echo "Only for a brand-new app (old installs cannot update): NEW_KEY=1 $0" >&2
    exit 1
  fi
  PW=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)
  keytool -genkeypair -keystore "$KS" -alias emipiano -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Toca la tecla" -storepass "$PW" -keypass "$PW" >/dev/null
  printf 'storePassword=%s\n' "$PW" > "$PROPS"
  chmod 600 "$KS" "$PROPS"
fi
PW=$(sed -n 's/^storePassword=//p' "$PROPS")

rm -rf build && mkdir -p build/classes build/gen build/assets/www
# Web app (same files as GitHub Pages, without tests and reference material)
cp -r "$ROOT"/index.html "$ROOT"/manifest.webmanifest "$ROOT"/css "$ROOT"/js "$ROOT"/data "$ROOT"/icons build/assets/www/

"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/base.apk -I "$JAR" --manifest AndroidManifest.xml -A build/assets build/res.zip \
  --java build/gen --min-sdk-version 24 --target-sdk-version 35 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME"

javac --release 17 -Xlint:-options -classpath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output build $(find build/classes -name '*.class')

cp build/base.apk build/unsigned.apk
(cd build && zip -q unsigned.apk classes.dex)
"$BT/zipalign" -p -f 4 build/unsigned.apk build/aligned.apk
"$BT/apksigner" sign --ks "$KS" --ks-pass "pass:$PW" --out build/TocaLaTecla.apk build/aligned.apk
"$BT/apksigner" verify build/TocaLaTecla.apk
echo "OK: android-app/build/TocaLaTecla.apk (version $VERSION_NAME, code $VERSION_CODE)"
