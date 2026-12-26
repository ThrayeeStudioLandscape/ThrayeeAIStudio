import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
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
import type { MediaItem, Project } from "../../server/types";
import { categoryLabel } from "../project-options";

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
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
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

  const selectFiles = (files: FileList | null) => {
    if (!files) return;
    setError("");
    setMessage("");
    const incoming = Array.from(files);
    const invalid = incoming.filter((file) => !allowedTypes.has(file.type));
    if (invalid.length) {
      setError("Only JPEG, PNG, and WebP images can be added.");
      return;
    }
    if (media.length + selectedFiles.length + incoming.length > maxPhotos) {
      setError(`A project can contain up to ${maxPhotos} photos.`);
      return;
    }
    setSelectedFiles((current) => [...current, ...incoming]);
    if (fileInput.current) fileInput.current.value = "";
  };

  const removeSelectedFile = (index: number) => {
    setSelectedFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
  };

  const uploadFiles = async () => {
    if (!selectedFiles.length || project.archivedAt) return;
    setUploading(true);
    setProgress(0);
    setError("");
    setMessage("");
    try {
      const uploaded = await api.uploadMedia(project.id, selectedFiles, setProgress);
      setMessage(`${uploaded.length} original ${uploaded.length === 1 ? "photo" : "photos"} added.`);
      setSelectedFiles([]);
      setProgress(100);
      const [updatedProject, refreshedMedia] = await Promise.all([
        api.getProject(project.id),
        api.listMedia(project.id),
      ]);
      onProjectChange(updatedProject);
      setMedia(refreshedMedia);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Upload failed. Your selected files have not been added.");
    } finally {
      setUploading(false);
    }
  };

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
          <input ref={fileInput} className="visually-hidden" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={project.archivedAt !== null || media.length >= maxPhotos || uploading} onChange={(event) => selectFiles(event.target.files)} />
          <button className="button button-secondary" onClick={() => fileInput.current?.click()} disabled={project.archivedAt !== null || media.length >= maxPhotos || uploading}><ImagePlus size={16} /> Choose photos</button>
          {selectedFiles.length > 0 && <button className="button button-primary" onClick={() => void uploadFiles()} disabled={uploading}><Upload size={15} />{uploading ? `Uploading ${progress}%` : `Upload ${selectedFiles.length} ${selectedFiles.length === 1 ? "photo" : "photos"}`}</button>}
        </div>
      </div>

      {uploading && <div className="upload-progress" role="status" aria-live="polite"><div className="upload-progress-track"><span style={{ width: `${progress}%` }} /></div><div className="upload-progress-label"><span>Uploading selected originals</span><strong>{progress}%</strong></div></div>}

      {selectedFiles.length > 0 && (
        <div className="selected-upload-panel">
          <div className="selected-upload-heading"><strong>Ready to upload</strong><span>{selectedFiles.length} of {maxPhotos - media.length} available</span></div>
          <div className="selected-upload-grid">
            {selectedFiles.map((file, index) => <SelectedImage key={`${file.name}-${file.lastModified}-${index}`} file={file} onRemove={() => removeSelectedFile(index)} disabled={uploading} />)}
          </div>
        </div>
      )}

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
                <span>{formatBytes(item.sizeBytes)} <i /> {item.width && item.height ? `${item.width} × ${item.height}` : "Image"}</span>
              </div>
              <div className="media-card-actions">
                {project.coverMediaId === item.id ? <span className="cover-selected"><Star size={13} fill="currentColor" /> Cover photo</span> : <button onClick={() => void setCover(item)}><Star size={13} /> Set as cover</button>}
                <button className="media-delete" onClick={() => void deleteMedia(item)} disabled={Boolean(item.isProcessing)} aria-label={`Delete ${item.originalName}`} title={item.isProcessing ? "This photo is processing" : "Delete before processing"}><Trash2 size={14} /></button>
              </div>
            </article>
          ))}
          {media.length < maxPhotos && <button className="media-add-card" onClick={() => fileInput.current?.click()} disabled={project.archivedAt !== null}><span className="media-add-icon"><Plus size={19} /></span><strong>Add more photographs</strong><span>JPEG, PNG or WebP · 25 MB per image</span></button>}
        </div>
      ) : (
        <div className="media-empty">
          <div className="media-empty-icon"><ImagePlus size={25} strokeWidth={1.4} /></div>
          <h3>Bring this landscape to life.</h3>
          <p>Choose up to {maxPhotos} original photographs. Images are checked for type and size before being added.</p>
          <button className="button button-primary" onClick={() => fileInput.current?.click()} disabled={project.archivedAt !== null}><Upload size={16} /> Choose photographs</button>
          <span>JPEG · PNG · WebP · 25 MB per image</span>
        </div>
      )}
      <div className="immutable-note"><span className="note-mark"><ShieldCheck size={13} /></span><span>Original files stay private and unchanged. Deletion is available only before any processing job is created.</span></div>
    </section>
  );
}

function SelectedImage({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled: boolean }) {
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
      <button aria-label={`Remove ${file.name} from selection`} onClick={onRemove} disabled={disabled}><X size={13} /></button>
    </div>
  );
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
