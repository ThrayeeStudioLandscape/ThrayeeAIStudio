import assert from "node:assert/strict";
import { test } from "node:test";
import request from "supertest";
import { createDatabaseFreeApp } from "../server/database-free";

test("database-free mode reports that persistence is off and rejects data-backed APIs", async () => {
  const app = createDatabaseFreeApp();

  const runtime = await request(app).get("/api/runtime-status").expect(200);
  assert.deepEqual(runtime.body, { databaseMode: "disabled", persistentData: false });

  const health = await request(app).get("/api/health").expect(200);
  assert.deepEqual(health.body, { status: "ok", databaseMode: "disabled" });

  const setup = await request(app).get("/api/auth/setup/status").expect(503);
  assert.match(setup.body.error, /no database is configured/i);

  const createProject = await request(app).post("/api/projects").send({ name: "Temporary" }).expect(503);
  assert.match(createProject.body.error, /no database is configured/i);
});
