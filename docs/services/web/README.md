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

## Connection

`web/lib/codex-client.ts` retries 2 s after any failed or dropped connection and gives up on a silent one after 10 s.
A request without an open socket is rejected at once, so the text returns to the input instead of vanishing.

The admin is set by `ADMIN_USERS` in `secrets/web.env`. Deploy: [ops/deploy.md](../../ops/deploy.md).

## Optional Karakeep connection

**Connections → Karakeep** is visible only to users provisioned by the administrator. It has its own controls; do not also add a static Karakeep entry to an operator-provided connections list. The user first connects for reading, then can independently allow adding bookmarks if the administrator permits it. Disconnecting also clears the user's add grant. This connection never edits, tags, or deletes existing bookmarks.

Set up one private gateway per user. Use the user's OpenComma login prefix for the name (here `alice`) and a private Docker network shared between that gateway and Karakeep only. The gateway joins `u-alice` too; do not attach the harness to Karakeep's upstream network or publish a gateway port. The upstream should be a private HTTP service on the same host (`karakeep:3000` is an example of its Docker DNS name and port).

Create `secrets/karakeep/alice/control` (writable by the web container's UID 1000, readable by Nginx), `secrets/karakeep/alice/policy` (administrator-managed), and `secrets/karakeep/alice/gateway.conf` (mode `0600`, mounted only into Nginx):

```nginx
set $karakeep_upstream karakeep:3000;
set $karakeep_read_auth "Bearer <read-api-key>";
set $karakeep_add_auth "";
```

Add this to a Compose override included in `COMPOSE_FILE`, after substituting your actual upstream network name:

```yaml
services:
  web:
    volumes:
      - ./secrets/karakeep/alice/control:/run/karakeep-control/alice
      - ./secrets/karakeep/alice/policy:/run/karakeep-policy/alice:ro
  karakeep-alice:
    image: nginx:1.27-alpine
    volumes:
      - ./harness/karakeep.conf:/etc/nginx/conf.d/default.conf:ro
      - ./secrets/karakeep/alice/control:/run/karakeep-control:ro
      - ./secrets/karakeep/alice/policy:/run/karakeep-policy:ro
      - ./secrets/karakeep/alice/gateway.conf:/run/karakeep-auth/gateway.conf:ro
    networks: [u-alice, karakeep-backend]
networks:
  karakeep-backend:
    external: true
```

Point the official Karakeep CLI in that harness at `http://karakeep-alice:8080` with a non-secret placeholder for its API key. The gateway discards the client's `Authorization` header and uses the administrator's key. If the harness has an HTTP proxy, exempt the gateway hostname via `NO_PROXY`. The read allowlist is limited to the CLI's `bookmarks.searchBookmarks` and `bookmarks.getBookmark` endpoints.

To offer adding, put a **separate** Karakeep credential for creation in `$karakeep_add_auth`, reload the gateway after changing its configuration, and create `policy/allow-add`. The user must then enable **Allow adding bookmarks** in Connections. The only write endpoint is `POST /api/v1/bookmarks` at the private gateway (see [Karakeep's create-bookmark API](https://docs.karakeep.com/api/create-bookmark)); uploads are not exposed. To withdraw permission, remove `policy/allow-add`. Also remove `control/add` before reprovisioning so that the user has to opt in again.
