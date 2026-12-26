import { z } from "zod";
import type { MaskStroke, PhotoEnhancementSettings, PhotoJobStage } from "./types.js";

const remoteJobSchema = z.object({
  id: z.string().min(1).max(200).optional(),
  status: z.enum(["queued", "running", "completed", "failed"]),
  error: z.string().max(1000).optional(),
  modelName: z.string().max(200).optional(),
  modelVersion: z.string().max(200).optional(),
  assets: z.array(z.enum(["analysis", "mask", "processed"])).default([]),
});

export interface PhotoProcessorRequest {
  id: string;
  stage: PhotoJobStage;
  fileName: string;
  mimeType: string;
  originalBase64: string;
  settings: PhotoEnhancementSettings;
  maskBase64?: string;
  maskEdits: MaskStroke[];
}

export interface PhotoProcessorResult {
  status: "queued" | "running" | "completed" | "failed";
  error?: string;
  modelName?: string;
  modelVersion?: string;
  assets: Partial<Record<"analysis" | "mask" | "processed", { mimeType: string; base64: string }>>;
}

export interface PhotoProcessingProvider {
  submit(job: PhotoProcessorRequest): Promise<string>;
  getStatus(jobId: string): Promise<PhotoProcessorResult>;
  retry(jobId: string): Promise<void>;
}

export class HttpPhotoProcessingProvider implements PhotoProcessingProvider {
  private readonly baseUrl: URL;

  constructor(baseUrl: string, private readonly token: string) {
    this.baseUrl = new URL(baseUrl);
    if (!["http:", "https:"].includes(this.baseUrl.protocol)) {
      throw new Error("GPU_SERVICE_URL must use HTTP or HTTPS.");
    }
    this.baseUrl.pathname = `${this.baseUrl.pathname.replace(/\/+$/, "")}/`;
  }

  async submit(job: PhotoProcessorRequest): Promise<string> {
    const response = await this.request("v1/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(job),
    });
    const body = await response.json() as { id?: unknown };
    if (typeof body.id !== "string" || !body.id) throw new Error("GPU service returned an invalid job ID.");
    return body.id;
  }

  async getStatus(jobId: string): Promise<PhotoProcessorResult> {
    const response = await this.request(`v1/jobs/${encodeURIComponent(jobId)}`);
    const parsed = remoteJobSchema.safeParse(await response.json());
    if (!parsed.success) throw new Error("GPU service returned an invalid job status.");
    const assets: PhotoProcessorResult["assets"] = {};
    for (const role of parsed.data.assets) {
      const assetResponse = await this.request(`v1/jobs/${encodeURIComponent(jobId)}/assets/${role}`);
      const contentType = assetResponse.headers.get("content-type")?.split(";")[0] ?? "";
      if (!["image/png", "image/jpeg", "image/webp"].includes(contentType)) {
        throw new Error(`GPU service returned an unsupported ${role} image type.`);
      }
      const bytes = Buffer.from(await assetResponse.arrayBuffer());
      if (bytes.length > 50 * 1024 * 1024) throw new Error(`GPU service ${role} image exceeds the 50 MB limit.`);
      assets[role] = { mimeType: contentType, base64: bytes.toString("base64") };
    }
    return {
      status: parsed.data.status,
      error: parsed.data.error,
      modelName: parsed.data.modelName,
      modelVersion: parsed.data.modelVersion,
      assets,
    };
  }

  async retry(jobId: string): Promise<void> {
    await this.request(`v1/jobs/${encodeURIComponent(jobId)}/retry`, { method: "POST" });
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    let response: Response;
    try {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${this.token}`);
      response = await fetch(new URL(path, this.baseUrl), {
        ...init,
        headers,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error("GPU processing service is unavailable. Check its URL and network connectivity.");
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: unknown } | null;
      const message = typeof body?.error === "string" ? body.error.slice(0, 500) : "";
      throw new Error(message || `GPU processing service returned HTTP ${response.status}.`);
    }
    return response;
  }
}

export function createPhotoProcessingProviderFromEnv(): PhotoProcessingProvider | undefined {
  const url = process.env.GPU_SERVICE_URL?.trim();
  const token = process.env.GPU_SERVICE_TOKEN?.trim();
  if (!url && !token) return undefined;
  if (!url || !token) {
    throw new Error("Configure both GPU_SERVICE_URL and GPU_SERVICE_TOKEN to enable photo processing.");
  }
  if (token.length < 32) throw new Error("GPU_SERVICE_TOKEN must contain at least 32 characters.");
  return new HttpPhotoProcessingProvider(url, token);
}
