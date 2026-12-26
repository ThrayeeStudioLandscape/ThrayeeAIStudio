import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import Database from "better-sqlite3";
import request from "supertest";
import { createApp } from "../server/app";
import { createDatabase } from "../server/db";

const root = mkdtempSync(path.join(tmpdir(), "thrayee-studio-test-"));
const storagePath = path.join(root, "originals");
const database: Database.Database = createDatabase(path.join(root, "studio.sqlite"));
const app = createApp({ database, storagePath, maxUploadBytes: 1024 * 1024 });
let projectId = "";
let mediaId = "";
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02, 0x03]);

before(() => {
  const response = request(app).post("/api/projects").send({
    name: "Courtyard Garden",
    location: "Jubilee Hills, Hyderabad",
  });
  return response.then(({ status, body }) => {
    assert.equal(status, 201);
    projectId = body.id as string;
  });
});

after(() => {
  database.close();
  rmSync(root, { recursive: true, force: true });
});

test("creates, lists, and updates a validated project", async () => {
  const listed = await request(app).get("/api/projects");
  assert.equal(listed.status, 200);
  assert.equal(listed.body[0].name, "Courtyard Garden");
  assert.equal(listed.body[0].location, "Jubilee Hills, Hyderabad");

  const invalid = await request(app).post("/api/projects").send({ name: "  " });
  assert.equal(invalid.status, 400);

  const updated = await request(app).patch(`/api/projects/${projectId}`).send({ status: "in-progress" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.status, "in-progress");
});

test("stores verified original bytes and serves them without modification", async () => {
  const uploaded = await request(app)
    .post(`/api/projects/${projectId}/media`)
    .attach("file", jpeg, { filename: "../garden.jpg", contentType: "image/jpeg" });
  assert.equal(uploaded.status, 201);
  assert.equal(uploaded.body.originalName, "garden.jpg");
  assert.equal(uploaded.body.mimeType, "image/jpeg");
  assert.equal(uploaded.body.sha256, createHash("sha256").update(jpeg).digest("hex"));
  mediaId = uploaded.body.id as string;

  const original = await request(app).get(`/api/media/${mediaId}/original`);
  assert.equal(original.status, 200);
  assert.deepEqual(original.body, jpeg);

  const files = readdirSync(storagePath).filter((entry) => entry !== ".staging");
  assert.equal(files.length, 1);
  assert.deepEqual(readFileSync(path.join(storagePath, files[0])), jpeg);
  assert.equal((await request(app).get(`/api/projects/${projectId}/media`)).body.length, 1);
});

test("rejects content with a misleading image extension and leaves no stored original", async () => {
  const fakeImage = Buffer.from("<script>alert(1)</script>");
  const response = await request(app)
    .post(`/api/projects/${projectId}/media`)
    .attach("file", fakeImage, { filename: "not-an-image.jpg", contentType: "image/jpeg" });
  assert.equal(response.status, 415);
  assert.equal(readdirSync(storagePath).filter((entry) => entry !== ".staging").length, 1);
});

test("enforces the configured upload size limit", async () => {
  const response = await request(app)
    .post(`/api/projects/${projectId}/media`)
    .attach("file", Buffer.alloc(1024 * 1024 + 1), { filename: "large.jpg", contentType: "image/jpeg" });
  assert.equal(response.status, 413);
  assert.equal(readdirSync(storagePath).filter((entry) => entry !== ".staging").length, 1);
});

test("rejects uploads for unknown projects", async () => {
  const response = await request(app)
    .post(`/api/projects/${randomUUID()}/media`)
    .attach("file", jpeg, { filename: "garden.jpg", contentType: "image/jpeg" });
  assert.equal(response.status, 404);
});
