import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import Database from "better-sqlite3";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { fileTypeFromBuffer } from "file-type";
import { imageSize } from "image-size";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type {
  AuthUser,
  BrandSettings,
  CampaignStatus,
  CreativeFormat,
  CreativeImage,
  CreativeImageRef,
  CreativeLayout,
  CreativePlatform,
  CreativeTemplate,
  CreativeTextKind,
  MarketingCampaign,
} from "./types.js";
import type { StorageAdapter } from "./storage.js";

const formats: CreativeFormat[] = [
  "instagram-portrait",
  "instagram-story",
  "instagram-square",
  "youtube-thumbnail",
  "youtube-community",
  "carousel",
  "before-after",
];
const textKinds: CreativeTextKind[] = [
  "instagram-caption",
  "youtube-title",
  "youtube-description",
  "instagram-hashtags",
  "youtube-hashtags",
  "project-description",
  "advertising-copy",
  "lead-cta",
  "seo-description",
];
const imageExtensions = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const maxLogoBytes = 5 * 1024 * 1024;
const defaultLayout: CreativeLayout = {
  headlineX: 0.08,
  headlineY: 0.78,
  headlineSize: 64,
  alignment: "left",
  overlayOpacity: 0.16,
};
const layoutSchema = z.object({
  headlineX: z.number().min(0).max(1),
  headlineY: z.number().min(0.35).max(0.96),
  headlineSize: z.number().int().min(28).max(144),
  alignment: z.enum(["left", "center", "right"]),
  overlayOpacity: z.number().min(0).max(0.65),
}).strict();
const imageRefSchema = z.object({
  id: z.string().uuid(),
  sourceType: z.enum(["approved", "original"]),
}).strict();
const brandPatchSchema = z.object({
  brandName: z.literal("Thrayee Studio").optional(),
  primaryColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  secondaryColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  backgroundColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  fontFamily: z.enum(["Manrope", "DM Sans", "Georgia", "Playfair Display"]).optional(),
  phone: z.string().trim().min(1).max(40).optional(),
  email: z.string().trim().email().max(254).optional(),
  website: z.string().trim().url().max(300).optional(),
  location: z.string().trim().min(1).max(120).optional(),
  standardCta: z.string().trim().min(1).max(160).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const campaignInputSchema = z.object({
  projectId: z.string().uuid(),
  templateId: z.string().uuid().nullable(),
  name: z.string().trim().min(1).max(120),
  platform: z.enum(["instagram", "youtube"]),
  format: z.enum(formats),
  headline: z.string().max(180),
  caption: z.string().max(5000),
  hashtags: z.string().max(2000),
  youtubeHashtags: z.string().max(2000),
  cta: z.string().max(300),
  projectDescription: z.string().max(5000),
  adCopy: z.string().max(5000),
  seoDescription: z.string().max(5000),
  youtubeTitle: z.string().max(120),
  youtubeDescription: z.string().max(5000),
  status: z.enum(["draft", "ready", "exported", "archived"]).default("draft"),
  imageRefs: z.array(imageRefSchema).min(1).max(10),
  layout: layoutSchema,
}).strict().superRefine((value, context) => {
  const expectedPlatform = value.format.startsWith("youtube-") ? "youtube" : "instagram";
  if (value.platform !== expectedPlatform) {
    context.addIssue({ code: "custom", path: ["platform"], message: "Platform must match the selected format." });
  }
  if (value.format === "carousel" && value.imageRefs.length < 2) {
    context.addIssue({ code: "custom", path: ["imageRefs"], message: "A carousel needs at least two images." });
  }
  if (value.format === "before-after"
    && (value.imageRefs.length !== 1 || value.imageRefs[0]?.sourceType !== "approved")) {
    context.addIssue({ code: "custom", path: ["imageRefs"], message: "Before-and-after creatives need one approved processed image." });
  }
  if (new Set(value.imageRefs.map((image) => `${image.sourceType}:${image.id}`)).size !== value.imageRefs.length) {
    context.addIssue({ code: "custom", path: ["imageRefs"], message: "Duplicate photos are not allowed in a creative." });
  }
});
const templateInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  format: z.enum(formats),
  layout: layoutSchema,
}).strict();
const generateInputSchema = z.object({
  projectId: z.string().uuid(),
  kind: z.enum(textKinds),
  instructions: z.string().trim().max(1200).default(""),
}).strict();

