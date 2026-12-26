import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, LoaderCircle, Plus, Search, X } from "lucide-react";
import { api, type ProjectFilters } from "../api";
import type { Project, ProjectCategory, ProjectStatus } from "../../server/types";
import ProjectCard from "../components/ProjectCard";
import { projectCategories, projectStatuses } from "../project-options";

interface ProjectsPageProps {
  onOpenProject: (project: Project) => void;
  onCreateProject: () => void;
}

export default function ProjectsPage({ onOpenProject, onCreateProject }: ProjectsPageProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ProjectStatus | "">("");
  const [category, setCategory] = useState<ProjectCategory | "">("");
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyProject, setBusyProject] = useState("");
  const [error, setError] = useState("");
  const selectedStatus = (value: string): ProjectStatus | "" => projectStatuses.find((item) => item.value === value)?.value ?? "";
  const selectedCategory = (value: string): ProjectCategory | "" => projectCategories.find((item) => item.value === value)?.value ?? "";

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError("");
    const filters: ProjectFilters = { q: query, status, category, archived: showArchived };
    try {
      setProjects(await api.listProjects(filters));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load projects.");
    } finally {
      setLoading(false);
    }
  }, [category, query, showArchived, status]);

  useEffect(() => { void loadProjects(); }, [loadProjects]);

  const toggleArchive = async (project: Project) => {
    setBusyProject(project.id);
    setError("");
    try {
      await api.archiveProject(project.id, !project.archivedAt);
      await loadProjects();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update project archive status.");
    } finally {
      setBusyProject("");
    }
  };

  return (
    <section aria-labelledby="projects-title">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> LANDSCAPE WORKSPACE</div>
          <h1 id="projects-title">{showArchived ? "Archived projects" : "Project library"}<span className="heading-period">.</span></h1>
          <p className="page-subtitle">Every place, thoughtfully gathered in one place.</p>
        </div>
        <button className="button button-primary" onClick={onCreateProject}><Plus size={16} /> New project</button>
      </div>

      <div className="project-filters">
        <label className="search-field project-search"><Search size={16} /><input aria-label="Search projects" placeholder="Search name, client or location…" value={query} onChange={(event) => setQuery(event.target.value)} />{query && <button aria-label="Clear search" onClick={() => setQuery("")}><X size={14} /></button>}</label>
        <select aria-label="Filter by status" value={status} onChange={(event) => setStatus(selectedStatus(event.target.value))}><option value="">All statuses</option>{projectStatuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(selectedCategory(event.target.value))}><option value="">All categories</option>{projectCategories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        <button className={`button ${showArchived ? "button-active-filter" : "button-secondary"}`} onClick={() => setShowArchived((value) => !value)}>{showArchived ? <ArchiveRestore size={15} /> : <Archive size={15} />}{showArchived ? "Show active" : "Archived"}</button>
      </div>

      {error && <div className="error-banner" role="alert">{error}<button onClick={() => void loadProjects()}>Retry</button></div>}
      {loading ? <div className="loading-state"><LoaderCircle className="spin" size={22} /> Loading projects…</div> : projects.length ? (
        <div className="project-grid">
          {projects.map((project, index) => (
            <div className="project-card-wrap" key={project.id}>
              <ProjectCard project={project} index={index} onOpen={() => onOpenProject(project)} />
              <button className="project-archive-action" disabled={busyProject === project.id} onClick={() => void toggleArchive(project)} title={project.archivedAt ? "Restore project" : "Archive project"}>
                {busyProject === project.id ? <LoaderCircle className="spin" size={15} /> : project.archivedAt ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                <span>{project.archivedAt ? "Restore" : "Archive"}</span>
              </button>
            </div>
          ))}
          {!showArchived && <button className="add-project-card" onClick={onCreateProject}><span className="add-card-icon"><Plus size={19} /></span><strong>Start a new project</strong><span>Every landscape begins somewhere.</span></button>}
        </div>
      ) : (
        <div className="list-empty">
          <div className="list-empty-icon">{showArchived ? <Archive size={22} /> : <Search size={22} />}</div>
          <h2>{showArchived ? "No archived projects." : query || status || category ? "No matching projects." : "A new landscape starts here."}</h2>
          <p>{showArchived ? "Archived work will stay here until you restore it." : query || status || category ? "Try changing the search or filters." : "Create a project to give its story a place to grow."}</p>
          {!showArchived && !query && !status && !category && <button className="button button-primary" onClick={onCreateProject}><Plus size={16} /> Create a project</button>}
        </div>
      )}
    </section>
  );
}
