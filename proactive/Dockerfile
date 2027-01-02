FROM node:22-bookworm-slim
WORKDIR /opt/proactive
RUN npm init -y >/dev/null && npm install ws@^8.23.4 && npm cache clean --force
COPY proactive.mjs notify.mjs telegram.mjs calendar.mjs preamble.md builtin-jobs.json ./
# Именованный том берёт владельца из образа: без этого node не может писать в /data/proactive.
RUN mkdir -p /data/proactive && chown -R node:node /data
USER node
ENV PROACTIVE_DATA=/data/proactive
CMD ["node", "proactive.mjs", "daemon"]
