// The invented people of tests/screenshots.mjs. Everything here is made up: names, numbers, projects.
const node = (type, title, description, body, links = "") => `---\nnode_type: ${type}\ntitle: "${title}"\ndescription: "${description}"\nstatus: active\nupdated: 2027-01-14\n${links}---\n\n# ${title}\n\n${body}\n`;
const proposal = (title, at, body) => `---\nnode_type: proposal\ntitle: "${title}"\ndescription: "${title}"\nstatus: open\nupdated: ${at.slice(0, 10)}\ngenerated:\n  by: opencomma/proactive\n  at: ${at}\n---\n\n# ${title}\n\n${body}\n`;
const command = (id, cmd, output, actions = []) => ({ id, type: "commandExecution", command: `/bin/bash -lc '${cmd}'`, aggregatedOutput: output, exitCode: 0, durationMs: 240, status: "completed", commandActions: actions });
const read = (id, names) => command(id, `cat ${names.join(" ")}`, "…", names.map((name) => ({ type: "read", name, path: name })));
const user = (text) => ({ id: "u1", type: "userMessage", content: [{ type: "text", text }] });
const say = (id, text, phase = "final_answer") => ({ id, type: "agentMessage", phase, text });
const search = (id, query) => ({ id, type: "webSearch", query, action: { type: "search", query }, results: [] });
const file = (id, path, diff) => ({ id, type: "fileChange", status: "completed", changes: [{ path, kind: { type: "add" }, diff }] });

// Quiet and noisy runs for the last two days, times in UTC.
const runs = (news, budget, brief, observed) => [
  ["agent-balcony-weather", "2027-01-14T17:00:04.120Z", news],
  ["agent-balcony-weather", "2027-01-13T17:00:03.540Z", ""],
  ["agent-balcony-weather", "2027-01-12T17:00:05.010Z", ""],
  ["agent-open-source-news", "2027-01-14T08:00:03.300Z", budget],
  ["agent-open-source-news", "2027-01-13T08:00:02.100Z", ""],
  ["morning", "2027-01-14T08:00:06.700Z", brief],
  ["observe", "2027-01-13T21:00:02.900Z", observed],
  ["observe", "2027-01-14T17:00:02.900Z", ""],
  ["sources", "2027-01-14T07:00:02.900Z", ""],
  ["curate", "2027-01-14T02:30:02.900Z", ""],
  ["bootstrap", "2027-01-14T03:15:02.900Z", ""],
];

const enTable = `# Balcony glazing: three quotes

| | A | B | C |
|---|---|---|---|
| Price | 2,450 | 2,180 | 2,690 |
| Delivery and fitting | included | 290 | included |
| **Total** | **2,450** | **2,470** | **2,690** |
| Warranty | 5 years | 2 years | 5 years |
| Earliest date | Jan 25 | Jan 20 | Feb 8 |
`;
const ruTable = `# Остекление балкона: три сметы

| | А | Б | В |
|---|---|---|---|
| Цена | 145 000 | 128 000 | 162 000 |
| Доставка и монтаж | включены | 19 000 | включены |
| **Итого** | **145 000** | **147 000** | **162 000** |
| Гарантия | 5 лет | 2 года | 5 лет |
| Ближайшая дата | 25 января | 20 января | 8 февраля |
`;

