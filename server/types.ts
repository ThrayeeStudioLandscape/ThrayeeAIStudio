export type ProjectStatus = "planning" | "in-progress" | "completed";

export interface Project {
  id: string;
  name: string;
  location: string;
  status: ProjectStatus;
  description: string;
  createdAt: string;
  mediaCount: number;
  coverMediaId: string | null;
}

export interface MediaItem {
  id: string;
  projectId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}
