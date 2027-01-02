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
- Text and photos in, plain text out. Pictures the agent makes stay in the cockpit. `/new` starts a new thread.
- The agent sees what was sent since the person's last message (up to three notifications) or the message being replied to.
- Messages are handled one at a time. A restart in the middle of an answer is reported to the person.
- State (offset, thread, last notifications) is in `telegram.json` in the `proactive-<user>` volume. The token is kept out of logs.
- Whoever controls the Telegram account controls the agent: see [SECURITY.md](../../SECURITY.md).

## Google Calendar (optional)

In the private Telegram chat, ask for a dated event in your own words. OpenComma shows the title, start, end and destination calendar before writing. Tap **Create** or **Cancel**; approvals expire after 15 minutes. The times in the preview use the same time zone as background jobs. Events use the selected calendar's default reminder settings.

1. Enable the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) in your own Google Cloud project. Use an OAuth client and obtain an offline refresh token with `https://www.googleapis.com/auth/calendar.events.owned` for the Google account that owns the target calendar. For instance, [Google OAuth Playground](https://developers.google.com/oauthplayground) can issue it using your own web client registered with `https://developers.google.com/oauthplayground` as a redirect URI.
2. In `secrets/notify/<user>.env`, set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` explicitly, plus `GOOGLE_CALENDAR_ID` (from the calendar's settings), `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, and `GOOGLE_CALENDAR_REFRESH_TOKEN`. The agent-configured bot in the workspace is not an approval channel. Do not copy these settings into a harness or commit them.
3. Rebuild and recreate only that user's proactive service: `docker compose up -d --build proactive-<user>`. If using a restricted egress proxy, allow `oauth2.googleapis.com` and `www.googleapis.com`.

The agent writes a proposal tied to the current Telegram turn in `/workspace/.opencomma/calendar-proposal.json`. Clicking **Create** uses the exact values shown, not the current contents of that file. The trusted proactive container owns the OAuth credentials and writes only the approved event. Repeating an approval after a lost response does not create another event. Leaving the Google variables unset keeps the integration off.

The first line of `proactive/preamble.md` also identifies background threads in `web/lib/background.ts`: change both together.
