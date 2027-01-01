---
node_type: decision
title: One interface — the cockpit
description: "Why the separate /dot chat was removed and its sections moved into the cockpit."
service: web
status: active
updated: 2027-01-01
links:
  relates_to: [../services/web/README.md, ../reference/proactive.md]
---

# One interface — the cockpit

There were two chats: the cockpit (`/`) and a simple one (`/dot`). Every feature had to be built twice, and they drifted apart.
`/dot` was removed and redirects to `/`; its sections (space, connectors, reports, jobs, browser, proxy) are in the cockpit sidebar.

The price: steering existed only in `/dot` and was lost in the move until 2027-01-01. When removing an interface, first list what only it can do.
