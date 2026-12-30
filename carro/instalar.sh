#!/usr/bin/env bash
# Instala o APK do carro no celular ligado pelo cabo USB. Uso: npm run carro-instalar
#
# É o plano B. O caminho normal é só no celular: instalar o APK e, no app, tocar em Mais > Usar no carro > Reinstalar.
#
# São duas partes. A primeira instala direto, e o app já funciona no celular. A segunda instala de novo por cima, pela
# tela de instalação do celular, declarando a Play Store como origem: o Android Auto só mostra apps registrados assim.
# Samsung costuma ignorar essa declaração quando ela vem pelo cabo; outras marcas costumam aceitar só assim.
# Nada do que está guardado no app se perde.
set -euo pipefail

adb="$HOME/Android/Sdk/platform-tools/adb"
apk="$(cd "$(dirname "$0")/.." && pwd)/apks/carro.apk"
app="app.fmaker.carro"
[ -x "$adb" ] || { echo "Faltam as ferramentas do Android em $HOME/Android" >&2; exit 1; }
[ -f "$apk" ] || { echo "Ainda não há APK. Gere com: npm run carro-apk" >&2; exit 1; }

"$adb" start-server 2>/dev/null
ligados="$("$adb" devices | tail -n +2 | grep -v '^$' || true)"
if [ -z "$ligados" ]; then
  cat >&2 <<'AJUDA'
Nenhum celular encontrado pelo cabo. Confira:
  1. Configurações > Sobre o telefone > Informações do software: toque 7 vezes em "Número de compilação".
  2. Configurações > Opções do desenvolvedor: ligue "Depuração USB".
  3. Se a opção não ligar: Configurações > Segurança e privacidade > Bloqueador automático: desligue.
  4. Ligue o cabo e rode este comando de novo.
AJUDA
  exit 1
fi
if echo "$ligados" | grep -q unauthorized; then
  echo 'O celular está perguntando se pode confiar neste computador. Toque em "Permitir" e rode de novo.' >&2
  exit 1
fi
if echo "$ligados" | grep -qE "no permissions|offline"; then
  cat >&2 <<'AJUDA'
O computador vê o celular, mas ainda não consegue falar com ele.
  1. No celular, puxe a barra de notificações, toque no aviso do USB e escolha "Transferir arquivos / Android Auto".
  2. Tire o cabo, ponha de novo e rode este comando outra vez.
AJUDA
  exit 1
fi
if [ "$(echo "$ligados" | wc -l)" -gt 1 ] && [ -z "${ANDROID_SERIAL:-}" ]; then
  echo "Há mais de um aparelho ligado. Deixe só o celular e rode de novo." >&2
  exit 1
fi

registro() { "$adb" shell dumpsys package "$app" | grep -oE "$1=.*" | head -1 | cut -d= -f2- | tr -d '\r'; }

echo "1 de 2: instalando no celular..."
"$adb" install -r "$apk" >/dev/null || {
  echo "O celular recusou a instalação. O motivo está na linha acima." >&2
  exit 1
}
antes="$(registro lastUpdateTime || true)"

echo "2 de 2: preparando para o Android Auto..."
nome="carro-3d.apk"
"$adb" push -q "$apk" "/sdcard/Download/$nome" >/dev/null
trap '"$adb" shell rm -f "/sdcard/Download/$nome" || true' EXIT
id=""
for _ in 1 2 3 4 5 6; do
  id="$("$adb" shell "content query --uri content://media/external/file --projection _id --where \"_display_name='$nome'\"" | grep -oE '_id=[0-9]+' | tail -1 | cut -d= -f2 || true)"
  [ -n "$id" ] && break
  sleep 1
done
[ -n "$id" ] || { echo "O celular não mostrou o arquivo copiado. Tente de novo." >&2; exit 1; }

# sem o "clear-task", a pergunta não aparece quando a janela "App instalado" da vez anterior ficou aberta
"$adb" shell am start --activity-clear-task -a android.intent.action.INSTALL_PACKAGE -d "content://media/external/file/$id" -t application/vnd.android.package-archive \
  --grant-read-uri-permission --es android.intent.extra.INSTALLER_PACKAGE_NAME com.android.vending \
  --ez android.intent.extra.NOT_UNKNOWN_SOURCE true >/dev/null

echo 'Agora, no celular desbloqueado, toque em "Atualizar". Se o Play Protect quiser verificar o app antes, pode deixar.'
for _ in $(seq 90); do
  agora="$(registro lastUpdateTime || true)"
  if [ -n "$agora" ] && [ "$agora" != "$antes" ]; then
    if [ "$(registro installerPackageName)" = com.android.vending ] && [[ "$(registro initiatingPackageName)" == *.packageinstaller ]]; then
      echo 'Pronto. No app, abra "Mais" e depois "Usar no carro" para liberar o que falta.'
      exit 0
    fi
    echo 'O app está instalado, mas este celular ignorou a origem pelo cabo. Em Samsung é o esperado: no app, toque em Mais > Usar no carro > Reinstalar.' >&2
    exit 1
  fi
  sleep 2
done
cat >&2 <<'AJUDA'
Não vi a segunda parte terminar. O app já está no celular e funciona nele; só não deve aparecer no Android Auto.
Se o celular recusou:
  - "desenvolvedor não verificado": libere nas Opções do desenvolvedor (o Android faz esperar 24 horas, uma vez só).
  - "Bloqueador automático": desligue em Configurações > Segurança e privacidade.
Depois rode este comando de novo.
AJUDA
exit 1
