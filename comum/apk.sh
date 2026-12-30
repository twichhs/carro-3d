#!/usr/bin/env bash
# Gera o APK do app em que foi chamado. Ex.: npm run apk -w financas
set -euo pipefail

ferramentas="$HOME/Android"
export JAVA_HOME="$ferramentas/jdk-21" ANDROID_HOME="$ferramentas/Sdk" PATH="$ferramentas/node-22/bin:$PATH"
unset ANDROID_SDK_ROOT # se existir e apontar para outro lugar, a compilação para
[ -d "$ANDROID_HOME" ] || { echo "Faltam as ferramentas do Android em $ferramentas" >&2; exit 1; }
[ -f "$HOME/chave-dos-apps/chave.properties" ] || { echo "Falta a chave de assinatura em $HOME/chave-dos-apps. Traga a cópia que você guardou: com outra chave o celular não aceita a atualização." >&2; exit 1; }

app="$(basename "$PWD")"
npx tsc --noEmit
npx vite build --logLevel warn
npx cap sync android
(cd android && ./gradlew --quiet assembleRelease)

mkdir -p ../apks
cp android/app/build/outputs/apk/release/app-release.apk "../apks/$app.apk"
echo
echo "APK pronto: $(cd ../apks && pwd)/$app.apk ($(du -h "../apks/$app.apk" | cut -f1))"
