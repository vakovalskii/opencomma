# Харнесс OpenComma: Codex CLI без изменений + свой ACP-шлюз поверх codex app-server.
FROM node:22-bookworm-slim

ARG CODEX_VERSION=0.179.0

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ripgrep curl ca-certificates python3 jq less procps \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g @openai/codex@${CODEX_VERSION} \
 && npm cache clean --force \
 && userdel -r node \
 && useradd -m -u 1000 -s /bin/bash codex \
 && mkdir -p /workspace /home/codex/.codex /opt/acp \
 && chown -R codex:codex /workspace /home/codex

# Презентации и документы: просмотр в чате (file-preview) и сборка PPTX агентом (python-pptx).
# Symbola вместо цветных эмодзи: цветной шрифт LibreOffice 7.4 теряет при экспорте в PDF.
RUN --mount=type=tmpfs,target=/var/lib/apt/lists apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-impress-nogui libreoffice-writer-nogui poppler-utils python3-pil python3-lxml python3-pip \
      fonts-dejavu-core fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-symbola \
 && apt-get clean \
 && pip install --no-cache-dir --break-system-packages python-pptx==1.0.2

COPY acp-bridge.mjs /opt/acp/acp-bridge.mjs
COPY skills /opt/acp/skills
# OntoShip (MIT, github.com/vakovalskii/ontoship @ 4de82b8): gitmark и kb-curate вендорены, CLI ontoship поверх них.
RUN chmod +x /opt/acp/skills/ontoship/ontoship.py /opt/acp/skills/kb-search/gitmark.py \
 && ln -s /opt/acp/skills/ontoship/ontoship.py /usr/local/bin/ontoship \
 && ln -s /opt/acp/skills/kb-search/gitmark.py /usr/local/bin/gitmark
ENV ONTOSHIP_ROOT=/workspace/me
COPY importers /opt/opencomma/importers
COPY --chmod=755 file-preview.py /usr/local/bin/file-preview
COPY --chmod=755 acquaint.mjs /usr/local/bin/acquaint
COPY config.toml opencomma.rules AGENTS.md /opt/codex/
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
# ESM не смотрит в NODE_PATH: ws для моста ставим рядом с ним.
RUN cd /opt/acp && npm init -y >/dev/null && npm install --no-audit --no-fund ws@^8.23.4 && npm cache clean --force
ENV CODEX_HOME=/home/codex/.codex
USER codex
WORKDIR /workspace
EXPOSE 4500 4600
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
