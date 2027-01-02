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
| `web/components/preview.tsx`, `web/lib/preview.ts` | HTML pages, slides and documents shown in the chat, see below |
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

## Showing files: HTML, PPTX, PDF, DOCX

- **HTML** runs in an iframe with `sandbox="allow-scripts allow-popups …"` and no `allow-same-origin`: it cannot read the session or the UI.
  Neighbouring files (styles, scripts, pictures) are inlined first, because the frame cannot reach the container. `localStorage` is an in-memory stub.
- **PPTX, PPT, ODP, PDF, DOCX, DOC, ODT, RTF** are turned into page pictures by `file-preview` inside the person's own container (LibreOffice + poppler),
  called through `command/exec`. Pictures also work on iPhone, where a PDF in a frame shows one page. Up to 150 pages; cached in `/tmp/opencomma-preview`.
- Fonts that are not in the image are replaced, animations and video are not shown: the original is behind “Download”.
- Test: `node tests/preview.mjs`.

## Connection

`web/lib/codex-client.ts` retries 2 s after any failed or dropped connection and gives up on a silent one after 10 s.
A request without an open socket is rejected at once, so the text returns to the input instead of vanishing.

The admin is set by `ADMIN_USERS` in `secrets/web.env`. Deploy: [ops/deploy.md](../../ops/deploy.md).
