import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { AlertCircle, Check, LoaderCircle, RotateCw, ShieldCheck, Sparkles, X } from "lucide-react";
import { api, originalUrl } from "../api";
import type {
  MaskStroke,
  MediaItem,
  PhotoEnhancementSettings,
  PhotoProcessingJob,
  ProcessingJobLog,
  Project,
} from "../../server/types";

const initialSettings: PhotoEnhancementSettings = {
  exposure: 0,
  contrast: 0,
  whiteBalance: 0,
  sharpness: 0.25,
  noiseReduction: 0.15,
  resolutionScale: 1,
  naturalColor: 0.2,
};

const settingsControls: Array<{ key: keyof PhotoEnhancementSettings; label: string; min: number; max: number; step: number }> = [
  { key: "exposure", label: "Exposure", min: -1, max: 1, step: 0.05 },
  { key: "contrast", label: "Contrast", min: -1, max: 1, step: 0.05 },
  { key: "whiteBalance", label: "White balance", min: -1, max: 1, step: 0.05 },
  { key: "sharpness", label: "Sharpness", min: 0, max: 1, step: 0.05 },
  { key: "noiseReduction", label: "Noise reduction", min: 0, max: 1, step: 0.05 },
  { key: "naturalColor", label: "Natural colour", min: 0, max: 1, step: 0.05 },
];

