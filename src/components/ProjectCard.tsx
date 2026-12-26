import { ArrowUpRight, MapPin } from "lucide-react";
import type { Project } from "../../server/types";
import { categoryLabel, workflowStatusLabel } from "../project-options";
import { originalUrl } from "../api";

const statusNames: Record<Project["status"], string> = {
  planning: "Planning",
  "in-progress": "In progress",
  completed: "Completed",
};

interface ProjectCardProps {
  project: Project;
  index?: number;
  onOpen: () => void;
}

export default function ProjectCard({ project, index = 0, onOpen }: ProjectCardProps) {
  return (
    <article className="project-card">
      <button className="project-card-open" onClick={onOpen} aria-label={`Open ${project.name}`}>
        <div className={`project-cover cover-tone-${index % 4}`}>
          {project.coverMediaId ? <img src={originalUrl(project.coverMediaId)} alt="" loading="lazy" /> : <LandscapePlaceholder />}
          <span className={`status-chip status-${project.status}`}>{statusNames[project.status]}</span>
          <span className="cover-open"><ArrowUpRight size={17} /></span>
        </div>
        <div className="project-card-body">
          <div className="project-card-title"><h3>{project.name}</h3><span className="media-count">{project.mediaCount.toString().padStart(2, "0")} photos</span></div>
          <div className="project-card-meta"><MapPin size={13} />{project.location}</div>
          <div className="project-card-category">{categoryLabel(project.category)}{project.clientName ? ` · ${project.clientName}` : ""}</div>
          <span className={`workflow-chip workflow-${project.workflowStatus}`}>{workflowStatusLabel(project.workflowStatus)}</span>
        </div>
      </button>
    </article>
  );
}

function LandscapePlaceholder() {
  return <div className="cover-placeholder"><span className="cover-orb" /><span className="cover-horizon" /></div>;
}