export interface TextGenerationRequest {
  kind: CreativeTextKind;
  instructions: string;
  project: { name: string; category: string; location: string; description: string };
  brand: Pick<BrandSettings, "brandName" | "phone" | "email" | "website" | "location" | "standardCta">;
}

export interface TextGenerationProvider {
  generate(request: TextGenerationRequest): Promise<string>;
}

export class OpenAiCompatibleTextProvider implements TextGenerationProvider {
  private readonly endpoint: URL;

  constructor(
    endpoint: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {
    this.endpoint = new URL(endpoint);
    const localHttp = this.endpoint.protocol === "http:"
      && ["localhost", "127.0.0.1", "::1"].includes(this.endpoint.hostname);
    if (this.endpoint.protocol !== "https:" && !localHttp) {
      throw new Error("TEXT_GENERATION_URL must use HTTPS, except for a local development endpoint.");
    }
    if (this.endpoint.username || this.endpoint.password || this.endpoint.hash) {
      throw new Error("TEXT_GENERATION_URL must not contain credentials or a fragment.");
    }
  }

  async generate(input: TextGenerationRequest): Promise<string> {
    const system = [
      "You write polished, premium, natural marketing content for Thrayee Studio, a landscape design and execution studio in Hyderabad.",
      "Use only facts in the supplied project details. Never invent services, project results, client names, awards, guarantees, pricing, contact details, or locations.",
      "Use the exact brand name Thrayee Studio. Preserve the real landscape design and do not claim details absent from the source information.",
      `Only use these configured brand contact details when relevant: ${input.brand.phone}, ${input.brand.email}, ${input.brand.website}, ${input.brand.location}.`,
      "Return only the requested content, with no prefatory explanation or markdown fences.",
    ].join(" ");
    const prompt = [
      `Content type: ${input.kind}`,
      `Project name: ${input.project.name}`,
      `Category: ${input.project.category}`,
      `Location: ${input.project.location}`,
      `Project description: ${input.project.description || "Not provided; do not infer missing project facts."}`,
      `Brand CTA: ${input.brand.standardCta}`,
      `User direction: ${input.instructions || "No additional direction."}`,
    ].join("\n");
    let response: globalThis.Response;
    try {
      response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
          temperature: 0.65,
          max_tokens: 800,
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new Error("The text-generation provider is unavailable. Check its URL and network connectivity.");
    }
    const payload = await response.json().catch(() => null) as {
      choices?: Array<{ message?: { content?: unknown } }>;
      error?: { message?: unknown } | string;
    } | null;
    if (!response.ok) {
      const providerMessage = typeof payload?.error === "string"
        ? payload.error
        : payload?.error?.message;
      const message = typeof providerMessage === "string" ? providerMessage.slice(0, 300) : "";
      throw new Error(message || `Text-generation provider returned HTTP ${response.status}.`);
    }
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("Text-generation provider returned no usable content.");
    }
    return content.trim().slice(0, 5000);
  }
}

export function createTextGenerationProviderFromEnv(): TextGenerationProvider | undefined {
  const endpoint = process.env.TEXT_GENERATION_URL?.trim();
  const apiKey = process.env.TEXT_GENERATION_API_KEY?.trim();
  const model = process.env.TEXT_GENERATION_MODEL?.trim();
  if (!endpoint && !apiKey && !model) return undefined;
  if (!endpoint || !apiKey || !model) {
    throw new Error("Configure TEXT_GENERATION_URL, TEXT_GENERATION_API_KEY, and TEXT_GENERATION_MODEL together.");
  }
  return new OpenAiCompatibleTextProvider(endpoint, apiKey, model);
}

interface CreativeRouteOptions {
  database: Database.Database;
  storage: StorageAdapter;
  stagingDirectory: string;
  requireAuth: RequestHandler;
  currentUser: (response: Response) => AuthUser;
  textProvider?: TextGenerationProvider;
}

class CreativeApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "CreativeApiError";
  }
}

