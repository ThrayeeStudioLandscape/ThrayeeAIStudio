import { z } from "zod";

export interface WanVideoInput {
  jobId: string;
  model: string;
  imageBase64: string;
  mimeType: string;
  prompt: string;
  motion: string;
  durationSeconds: number;
  preset: string;
}

export interface WanVideoOutput {
  videoBase64: string;
  videoMimeType: string;
  modelName?: string;
  modelVersion?: string;
}

export interface WanVideoJobStatus {
  status: "queued" | "running" | "completed" | "failed";
  error?: string;
  output?: WanVideoOutput;
}

export interface WanVideoProvider {
  readonly configured: boolean;
  readonly model: string;
  submit(input: WanVideoInput): Promise<string>;
  getStatus(jobId: string): Promise<WanVideoJobStatus>;
}

const maxEncodedVideoBytes = Math.ceil(120 * 1024 * 1024 * 4 / 3) + 8;
const outputSchema = z.object({
  videoBase64: z.string().max(maxEncodedVideoBytes),
  videoMimeType: z.literal("video/mp4"),
  modelName: z.string().max(200).optional(),
  modelVersion: z.string().max(200).optional(),
}).strict();
const statusResponseSchema = z.object({
  status: z.string(),
  error: z.unknown().optional(),
  output: outputSchema.optional(),
}).passthrough();

export class RunpodWanProvider implements WanVideoProvider {
  readonly configured = true;
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    endpointId: string,
    readonly model: string,
  ) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(endpointId)) throw new Error("VIDEO_RUNPOD_ENDPOINT_ID is invalid.");
    this.baseUrl = `https://api.runpod.ai/v2/${endpointId}`;
  }

  async submit(input: WanVideoInput): Promise<string> {
    const parsed = z.object({ id: z.string().min(1) }).passthrough().safeParse(await this.request(`${this.baseUrl}/run`, {
      method: "POST",
      body: JSON.stringify({ input }),
    }));
    if (!parsed.success) throw new Error("RunPod did not return a valid video-generation job ID.");
    return parsed.data.id;
  }

  async getStatus(jobId: string): Promise<WanVideoJobStatus> {
    const parsed = statusResponseSchema.safeParse(await this.request(`${this.baseUrl}/status/${encodeURIComponent(jobId)}`));
    if (!parsed.success) throw new Error("RunPod returned an invalid image-to-video job status.");
    const body = parsed.data;
    const statusMap: Record<string, WanVideoJobStatus["status"]> = {
      IN_QUEUE: "queued",
      IN_PROGRESS: "running",
      COMPLETED: "completed",
      FAILED: "failed",
      CANCELLED: "failed",
      TIMED_OUT: "failed",
    };
    const status = typeof body.status === "string" ? statusMap[body.status] : undefined;
    if (!status) throw new Error("RunPod returned an unrecognized video-generation status.");
    return {
      status,
      error: typeof body.error === "string" ? this.redact(body.error).slice(0, 1000) : undefined,
      output: body.output,
    };
  }

  private async request(url: string, init: RequestInit = {}): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new Error("Wan video-generation endpoint is unavailable. Check the RunPod endpoint and network.");
    }
    let payload: unknown;
    try {
      payload = await readJsonResponse(response, maxEncodedVideoBytes + 1024 * 1024);
    } catch (error) {
      if (!response.ok) throw new Error(`RunPod returned HTTP ${response.status} with an invalid or oversized response.`);
      throw error;
    }
    if (!response.ok) {
      const body = payload && typeof payload === "object" ? payload as { error?: unknown } : null;
      const message = typeof body?.error === "string" ? this.redact(body.error).slice(0, 500) : "";
      throw new Error(message || `RunPod returned HTTP ${response.status}.`);
    }
    if (!payload || typeof payload !== "object") throw new Error("RunPod returned an invalid video response.");
    return payload;
  }

  private redact(message: string): string {
    return this.apiKey ? message.split(this.apiKey).join("[redacted]") : message;
  }
}

async function readJsonResponse(response: Response, maxBytes: number): Promise<unknown> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel();
    throw new Error("RunPod response exceeds the configured video result limit.");
  }
  if (!response.body) throw new Error("RunPod returned an empty response.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("RunPod response exceeds the configured video result limit.");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total).toString("utf8")) as unknown;
  } catch {
    throw new Error("RunPod returned invalid JSON.");
  }
}

export function createWanVideoProviderFromEnv(): WanVideoProvider | undefined {
  const apiKey = process.env.VIDEO_RUNPOD_API_KEY?.trim();
  const endpointId = process.env.VIDEO_RUNPOD_ENDPOINT_ID?.trim();
  const model = process.env.VIDEO_GENERATION_MODEL?.trim() || "Wan2.2-TI2V-5B";
  if (!apiKey && !endpointId) return undefined;
  if (!apiKey || !endpointId) {
    throw new Error("Configure both VIDEO_RUNPOD_API_KEY and VIDEO_RUNPOD_ENDPOINT_ID to enable image-to-video.");
  }
  if (model.length > 200) throw new Error("VIDEO_GENERATION_MODEL must be at most 200 characters.");
  return new RunpodWanProvider(apiKey, endpointId, model);
}
