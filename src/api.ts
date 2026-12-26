import type { MediaItem, Project } from "../server/types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error || `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  listProjects: () => request<Project[]>("/api/projects"),
  createProject: (values: ProjectInput) => request<Project>("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  }),
  updateProject: (id: string, values: ProjectInput) => request<Project>(`/api/projects/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  }),
  listMedia: (projectId: string) => request<MediaItem[]>(`/api/projects/${projectId}/media`),
  uploadMedia: (projectId: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<MediaItem>(`/api/projects/${projectId}/media`, { method: "POST", body });
  },
};

export interface ProjectInput {
  name: string;
  location: string;
  status: Project["status"];
  description: string;
}

export const originalUrl = (mediaId: string) => `/api/media/${mediaId}/original`;
