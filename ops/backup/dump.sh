#!/bin/bash
# Резервная копия OpenComma на сервере, от root. Настройки: /etc/opencomma-backup.conf, как развернуть: docs/ops/backup.md
#   dump.sh make          собрать и зашифровать копию
#   dump.sh ssh           вход по ключу забирающей машины (command= в authorized_keys): умеет только fetch и ok
#   dump.sh check         копия давно не доезжала — сообщить владельцу
set -euo pipefail
umask 077
DIR=/var/backups/opencomma
PROJECT=opencomma
REPO=/home/opencomma/opencomma
PUBKEY=/etc/opencomma-backup.pub.asc
MAX_AGE_HOURS=36
ALERT_CONTAINER=
EXTRA=()
if [ -f /etc/opencomma-backup.conf ]; then . /etc/opencomma-backup.conf; fi
VOLUMES=/var/lib/docker/volumes
HERE=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
mkdir -p "$DIR"

make() {
  exec 9>"$DIR/lock"
  flock -w 600 9
  STAGE=$(mktemp -d "$DIR/stage.XXXXXX")
  trap 'find "$STAGE" -delete' EXIT
  local vols=() files=() v f
  for v in "$VOLUMES/${PROJECT}"_{harness-home,workspace,proactive,browser}-* "$VOLUMES/${PROJECT}_web-data"; do
    if [ -d "$v/_data" ]; then vols+=("${v#"$VOLUMES"/}/_data"); fi
  done
  mkdir "$STAGE/sqlite"
  ( cd "$VOLUMES" && python3 "$HERE/sqlite_copy.py" "$STAGE/sqlite" "${vols[@]}" )
  git -c safe.directory='*' -C "$REPO" rev-parse HEAD > "$STAGE/commit"
  docker ps --format '{{.Names}} {{.Image}} {{.Status}}' > "$STAGE/containers"
  for f in "$REPO"/secrets "$REPO"/.env "$REPO"/docker-compose.yml "$REPO"/docker-compose.override.yml "$REPO"/users/*.yml "${EXTRA[@]}"; do
    if [ -e "$f" ]; then files+=("${f#/}"); fi
  done
  # tar: код 1 — файл менялся во время чтения, для живых томов это норма.
  { tar --zstd -cf - --warning=no-file-changed --warning=no-file-removed --exclude='./sqlite/.try' \
      --exclude='*/_data/.tmp' --exclude='*/_data/.cache' --exclude='*/_data/plugins/cache' --exclude='*.sock' --exclude='*/.XDG' \
      --exclude='*/chromium/component_crx_cache' --exclude='*/chromium/WasmTtsEngine' --exclude='*/chromium/OnDeviceHeadSuggestModel' \
      --exclude='*/chromium/CertificateRevocation' --exclude='*/Cache' --exclude='*/Code Cache' --exclude='*/GPUCache' \
      -C "$STAGE" . -C "$VOLUMES" "${vols[@]}" -C / "${files[@]}" || [ $? -eq 1 ]; } \
    | gpg --batch --yes --quiet --trust-model always --recipient-file "$PUBKEY" --encrypt -o "$DIR/new.gpg"
  sha256sum "$DIR/new.gpg" | cut -d' ' -f1 > "$DIR/new.sha"
  mv "$DIR/new.gpg" "$DIR/latest.tar.zst.gpg"
  mv "$DIR/new.sha" "$DIR/latest.sha256"
}

line() { echo "$(cat "$DIR/latest.sha256") $(stat -c %s "$DIR/latest.tar.zst.gpg")"; }

case "${1:-}" in
  make) make; line ;;
  ssh)
    case "${SSH_ORIGINAL_COMMAND:-}" in
      # Первая строка — сумма и размер, дальше сам файл.
      fetch) make >&2; line; cat "$DIR/latest.tar.zst.gpg" ;;
      "ok $(cat "$DIR/latest.sha256" 2>/dev/null || echo -)") date +%s > "$DIR/last-ok"; echo ok ;;
      *) echo "можно только fetch и ok <sha256>" >&2; exit 1 ;;
    esac ;;
  check)
    last=$(cat "$DIR/last-ok" 2>/dev/null || echo 0)
    hours=$(( ($(date +%s) - last) / 3600 ))
    if [ "$hours" -le "$MAX_AGE_HOURS" ]; then echo "копия доехала $hours ч назад"; exit 0; fi
    echo "резервная копия не доезжала больше $MAX_AGE_HOURS ч"
    if [ -n "$ALERT_CONTAINER" ]; then
      docker exec "$ALERT_CONTAINER" node --input-type=module -e \
        "const m = await import('/opt/proactive/notify.mjs'); await m.notify('OpenComma · резервная копия', 'Копия не доезжала до хранилища больше $MAX_AGE_HOURS часов. Проверь машину, которая её забирает.')"
    fi ;;
  *) sed -n '2,5p' "$0"; exit 2 ;;
esac
