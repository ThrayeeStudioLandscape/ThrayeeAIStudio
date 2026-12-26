import "dotenv/config";
import Database from "better-sqlite3";
import { dirname, isAbsolute, resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { createGpuServiceApp } from "./app.js";
import { createRunpodProviderFromEnv } from "./runpod.js";

function readPositiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive whole number.`);
  return value;
}

const port = readPositiveInteger("GPU_SERVICE_PORT", 8080);
const host = process.env.GPU_SERVICE_HOST?.trim() || "0.0.0.0";
const token = process.env.GPU_SERVICE_TOKEN?.trim() ?? "";
const databasePath = process.env.GPU_DATABASE_PATH ?? "./gpu-data/queue.sqlite";
const storagePath = process.env.GPU_STORAGE_PATH ?? "./gpu-storage";
const production = process.env.NODE_ENV === "production";

if (token.length < 32) throw new Error("GPU_SERVICE_TOKEN must contain at least 32 characters.");
if (production && (!process.env.GPU_DATABASE_PATH || !process.env.GPU_STORAGE_PATH
  || !isAbsolute(databasePath) || !isAbsolute(storagePath))) {
  throw new Error("Production GPU service requires absolute GPU_DATABASE_PATH and GPU_STORAGE_PATH values.");
}

const absoluteDatabasePath = resolve(databasePath);
mkdirSync(dirname(absoluteDatabasePath), { recursive: true });
const database = new Database(absoluteDatabasePath);
database.pragma("foreign_keys = ON");
database.pragma("journal_mode = WAL");
database.pragma("busy_timeout = 5000");
const app = createGpuServiceApp({
  database,
  storagePath,
  token,
  provider: createRunpodProviderFromEnv(),
  maxConcurrentJobs: readPositiveInteger("GPU_MAX_CONCURRENT_JOBS", 1),
  retryLimit: readPositiveInteger("GPU_RETRY_LIMIT", 3),
});

const server = app.listen(port, host, () => {
  console.info(`Thrayee GPU service listening at http://${host}:${port}`);
});

const shutdown = () => {
  server.close((error) => {
    database.close();
    if (error) {
      console.error("GPU service shutdown failed:", error);
      process.exitCode = 1;
    }
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
