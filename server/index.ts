import "dotenv/config";
import express from "express";
import { resolve } from "node:path";
import { createDatabaseFreeApp } from "./database-free.js";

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

async function createSqliteRuntime(options: {
  databasePath: string | undefined;
  isProduction: boolean;
  storagePath: string;
  maxUploadBytes: number;
  maxVideoUploadBytes: number;
  setupToken: string | undefined;
}) {
  const { databasePath, isProduction, storagePath, maxUploadBytes, maxVideoUploadBytes, setupToken } = options;
  if (!databasePath) throw new Error("DATABASE_PATH is required when DATABASE_MODE=sqlite.");
  if (isProduction && !process.env.STORAGE_PATH) {
    throw new Error("Production SQLite mode requires an explicit persistent STORAGE_PATH.");
  }
  const [{ createDatabase }, { createApp }] = await Promise.all([
    import("./db.js"),
    import("./app.js"),
  ]);
  const instance = createDatabase(databasePath);
  const users = instance.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
  if (isProduction && users.count === 0 && !setupToken) {
    instance.close();
    throw new Error("SETUP_TOKEN is required in production until the first administrator is created.");
  }
  const app = createApp({
    database: instance,
    storagePath,
    maxUploadBytes,
    maxVideoUploadBytes,
    setupToken,
  });
  app.get("/api/runtime-status", (_request, response) => {
    response.json({ databaseMode: "sqlite", persistentData: true });
  });
  return { instance, app };
}

async function startServer(): Promise<void> {
  const port = readInteger("PORT", 3001);
  const maxUploadBytes = readInteger("MAX_UPLOAD_BYTES", 25 * 1024 * 1024);
  const maxVideoUploadBytes = readInteger("MAX_VIDEO_UPLOAD_BYTES", 250 * 1024 * 1024);
  const isProduction = process.env.NODE_ENV === "production";
  const databaseMode = process.env.DATABASE_MODE?.trim().toLowerCase() || "disabled";
  if (databaseMode !== "disabled" && databaseMode !== "sqlite") {
    throw new Error("DATABASE_MODE must be 'disabled' or 'sqlite'.");
  }
  const databasePath = process.env.DATABASE_PATH?.trim();
  const storagePath = process.env.STORAGE_PATH ?? "./storage";
  const setupToken = process.env.SETUP_TOKEN?.trim() || undefined;
  if (setupToken && setupToken.length < 32) {
    throw new Error("SETUP_TOKEN must contain at least 32 characters when configured.");
  }
  const database = databaseMode === "sqlite"
    ? await createSqliteRuntime({
      databasePath,
      isProduction,
      storagePath,
      maxUploadBytes,
      maxVideoUploadBytes,
      setupToken,
    })
    : null;
  const trustProxyHops = readNonNegativeInteger("TRUST_PROXY_HOPS", 0);
  const app = database?.app ?? createDatabaseFreeApp();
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

  const configuredHost = process.env.HOST?.trim();
  if (process.env.HOST !== undefined && !configuredHost) throw new Error("HOST cannot be empty.");
  const host = configuredHost ?? (isProduction ? "0.0.0.0" : "127.0.0.1");
  const server = app.listen(port, host, () => {
    console.info(`Thrayee AI Studio listening at http://${host}:${port}`);
  });

  const shutdown = () => {
    server.close((error) => {
      database?.instance.close();
      if (error) {
        console.error("Server shutdown failed:", error);
        process.exitCode = 1;
      }
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void startServer().catch((error: unknown) => {
  console.error("Server startup failed:", error);
  process.exitCode = 1;
});
