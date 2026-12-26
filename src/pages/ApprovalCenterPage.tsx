import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  Clock3,
  Download,
  ExternalLink,
  FolderOpen,
  History,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  X,
} from "lucide-react";
import { api } from "../api";
import type {
  ApprovalCenterData,
  AssetReviewItem,
  Project,
  WorkflowFailure,
} from "../../server/types";
import "./ApprovalCenterPage.css";

type ReviewFilter = "all" | "pending" | "approved" | "rejected" | "changes_requested";

const filterLabels: Array<{ id: ReviewFilter; label: string }> = [
  { id: "all", label: "All assets" },
  { id: "pending", label: "Pending" },
  { id: "changes_requested", label: "Changes requested" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

const typeLabels: Record<AssetReviewItem["assetType"], string> = {
  "photo-original": "Original photo",
  "photo-processed": "Enhanced photo",
  creative: "Social creative",
  video: "Video",
};

interface ApprovalCenterPageProps {
  onOpenProject: (projectId: string) => void;
  onNavigate: (section: "ai-photo" | "video") => void;
  onOpenCreative: (campaignId: string) => void;
}

function ApprovalCenterPage({ onOpenProject, onNavigate, onOpenCreative }: ApprovalCenterPageProps) {
  const [data, setData] = useState<ApprovalCenterData | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [projectFilter, setProjectFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [histories, setHistories] = useState<Record<string, AssetReviewItem[]>>({});
  const [historyOpen, setHistoryOpen] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [busyPackage, setBusyPackage] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = async () => {
    const result = await api.getApprovalCenter();
    setData(result);
    setSelectedIds((ids) => ids.filter((id) => result.items.some((item) =>
      item.id === id && item.status === "approved" && item.isCurrent,
    )));
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.getApprovalCenter(), api.listProjects(), api.listProjects({ archived: true })])
      .then(([center, activeProjects, archivedProjects]) => {
        if (!active) return;
        setData(center);
        setProjects([...activeProjects, ...archivedProjects]);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : "Unable to load the Approval Center.");
        setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const visibleItems = useMemo(() => (data?.items ?? []).filter((item) => {
    const statusMatches = filter === "all" || item.status === filter;
    return statusMatches && (!projectFilter || item.projectId === projectFilter);
  }), [data, filter, projectFilter]);
  const selectedProject = projects.find((project) => project.id === projectFilter);
  const selectedBelongToProject = selectedIds.every((id) =>
    data?.items.some((item) => item.id === id && item.projectId === projectFilter),
  );
  const downloadableCount = data?.items.filter((item) =>
    item.status === "approved" && item.isCurrent && (!projectFilter || item.projectId === projectFilter),
  ).length ?? 0;

  const runReview = async (
    item: AssetReviewItem,
    status: "approved" | "rejected" | "changes_requested",
  ) => {
    setBusyId(item.id);
    setError("");
    setMessage("");
    try {
      const comment = comments[item.id]?.trim();
      if (status === "changes_requested" && !comment) {
        throw new Error("Add a comment describing the requested changes.");
      }
      await api.reviewAsset(item.id, status, comment || undefined);
      setComments((current) => ({ ...current, [item.id]: "" }));
      await refresh();
      setMessage(`${typeLabels[item.assetType]} v${item.versionNumber} marked ${status.replace("_", " ")}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update the asset review.");
    } finally {
      setBusyId("");
    }
  };

  const addComment = async (item: AssetReviewItem) => {
    const body = comments[item.id]?.trim();
    if (!body) return;
    setBusyId(item.id);
    setError("");
    try {
      await api.addReviewComment(item.id, body);
      setComments((current) => ({ ...current, [item.id]: "" }));
      await refresh();
      setMessage("Review comment added.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add this review comment.");
    } finally {
      setBusyId("");
    }
  };

  const toggleHistory = async (item: AssetReviewItem) => {
    if (historyOpen.includes(item.id)) {
      setHistoryOpen((current) => current.filter((id) => id !== item.id));
      return;
    }
    setBusyId(item.id);
    setError("");
    try {
      const history = await api.getReviewHistory(item.id);
      setHistories((current) => ({ ...current, [item.id]: history }));
      setHistoryOpen((current) => [...current, item.id]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load asset history.");
    } finally {
      setBusyId("");
    }
  };

  const retryFailure = async (failure: WorkflowFailure) => {
    setBusyId(failure.id);
    setError("");
    setMessage("");
    try {
      if (failure.assetType === "photo") await api.retryPhotoJob(failure.id);
      else await api.retryVideoJob(failure.id);
      await refresh();
      setMessage("Processing retry submitted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to retry this processing job.");
    } finally {
      setBusyId("");
    }
  };

  const regenerate = async (item: AssetReviewItem) => {
    setBusyId(item.id);
    setError("");
    setMessage("");
    try {
      if (item.assetType === "photo-processed") await api.regeneratePhotoJob(item.versionId);
      else if (item.assetType === "video") await api.regenerateVideoJob(item.versionId);
      else return;
      await refresh();
      setMessage("A new version was submitted. It will need a separate human review.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to regenerate this asset.");
    } finally {
      setBusyId("");
    }
  };

  const downloadPackage = async (selectedOnly: boolean) => {
    if (!projectFilter) {
      setError("Choose a project before exporting its approved assets.");
      return;
    }
    if (selectedOnly && (!selectedIds.length || !selectedBelongToProject)) {
      setError("Select approved assets from the chosen project.");
      return;
    }
    setBusyPackage(true);
    setError("");
    setMessage("");
    try {
      const blob = await api.downloadProjectPackage(projectFilter, selectedOnly ? selectedIds : undefined);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `thrayee-${(selectedProject?.name || "landscape-project").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-marketing-package.zip`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(selectedOnly ? "Selected approved assets downloaded." : "Approved marketing package downloaded.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to export approved assets.");
    } finally {
      setBusyPackage(false);
    }
  };

  const toggleSelected = (item: AssetReviewItem) => {
    setSelectedIds((current) => current.includes(item.id)
      ? current.filter((id) => id !== item.id)
      : [...current, item.id]);
  };

  if (loading) {
    return <div className="approval-loading"><LoaderCircle className="spin" size={20} /> Loading review queue…</div>;
  }

  return (
    <div className="approval-page">
      <header className="approval-heading">
        <div>
          <span className="eyebrow">Human review</span>
          <h1>Approval Center</h1>
          <p>Review exact asset versions before they are included in a marketing package.</p>
        </div>
        <button className="button button-secondary" onClick={() => {
          setLoading(true);
          void refresh().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to refresh reviews."))
            .finally(() => setLoading(false));
        }}><RefreshCw size={16} /> Refresh queue</button>
      </header>

      {error && <div className="approval-alert approval-alert-error" role="alert">{error}</div>}
      {message && <div className="approval-alert approval-alert-success" role="status">{message}</div>}

      <section className="approval-metrics" aria-label="Review counts">
        <Metric icon={<Clock3 size={17} />} label="Pending" value={data?.counts.pending ?? 0} />
        <Metric icon={<Check size={17} />} label="Approved" value={data?.counts.approved ?? 0} />
        <Metric icon={<MessageSquare size={17} />} label="Changes requested" value={data?.counts.changesRequested ?? 0} />
        <Metric icon={<X size={17} />} label="Rejected" value={data?.counts.rejected ?? 0} />
        <Metric icon={<AlertTriangle size={17} />} label="Failures" value={data?.counts.failures ?? 0} />
      </section>

      {!!data?.failures.length && (
        <section className="approval-failures">
          <div className="approval-section-heading">
            <div><span className="eyebrow">Needs attention</span><h2>Processing failures</h2></div>
          </div>
          <div className="approval-failure-list">
            {data.failures.map((failure) => (
              <article className="approval-failure" key={`${failure.assetType}:${failure.id}`}>
                <AlertTriangle size={18} />
                <div>
                  <strong>{failure.projectName} · {failure.assetType === "photo" ? "Photo processing" : "Video processing"}</strong>
                  <p>{failure.errorMessage}</p>
                </div>
                <button className="button button-secondary" disabled={busyId === failure.id} onClick={() => void retryFailure(failure)}>
                  {busyId === failure.id ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
                  Retry
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="approval-list-section">
        <div className="approval-section-heading">
          <div><span className="eyebrow">Versioned assets</span><h2>Review queue</h2></div>
          <div className="approval-export-tools">
            <label className="approval-project-select">
              <span className="sr-only">Project for approved asset export</span>
              <select value={projectFilter} onChange={(event) => {
                setProjectFilter(event.target.value);
                setSelectedIds([]);
              }}>
                <option value="">Choose project to export</option>
                {projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}
              </select>
            </label>
            <button className="button button-secondary" disabled={busyPackage || !projectFilter || !downloadableCount}
              onClick={() => void downloadPackage(false)}>
              {busyPackage ? <LoaderCircle className="spin" size={15} /> : <Download size={15} />}
              Approved package
            </button>
            <button className="button button-primary" disabled={busyPackage || !selectedIds.length || !selectedBelongToProject}
              onClick={() => void downloadPackage(true)}>
              <Download size={15} /> Selected ({selectedIds.length})
            </button>
          </div>
        </div>

        <nav className="approval-filters" aria-label="Filter review assets">
          {filterLabels.map((option) => (
            <button key={option.id} className={filter === option.id ? "is-active" : ""}
              onClick={() => setFilter(option.id)}>{option.label}</button>
          ))}
        </nav>

        {visibleItems.length ? (
          <div className="approval-grid">
            {visibleItems.map((item) => (
              <ReviewCard
                key={item.id}
                item={item}
                comment={comments[item.id] ?? ""}
                history={historyOpen.includes(item.id) ? histories[item.id] ?? [] : null}
                busy={busyId === item.id}
                selected={selectedIds.includes(item.id)}
                onComment={(value) => setComments((current) => ({ ...current, [item.id]: value }))}
                onReview={(status) => void runReview(item, status)}
                onAddComment={() => void addComment(item)}
                onHistory={() => void toggleHistory(item)}
                onRegenerate={() => void regenerate(item)}
                onSelect={() => toggleSelected(item)}
                onOpenProject={() => onOpenProject(item.projectId)}
                onNavigate={(section) => onNavigate(section)}
                onOpenCreative={() => onOpenCreative(item.assetId)}
              />
            ))}
          </div>
        ) : (
          <div className="approval-empty">
            <FolderOpen size={24} />
            <strong>No assets in this view</strong>
            <span>Upload project media or submit an asset for review to see it here.</span>
          </div>
        )}
      </section>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return <div className="approval-metric"><span className="approval-metric-icon">{icon}</span><strong>{value}</strong><span>{label}</span></div>;
}

function ReviewCard({
  item,
  comment,
  history,
  busy,
  selected,
  onComment,
  onReview,
  onAddComment,
  onHistory,
  onRegenerate,
  onSelect,
  onOpenProject,
  onNavigate,
  onOpenCreative,
}: {
  item: AssetReviewItem;
  comment: string;
  history: AssetReviewItem[] | null;
  busy: boolean;
  selected: boolean;
  onComment: (value: string) => void;
  onReview: (status: "approved" | "rejected" | "changes_requested") => void;
  onAddComment: () => void;
  onHistory: () => void;
  onRegenerate: () => void;
  onSelect: () => void;
  onOpenProject: () => void;
  onNavigate: (section: "ai-photo" | "video") => void;
  onOpenCreative: () => void;
}) {
  const isImage = item.mimeType.startsWith("image/");
  const isVideo = item.mimeType.startsWith("video/");
  const canDecide = item.isCurrent && item.status !== "approved" && item.status !== "rejected";
  const canDownload = item.isCurrent && item.status === "approved";
  const statusLabel = item.status.replace("_", " ");
  const resolution = item.width && item.height ? `${item.width} × ${item.height}` : "";
  const meta = [resolution, item.sizeBytes ? formatBytes(item.sizeBytes) : ""].filter(Boolean).join(" · ");

  return (
    <article className="approval-card">
      <div className="approval-preview">
        {isImage ? <img src={item.previewUrl} alt={`${typeLabels[item.assetType]} ${item.filename}`} loading="lazy" />
          : isVideo ? <video src={item.previewUrl} controls preload="metadata" />
            : <div className="approval-preview-placeholder"><FolderOpen size={28} /></div>}
        <span className={`approval-status status-${item.status}`}>{statusLabel}</span>
        <span className="approval-version">v{item.versionNumber}{item.isCurrent ? " · current" : " · history"}</span>
      </div>
      <div className="approval-card-content">
        <div className="approval-asset-heading">
          <div>
            <span className="eyebrow">{typeLabels[item.assetType]}</span>
            <h3 title={item.filename}>{item.filename}</h3>
          </div>
          {canDownload && (
            <label className="approval-select" title="Include this approved version in a selected ZIP export">
              <input type="checkbox" checked={selected} onChange={onSelect} />
              <span className="sr-only">Select approved version</span>
            </label>
          )}
        </div>
        <p className="approval-project-name">
          <button onClick={onOpenProject}>{item.projectName} <ExternalLink size={13} /></button>
        </p>
        {meta && <p className="approval-meta">{meta} · Uploaded {formatDate(item.createdAt)}</p>}
        {!item.isCurrent && <p className="approval-not-current">This version is superseded and cannot be approved or exported.</p>}

        <div className="approval-comments">
          {item.comments.slice(-2).map((entry) => (
            <div className="approval-comment" key={entry.id}>
              <strong>{entry.actorName}</strong><span>{formatDate(entry.createdAt)}</span>
              <p>{entry.body}</p>
            </div>
          ))}
          <label className="approval-comment-input">
            <span className="sr-only">Comment on {item.filename}</span>
            <textarea value={comment} onChange={(event) => onComment(event.target.value)} rows={2}
              maxLength={2000} placeholder="Add a review note…" />
          </label>
          {!!comment.trim() && <button className="approval-link-button" disabled={busy} onClick={onAddComment}>
            <MessageSquare size={14} /> Add comment
          </button>}
        </div>

        <div className="approval-card-actions">
          <button className="approval-link-button" disabled={busy} onClick={onHistory}>
            <History size={14} /> Version history
          </button>
          {canDownload && <a className="approval-link-button" href={item.downloadUrl}>
            <Download size={14} /> Download
          </a>}
          {item.assetType === "creative" && <button className="approval-link-button" onClick={onOpenCreative}>
            <ExternalLink size={14} /> Open this campaign
          </button>}
          {item.assetType === "photo-processed" && item.isCurrent && <button className="approval-link-button" disabled={busy} onClick={onRegenerate}>
            <RefreshCw size={14} /> Regenerate
          </button>}
          {item.assetType === "video" && item.isCurrent && <button className="approval-link-button" disabled={busy} onClick={onRegenerate}>
            <RefreshCw size={14} /> Regenerate
          </button>}
          {item.assetType === "photo-original" && <button className="approval-link-button" onClick={() => onNavigate("ai-photo")}>
            <ExternalLink size={14} /> Open Photo Studio
          </button>}
          {item.assetType === "video" && <button className="approval-link-button" onClick={() => onNavigate("video")}>
            <ExternalLink size={14} /> Open Video Studio
          </button>}
        </div>

        {canDecide && <div className="approval-decision-actions">
          {busy ? <span className="approval-busy"><LoaderCircle className="spin" size={16} /> Saving review…</span> : <>
            <button className="button button-primary" onClick={() => onReview("approved")}><Check size={15} /> Approve</button>
            <button className="button button-secondary" onClick={() => onReview("rejected")}><X size={15} /> Reject</button>
            <button className="button button-secondary" disabled={!comment.trim()} onClick={() => onReview("changes_requested")}>
              <MessageSquare size={15} /> Request changes
            </button>
          </>}
        </div>}

        {history && <div className="approval-history">
          {history.map((version) => (
            <div className="approval-history-row" key={version.id}>
              <span>v{version.versionNumber} {version.isCurrent ? "· current" : ""}</span>
              <span className={`approval-status status-${version.status}`}>{version.status.replace("_", " ")}</span>
              <a href={version.previewUrl} target="_blank" rel="noreferrer">Preview</a>
              {version.isCurrent && version.status === "approved" && <a href={version.downloadUrl}>Download</a>}
            </div>
          ))}
        </div>}
      </div>
    </article>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default ApprovalCenterPage;
