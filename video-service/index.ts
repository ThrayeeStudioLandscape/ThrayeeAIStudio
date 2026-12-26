import "dotenv/config";
import Database from "better-sqlite3";
import { dirname, isAbsolute, resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { FfmpegRenderer } from "./ffmpeg.js";
import { createVideoServiceApp } from "./app.js";
import { createWanVideoProviderFromEnv } from "./runpod.js";

function readPositiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive whole number.`);
  return value;
}

const port = readPositiveInteger("VIDEO_SERVICE_PORT", 8090);
const host = process.env.VIDEO_SERVICE_HOST?.trim() || "0.0.0.0";
const token = process.env.VIDEO_SERVICE_TOKEN?.trim() ?? "";
const databasePath = process.env.VIDEO_DATABASE_PATH ?? "./video-data/queue.sqlite";
const storagePath = process.env.VIDEO_STORAGE_PATH ?? "./storage";
const production = process.env.NODE_ENV === "production";

if (token.length < 32) throw new Error("VIDEO_SERVICE_TOKEN must contain at least 32 characters.");
if (production && (!process.env.VIDEO_DATABASE_PATH || !process.env.VIDEO_STORAGE_PATH
  || !isAbsolute(databasePath) || !isAbsolute(storagePath))) {
  throw new Error("Production video worker requires absolute VIDEO_DATABASE_PATH and VIDEO_STORAGE_PATH values.");
}

const absoluteDatabasePath = resolve(databasePath);
mkdirSync(dirname(absoluteDatabasePath), { recursive: true });
const database = new Database(absoluteDatabasePath);
database.pragma("foreign_keys = ON");
database.pragma("journal_mode = WAL");
database.pragma("busy_timeout = 5000");
const app = createVideoServiceApp({
  database,
  storagePath,
  token,
  renderer: new FfmpegRenderer(storagePath),
  generationProvider: createWanVideoProviderFromEnv(),
  maxConcurrentJobs: readPositiveInteger("VIDEO_MAX_CONCURRENT_JOBS", 1),
  retryLimit: readPositiveInteger("VIDEO_RETRY_LIMIT", 2),
});

const server = app.listen(port, host, () => {
  console.info(`Thrayee video worker listening at http://${host}:${port}`);
});

const shutdown = () => {
  server.close((error) => {
    database.close();
    if (error) {
      console.error("Video worker shutdown failed:", error);
      process.exitCode = 1;
    }
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
