---
node_type: decision
title: A network per user
description: "Each user's harness, jobs and browser live in their own internal network instead of the shared core."
service: _platform
status: active
updated: 2027-01-01
links:
  relates_to: [0001-container-per-user.md, ../reference/architecture.md, ../ops/add-user.md]
---

# A network per user

With a shared `core` network one user's agent could reach another user's harness and browser by name. Now `harness-<user>`,
`proactive-<user>` and `browser-<user>` are only in the internal network `u-<user>`; `web` and `egress` join every `u-*`.
Checked both ways: by name, by IP and through the egress proxy the neighbour is unreachable.

Known gap: agents can still reach the gost API on egress (password-protected). See [SECURITY.md](../../SECURITY.md).
