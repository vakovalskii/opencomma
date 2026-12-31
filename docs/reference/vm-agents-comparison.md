---
node_type: reference
title: OpenComma vs agents that live on their own computer
description: "OpenComma compared with OpenAI Dots, Nous Research Hermes Agent, OpenClaw, Manus, OpenHands and Agent Zero: where they run, engine, isolation, background work, memory, browser, integrations, multi-user, license. Where OpenComma is ahead and behind, and what to borrow."
status: active
updated: 2026-12-31
stale_after: 2027-03-31T00:00:00Z
links:
  relates_to: [vm-agents-comparison.ru.md, opendots-comparison.md, landscape.md, ../../SECURITY.md]
---

# OpenComma vs agents that live on their own computer

**English** · [Русский](vm-agents-comparison.ru.md)

Checked on 2026-12-31 against each project's README, docs or launch coverage (links below). "Not documented" means we found nothing in those sources, not that the feature is missing. Star counts and versions shift fast, so we leave them out.

## Who is compared

| project | what it is | source |
|---|---|---|
| **OpenComma** | self-hosted persistent personal agent on your VM: unmodified Codex CLI (app-server + own ACP gateway), gVisor container per user, egress proxy, cron jobs, ontoship ontology | [README](../../README.md), [SECURITY.md](../../SECURITY.md) |
| **OpenAI Dots** | always-on ChatGPT agents with their own cloud computer and browser, launched at DevDay on 2026-09-29 | [SiliconANGLE](https://siliconangle.com/2026/09/29/openai-launches-dots-always-on-ai-agents-in-chatgpt-with-their-own-cloud-computers/), [flaviocopes deep dive](https://flaviocopes.com/openai-dots/) |
| **Hermes Agent** (Nous Research) | MIT, Python, self-hosted "agent that grows with you": skills it writes itself, memory, cron, messaging gateway | [GitHub](https://github.com/NousResearch/hermes-agent), [docs](https://hermes-agent.nousresearch.com/docs) |
| **OpenClaw** (formerly Clawdbot, Moltbot) | MIT personal assistant on your own devices, reached through 20+ messengers | [GitHub](https://github.com/openclaw/openclaw), [openclaw.ai](https://openclaw.ai/) |
| **Manus** (now part of Meta) | cloud general agent; persistent Cloud Computer (2026-04-30), Scheduled Tasks 2.0 (2026-05-18) | [Cloud Computer](https://manus.im/blog/manus-cloud-computer), [Schedules](https://manus.im/blog/manus-schedules) |
| **OpenHands** | open coding agent, a Docker sandbox per session; self-host or cloud | [GitHub](https://github.com/OpenHands/openhands) |
| **Agent Zero** | open agent framework that runs inside a full Linux Docker container (with desktop) | [GitHub](https://github.com/agent0ai/agent-zero) |

## Side by side

| | where it runs | engine / models | isolation | proactive work | memory about the user |
|---|---|---|---|---|---|
| **OpenComma** | your VM, Docker Compose | Codex CLI as is; any model Codex reaches, proxy chain where APIs are blocked | gVisor container per user, no direct internet, egress refuses LAN and metadata, execpolicy rules | cron: sources, observe, morning brief, nightly curate; notifications | ontology in md + git: people, projects, habits, goals; readable and editable |
| **Dots** | OpenAI cloud computer; optional link to your laptop | GPT-6 Astra only | OpenAI-managed VM; auto-review, Custom Rules, plugin scopes | schedules, follow-ups, event triggers, read-only proactive research | ChatGPT memory + dot notes; can't view or edit single memories |
| **Hermes** | your machine; terminal backends local, Docker, SSH, Modal, Daytona, Vercel Sandbox | own loop; Nous Portal, OpenRouter, OpenAI, custom endpoints | depends on backend; command approval; cron denies dangerous commands | built-in cron, delivery to any platform | MEMORY.md / USER.md, FTS5 session search, Honcho user model, self-made skills |
| **OpenClaw** | your computer (macOS, Linux, Windows) + mobile apps | own gateway; Claude, Codex, local models as plugins | tools run on the host by default; sandboxing is opt-in | not documented in the README we read | state and memory "on your hardware"; mechanism not detailed in README |
| **Manus** | Manus cloud (sandbox + persistent CLI Cloud Computer) | Manus-managed | vendor sandbox | Scheduled Tasks, event-triggered automations | not compared (not documented in sources used) |
| **OpenHands** | self-host (Docker) or cloud | any LLM via its SDK | Docker sandbox per session; needs the Docker socket | not its focus | repo/task context, not a user model |
| **Agent Zero** | Docker container with a full Linux desktop | any LLM | the whole agent in one container | not documented in sources used | not documented in sources used |

| | browser / anti-bot | integrations | multi-user | license / maturity |
|---|---|---|---|---|
| **OpenComma** | own Chromium with CDP, separate exit `:8081` (home or residential IP), screen at `/browser/` | **ACP** (bb, Zed, JetBrains, Orca), Telegram/webhook/ntfy notifications, Bitrix24, Telegram, ChatGPT importers | yes: 2FA, container and network per user | MIT; prototype, small |
| **Dots** | own cloud browser, human takeover, credentials go to the browser outside the model | 4,000+ plugins, Slack, Teams, email, voice, Codex tasks | per ChatGPT account; enterprise specialist dots | proprietary; Pro/Business/Enterprise, Plus rolling out |
| **Hermes** | cloud browser (Browser Use) via Nous Portal | Telegram, Discord, Slack, WhatsApp, Signal, Email, mobile apps; ACP not mentioned in README | allow-lists and DM pairing; one owner | MIT; very large community, mature |
| **OpenClaw** | not detailed in README | WhatsApp, Telegram, Slack, Discord, Signal, iMessage, Teams, Matrix and more | "multiplayer claw" on one gateway, with a security warning | MIT; very large community since Jan 2026 |
| **Manus** | cloud browser | apps and connectors (vendor) | per account, business plans | proprietary |
| **OpenHands** | browsing tool in the sandbox | GitHub/GitLab, IDE, CLI | cloud/enterprise tiers | MIT core, separate enterprise terms; 1.x |
| **Agent Zero** | browser inside the container | web UI, plugins/skills | single user | open source; active (v1.8 images) |

## Where OpenComma is ahead

- **Isolation as a design, not an option.** gVisor per user, internal network with one egress, separate per-user browser network. Hermes and OpenClaw leave sandboxing to configuration; OpenClaw runs on the host by default.
- **Two network exits.** Model traffic and browser traffic leave through different IPs, and the browser can use a residential one. None of the others documents this; Dots and Manus browse from datacenter IPs they control.
- **Readable, git-versioned memory about the person.** Dots memory can't be inspected item by item; Hermes keeps MEMORY.md/USER.md but not a typed ontology with history.
- **Real multi-user on one server** with 2FA and per-user tokens, which the self-hosted rivals treat as single-owner.
- **Industrial engine, no fork.** Codex updates arrive as is, and ACP puts the same agent and memory in any IDE.

## Where OpenComma is behind

- **Reach.** Hermes and OpenClaw talk in a dozen messengers both ways; OpenComma only sends notifications out.
- **Model choice.** Bound to what Codex supports; Hermes switches among hundreds of models with one command.
- **Self-improvement.** Hermes writes and refines its own skills; OpenComma's skills are hand-made.
- **Integrations count.** Dots has 4,000+ plugins and event triggers; OpenComma has three importers.
- **Maturity and community.** A prototype against projects with large communities, mobile apps and installers.
- **Human-in-the-loop UX.** Dots has browser takeover in the UI, rule-based approvals and a sign-in flow that hides credentials from the model.

## Five things worth borrowing

1. **Two-way messenger gateway** (Hermes, OpenClaw): talk to your OpenComma in Telegram, not only get notified; pair unknown senders with a code as OpenClaw does.
2. **Agent-written skills** (Hermes): after a hard task, the agent saves a skill into `/workspace/me/skills`, reviewed in git like the ontology.
3. **Credential handoff to the browser** (Dots): a sign-in form filled by the user through `/browser/`, so passwords never enter the model context.
4. **Action rules per category** (Dots Custom Rules): auto / on request / needs approval / hand to me, editable in the UI instead of only `opencomma.rules`.
5. **Pluggable execution backends** (Hermes): besides the local gVisor container, run heavy jobs on Modal/Daytona-style sandboxes that sleep when idle.
