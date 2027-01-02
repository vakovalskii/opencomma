import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

if (process.argv[2] === "stub") {
  createServer(async (req, res) => {
    const expected = req.method === "POST" ? "Bearer fixture-add" : "Bearer fixture-read";
    if (req.headers.authorization !== expected) return res.writeHead(401).end();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.writeHead(req.method === "POST" ? 201 : 200, { "content-type": "application/json" });
    res.end(JSON.stringify({ url: req.url, body: Buffer.concat(chunks).toString() }));
  }).listen(3000, "0.0.0.0");
} else if (process.argv[2] === "check") {
  const url = "http://gateway:8080";
  const root = "/scenario";
  const get = (path) => fetch(url + path, { headers: { authorization: "Bearer untrusted" } });
  const add = (path = "/api/v1/bookmarks", host = url) => fetch(host + path, {
    method: "POST", headers: { authorization: "Bearer untrusted", "content-type": "application/json" }, body: '{"type":"text","text":"fixture"}',
  });
  for (let n = 0;; n++) {
    try { if ((await get("/ready")).status === 404) break; } catch {}
    if (n === 40) throw new Error("Gateway not reachable");
    await delay(50);
  }
  const search = "/api/trpc/bookmarks.searchBookmarks?input=test";
  assert.equal((await get(search)).status, 403);
  assert.equal((await add()).status, 403);
  writeFileSync(`${root}/control/read`, "");
  const found = await get(search);
  assert.equal(found.status, 200);
  assert.equal((await found.json()).url, search);
  assert.equal((await get("/api/trpc/bookmarks.getBookmark")).status, 200);
  assert.equal((await add(search)).status, 405);
  assert.equal((await add()).status, 403);
  writeFileSync(`${root}/control/add`, "");
  assert.equal((await add()).status, 403);
  rmSync(`${root}/control/add`);
  writeFileSync(`${root}/policy/allow-add`, "");
  assert.equal((await add()).status, 403);
  writeFileSync(`${root}/control/add`, "");
  assert.equal((await add("/api/v1/bookmarks", "http://read-only:8080")).status, 403);
  const posted = await add("/api/v1/bookmarks?ignored=true");
  assert.equal(posted.status, 201);
  assert.deepEqual(await posted.json(), { url: "/api/v1/bookmarks", body: '{"type":"text","text":"fixture"}' });
  assert.equal((await fetch(`${url}/api/v1/bookmarks`, { method: "PATCH" })).status, 405);
  assert.equal((await fetch(`${url}/api/v1/bookmarks/example`, { method: "DELETE" })).status, 404);
  rmSync(`${root}/control/read`);
  assert.equal((await get(search)).status, 403);
  assert.equal((await add()).status, 403);
  console.log("PASS: Karakeep gateway enforces read and create grants and uses only trusted credentials");
} else {
  const dir = mkdtempSync(join(tmpdir(), "opencomma-karakeep-gateway-"));
  const name = dir.split("/").at(-1).toLowerCase();
  const script = resolve(import.meta.filename), config = resolve(import.meta.dirname, "../harness/karakeep.conf");
  const nodeImage = process.env.KARAKEEP_TEST_NODE_IMAGE ?? "node:22-bookworm-slim";
  const docker = (...args) => execFileSync("docker", args, { stdio: "inherit" });
  mkdirSync(join(dir, "control"), { mode: 0o755 });
  mkdirSync(join(dir, "policy"), { mode: 0o755 });
  try {
    docker("network", "create", "--internal", name);
    docker("run", "--pull=never", "-d", "--name", `${name}-api`, "--network", name, "--network-alias", "bookmarks",
      "-v", `${script}:/fixture.mjs:ro`, nodeImage, "node", "/fixture.mjs", "stub");
    for (const [alias, key] of [["gateway", "Bearer fixture-add"], ["read-only", ""]]) {
      const auth = join(dir, `${alias}.conf`);
      writeFileSync(auth, `set $karakeep_upstream bookmarks:3000;\nset $karakeep_read_auth "Bearer fixture-read";\nset $karakeep_add_auth "${key}";\n`, { mode: 0o600 });
      docker("run", "--pull=never", "-d", "--name", `${name}-${alias}`, "--network", name, "--network-alias", alias,
        "-v", `${config}:/etc/nginx/conf.d/default.conf:ro`, "-v", `${auth}:/run/karakeep-auth/gateway.conf:ro`,
        "-v", `${dir}/control:/run/karakeep-control:ro`, "-v", `${dir}/policy:/run/karakeep-policy:ro`, "nginx:1.27-alpine");
      docker("exec", `${name}-${alias}`, "nginx", "-t");
    }
    docker("run", "--pull=never", "--rm", "--user", `${process.getuid()}:${process.getgid()}`, "--network", name,
      "-v", `${dir}:/scenario`, "-v", `${script}:/fixture.mjs:ro`, nodeImage, "node", "/fixture.mjs", "check");
  } finally {
    for (const suffix of ["api", "gateway", "read-only"]) { try { docker("rm", "-f", `${name}-${suffix}`); } catch {} }
    try { docker("network", "rm", name); } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
}
