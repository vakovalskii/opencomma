---
node_type: gotcha
title: Gotchas
description: "What has already broken: binary WS frames, duplicate threads after revert, devDependencies in the build, password autofill, hydration, tests and uppercase."
service: _platform
status: active
updated: 2027-01-01
---

# Gotchas

- **app-server silently ignores binary WS frames.** `ws` yields a Buffer, and `send(Buffer)` sends a binary frame → the bridge passes `{ binary: isBinary }` explicitly (`web/server.ts`).
- **After `thread/revert`, `thread/list` returns the thread twice** (codex 0.165) — the web UI dedupes by id.
- **The build fails without devDependencies** — the supervisor runs `npm ci --include=dev`.
- **An email like `admin@hub` fails better-auth validation** — we use `@hub.local`.
- **Password managers fill the login into the first text field on the page** (the chat search) when they see a password field → password forms have a hidden `autocomplete="username"` field, and search has `type=search autocomplete=off`.
- **React #418 (hydration)**: the layout comes from localStorage on first render → the workspace is rendered client-side only.
- **Node `fetch` ignores `HTTPS_PROXY`** — outbound requests from the web UI go via CONNECT to egress (`viaEgress`), from the harness via curl.
- **Tests: `innerText` respects `text-transform: uppercase`** — compare case-insensitively.
- **Codex sessions are never cleaned up automatically** — see roadmap 3.6.
- **`approval_policy = "on-request"` + full access means the model alone decides what to ask about.** On 2026-10-29 an agent deleted every session file on a vague "clean it all up" without a card. `codex/paddock.rules` (execpolicy, copied on every harness start) forces a card for `rm`, `rmdir`, `shred`, `truncate`, `git push/reset/clean`; `tests/destructive-approval.mjs` checks it. Commands hidden inside `python -c` or scripts still slip through.
- **Deleting `~/.codex/sessions` under a running app-server breaks the open thread:** it can no longer write its rollout (`failed to project durable rollout … No such file or directory`) and vanishes after a reload. Restart the harness container.
- **`approval_policy = "untrusted"` was removed in codex 0.165** — config writes with it fail; Settings no longer offers it.
- **assistant-ui drops assistant image parts whose URL is not `https:`, `blob:` or `data:`** — harness file paths are passed with the prefix `https://harness.invalid` and stripped on display.
- **assistant-ui blocks sending while a turn runs** — the cockpit sends the text itself (`turn/steer`).
- **Set `ws.onclose` before waiting for `onopen`.** Otherwise a failed first reconnect attempt (the web container restarting) is also the last one.
- **`ws.send()` on a closed socket loses the message silently** — check `readyState` and reject.
- **Chrome 157: `scrollIntoView()` returns a Promise**, and an effect returning it crashes React ("i is not a function") — use a block body.
- **Codex replaces `auth.json` by atomic rename** and the refresh token is single-use: neither a copy, nor a bind mount, nor a symlink shares a login, see [share-login.md](share-login.md).
- **The agent's shell environment is stripped** (`inherit = "core"`) — what it needs (`CDP_URL`, proxies) is listed in `set` by `harness/entrypoint.sh`.
- **There is no git identity in the harness** — commits made by the web UI pass `-c user.name -c user.email`.
- **Restarting the web container serves the old build, and a deploy request written during the restart is missed** — write `.deploy-request` again and watch `.deploy-status`.
- **An empty final answer is an answer.** Codex emits `commentary` messages during a turn; taking "the last text" turned 12 of 13 silent checks into notifications like "Comparing dates…".
- **Chromium exits when its window is closed, the container stays "Up"** and CDP does not answer — `browser/autostart` opens it again. The image's own `EXIT_ON_APP_CLOSE` needs `/proc/locks`, which gVisor does not have: the container stops at once.
- **Rewriting a proxied HTTP body means fixing `Content-Length`.** `cdp-forward.py` used to replace only the address in `/json` answers: with a longer name clients got cut JSON, with a shorter one they waited forever.
- **Do not open a live SQLite file from the host** while a gVisor container uses it: locks are not shared. Copy the files, check the copy (`ops/backup/sqlite_copy.py`).
- **`docker cp` into a running gVisor container is not visible inside** — rebuild the image or mount a folder.
- **A rule in `AGENTS.md` may be read and skipped.** What must happen next is printed by the command the agent has just run (`acquaint`).
- **Restarting a harness kills its running turn** — first check that the last event in its sessions is `task_complete`. Use `--no-deps` when restarting only `proactive-<user>`.
- **LibreOffice 7.4 drops colour emoji when it exports to PDF** — the harness image has Symbola (outline emoji) instead of Noto Color Emoji.
- **LibreOffice opens a damaged PPTX as plain text** and draws garbage with exit code 0 — `file-preview` checks the zip first.
- **`#anchor` links inside `srcdoc` resolve against the parent page** — the preview sets `<base href="about:srcdoc">`.
