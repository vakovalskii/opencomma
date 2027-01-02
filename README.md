# OpenComma

**English** · [Русский](README.ru.md) · [中文](README.zh.md)

**An open, self-hosted personal agent that keeps working in the background.** Same idea as OpenAI's Dots: one persistent agent per person, with its own machine, recurring jobs and memory. Except everything is yours: the server, the data and the model.

- **Unmodified Codex CLI under the hood.** Chat goes through `codex app-server`; background jobs and IDEs go through ACP: our own gateway translates ACP to the same app-server, so there is no third-party adapter to lag behind Codex.
- **Proactive.** Recurring jobs pull in your conversations, maintain an "everything about the user" ontology and bring suggestions to your feed.
- **The ontology is markdown + git** in the [ontoship](https://github.com/vakovalskii/ontoship) format: people, projects, preferences, habits, goals, days, inbox. You can read and edit it by hand.
- **ACP is the universal integration layer.** The same agent, with the same memory, plugs into bb, Zed, JetBrains and Orca through `opencomma-acp`.
- **Isolation.** A container per user under gVisor, no direct internet (the only way out is the egress proxy), login with password and 2FA.

Architecture on one page: [docs/architecture.html](docs/architecture.html). Security model and audit: [SECURITY.md](SECURITY.md).

Built on the Paddock web cockpit (MIT).

## What it looks like

<img src="docs/images/en-chat.webp" alt="A chat: the agent reads files, runs commands, searches the web and answers with a table" width="100%">

### First start

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-login.webp" alt="1. Sign in" width="100%">

**1. Sign in** with the email and password created at install.

</td>
<td width="50%" valign="top">

<img src="docs/images/en-model.webp" alt="2. Connect the model" width="100%">

**2. Connect the model**: Settings → ChatGPT account → Get code. Open the link and enter the code; or paste an OpenAI API key.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-welcome.webp" alt="3. Say hello" width="100%">

**3. Say hello** or give it something to do right away.

</td>
<td width="50%" valign="top">

<img src="docs/images/en-connections.webp" alt="4. Connect sources" width="100%">

**4. Connect sources** in “Connections”: a Telegram bot, chat history, ChatGPT export, Bitrix24.

</td>
</tr>
</table>

### Every day

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-news.webp" alt="News and reports" width="100%">

**News and reports**: what the agent found and suggests, newest first.

</td>
<td width="50%" valign="top">

<img src="docs/images/en-jobs.webp" alt="Background jobs" width="100%">

**Background jobs**: what it watches, when, and the log of every run. To add or change one, ask in chat.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-memory.webp" alt="Memory" width="100%">

**Memory**: what it knows about you, as a graph of markdown files.

</td>
</tr>
</table>

### Typical settings

Settings open with the gear at the bottom left. What is usually set once:

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-settings-codex.webp" alt="Codex" width="100%">

</td>
<td valign="top">

**Codex**

Default model and effort, web search, your own instructions. “Never ask” and full access are normal here: the container is the sandbox.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-settings-proxy.webp" alt="Proxies (admin only)" width="100%">

</td>
<td valign="top">

**Proxies** (admin only)

Needed when model APIs are blocked where the server is. The top one is used first, the rest are fallbacks. The proxy for the agent's browser is in the “Proxy” section of the sidebar.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/en-settings-2fa.webp" alt="OpenComma login" width="100%">

</td>
<td valign="top">

**OpenComma login**

Change the password and turn on 2FA: enter the password, scan the QR in Authy or Google Authenticator, save the backup codes.

</td>
</tr>
</table>

### On the phone

Open the site on the phone and add it to the home screen: it works as an app.

<img src="docs/images/en-phone-chat.webp" alt="On the phone" width="280"> <img src="docs/images/en-phone-news.webp" alt="On the phone" width="280">

<sub>The person and the data in the pictures are invented. Retake them with <code>node tests/screenshots.mjs</code>.</sub>

## Why a comma

A dot ends the sentence. A comma keeps it going, and so does the agent: it remembers where you stopped and picks up from there. *Comma* is also one letter away from *coma*, the state most assistants fall into when you close the tab. This one stays awake: scheduled jobs run while you sleep.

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

Full comparison and what we borrow from it: [docs/reference/opendots-comparison.md](docs/reference/opendots-comparison.md). Against Hermes Agent, OpenAI Dots, OpenClaw, Manus, OpenHands and Agent Zero: [docs/reference/vm-agents-comparison.md](docs/reference/vm-agents-comparison.md).

## What's inside

| folder | what |
|---|---|
| `web/` | Next.js: the cockpit (up to four chats, background jobs, browser, proxies), 2FA login, the chat WS bridge, the `/acp` endpoint for integrations, `/api/proactive` |
| `harness/` | harness image: Codex CLI, the ACP gateway (`acp-bridge.mjs`), ontoship skills, importers |
| `harness/importers/` | Bitrix24 (`im` webhook), Telegram export (JSON), ChatGPT export (`conversations.json`) |
| `proactive/` | scheduler: cron, ACP client, built-in jobs (`builtin-jobs.json`), shared instructions (`preamble.md`) |
| `clients/` | `opencomma-acp`, a stdio ACP agent for IDEs and shells |
| `users/_template.yml` | per-user services: `harness-*`, `proactive-*`, optionally `browser-*` |
| `edge/`, `docker-compose.yml` | nginx entry point, web, egress (gost) |
| `docs/` | knowledge base in the ontoship format |

## Ontology

The memory about you lives in `/workspace/me` as markdown + git in the [ontoship](https://github.com/vakovalskii/ontoship) format. The harness ships one command, `ontoship` (`harness/skills/ontoship/ontoship.py`), on top of the vendored gitmark engine and `kb-curate` rules (MIT, pinned to ontoship `4de82b8`, see `harness/skills/ONTOSHIP-LICENSE`):

- **days**: `days/YYYY-MM-DD.md`, one file per day, prose (`ontoship note`, `ontoship day`, `ontoship days`);
- **fact feed**: `ribbon/<thread>.md`, horizontal threads through time (a project, a topic, a person), one sentence per fact (`ontoship fact --thread`, `ontoship ribbon`, `ontoship feed --days 7`);
- **nodes**: `people/`, `projects/`, `prefs/`, `habits/`, `goals/`, `inbox/` with typed frontmatter (`node_type`, `links`, `stale_after`);
- **search and checks**: `ontoship recall` (feed + ranked FTS5 search), `search`, `query` over frontmatter, `lint` (invariants I1–I12), `secrets`, `health`;
- **derived**: `index` (`.gitmark/index.db`) and `map` (HTML graph `docs/docs-map.html`), rebuilt, never committed.

`observe` writes facts to the feed and a paragraph to the day, `curate` merges duplicates and rebuilds the index and graph, `morning` reads the week's feed. Set `ONTOSHIP_ROOT` to point the command at another folder.

## Built-in background jobs

| id | when | what it does |
|---|---|---|
| `bootstrap` | 4:15 | creates or repairs `/workspace/me` |
| `sources` | 8:00, 20:00 | Bitrix24, new Telegram and ChatGPT exports, live Telegram from the browser → `/workspace/sources` |
| `observe` | 10:00, 14:00, 18:00, 22:00 | lasting facts from chats, code and sources → ontology, plus a daily summary |
| `morning` | weekdays 9:00 | 1–3 suggestions for today in `inbox/` |
| `curate` | 3:30 | duplicates, stale facts, indexes and the graph |

Times are in the time zone of your browser.

Add your own job from the container: `docker compose exec proactive-<user> node proactive.mjs add <id> "<cron>" "<task>"`. There are also `list`, `run <id>`, `enable` and `disable`.

The agent works without step-by-step approvals: one turn may run up to 2 hours, then it is interrupted. Hard limits stay: it sends nothing on your behalf, deletes nothing of yours, spends no money and pushes nothing without an explicit "yes"; destructive commands are cut by the harness rules (`harness/opencomma.rules`). Anything that needs you becomes a suggestion in `inbox/`.

**Notifications** go to any messenger: a Telegram bot, any incoming webhook (Slack, Mattermost, Discord, Rocket.Chat, Bitrix24) or ntfy push. Copy `docs/ops/notify.env.example` to `secrets/notify/<user>.env`; check with `docker compose exec proactive-<user> node proactive.mjs notify-test`. Jobs with `"notify": true` (morning brief, observations) and every failed run are sent.

**Talking in Telegram:** ask the agent to connect a bot and give it a token from @BotFather. Then send the bot text and photos, and the agent answers there. The bot listens only to your private chat.

## Install it with an agent

Give this to Claude Code, Codex or any coding agent that has SSH access to a fresh VM:

```text
Install OpenComma from https://github.com/vakovalskii/opencomma on the VM <ip> (Ubuntu 24.04, root over SSH).
1. Install Docker with the compose plugin and gVisor (runsc). Register runsc in /etc/docker/daemon.json with
   "runtimeArgs": ["--network=host"], restart Docker, set HARNESS_RUNTIME=runsc in .env.
2. Clone the repo to /home/opencomma/opencomma under a non-root user.
3. secrets/web.env from docs/ops/web.env.example: random BETTER_AUTH_SECRET, PUBLIC_URL=https://<domain>.
4. secrets/egress/gost.yaml from docs/ops/gost.yaml.example. Check from the VM: curl https://api.openai.com/v1/models.
   403 unsupported_country means the VM needs an upstream proxy in the chain (see "Network layers").
5. ./add-user.sh me --admin, then EDGE_BIND=127.0.0.1 docker compose up -d --build.
6. docker compose exec web npm run create-user -- <email> <random password>; keep the password in secrets/<user>.password.
7. Caddy on the host: caddy reverse-proxy --from <domain> --to 127.0.0.1:8088 (A record must already point at the VM).
8. Verify: https://<domain>/login returns 200; run tests/live/audit.mjs as described in tests/live/README.md (after the model sign-in).
Do not print secrets in the chat. Report the URL, where the password is, and what is still missing.
```

After the first sign-in OpenComma asks you to turn on 2FA, then to sign in to ChatGPT (device code) or to add another model provider.

## Hosting

Any KVM VM with Ubuntu 22.04/24.04 works: gVisor runs in `systrap` mode and needs no nested virtualisation.

| provider | notes |
|---|---|
| **Timeweb Cloud** | tested (ru-2, 2 vCPU / 4 GB, 3 640 ₽/month). Russian IPs: model APIs need the upstream proxy layer |
| Selectel, VK Cloud, Yandex Cloud | same as Timeweb: fine for data in Russia, upstream proxy required |
| Hetzner Cloud | cheapest in the EU (CX22/CPX21), model APIs reachable directly |
| DigitalOcean, Vultr, Linode (Akamai), Scaleway, OVHcloud | direct access to model APIs, hourly billing |
| AWS EC2 / Lightsail, Google Compute Engine, Azure | works; GCP also offers gVisor natively in GKE Sandbox |
| your own box (NUC, home server) | works; put it behind Caddy or a tunnel for TLS |

Sizing is in "Scaling" below.

## Running it by hand

You need:
- **A VM**: Ubuntu 24.04, 2 vCPU / 4 GB / 40 GB for one or two people, Docker with the compose plugin.
- **gVisor**: install `runsc`, register it in `/etc/docker/daemon.json` with `"runtimeArgs": ["--network=host"]` (the container's own network namespace: without it Docker's internal DNS does not resolve under gVisor and the harness cannot reach `egress`), restart Docker and set `HARNESS_RUNTIME=runsc` in `.env`. On a small VM also set `HARNESS_CPUS` and `HARNESS_MEM`.
- **A domain**: e.g. `comma.example.com`, an A record pointing at the VM. Caddy or Traefik on the host issues TLS and proxies to `127.0.0.1:8088`. Set the same address as `PUBLIC_URL` in `secrets/web.env`, or the browser WebSocket is refused (CSWSH protection).
- **A model**: ChatGPT sign-in via device code from the UI, or any OpenAI-compatible provider with the Responses API.

```bash
git clone https://github.com/<you>/opencomma && cd opencomma
mkdir -p secrets/egress && cp docs/ops/web.env.example secrets/web.env   # PUBLIC_URL, BETTER_AUTH_SECRET
cp docs/ops/gost.yaml.example secrets/egress/gost.yaml                     # proxy: see "Proxy"
./add-user.sh me --admin            # harness and integration tokens, users/me.yml
EDGE_BIND=127.0.0.1 docker compose up -d --build
docker compose exec web npm run create-user -- me@hub.local '<password>'
```

Then open `https://comma.example.com`.

More: [docs/ops/deploy.md](docs/ops/deploy.md) (deployment inherited from Paddock).

## Isolation

The layer we recommend is **VM → Docker → gVisor**, one container per user:

| layer | what it stops |
|---|---|
| VM | your other workloads and your laptop are not on the same kernel as the agent |
| gVisor (`runsc`) | the agent's syscalls hit gVisor's user-space kernel, not the host kernel: a container escape needs a gVisor bug plus a host bug |
| Docker | no root (uid 1000), `cap_drop: ALL`, `no-new-privileges`, CPU and memory limits, no Docker socket |
| network | harnesses sit on an `internal` network: no route out at all except the `egress` proxy; LAN, host and cloud metadata are blocked there |
| secrets | the harness sees only its own capability token; model keys live in its own `auth.json`; web secrets and other users' volumes are not mounted |
| web | password + TOTP 2FA, WebSocket origin check (`PUBLIC_URL`), per-user integration tokens for ACP |

Inside its container the agent is free: Codex's own sandbox is off (`danger-full-access`) because the container *is* the sandbox, and there are no per-step approvals. The worst case of a confused agent is its own workspace and its own model account.

## Scaling

One agent = `harness-<user>` + `proactive-<user>` (+ optional `browser-<user>`). Measured on the test VM:

| | idle | during a turn |
|---|---|---|
| harness (Codex app-server + ACP gateway) | ~250 MB RAM, ~0 CPU | 0.5–1 GB, 1 vCPU while it runs commands |
| proactive (scheduler) | ~30 MB, capped at 128 MB | same |
| browser (Chromium, optional) | ~400 MB | up to 2 GB |
| disk | image 1.4 GB shared by all users; ~200 MB per user + their data | |

Rule of thumb: **4 GB VM — 2–3 agents, 8 GB — 6–8, 16 GB — 12–15** (turns rarely overlap; set `HARNESS_MEM` and `HARNESS_CPUS`). Add a person with `./add-user.sh <name>` and `docker compose up -d`; each gets their own volumes, token and jobs. Past one VM, put users on several VMs behind the same domain (route `/acp` and the WebSocket by user), or move the per-user compose file to Kubernetes with `runtimeClassName: gvisor`.

**How an agent lives.** The harness container runs all the time (`restart: unless-stopped`). Its home volume keeps the model sign-in, threads and skills; `/workspace` keeps the ontology and sources. Recreating or upgrading the image loses nothing. The scheduler wakes it on cron through ACP; the browser and IDEs talk to the same Codex threads.

## Network layers

1. **Upstream proxy (required where model APIs are blocked).** `egress` (gost) is the only way out. With a chain of HTTP/SOCKS proxies, or a VLESS/Xray client next to it, the agent can live on a Russian VM and still reach OpenAI.
2. **Residential proxy for the browser.** Marketplaces and classifieds (Avito, Ozon, etc.) block datacenter IPs. Give the browser its own chain through a residential or home proxy: the second gost service `:8081` in `docs/ops/gost.yaml.example`; set `BROWSER_PROXY=egress:8081` in `.env`. Model traffic stays on the first chain.
3. **Swap the model.** Codex talks to any OpenAI-compatible provider with the Responses API, so the ChatGPT subscription can be replaced by vLLM, SGLang or Ollama serving Qwen, DeepSeek or another open model, on your GPU box or a provider:

   ```toml
   # ~/.codex/config.toml in the harness (Settings → Codex in the UI)
   model = "qwen3-coder"
   model_provider = "local"
   [model_providers.local]
   name = "local vLLM"
   base_url = "http://gpu-box:8000/v1"
   wire_api = "responses"
   ```

   Add the provider host to the gost bypass or chain so the harness can reach it.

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

ACP is served by our own gateway (`harness/acp-bridge.mjs`): it speaks ACP outside and Codex app-server inside, so an ACP session is a normal Codex thread, with the same memory, skills and ontology as the web chat. Images in prompts, tool calls, plans and cancellation are mapped.

```bash
npm i -g ./clients            # or npx opencomma-acp
export OPENCOMMA_URL=wss://comma.example.com/acp
export OPENCOMMA_TOKEN=$(cat secrets/integrations/me.token)
```

- **bb, Zed, JetBrains**: add an ACP agent with the command `opencomma-acp` and these environment variables.
- **Orca and any terminal**: the same command as a CLI agent.

The agent, its memory and the ontology live on the server, so the same OpenComma answers everywhere.

## Sources

- **Bitrix24**: an incoming webhook with the `im` scope. Set `BITRIX24_WEBHOOK` in the harness environment.
- **Telegram, archive**: Telegram Desktop → Export, JSON format. Put `result.json` into `/workspace/inbox/telegram/`.
- **Telegram, live session**: `docker compose --profile browser up -d browser-<user>`, then sign in once by QR in the “Agent's browser” section of the UI. The agent reads the tabs over CDP.
- **ChatGPT**: Settings → Data controls → Export. Put `conversations.json` into `/workspace/inbox/chatgpt/`.

## In the browser

OpenComma shows what Codex does natively, not only text: generated images, images it looks at, shell commands with output, file edits, web searches, plans and tool calls. You can attach images, audio and files (button, drag-and-drop or paste) and record a voice message; they reach Codex as native image and audio input. A message sent while OpenComma is working is steered into the running turn.

## Status

Prototype running on a live VM. The live audit (`tests/live/audit.mjs`) passes: model pick, chat, shell tools, memory across reconnects, steering, no approvals, destructive-command guard, egress (model API reachable, metadata and direct exits blocked), ontology writes, self-awareness, image generation, vision, ACP. Still ahead:
- editing jobs from the UI (now through chat);
- realtime voice (Codex `in_app_voice`) in the browser.

## License

MIT. Includes Paddock code (MIT) and ontoship skills (MIT, `harness/skills/ONTOSHIP-LICENSE`).