export default function AIPhotoStudioPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [projectId, setProjectId] = useState("");
  const [mediaId, setMediaId] = useState("");
  const [jobs, setJobs] = useState<PhotoProcessingJob[]>([]);
  const [processingConfigured, setProcessingConfigured] = useState(false);
  const [processingMessage, setProcessingMessage] = useState("");
  const [settings, setSettings] = useState(initialSettings);
  const [maskEdits, setMaskEdits] = useState<MaskStroke[]>([]);
  const [brushMode, setBrushMode] = useState<MaskStroke["mode"]>("include");
  const [comparePosition, setComparePosition] = useState(50);
  const [logs, setLogs] = useState<{ jobId: string; entries: ProcessingJobLog[] }>({ jobId: "", entries: [] });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [selectedAnalysisId, setSelectedAnalysisId] = useState("");

  const loadWorkspace = useCallback(async () => {
    try {
      const [projectRows, mediaRows, processing] = await Promise.all([
        api.listProjects(),
        api.listAllMedia(),
        api.getPhotoProcessingStatus(),
      ]);
      setProjects(projectRows);
      setMedia(mediaRows);
      setProcessingConfigured(processing.configured);
      setProcessingMessage(processing.message);
      setProjectId((current) => current || projectRows[0]?.id || "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load the Photo Studio.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadJobs = useCallback(async () => {
    if (!projectId) {
      setJobs([]);
      return;
    }
    try {
      setJobs(await api.listPhotoJobs(projectId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load photo processing jobs.");
    }
  }, [projectId]);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);
  useEffect(() => { void loadJobs(); }, [loadJobs]);

  useEffect(() => {
    const projectMedia = media.filter((item) => item.projectId === projectId);
    if (!projectMedia.some((item) => item.id === mediaId)) setMediaId(projectMedia[0]?.id ?? "");
  }, [media, projectId, mediaId]);

  useEffect(() => {
    setSelectedAnalysisId("");
    setMaskEdits([]);
    setComparePosition(50);
  }, [mediaId]);

  const selectedProject = projects.find((project) => project.id === projectId);
  const projectMedia = useMemo(() => media.filter((item) => item.projectId === projectId), [media, projectId]);
  const selectedMedia = projectMedia.find((item) => item.id === mediaId);
  const mediaJobs = jobs.filter((job) => job.mediaId === mediaId);
  const analysisJobs = mediaJobs.filter((job) => job.stage === "analysis");
  const selectedAnalysis = analysisJobs.find((job) => job.id === selectedAnalysisId)
    ?? analysisJobs.find((job) => job.status === "completed" && job.maskUrl)
    ?? analysisJobs[0];
  const latestCleaning = mediaJobs.find((job) => job.stage === "cleaning");
  const activeJobIdsKey = jobs
    .filter((job) => job.status === "queued" || job.status === "running")
    .map((job) => job.id)
    .join(",");

  useEffect(() => {
    if (!activeJobIdsKey) return undefined;
    const timer = window.setInterval(() => {
      for (const jobId of activeJobIdsKey.split(",")) {
        void api.refreshPhotoJob(jobId).then((updated) => {
          setJobs((current) => current.map((job) => job.id === updated.id ? updated : job));
          if (updated.stage === "analysis" && updated.status === "completed") setSelectedAnalysisId(updated.id);
        }).catch((reason: unknown) => {
          setError(reason instanceof Error ? reason.message : "Unable to refresh GPU processing status.");
        });
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [activeJobIdsKey]);

  const loadLogs = async (jobId: string) => {
    try {
      setLogs({ jobId, entries: await api.getPhotoJobLogs(jobId) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load the processing log.");
    }
  };

  const submitJob = async (stage: "analysis" | "cleaning", parentJobId?: string) => {
    if (!selectedProject || !selectedMedia) return;
    setSubmitting(true);
    setError("");
    try {
      const job = await api.createPhotoJob(selectedProject.id, {
        mediaId: selectedMedia.id,
        stage,
        parentJobId,
        settings,
        maskEdits: stage === "cleaning" ? maskEdits : [],
      });
      setJobs((current) => [job, ...current.filter((item) => item.id !== job.id)]);
      if (stage === "analysis") {
        setSelectedAnalysisId(job.id);
        setMaskEdits([]);
      }
      if (job.status === "failed" && job.errorMessage) setError(job.errorMessage);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to submit the photo processing job.");
    } finally {
      setSubmitting(false);
    }
  };

  const retryJob = async (job: PhotoProcessingJob) => {
    setSubmitting(true);
    setError("");
    try {
      const updated = await api.retryPhotoJob(job.id);
      setJobs((current) => current.map((item) => item.id === updated.id ? updated : item));
      if (updated.errorMessage) setError(updated.errorMessage);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to retry this processing job.");
    } finally {
      setSubmitting(false);
    }
  };

  const decideJob = async (jobId: string, status: "approved" | "rejected") => {
    try {
      const updated = await api.decidePhotoJob(jobId, status);
      setJobs((current) => current.map((job) => job.id === updated.id ? updated : job));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save the review decision.");
    }
  };

  if (loading) return <div className="loading-state"><LoaderCircle className="spin" size={22} /> Opening AI Photo Studio…</div>;

  return (
    <section className="photo-studio-page" aria-labelledby="photo-studio-title">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> PHASE 2 · REVIEWED LANDSCAPE CLEANING</div>
          <h1 id="photo-studio-title">AI Photo Studio<span className="heading-period">.</span></h1>
          <p className="page-subtitle">Remove only what you select. Your source photograph is never replaced.</p>
        </div>
        <span className={`processing-availability ${processingConfigured ? "is-ready" : ""}`}>
          <span />{processingConfigured ? "GPU service connected" : "GPU service not configured"}
        </span>
      </div>

      {!processingConfigured && <div className="processing-notice" role="status"><AlertCircle size={16} /><span>{processingMessage || "Configure the separate GPU service to enable photo processing. Submissions are recorded as failed and can be retried after setup."}</span></div>}
      {error && <div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}

      <div className="photo-source-selectors">
        <label>Project
          <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
            <option value="">Choose a project</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label>Original photo
          <select value={mediaId} onChange={(event) => setMediaId(event.target.value)} disabled={!projectMedia.length}>
            {projectMedia.length ? projectMedia.map((item) => <option key={item.id} value={item.id}>{item.originalName}</option>) : <option value="">No project photos available</option>}
          </select>
        </label>
        <span className="photo-library-count">{projectMedia.length} {projectMedia.length === 1 ? "photo" : "photos"} in this project</span>
      </div>

      {!selectedProject ? (
        <div className="list-empty"><h2>No active projects yet.</h2><p>Create a project and add original photos before opening the Photo Studio.</p></div>
      ) : !selectedMedia ? (
        <div className="list-empty"><h2>Choose a project photo.</h2><p>Upload an original photograph in the project workspace to start a reviewed cleaning workflow.</p></div>
      ) : (
        <>
          <div className="photo-studio-grid">
            <article className="photo-source-card">
              <div className="photo-panel-heading"><span>ORIGINAL · IMMUTABLE</span><strong>{selectedMedia.originalName}</strong></div>
              <img src={originalUrl(selectedMedia.id)} alt={`Original ${selectedMedia.originalName}`} />
              <div className="photo-source-meta">{formatBytes(selectedMedia.sizeBytes)} · {selectedMedia.width && selectedMedia.height ? `${selectedMedia.width} × ${selectedMedia.height}` : "Dimensions unavailable"}</div>
              <button className="button button-primary" onClick={() => void submitJob("analysis")} disabled={submitting || selectedProject.archivedAt !== null}>
                {submitting ? <LoaderCircle className="spin" size={15} /> : <Sparkles size={15} />} Analyze unwanted materials
              </button>
              {selectedProject.archivedAt && <small>Restore this project before submitting new processing tasks.</small>}
            </article>

            <article className="enhancement-card">
              <div className="photo-panel-heading"><span>CAREFUL ADJUSTMENTS</span><strong>Enhancement controls</strong></div>
              <p>Defaults are restrained. The selected values are sent with the job; original pixels are kept separately.</p>
              <div className="enhancement-controls">
                {settingsControls.map(({ key, label, min, max, step }) => (
                  <label key={key} className="enhancement-control">
                    <span>{label}<output>{formatSetting(Number(settings[key]))}</output></span>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={settings[key]}
                      onChange={(event) => setSettings((current) => ({ ...current, [key]: Number(event.target.value) }))}
                    />
                  </label>
                ))}
                <label className="enhancement-control resolution-control">Resolution
                  <select value={settings.resolutionScale} onChange={(event) => setSettings((current) => ({ ...current, resolutionScale: Number(event.target.value) as 1 | 2 }))}>
                    <option value={1}>Original dimensions</option>
                    <option value={2}>2× resolution</option>
                  </select>
                </label>
              </div>
            </article>
          </div>

          <div className="protected-elements-note"><ShieldCheck size={15} /><span>Protected by the processing contract: plants, garden geometry, paths, paving, structures, boundaries, water, furniture, lighting, pools and ponds. Inpainting is limited to your reviewed mask.</span></div>

          {selectedAnalysis && selectedAnalysis.status === "completed" && selectedAnalysis.maskUrl && (
            <section className="mask-review-card" aria-labelledby="mask-review-title">
              <div className="photo-panel-heading"><span>HUMAN REVIEW REQUIRED</span><strong id="mask-review-title">Review the unwanted-material mask</strong></div>
              <p>Red strokes add areas to remove. Green strokes protect areas. Nothing is inpainted until you submit this reviewed mask.</p>
              <MaskEditor
                imageUrl={selectedAnalysis.maskUrl}
                width={selectedMedia.width ?? 1}
                height={selectedMedia.height ?? 1}
                strokes={maskEdits}
                mode={brushMode}
                onChange={setMaskEdits}
              />
              <div className="mask-tools">
                <button className={`button ${brushMode === "include" ? "button-active-filter" : "button-secondary"}`} onClick={() => setBrushMode("include")}>Mark for removal</button>
                <button className={`button ${brushMode === "protect" ? "button-active-filter" : "button-secondary"}`} onClick={() => setBrushMode("protect")}>Protect area</button>
                <button className="text-button" onClick={() => setMaskEdits([])} disabled={!maskEdits.length}>Clear edits</button>
                <button className="button button-primary" onClick={() => void submitJob("cleaning", selectedAnalysis.id)} disabled={submitting || selectedProject.archivedAt !== null}>
                  {submitting ? "Submitting…" : "Clean selected objects"}
                </button>
              </div>
            </section>
          )}

          {latestCleaning?.status === "completed" && latestCleaning.resultUrl && (
            <section className="photo-result-card" aria-labelledby="photo-result-title">
              <div className="photo-panel-heading"><span>REVIEW BEFORE USE</span><strong id="photo-result-title">Original and cleaned image</strong></div>
              <div className="photo-comparison-pair">
                <figure><img src={originalUrl(selectedMedia.id)} alt="Original landscape" /><figcaption>Original · unchanged</figcaption></figure>
                <figure><img src={latestCleaning.resultUrl} alt="Processed landscape result" /><figcaption>Processed · {latestCleaning.modelName ?? "model not reported"} {latestCleaning.modelVersion ?? ""}</figcaption></figure>
              </div>
              <BeforeAfter
                originalUrl={originalUrl(selectedMedia.id)}
                processedUrl={latestCleaning.resultUrl}
                position={comparePosition}
                onPositionChange={setComparePosition}
              />
              <div className="photo-review-actions">
                <span>Approval: <strong>{latestCleaning.approvalStatus}</strong></span>
                <button className="button button-secondary" onClick={() => void submitJob("cleaning", selectedAnalysis?.id)} disabled={!selectedAnalysis || submitting || selectedProject.archivedAt !== null}>Regenerate</button>
                <button className="button button-secondary" onClick={() => void decideJob(latestCleaning.id, "rejected")}>Reject</button>
                <button className="button button-primary" onClick={() => void decideJob(latestCleaning.id, "approved")}><Check size={15} /> Approve</button>
              </div>
            </section>
          )}

          <section className="photo-job-list" aria-labelledby="photo-jobs-title">
            <div className="photo-panel-heading"><span>PROJECT ACTIVITY</span><strong id="photo-jobs-title">Processing jobs</strong></div>
            {mediaJobs.length ? mediaJobs.map((job) => (
              <article className="photo-job-row" key={job.id}>
                <div className={`photo-job-status status-${job.status}`}><span />{job.status}</div>
                <div className="photo-job-info"><strong>{job.stage === "analysis" ? "Object analysis and segmentation" : "Mask-guided cleaning and enhancement"}</strong><small>{new Date(job.createdAt).toLocaleString("en-IN")} · attempt {job.attemptCount}</small>{job.errorMessage && <small className="photo-job-error">{job.errorMessage}</small>}</div>
                {job.status === "failed" && <button className="button button-secondary" onClick={() => void retryJob(job)} disabled={submitting}><RotateCw size={14} /> Retry</button>}
                <details className="photo-job-logs" onToggle={(event) => { if (event.currentTarget.open) void loadLogs(job.id); }}>
                  <summary>Log</summary>
                  <ul>{logs.jobId === job.id ? logs.entries.map((log) => <li key={log.id} className={`log-${log.level}`}>{log.createdAt} · {log.message}</li>) : null}</ul>
                </details>
              </article>
            )) : <p className="photo-jobs-empty">No processing jobs for this photo yet.</p>}
          </section>
        </>
      )}
    </section>
  );
}

function MaskEditor({
  imageUrl,
  width,
  height,
  strokes,
  mode,
  onChange,
}: {
  imageUrl: string;
  width: number;
  height: number;
  strokes: MaskStroke[];
  mode: MaskStroke["mode"];
  onChange: (strokes: MaskStroke[]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStroke = useRef<MaskStroke | null>(null);
  const canvasWidth = 1000;
  const canvasHeight = Math.max(1, Math.round(canvasWidth * height / width));

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    for (const stroke of strokes) {
      if (!stroke.points.length) continue;
      context.beginPath();
      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = stroke.width * canvasHeight;
      context.strokeStyle = stroke.mode === "include" ? "rgba(201, 60, 46, .7)" : "rgba(60, 123, 80, .75)";
      context.moveTo(stroke.points[0].x * canvasWidth, stroke.points[0].y * canvasHeight);
      for (const point of stroke.points.slice(1)) context.lineTo(point.x * canvasWidth, point.y * canvasHeight);
      if (stroke.points.length === 1) context.lineTo(stroke.points[0].x * canvasWidth + 1, stroke.points[0].y * canvasHeight + 1);
      context.stroke();
    }
  }, [canvasHeight, strokes]);

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  };
  const startStroke = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const stroke: MaskStroke = { mode, width: 0.035, points: [pointFromEvent(event)] };
    activeStroke.current = stroke;
    onChange([...strokes, stroke]);
  };
  const extendStroke = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke.current) return;
    const next = { ...activeStroke.current, points: [...activeStroke.current.points, pointFromEvent(event)] };
    activeStroke.current = next;
    onChange([...strokes.slice(0, -1), next]);
  };

  return (
    <div className="mask-editor" style={{ aspectRatio: `${width} / ${height}` }}>
      <img src={imageUrl} alt="Generated segmentation mask" />
      <canvas
        ref={canvasRef}
        width={canvasWidth}
        height={canvasHeight}
        aria-label="Draw mask additions and protected regions"
        onPointerDown={startStroke}
        onPointerMove={extendStroke}
        onPointerUp={() => { activeStroke.current = null; }}
        onPointerCancel={() => { activeStroke.current = null; }}
      />
      <div className="mask-legend"><span>Removal mask</span><span>Protected area</span></div>
    </div>
  );
}

function BeforeAfter({
  originalUrl,
  processedUrl,
  position,
  onPositionChange,
}: {
  originalUrl: string;
  processedUrl: string;
  position: number;
  onPositionChange: (position: number) => void;
}) {
  return (
    <div className="before-after-wrap">
      <div className="before-after">
        <img src={originalUrl} alt="" />
        <div className="before-after-result" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}><img src={processedUrl} alt="" /></div>
        <span className="before-label">Original</span><span className="after-label">Processed</span>
        <div className="comparison-divider" style={{ left: `${position}%` }} />
      </div>
      <label className="comparison-control">Before / after position<input type="range" min="0" max="100" value={position} onChange={(event) => onPositionChange(Number(event.target.value))} /></label>
    </div>
  );
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSetting(value: number): string {
  return value > 0 ? `+${value.toFixed(2)}` : value.toFixed(2);
}
