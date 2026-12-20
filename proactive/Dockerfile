FROM node:22-bookworm-slim
WORKDIR /opt/proactive
RUN npm init -y >/dev/null && npm install ws@8 && npm cache clean --force
COPY proactive.mjs preamble.md builtin-jobs.json ./
USER node
ENV PROACTIVE_DATA=/data/proactive
CMD ["node", "proactive.mjs", "daemon"]
