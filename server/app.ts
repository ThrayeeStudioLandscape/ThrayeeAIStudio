import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from "express";
import Database from "better-sqlite3";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { fileTypeFromFile } from "file-type";
import { imageSize } from "image-size";
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { createReadStream, mkdirSync } from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { AuthUser, DashboardMetrics, MediaItem, Project, ProjectCategory, ProjectStatus } from "./types.js";
import { createLocalStorageAdapter, type StorageAdapter } from "./storage.js";

const sessionCookieName = "thrayee_session";
const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const passwordCost = 16_384;
const maxImagesPerProject = 30;
const maxImagePixels = 150_000_000;

const categories = [
  "residential-landscaping",
  "villa-landscaping",
  "rooftop-gardens",
  "terrace-gardens",
  "balcony-gardens",
  "commercial-landscaping",
  "courtyard-landscaping",
  "other",
] as const;

const projectInput = z.object({
  name: z.string().trim().min(1).max(120),
  clientName: z.string().trim().max(120).default(""),
  location: z.string().trim().min(1).max(160).default("Hyderabad, India"),
  category: z.enum(categories).default("other"),
  status: z.enum(["planning", "in-progress", "completed"]).default("planning"),
  description: z.string().trim().max(2000).default(""),
});
const projectUpdate = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  clientName: z.string().trim().max(120).optional(),
  location: z.string().trim().min(1).max(160).optional(),
  category: z.enum(categories).optional(),
  status: z.enum(["planning", "in-progress", "completed"]).optional(),
  description: z.string().trim().max(2000).optional(),
  coverMediaId: z.string().uuid().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0);

const setupInput = z.object({
  setupToken: z.string().min(1).max(512),
  email: z.string().trim().email().max(254),
  displayName: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(128),
});
const loginInput = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});
const profileInput = z.object({
  email: z.string().trim().email().max(254),
  displayName: z.string().trim().min(1).max(100),
});
const passwordInput = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
});

const acceptedImageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export interface AppOptions {
  database: Database.Database;
  storagePath: string;
  maxUploadBytes: number;
  setupToken?: string;
  secureCookies?: boolean;
  storage?: StorageAdapter;
}

