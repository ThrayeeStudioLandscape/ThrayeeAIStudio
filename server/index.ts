import "dotenv/config";
import express from "express";
import { resolve } from "node:path";
import { createApp } from "./app";
import { createDatabase } from "./db";

function readInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive whole number.`);
  }
  return value;
}

const port = readInteger("PORT", 3001);
const maxUploadBytes = readInteger("MAX_UPLOAD_BYTES", 50 * 1024 * 1024);
const database = createDatabase(process.env.DATABASE_PATH ?? "./data/studio.sqlite");
const app = createApp({
  database,
  storagePath: process.env.STORAGE_PATH ?? "./storage",
  maxUploadBytes,
});

const buildDirectory = resolve("dist");
app.use(express.static(buildDirectory, { index: false }));
app.use((request, response) => {
  if (request.path.startsWith("/api/")) {
    response.status(404).json({ error: "API route not found." });
    return;
  }
  response.sendFile(resolve(buildDirectory, "index.html"), (error) => {
    if (error && !response.headersSent) {
      response.status(503).send("Studio interface is not built. Run npm run build first.");
    }
  });
});

const host = process.env.HOST ?? "127.0.0.1";
const server = app.listen(port, host, () => {
  console.info(`Thrayee AI Studio listening at http://${host}:${port}`);
});

const shutdown = () => {
  server.close((error) => {
    database.close();
    if (error) {
      console.error("Server shutdown failed:", error);
      process.exitCode = 1;
    }
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
