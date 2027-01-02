import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readConnections } from "../web/lib/connections.ts";

const dir = mkdtempSync(join(tmpdir(), "opencomma-connections-"));
const file = join(dir, "reader.connections.json");
try {
  assert.equal(readConnections("reader", dir), null);
  writeFileSync(file, '[]');
  assert.deepEqual(readConnections("reader", dir), []);
  assert.equal(readConnections("other-user", dir), null);
  console.log("PASS: missing catalog keeps the setup options; explicit [] disables them for that user");

  writeFileSync(file, JSON.stringify([{ title: " Bookmarks ", description: " Read saved links ", internal: "not a display field" }]));
  assert.deepEqual(readConnections("reader", dir), [{ title: "Bookmarks", description: "Read saved links" }]);
  console.log("PASS: only display fields leave the manifest reader");

  for (const invalid of ['{', '{}', '[null]', '[{"title":" "}]', '[{"title":"Bookmarks","description":1}]']) {
    writeFileSync(file, invalid);
    assert.throws(() => readConnections("reader", dir));
  }
  console.log("PASS: malformed metadata is not mistaken for a missing catalog");
} finally { rmSync(dir, { recursive: true, force: true }); }
