import express, { type ErrorRequestHandler } from "express";
import Database from "better-sqlite3";
import multer from "multer";
import { fileTypeFromFile } from "file-type";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createReadStream } from "node:fs";
import { readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { MediaItem, Project, ProjectStatus } from "./types";

const projectInput = z.object({
  name: z.string().trim().min(1).max(120),
  location: z.string().trim().min(1).max(160).default("Hyderabad, India"),
  status: z.enum(["planning", "in-progress", "completed"]).default("planning"),
  description: z.string().trim().max(2000).default(""),
});
const projectUpdate = projectInput.partial().refine((value) => Object.keys(value).length > 0);

const acceptedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["video/mp4", "mp4"],
  ["video/quicktime", "mov"],
  ["video/webm", "webm"],
]);

const safeOriginalName = (name: string): string => {
  const base = path.basename(name.replace(/\\/g, "/")).replace(/\p{Cc}/gu, "").trim();
  return (base || "upload").slice(0, 255);
};

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

async function removeIfPresent(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
  }
}

interface AppOptions {
  database: Database.Database;
  storagePath: string;
  maxUploadBytes: number;
}

export function createApp({ database, storagePath, maxUploadBytes }: AppOptions) {
  const app = express();
  const storageDirectory = path.resolve(storagePath);
  const stagingDirectory = path.join(storageDirectory, ".staging");
  mkdirSync(stagingDirectory, { recursive: true });
  mkdirSync(storageDirectory, { recursive: true });

  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));

  const projectQuery = `
    SELECT p.id, p.name, p.location, p.status, p.description, p.created_at AS createdAt,
      COUNT(m.id) AS mediaCount,
      (SELECT cover.id FROM media cover WHERE cover.project_id = p.id ORDER BY cover.created_at DESC LIMIT 1) AS coverMediaId
    FROM projects p
    LEFT JOIN media m ON m.project_id = p.id
  `;
  const projectRow = (row: Record<string, unknown>): Project => ({
    id: String(row.id),
    name: String(row.name),
    location: String(row.location),
    status: row.status as ProjectStatus,
    description: String(row.description),
    createdAt: String(row.createdAt),
    mediaCount: Number(row.mediaCount),
    coverMediaId: row.coverMediaId ? String(row.coverMediaId) : null,
  });

  app.get("/api/health", (_request, response) => response.json({ status: "ok" }));

  app.get("/api/projects", (_request, response) => {
    const rows = database.prepare(`${projectQuery} GROUP BY p.id ORDER BY p.created_at DESC`).all() as Record<string, unknown>[];
    response.json(rows.map(projectRow));
  });

  app.post("/api/projects", (request, response) => {
    const parsed = projectInput.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Check the project details and try again." });
      return;
    }

    const id = randomUUID();
    const createdAt = new Date().toISOString();
    const { name, location, status, description } = parsed.data;
    database.prepare(`
      INSERT INTO projects (id, name, location, status, description, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name, location, status, description, createdAt);
    response.status(201).json({
      id,
      name,
      location,
      status,
      description,
      createdAt,
      mediaCount: 0,
      coverMediaId: null,
    } satisfies Project);
  });

  app.patch("/api/projects/:projectId", (request, response) => {
    const parsed = projectUpdate.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Provide at least one valid project detail to update." });
      return;
    }

    const current = database.prepare("SELECT 1 FROM projects WHERE id = ?").get(request.params.projectId);
    if (!current) {
      response.status(404).json({ error: "Project not found." });
      return;
    }
    const values = parsed.data;
    const updates = Object.keys(values).map((field) => `${field} = ?`);
    const params = Object.values(values);
    database.prepare(`UPDATE projects SET ${updates.join(", ")} WHERE id = ?`).run(...params, request.params.projectId);
    const row = database.prepare(`${projectQuery} WHERE p.id = ? GROUP BY p.id`)
      .get(request.params.projectId) as Record<string, unknown>;
    response.json(projectRow(row));
  });

  app.get("/api/projects/:projectId", (request, response) => {
    const row = database.prepare(`${projectQuery} WHERE p.id = ? GROUP BY p.id`)
      .get(request.params.projectId) as Record<string, unknown> | undefined;
    if (!row) {
      response.status(404).json({ error: "Project not found." });
      return;
    }
    response.json(projectRow(row));
  });

  app.get("/api/projects/:projectId/media", (request, response) => {
    const exists = database.prepare("SELECT 1 FROM projects WHERE id = ?").get(request.params.projectId);
    if (!exists) {
      response.status(404).json({ error: "Project not found." });
      return;
    }
    const rows = database.prepare(`
      SELECT id, project_id AS projectId, original_name AS originalName,
        mime_type AS mimeType, size_bytes AS sizeBytes, sha256, created_at AS createdAt
      FROM media WHERE project_id = ? ORDER BY created_at DESC
    `).all(request.params.projectId) as MediaItem[];
    response.json(rows);
  });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_request, _file, callback) => callback(null, stagingDirectory),
      filename: (_request, _file, callback) => callback(null, randomUUID()),
    }),
    limits: { fileSize: maxUploadBytes, files: 1, fields: 0 },
  }).single("file");

  app.post("/api/projects/:projectId/media", async (request, response, next) => {
    const project = database.prepare("SELECT 1 FROM projects WHERE id = ?").get(request.params.projectId);
    if (!project) {
      response.status(404).json({ error: "Project not found." });
      return;
    }

    upload(request, response, async (uploadError) => {
      if (uploadError) {
        if (request.file) {
          try {
            await removeIfPresent(request.file.path);
          } catch (cleanupError) {
            next(cleanupError);
            return;
          }
        }
        if (uploadError instanceof multer.MulterError && uploadError.code === "LIMIT_FILE_SIZE") {
          response.status(413).json({ error: `File exceeds the ${Math.floor(maxUploadBytes / 1024 / 1024)} MB limit.` });
          return;
        }
        if (uploadError instanceof multer.MulterError) {
          response.status(400).json({ error: "Choose one file and try again." });
          return;
        }
        next(uploadError);
        return;
      }

      const file = request.file;
      if (!file) {
        response.status(400).json({ error: "Choose an image or video file to upload." });
        return;
      }

      try {
        const detectedType = await fileTypeFromFile(file.path);
        const extension = detectedType ? acceptedTypes.get(detectedType.mime) : undefined;
        if (!detectedType || !extension) {
          await removeIfPresent(file.path);
          response.status(415).json({ error: "Only JPEG, PNG, WebP, MP4, MOV, and WebM files are supported." });
          return;
        }

        const id = randomUUID();
        const storageKey = `${id}.${extension}`;
        const destination = path.join(storageDirectory, storageKey);
        const sha256 = createHash("sha256").update(await readFile(file.path)).digest("hex");
        await rename(file.path, destination);
        const createdAt = new Date().toISOString();
        const item: MediaItem = {
          id,
          projectId: request.params.projectId,
          originalName: safeOriginalName(file.originalname),
          mimeType: detectedType.mime,
          sizeBytes: file.size,
          sha256,
          createdAt,
        };

        try {
          database.prepare(`
            INSERT INTO media (id, project_id, original_name, storage_key, mime_type, size_bytes, sha256, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(item.id, item.projectId, item.originalName, storageKey, item.mimeType, item.sizeBytes, item.sha256, item.createdAt);
        } catch (error) {
          await removeIfPresent(destination);
          throw error;
        }
        response.status(201).json(item);
      } catch (error) {
        try {
          await removeIfPresent(file.path);
        } catch (cleanupError) {
          next(cleanupError);
          return;
        }
        next(error);
      }
    });
  });

  app.get("/api/media/:mediaId/original", (request, response, next) => {
    const row = database.prepare("SELECT storage_key AS storageKey, mime_type AS mimeType FROM media WHERE id = ?")
      .get(request.params.mediaId) as { storageKey: string; mimeType: string } | undefined;
    if (!row) {
      response.status(404).json({ error: "Media not found." });
      return;
    }
    response.set({
      "Content-Type": row.mimeType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600, immutable",
    });
    const stream = createReadStream(path.join(storageDirectory, row.storageKey));
    stream.on("error", next);
    stream.pipe(response);
  });

  const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
    void next;
    console.error("API request failed:", error);
    if (response.headersSent) return;
    response.status(500).json({ error: "The request could not be completed. Check the server logs." });
  };
  app.use(errorHandler);

  return app;
}
