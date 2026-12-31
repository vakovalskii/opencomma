---
node_type: reference
title: OpenComma vs OpenDots
description: "How OpenComma differs from CopilotKit OpenDots, the open Dots-style agent template: engine, memory, background jobs, isolation, integrations, data, and what to borrow."
status: active
updated: 2026-12-20
stale_after: 2027-03-20T00:00:00Z
links:
  relates_to: [opendots-comparison.ru.md, ../architecture.html, landscape.md]
---

# OpenComma vs OpenDots

**English** · [Русский](opendots-comparison.ru.md)

[OpenDots](https://github.com/CopilotKit/OpenDots) is CopilotKit's open template for Dots-style agents (MIT, about 7k stars).
**It has not been maintained since 2026-12-19**: it was merged into [OpenBot](https://github.com/CopilotKit/OpenBot) as a skin.
Facts below come from the OpenDots README and `package.json` as of 2026-12-20.

## In short

OpenDots is a product template: Spaces with pages, several specialist Dots, calls, Slack.
It leans on CopilotKit's cloud: Intelligence stores conversations, Composio provides apps, Parallel does search.
OpenComma is the infrastructure for one personal agent. Everything runs on your server, the engine is unmodified Codex CLI,
memory is a markdown + git ontology, and ACP is open to the outside.

## Side by side

| | **OpenComma** | **OpenDots** |
|---|---|---|
| Status | prototype, active | unmaintained, moved to OpenBot |
| Agent engine | Codex CLI as is (app-server, plus our ACP gateway over it) | its own: TanStack AI + CopilotKit runtime, model over an OpenAI-compatible API |
| Protocol to the UI | Codex app-server over WS | AG-UI |
| Protocol to the outside | **ACP**: bb, Zed, JetBrains, Orca through `opencomma-acp` | none; Slack through Channels SDK |
| Where conversations live | with you: Codex volumes (`~/.codex/sessions`) | CopilotKit Intelligence: cloud or a local install that still needs a CopilotKit sign-in |
| Memory about the user | **ontology** in `/workspace/me`: people, projects, preferences, habits, goals, days; md + git, typed links, lint | "Memory": preferences the user sets; "Automatic Learning" turns conversations into skills through Intelligence |
| Proactivity | cron jobs: sources, observation, morning brief, nightly cleanup; results in the feed | schedules: a turn in the original conversation, pause and retry after review |
| Sources | Bitrix24, Telegram and ChatGPT exports, live Telegram in a browser | MCP servers, Composio (mail, calendar and more), Parallel for search |
| Agent's computer | harness container (shell, git, files), plus a separate browser with CDP | a computer per OpenComma through OpenBot: browser, files, shell, human takeover |
| Isolation | container per user, gVisor, no direct internet, egress proxy with no LAN or metadata access | separate app and browser containers, per-tool permissions |
| Networks where APIs are blocked | proxy chain with failover | not documented |
| Approvals | destructive commands always ask; in the background only "allow once", the rest goes to the inbox | "Approve & save / run" cards in chat |
| Several people | yes: 2FA login, a container each | single owner |
| Voice, Slack | no | calls (WebRTC), Slack |
| Pages | no; the md ontology instead | Spaces: page editor, library, revisions |
| Telemetry | none | CopilotKit SDK telemetry, can be turned off |
| Stack | Node 22, Next.js, TypeScript, Docker Compose | Node 24, Vite + React, Hono, TypeScript |

## What to borrow from OpenDots

1. **"Interrupted" and "Retry after review".** When a background turn breaks, don't retry on its own; wait for a review. Today proactive just records an error.
2. **An approval card in the OpenComma feed.** Today a background action becomes a suggestion in the inbox; "Do it / Decline" buttons right in the feed would be better.
3. **Several Dots with roles** (researcher, writer) on top of one ontology, each with its own tool permissions.
4. **MCP connections per OpenComma**: Codex speaks MCP; it needs a UI to switch tools on and off.
5. **Human takeover of the browser**: the same as our Telegram QR sign-in, but from the UI, with no SSH tunnel.

## Where OpenComma is stronger

- No dependency on a vendor's cloud: conversations, memory and the model stay with you.
- The agent is an industrial harness (Codex), not a custom loop. Codex updates arrive with no extra work.
- ACP makes the agent portable: the same OpenComma with the same memory in any IDE or shell.
- Memory is human-readable and lives in git: you see what the agent learned and can fix or roll it back.
- Works where model APIs are blocked: egress with a proxy chain.
