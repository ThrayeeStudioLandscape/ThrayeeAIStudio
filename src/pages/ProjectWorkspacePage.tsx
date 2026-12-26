import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock3,
  ImagePlus,
  LoaderCircle,
  MapPin,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, originalUrl } from "../api";
import type { MediaItem, Project, ProjectActivity } from "../../server/types";
import { categoryLabel, workflowStatusLabel } from "../project-options";

interface ProjectWorkspacePageProps {
  project: Project;
  onProjectChange: (project: Project) => void;
  onEdit: (project: Project) => void;
  onBack: () => void;
}

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxPhotos = 30;

export default function ProjectWorkspacePage({ project, onProjectChange, onEdit, onBack }: ProjectWorkspacePageProps) {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [activity, setActivity] = useState<ProjectActivity[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [uploads, setUploads] = useState<Array<{
    id: string;
    file: File;
    status: "queued" | "uploading" | "failed";
    progress: number;
    error?: string;
  }>>([]);
  const [successfulUploads, setSuccessfulUploads] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const loadMedia = useCallback(async () => {
    try {
      setMedia(await api.listMedia(project.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load project photos.");
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => { void loadMedia(); }, [loadMedia]);

  useEffect(() => {
    let active = true;
    setActivity([]);
    setActivityLoading(true);
    api.getProjectActivity(project.id)
      .then((items) => { if (active) setActivity(items); })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load project activity.");
      })
      .finally(() => { if (active) setActivityLoading(false); });
    return () => { active = false; };
  }, [project.id]);

  const selectFiles = (files: FileList | null) => {
    if (!files) return;
    setError("");
    setMessage("");
    const incoming = Array.from(files);
    const invalid = incoming.filter((file) => !allowedTypes.has(file.type));
    if (invalid.length) {
      setError("Only JPEG, PNG, and WebP images can be added.");
    }
    const valid = incoming.filter((file) => allowedTypes.has(file.type));
    if (media.length + uploads.length + valid.length > maxPhotos) {
      setError(`A project can contain up to ${maxPhotos} photos.`);
      return;
    }
    setUploads((current) => {
      const selectedKeys = new Set(current.map(({ file }) => `${file.name}:${file.size}:${file.lastModified}`));
      const uniqueFiles = valid.filter((file) => {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (selectedKeys.has(key)) return false;
        selectedKeys.add(key);
        return true;
      });
      return [...current, ...uniqueFiles.map((file) => ({
        id: crypto.randomUUID(),
        file,
        status: "queued" as const,
        progress: 0,
      }))];
    });
    if (fileInput.current) fileInput.current.value = "";
  };

  const removeSelectedFile = (id: string) => {
    setUploads((current) => current.filter((upload) => upload.id !== id));
  };

  const uploadOne = async (id: string) => {
    const entry = uploads.find((upload) => upload.id === id);
    if (!entry || project.archivedAt) return;
    setUploads((current) => current.map((upload) => upload.id === id
      ? { ...upload, status: "uploading", progress: 0, error: undefined }
      : upload));
    try {
      await api.uploadMedia(project.id, entry.file, (progress) => {
        setUploads((current) => current.map((upload) => upload.id === id ? { ...upload, progress } : upload));
      });
      setSuccessfulUploads((current) => [entry.file.name, ...current]);
      setUploads((current) => current.filter((upload) => upload.id !== id));
      return true;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Upload failed. Try again.";
      setUploads((current) => current.map((upload) => upload.id === id
        ? { ...upload, status: "failed", error: message }
        : upload));
      return false;
    }
  };

  const refreshAfterUpload = async () => {
    const [updatedProject, refreshedMedia] = await Promise.all([
      api.getProject(project.id),
      api.listMedia(project.id),
    ]);
    onProjectChange(updatedProject);
    setMedia(refreshedMedia);
  };

  const uploadFiles = async (ids: string[]) => {
    if (!ids.length || project.archivedAt) return;
    setUploading(true);
    setError("");
    setMessage("");
    try {
      let completed = 0;
      for (const id of ids) {
        if (await uploadOne(id)) completed += 1;
      }
      if (completed) {
        setMessage(`${completed} original ${completed === 1 ? "photo" : "photos"} added.`);
        await refreshAfterUpload();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The uploaded photos could not be refreshed.");
    } finally {
      setUploading(false);
    }
  };

  const queuedUploads = uploads.filter((upload) => upload.status === "queued");
  const failedUploads = uploads.filter((upload) => upload.status === "failed");

  const deleteMedia = async (item: MediaItem) => {
    if (item.isProcessing) return;
    if (!window.confirm(`Permanently remove “${item.originalName}” from this project? This cannot be undone.`)) return;
    setError("");
    setMessage("");
    try {
      await api.deleteMedia(item.id);
      const [updatedProject, refreshedMedia] = await Promise.all([
        api.getProject(project.id),
        api.listMedia(project.id),
      ]);
      onProjectChange(updatedProject);
      setMedia(refreshedMedia);
      setMessage("Photo removed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to remove this photo.");
    }
  };

  const setCover = async (item: MediaItem) => {
    setError("");
    setMessage("");
    try {
      const updatedProject = await api.updateProject(project.id, { coverMediaId: item.id });
      onProjectChange(updatedProject);
      setMessage("Project cover updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update the project cover.");
    }
  };

  return (
    <section aria-labelledby="project-title">
      <button className="back-link" onClick={onBack}><ArrowLeft size={15} /> All projects</button>
      <div className="detail-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> {categoryLabel(project.category).toUpperCase()}</div>
          <h1 id="project-title">{project.name}<span className="heading-period">.</span></h1>
          <div className="detail-meta">
            <span><MapPin size={14} />{project.location}</span>
            <span className={`status-chip status-${project.status}`}>{project.status === "in-progress" ? "In progress" : project.status === "completed" ? "Completed" : "Planning"}</span>
            <span className={`workflow-chip workflow-${project.workflowStatus}`}>Workflow: {workflowStatusLabel(project.workflowStatus)}</span>
            {project.clientName && <span>Client: {project.clientName}</span>}
            <span>Created {new Date(project.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
          </div>
          {project.description && <p className="detail-description">{project.description}</p>}
        </div>
        <button className="button button-secondary" onClick={() => onEdit(project)}>Edit project</button>
      </div>

      {project.archivedAt && <div className="archived-notice"><span>This project is archived. Restore it from the project library to add new photos.</span></div>}
      {error && <div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
      {message && <div className="success-banner" role="status"><Check size={15} />{message}<button aria-label="Dismiss message" onClick={() => setMessage("")}><X size={14} /></button></div>}

      <div className="media-toolbar">
        <div><h2>Project photographs <span className="count-pill">{media.length}/{maxPhotos}</span></h2><p>Original image files, preserved exactly as uploaded.</p></div>
        <div className="upload-actions">
          <input ref={fileInput} className="visually-hidden" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={project.archivedAt !== null || media.length + uploads.length >= maxPhotos || uploading} onChange={(event) => selectFiles(event.target.files)} />
          <button className="button button-secondary" onClick={() => fileInput.current?.click()} disabled={project.archivedAt !== null || media.length + uploads.length >= maxPhotos || uploading}><ImagePlus size={16} /> Choose photos</button>
          {queuedUploads.length > 0 && <button className="button button-primary" onClick={() => void uploadFiles(queuedUploads.map(({ id }) => id))} disabled={uploading}><Upload size={15} />{uploading ? "Uploading…" : `Upload ${queuedUploads.length} ${queuedUploads.length === 1 ? "photo" : "photos"}`}</button>}
        </div>
      </div>

      <div
        className={`upload-dropzone${dragging ? " is-dragging" : ""}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); selectFiles(event.dataTransfer.files); }}
        aria-label="Photo upload drop zone"
      >
        <ImagePlus size={18} />
        <span>Drop photos here or choose files</span>
        <small>JPEG, PNG or WebP · per-file size limit is configured by the administrator</small>
      </div>

      {uploads.length > 0 && (
        <div className="selected-upload-panel">
          <div className="selected-upload-heading"><strong>Selected photos</strong><span>{uploads.length} of {maxPhotos - media.length} available · {failedUploads.length} failed</span></div>
          <div className="selected-upload-grid">
            {uploads.map((upload) => <SelectedImage key={upload.id} upload={upload} onRemove={() => removeSelectedFile(upload.id)} onRetry={() => void uploadFiles([upload.id])} disabled={uploading} />)}
          </div>
        </div>
      )}
      {successfulUploads.length > 0 && <div className="upload-result-panel" role="status">
        <strong><Check size={14} /> Uploaded successfully ({successfulUploads.length})</strong>
        <span>{successfulUploads.slice(0, 5).join(", ")}{successfulUploads.length > 5 ? ` and ${successfulUploads.length - 5} more` : ""}</span>
      </div>}

      {loading ? <div className="loading-state"><LoaderCircle className="spin" size={22} /> Loading original photos…</div> : media.length ? (
        <div className="media-grid">
          {media.map((item) => (
            <article className="media-card" key={item.id}>
              <a className="media-preview" href={originalUrl(item.id)} target="_blank" rel="noreferrer" aria-label={`Open original ${item.originalName}`}>
                <img src={originalUrl(item.id)} alt={item.originalName} loading="lazy" />
                <span className="media-open"><ArrowUpRight size={16} /></span>
              </a>
              <div className="media-card-caption">
                <strong title={item.originalName}>{item.originalName}</strong>
                <span>{formatBytes(item.sizeBytes)} <i /> {item.width && item.height ? `${item.width} × ${item.height}` : "Image"} <i /> {item.uploadStatus === "stored" ? "Original stored" : "Unavailable"}</span>
              </div>
              <div className="media-card-actions">
                {project.coverMediaId === item.id ? <span className="cover-selected"><Star size={13} fill="currentColor" /> Cover photo</span> : <button onClick={() => void setCover(item)}><Star size={13} /> Set as cover</button>}
                <button className="media-delete" onClick={() => void deleteMedia(item)} disabled={Boolean(item.isProcessing)} aria-label={`Delete ${item.originalName}`} title={item.isProcessing ? "This photo is processing" : "Delete before processing"}><Trash2 size={14} /></button>
              </div>
            </article>
          ))}
          {media.length < maxPhotos && <button className="media-add-card" onClick={() => fileInput.current?.click()} disabled={project.archivedAt !== null}><span className="media-add-icon"><Plus size={19} /></span><strong>Add more photographs</strong><span>JPEG, PNG or WebP · size limit configured by administrator</span></button>}
        </div>
      ) : (
        <div className="media-empty">
          <div className="media-empty-icon"><ImagePlus size={25} strokeWidth={1.4} /></div>
          <h3>Bring this landscape to life.</h3>
          <p>Choose up to {maxPhotos} original photographs. Images are checked for type and size before being added.</p>
          <button className="button button-primary" onClick={() => fileInput.current?.click()} disabled={project.archivedAt !== null}><Upload size={16} /> Choose photographs</button>
          <span>JPEG · PNG · WebP · per-file size limit configured by administrator</span>
        </div>
      )}
      <div className="immutable-note"><span className="note-mark"><ShieldCheck size={13} /></span><span>Original files stay private and unchanged. Deletion is available only before any processing job is created.</span></div>
      <section className="project-activity" aria-labelledby="project-activity-title">
        <div className="project-activity-heading">
          <div><span className="eyebrow"><Clock3 size={12} /> PROJECT HISTORY</span><h2 id="project-activity-title">Activity timeline</h2></div>
          <span>{activity.length} events</span>
        </div>
        {activityLoading ? <div className="activity-empty">Loading project history…</div> : activity.length ? (
          <ol className="activity-list">
            {activity.map((entry) => (
              <li key={entry.id}>
                <span className="activity-dot" />
                <div>
                  <strong>{activityLabel(entry.eventType)}</strong>
                  <p>{activitySummary(entry)}</p>
                  <small>{entry.actorName} · {new Date(entry.createdAt).toLocaleString("en-IN")}</small>
                </div>
              </li>
            ))}
          </ol>
        ) : <div className="activity-empty">No activity recorded yet.</div>}
      </section>
    </section>
  );
}

function activityLabel(eventType: string): string {
  return eventType.split(".").map((part) => part.replace(/[-_]/g, " ")).join(" · ");
}

function activitySummary(entry: ProjectActivity): string {
  const count = typeof entry.details.count === "number" ? entry.details.count : null;
  const status = typeof entry.details.status === "string" ? entry.details.status : null;
  const stage = typeof entry.details.stage === "string" ? entry.details.stage : null;
  const assetType = typeof entry.details.assetType === "string" ? entry.details.assetType : null;
  if (count !== null) return `${count} ${count === 1 ? "item" : "items"}`;
  if (assetType) return assetType.replace(/-/g, " ");
  if (stage) return `${stage} processing`;
  if (status) return status.replace(/_/g, " ");
  return "Project workflow event";
}

function SelectedImage({
  upload,
  onRemove,
  onRetry,
  disabled,
}: {
  upload: { file: File; status: "queued" | "uploading" | "failed"; progress: number; error?: string };
  onRemove: () => void;
  onRetry: () => void;
  disabled: boolean;
}) {
  const { file } = upload;
  const [url, setUrl] = useState("");
  useEffect(() => {
    const nextUrl = URL.createObjectURL(file);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);
  return (
    <div className="selected-image">
      {url && <img src={url} alt="" />}
      <span title={file.name}>{file.name}</span>
      <small>{formatBytes(file.size)}</small>
      {upload.status === "uploading" && <progress max={100} value={upload.progress} aria-label={`Uploading ${file.name}`} />}
      {upload.status === "failed" && <small className="upload-item-error" role="alert">{upload.error}</small>}
      {upload.status === "failed" && <button className="upload-retry" onClick={onRetry} disabled={disabled}>Retry</button>}
      <button className="selected-remove" aria-label={`Remove ${file.name} from selection`} onClick={onRemove} disabled={disabled}><X size={13} /></button>
    </div>
  );
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
