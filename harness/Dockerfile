# Харнесс OpenComma: Codex CLI без изменений + адаптер ACP (codex-acp) + WS-мост.
FROM node:22-bookworm-slim

ARG CODEX_VERSION=0.179.0
ARG CODEX_ACP_VERSION=0.16.0

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ripgrep curl ca-certificates python3 jq less procps \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g @openai/codex@${CODEX_VERSION} @zed-industries/codex-acp@${CODEX_ACP_VERSION} \
 && npm cache clean --force \
 && userdel -r node \
 && useradd -m -u 1000 -s /bin/bash codex \
 && mkdir -p /workspace /home/codex/.codex /opt/acp \
 && chown -R codex:codex /workspace /home/codex

COPY acp-bridge.mjs /opt/acp/acp-bridge.mjs
COPY skills /opt/acp/skills
COPY importers /opt/opencomma/importers
COPY config.toml opencomma.rules /opt/codex/
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
# ESM не смотрит в NODE_PATH: ws для моста ставим рядом с ним.
RUN cd /opt/acp && npm init -y >/dev/null && npm install --no-audit --no-fund ws@8 && npm cache clean --force
ENV CODEX_HOME=/home/codex/.codex
USER codex
WORKDIR /workspace
EXPOSE 4500 4600
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
