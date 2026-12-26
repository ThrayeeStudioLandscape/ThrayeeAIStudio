export type ProjectStatus = "planning" | "in-progress" | "completed";
export type ProjectCategory =
  | "residential-landscaping"
  | "villa-landscaping"
  | "rooftop-gardens"
  | "terrace-gardens"
  | "balcony-gardens"
  | "commercial-landscaping"
  | "courtyard-landscaping"
  | "other";

export interface Project {
  id: string;
  name: string;
  clientName: string;
  location: string;
  category: ProjectCategory;
  status: ProjectStatus;
  description: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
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
  width: number | null;
  height: number | null;
  createdAt: string;
  uploadStatus: "stored";
  projectName?: string;
  isProcessing?: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: "admin" | "member";
}

export interface DashboardMetrics {
  totalProjects: number;
  activeProjects: number;
  uploadedPhotos: number;
  processingJobs: number;
  pendingApprovals: number;
  completedProjects: number;
  recentProjects: Project[];
}
