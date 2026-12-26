export interface GpuPipelineInput {
  jobId: string;
  stage: "analysis" | "cleaning";
  fileName: string;
  mimeType: string;
  originalBase64: string;
  settings: Record<string, unknown>;
  maskBase64?: string;
  maskEdits: unknown[];
  protectedElements: string[];
  instructions: string;
}

export interface GpuPipelineOutput {
  analysisBase64?: string;
  analysisMimeType?: string;
  maskBase64?: string;
  maskMimeType?: string;
  processedBase64?: string;
  processedMimeType?: string;
  modelName?: string;
  modelVersion?: string;
}

export interface RunpodJobStatus {
  status: "queued" | "running" | "completed" | "failed";
  error?: string;
  output?: GpuPipelineOutput;
}

export interface RunpodProvider {
  readonly configured: boolean;
  submit(input: GpuPipelineInput): Promise<string>;
  getStatus(jobId: string): Promise<RunpodJobStatus>;
}

export class HttpRunpodProvider implements RunpodProvider {
  readonly configured = true;
  private readonly baseUrl: string;

  constructor(private readonly apiKey: string, endpointId: string) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(endpointId)) throw new Error("RUNPOD_ENDPOINT_ID is invalid.");
    this.baseUrl = `https://api.runpod.ai/v2/${endpointId}`;
  }

  async submit(input: GpuPipelineInput): Promise<string> {
    const body = await this.request(`${this.baseUrl}/run`, {
      method: "POST",
      body: JSON.stringify({ input }),
    }) as { id?: unknown };
    if (typeof body.id !== "string" || !body.id) throw new Error("RunPod did not return a job ID.");
    return body.id;
  }

  async getStatus(jobId: string): Promise<RunpodJobStatus> {
    const body = await this.request(`${this.baseUrl}/status/${encodeURIComponent(jobId)}`) as {
      status?: unknown;
      error?: unknown;
      output?: GpuPipelineOutput;
    };
    const statusMap: Record<string, RunpodJobStatus["status"]> = {
      IN_QUEUE: "queued",
      IN_PROGRESS: "running",
      COMPLETED: "completed",
      FAILED: "failed",
      CANCELLED: "failed",
      TIMED_OUT: "failed",
    };
    const status = typeof body.status === "string" ? statusMap[body.status] : undefined;
    if (!status) throw new Error("RunPod returned an unrecognized job status.");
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
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new Error("RunPod is unreachable. Check the GPU endpoint and network connectivity.");
    }
    const payload = await response.json().catch(() => null) as { error?: unknown } | null;
    if (!response.ok) {
      const message = typeof payload?.error === "string" ? this.redact(payload.error).slice(0, 500) : "";
      throw new Error(message || `RunPod returned HTTP ${response.status}.`);
    }
    if (!payload || typeof payload !== "object") throw new Error("RunPod returned an invalid response.");
    return payload;
  }

  private redact(message: string): string {
    return this.apiKey ? message.split(this.apiKey).join("[redacted]") : message;
  }
}

export function createRunpodProviderFromEnv(): RunpodProvider | undefined {
  const apiKey = process.env.RUNPOD_API_KEY?.trim();
  const endpointId = process.env.RUNPOD_ENDPOINT_ID?.trim();
  if (!apiKey && !endpointId) return undefined;
  if (!apiKey || !endpointId) {
    throw new Error("Configure both RUNPOD_API_KEY and RUNPOD_ENDPOINT_ID to enable GPU processing.");
  }
  return new HttpRunpodProvider(apiKey, endpointId);
}
