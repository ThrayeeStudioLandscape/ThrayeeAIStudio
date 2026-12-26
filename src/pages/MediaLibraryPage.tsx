import { useEffect, useState } from "react";
import { ArrowUpRight, Image, LoaderCircle } from "lucide-react";
import { api, originalUrl } from "../api";
import type { MediaItem } from "../../server/types";

export default function MediaLibraryPage({ onOpenProject }: { onOpenProject: (projectId: string) => void }) {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api.listAllMedia()
      .then(setMedia)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load the media library."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section aria-labelledby="media-library-title">
      <div className="page-heading">
        <div><div className="eyebrow"><span className="eyebrow-dot" /> ORIGINALS ACROSS YOUR WORK</div><h1 id="media-library-title">Media library<span className="heading-period">.</span></h1><p className="page-subtitle">{loading ? "A quiet archive of the places you’ve shaped." : `${media.length} original ${media.length === 1 ? "photo" : "photos"} across your projects.`}</p></div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading ? <div className="loading-state"><LoaderCircle className="spin" size={22} /> Gathering your photographs…</div> : media.length ? (
        <div className="library-media-grid">
          {media.map((item) => (
            <article className="library-media-card" key={item.id}>
              <a href={originalUrl(item.id)} target="_blank" rel="noreferrer" className="library-media-preview">
                <img src={originalUrl(item.id)} alt={item.originalName} loading="lazy" /><span><ArrowUpRight size={15} /></span>
              </a>
              <button className="library-media-caption" onClick={() => onOpenProject(item.projectId)}>
                <Image size={14} /><span><strong>{item.originalName}</strong><small>{item.projectName}</small><small>{formatBytes(item.sizeBytes)} · {item.width && item.height ? `${item.width} × ${item.height}` : "Image"} · {item.uploadStatus === "stored" ? "Original stored" : "Unavailable"}</small></span><ArrowUpRight size={14} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="list-empty"><div className="list-empty-icon"><Image size={22} /></div><h2>No photographs yet.</h2><p>Original photos from your projects will appear here.</p></div>
      )}
    </section>
  );
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
