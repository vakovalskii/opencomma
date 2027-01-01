---
node_type: reference
title: Onboarding — getting to know the person in conversation
description: "How the agent gets acquainted without a form: first run, one question a day, interests that become watches, and the research behind it."
service: _platform
status: active
updated: 2027-01-01
links:
  documents: [../../harness/acquaint.mjs, ../../harness/AGENTS.md, ../../web/components/welcome.tsx, ../../tests/acquaint.mjs]
  relates_to: [proactive.md, architecture.md, ../services/web/README.md]
---

# Onboarding

There is no setup form. The person's request comes first; the agent learns about them along the way.

## Flow

1. **First run.** No chats yet and no `acquaint.json`: the empty chat shows who the agent is, "Let's get acquainted" and three drafts. The input works as usual.
2. **First talk.** One question per message, at most three within the first hour: usually name, main concern, interests.
3. **Every day after.** When the work in a chat is finished, at most one question per 20 hours, as the last line of the answer.
4. **An interest is an order.** "I like to follow X" means: search now, show 2–5 items, put a watch in `schedule.json`, say when it will report.

## Who decides

The model picks the topic and the words. `acquaint` (in the harness) decides whether a question is allowed, because models are bad at counting days and refusals.

| rule | value |
|---|---|
| topics | name, focus, interests, boundaries, sources, people, goals |
| unanswered topic | asked again after 30 days, twice at most |
| two questions in a row unanswered | two weeks of silence |
| "I'd rather not say" | `skip`: the topic is closed |
| "stop asking" | `stop`: no questions until `resume` |

Counters are in `/workspace/.opencomma/acquaint.json`, the answers in `/workspace/me`. The browser writes the time zone and language to
`/workspace/.opencomma/client.json`, so the agent does not ask for them. Background jobs never ask questions; they only mark what they learned.

## Why this way

- Tutorials did not help: 70 people, four apps, success 91% with a tutorial and 94% without (not significant), and readers rated tasks harder
  ([NN/g](https://www.nngroup.com/articles/mobile-tutorials/)). So: no tour.
- Timing matters: in a study of a proactive coding assistant (18 people) help at task boundaries worked best, and a third of all proactive
  messages were ignored ([CHI 2025](https://arxiv.org/html/2502.18658v4)). So: ask after the work, and silence counts as an answer.
- Clarifying questions raise satisfaction, but people then check answers less and accept wrong ones more often
  (N=180, [2026 preprint](https://arxiv.org/abs/2611.01087)). So: say back how the answer was understood and what will change.
- Microsoft's [human-AI guidelines](https://www.microsoft.com/en-us/research/blog/guidelines-for-human-ai-interaction-design): easy dismissal, learn from
  behaviour, show the consequences of an action.
- OpenClaw's [first-run template](https://docs.openclaw.ai/reference/templates/BOOTSTRAP.md) also puts the request first and avoids a questionnaire.

The numbers in the table (20 hours, 30 days, two weeks) are our own judgement, not from these studies.
