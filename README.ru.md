# OpenComma

[English](README.md) · **Русский** · [中文](README.zh.md)

**Открытый self-hosted личный агент, который работает в фоне.** Идея как у Dots от OpenAI: один постоянный агент на человека, своя машина, регулярные задачи и память. Только всё ваше: сервер, данные и модель.

- **Под капотом Codex CLI без изменений.** Чат идёт через `codex app-server`, фоновые задачи и IDE — через ACP: свой шлюз переводит ACP в тот же app-server, стороннего адаптера, который отстаёт от Codex, нет.
- **Проактивный.** Регулярные задачи сами подтягивают переписки, ведут онтологию «всё про пользователя» и приносят предложения в ленту.
- **Онтология — это markdown + git** в формате [ontoship](https://github.com/vakovalskii/ontoship): люди, проекты, предпочтения, привычки, цели, дни, инбокс. Её можно читать и править руками.
- **Универсальный слой интеграции — ACP.** Тот же агент с той же памятью подключается к bb, Zed, JetBrains и Orca через `opencomma-acp`.
- **Изоляция.** Отдельный контейнер на пользователя под gVisor, без прямого интернета (выход только через egress-прокси), вход по паролю и 2FA.

Архитектура одной страницей: [docs/architecture.html](docs/architecture.html).

Основа — веб-кокпит Paddock (MIT): кокпит на 4 чата лежит на `/`, Dot — на `/dot`.

## OpenComma и OpenDots

[OpenDots](https://github.com/CopilotKit/OpenDots) — открытый шаблон агентов в духе Dots от CopilotKit. С 19.12.2026 не развивается, живёт как скин в OpenBot.

| | **OpenComma** | **OpenDots** |
|---|---|---|
| Движок агента | Codex CLI без изменений | свой цикл на TanStack AI + CopilotKit runtime |
| Где переписки | на вашем сервере | CopilotKit Intelligence (облако или локально со входом в CopilotKit) |
| Память о вас | онтология в markdown + git: люди, проекты, привычки, цели | заданные пользователем предпочтения + скиллы через Intelligence |
| Работа в фоне | cron-задачи: источники, наблюдение, утренний бриф, ночная уборка | ходы по расписанию с повтором после проверки |
| Подключение к инструментам | **ACP**: bb, Zed, JetBrains, Orca | Slack через Channels SDK |
| Изоляция | контейнер на пользователя, gVisor, выход только через egress | отдельные контейнеры приложения и браузера, права на инструменты |
| Закрытые API моделей | цепочка прокси с переключением | не описано |
| Пользователи | несколько, 2FA | один владелец |
| Голос, страницы | нет | звонки, Spaces с редактором страниц |

Полное сравнение и что берём у них: [docs/reference/opendots-comparison.ru.md](docs/reference/opendots-comparison.ru.md).

## Что внутри

| папка | что |
|---|---|
| `web/` | Next.js: Dot (`/dot`), кокпит, вход с 2FA, WS-мост чата, вход `/acp` для интеграций, `/api/proactive` |
| `harness/` | образ харнесса: Codex CLI, ACP-шлюз (`acp-bridge.mjs`), скиллы ontoship, импортёры |
| `harness/importers/` | Bitrix24 (вебхук `im`), экспорт Telegram (JSON), экспорт ChatGPT (`conversations.json`) |
| `proactive/` | планировщик: cron, ACP-клиент, встроенные задачи (`builtin-jobs.json`), общая инструкция (`preamble.md`) |
| `clients/` | `opencomma-acp` — stdio ACP-агент для IDE и оболочек |
| `users/_template.yml` | сервисы пользователя: `harness-*`, `proactive-*`, по желанию `browser-*` |
| `edge/`, `docker-compose.yml` | nginx-вход, web, egress (gost) |
| `docs/` | база знаний в формате ontoship |

## Встроенные фоновые задачи

| id | когда | что делает |
|---|---|---|
| `bootstrap` | каждый час | создаёт или чинит `/workspace/me` |
| `sources` | каждые 15 мин | Bitrix24, новые экспорты Telegram и ChatGPT, живой Telegram из браузера → `/workspace/sources` |
| `observe` | каждые 30 мин | устойчивые факты из чатов, кода и источников → онтология, сводка дня |
| `morning` | будни 9:00 | 1–3 предложения на сегодня в `inbox/` |
| `curate` | 3:30 | дубли, устаревшие факты, индексы и граф |

Свою задачу можно добавить из контейнера: `docker compose exec proactive-<user> node proactive.mjs add <id> "<cron>" "<задача>"`. Есть также команды `list`, `run <id>`, `enable` и `disable`.

Без человека агент ничего не отправляет, не удаляет, не тратит деньги и не пушит. Разрешения «один раз» он принимает сам, всё остальное отклоняется, и агент кладёт предложение в инбокс.

## Запуск

Нужно:
- **ВМ**: Ubuntu 24.04, 2 vCPU / 4 ГБ / 40 ГБ на одного-двух человек, Docker с compose plugin.
- **gVisor**: поставить `runsc` и прописать его в `/etc/docker/daemon.json` с `"runtimeArgs": ["--network=host"]`. Это сетевое пространство самого контейнера, а не хоста: без этого флага под gVisor не работает внутренний DNS Docker, и харнесс не видит `egress`. Затем перезапустить Docker и задать `HARNESS_RUNTIME=runsc` в `.env`. На маленькой ВМ ещё задать `HARNESS_CPUS` и `HARNESS_MEM`.
- **Домен**: например `dot.example.com`, A-запись на IP ВМ. TLS выпускает Caddy или Traefik на хосте и проксирует на `127.0.0.1:8088`. Тот же адрес задаётся в `PUBLIC_URL` в `secrets/web.env`: без него браузерный WebSocket отклоняется (защита от CSWSH).
- **Модель**: вход в ChatGPT по device-code из UI или любой OpenAI-совместимый провайдер с Responses API.

```bash
git clone https://github.com/<you>/opencomma && cd opencomma
mkdir -p secrets/egress && cp docs/ops/web.env.example secrets/web.env   # PUBLIC_URL, BETTER_AUTH_SECRET
cp docs/ops/gost.yaml.example secrets/egress/gost.yaml                     # прокси: см. «Прокси»
./add-user.sh me --admin            # токены харнесса и интеграции, users/me.yml
EDGE_BIND=127.0.0.1 docker compose up -d --build
docker compose exec web npm run create-user -- me@hub.local '<пароль>'
```

Затем откройте `https://dot.example.com/dot`.

Подробнее: [docs/ops/deploy.md](docs/ops/deploy.md) (деплой унаследован от Paddock).

## Прокси (egress)

Харнессы, веб и браузер выходят в интернет только через контейнер `egress` (gost). У самих харнессов внешней сети нет: они живут в `internal`-сети.
- **Конфиг**: `mkdir -p secrets/egress && cp docs/ops/gost.yaml.example secrets/egress/gost.yaml`.
- **Режимы**:
  - напрямую, если ВМ стоит там, где API моделей доступны: уберите `chain`;
  - через цепочку внешних HTTP/SOCKS5-прокси с переключением, если API закрыты.
- **Всегда закрыты**: LAN, хост и метаданные облака (`169.254.169.254`).
- **Управление**: прокси правятся на лету в UI (Настройки → Прокси) через API gost `:18080`. Пароль от API задаётся в двух местах: в `gost.yaml` и в `secrets/web.env` (`GOST_API_PASS`).
- **Проверено с gost 3.3.2**: внешний сайт отвечает 200, LAN и метаданные — 503.

## Подключить агента к IDE (ACP)

```bash
npm i -g ./clients            # или npx opencomma-acp
export OPENCOMMA_URL=wss://dot.example.com/acp
export OPENCOMMA_TOKEN=$(cat secrets/integrations/me.token)
```

- **bb, Zed, JetBrains**: добавьте ACP-агента с командой `opencomma-acp` и этими переменными окружения.
- **Orca и любой терминал**: та же команда как CLI-агент.

Агент, память и онтология живут на сервере, поэтому везде отвечает один и тот же Dot.

## Источники

- **Bitrix24**: входящий вебхук со scope `im`. Задайте `BITRIX24_WEBHOOK` в окружении харнесса.
- **Telegram, архив**: Telegram Desktop → Export, формат JSON. Положите `result.json` в `/workspace/inbox/telegram/`.
- **Telegram, живая сессия**: `docker compose --profile browser up -d browser-<user>`, один раз войти по QR через KasmVNC (по SSH-туннелю). Агент читает вкладки через CDP.
- **ChatGPT**: Settings → Data controls → Export. Положите `conversations.json` в `/workspace/inbox/chatgpt/`.

## Статус

Прототип. Что уже работает и проверено: сборка образов, ACP-мост, планировщик (ход через тестового ACP-агента), stdio-клиент, cron, типы веба. Что ещё впереди:
- проверка на живой ВМ;
- вход в браузер без SSH-туннеля;
- редактирование задач из UI;
- просмотр онтологии в UI (граф ontoship);
- уведомления в Telegram.

## Лицензия

MIT. Включает код Paddock (MIT) и скиллы ontoship (MIT, `harness/skills/ONTOSHIP-LICENSE`).
