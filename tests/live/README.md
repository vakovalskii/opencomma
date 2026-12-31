# Live audit

`audit.mjs` drives the real agent in a user's harness and prints PASS/FAIL per check: model pick, chat, shell tools,
memory across reconnects, steering, no approvals, destructive-command guard, egress, ontology, self-awareness,
image generation, vision, ACP, and (with `LONG=1`) a long autonomous task capped at 2 hours.

Run it on the server, from the user's own network `u-<user>`, after the model sign-in:

```bash
docker run --rm --network opencomma_u-me -v $PWD/tests/live:/t:ro -v $PWD/secrets/tokens:/tok:ro \
  -e U=me --entrypoint node opencomma-harness /t/audit.mjs
# a subset: -e ONLY=imagegen,vision   the long task: -e ONLY=long -e LONG=1
```

It uses the user's real model quota and writes into `/workspace/audit` and a test node in `/workspace/me`.
