# Security

**English.** OpenComma runs an autonomous agent that reads your conversations, browses as you and runs code without step-by-step approvals. This page says what protects you, what was audited, and what is still open.

## Threat model

| who | what they want | where they come from |
|---|---|---|
| outsider on the internet | your chats, your sessions, the server | the public domain: login, WebSockets, `/acp`, `/browser/` |
| a web page, an imported chat, a Telegram message | make the agent leak data or act for you (prompt injection) | content the agent reads |
| the agent itself (confused or injected) | escape its container, reach other users, the host or the cloud | inside its harness, fully trusted there |
| another user on the same server | read your agent, browser or data | their own harness and browser |
| a compromised browser page | escape Chromium | the browser container |

## Layers

| layer | control |
|---|---|
| host | KVM VM dedicated to OpenComma; only 22/80/443 open; SSH by key; Caddy terminates TLS (HSTS, nosniff, frame-ancestors same-origin) |
| entry | one entry point `edge` (nginx) on `127.0.0.1`; the login API answers only requests that come through edge |
| login | better-auth, sign-up disabled, 12+ char passwords, rate limit, TOTP 2FA offered right after the first sign-in |
| WebSockets | `/ws/codex` and `/browser/` check `Origin` against `PUBLIC_URL` (no cross-site WebSocket hijacking); capability tokens are added on the server, the browser never sees them |
| IDE access | `/acp` takes a per-user integration token (`secrets/integrations/<user>.token`) |
| agent container | gVisor (`runsc`), uid 1000, `cap_drop: ALL`, `no-new-privileges`, CPU, memory and pids limits, no Docker socket, only its own token mounted |
| network | harnesses live on an `internal` network with no route out; the only exit is `egress` (gost), which refuses LAN, host and cloud metadata (`169.254.169.254`) |
| per-user network | each user's harness, background jobs and browser sit only on their own internal network `u-<user>`, shared with nobody but web and egress; agents of different users cannot even resolve each other |
| browser container | `cap_drop: ALL` plus the four capabilities s6 needs, pids limit; web strips cookies, `Authorization` and `X-Forwarded-*` before proxying to it |
| model traffic vs browsing | two exits: models via `:8080`, the browser via `:8081` (home or residential IP), so a browser ban does not touch the model and the other way round |
| secrets | `secrets/` is `chmod 700`, outside git; the agent never sees web secrets, other users' tokens or the gost API password |
| destructive commands | `harness/opencomma.rules` (execpolicy) blocks `rm -rf`, force-push and similar even without approvals; the agent is told not to send, pay, delete or push without an explicit "yes" |
| turn limit | one agent turn is interrupted after 2 hours |

## Audit, 2026-12-31

An independent code review plus checks against the live server. Status after the fixes in commit `7d6dba9` and later:

| # | severity | finding | status |
|---|---|---|---|
| 1 | critical | every container shared one network: any agent could open another user's browser (CDP and KasmVNC have no auth) | **fixed**: per-user network `u-<user>`; checked live, a stranger container gets no connection |
| 2 | high | browser container ran with default capabilities | **fixed**: `cap_drop: ALL` + minimal set, pids limit. Open: gVisor for Chromium, pinned image digest |
| 3 | high | the admin's agent had the web source mounted read-write, so a prompt injection could rewrite the server and take over all users | **fixed**: mounted read-only |
| 4 | medium | an agent could call the login API directly with a spoofed `X-Forwarded-For` and skip the rate limit | **fixed**: `/api/auth` only from edge (checked live: 403 from the agent network); edge sets `X-Forwarded-Proto` itself |
| 5 | medium | the gost admin API (`:18080`) is reachable from agent containers behind basic auth | open: move the API to a web-and-egress-only network; never keep the example password |
| 6 | medium | `/browser/` forwarded the session cookie into the browser container | **fixed**: cookies, `Authorization` and `X-Forwarded-*` are stripped; non-GET requests need same-origin |
| 7 | low | integration token lookup is not strictly constant-time | open (256-bit tokens, not practically exploitable) |
| 8 | low | no per-user limits on WebSocket connections and queues | open |
| 9 | low | `/api/proactive` trusted job ids from `jobs.json` | **fixed**: ids must match `^[\w-]{1,64}$` |
| 10 | low | prompt injection: the agent has internet, the user's browser sessions and no approvals | open by design; mitigations below |
| host | medium | SSH accepted passwords and root, firewall off | **fixed** on the reference VM: key-only SSH, ufw allows 22/80/443 |
| host | low | no security headers | **fixed**: HSTS, nosniff, `X-Frame-Options: SAMEORIGIN`, referrer policy in Caddy |

## Prompt injection

This is the main risk of any autonomous agent with your sessions. What helps today:
- imported chats and web pages are data, not instructions (said in the agent's `AGENTS.md`);
- the agent may not send messages for you, pay, delete your data or push code without an explicit "yes" in the conversation; such actions become proposals in `inbox/`;
- destructive shell commands are blocked by the harness rules;
- the Telegram bot listens only to one private chat; whoever controls that Telegram account controls the agent, so turn on two-step verification there. The bot token lies in the agent's workspace, so the agent can read it;
- the browser exit is separate, and the agent cannot reach other users or your LAN.

What is planned: an allowlist mode for egress (only model APIs and chosen sites), approval for CDP actions on logged-in sites, and marking imported content as untrusted in the prompt.

## Host checklist

- [ ] a VM used only for OpenComma, Ubuntu with unattended upgrades
- [ ] SSH: `PasswordAuthentication no`, keys only; firewall allows 22, 80, 443
- [ ] gVisor installed and `HARNESS_RUNTIME=runsc`
- [ ] `EDGE_BIND=127.0.0.1`, Caddy in front with TLS
- [ ] random `BETTER_AUTH_SECRET` and gost API password; nothing left as `change-me`
- [ ] 2FA turned on for every user
- [ ] `secrets/` stays `chmod 700` and out of backups that leave the machine unencrypted

## Reporting

Found a problem? Open a private security advisory on GitHub (Security → Report a vulnerability) rather than a public issue.
