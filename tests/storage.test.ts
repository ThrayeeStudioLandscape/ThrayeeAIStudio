import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createLocalStorageAdapter } from "../server/storage";

const root = mkdtempSync(path.join(tmpdir(), "thrayee-storage-test-"));
const storagePath = path.join(root, "objects");
const storage = createLocalStorageAdapter(storagePath);

after(() => rmSync(root, { recursive: true, force: true }));

test("local adapter stores exact bytes, refuses overwrite, and supports move and delete", async () => {
  const contents = Buffer.from("immutable original image bytes");
  const source = path.join(root, "upload.tmp");
  writeFileSync(source, contents);

  await storage.putFile(source, "original.bin");
  assert.equal(existsSync(source), false);
  assert.deepEqual(readFileSync(path.join(storagePath, "original.bin")), contents);
  assert.equal(createHash("sha256").update(readFileSync(path.join(storagePath, "original.bin"))).digest("hex"),
    createHash("sha256").update(contents).digest("hex"));

  const duplicateSource = path.join(root, "duplicate.tmp");
  writeFileSync(duplicateSource, Buffer.from("different bytes"));
  await assert.rejects(storage.putFile(duplicateSource, "original.bin"), { code: "EEXIST" });
  assert.deepEqual(readFileSync(path.join(storagePath, "original.bin")), contents);
  assert.equal(existsSync(duplicateSource), true);

  await storage.move("original.bin", "staged.bin");
  assert.equal(existsSync(path.join(storagePath, "original.bin")), false);
  assert.deepEqual(readFileSync(path.join(storagePath, "staged.bin")), contents);
  await storage.delete("staged.bin");
  await storage.delete("missing.bin");
  await storage.check();
  await assert.rejects(storage.delete("..\\outside.bin"), /Invalid storage key/);
});
