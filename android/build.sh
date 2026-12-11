#!/bin/sh
# Builds the APK without Gradle: aapt (resources) -> javac -> d8 -> zipalign -> apksigner.
# Needs: JDK 17, aapt, zipalign, android.jar (API 34), d8.jar and apksigner.jar.
# Env: ANDROID_JAR, LAMBDA_STUBS (core-lambda-stubs.jar from build-tools), D8_JAR, APKSIGNER_JAR, KEYSTORE, KS_PASS (KEY_ALIAS defaults to mahvareh).
set -e
cd "$(dirname "$0")"
OUT=build
rm -rf $OUT && mkdir -p $OUT/gen $OUT/classes $OUT/dex
aapt package -f -m -J $OUT/gen -M AndroidManifest.xml -S res -I "$ANDROID_JAR" -F $OUT/res.apk
javac -source 8 -target 8 -encoding UTF-8 -nowarn -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR:$LAMBDA_STUBS" \
  -d $OUT/classes $(find src $OUT/gen -name '*.java') 2>&1 | grep -v "bootstrap class path\|^1 warning\|^warning" || true
java -cp "$D8_JAR" com.android.tools.r8.D8 --release --min-api 24 --lib "$ANDROID_JAR" --output $OUT/dex $(find $OUT/classes -name '*.class')
cp $OUT/res.apk $OUT/unsigned.apk
(cd $OUT/dex && zip -q -j ../unsigned.apk classes.dex)
zipalign -f -p 4 $OUT/unsigned.apk $OUT/aligned.apk
java -jar "$APKSIGNER_JAR" sign --ks "$KEYSTORE" --ks-key-alias "${KEY_ALIAS:-mahvareh}" --ks-pass env:KS_PASS --key-pass env:KS_PASS \
  --out $OUT/mahvareh-online.apk $OUT/aligned.apk
java -jar "$APKSIGNER_JAR" verify --print-certs $OUT/mahvareh-online.apk | head -3
