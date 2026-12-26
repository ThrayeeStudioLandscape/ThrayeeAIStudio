import "dotenv/config";
import express from "express";
import { resolve } from "node:path";
import { createApp } from "./app.js";
import { createDatabase } from "./db.js";

function readInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive whole number.`);
  }
  return value;
}

function readNonNegativeInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative whole number.`);
  }
  return value;
}

const port = readInteger("PORT", 3001);
const maxUploadBytes = readInteger("MAX_UPLOAD_BYTES", 25 * 1024 * 1024);
const database = createDatabase(process.env.DATABASE_PATH ?? "./data/studio.sqlite");
const trustProxyHops = readNonNegativeInteger("TRUST_PROXY_HOPS", 0);
const app = createApp({
  database,
  storagePath: process.env.STORAGE_PATH ?? "./storage",
  maxUploadBytes,
  setupToken: process.env.SETUP_TOKEN,
});
app.set("trust proxy", trustProxyHops);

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

const host = process.env.HOST ?? (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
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
