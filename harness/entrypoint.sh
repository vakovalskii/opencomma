#!/bin/sh
set -e
# Базовый config.toml — только при первом старте, дальше он живёт в томе. Правила деструктивных команд — каждый старт.
[ -f "$CODEX_HOME/config.toml" ] || cp /opt/codex/config.toml "$CODEX_HOME/config.toml"
mkdir -p "$CODEX_HOME/rules" "$CODEX_HOME/skills"
cp /opt/codex/opencomma.rules "$CODEX_HOME/rules/opencomma.rules"
# Кто агент и где он: глобальные инструкции Codex, обновляются каждый старт.
cp /opt/codex/AGENTS.md "$CODEX_HOME/AGENTS.md"
cp -rn /opt/acp/skills/kb-* "$CODEX_HOME/skills/" 2>/dev/null || true
# ACP-мост (проактивные задачи и IDE) рядом с app-server (веб-чат). Ядро Codex CLI не меняем.
node /opt/acp/acp-bridge.mjs &
exec codex app-server --listen ws://0.0.0.0:4500 --ws-auth capability-token --ws-token-file /run/secrets/ws-token