export const people = {
  en: {
    user: "alex",
    timezone: "Europe/London",
    instructions: "Answer briefly, in English. Prices in euros.\nBefore anything that costs money, ask me.",
    threads: [["Balcony quotes: which one to take", 0.3], ["Weekend hike with Sam", 5], ["Draft a talk about self-hosting", 27], ["Sort the photos from autumn", 51], ["Recipes for the week", 76]],
    chat: [
      user("I got three quotes for glazing the balcony, they are in the balcony folder. Which one should I take? And keep an eye on the weather for the fitting."),
      read("c1", ["quote-a.md", "quote-b.md", "quote-c.md"]),
      command("c2", "python3 compare.py balcony/", "A 2450\nB 2470\nC 2690\n"),
      search("c3", "window glazing installation minimum temperature sealant"),
      file("c4", "/workspace/balcony/comparison.md", enTable),
      say("c5", `**Take A.** B looks cheaper, but it leaves out delivery and fitting: with them it costs more than A and has a shorter warranty.

| | A | B | C |
|---|---|---|---|
| Total, € | **2,450** | 2,470 | 2,690 |
| Warranty | 5 years | 2 years | 5 years |
| Earliest date | Jan 25 | Jan 20 | Feb 8 |

The full table is in [comparison.md](/workspace/balcony/comparison.md).

I will check the forecast every evening at 17:00 and write only if the fitting day is at risk.`),
    ],
    jobs: [
      { id: "agent-balcony-weather", title: "Weather for the balcony fitting", cron: "0 17 * * *", prompt: "Check the forecast for January 25. Report only if it is below −5 °C or there is strong wind." },
      { id: "agent-open-source-news", title: "Self-hosting news", cron: "0 8 * * 1-5", prompt: "Find what is new in self-hosted software since yesterday. At most three items, each with a source." },
    ],
    runs: runs(
      "The weather on January 25 is fine for the fitting\n\n+3 °C, dry, light wind. Nothing to move, I will keep checking until the day itself.",
      "Two things worth reading for your talk\n\n- A guide to backups for a home server, with restore checks.\n- A comparison of ways to isolate containers, good for the second part of the talk.",
      "Today: confirm the fitting date and send Sam the route\n\n1. Company A holds January 25 until tomorrow.\n2. Sam is waiting for the hiking route, the draft is ready.",
      "Wrote down what we agreed about the balcony\n\nThe budget is up to €2,500 and the fitting should be in January. Both are now in the project notes.",
    ),
    files: {
      "me/AGENTS.md": "# Alex\n\nLives in London, works from home, hikes on weekends. Projects: [balcony](projects/balcony.md), [talk](projects/talk.md). Goals: [home office](goals/home-office.md), [share](goals/share.md).\n",
      "me/people/sam.md": node("person", "Sam", "Friend, hiking partner", "Hikes with Alex about once a month. Prefers routes up to 15 km.", "links:\n  - { rel: relates_to, to: ../habits/hiking.md }\n"),
      "me/projects/balcony.md": node("project", "Balcony", "Glazing the balcony in January", "Three quotes, company A chosen. Goal: [a warm home office](../goals/home-office.md). Budget: [up to €2,500](../prefs/money.md).", "links:\n  - { rel: relates_to, to: ../goals/home-office.md }\n"),
      "me/projects/talk.md": node("project", "Talk about self-hosting", "A talk for the local meetup in March", "Draft ready, needs examples. See [share what I learn](../goals/share.md) and [short answers](../prefs/style.md).", "links:\n  - { rel: relates_to, to: ../goals/share.md }\n"),
      "me/goals/home-office.md": node("goal", "A warm home office", "Work from the balcony by February", "Depends on the [balcony](../projects/balcony.md)."),
      "me/goals/share.md": node("goal", "Share what I learn", "One talk or article a quarter", "The next one is the [talk](../projects/talk.md)."),
      "me/prefs/money.md": node("preference", "Money", "Ask before spending, prices in euros", "Any purchase only after a yes."),
      "me/prefs/style.md": node("preference", "Style", "Short answers, the conclusion first", "No long introductions."),
      "me/habits/hiking.md": node("habit", "Hiking", "A hike once a month", "Usually with [Sam](../people/sam.md), on weekends."),
      "me/inbox/2027-01-14-route.md": proposal("Send Sam the hiking route", "2027-01-14T18:05:00Z", "The 14 km route along the river is ready, and Sam asked for it on Tuesday. Shall I prepare the message for you to send?"),
      "balcony/comparison.md": enTable,
      ".opencomma/notify.json": "{}",
    },
  },
  ru: {
    user: "sasha",
    timezone: "Europe/Moscow",
    instructions: "Отвечай коротко, по-русски. Цены в рублях.\nПеред любыми тратами спрашивай меня.",
    threads: [["Сметы на балкон: какую взять", 0.3], ["Поход с Женей на выходных", 5], ["Черновик доклада про свой сервер", 27], ["Разобрать осенние фото", 51], ["Меню на неделю", 76]],
    chat: [
      user("Прислали три сметы на остекление балкона, лежат в папке balcony. Какую взять? И последи за погодой на день монтажа."),
      read("c1", ["smeta-a.md", "smeta-b.md", "smeta-v.md"]),
      command("c2", "python3 compare.py balcony/", "А 145000\nБ 147000\nВ 162000\n"),
      search("c3", "остекление балкона минимальная температура монтажа герметик"),
      file("c4", "/workspace/balcony/comparison.md", ruTable),
      say("c5", `**Бери А.** Б выглядит дешевле, но туда не вошли доставка и монтаж: с ними выходит дороже А, а гарантия короче.

| | А | Б | В |
|---|---|---|---|
| Итого, ₽ | **145 000** | 147 000 | 162 000 |
| Гарантия | 5 лет | 2 года | 5 лет |
| Ближайшая дата | 25 января | 20 января | 8 февраля |

Полная таблица — в [comparison.md](/workspace/balcony/comparison.md).

Прогноз буду смотреть каждый вечер в 20:00 и напишу, только если день монтажа под угрозой.`),
    ],
    jobs: [
      { id: "agent-balcony-weather", title: "Погода на день монтажа", cron: "0 20 * * *", prompt: "Посмотри прогноз на 25 января. Сообщай, только если ниже −5 °C или сильный ветер." },
      { id: "agent-open-source-news", title: "Новости про свои серверы", cron: "0 11 * * 1-5", prompt: "Найди, что нового вышло для своих серверов со вчерашнего дня. Не больше трёх пунктов, каждый с источником." },
    ],
    runs: runs(
      "Погода 25 января подходит для монтажа\n\n−2 °C, сухо, слабый ветер. Переносить ничего не нужно, проверяю дальше до самого дня.",
      "Два материала пригодятся для доклада\n\n- Руководство по бэкапам домашнего сервера с проверкой восстановления.\n- Сравнение способов изоляции контейнеров: подойдёт для второй части.",
      "Сегодня: подтвердить дату монтажа и отправить Жене маршрут\n\n1. Компания А держит 25 января до завтра.\n2. Женя ждёт маршрут похода, черновик готов.",
      "Записал, о чём договорились по балкону\n\nБюджет до 150 000 ₽, монтаж нужен в январе. И то и другое теперь в заметках проекта.",
    ),
    files: {
      "me/AGENTS.md": "# Саша\n\nЖивёт в Москве, работает из дома, по выходным ходит в походы. Проекты: [балкон](projects/balcony.md), [доклад](projects/talk.md). Цели: [кабинет](goals/home-office.md), [делиться опытом](goals/share.md).\n",
      "me/people/zhenya.md": node("person", "Женя", "Напарник по походам", "Ходит с Сашей в походы примерно раз в месяц. Любит маршруты до 15 км.", "links:\n  - { rel: relates_to, to: ../habits/hiking.md }\n"),
      "me/projects/balcony.md": node("project", "Балкон", "Остеклить балкон в январе", "Три сметы, выбрана компания А. Цель: [тёплый кабинет](../goals/home-office.md). Бюджет: [до 150 000 ₽](../prefs/money.md).", "links:\n  - { rel: relates_to, to: ../goals/home-office.md }\n"),
      "me/projects/talk.md": node("project", "Доклад про свой сервер", "Доклад для митапа в марте", "Черновик готов, нужны примеры. См. [делиться опытом](../goals/share.md) и [короткие ответы](../prefs/style.md).", "links:\n  - { rel: relates_to, to: ../goals/share.md }\n"),
      "me/goals/home-office.md": node("goal", "Тёплый кабинет", "К февралю работать с балкона", "Зависит от проекта [балкон](../projects/balcony.md)."),
      "me/goals/share.md": node("goal", "Делиться опытом", "Доклад или статья раз в квартал", "Следующий — [доклад](../projects/talk.md)."),
      "me/prefs/money.md": node("preference", "Деньги", "Спрашивать перед тратами", "Любая покупка — только после «да»."),
      "me/prefs/style.md": node("preference", "Стиль", "Коротко, сначала вывод", "Без длинных вступлений."),
      "me/habits/hiking.md": node("habit", "Походы", "Поход раз в месяц", "Обычно с [Женей](../people/zhenya.md), по выходным."),
      "me/inbox/2027-01-14-route.md": proposal("Отправить Жене маршрут похода", "2027-01-14T18:05:00Z", "Маршрут на 14 км вдоль реки готов, Женя просит его со вторника. Подготовить сообщение, чтобы осталось только отправить?"),
      "balcony/comparison.md": ruTable,
      ".opencomma/notify.json": "{}",
    },
  },
};
