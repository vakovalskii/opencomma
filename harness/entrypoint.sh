#!/bin/sh
set -e
# Базовый config.toml — только при первом старте, дальше он живёт в томе. Правила деструктивных команд — каждый старт.
[ -f "$CODEX_HOME/config.toml" ] || cp /opt/codex/config.toml "$CODEX_HOME/config.toml"
# Shell агента получает урезанное окружение (inherit = "core"): прокси, адрес браузера и папку базы знаний передаём явно.
# Строку обновляем каждый старт: в томе лежит config.toml от первого запуска.
sed -i "s|^set = { HTTPS_PROXY.*|set = { HTTPS_PROXY = \"$HTTPS_PROXY\", HTTP_PROXY = \"$HTTP_PROXY\", NO_PROXY = \"$NO_PROXY\", CDP_URL = \"$CDP_URL\", ONTOSHIP_ROOT = \"$ONTOSHIP_ROOT\" }|" "$CODEX_HOME/config.toml"
mkdir -p "$CODEX_HOME/rules" "$CODEX_HOME/skills"
cp /opt/codex/opencomma.rules "$CODEX_HOME/rules/opencomma.rules"
# Кто агент и где он: глобальные инструкции Codex, обновляются каждый старт.
cp /opt/codex/AGENTS.md "$CODEX_HOME/AGENTS.md"
# Скиллы памяти (ontoship, kb-search, kb-curate) обновляются с образом каждый старт.
for s in /opt/acp/skills/kb-* /opt/acp/skills/ontoship; do
  mkdir -p "$CODEX_HOME/skills/${s##*/}" && cp -r "$s/." "$CODEX_HOME/skills/${s##*/}/"
done
# ACP-мост (проактивные задачи и IDE) рядом с app-server (веб-чат). Ядро Codex CLI не меняем.
node /opt/acp/acp-bridge.mjs &
exec codex app-server --listen ws://0.0.0.0:4500 --ws-auth capability-token --ws-token-file /run/secrets/ws-token
