import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleHelp,
  FileImage,
  Film,
  ImagePlus,
  Leaf,
  LoaderCircle,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { api, originalUrl, type ProjectInput } from "./api";
import type { MediaItem, Project } from "../server/types";

const statusNames: Record<Project["status"], string> = {
  planning: "Planning",
  "in-progress": "In progress",
  completed: "Completed",
};

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<"create" | "edit" | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [chosenFile, setChosenFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selectedProject = projects.find((project) => project.id === selectedId) ?? null;

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query
      ? projects.filter((project) => `${project.name} ${project.location} ${project.status}`.toLowerCase().includes(query))
      : projects;
  }, [projects, search]);

  useEffect(() => {
    api.listProjects()
      .then(setProjects)
      .catch((reason: unknown) => setError(messageOf(reason)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setMedia([]);
      return;
    }
    let active = true;
    setMediaLoading(true);
    api.listMedia(selectedId)
      .then((items) => { if (active) setMedia(items); })
      .catch((reason: unknown) => { if (active) setError(messageOf(reason)); })
      .finally(() => { if (active) setMediaLoading(false); });
    return () => { active = false; };
  }, [selectedId]);

  useEffect(() => {
    if (!dialog) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) setDialog(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialog, saving]);

  const saveProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const statusValue = formData.get("status");
    const validStatuses = ["planning", "in-progress", "completed"] as const;
    const values: ProjectInput = {
      name: String(formData.get("name") ?? ""),
      location: String(formData.get("location") ?? ""),
      status: validStatuses.find((status) => status === statusValue) ?? "planning",
      description: String(formData.get("description") ?? ""),
    };
    try {
      const project = dialog === "edit" && selectedProject
        ? await api.updateProject(selectedProject.id, values)
        : await api.createProject(values);
      setProjects((current) => dialog === "edit"
        ? current.map((item) => item.id === project.id ? project : item)
        : [project, ...current]);
      setSelectedId(project.id);
      setDialog(null);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setSaving(false);
    }
  };

  const uploadSelectedFile = async () => {
    if (!selectedProject || !chosenFile) return;
    setUploading(true);
    setError("");
    try {
      const item = await api.uploadMedia(selectedProject.id, chosenFile);
      setMedia((current) => [item, ...current]);
      setProjects((current) => current.map((project) => project.id === selectedProject.id
        ? { ...project, mediaCount: project.mediaCount + 1, coverMediaId: item.id }
        : project));
      setChosenFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setUploading(false);
    }
  };

  const openProject = (project: Project) => {
    setError("");
    setSelectedId(project.id);
    setChosenFile(null);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand-lockup" href="/" aria-label="Thrayee Studio home">
          <span className="brand-mark"><Leaf size={19} strokeWidth={1.7} /></span>
          <span className="brand-name">thrayee<span>studio</span></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <button className={`nav-item ${!selectedProject ? "active" : ""}`} onClick={() => setSelectedId(null)}>
          <FileImage size={17} strokeWidth={1.7} /><span>Project library</span>
          <span className="nav-count">{projects.length}</span>
        </button>
        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon"><CircleHelp size={17} /></span>
            <span><strong>Made for landscapes</strong><small>Keep every detail true to the project.</small></span>
          </div>
          <div className="profile-row">
            <div className="profile-avatar">T</div>
            <div className="profile-copy"><strong>Thrayee Studio</strong><span>Hyderabad, India</span></div>
            <ChevronDown size={16} className="profile-chevron" />
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-separator">/</span><strong>{selectedProject ? selectedProject.name : "Project library"}</strong></div>
          <a className="site-link" href="https://thrayeestudio.in" target="_blank" rel="noreferrer">Thrayee Studio <ArrowUpRight size={13} /></a>
        </header>

        <div className="page-content">
          {error && <div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}
          {selectedProject ? (
            <ProjectDetail
              project={selectedProject}
              media={media}
              mediaLoading={mediaLoading}
              chosenFile={chosenFile}
              uploading={uploading}
              fileInput={fileInput}
              onBack={() => setSelectedId(null)}
              onEdit={() => setDialog("edit")}
              onChooseFile={setChosenFile}
              onUpload={uploadSelectedFile}
            />
          ) : (
            <section aria-labelledby="library-title">
              <div className="page-heading library-heading">
                <div>
                  <div className="eyebrow"><span className="eyebrow-dot" /> YOUR LANDSCAPE WORKSPACE</div>
                  <h1 id="library-title">Project library<span className="heading-period">.</span></h1>
                  <p className="page-subtitle">A considered home for the places you bring to life.</p>
                </div>
                <button className="button button-primary" onClick={() => setDialog("create")}><Plus size={17} /> New project</button>
              </div>
              <div className="summary-row">
                <div className="summary-item"><span className="summary-label">ALL PROJECTS</span><strong>{projects.length.toString().padStart(2, "0")}</strong></div>
                <div className="summary-divider" />
                <div className="summary-item"><span className="summary-label">ORIGINAL MEDIA</span><strong>{projects.reduce((total, project) => total + project.mediaCount, 0).toString().padStart(2, "0")}</strong></div>
                <div className="summary-note"><span className="live-dot" /> Originals stay untouched</div>
              </div>
              <div className="section-toolbar">
                <div className="section-title"><h2>All projects</h2><span className="count-pill">{projects.length}</span></div>
                <label className="search-field">
                  <Search size={16} />
                  <input aria-label="Search projects" placeholder="Search projects..." value={search} onChange={(event) => setSearch(event.target.value)} />
                  {search && <button aria-label="Clear search" onClick={() => setSearch("")}><X size={14} /></button>}
                </label>
              </div>
              {loading ? (
                <div className="loading-state"><LoaderCircle className="spin" size={22} /> Loading your projects…</div>
              ) : filteredProjects.length > 0 ? (
                <div className="project-grid">
                  {filteredProjects.map((project, index) => <ProjectCard key={project.id} project={project} index={index} onClick={() => openProject(project)} />)}
                  <button className="add-project-card" onClick={() => setDialog("create")}>
                    <span className="add-card-icon"><Plus size={19} /></span>
                    <strong>Start a new project</strong>
                    <span>Every landscape begins somewhere.</span>
                  </button>
                </div>
              ) : projects.length > 0 ? (
                <div className="empty-search"><Search size={22} /><strong>No projects match “{search}”</strong><span>Try a different name or location.</span></div>
              ) : (
                <div className="empty-state">
                  <div className="empty-art"><div className="empty-art-circle" /><Leaf size={38} strokeWidth={1.2} /><span className="empty-art-stem" /></div>
                  <div className="eyebrow">A FRESH CANVAS</div>
                  <h2>Your next landscape<br />starts right here.</h2>
                  <p>Create a project to bring its photographs and films together in one thoughtful space.</p>
                  <button className="button button-primary" onClick={() => setDialog("create")}><Plus size={17} /> Create your first project</button>
                  <small>No sample projects. Just your work, when you’re ready.</small>
                </div>
              )}
              <div className="privacy-note"><Sparkles size={14} /><span>Project originals are stored privately and never changed.</span></div>
            </section>
          )}
        </div>
      </main>

      {dialog && (
        <ProjectDialog
          mode={dialog}
          project={dialog === "edit" ? selectedProject : null}
          saving={saving}
          onClose={() => setDialog(null)}
          onSubmit={saveProject}
        />
      )}
    </div>
  );
}

