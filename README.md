# OpenComma

**English** · [Русский](README.ru.md) · [中文](README.zh.md)

**An open, self-hosted personal agent that keeps working in the background.** Same idea as OpenAI's Dots: one persistent agent per person, with its own machine, recurring jobs and memory. Except everything is yours: the server, the data and the model.

- **Unmodified Codex CLI under the hood.** Chat goes through `codex app-server`; background jobs and IDEs go through ACP: our own gateway translates ACP to the same app-server, so there is no third-party adapter to lag behind Codex.
- **Proactive.** Recurring jobs pull in your conversations, maintain an "everything about the user" ontology and bring suggestions to your feed.
- **The ontology is markdown + git** in the [ontoship](https://github.com/vakovalskii/ontoship) format: people, projects, preferences, habits, goals, days, inbox. You can read and edit it by hand.
- **ACP is the universal integration layer.** The same agent, with the same memory, plugs into bb, Zed, JetBrains and Orca through `opencomma-acp`.
- **Isolation.** A container per user under gVisor, no direct internet (the only way out is the egress proxy), login with password and 2FA.

Architecture on one page: [docs/architecture.html](docs/architecture.html).

Built on the Paddock web cockpit (MIT): the four-chat cockpit is at `/`, Dot is at `/dot`.

## OpenComma vs OpenDots

[OpenDots](https://github.com/CopilotKit/OpenDots) is CopilotKit's open Dots-style template; it has been unmaintained since 2026-12-19 and lives on as a skin in OpenBot.

| | **OpenComma** | **OpenDots** |
|---|---|---|
| Agent engine | unmodified Codex CLI | its own loop on TanStack AI + CopilotKit runtime |
| Where conversations live | your server | CopilotKit Intelligence (cloud, or local with a CopilotKit sign-in) |
| Memory about you | markdown + git ontology: people, projects, habits, goals | user-set preferences + skills learned through Intelligence |
| Background work | cron jobs: sources, observe, morning brief, nightly cleanup | scheduled turns with retry after review |
| Plug into other tools | **ACP**: bb, Zed, JetBrains, Orca | Slack via Channels SDK |
| Isolation | container per user, gVisor, egress proxy only | separate app and browser containers, per-tool permissions |
| Blocked model APIs | proxy chain with failover | not covered |
| Users | many, 2FA | single owner |
| Voice, pages | no | calls, Spaces with a page editor |

Full comparison and what we borrow from it: [docs/reference/opendots-comparison.md](docs/reference/opendots-comparison.md).

## What's inside

| folder | what |
|---|---|
| `web/` | Next.js: Dot (`/dot`), the cockpit, 2FA login, the chat WS bridge, the `/acp` endpoint for integrations, `/api/proactive` |
| `harness/` | harness image: Codex CLI, the ACP gateway (`acp-bridge.mjs`), ontoship skills, importers |
| `harness/importers/` | Bitrix24 (`im` webhook), Telegram export (JSON), ChatGPT export (`conversations.json`) |
| `proactive/` | scheduler: cron, ACP client, built-in jobs (`builtin-jobs.json`), shared instructions (`preamble.md`) |
| `clients/` | `opencomma-acp`, a stdio ACP agent for IDEs and shells |
| `users/_template.yml` | per-user services: `harness-*`, `proactive-*`, optionally `browser-*` |
| `edge/`, `docker-compose.yml` | nginx entry point, web, egress (gost) |
| `docs/` | knowledge base in the ontoship format |

## Built-in background jobs

| id | when | what it does |
|---|---|---|
| `bootstrap` | hourly | creates or repairs `/workspace/me` |
| `sources` | every 15 min | Bitrix24, new Telegram and ChatGPT exports, live Telegram from the browser → `/workspace/sources` |
| `observe` | every 30 min | lasting facts from chats, code and sources → ontology, plus a daily summary |
| `morning` | weekdays 9:00 | 1–3 suggestions for today in `inbox/` |
| `curate` | 3:30 | duplicates, stale facts, indexes and the graph |

Add your own job from the container: `docker compose exec proactive-<user> node proactive.mjs add <id> "<cron>" "<task>"`. There are also `list`, `run <id>`, `enable` and `disable`.

With no human present, the agent sends nothing, deletes nothing, spends no money and pushes nothing. It accepts "allow once" permissions by itself; everything else is declined and the agent files a suggestion in the inbox.

## Running it

You need:
- **A VM**: Ubuntu 24.04, 2 vCPU / 4 GB / 40 GB for one or two people, Docker with the compose plugin.
- **gVisor**: install `runsc`, register it in `/etc/docker/daemon.json` with `"runtimeArgs": ["--network=host"]` (the container's own network namespace: without it Docker's internal DNS does not resolve under gVisor and the harness cannot reach `egress`), restart Docker and set `HARNESS_RUNTIME=runsc` in `.env`. On a small VM also set `HARNESS_CPUS` and `HARNESS_MEM`.
- **A domain**: e.g. `dot.example.com`, an A record pointing at the VM. Caddy or Traefik on the host issues TLS and proxies to `127.0.0.1:8088`. Set the same address as `PUBLIC_URL` in `secrets/web.env`, or the browser WebSocket is refused (CSWSH protection).
- **A model**: ChatGPT sign-in via device code from the UI, or any OpenAI-compatible provider with the Responses API.

```bash
git clone https://github.com/<you>/opencomma && cd opencomma
mkdir -p secrets/egress && cp docs/ops/web.env.example secrets/web.env   # PUBLIC_URL, BETTER_AUTH_SECRET
cp docs/ops/gost.yaml.example secrets/egress/gost.yaml                     # proxy: see "Proxy"
./add-user.sh me --admin            # harness and integration tokens, users/me.yml
EDGE_BIND=127.0.0.1 docker compose up -d --build
docker compose exec web npm run create-user -- me@hub.local '<password>'
```

Then open `https://dot.example.com/dot`.

More: [docs/ops/deploy.md](docs/ops/deploy.md) (deployment inherited from Paddock).

## Proxy (egress)

Harnesses, the web app and the browser reach the internet only through the `egress` container (gost). The harnesses have no outside network of their own: they live on an `internal` network.
- **Config**: `mkdir -p secrets/egress && cp docs/ops/gost.yaml.example secrets/egress/gost.yaml`.
- **Modes**:
  - direct, when the VM is somewhere model APIs are reachable: remove `chain`;
  - through a chain of external HTTP/SOCKS5 proxies with failover, when they are blocked.
- **Always blocked**: LAN, the host and cloud metadata (`169.254.169.254`).
- **Management**: edit proxies live in the UI (Settings → Proxy) through the gost API on `:18080`. The API password goes in two places: `gost.yaml` and `secrets/web.env` (`GOST_API_PASS`).
- **Tested with gost 3.3.2**: an outside site returns 200, LAN and metadata return 503.

## Connect the agent to your IDE (ACP)

```bash
npm i -g ./clients            # or npx opencomma-acp
export OPENCOMMA_URL=wss://dot.example.com/acp
export OPENCOMMA_TOKEN=$(cat secrets/integrations/me.token)
```

- **bb, Zed, JetBrains**: add an ACP agent with the command `opencomma-acp` and these environment variables.
- **Orca and any terminal**: the same command as a CLI agent.

The agent, its memory and the ontology live on the server, so the same Dot answers everywhere.

## Sources

- **Bitrix24**: an incoming webhook with the `im` scope. Set `BITRIX24_WEBHOOK` in the harness environment.
- **Telegram, archive**: Telegram Desktop → Export, JSON format. Put `result.json` into `/workspace/inbox/telegram/`.
- **Telegram, live session**: `docker compose --profile browser up -d browser-<user>`, sign in once by QR through KasmVNC (over an SSH tunnel). The agent reads the tabs over CDP.
- **ChatGPT**: Settings → Data controls → Export. Put `conversations.json` into `/workspace/inbox/chatgpt/`.

## Status

Prototype. Working and tested: image builds, the ACP bridge, the scheduler (a turn through a test ACP agent), the stdio client, cron, web type checks. Still ahead:
- a run on a live VM;
- browser sign-in without an SSH tunnel;
- editing jobs from the UI;
- browsing the ontology in the UI (ontoship graph);
- Telegram notifications.

## License

MIT. Includes Paddock code (MIT) and ontoship skills (MIT, `harness/skills/ONTOSHIP-LICENSE`).
