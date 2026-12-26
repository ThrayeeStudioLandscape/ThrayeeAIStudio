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

export type PhotoJobStage = "analysis" | "cleaning";
export type PhotoJobStatus = "queued" | "running" | "completed" | "failed";
export type PhotoApprovalStatus = "pending" | "approved" | "rejected";

export interface PhotoEnhancementSettings {
  exposure: number;
  contrast: number;
  whiteBalance: number;
  sharpness: number;
  noiseReduction: number;
  resolutionScale: 1 | 2;
  naturalColor: number;
}

export interface MaskStroke {
  mode: "include" | "protect";
  points: Array<{ x: number; y: number }>;
  width: number;
}

export interface PhotoProcessingJob {
  id: string;
  projectId: string;
  mediaId: string;
  parentJobId: string | null;
  stage: PhotoJobStage;
  status: PhotoJobStatus;
  attemptCount: number;
  errorMessage: string | null;
  settings: PhotoEnhancementSettings;
  maskEdits: MaskStroke[];
  modelName: string | null;
  modelVersion: string | null;
  analysisUrl: string | null;
  maskUrl: string | null;
  resultUrl: string | null;
  approvalStatus: PhotoApprovalStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface ProcessingJobLog {
  id: string;
  level: "info" | "warning" | "error";
  message: string;
  createdAt: string;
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