const builtInTemplates: CreativeTemplate[] = [
  { id: "00000000-0000-4000-8000-000000000101", name: "Rooted Editorial", format: "instagram-portrait", layout: defaultLayout, builtIn: true },
  { id: "00000000-0000-4000-8000-000000000102", name: "Garden Notes", format: "instagram-story", layout: { ...defaultLayout, headlineX: 0.1, headlineY: 0.83, headlineSize: 68 }, builtIn: true },
  { id: "00000000-0000-4000-8000-000000000103", name: "Quiet Geometry", format: "instagram-square", layout: { ...defaultLayout, headlineX: 0.07, headlineY: 0.8, headlineSize: 58 }, builtIn: true },
  { id: "00000000-0000-4000-8000-000000000104", name: "Landscape Feature", format: "youtube-thumbnail", layout: { ...defaultLayout, headlineX: 0.06, headlineY: 0.82, headlineSize: 72 }, builtIn: true },
  { id: "00000000-0000-4000-8000-000000000105", name: "Community Garden", format: "youtube-community", layout: { ...defaultLayout, headlineX: 0.08, headlineY: 0.78, headlineSize: 58 }, builtIn: true },
  { id: "00000000-0000-4000-8000-000000000106", name: "Living Sequence", format: "carousel", layout: defaultLayout, builtIn: true },
  { id: "00000000-0000-4000-8000-000000000107", name: "Before / After", format: "before-after", layout: { ...defaultLayout, headlineX: 0.07, headlineY: 0.84, headlineSize: 60 }, builtIn: true },
];
export function createCreativeRouter({
  database,
  storage,
  stagingDirectory,
  requireAuth,
  currentUser,
  textProvider,
}: CreativeRouteOptions) {
  const router = express.Router();
  const uploadLogo = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fileSize: maxLogoBytes },
  });
  const generationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
  });
  router.use(requireAuth);

  const ensureBrand = (ownerId: string) => {
    const now = new Date().toISOString();
    database.prepare("INSERT OR IGNORE INTO brand_settings (owner_id, updated_at) VALUES (?, ?)")
      .run(ownerId, now);
    return database.prepare(`
      SELECT owner_id AS ownerId, brand_name AS brandName, logo_storage_key AS logoStorageKey,
        primary_color AS primaryColor, secondary_color AS secondaryColor, accent_color AS accentColor,
        background_color AS backgroundColor, font_family AS fontFamily, phone, email, website,
        location, standard_cta AS standardCta, updated_at AS updatedAt
      FROM brand_settings WHERE owner_id = ?
    `).get(ownerId) as Record<string, unknown>;
  };
  const mapBrand = (row: Record<string, unknown>): BrandSettings => ({
    brandName: "Thrayee Studio",
    logoUrl: row.logoStorageKey ? "/api/creative/brand/logo" : null,
    primaryColor: String(row.primaryColor),
    secondaryColor: String(row.secondaryColor),
    accentColor: String(row.accentColor),
    backgroundColor: String(row.backgroundColor),
    fontFamily: row.fontFamily as BrandSettings["fontFamily"],
    phone: String(row.phone),
    email: String(row.email),
    website: String(row.website),
    location: String(row.location),
    standardCta: String(row.standardCta),
    updatedAt: String(row.updatedAt),
  });
  const validateProject = (projectId: string, ownerId: string) => {
    const project = database.prepare(`
      SELECT id, name, category, location, description FROM projects
      WHERE id = ? AND owner_id = ? AND archived_at IS NULL
    `).get(projectId, ownerId) as {
      id: string; name: string; category: string; location: string; description: string;
    } | undefined;
    if (!project) throw new CreativeApiError(404, "Active project not found.");
    return project;
  };
  const validateImageRefs = (projectId: string, ownerId: string, refs: CreativeImageRef[]) => {
    for (const ref of refs) {
      const exists = ref.sourceType === "approved"
        ? database.prepare(`
            SELECT 1 FROM processing_jobs j
            JOIN projects p ON p.id = j.project_id
            WHERE j.id = ? AND j.project_id = ? AND p.owner_id = ?
              AND j.stage = 'cleaning' AND j.status = 'completed'
              AND j.approval_status = 'approved' AND j.result_storage_key IS NOT NULL
          `).get(ref.id, projectId, ownerId)
        : database.prepare(`
            SELECT 1 FROM media m JOIN projects p ON p.id = m.project_id
            WHERE m.id = ? AND m.project_id = ? AND p.owner_id = ?
          `).get(ref.id, projectId, ownerId);
      if (!exists) throw new CreativeApiError(400, "Each selected photo must belong to this project and meet its approval requirement.");
    }
  };
  const validateTemplate = (templateId: string | null, format: CreativeFormat, ownerId: string) => {
    if (!templateId) return;
    const builtIn = builtInTemplates.find((template) => template.id === templateId);
    if (builtIn) {
      if (builtIn.format !== format) throw new CreativeApiError(400, "The selected template does not match this creative format.");
      return;
    }
    const row = database.prepare("SELECT format FROM creative_templates WHERE id = ? AND owner_id = ?")
      .get(templateId, ownerId) as { format: CreativeFormat } | undefined;
    if (!row) throw new CreativeApiError(404, "Creative template not found.");
    if (row.format !== format) throw new CreativeApiError(400, "The selected template does not match this creative format.");
  };
  const campaignSelect = `
    SELECT c.id, c.project_id AS projectId, p.name AS projectName, c.template_id AS templateId,
      c.name, c.platform, c.format, c.headline, c.caption, c.hashtags,
      c.youtube_hashtags AS youtubeHashtags, c.cta,
      c.project_description AS projectDescription, c.ad_copy AS adCopy,
      c.seo_description AS seoDescription,
      c.youtube_title AS youtubeTitle, c.youtube_description AS youtubeDescription,
      c.status, c.image_refs_json AS imageRefsJson, c.layout_json AS layoutJson,
      c.created_at AS createdAt, c.updated_at AS updatedAt
    FROM marketing_campaigns c JOIN projects p ON p.id = c.project_id
  `;
  const mapCampaign = (row: Record<string, unknown>): MarketingCampaign => ({
    id: String(row.id),
    projectId: String(row.projectId),
    projectName: String(row.projectName),
    name: String(row.name),
    platform: row.platform as CreativePlatform,
    format: row.format as CreativeFormat,
    headline: String(row.headline),
    caption: String(row.caption),
    hashtags: String(row.hashtags),
    youtubeHashtags: String(row.youtubeHashtags),
    cta: String(row.cta),
    projectDescription: String(row.projectDescription),
    adCopy: String(row.adCopy),
    seoDescription: String(row.seoDescription),
    youtubeTitle: String(row.youtubeTitle),
    youtubeDescription: String(row.youtubeDescription),
    status: row.status as CampaignStatus,
    imageRefs: JSON.parse(String(row.imageRefsJson)) as CreativeImageRef[],
    templateId: row.templateId ? String(row.templateId) : null,
    layout: JSON.parse(String(row.layoutJson)) as CreativeLayout,
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  });
  const validateCampaign = (
    input: z.infer<typeof campaignInputSchema>,
    ownerId: string,
  ) => {
    validateProject(input.projectId, ownerId);
    validateImageRefs(input.projectId, ownerId, input.imageRefs);
    validateTemplate(input.templateId, input.format, ownerId);
  };

  router.get("/status", (_request, response) => {
    response.json({
      configured: Boolean(textProvider),
      message: textProvider
        ? "Text-generation provider is configured."
        : "AI text generation is not configured. Add server-side TEXT_GENERATION_URL, TEXT_GENERATION_API_KEY, and TEXT_GENERATION_MODEL to enable it.",
    });
  });

  router.get("/brand", (_request, response) => {
    const user = currentUser(response);
    response.json(mapBrand(ensureBrand(user.id)));
  });

  router.patch("/brand", (request, response) => {
    const parsed = brandPatchSchema.safeParse(request.body);
    if (!parsed.success) throw new CreativeApiError(400, "Provide valid brand settings.");
    const user = currentUser(response);
    const current = ensureBrand(user.id);
    const values = { ...current, ...parsed.data };
    database.prepare(`
      UPDATE brand_settings SET primary_color = ?, secondary_color = ?, accent_color = ?,
        background_color = ?, font_family = ?, phone = ?, email = ?, website = ?,
        location = ?, standard_cta = ?, updated_at = ?
      WHERE owner_id = ?
    `).run(
      values.primaryColor,
      values.secondaryColor,
      values.accentColor,
      values.backgroundColor,
      values.fontFamily,
      values.phone,
      values.email,
      values.website,
      values.location,
      values.standardCta,
      new Date().toISOString(),
      user.id,
    );
    response.json(mapBrand(ensureBrand(user.id)));
  });

  router.get("/brand/logo", (_request, response, next) => {
    const user = currentUser(response);
    const row = database.prepare(`
      SELECT logo_storage_key AS storageKey, logo_mime_type AS mimeType
      FROM brand_settings WHERE owner_id = ?
    `).get(user.id) as { storageKey: string | null; mimeType: string | null } | undefined;
    if (!row?.storageKey || !row.mimeType) {
      next(new CreativeApiError(404, "Brand logo not found."));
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

  router.post("/brand/logo", uploadLogo.single("logo"), async (request, response) => {
    const file = request.file;
    if (!file) throw new CreativeApiError(400, "Choose a PNG, JPEG, or WebP logo.");
    const detected = await fileTypeFromBuffer(file.buffer);
    const extension = detected ? imageExtensions.get(detected.mime) : undefined;
    if (!detected || !extension || detected.mime !== file.mimetype) {
      throw new CreativeApiError(415, "The logo file signature must match a supported PNG, JPEG, or WebP image.");
    }
    try {
      const dimensions = imageSize(file.buffer);
      if (!dimensions.width || !dimensions.height || dimensions.width * dimensions.height > 100_000_000) {
        throw new CreativeApiError(400, "The logo has invalid or unsupported image dimensions.");
      }
    } catch (error) {
      if (error instanceof CreativeApiError) throw error;
      throw new CreativeApiError(400, "The logo image could not be decoded.");
    }
    const user = currentUser(response);
    const key = `${user.id}_brand_${randomUUID()}.${extension}`;
    const tempPath = path.join(stagingDirectory, `${randomUUID()}.brand`);
    await writeFile(tempPath, file.buffer, { flag: "wx" });
    try {
      await storage.putFile(tempPath, key);
      database.prepare(`
        INSERT INTO brand_settings (owner_id, logo_storage_key, logo_mime_type, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(owner_id) DO UPDATE SET
          logo_storage_key = excluded.logo_storage_key,
          logo_mime_type = excluded.logo_mime_type,
          updated_at = excluded.updated_at
      `).run(user.id, key, detected.mime, new Date().toISOString());
    } catch (error) {
      await unlink(tempPath).catch(() => undefined);
      await storage.delete(key);
      throw error;
    }
    response.status(201).json(mapBrand(ensureBrand(user.id)));
  });

  router.get("/images", (request, response) => {
    const user = currentUser(response);
    const projectId = typeof request.query.projectId === "string" ? request.query.projectId : "";
    if (!z.string().uuid().safeParse(projectId).success) throw new CreativeApiError(400, "Choose a valid project.");
    validateProject(projectId, user.id);
    const rows = database.prepare(`
      SELECT j.id, j.project_id AS projectId, j.media_id AS mediaId,
        m.original_name AS name, m.width, m.height, m.created_at AS createdAt
      FROM processing_jobs j
      JOIN media m ON m.id = j.media_id
      JOIN projects p ON p.id = j.project_id
      WHERE j.project_id = ? AND p.owner_id = ? AND j.stage = 'cleaning'
        AND j.status = 'completed' AND j.approval_status = 'approved'
        AND j.result_storage_key IS NOT NULL
      ORDER BY j.completed_at DESC, j.created_at DESC
    `).all(projectId, user.id) as Array<Record<string, unknown>>;
    const images: CreativeImage[] = rows.map((row) => ({
      id: String(row.id),
      sourceType: "approved",
      projectId: String(row.projectId),
      mediaId: String(row.mediaId),
      name: String(row.name),
      imageUrl: `/api/photo-jobs/${String(row.id)}/assets/processed`,
      originalUrl: `/api/media/${String(row.mediaId)}/original`,
      width: row.width === null ? null : Number(row.width),
      height: row.height === null ? null : Number(row.height),
      isApproved: true,
      createdAt: String(row.createdAt),
    }));
    if (request.query.includeOriginals === "true") {
      const originals = database.prepare(`
        SELECT m.id, m.project_id AS projectId, m.original_name AS name, m.width, m.height, m.created_at AS createdAt
        FROM media m JOIN projects p ON p.id = m.project_id
        WHERE m.project_id = ? AND p.owner_id = ? ORDER BY m.created_at DESC
      `).all(projectId, user.id) as Array<Record<string, unknown>>;
      images.push(...originals.map((row) => ({
        id: String(row.id),
        sourceType: "original" as const,
        projectId: String(row.projectId),
        mediaId: String(row.id),
        name: String(row.name),
        imageUrl: `/api/media/${String(row.id)}/original`,
        originalUrl: `/api/media/${String(row.id)}/original`,
        width: row.width === null ? null : Number(row.width),
        height: row.height === null ? null : Number(row.height),
        isApproved: false,
        createdAt: String(row.createdAt),
      })));
    }
    response.json(images);
  });

  router.get("/templates", (_request, response) => {
    const user = currentUser(response);
    const rows = database.prepare(`
      SELECT id, name, format, layout_json AS layout, created_at AS createdAt
      FROM creative_templates WHERE owner_id = ? ORDER BY updated_at DESC
    `).all(user.id) as Array<Record<string, unknown>>;
    const custom: CreativeTemplate[] = rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      format: row.format as CreativeFormat,
      layout: JSON.parse(String(row.layout)) as CreativeLayout,
      builtIn: false,
      createdAt: String(row.createdAt),
    }));
    response.json([...builtInTemplates, ...custom]);
  });

  router.post("/templates", (request, response) => {
    const parsed = templateInputSchema.safeParse(request.body);
    if (!parsed.success) throw new CreativeApiError(400, "Provide a template name, format, and valid layout.");
    const user = currentUser(response);
    const id = randomUUID();
    const now = new Date().toISOString();
    try {
      database.prepare(`
        INSERT INTO creative_templates (id, owner_id, name, format, layout_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, user.id, parsed.data.name, parsed.data.format, JSON.stringify(parsed.data.layout), now, now);
    } catch (error) {
      if (isUniqueConstraint(error)) throw new CreativeApiError(409, "A template with that name already exists.");
      throw error;
    }
    response.status(201).json({
      id, name: parsed.data.name, format: parsed.data.format, layout: parsed.data.layout, builtIn: false, createdAt: now,
    } satisfies CreativeTemplate);
  });

  router.delete("/templates/:templateId", (request, response) => {
    const user = currentUser(response);
    const result = database.prepare("DELETE FROM creative_templates WHERE id = ? AND owner_id = ?")
      .run(routeParam(request, "templateId"), user.id);
    if (!result.changes) throw new CreativeApiError(404, "Saved template not found.");
    response.json({ ok: true });
  });

  router.get("/campaigns", (_request, response) => {
    const user = currentUser(response);
    const rows = database.prepare(`${campaignSelect}
      WHERE c.owner_id = ? ORDER BY c.updated_at DESC LIMIT 100`).all(user.id) as Array<Record<string, unknown>>;
    response.json(rows.map(mapCampaign));
  });

  router.get("/campaigns/:campaignId", (request, response) => {
    const user = currentUser(response);
    const row = database.prepare(`${campaignSelect}
      WHERE c.id = ? AND c.owner_id = ?`).get(routeParam(request, "campaignId"), user.id) as Record<string, unknown> | undefined;
    if (!row) throw new CreativeApiError(404, "Campaign not found.");
    response.json(mapCampaign(row));
  });

  router.post("/campaigns", (request, response) => {
    const parsed = campaignInputSchema.safeParse(request.body);
    if (!parsed.success) throw new CreativeApiError(400, "Provide a campaign name, project, format, image, and valid creative settings.");
    const user = currentUser(response);
    validateCampaign(parsed.data, user.id);
    const id = randomUUID();
    const now = new Date().toISOString();
    database.prepare(`
      INSERT INTO marketing_campaigns (
        id, owner_id, project_id, template_id, name, platform, format, headline,
        caption, hashtags, youtube_hashtags, cta, project_description, ad_copy, seo_description,
        youtube_title, youtube_description, status,
        image_refs_json, layout_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, user.id, parsed.data.projectId, parsed.data.templateId, parsed.data.name,
      parsed.data.platform, parsed.data.format, parsed.data.headline, parsed.data.caption,
      parsed.data.hashtags, parsed.data.youtubeHashtags, parsed.data.cta,
      parsed.data.projectDescription, parsed.data.adCopy,
      parsed.data.seoDescription, parsed.data.youtubeTitle,
      parsed.data.youtubeDescription, parsed.data.status, JSON.stringify(parsed.data.imageRefs),
      JSON.stringify(parsed.data.layout), now, now,
    );
    logActivity(database, user.id, "creative.campaign_created", "campaign", id, { projectId: parsed.data.projectId });
    const row = database.prepare(`${campaignSelect} WHERE c.id = ? AND c.owner_id = ?`)
      .get(id, user.id) as Record<string, unknown>;
    response.status(201).json(mapCampaign(row));
  });

  router.patch("/campaigns/:campaignId", (request, response) => {
    const parsed = campaignInputSchema.safeParse(request.body);
    if (!parsed.success) throw new CreativeApiError(400, "Provide valid campaign details and creative settings.");
    const user = currentUser(response);
    const campaignId = routeParam(request, "campaignId");
    const existing = database.prepare("SELECT id FROM marketing_campaigns WHERE id = ? AND owner_id = ?")
      .get(campaignId, user.id);
    if (!existing) throw new CreativeApiError(404, "Campaign not found.");
    validateCampaign(parsed.data, user.id);
    const now = new Date().toISOString();
    database.prepare(`
      UPDATE marketing_campaigns SET project_id = ?, template_id = ?, name = ?, platform = ?, format = ?,
        headline = ?, caption = ?, hashtags = ?, youtube_hashtags = ?, cta = ?, project_description = ?, ad_copy = ?,
        seo_description = ?, youtube_title = ?, youtube_description = ?,
        status = ?, image_refs_json = ?, layout_json = ?, updated_at = ?
      WHERE id = ? AND owner_id = ?
    `).run(
      parsed.data.projectId, parsed.data.templateId, parsed.data.name, parsed.data.platform,
      parsed.data.format, parsed.data.headline, parsed.data.caption, parsed.data.hashtags,
      parsed.data.youtubeHashtags, parsed.data.cta, parsed.data.projectDescription,
      parsed.data.adCopy, parsed.data.seoDescription,
      parsed.data.youtubeTitle, parsed.data.youtubeDescription,
      parsed.data.status, JSON.stringify(parsed.data.imageRefs), JSON.stringify(parsed.data.layout),
      now, campaignId, user.id,
    );
    logActivity(database, user.id, "creative.campaign_updated", "campaign", campaignId, { projectId: parsed.data.projectId });
    const row = database.prepare(`${campaignSelect} WHERE c.id = ? AND c.owner_id = ?`)
      .get(campaignId, user.id) as Record<string, unknown>;
    response.json(mapCampaign(row));
  });

  router.post("/generate", generationLimiter, async (request, response) => {
    if (!textProvider) {
      throw new CreativeApiError(503, "AI text generation is not configured. You can still write and save campaign copy manually.");
    }
    const parsed = generateInputSchema.safeParse(request.body);
    if (!parsed.success) throw new CreativeApiError(400, "Provide a valid project, content type, and brief.");
    const user = currentUser(response);
    const project = validateProject(parsed.data.projectId, user.id);
    const brand = mapBrand(ensureBrand(user.id));
    try {
      const content = await textProvider.generate({
        kind: parsed.data.kind,
        instructions: parsed.data.instructions,
        project: {
          name: project.name,
          category: project.category,
          location: project.location,
          description: project.description,
        },
        brand: {
          brandName: brand.brandName,
          phone: brand.phone,
          email: brand.email,
          website: brand.website,
          location: brand.location,
          standardCta: brand.standardCta,
        },
      });
      if (!content.trim()) throw new Error("Text-generation provider returned empty content.");
      response.json({ content: content.trim().slice(0, 5000) });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The text-generation provider could not generate content.";
      throw new CreativeApiError(502, message.slice(0, 500));
    }
  });

  router.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
    if (response.headersSent) return;
    if (error instanceof CreativeApiError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    if (error instanceof multer.MulterError) {
      response.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400)
        .json({ error: error.code === "LIMIT_FILE_SIZE" ? "Logo files must be 5 MB or smaller." : "Choose one logo file." });
      return;
    }
    next(error);
  });
  return router;
}

function routeParam(request: Request, name: string): string {
  const value = request.params[name];
  return typeof value === "string" ? value : "";
}

function isUniqueConstraint(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "SQLITE_CONSTRAINT_UNIQUE";
}

function logActivity(
  database: Database.Database,
  actorUserId: string,
  eventType: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown>,
): void {
  database.prepare(`
    INSERT INTO activity_logs (id, actor_user_id, event_type, target_type, target_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), actorUserId, eventType, targetType, targetId, JSON.stringify(details), new Date().toISOString());
}