interface SessionRow {
  token_hash: string;
  expires_at: number;
  user_id: string;
  email: string;
  display_name: string;
  role: AuthUser["role"];
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const routeParam = (request: Request, name: string) => {
  const value = request.params[name];
  return typeof value === "string" ? value : "";
};

function readCookie(request: Request, name: string): string | undefined {
  const cookies = request.headers.cookie?.split(";") ?? [];
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function setSessionCookie(response: Response, token: string, secure: boolean): void {
  const flags = ["Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${Math.floor(sessionLifetimeMs / 1000)}`];
  if (secure) flags.push("Secure");
  response.append("Set-Cookie", `${sessionCookieName}=${token}; ${flags.join("; ")}`);
}

function clearSessionCookie(response: Response, secure: boolean): void {
  const flags = ["Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (secure) flags.push("Secure");
  response.append("Set-Cookie", `${sessionCookieName}=; ${flags.join("; ")}`);
}

function safeUser(row: { id: string; email: string; display_name: string; role: AuthUser["role"] }): AuthUser {
  return { id: row.id, email: row.email, displayName: row.display_name, role: row.role };
}

function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: passwordCost, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

async function createPasswordHash(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derivePassword(password, salt);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [algorithm, saltHex, keyHex] = encoded.split("$");
  if (algorithm !== "scrypt" || !/^[0-9a-f]{32}$/i.test(saltHex ?? "") || !/^[0-9a-f]{128}$/i.test(keyHex ?? "")) {
    return false;
  }
  const expected = Buffer.from(keyHex, "hex");
  const actual = await derivePassword(password, Buffer.from(saltHex, "hex"));
  return timingSafeEqual(actual, expected);
}

async function sha256File(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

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

function isUniqueConstraint(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "SQLITE_CONSTRAINT_UNIQUE";
}

function logActivity(
  database: Database.Database,
  actorUserId: string | null,
  eventType: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown> = {},
): void {
  database.prepare(`
    INSERT INTO activity_logs (id, actor_user_id, event_type, target_type, target_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), actorUserId, eventType, targetType, targetId, JSON.stringify(details), new Date().toISOString());
}

function projectQuery(): string {
  return `
    SELECT p.id, p.name, p.client_name AS clientName, p.location, p.category, p.status,
      p.description, p.created_at AS createdAt, p.updated_at AS updatedAt,
      p.archived_at AS archivedAt, p.cover_media_id AS coverMediaId,
      COUNT(m.id) AS mediaCount
    FROM projects p
    LEFT JOIN media m ON m.project_id = p.id
  `;
}

function mapProject(row: Record<string, unknown>): Project {
  return {
    id: String(row.id),
    name: String(row.name),
    clientName: String(row.clientName ?? ""),
    location: String(row.location),
    category: row.category as ProjectCategory,
    status: row.status as ProjectStatus,
    description: String(row.description),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    archivedAt: row.archivedAt ? String(row.archivedAt) : null,
    coverMediaId: row.coverMediaId ? String(row.coverMediaId) : null,
    mediaCount: Number(row.mediaCount),
  };
}

function matchesSetupToken(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export function createApp({
  database,
  storagePath,
  maxUploadBytes,
  setupToken,
  secureCookies = process.env.NODE_ENV === "production",
  storage: configuredStorage,
}: AppOptions) {
  const app = express();
  const storageDirectory = path.resolve(storagePath);
  const stagingDirectory = path.join(storageDirectory, ".staging");
  mkdirSync(stagingDirectory, { recursive: true });
  const storage = configuredStorage ?? createLocalStorageAdapter(storageDirectory);

  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));
  app.use("/api", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api", (request, response, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      next();
      return;
    }
    if (request.get("sec-fetch-site") === "cross-site") {
      response.status(403).json({ error: "Cross-site requests are not allowed." });
      return;
    }
    const origin = request.get("origin");
    const host = request.get("host");
    if (origin) {
      if (!host) {
        response.status(403).json({ error: "Request host is required for origin validation." });
        return;
      }
      try {
        if (new URL(origin).host !== host) {
          response.status(403).json({ error: "Request origin does not match this application." });
          return;
        }
      } catch {
        response.status(403).json({ error: "Invalid request origin." });
        return;
      }
    }
    next();
  });

  app.use((_request, response, next) => {
    response.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
    if (secureCookies) response.set("Strict-Transport-Security", "max-age=31536000");
    next();
  });

  const requireAuth: RequestHandler = (request, response, next) => {
    const token = readCookie(request, sessionCookieName);
    if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
      response.status(401).json({ error: "Sign in to continue." });
      return;
    }
    const row = database.prepare(`
      SELECT s.token_hash, s.expires_at, u.id AS user_id, u.email,
        u.display_name, u.role
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(hashToken(token)) as SessionRow | undefined;
    if (!row || row.expires_at <= Date.now()) {
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
      clearSessionCookie(response, secureCookies);
      response.status(401).json({ error: "Your session has expired. Sign in again." });
      return;
    }
    database.prepare("UPDATE sessions SET last_used_at = ? WHERE token_hash = ?")
      .run(Date.now(), row.token_hash);
    response.locals.user = {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
    } satisfies AuthUser;
    next();
  };

  const currentUser = (response: Response) => response.locals.user as AuthUser;
  const createSession = (userId: string): string => {
    const token = randomBytes(32).toString("base64url");
    const now = Date.now();
    database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    database.prepare(`
      INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_used_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(hashToken(token), userId, new Date(now).toISOString(), now + sessionLifetimeMs, now);
    return token;
  };

  const setupLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get("/api/health", async (_request, response, next) => {
    try {
      database.prepare("SELECT 1").get();
      await storage.check();
      response.json({ status: "ok" });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/auth/setup/status", (_request, response) => {
    const userCount = database.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
    response.json({
      setupRequired: userCount.count === 0,
      setupEnabled: Boolean(setupToken && setupToken.length >= 32),
    });
  });

  app.post("/api/auth/setup", setupLimiter, async (request, response) => {
    if (!setupToken || setupToken.length < 32) {
      throw new ApiError(503, "First-run setup is disabled. Configure a 32-character SETUP_TOKEN and restart.");
    }
    const parsed = setupInput.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Provide a valid email, display name, setup token, and password of at least 12 characters.");
    if (!matchesSetupToken(parsed.data.setupToken, setupToken)) {
      throw new ApiError(403, "The setup token is incorrect.");
    }
    const passwordHash = await createPasswordHash(parsed.data.password);
    const id = randomUUID();
    const now = new Date().toISOString();
    database.transaction(() => {
      const currentCount = database.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
      if (currentCount.count > 0) throw new ApiError(409, "Initial setup has already been completed.");
      database.prepare(`
        INSERT INTO users (id, email, display_name, password_hash, role, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'admin', ?, ?)
      `).run(id, parsed.data.email.toLowerCase(), parsed.data.displayName, passwordHash, now, now);
      database.prepare("UPDATE projects SET owner_id = ? WHERE owner_id IS NULL").run(id);
      logActivity(database, id, "account.created", "user", id);
    })();

    const token = createSession(id);
    setSessionCookie(response, token, secureCookies);
    const user = database.prepare("SELECT id, email, display_name, role FROM users WHERE id = ?").get(id) as {
      id: string; email: string; display_name: string; role: AuthUser["role"];
    };
    response.status(201).json({ user: safeUser(user) });
  });

  app.post("/api/auth/login", loginLimiter, async (request, response) => {
    const parsed = loginInput.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Enter a valid email and password.");
    const email = parsed.data.email.toLowerCase();
    const row = database.prepare("SELECT id, email, display_name, password_hash, role FROM users WHERE email = ?")
      .get(email) as {
        id: string; email: string; display_name: string; password_hash: string; role: AuthUser["role"];
      } | undefined;
    const passwordValid = row
      ? await verifyPassword(parsed.data.password, row.password_hash)
      : (await derivePassword(parsed.data.password, Buffer.from("thrayee-studio-dummy-salt")))
        .equals(Buffer.alloc(64));
    if (!row || !passwordValid) throw new ApiError(401, "Email or password is incorrect.");

    const token = createSession(row.id);
    setSessionCookie(response, token, secureCookies);
    logActivity(database, row.id, "account.signed_in", "user", row.id);
    response.json({ user: safeUser(row) });
  });

  app.post("/api/auth/logout", (request, response) => {
    const token = readCookie(request, sessionCookieName);
    if (token) {
      const tokenHash = hashToken(token);
      const session = database.prepare("SELECT user_id FROM sessions WHERE token_hash = ?")
        .get(tokenHash) as { user_id: string } | undefined;
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
      if (session) logActivity(database, session.user_id, "account.signed_out", "user", session.user_id);
    }
    clearSessionCookie(response, secureCookies);
    response.json({ ok: true });
  });

  app.get("/api/auth/me", requireAuth, (_request, response) => response.json({ user: currentUser(response) }));

  app.patch("/api/auth/profile", requireAuth, (request, response) => {
    const parsed = profileInput.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Provide a valid display name and email address.");
    const user = currentUser(response);
    try {
      database.prepare("UPDATE users SET email = ?, display_name = ?, updated_at = ? WHERE id = ?")
        .run(parsed.data.email.toLowerCase(), parsed.data.displayName, new Date().toISOString(), user.id);
    } catch (error) {
      if (isUniqueConstraint(error)) throw new ApiError(409, "That email address is already in use.");
      throw error;
    }
    logActivity(database, user.id, "account.profile_updated", "user", user.id);
    response.json({
      user: { ...user, email: parsed.data.email.toLowerCase(), displayName: parsed.data.displayName },
    });
  });

  app.post("/api/auth/password", requireAuth, async (request, response) => {
    const parsed = passwordInput.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "The new password must be at least 12 characters.");
    const user = currentUser(response);
    const row = database.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string };
    if (!await verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      throw new ApiError(401, "Current password is incorrect.");
    }
    const passwordHash = await createPasswordHash(parsed.data.newPassword);
    const token = readCookie(request, sessionCookieName);
    const tokenHash = token ? hashToken(token) : "";
    database.transaction(() => {
      database.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
        .run(passwordHash, new Date().toISOString(), user.id);
      database.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").run(user.id, tokenHash);
      logActivity(database, user.id, "account.password_changed", "user", user.id);
    })();
    response.json({ ok: true });
  });

  app.get("/api/dashboard", requireAuth, (_request, response) => {
    const user = currentUser(response);
    const scalar = (sql: string, ...params: unknown[]) => {
      const result = database.prepare(sql).get(...params) as { count: number };
      return Number(result.count);
    };
    const recentRows = database.prepare(`${projectQuery()} WHERE p.owner_id = ? AND p.archived_at IS NULL
      GROUP BY p.id ORDER BY p.updated_at DESC LIMIT 5`).all(user.id) as Record<string, unknown>[];
    const metrics: DashboardMetrics = {
      totalProjects: scalar("SELECT COUNT(*) AS count FROM projects WHERE owner_id = ?", user.id),
      activeProjects: scalar("SELECT COUNT(*) AS count FROM projects WHERE owner_id = ? AND archived_at IS NULL AND status != 'completed'", user.id),
      uploadedPhotos: scalar("SELECT COUNT(*) AS count FROM media m JOIN projects p ON p.id = m.project_id WHERE p.owner_id = ?", user.id),
      processingJobs: scalar(`
        SELECT COUNT(*) AS count FROM processing_jobs j JOIN projects p ON p.id = j.project_id
        WHERE p.owner_id = ? AND j.status IN ('queued', 'running')
      `, user.id),
      pendingApprovals: scalar(`
        SELECT COUNT(*) AS count FROM approvals a JOIN projects p ON p.id = a.project_id
        WHERE p.owner_id = ? AND a.status = 'pending'
      `, user.id),
      completedProjects: scalar("SELECT COUNT(*) AS count FROM projects WHERE owner_id = ? AND archived_at IS NULL AND status = 'completed'", user.id),
      recentProjects: recentRows.map(mapProject),
    };
    response.json(metrics);
  });

  app.get("/api/projects", requireAuth, (request, response) => {
    const user = currentUser(response);
    const query = typeof request.query.q === "string" ? request.query.q.trim().slice(0, 120) : "";
    const status = request.query.status;
    const category = request.query.category;
    const archived = request.query.archived === "true";
    if (status !== undefined && !["planning", "in-progress", "completed"].includes(String(status))) {
      throw new ApiError(400, "Invalid project status filter.");
    }
    if (category !== undefined && !categories.includes(String(category) as typeof categories[number])) {
      throw new ApiError(400, "Invalid project category filter.");
    }
    const where = ["p.owner_id = ?", archived ? "p.archived_at IS NOT NULL" : "p.archived_at IS NULL"];
    const params: unknown[] = [user.id];
    if (status) { where.push("p.status = ?"); params.push(status); }
    if (category) { where.push("p.category = ?"); params.push(category); }
    if (query) {
      where.push("(p.name LIKE ? OR p.client_name LIKE ? OR p.location LIKE ?)");
      const searchTerm = `%${query}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }
    const rows = database.prepare(`${projectQuery()} WHERE ${where.join(" AND ")}
      GROUP BY p.id ORDER BY p.updated_at DESC`).all(...params) as Record<string, unknown>[];
    response.json(rows.map(mapProject));
  });

  app.post("/api/projects", requireAuth, (request, response) => {
    const parsed = projectInput.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Check the project details and try again.");
    const user = currentUser(response);
    const id = randomUUID();
    const now = new Date().toISOString();
    const value = parsed.data;
    database.prepare(`
      INSERT INTO projects (id, owner_id, name, client_name, location, category, status, description, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, user.id, value.name, value.clientName, value.location, value.category, value.status, value.description, now, now);
    logActivity(database, user.id, "project.created", "project", id);
    response.status(201).json({
      id, ...value, createdAt: now, updatedAt: now, archivedAt: null, coverMediaId: null, mediaCount: 0,
    } satisfies Project);
  });

  app.get("/api/projects/:projectId", requireAuth, (request, response) => {
    const user = currentUser(response);
    const row = database.prepare(`${projectQuery()} WHERE p.id = ? AND p.owner_id = ? GROUP BY p.id`)
      .get(routeParam(request, "projectId"), user.id) as Record<string, unknown> | undefined;
    if (!row) throw new ApiError(404, "Project not found.");
    response.json(mapProject(row));
  });

  app.patch("/api/projects/:projectId", requireAuth, (request, response) => {
    const parsed = projectUpdate.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Provide at least one valid project detail to update.");
    const user = currentUser(response);
    const projectId = routeParam(request, "projectId");
    const project = database.prepare("SELECT id FROM projects WHERE id = ? AND owner_id = ?")
      .get(projectId, user.id);
    if (!project) throw new ApiError(404, "Project not found.");
    if (parsed.data.coverMediaId) {
      const cover = database.prepare("SELECT 1 FROM media WHERE id = ? AND project_id = ?")
        .get(parsed.data.coverMediaId, projectId);
      if (!cover) throw new ApiError(400, "The cover photo must belong to this project.");
    }
    const columnNames: Record<string, string> = {
      name: "name",
      clientName: "client_name",
      location: "location",
      category: "category",
      status: "status",
      description: "description",
      coverMediaId: "cover_media_id",
    };
    const entries = Object.entries(parsed.data) as [keyof typeof columnNames, unknown][];
    const updates = entries.map(([key]) => `${columnNames[key]} = ?`);
    const values = entries.map(([, value]) => value);
    database.prepare(`UPDATE projects SET ${updates.join(", ")}, updated_at = ? WHERE id = ? AND owner_id = ?`)
      .run(...values, new Date().toISOString(), projectId, user.id);
    logActivity(database, user.id, "project.updated", "project", projectId);
    const row = database.prepare(`${projectQuery()} WHERE p.id = ? AND p.owner_id = ? GROUP BY p.id`)
      .get(projectId, user.id) as Record<string, unknown>;
    response.json(mapProject(row));
  });

  app.post("/api/projects/:projectId/archive", requireAuth, (request, response) => {
    const parsed = z.object({ archived: z.boolean() }).safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "Choose whether to archive or restore this project.");
    const user = currentUser(response);
    const projectId = routeParam(request, "projectId");
    const now = new Date().toISOString();
    const result = database.prepare(`
      UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?
    `).run(parsed.data.archived ? now : null, now, projectId, user.id);
    if (result.changes === 0) throw new ApiError(404, "Project not found.");
    logActivity(database, user.id, parsed.data.archived ? "project.archived" : "project.restored", "project", projectId);
    response.json({ ok: true, archived: parsed.data.archived });
  });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_request, _file, callback) => callback(null, stagingDirectory),
      filename: (_request, _file, callback) => callback(null, randomUUID()),
    }),
    limits: { fileSize: maxUploadBytes, files: maxImagesPerProject, fields: 0 },
  }).array("files", maxImagesPerProject);

  app.post("/api/projects/:projectId/media", requireAuth, (request, response, next) => {
    const user = currentUser(response);
    const projectId = routeParam(request, "projectId");
    const project = database.prepare("SELECT id FROM projects WHERE id = ? AND owner_id = ? AND archived_at IS NULL")
      .get(projectId, user.id);
    if (!project) {
      next(new ApiError(404, "Active project not found."));
      return;
    }
    upload(request, response, async (uploadError) => {
      const files = Array.isArray(request.files) ? request.files as Express.Multer.File[] : [];
      if (uploadError) {
        try {
          await Promise.all(files.map((file) => removeIfPresent(file.path)));
        } catch (cleanupError) {
          next(cleanupError);
          return;
        }
        const status = uploadError instanceof multer.MulterError
          ? uploadError.code === "LIMIT_FILE_SIZE" ? 413 : 400
          : 500;
        next(status === 500 ? uploadError : new ApiError(status, status === 413
          ? `Each image must be smaller than ${Math.floor(maxUploadBytes / 1024 / 1024)} MB.`
          : "Choose between 1 and 30 images."));
        return;
      }
      if (files.length === 0) {
        next(new ApiError(400, "Choose at least one image."));
        return;
      }

      const storedKeys: string[] = [];
      try {
        const count = database.prepare("SELECT COUNT(*) AS count FROM media WHERE project_id = ?")
          .get(projectId) as { count: number };
        if (count.count + files.length > maxImagesPerProject) {
          throw new ApiError(413, `A project can contain at most ${maxImagesPerProject} photos.`);
        }

        const seenHashes = new Set<string>();
        const records: Array<MediaItem & { storageKey: string }> = [];
        for (const file of files) {
          const detectedType = await fileTypeFromFile(file.path);
          const extension = detectedType ? acceptedImageTypes.get(detectedType.mime) : undefined;
          if (!detectedType || !extension) {
            throw new ApiError(415, "Only JPEG, PNG, and WebP images are supported.");
          }
          let dimensions: { width?: number; height?: number };
          try {
            dimensions = imageSize(await readFile(file.path));
          } catch {
            throw new ApiError(415, "An image could not be decoded. Remove it and try again.");
          }
          if (!dimensions.width || !dimensions.height || dimensions.width * dimensions.height > maxImagePixels) {
            throw new ApiError(413, "An image exceeds the supported pixel dimensions.");
          }
          const sha256 = await sha256File(file.path);
          const duplicateInProject = database.prepare("SELECT 1 FROM media WHERE project_id = ? AND sha256 = ?")
            .get(projectId, sha256);
          if (duplicateInProject || seenHashes.has(sha256)) {
            throw new ApiError(409, `${file.originalname} is already in this project.`);
          }
          seenHashes.add(sha256);
          records.push({
            id: randomUUID(),
            projectId,
            originalName: safeOriginalName(file.originalname),
            mimeType: detectedType.mime,
            sizeBytes: file.size,
            sha256,
            width: dimensions.width,
            height: dimensions.height,
            createdAt: new Date().toISOString(),
            uploadStatus: "stored",
            storageKey: `${randomUUID()}.${extension}`,
          });
        }

        for (let index = 0; index < files.length; index += 1) {
          await storage.putFile(files[index].path, records[index].storageKey);
          storedKeys.push(records[index].storageKey);
        }

        database.transaction(() => {
          const currentCount = database.prepare("SELECT COUNT(*) AS count FROM media WHERE project_id = ?")
            .get(projectId) as { count: number };
          if (currentCount.count + records.length > maxImagesPerProject) {
            throw new ApiError(413, `A project can contain at most ${maxImagesPerProject} photos.`);
          }
          const insert = database.prepare(`
            INSERT INTO media (id, project_id, original_name, storage_key, mime_type, size_bytes, sha256, created_at, width, height)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE NOT EXISTS (SELECT 1 FROM media WHERE project_id = ? AND sha256 = ?)
          `);
          for (const item of records) {
            const result = insert.run(
              item.id, item.projectId, item.originalName, item.storageKey, item.mimeType,
              item.sizeBytes, item.sha256, item.createdAt, item.width, item.height, item.projectId, item.sha256,
            );
            if (result.changes !== 1) throw new ApiError(409, `${item.originalName} is already in this project.`);
          }
          database.prepare("UPDATE projects SET cover_media_id = COALESCE(cover_media_id, ?), updated_at = ? WHERE id = ?")
            .run(records[0].id, new Date().toISOString(), projectId);
          logActivity(database, user.id, "media.uploaded", "project", projectId, { count: records.length });
        })();
        response.status(201).json(records.map((item) => ({
          id: item.id,
          projectId: item.projectId,
          originalName: item.originalName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          sha256: item.sha256,
          width: item.width,
          height: item.height,
          createdAt: item.createdAt,
          uploadStatus: item.uploadStatus,
        })));
      } catch (error) {
        try {
          await Promise.all([
            ...files.map((file) => removeIfPresent(file.path)),
            ...storedKeys.map((key) => storage.delete(key)),
          ]);
        } catch (cleanupError) {
          next(cleanupError);
          return;
        }
        if (error instanceof ApiError) {
          response.status(error.status).json({ error: error.message });
          return;
        }
        next(error);
      }
    });
  });

  app.get("/api/projects/:projectId/media", requireAuth, (request, response) => {
    const user = currentUser(response);
    const projectId = routeParam(request, "projectId");
    const exists = database.prepare("SELECT 1 FROM projects WHERE id = ? AND owner_id = ?")
      .get(projectId, user.id);
    if (!exists) throw new ApiError(404, "Project not found.");
    const rows = database.prepare(`
      SELECT m.id, m.project_id AS projectId, m.original_name AS originalName,
        m.mime_type AS mimeType, m.size_bytes AS sizeBytes, m.sha256,
        m.width, m.height, m.created_at AS createdAt,
        EXISTS(SELECT 1 FROM processing_jobs j WHERE j.media_id = m.id) AS isProcessing
      FROM media m WHERE m.project_id = ? ORDER BY m.created_at DESC
    `).all(projectId) as MediaItem[];
    response.json(rows.map((item) => ({
      ...item,
      uploadStatus: "stored" as const,
      isProcessing: Boolean(item.isProcessing),
    })));
  });

  app.get("/api/media", requireAuth, (_request, response) => {
    const user = currentUser(response);
    const rows = database.prepare(`
      SELECT m.id, m.project_id AS projectId, m.original_name AS originalName,
        m.mime_type AS mimeType, m.size_bytes AS sizeBytes, m.sha256,
        m.width, m.height, m.created_at AS createdAt, p.name AS projectName
      FROM media m JOIN projects p ON p.id = m.project_id
      WHERE p.owner_id = ? ORDER BY m.created_at DESC
    `).all(user.id) as MediaItem[];
    response.json(rows.map((item) => ({ ...item, uploadStatus: "stored" as const })));
  });

  app.delete("/api/media/:mediaId", requireAuth, async (request, response) => {
    const user = currentUser(response);
    const mediaId = routeParam(request, "mediaId");
    const row = database.prepare(`
      SELECT m.id, m.storage_key AS storageKey, m.project_id AS projectId
      FROM media m JOIN projects p ON p.id = m.project_id
      WHERE m.id = ? AND p.owner_id = ?
    `).get(mediaId, user.id) as { id: string; storageKey: string; projectId: string } | undefined;
    if (!row) throw new ApiError(404, "Photo not found.");
    const job = database.prepare("SELECT 1 FROM processing_jobs WHERE media_id = ? LIMIT 1").get(row.id);
    if (job) throw new ApiError(409, "This photo is attached to a processing job and can no longer be deleted.");

    const stagedKey = `${randomUUID()}.deleted`;
    await storage.move(row.storageKey, stagedKey);
    try {
      database.transaction(() => {
        if (database.prepare("SELECT 1 FROM processing_jobs WHERE media_id = ? LIMIT 1").get(row.id)) {
          throw new ApiError(409, "This photo is attached to a processing job and can no longer be deleted.");
        }
        database.prepare("DELETE FROM media WHERE id = ?").run(row.id);
        database.prepare(`
          UPDATE projects
          SET cover_media_id = (SELECT id FROM media WHERE project_id = ? ORDER BY created_at DESC LIMIT 1),
              updated_at = ?
          WHERE id = ?
        `).run(row.projectId, new Date().toISOString(), row.projectId);
        logActivity(database, user.id, "media.deleted", "media", row.id, { projectId: row.projectId });
      })();
    } catch (error) {
      await storage.move(stagedKey, row.storageKey);
      if (error instanceof ApiError) {
        response.status(error.status).json({ error: error.message });
        return;
      }
      throw error;
    }
    await storage.delete(stagedKey);
    response.json({ ok: true });
  });

  app.get("/api/media/:mediaId/original", requireAuth, (request, response, next) => {
    const user = currentUser(response);
    const mediaId = routeParam(request, "mediaId");
    const row = database.prepare(`
      SELECT m.storage_key AS storageKey, m.mime_type AS mimeType
      FROM media m JOIN projects p ON p.id = m.project_id
      WHERE m.id = ? AND p.owner_id = ?
    `).get(mediaId, user.id) as { storageKey: string; mimeType: string } | undefined;
    if (!row) {
      next(new ApiError(404, "Photo not found."));
      return;
    }
    response.set({
      "Content-Type": row.mimeType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    const stream = storage.openReadStream(row.storageKey);
    stream.on("error", next);
    stream.pipe(response);
  });

  const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
    void next;
    if (response.headersSent) return;
    if (error instanceof ApiError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    console.error("API request failed:", error);
    response.status(500).json({ error: "The request could not be completed. Check the server logs." });
  };
  app.use(errorHandler);

  return app;
}

function safeOriginalName(name: string): string {
  const base = path.basename(name.replace(/\\/g, "/")).replace(/\p{Cc}/gu, "").trim();
  return (base || "upload").slice(0, 255);
}
