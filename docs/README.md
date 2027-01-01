---
node_type: index
title: docs — OpenComma knowledge base
description: "Entry point to the documentation: architecture, harnesses, services, decisions, runbooks, plan."
service: _platform
status: active
updated: 2027-01-01
---

# docs — OpenComma knowledge base

Organized the [OntoShip](https://github.com/vakovalskii/ontoship) way: markdown + a `README` index in every folder + git.
Every document has frontmatter with `node_type`; links are typed.

- [reference/architecture.md](reference/architecture.md) — how the pieces connect, isolation, where state lives
- [reference/proactive.md](reference/proactive.md) — background jobs, where they write, notifications
- [reference/onboarding.md](reference/onboarding.md) — getting to know the person in conversation, interests that become watches
- [reference/harness-protocol.md](reference/harness-protocol.md) — the web UI protocol, adapters, switching harnesses
- [services/](services/README.md) — one folder per service: web, egress, harness, edge
- [decisions/](decisions/README.md) — architecture decision records (ADR)
- [ops/](ops/README.md) — deploy, new user, gotchas
- [plans/roadmap.md](plans/roadmap.md) — what is done, what is in progress, what is next
