import express from "express";

export function createDatabaseFreeApp() {
  const app = express();

  app.get("/api/runtime-status", (_request, response) => {
    response.json({ databaseMode: "disabled", persistentData: false });
  });

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok", databaseMode: "disabled" });
  });

  app.use("/api", (_request, response) => {
    response.status(503).json({
      error: "Persistent data features are disabled because no database is configured.",
    });
  });

  return app;
}
