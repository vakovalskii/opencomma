# OpenComma

[English](README.md) · **Русский** · [中文](README.zh.md)

**Открытый self-hosted личный агент, который работает в фоне.** Идея как у Dots от OpenAI: один постоянный агент на человека, своя машина, регулярные задачи и память. Только всё ваше: сервер, данные и модель.

- **Под капотом Codex CLI без изменений.** Чат идёт через `codex app-server`, фоновые задачи и IDE — через ACP: свой шлюз переводит ACP в тот же app-server, стороннего адаптера, который отстаёт от Codex, нет.
- **Проактивный.** Регулярные задачи сами подтягивают переписки, ведут онтологию «всё про пользователя» и приносят предложения в ленту.
- **Онтология — это markdown + git** в формате [ontoship](https://github.com/vakovalskii/ontoship): люди, проекты, предпочтения, привычки, цели, дни, инбокс. Её можно читать и править руками.
- **Универсальный слой интеграции — ACP.** Тот же агент с той же памятью подключается к bb, Zed, JetBrains и Orca через `opencomma-acp`.
- **Изоляция.** Отдельный контейнер на пользователя под gVisor, без прямого интернета (выход только через egress-прокси), вход по паролю и 2FA.

Архитектура одной страницей: [docs/architecture.html](docs/architecture.html). Безопасность и аудит: [SECURITY.md](SECURITY.md).

Основа — веб-кокпит Paddock (MIT).

## Как это выглядит

<img src="docs/images/ru-chat.webp" alt="Чат: агент читает файлы, выполняет команды, ищет в сети и отвечает таблицей" width="100%">

### Первый запуск

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/ru-login.webp" alt="1. Войдите" width="100%">

**1. Войдите** с почтой и паролем, которые создали при установке.

</td>
<td width="50%" valign="top">

<img src="docs/images/ru-model.webp" alt="2. Подключите модель" width="100%">

**2. Подключите модель**: Настройки → ChatGPT → «Получить код». Откройте ссылку и введите код; или вставьте API-ключ OpenAI.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/ru-welcome.webp" alt="3. Познакомьтесь" width="100%">

**3. Познакомьтесь** с агентом или сразу дайте ему дело.

</td>
<td width="50%" valign="top">

<img src="docs/images/ru-connections.webp" alt="4. Подключите источники" width="100%">

**4. Подключите источники** в разделе «Подключения»: Telegram-бота, историю чатов, выгрузку ChatGPT, Bitrix24.

</td>
</tr>
</table>

### Каждый день

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/ru-news.webp" alt="Новости и отчёты" width="100%">

**Новости и отчёты**: что агент нашёл и что предлагает, свежее сверху.

</td>
<td width="50%" valign="top">

<img src="docs/images/ru-jobs.webp" alt="Фоновые задачи" width="100%">

**Фоновые задачи**: за чем он следит, когда, и журнал каждого запуска. Добавить или изменить задачу можно в чате.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/ru-memory.webp" alt="Память" width="100%">

**Память**: что он о вас знает, в виде графа markdown-файлов.

</td>
</tr>
</table>

### Типовые настройки

Настройки открываются шестерёнкой слева внизу. Что обычно задают один раз:

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/ru-settings-codex.webp" alt="Codex" width="100%">

</td>
<td valign="top">

**Codex**

Модель и усилие по умолчанию, веб-поиск, свои инструкции. «Никогда не спрашивать» и полный доступ здесь нормальны: песочница — это сам контейнер.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/ru-settings-proxy.webp" alt="Прокси (только админ)" width="100%">

</td>
<td valign="top">

**Прокси** (только админ)

Нужны, если там, где стоит сервер, API моделей закрыты. Сначала берётся верхний, остальные запасные. Прокси для браузера агента — в разделе «Прокси» в боковой панели.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/ru-settings-2fa.webp" alt="Вход" width="100%">

</td>
<td valign="top">

**Вход**

Смена пароля и 2FA: введите пароль, отсканируйте QR в Authy или Google Authenticator, сохраните резервные коды.

</td>
</tr>
</table>

### На телефоне

Откройте сайт на телефоне и добавьте на главный экран: он работает как приложение.

<img src="docs/images/ru-phone-chat.webp" alt="На телефоне" width="280"> <img src="docs/images/ru-phone-news.webp" alt="На телефоне" width="280">

<sub>Человек и данные на картинках вымышлены. Переснять: <code>node tests/screenshots.mjs</code>.</sub>

## Почему запятая

Точка заканчивает предложение, запятая продолжает. Агент тоже продолжает: помнит, на чём вы остановились, и идёт дальше. А ещё *comma* созвучна с комой, в которую обычный ассистент впадает, как только закрыли вкладку. Этот не впадает: задачи по расписанию идут, пока вы спите.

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

Полное сравнение и что берём у них: [docs/reference/opendots-comparison.ru.md](docs/reference/opendots-comparison.ru.md). С Hermes Agent, OpenAI Dots, OpenClaw, Manus, OpenHands и Agent Zero: [docs/reference/vm-agents-comparison.ru.md](docs/reference/vm-agents-comparison.ru.md).

## Что внутри

| папка | что |
|---|---|
| `web/` | Next.js: кокпит (до 4 чатов, фоновые задачи, браузер, прокси), вход с 2FA, WS-мост чата, вход `/acp` для интеграций, `/api/proactive` |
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
| `bootstrap` | 4:15 | создаёт или чинит `/workspace/me` |
| `sources` | 8:00, 20:00 | Bitrix24, новые экспорты Telegram и ChatGPT, живой Telegram из браузера → `/workspace/sources` |
| `observe` | 10:00, 14:00, 18:00, 22:00 | устойчивые факты из чатов, кода и источников → онтология, сводка дня |
| `morning` | будни 9:00 | 1–3 предложения на сегодня в `inbox/` |
| `curate` | 3:30 | дубли, устаревшие факты, индексы и граф |

Время — по часовому поясу вашего браузера.

Свою задачу можно добавить из контейнера: `docker compose exec proactive-<user> node proactive.mjs add <id> "<cron>" "<задача>"`. Есть также команды `list`, `run <id>`, `enable` и `disable`.

Агент работает без пошаговых подтверждений: один ход длится до 2 часов, потом прерывается. Жёсткие границы остаются: без явного «да» он ничего не отправляет от вашего имени, не удаляет ваше, не тратит деньги и не пушит; разрушительные команды отсекают правила харнесса (`harness/opencomma.rules`). Всё, что требует вас, становится предложением в `inbox/`.

**Уведомления** уходят в любой мессенджер: Telegram-бот, любой входящий вебхук (Slack, Mattermost, Discord, Rocket.Chat, Bitrix24) или пуш ntfy. Скопируйте `docs/ops/notify.env.example` в `secrets/notify/<user>.env`; проверка: `docker compose exec proactive-<user> node proactive.mjs notify-test`. Отправляются задачи с `"notify": true` (утренняя сводка, наблюдения) и каждый упавший запуск.

**Разговор в Telegram:** попросите агента подключить бота и дайте токен от @BotFather. Дальше пишите боту текст и фото, агент ответит там же. Бот слушает только ваш личный чат.

## Установка через агента

Отдайте это Claude Code, Codex или любому кодинг-агенту с SSH-доступом к свежей ВМ:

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

После первого входа OpenComma предложит включить 2FA, а затем войти в ChatGPT (device code) или добавить другого провайдера модели.

## Хостинг

Подойдёт любая KVM-ВМ с Ubuntu 22.04/24.04: gVisor работает в режиме `systrap`, вложенная виртуализация не нужна.

| провайдер | заметки |
|---|---|
| **Timeweb Cloud** | проверено (ru-2, 2 vCPU / 4 ГБ, 3 640 ₽/мес). IP российские: для API моделей нужен слой upstream-прокси |
| Selectel, VK Cloud, Yandex Cloud | как Timeweb: хорошо для данных в России, upstream-прокси обязателен |
| Hetzner Cloud | самый дешёвый в ЕС (CX22/CPX21), API моделей доступны напрямую |
| DigitalOcean, Vultr, Linode (Akamai), Scaleway, OVHcloud | прямой доступ к API моделей, почасовая оплата |
| AWS EC2 / Lightsail, Google Compute Engine, Azure | работает; в GCP gVisor есть и нативно, в GKE Sandbox |
| свой сервер (NUC, домашний) | работает; для TLS поставьте за Caddy или туннель |

Сколько ресурсов нужно — в разделе «Масштабирование» ниже.

## Запуск вручную

Нужно:
- **ВМ**: Ubuntu 24.04, 2 vCPU / 4 ГБ / 40 ГБ на одного-двух человек, Docker с compose plugin.
- **gVisor**: поставить `runsc` и прописать его в `/etc/docker/daemon.json` с `"runtimeArgs": ["--network=host"]`. Это сетевое пространство самого контейнера, а не хоста: без этого флага под gVisor не работает внутренний DNS Docker, и харнесс не видит `egress`. Затем перезапустить Docker и задать `HARNESS_RUNTIME=runsc` в `.env`. На маленькой ВМ ещё задать `HARNESS_CPUS` и `HARNESS_MEM`.
- **Домен**: например `comma.example.com`, A-запись на IP ВМ. TLS выпускает Caddy или Traefik на хосте и проксирует на `127.0.0.1:8088`. Тот же адрес задаётся в `PUBLIC_URL` в `secrets/web.env`: без него браузерный WebSocket отклоняется (защита от CSWSH).
- **Модель**: вход в ChatGPT по device-code из UI или любой OpenAI-совместимый провайдер с Responses API.

```bash
git clone https://github.com/<you>/opencomma && cd opencomma
mkdir -p secrets/egress && cp docs/ops/web.env.example secrets/web.env   # PUBLIC_URL, BETTER_AUTH_SECRET
cp docs/ops/gost.yaml.example secrets/egress/gost.yaml                     # прокси: см. «Прокси»
./add-user.sh me --admin            # токены харнесса и интеграции, users/me.yml
EDGE_BIND=127.0.0.1 docker compose up -d --build
docker compose exec web npm run create-user -- me@hub.local '<пароль>'
```

Затем откройте `https://comma.example.com`.

Подробнее: [docs/ops/deploy.md](docs/ops/deploy.md) (деплой унаследован от Paddock).

## Изоляция

Рекомендуемая схема — **ВМ → Docker → gVisor**, по контейнеру на пользователя:

| слой | от чего защищает |
|---|---|
| ВМ | другие ваши нагрузки и ваш ноутбук не делят ядро с агентом |
| gVisor (`runsc`) | системные вызовы агента попадают в пользовательское ядро gVisor, а не в ядро хоста: для побега из контейнера нужен баг в gVisor и ещё баг в хосте |
| Docker | без root (uid 1000), `cap_drop: ALL`, `no-new-privileges`, лимиты CPU и памяти, нет сокета Docker |
| сеть | харнессы сидят в `internal`-сети: наружу пути нет вовсе, кроме прокси `egress`; LAN, хост и метаданные облака там закрыты |
| секреты | харнесс видит только свой capability-токен; ключи модели лежат в его собственном `auth.json`; секреты веба и тома других пользователей не примонтированы |
| веб | пароль + TOTP 2FA, проверка origin у WebSocket (`PUBLIC_URL`), отдельные токены интеграций для ACP у каждого пользователя |

Внутри своего контейнера агент свободен: собственная песочница Codex выключена (`danger-full-access`), потому что песочница — это и есть контейнер, и пошаговых подтверждений нет. Худшее, что может натворить запутавшийся агент, — испортить своё рабочее пространство и свой аккаунт модели.

## Масштабирование

Один агент = `harness-<user>` + `proactive-<user>` (+ по желанию `browser-<user>`). Замеры на тестовой ВМ:

| | в простое | во время хода |
|---|---|---|
| харнесс (Codex app-server + ACP-шлюз) | ~250 МБ RAM, CPU ~0 | 0,5–1 ГБ, 1 vCPU, пока выполняет команды |
| proactive (планировщик) | ~30 МБ, потолок 128 МБ | так же |
| браузер (Chromium, по желанию) | ~400 МБ | до 2 ГБ |
| диск | образ 1,4 ГБ, общий для всех; ~200 МБ на пользователя + его данные | |

Прикидка: **ВМ на 4 ГБ — 2–3 агента, 8 ГБ — 6–8, 16 ГБ — 12–15** (ходы редко пересекаются; задайте `HARNESS_MEM` и `HARNESS_CPUS`). Человек добавляется через `./add-user.sh <имя>` и `docker compose up -d`; у каждого свои тома, токен и задачи. Когда одной ВМ мало, разнесите пользователей по нескольким ВМ за одним доменом (маршрутизируйте `/acp` и WebSocket по пользователю) или перенесите пользовательский compose-файл в Kubernetes с `runtimeClassName: gvisor`.

**Как живёт агент.** Контейнер харнесса работает постоянно (`restart: unless-stopped`). В его домашнем томе — вход в модель, треды и скиллы; в `/workspace` — онтология и источники. Пересоздание или обновление образа ничего не теряет. Планировщик будит агента по cron через ACP; браузер и IDE работают с теми же тредами Codex.

## Сетевые слои

1. **Upstream-прокси (обязателен там, где API моделей закрыты).** `egress` (gost) — единственный выход наружу. С цепочкой HTTP/SOCKS-прокси или клиентом VLESS/Xray рядом агент может жить на российской ВМ и всё равно доставать до OpenAI.
2. **Резидентный прокси для браузера.** Маркетплейсы и доски объявлений (Авито, Ozon и т. п.) блокируют IP дата-центров. Дайте браузеру свою цепочку через резидентный или домашний прокси: второй сервис gost `:8081` в `docs/ops/gost.yaml.example`, в `.env` задайте `BROWSER_PROXY=egress:8081`. Трафик модели остаётся на первой цепочке.
3. **Замена модели.** Codex работает с любым OpenAI-совместимым провайдером с Responses API, так что подписку ChatGPT можно заменить на vLLM, SGLang или Ollama с Qwen, DeepSeek или другой открытой моделью — на своём GPU-сервере или у провайдера:

   ```toml
   # ~/.codex/config.toml in the harness (Settings → Codex in the UI)
   model = "qwen3-coder"
   model_provider = "local"
   [model_providers.local]
   name = "local vLLM"
   base_url = "http://gpu-box:8000/v1"
   wire_api = "responses"
   ```

   Добавьте хост провайдера в bypass или цепочку gost, чтобы харнесс до него доставал.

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

ACP обслуживает наш собственный шлюз (`harness/acp-bridge.mjs`): снаружи он говорит по ACP, внутри — с Codex app-server, поэтому ACP-сессия — это обычный тред Codex с той же памятью, скиллами и онтологией, что и в веб-чате. Картинки в промптах, вызовы инструментов, планы и отмена прокидываются.

```bash
npm i -g ./clients            # или npx opencomma-acp
export OPENCOMMA_URL=wss://comma.example.com/acp
export OPENCOMMA_TOKEN=$(cat secrets/integrations/me.token)
```

- **bb, Zed, JetBrains**: добавьте ACP-агента с командой `opencomma-acp` и этими переменными окружения.
- **Orca и любой терминал**: та же команда как CLI-агент.

Агент, память и онтология живут на сервере, поэтому везде отвечает один и тот же OpenComma.

## Источники

- **Bitrix24**: входящий вебхук со scope `im`. Задайте `BITRIX24_WEBHOOK` в окружении харнесса.
- **Telegram, архив**: Telegram Desktop → Export, формат JSON. Положите `result.json` в `/workspace/inbox/telegram/`.
- **Telegram, живая сессия**: `docker compose --profile browser up -d browser-<user>`, затем один раз войти по QR в разделе «Браузер агента» в интерфейсе. Агент читает вкладки через CDP.
- **ChatGPT**: Settings → Data controls → Export. Положите `conversations.json` в `/workspace/inbox/chatgpt/`.

## В браузере

OpenComma показывает то, что Codex делает нативно, а не только текст: сгенерированные картинки, картинки, которые он разглядывает, shell-команды с выводом, правки файлов, веб-поиск, планы и вызовы инструментов. Можно приложить картинки, аудио и файлы (кнопкой, перетаскиванием или вставкой) и записать голосовое; в Codex они приходят как нативный ввод картинок и аудио. Сообщение, отправленное, пока OpenComma работает, вливается в текущий ход.

## Статус

Прототип, работает на живой ВМ. Живой аудит (`tests/live/audit.mjs`) проходит: выбор модели, чат, shell-инструменты, память между переподключениями, steering, работа без подтверждений, защита от разрушительных команд, egress (API модели доступен, метаданные и прямые выходы закрыты), запись в онтологию, самоосознание, генерация картинок, зрение, ACP. Что ещё впереди:
- редактирование задач из UI (сейчас через чат);
- голос в реальном времени (Codex `in_app_voice`) в браузере.

## Лицензия

MIT. Включает код Paddock (MIT) и скиллы ontoship (MIT, `harness/skills/ONTOSHIP-LICENSE`).
