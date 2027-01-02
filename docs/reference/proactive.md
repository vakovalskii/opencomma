---
node_type: reference
title: Proactive work — jobs, what they write and how the person hears about it
description: "Background jobs, the agent's own schedule, where results are stored, which of them become notifications."
service: _platform
status: active
updated: 2027-01-01
links:
  documents: [../../proactive/proactive.mjs, ../../proactive/builtin-jobs.json, ../../web/components/notifications.tsx]
  relates_to: [architecture.md, onboarding.md, ../services/web/README.md]
---

# Proactive work

`proactive-<user>` is a cron daemon: it opens a turn in the user's harness over ACP, like any other client.

## Jobs

- Built-in: `proactive/builtin-jobs.json` (bootstrap, sources, observe, morning, curate). Text and schedule are updated with the image, on/off is the user's.
- The agent's own: it writes `/workspace/.opencomma/schedule.json`; at most 10 jobs, at most once an hour each. Its `title` is the name the person sees;
  the run id is `agent-<id>`.

Cron is read in the person's time zone: the cockpit saves it to `/workspace/.opencomma/client.json` (until then `TZ` of the container, or UTC).
The daemon writes `agent-jobs.json` (titles, schedule, time zone) to its own volume, the only one the cockpit can read.

Runs that have nothing to do are skipped before the model is called: `bootstrap` when the knowledge base exists, `sources` when there are
no new exports, no Bitrix24 data and no Telegram tab in the browser.

## Where it writes

| what | where |
|---|---|
| days, facts, people, projects | `/workspace/me` — markdown + git in the ontoship format |
| suggestions to the person | `/workspace/me/inbox/*.md`, `node_type: proposal`, `status: open` or `done` |
| the answer of every run | the `proactive-<user>` volume, `runs/<job>/<time>.md` |
| the thread itself | Codex sessions; folded under "Background work" in the chat list |

With no sources connected it only sees chats and files in `/workspace`.

## Notifications

“News and reports” in the cockpit (the sidebar or the bell) shows job results and open proposals in one feed, newest first. A proposal is dated by its
file name, because the nightly cleanup rewrites `generated.at`. Every run, quiet ones too, is in the log on the “Background jobs” page. Read marks are in `notif_seen` in `auth.db`, so devices agree.

- The preamble asks for exactly "Нового нет" when there is nothing to tell. Such a run is stored as `ok` and not shown.
- Otherwise the run header is `ok · notify`. An error is shown only until the job succeeds again.
- Built-in jobs without `notify` (bootstrap, curate) never notify unless they fail.
- "Done, dismiss" sets `status: done` in the proposal and commits it, so the agent does not suggest it again.
- The result is the turn's final answer: the ACP bridge skips messages with `phase: commentary` and returns the answer in `_meta["opencomma/answer"]`.
  An empty answer means "nothing to tell" and is not shown; a failed turn is an error, not an empty answer.
- Messengers (Telegram, webhook, ntfy) are optional: `secrets/notify/<user>.env` on the server. Telegram can also be connected by the agent when asked:
  it writes `/workspace/.opencomma/notify.json`, picked up within 15 seconds.
  Without a messenger nothing reaches a locked phone yet.
- The containers run around the clock. The schedule survives a restart; processes the agent left running in its shell do not.

## Talking through the Telegram bot

`proactive/telegram.mjs` long-polls the bot and passes messages to the agent as one Codex thread, which is also visible in the cockpit.

- Only the private chat with the configured id is served; everyone else is ignored without an answer.
- Text and photos in, plain text out. Pictures the agent makes stay in the cockpit. `/new` starts a new thread when sent directly, not when forwarded.
- The agent receives hidden links in text and photo captions. Forwarded posts keep the original timestamp and channel source when Telegram provides them; only public channels get a direct post link.
- The agent sees what was sent since the person's last message (up to three notifications) or the message being replied to.
- Messages are handled one at a time. A restart in the middle of an answer is reported to the person.
- State (offset, thread, last notifications) is in `telegram.json` in the `proactive-<user>` volume. The token is kept out of logs.
- Whoever controls the Telegram account controls the agent: see [SECURITY.md](../../SECURITY.md).

The first line of `proactive/preamble.md` also identifies background threads in `web/lib/background.ts`: change both together.
