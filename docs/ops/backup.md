---
node_type: runbook
title: Backup — encrypted daily copy to a NAS
description: "What is copied, who can read it, how to set it up and how to restore."
service: _platform
status: active
updated: 2027-01-01
links:
  documents: [../../ops/backup/dump.sh, ../../ops/backup/pull.py, ../../ops/backup/sqlite_copy.py]
  relates_to: [deploy.md, gotchas.md]
---

# Backup

The server builds and encrypts the copy, a machine next to the NAS pulls it once a day. The server has no access to the NAS network,
the pulling machine cannot decrypt, and its SSH key can only run `dump.sh ssh`.

**Inside:** every user's volumes (Codex home with chats and sign-in, workspace with the knowledge base, job log, browser profile), the
login database, `secrets/`, `.env`, `users/*.yml`. **Not inside:** caches, builds, images — they are rebuilt.

SQLite files are live, so clean checked copies are in `./sqlite/` of the archive; use those when restoring.

## Set up

1. Where the private key will live (not on the server): `gpg --quick-generate-key 'OpenComma backup' rsa4096 encrypt never`, export both keys.
   **Without the private key the copies are useless: keep a second copy of it in a password manager.**
2. Server: public key → `/etc/opencomma-backup.pub.asc`; copy `dump.sh` and `sqlite_copy.py` to `/usr/local/lib/opencomma-backup`
   (owned by root: they run as root, the repository does not belong to root).
   `/etc/opencomma-backup.conf`: `ALERT_CONTAINER=opencomma-proactive-<user>-1`, `EXTRA=(/etc/caddy)`.
3. Pulling machine: `pull.py`, its own SSH key, `pull.json` (see the docstring), `curl.conf` with the NAS user.
4. Server, root's `authorized_keys`: `restrict,from="<its address>",command="/usr/local/lib/opencomma-backup/dump.sh ssh" ssh-ed25519 …`
5. Cron: pull daily; on the server `dump.sh check` daily — it messages the owner if no verified copy arrived for 36 hours.

Kept on the NAS: 14 daily and 8 weekly copies. Every upload is read back and compared by SHA-256. The latest copy also stays on the server.

## Restore

```bash
gpg --decrypt opencomma-<date>.tar.zst.gpg | zstd -d | tar -x -C <empty folder>
```

On a new server: clone the repository at the commit from `./commit`, put `secrets/`, `.env`, `users/` in place, `docker compose create`, stop
everything, copy each `<volume>/_data` into the volume of the same name with owners kept, then the matching files from `./sqlite/` over them
(without the old `-wal` and `-shm`), and start.
