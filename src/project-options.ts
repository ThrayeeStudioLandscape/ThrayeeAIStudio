import type { ProjectCategory, ProjectStatus, ProjectWorkflowStatus } from "../server/types";

export const projectCategories: Array<{ value: ProjectCategory; label: string }> = [
  { value: "residential-landscaping", label: "Residential landscaping" },
  { value: "villa-landscaping", label: "Villa landscaping" },
  { value: "rooftop-gardens", label: "Rooftop gardens" },
  { value: "terrace-gardens", label: "Terrace gardens" },
  { value: "balcony-gardens", label: "Balcony gardens" },
  { value: "commercial-landscaping", label: "Commercial landscaping" },
  { value: "courtyard-landscaping", label: "Courtyard landscaping" },
  { value: "other", label: "Other" },
];

export const projectStatuses: Array<{ value: ProjectStatus; label: string }> = [
  { value: "planning", label: "Planning" },
  { value: "in-progress", label: "In progress" },
  { value: "completed", label: "Completed" },
];

export const categoryLabel = (category: ProjectCategory) =>
  projectCategories.find((item) => item.value === category)?.label ?? "Other";

const workflowStatusLabels: Record<ProjectWorkflowStatus, string> = {
  draft: "Draft",
  uploaded: "Uploaded",
  processing: "Processing",
  "ready-for-review": "Ready for review",
  "changes-requested": "Changes requested",
  approved: "Approved",
  exported: "Exported",
  published: "Published",
};

export const workflowStatusLabel = (status: ProjectWorkflowStatus) => workflowStatusLabels[status];
