---
node_type: service
title: web — the web UI
description: "Next.js + assistant-ui: chat panes, statusline, settings; server.ts holds the WS bridge to harnesses; supervisor.sh builds and switches versions."
service: web
status: active
updated: 2027-01-01
links:
  documents: [../../../web]
  relates_to: [../../reference/architecture.md, ../../ops/deploy.md, ../../reference/proactive.md]
---

# web — the web UI

| file | what |
|---|---|
| `web/server.ts` | HTTP + `/ws/codex`: checks the cookie session and Origin; the user's token is added server-side |
| `web/components/chat.tsx` | workspace: connection, sidebar, 1/2/4 layout, drag and drop, borders, files |
| `web/components/pane.tsx` | a single pane: thread, turns, editing, model, composer, statusline |
| `web/components/sections.tsx` | sidebar sections: background jobs, memory, browser, connections, proxy |
| `web/components/local-file.tsx` | links to files in the agent's container (`sandbox:/workspace/…`, `/workspace/…`): viewer and download |
| `web/lib/jobs.ts` | job names and cron in human words |
| `web/components/notifications.tsx` | the “News and reports” feed and the bell: job results and proposals, see [proactive.md](../../reference/proactive.md) |
| `web/lib/messages.ts` | harness events → messages and tool cards |
| `web/components/settings.tsx` | account, NeuralDeep, Codex, proxy, password (images — in progress) |
| `web/lib/proxy.ts` | gost API (admin only), outbound requests through egress |
| `web/tools/` | registry of Paddock tools (CLI + skill); the web UI installs them into the harness, see `web/tools/README.md` |
| `web/lib/turn-meta.ts` | `turn_meta` table in `/data/auth.db`: model, TTFT, tok/s, last usage of a turn |
| `web/supervisor.sh` | builds next to the old version, switches only when `/login` is alive, rolls back |

## Sending while the agent works (steering)

A message sent during a turn goes to `turn/steer` with a `clientUserMessageId` starting with `steer-`. It lives inside the answer
as a part of kind `steer`, because there is still one turn. It is "queued" until Codex echoes it back as a `userMessage`.
If the turn ends before Codex reads it, or Codex refuses (`/compact` and `/review` cannot be steered), the text returns to the input;
if the turn had already ended, it goes as a new one.

## Connections catalog

The Connections screen shows built-in setup options by default. To replace those options with an operator-provided list of additional services, put `<harness-user>.connections.json` in `secrets/integrations/`. Integrations with their own controls still appear on the same screen; don't list them again here.

```json
[
  { "title": "Telegram", "description": "Chat with the agent through the configured bot." },
  { "title": "Example bookmark service" }
]
```

Use `[]` to hide the setup options without listing additional services. Remove the file to restore the setup options. This file is display metadata for the matching signed-in user, not a way to connect a service or grant permissions. Never put credentials in it.

## Connection

`web/lib/codex-client.ts` retries 2 s after any failed or dropped connection and gives up on a silent one after 10 s.
A request without an open socket is rejected at once, so the text returns to the input instead of vanishing.

The admin is set by `ADMIN_USERS` in `secrets/web.env`. Deploy: [ops/deploy.md](../../ops/deploy.md).
