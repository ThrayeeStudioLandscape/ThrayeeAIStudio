import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Clock3, FolderKanban, Image, Leaf, LoaderCircle, Sparkles } from "lucide-react";
import { api } from "../api";
import type { DashboardMetrics, Project } from "../../server/types";
import ProjectCard from "../components/ProjectCard";

interface DashboardPageProps {
  onOpenProject: (project: Project) => void;
  onCreateProject: () => void;
  onViewProjects: () => void;
}

export default function DashboardPage({ onOpenProject, onCreateProject, onViewProjects }: DashboardPageProps) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.getDashboard()
      .then((value) => { if (active) setMetrics(value); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load dashboard."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const stats = metrics ? [
    { label: "Total projects", value: metrics.totalProjects, icon: FolderKanban, tone: "sage", caption: "Across your workspace" },
    { label: "Active projects", value: metrics.activeProjects, icon: Leaf, tone: "moss", caption: "Planning or in progress" },
    { label: "Uploaded photos", value: metrics.uploadedPhotos, icon: Image, tone: "sand", caption: "Originals, never altered" },
    { label: "Processing jobs", value: metrics.processingJobs, icon: Sparkles, tone: "lavender", caption: "AI processing coming soon" },
    { label: "Pending approvals", value: metrics.pendingApprovals, icon: Clock3, tone: "peach", caption: "Approval workflow coming soon" },
    { label: "Completed projects", value: metrics.completedProjects, icon: CheckCircle2, tone: "mint", caption: "Ready to look back on" },
  ] : [];

  return (
    <section aria-labelledby="dashboard-title">
      <div className="page-heading dashboard-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> YOUR STUDIO, AT A GLANCE</div>
          <h1 id="dashboard-title">Good to have you back<span className="heading-period">.</span></h1>
          <p className="page-subtitle">A little more green, a little more room to grow.</p>
        </div>
        <button className="button button-secondary" onClick={onViewProjects}>View all projects <ArrowRight size={15} /></button>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading ? <div className="loading-state"><LoaderCircle className="spin" size={22} /> Gathering your studio overview…</div> : metrics && (
        <>
          <div className="metric-grid">
            {stats.map(({ label, value, icon: Icon, tone, caption }) => (
              <article className="metric-card" key={label}>
                <div className={`metric-icon metric-${tone}`}><Icon size={17} strokeWidth={1.7} /></div>
                <span className="metric-label">{label}</span>
                <strong className="metric-value">{String(value).padStart(2, "0")}</strong>
                <span className="metric-caption">{caption}</span>
              </article>
            ))}
          </div>
          <div className="section-toolbar dashboard-project-toolbar">
            <div className="section-title"><h2>Recent projects</h2><span className="count-pill">{metrics.recentProjects.length}</span></div>
            {metrics.recentProjects.length > 0 && <button className="text-button" onClick={onViewProjects}>See all <ArrowRight size={14} /></button>}
          </div>
          {metrics.recentProjects.length ? (
            <div className="project-grid">
              {metrics.recentProjects.map((project, index) => <ProjectCard key={project.id} project={project} index={index} onOpen={() => onOpenProject(project)} />)}
              <button className="add-project-card" onClick={onCreateProject}>
                <span className="add-card-icon"><Leaf size={17} /></span>
                <strong>Start a new project</strong>
                <span>Every landscape begins somewhere.</span>
              </button>
            </div>
          ) : (
            <div className="dashboard-empty">
              <div className="dashboard-empty-mark"><Leaf size={23} /></div>
              <div><strong>Your workspace is ready to grow.</strong><span>Create your first project to keep its details and original photos together.</span></div>
              <button className="button button-primary" onClick={onCreateProject}>Create a project <ArrowRight size={15} /></button>
            </div>
          )}
        </>
      )}
      <div className="dashboard-privacy"><Sparkles size={14} /><span>Your landscape originals remain unchanged. AI tools will be clearly marked when available.</span></div>
    </section>
  );
}
