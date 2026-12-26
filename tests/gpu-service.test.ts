import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import Database from "better-sqlite3";
import type { Application } from "express";
import request from "supertest";
import type { GpuPipelineInput, GpuPipelineOutput, RunpodProvider } from "../gpu-service/runpod";
import { createGpuServiceApp } from "../gpu-service/app";

const root = mkdtempSync(path.join(tmpdir(), "thrayee-gpu-test-"));
const token = "gpu-service-test-secret-with-at-least-32-characters";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=", "base64");
const submitted: GpuPipelineInput[] = [];
const provider: RunpodProvider = {
  configured: true,
  async submit(input) {
    submitted.push(input);
    return `remote-${input.jobId}`;
  },
  async getStatus(remoteId) {
    const job = submitted.find((input) => `remote-${input.jobId}` === remoteId);
    assert.ok(job);
    const common: GpuPipelineOutput = {
      maskBase64: png.toString("base64"),
      maskMimeType: "image/png",
      modelName: "test-adapter",
      modelVersion: "fixture-1",
    };
    return {
      status: "completed",
      output: job.stage === "analysis"
        ? { ...common, analysisBase64: png.toString("base64"), analysisMimeType: "image/png" }
        : { ...common, processedBase64: png.toString("base64"), processedMimeType: "image/png" },
    };
  },
};

const database = new Database(path.join(root, "queue.sqlite"));
database.pragma("foreign_keys = ON");
const app = createGpuServiceApp({
  database,
  storagePath: path.join(root, "artifacts"),
  token,
  provider,
  maxConcurrentJobs: 1,
  retryLimit: 2,
});

after(() => {
  database.close();
  rmSync(root, { recursive: true, force: true });
});

async function waitForStatus(jobId: string, expected: string): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const response = await request(app).get(`/v1/jobs/${jobId}`).set("Authorization", `Bearer ${token}`);
    if (response.body.status === expected) return response.body as Record<string, unknown>;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`GPU job ${jobId} did not reach ${expected}.`);
}

test("requires service authentication and submits work only when requested", async () => {
  assert.equal((await request(app).get("/health")).status, 401);
  assert.equal((await request(app).get("/health").set("Authorization", `Bearer ${token}`)).body.providerConfigured, true);
  assert.equal(submitted.length, 0);

  const missingMask = await request(app).post("/v1/jobs").set("Authorization", `Bearer ${token}`).send({
    id: "89c7332e-69c5-4765-a11a-7aa4c412a0b2",
    stage: "cleaning",
    fileName: "garden.png",
    mimeType: "image/png",
    originalBase64: png.toString("base64"),
    settings: { resolutionScale: 1 },
    maskEdits: [],
  });
  assert.equal(missingMask.status, 400);
  assert.equal(submitted.length, 0);
});

test("validates and stores separate analysis, mask, and cleaned image artifacts", async () => {
  const analysisId = "89c7332e-69c5-4765-a11a-7aa4c412a0b2";
  const analysisResponse = await request(app).post("/v1/jobs")
    .set("Authorization", `Bearer ${token}`)
    .send({
      id: analysisId,
      stage: "analysis",
      fileName: "../garden.png",
      mimeType: "image/png",
      originalBase64: png.toString("base64"),
      settings: { resolutionScale: 1 },
      maskEdits: [],
    });
  assert.equal(analysisResponse.status, 202);
  const analysis = await waitForStatus(analysisId, "completed");
  assert.deepEqual(analysis.assets, ["analysis", "mask"]);
  const analysisAsset = await request(app).get(`/v1/jobs/${analysisId}/assets/analysis`).set("Authorization", `Bearer ${token}`);
  const maskAsset = await request(app).get(`/v1/jobs/${analysisId}/assets/mask`).set("Authorization", `Bearer ${token}`);
  assert.deepEqual(analysisAsset.body, png);
  assert.deepEqual(maskAsset.body, png);
  assert.equal(analysisAsset.headers["content-type"], "image/png");

  const cleaningId = "c3c2b9fc-bffc-4d82-bced-1a2c079d2c99";
  const cleaningResponse = await request(app).post("/v1/jobs")
    .set("Authorization", `Bearer ${token}`)
    .send({
      id: cleaningId,
      stage: "cleaning",
      fileName: "garden.png",
      mimeType: "image/png",
      originalBase64: png.toString("base64"),
      maskBase64: png.toString("base64"),
      settings: { resolutionScale: 1 },
      maskEdits: [{ mode: "protect", width: 0.02, points: [{ x: 0.5, y: 0.5 }] }],
    });
  assert.equal(cleaningResponse.status, 202);
  const cleaning = await waitForStatus(cleaningId, "completed");
  assert.deepEqual(cleaning.assets, ["mask", "processed"]);
  assert.equal(submitted.length, 2);
  assert.equal(submitted[1].maskBase64, png.toString("base64"));
  assert.ok(submitted[1].protectedElements.length > 0);

  const result = await request(app).get(`/v1/jobs/${cleaningId}/assets/processed`).set("Authorization", `Bearer ${token}`);
  assert.deepEqual(result.body, png);
  const logs = await request(app).get(`/v1/jobs/${cleaningId}/logs`).set("Authorization", `Bearer ${token}`);
  assert.equal(logs.body.some((entry: { message: string }) => entry.message.includes("artifacts stored")), true);
});

test("reports a missing RunPod configuration as a failed job rather than success", async () => {
  const noProviderDatabase = new Database(path.join(root, "unconfigured.sqlite"));
  const noProviderApp = createGpuServiceApp({
    database: noProviderDatabase,
    storagePath: path.join(root, "unconfigured-artifacts"),
    token,
  });
  const id = "72605441-527e-43b6-9c84-d57195ea2b0d";
  const accepted = await request(noProviderApp).post("/v1/jobs")
    .set("Authorization", `Bearer ${token}`)
    .send({
      id,
      stage: "analysis",
      fileName: "garden.png",
      mimeType: "image/png",
      originalBase64: png.toString("base64"),
      settings: { resolutionScale: 1 },
      maskEdits: [],
    });
  assert.equal(accepted.status, 202);
  const failed = await waitForStatusWithApp(noProviderApp, id, token, "failed");
  assert.match(String(failed.error), /RunPod is not configured/);
  noProviderDatabase.close();
});

async function waitForStatusWithApp(
  service: Application,
  jobId: string,
  authToken: string,
  expected: string,
): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const response = await request(service).get(`/v1/jobs/${jobId}`).set("Authorization", `Bearer ${authToken}`);
    if (response.body.status === expected) return response.body as Record<string, unknown>;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`GPU job ${jobId} did not reach ${expected}.`);
}