function ProjectCard({ project, index, onClick }: { project: Project; index: number; onClick: () => void }) {
  const colorClass = `cover-tone-${index % 4}`;
  return (
    <button className="project-card" onClick={onClick}>
      <div className={`project-cover ${colorClass}`}>
        {project.coverMediaId ? (
          <img src={originalUrl(project.coverMediaId)} alt="" />
        ) : (
          <div className="cover-placeholder"><span className="cover-orb" /><span className="cover-horizon" /><Leaf size={27} strokeWidth={1.15} /></div>
        )}
        <span className={`status-chip status-${project.status}`}>{project.status === "in-progress" && <span className="status-live" />}{statusNames[project.status]}</span>
        <span className="cover-open"><ArrowUpRight size={17} /></span>
        <span className="cover-index">{String(index + 1).padStart(2, "0")}</span>
      </div>
      <div className="project-card-body">
        <div className="project-card-title"><h3>{project.name}</h3><span className="media-count">{project.mediaCount.toString().padStart(2, "0")} <ImagePlus size={13} /></span></div>
        <div className="project-card-meta"><MapPin size={13} />{project.location}</div>
      </div>
    </button>
  );
}

function ProjectDetail({
  project, media, mediaLoading, chosenFile, uploading, fileInput, onBack, onEdit, onChooseFile, onUpload,
}: {
  project: Project;
  media: MediaItem[];
  mediaLoading: boolean;
  chosenFile: File | null;
  uploading: boolean;
  fileInput: React.RefObject<HTMLInputElement>;
  onBack: () => void;
  onEdit: () => void;
  onChooseFile: (file: File | null) => void;
  onUpload: () => void;
}) {
  return (
    <section aria-labelledby="project-title">
      <button className="back-link" onClick={onBack}><ArrowLeft size={15} /> All projects</button>
      <div className="detail-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> LANDSCAPE PROJECT</div>
          <h1 id="project-title">{project.name}<span className="heading-period">.</span></h1>
          <div className="detail-meta"><span><MapPin size={14} />{project.location}</span><span className={`status-chip status-${project.status}`}>{statusNames[project.status]}</span><span>Created {new Date(project.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div>
          {project.description && <p className="detail-description">{project.description}</p>}
        </div>
        <button className="button button-secondary" onClick={onEdit}>Edit project</button>
      </div>

      <div className="media-toolbar">
        <div><h2>Original media</h2><p>Your source photographs and films, kept exactly as uploaded.</p></div>
        <div className="upload-actions">
          <input ref={fileInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" onChange={(event) => onChooseFile(event.target.files?.[0] ?? null)} />
          <button className="button button-secondary" onClick={() => fileInput.current?.click()} disabled={uploading}><Upload size={16} /> Choose file</button>
          {chosenFile && <button className="button button-primary" onClick={onUpload} disabled={uploading}>{uploading ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{uploading ? "Uploading…" : "Upload original"}</button>}
        </div>
      </div>
      {chosenFile && <div className="selected-file"><span><FileImage size={15} />{chosenFile.name}</span><span>{formatBytes(chosenFile.size)}</span><button aria-label="Remove selected file" onClick={() => { onChooseFile(null); if (fileInput.current) fileInput.current.value = ""; }}><X size={15} /></button></div>}

      {mediaLoading ? (
        <div className="loading-state"><LoaderCircle className="spin" size={22} /> Loading original media…</div>
      ) : media.length ? (
        <div className="media-grid">
          {media.map((item) => <MediaCard key={item.id} item={item} />)}
          <button className="media-add-card" onClick={() => fileInput.current?.click()}>
            <span className="media-add-icon"><Plus size={19} /></span><strong>Add another original</strong><span>JPEG, PNG, WebP, MP4, MOV or WebM</span>
          </button>
        </div>
      ) : (
        <div className="media-empty">
          <div className="media-empty-icon"><ImagePlus size={25} strokeWidth={1.4} /></div>
          <h3>Bring the project to life.</h3>
          <p>Upload the original photos or video from this landscape. They stay untouched and private.</p>
          <button className="button button-primary" onClick={() => fileInput.current?.click()}><Upload size={16} /> Choose original media</button>
          <span>Images and video · Up to 50 MB per file</span>
        </div>
      )}
      <div className="immutable-note"><span className="note-mark"><Check size={13} /></span><span>Original files are preserved as uploaded. Enhancement tools will always work on a separate copy.</span></div>
    </section>
  );
}

function MediaCard({ item }: { item: MediaItem }) {
  const isImage = item.mimeType.startsWith("image/");
  return (
    <a className="media-card" href={originalUrl(item.id)} target="_blank" rel="noreferrer">
      <div className="media-preview">
        {isImage ? <img src={originalUrl(item.id)} alt={item.originalName} loading="lazy" /> : <div className="video-preview"><Film size={28} strokeWidth={1.3} /><span>VIDEO</span></div>}
        <span className="media-open"><ArrowUpRight size={16} /></span>
      </div>
      <div className="media-card-caption"><strong title={item.originalName}>{item.originalName}</strong><span>{formatBytes(item.sizeBytes)} <i /> {new Date(item.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></div>
    </a>
  );
}

function ProjectDialog({ mode, project, saving, onClose, onSubmit }: {
  mode: "create" | "edit";
  project: Project | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="project-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div className="dialog-top">
          <span className="dialog-mark"><Leaf size={18} /></span>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={saving}><X size={18} /></button>
        </div>
        <div className="dialog-copy">
          <div className="eyebrow">{mode === "create" ? "A NEW LANDSCAPE" : "PROJECT DETAILS"}</div>
          <h2 id="dialog-title">{mode === "create" ? "Give it a name." : "Make it yours."}</h2>
          <p>{mode === "create" ? "Start with the place. You can add the photographs and films next." : "Keep the details up to date as the project grows."}</p>
        </div>
        <form className="project-form" onSubmit={onSubmit}>
          <label>Project name<input autoFocus name="name" required maxLength={120} placeholder="e.g. Jubilee Hills Residence" defaultValue={project?.name ?? ""} /></label>
          <label>Location<input name="location" required maxLength={160} placeholder="Hyderabad, India" defaultValue={project?.location ?? "Hyderabad, India"} /></label>
          <label>Project status<select name="status" defaultValue={project?.status ?? "planning"}><option value="planning">Planning</option><option value="in-progress">In progress</option><option value="completed">Completed</option></select></label>
          <label>Notes <span className="optional-label">OPTIONAL</span><textarea name="description" maxLength={2000} rows={3} placeholder="A little context about this landscape…" defaultValue={project?.description ?? ""} /></label>
          <div className="dialog-actions"><button type="button" className="button button-quiet" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : mode === "create" ? <Plus size={16} /> : <Check size={16} />}{saving ? "Saving…" : mode === "create" ? "Create project" : "Save changes"}</button></div>
        </form>
      </section>
    </div>
  );
}

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Something went wrong. Please try again.";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default App;
