---
node_type: runbook
title: One ChatGPT login for several users
description: "Keep auth.json in sync between two users' harness volumes; everything else stays isolated."
service: harness
status: active
updated: 2026-12-31
---

# One ChatGPT login for several users

By default every user signs in to their own ChatGPT account. To let another user work on the same account, add this to `docker-compose.override.yml`:

```yaml
services:
  share-login:
    image: opencomma-harness
    entrypoint: ["node", "/share-login.mjs", "/homes/owner", "/homes/other"]
    network_mode: none
    user: "1000:1000"
    volumes:
      - ./harness/share-login.mjs:/share-login.mjs:ro
      - harness-home-owner:/homes/owner
      - harness-home-other:/homes/other
    restart: unless-stopped
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    mem_limit: 96m
```

Then `docker compose up -d share-login` and `docker compose restart harness-other`.

Do not just copy `auth.json`: the refresh token is single-use, so one of the copies gets signed out.

What it means: limits are shared, and both agents hold a token for the same ChatGPT account. Signing out in one may sign out the other. A user who signs in to their own account is left alone.
