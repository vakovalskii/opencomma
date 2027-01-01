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
- The agent's own: it writes `/workspace/.opencomma/schedule.json`; at most 10 jobs, at most once an hour each. Shown as `agent-<id>`.

## Where it writes

| what | where |
|---|---|
| days, facts, people, projects | `/workspace/me` — markdown + git in the ontoship format |
| suggestions to the person | `/workspace/me/inbox/*.md`, `node_type: proposal`, `status: open` or `done` |
| the answer of every run | the `proactive-<user>` volume, `runs/<job>/<time>.md` |
| the thread itself | Codex sessions; folded under "Background work" in the chat list |

With no sources connected it only sees chats and files in `/workspace`.

## Notifications

The bell in the cockpit shows open proposals and job results. Read marks are in `notif_seen` in `auth.db`, so devices agree.

- The preamble asks for exactly "Нового нет" when there is nothing to tell. Such a run is stored as `ok` and not shown.
- Otherwise the run header is `ok · notify`. An error is shown only until the job succeeds again.
- Built-in jobs without `notify` (bootstrap, curate) never notify unless they fail.
- "Done, dismiss" sets `status: done` in the proposal and commits it, so the agent does not suggest it again.
- The result is the turn's final answer: the ACP bridge skips messages with `phase: commentary` and returns the answer in `_meta["opencomma/answer"]`.
  An empty answer means "nothing to tell" and is not shown; a failed turn is an error, not an empty answer.
- Messengers (Telegram, webhook, ntfy) are optional: `secrets/notify/<user>.env` on the server. Telegram can also be connected by the agent when asked:
  it writes `/workspace/.opencomma/notify.json`, the scheduler reads it on every send. One way only: the bot does not take replies.
  Without a messenger nothing reaches a locked phone yet.
- The containers run around the clock. The schedule survives a restart; processes the agent left running in its shell do not.

The first line of `proactive/preamble.md` also identifies background threads in `web/lib/background.ts`: change both together.
