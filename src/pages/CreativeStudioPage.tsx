import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent, type RefObject } from "react";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  Download,
  ImagePlus,
  LoaderCircle,
  Palette,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../api";
import type {
  BrandSettings,
  CampaignStatus,
  CreativeFormat,
  CreativeImage,
  CreativeImageRef,
  CreativeLayout,
  CreativePlatform,
  CreativeTemplate,
  CreativeTextKind,
  MarketingCampaign,
  Project,
} from "../../server/types";

type StudioTab = "editor" | "campaigns" | "brand";

const blankLayout: CreativeLayout = {
  headlineX: 0.08,
  headlineY: 0.78,
  headlineSize: 64,
  alignment: "left",
  overlayOpacity: 0.16,
};

const formats: Array<{ id: CreativeFormat; label: string; ratio: string; platform: CreativePlatform }> = [
  { id: "instagram-portrait", label: "Instagram portrait", ratio: "4:5", platform: "instagram" },
  { id: "instagram-story", label: "Instagram Story / Reel cover", ratio: "9:16", platform: "instagram" },
  { id: "instagram-square", label: "Instagram square", ratio: "1:1", platform: "instagram" },
  { id: "youtube-thumbnail", label: "YouTube thumbnail", ratio: "16:9", platform: "youtube" },
  { id: "youtube-community", label: "YouTube community post", ratio: "1:1", platform: "youtube" },
  { id: "carousel", label: "Instagram carousel", ratio: "4:5 · multi-image", platform: "instagram" },
  { id: "before-after", label: "Before-and-after", ratio: "4:5 · approved edit", platform: "instagram" },
];

const textKinds: Array<{ id: CreativeTextKind; label: string; target: "caption" | "hashtags" | "youtubeHashtags" | "headline" | "cta" | "projectDescription" | "adCopy" | "seoDescription" | "youtubeTitle" | "youtubeDescription" }> = [
  { id: "instagram-caption", label: "Instagram caption", target: "caption" },
  { id: "youtube-title", label: "YouTube title", target: "youtubeTitle" },
  { id: "youtube-description", label: "YouTube description", target: "youtubeDescription" },
  { id: "instagram-hashtags", label: "Instagram hashtags", target: "hashtags" },
  { id: "youtube-hashtags", label: "YouTube hashtags", target: "youtubeHashtags" },
  { id: "project-description", label: "Project description", target: "projectDescription" },
  { id: "advertising-copy", label: "Advertising copy", target: "adCopy" },
  { id: "lead-cta", label: "Lead-generation CTA", target: "cta" },
  { id: "seo-description", label: "SEO-friendly description", target: "seoDescription" },
];

const canvasDimensions: Record<CreativeFormat, { width: number; height: number }> = {
  "instagram-portrait": { width: 1080, height: 1350 },
  "instagram-story": { width: 1080, height: 1920 },
  "instagram-square": { width: 1080, height: 1080 },
  "youtube-thumbnail": { width: 1280, height: 720 },
  "youtube-community": { width: 1080, height: 1080 },
  carousel: { width: 1080, height: 1350 },
  "before-after": { width: 1080, height: 1350 },
};

type CampaignDraft = Omit<
  MarketingCampaign,
  "id" | "projectName" | "createdAt" | "updatedAt" | "currentRevisionId" | "revisionNumber"
>;

const emptyDraft = (projectId: string, brand?: BrandSettings): CampaignDraft => ({
  projectId,
  templateId: null,
  name: "",
  platform: "instagram",
  format: "instagram-portrait",
  headline: "",
  caption: "",
  hashtags: "",
  youtubeHashtags: "",
  cta: brand?.standardCta ?? "",
  projectDescription: "",
  adCopy: "",
  seoDescription: "",
  youtubeTitle: "",
  youtubeDescription: "",
  status: "draft",
  imageRefs: [],
  layout: { ...blankLayout },
});

interface CreativeStudioPageProps {
  initialCampaignId?: string | null;
  onInitialCampaignOpened?: () => void;
}

export default function CreativeStudioPage({
  initialCampaignId = null,
  onInitialCampaignOpened,
}: CreativeStudioPageProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [brand, setBrand] = useState<BrandSettings | null>(null);
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [templates, setTemplates] = useState<CreativeTemplate[]>([]);
  const [images, setImages] = useState<CreativeImage[]>([]);
  const [draft, setDraft] = useState<CampaignDraft>(emptyDraft(""));
  const [campaignId, setCampaignId] = useState("");
  const [tab, setTab] = useState<StudioTab>("editor");
  const [textConfigured, setTextConfigured] = useState(false);
  const [textMessage, setTextMessage] = useState("");
  const [textKind, setTextKind] = useState<CreativeTextKind>("instagram-caption");
  const [textInstructions, setTextInstructions] = useState("");
  const [includeOriginals, setIncludeOriginals] = useState(false);
  const [slide, setSlide] = useState(0);
  const [templateName, setTemplateName] = useState("");
  const [logoProgress, setLogoProgress] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [renderError, setRenderError] = useState("");
  const [copyBusy, setCopyBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [projectRows, brandSettings, campaignRows, templateRows, textStatus] = await Promise.all([
          api.listProjects(),
          api.getBrandSettings(),
          api.listCampaigns(),
          api.listCreativeTemplates(),
          api.getCreativeStatus(),
        ]);
        if (!active) return;
        setProjects(projectRows);
        setBrand(brandSettings);
        setCampaigns(campaignRows);
        setTemplates(templateRows);
        setTextConfigured(textStatus.configured);
        setTextMessage(textStatus.message);
        setDraft(emptyDraft(projectRows[0]?.id ?? "", brandSettings));
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to open Creative Studio.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!draft.projectId) {
      setImages([]);
      return;
    }
    let active = true;
    void api.listCreativeImages(draft.projectId, includeOriginals).then((rows) => {
      if (!active) return;
      setImages(rows);
      setDraft((current) => {
        const stillAvailable = current.imageRefs.filter((ref) =>
          rows.some((image) => image.id === ref.id && image.sourceType === ref.sourceType));
        if (stillAvailable.length) return { ...current, imageRefs: stillAvailable };
        const firstApproved = rows.find((image) => image.isApproved);
        return { ...current, imageRefs: firstApproved ? [{ id: firstApproved.id, sourceType: "approved" }] : [] };
      });
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load project creative images.");
    });
    return () => { active = false; };
  }, [draft.projectId, includeOriginals]);

  const projectImages = useMemo(
    () => images.filter((image) => image.projectId === draft.projectId),
    [draft.projectId, images],
  );
  const selectedImages = useMemo(() => draft.imageRefs
    .map((ref) => projectImages.find((image) => image.id === ref.id && image.sourceType === ref.sourceType))
    .filter((image): image is CreativeImage => Boolean(image)), [draft.imageRefs, projectImages]);
  const activeSlide = selectedImages[Math.min(slide, Math.max(0, selectedImages.length - 1))];
  const project = projects.find((item) => item.id === draft.projectId);
  const matchingTemplates = templates.filter((template) => template.format === draft.format);
  const selectedTemplate = templates.find((template) => template.id === draft.templateId);
  const activeFormat = formats.find((item) => item.id === draft.format);
  const isMultiImage = draft.format === "carousel";

  const updateDraft = <K extends keyof CampaignDraft>(key: K, value: CampaignDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const selectFormat = (format: CreativeFormat) => {
    const template = templates.find((item) => item.format === format);
    setDraft((current) => ({
      ...current,
      format,
      platform: formats.find((item) => item.id === format)?.platform ?? "instagram",
      templateId: template?.id ?? null,
      layout: template?.layout ?? { ...blankLayout },
      imageRefs: format === "carousel"
        ? current.imageRefs
        : current.imageRefs.filter((ref) => format !== "before-after" || ref.sourceType === "approved").slice(0, 1),
    }));
    setSlide(0);
  };

  const selectTemplate = (templateId: string) => {
    const template = templates.find((item) => item.id === templateId);
    if (!template) return;
    setDraft((current) => ({
      ...current,
      templateId,
      format: template.format,
      platform: formats.find((item) => item.id === template.format)?.platform ?? "instagram",
      layout: { ...template.layout },
      imageRefs: template.format === "carousel"
        ? current.imageRefs
        : current.imageRefs.filter((ref) => template.format !== "before-after" || ref.sourceType === "approved").slice(0, 1),
    }));
    setSlide(0);
  };

  const toggleImage = (image: CreativeImage) => {
    setDraft((current) => {
      const exists = current.imageRefs.some((ref) => ref.id === image.id && ref.sourceType === image.sourceType);
      if (exists) return {
        ...current,
        imageRefs: current.imageRefs.filter((ref) => ref.id !== image.id || ref.sourceType !== image.sourceType),
      };
      if (current.format === "before-after" && !image.isApproved) return current;
      const next = { id: image.id, sourceType: image.sourceType } as CreativeImageRef;
      return {
        ...current,
        imageRefs: current.format === "carousel"
          ? current.imageRefs.length < 10 ? [...current.imageRefs, next] : current.imageRefs
          : [next],
      };
    });
    setSlide(0);
  };

  const startNewCampaign = () => {
    const initialProjectId = projects.some((item) => item.id === draft.projectId)
      ? draft.projectId
      : projects[0]?.id ?? "";
    const firstApproved = images.find((image) => image.projectId === initialProjectId && image.isApproved);
    const firstTemplate = templates.find((template) => template.format === "instagram-portrait");
    setCampaignId("");
    setDraft({
      ...emptyDraft(initialProjectId, brand ?? undefined),
      templateId: firstTemplate?.id ?? null,
      imageRefs: firstApproved ? [{ id: firstApproved.id, sourceType: "approved" }] : [],
      layout: firstTemplate ? { ...firstTemplate.layout } : { ...blankLayout },
    });
    setTextInstructions("");
    setError("");
    setMessage("");
    setTab("editor");
  };

  const openCampaign = useCallback(async (campaign: MarketingCampaign) => {
    setCampaignId(campaign.id);
    setDraft({
      projectId: campaign.projectId,
      templateId: campaign.templateId,
      name: campaign.name,
      platform: campaign.platform,
      format: campaign.format,
      headline: campaign.headline,
      caption: campaign.caption,
      hashtags: campaign.hashtags,
      youtubeHashtags: campaign.youtubeHashtags,
      cta: campaign.cta,
      projectDescription: campaign.projectDescription,
      adCopy: campaign.adCopy,
      seoDescription: campaign.seoDescription,
      youtubeTitle: campaign.youtubeTitle,
      youtubeDescription: campaign.youtubeDescription,
      status: campaign.status,
      imageRefs: campaign.imageRefs,
      layout: campaign.layout,
    });
    setIncludeOriginals(campaign.imageRefs.some((ref) => ref.sourceType === "original"));
    setSlide(0);
    setError("");
    setMessage("");
    setTab("editor");
  }, []);

  useEffect(() => {
    if (!initialCampaignId || loading) return;
    const campaign = campaigns.find((item) => item.id === initialCampaignId);
    if (campaign) void openCampaign(campaign);
    onInitialCampaignOpened?.();
  }, [campaigns, initialCampaignId, loading, onInitialCampaignOpened, openCampaign]);

  const campaignPayload = (status: CampaignStatus = draft.status): CampaignDraft => ({
    ...draft,
    name: draft.name.trim(),
    templateId: draft.templateId || null,
    status,
  });

  const saveCampaign = async (status: CampaignStatus = draft.status): Promise<MarketingCampaign> => {
    const saved = await api.saveCampaign(campaignPayload(status), campaignId || undefined);
    setCampaignId(saved.id);
    setDraft((current) => ({ ...current, status: saved.status }));
    setCampaigns((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
    setMessage("Campaign saved. Nothing has been published.");
    return saved;
  };

  const handleSaveCampaign = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await saveCampaign();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this campaign.");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!draft.projectId || !textConfigured) return;
    setCopyBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api.generateCreativeText({
        projectId: draft.projectId,
        kind: textKind,
        instructions: textInstructions,
      });
      const target = textKinds.find((item) => item.id === textKind)?.target;
      if (!target) throw new Error("The generated content type is unavailable.");
      if (target === "headline") updateDraft("headline", result.content);
      else if (target === "caption") updateDraft("caption", result.content);
      else if (target === "hashtags") updateDraft("hashtags", result.content);
      else if (target === "youtubeHashtags") updateDraft("youtubeHashtags", result.content);
      else if (target === "cta") updateDraft("cta", result.content);
      else if (target === "projectDescription") updateDraft("projectDescription", result.content);
      else if (target === "adCopy") updateDraft("adCopy", result.content);
      else if (target === "seoDescription") updateDraft("seoDescription", result.content);
      else if (target === "youtubeTitle") updateDraft("youtubeTitle", result.content);
      else updateDraft("youtubeDescription", result.content);
      setMessage(`${textKinds.find((item) => item.id === textKind)?.label ?? "Copy"} drafted. Review it before use.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to generate marketing copy.");
    } finally {
      setCopyBusy(false);
    }
  };

  const exportImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !selectedImages.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error("The creative could not be exported.")), "image/png");
      });
      const safeName = (draft.name || project?.name || "thrayee-creative").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const fileName = `${safeName || "thrayee-creative"}${isMultiImage ? `-slide-${slide + 1}` : ""}.png`;
      const saved = await saveCampaign();
      const exportResult = await api.saveCampaignExport(
        saved.id,
        new File([blob], fileName, { type: "image/png" }),
        isMultiImage ? `slide-${slide + 1}` : "main",
        () => undefined,
      );
      const exportedCampaign = { ...saved, status: "exported" as const };
      setDraft((current) => ({ ...current, status: "exported" }));
      setCampaigns((current) => [exportedCampaign, ...current.filter((item) => item.id !== saved.id)]);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`Creative version ${exportResult.versionNumber} saved for human review. Nothing has been published.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to export this creative.");
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = async () => {
    if (!templateName.trim()) return;
    setBusy(true);
    setError("");
    try {
      const saved = await api.createCreativeTemplate({
        name: templateName.trim(),
        format: draft.format,
        layout: draft.layout,
      });
      setTemplates((current) => [saved, ...current]);
      setDraft((current) => ({ ...current, templateId: saved.id }));
      setTemplateName("");
      setMessage("Reusable template saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this template.");
    } finally {
      setBusy(false);
    }
  };

  const deleteTemplate = async () => {
    if (!selectedTemplate || selectedTemplate.builtIn) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteCreativeTemplate(selectedTemplate.id);
      setTemplates((current) => current.filter((template) => template.id !== selectedTemplate.id));
      setDraft((current) => ({ ...current, templateId: null }));
      setMessage("Saved template removed. Existing campaigns are unchanged.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to remove this template.");
    } finally {
      setBusy(false);
    }
  };

  const saveBrand = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!brand) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await api.updateBrandSettings({
        brandName: "Thrayee Studio",
        primaryColor: brand.primaryColor,
        secondaryColor: brand.secondaryColor,
        accentColor: brand.accentColor,
        backgroundColor: brand.backgroundColor,
        fontFamily: brand.fontFamily,
        phone: brand.phone,
        email: brand.email,
        website: brand.website,
        location: brand.location,
        standardCta: brand.standardCta,
      });
      setBrand(updated);
      setMessage("Brand settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save brand settings.");
    } finally {
      setBusy(false);
    }
  };

  const uploadLogo = async (file?: File) => {
    if (!file) return;
    setLogoProgress(0);
    setError("");
    try {
      const updated = await api.uploadBrandLogo(file, setLogoProgress);
      setBrand(updated);
      setMessage("Logo uploaded without changing its source file.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to upload the brand logo.");
    } finally {
      setLogoProgress(null);
    }
  };

  const loadCampaigns = async () => {
    try {
      setCampaigns(await api.listCampaigns());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to refresh campaigns.");
    }
  };

  if (loading) return <div className="loading-state"><LoaderCircle className="spin" size={22} /> Opening Creative Studio…</div>;

  return (
    <section className="creative-page" aria-labelledby="creative-title">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> PHASE 3 · LANDSCAPE STORIES</div>
          <h1 id="creative-title">Creative Studio<span className="heading-period">.</span></h1>
          <p className="page-subtitle">Shape approved project photographs into considered brand stories.</p>
        </div>
        <button className="button button-primary" onClick={startNewCampaign}><Plus size={15} /> New creative</button>
      </div>

      <div className="creative-tabs" role="tablist" aria-label="Creative Studio sections">
        <button role="tab" aria-selected={tab === "editor"} className={tab === "editor" ? "is-active" : ""} onClick={() => setTab("editor")}><Palette size={14} /> Create</button>
        <button role="tab" aria-selected={tab === "campaigns"} className={tab === "campaigns" ? "is-active" : ""} onClick={() => { setTab("campaigns"); void loadCampaigns(); }}><ImagePlus size={14} /> Campaigns <span>{campaigns.length}</span></button>
        <button role="tab" aria-selected={tab === "brand"} className={tab === "brand" ? "is-active" : ""} onClick={() => setTab("brand")}><BadgeCheck size={14} /> Brand settings</button>
      </div>

      {error && <div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}>×</button></div>}
      {message && <div className="success-banner" role="status"><Check size={14} />{message}<button aria-label="Dismiss message" onClick={() => setMessage("")}>×</button></div>}

      {tab === "brand" && brand && (
        <BrandSettingsPanel
          brand={brand}
          busy={busy}
          logoProgress={logoProgress}
          onBrandChange={setBrand}
          onSave={saveBrand}
          onLogoUpload={(file) => void uploadLogo(file)}
        />
      )}

      {tab === "campaigns" && (
        <CampaignLibrary
          campaigns={campaigns}
          onEdit={(campaign) => void openCampaign(campaign)}
          onNew={startNewCampaign}
        />
      )}

      {tab === "editor" && brand && (
        <>
          <div className={`creative-provider-note ${textConfigured ? "is-configured" : ""}`} role="status">
            {textConfigured ? <Sparkles size={15} /> : <AlertCircle size={15} />}
            <span>{textMessage}</span>
          </div>
          {!projects.length ? (
            <div className="list-empty"><h2>Create a landscape project first.</h2><p>Creative campaigns are linked to active project records.</p></div>
          ) : (
            <form className="creative-layout" onSubmit={(event) => void handleSaveCampaign(event)}>
              <div className="creative-controls-column">
                <section className="creative-card">
                  <PanelHeading eyebrow="CAMPAIGN BRIEF" title="Start with the project" />
                  <div className="creative-fields">
                    <label>Campaign name<input value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} maxLength={120} placeholder="e.g. Courtyard transformation" required /></label>
                    <label>Project
                      <select value={draft.projectId} onChange={(event) => {
                        const nextProject = projects.find((item) => item.id === event.target.value);
                        setDraft((current) => ({ ...current, projectId: event.target.value, imageRefs: [], cta: current.cta || brand.standardCta }));
                        if (!nextProject) setImages([]);
                        setSlide(0);
                      }}>
                        {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                    </label>
                    <label>Platform format
                      <select value={draft.format} onChange={(event) => selectFormat(event.target.value as CreativeFormat)}>
                        {formats.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.ratio}</option>)}
                      </select>
                    </label>
                    <label>Reusable template
                      <select value={draft.templateId ?? ""} onChange={(event) => event.target.value ? selectTemplate(event.target.value) : updateDraft("templateId", null)}>
                        <option value="">No template</option>
                        {matchingTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}{template.builtIn ? " · Studio" : " · Saved"}</option>)}
                      </select>
                    </label>
                    <div className="template-save-row">
                      <input aria-label="New template name" value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="Save this layout as…" maxLength={80} />
                      <button type="button" className="button button-secondary" disabled={!templateName.trim() || busy} onClick={() => void saveTemplate()}><Save size={13} /> Save template</button>
                      {selectedTemplate && !selectedTemplate.builtIn && <button type="button" className="icon-button" aria-label="Delete saved template" disabled={busy} onClick={() => void deleteTemplate()}><Trash2 size={14} /></button>}
                    </div>
                    <label>Campaign status
                      <select value={draft.status === "exported" ? "exported" : draft.status} onChange={(event) => updateDraft("status", event.target.value as CampaignStatus)}>
                        <option value="draft">Draft</option><option value="ready">Ready for review</option><option value="exported">Exported</option><option value="archived">Archived</option>
                      </select>
                    </label>
                  </div>
                </section>

                <section className="creative-card">
                  <div className="creative-card-title-row">
                    <PanelHeading eyebrow="PROJECT PHOTOGRAPHY" title="Choose the image" />
                    <span className="approved-default"><BadgeCheck size={13} /> Approved only by default</span>
                  </div>
                  <label className="include-originals"><input type="checkbox" checked={includeOriginals} onChange={(event) => {
                    setIncludeOriginals(event.target.checked);
                    if (!event.target.checked) {
                      setDraft((current) => ({ ...current, imageRefs: current.imageRefs.filter((ref) => ref.sourceType === "approved") }));
                    }
                  }} /> Include original, unapproved project photos</label>
                  <p className="creative-help">{draft.format === "carousel" ? "Choose 2–10 images; export one slide at a time." : draft.format === "before-after" ? "Choose an approved processed image with its unchanged original." : "Choose one approved processed photo for this format."}</p>
                  {images.length ? (
                    <div className="creative-image-picker">
                      {projectImages.map((image) => {
                        const selected = draft.imageRefs.some((ref) => ref.id === image.id && ref.sourceType === image.sourceType);
                        const disabled = draft.format === "before-after" && !image.isApproved;
                        return (
                          <button
                            type="button"
                            key={`${image.sourceType}-${image.id}`}
                            className={`creative-image-option ${selected ? "is-selected" : ""} ${disabled ? "is-disabled" : ""}`}
                            aria-pressed={selected}
                            disabled={disabled}
                            onClick={() => toggleImage(image)}
                          >
                            <img src={image.imageUrl} alt="" />
                            <span className="creative-image-check">{selected ? <Check size={13} /> : null}</span>
                            <strong>{image.name}</strong>
                            <small>{image.isApproved ? "Approved edit" : "Original · not approved"}</small>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="creative-image-empty">
                      <ImagePlus size={20} />
                      <strong>No approved creative photos yet</strong>
                      <span>Approve a processed image in AI Photo Studio, or enable originals above to select an original manually.</span>
                    </div>
                  )}
                  {isMultiImage && selectedImages.length > 1 && <label className="slide-select">Preview slide
                    <select value={slide} onChange={(event) => setSlide(Number(event.target.value))}>
                      {selectedImages.map((image, index) => <option key={image.id} value={index}>Slide {index + 1} · {image.name}</option>)}
                    </select>
                  </label>}
                </section>

                <section className="creative-card">
                  <PanelHeading eyebrow="CONTENT" title="Write the story" />
                  <div className="copy-generator">
                    <div className="copy-generator-heading"><Sparkles size={15} /><strong>AI copy assistant</strong></div>
                    <label>Content type
                      <select value={textKind} onChange={(event) => setTextKind(event.target.value as CreativeTextKind)}>
                        {textKinds.map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
                      </select>
                    </label>
                    <label>Direction (optional)<input value={textInstructions} onChange={(event) => setTextInstructions(event.target.value)} maxLength={1200} placeholder="e.g. Focus on the shaded seating area" /></label>
                    <button type="button" className="button button-secondary" disabled={!textConfigured || copyBusy || !draft.projectId} onClick={() => void handleGenerate()}>
                      {copyBusy ? <LoaderCircle className="spin" size={14} /> : <Sparkles size={14} />}
                      {copyBusy ? "Drafting…" : "Generate draft"}
                    </button>
                    {!textConfigured && <small>Manual writing and saving work without an AI provider.</small>}
                  </div>
                  <label className="creative-textarea-label">Creative headline
                    <textarea value={draft.headline} onChange={(event) => updateDraft("headline", event.target.value)} maxLength={180} rows={2} placeholder="A considered garden for living outdoors" />
                  </label>
                  <label className="creative-textarea-label">Instagram caption
                    <textarea value={draft.caption} onChange={(event) => updateDraft("caption", event.target.value)} maxLength={5000} rows={4} placeholder="Write an authentic project caption…" />
                  </label>
                  <label className="creative-textarea-label">Hashtags
                    <textarea value={draft.hashtags} onChange={(event) => updateDraft("hashtags", event.target.value)} maxLength={2000} rows={2} placeholder="#LandscapeDesign #ThrayeeStudio" />
                  </label>
                  <label className="creative-textarea-label">Call to action
                    <input value={draft.cta} onChange={(event) => updateDraft("cta", event.target.value)} maxLength={300} placeholder={brand.standardCta} />
                  </label>
                  <details className="additional-copy-fields">
                    <summary>YouTube, project, advertising & SEO copy</summary>
                    <label className="creative-textarea-label">YouTube title<input value={draft.youtubeTitle} onChange={(event) => updateDraft("youtubeTitle", event.target.value)} maxLength={120} /></label>
                    <label className="creative-textarea-label">YouTube description<textarea value={draft.youtubeDescription} onChange={(event) => updateDraft("youtubeDescription", event.target.value)} rows={3} maxLength={5000} /></label>
                    <label className="creative-textarea-label">YouTube hashtags<textarea value={draft.youtubeHashtags} onChange={(event) => updateDraft("youtubeHashtags", event.target.value)} rows={2} maxLength={2000} placeholder="#LandscapeDesign #GardenDesign" /></label>
                    <label className="creative-textarea-label">Project description<textarea value={draft.projectDescription} onChange={(event) => updateDraft("projectDescription", event.target.value)} rows={3} maxLength={5000} /></label>
                    <label className="creative-textarea-label">Advertising copy<textarea value={draft.adCopy} onChange={(event) => updateDraft("adCopy", event.target.value)} rows={3} maxLength={5000} /></label>
                    <label className="creative-textarea-label">SEO description<textarea value={draft.seoDescription} onChange={(event) => updateDraft("seoDescription", event.target.value)} rows={3} maxLength={5000} /></label>
                  </details>
                </section>
              </div>

              <div className="creative-preview-column">
                <section className="creative-card creative-preview-card">
                  <div className="creative-card-title-row">
                    <PanelHeading eyebrow="LIVE PREVIEW" title={`${activeFormat?.label ?? "Creative"} · ${activeFormat?.ratio ?? ""}`} />
                    {isMultiImage && selectedImages.length > 0 && <span className="creative-slide-count">{slide + 1} / {selectedImages.length}</span>}
                  </div>
                  {renderError && <p className="creative-render-error" role="alert">{renderError}</p>}
                  <CreativeCanvas
                    canvasRef={canvasRef}
                    format={draft.format}
                    image={activeSlide}
                    brand={brand}
                    headline={draft.headline}
                    cta={draft.cta}
                    layout={draft.layout}
                    onLayoutChange={(layout) => updateDraft("layout", layout)}
                    onRenderError={setRenderError}
                  />
                  <div className="creative-editor-controls">
                    <label>Headline size <output>{draft.layout.headlineSize}px</output>
                      <input type="range" min="28" max="144" value={draft.layout.headlineSize} onChange={(event) => updateDraft("layout", { ...draft.layout, headlineSize: Number(event.target.value) })} />
                    </label>
                    <label>Headline alignment
                      <select value={draft.layout.alignment} onChange={(event) => updateDraft("layout", { ...draft.layout, alignment: event.target.value as CreativeLayout["alignment"] })}>
                        <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                      </select>
                    </label>
                    <label>Overlay strength <output>{Math.round(draft.layout.overlayOpacity * 100)}%</output>
                      <input type="range" min="0" max="0.65" step="0.01" value={draft.layout.overlayOpacity} onChange={(event) => updateDraft("layout", { ...draft.layout, overlayOpacity: Number(event.target.value) })} />
                    </label>
                    <small>Drag on the preview to reposition the headline. The selected photograph and uploaded logo are not modified.</small>
                  </div>
                  {selectedImages.length > 0 && <button type="button" className="button button-primary creative-export" disabled={busy} onClick={() => void exportImage()}>
                    {busy ? <LoaderCircle className="spin" size={15} /> : <Download size={15} />}
                    {busy ? "Working…" : "Export PNG"}
                  </button>}
                  <div className="creative-no-publish"><AlertCircle size={13} /> Export is manual; this studio never publishes automatically.</div>
                </section>
                <div className="creative-editor-actions">
                  <button type="button" className="button button-secondary" disabled={busy} onClick={() => void handleSaveCampaign()}><Save size={14} /> Save campaign</button>
                  <span>{campaignId ? `Editing ${campaignId.slice(0, 8)}` : "New campaign draft"}</span>
                </div>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}

function PanelHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return <div className="creative-panel-heading"><span>{eyebrow}</span><strong>{title}</strong></div>;
}

function BrandSettingsPanel({
  brand,
  busy,
  logoProgress,
  onBrandChange,
  onSave,
  onLogoUpload,
}: {
  brand: BrandSettings;
  busy: boolean;
  logoProgress: number | null;
  onBrandChange: (brand: BrandSettings) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onLogoUpload: (file?: File) => void;
}) {
  const change = <K extends keyof BrandSettings>(key: K, value: BrandSettings[K]) =>
    onBrandChange({ ...brand, [key]: value });
  return (
    <div className="brand-settings-layout">
      <form className="creative-card brand-settings-form" onSubmit={onSave}>
        <PanelHeading eyebrow="BRAND IDENTITY" title="Thrayee Studio" />
        <label>Brand name<input value="Thrayee Studio" readOnly aria-readonly="true" /></label>
        <p className="creative-help">Brand name is fixed to the official identity and is never generated.</p>
        <div className="brand-color-grid">
          <ColorControl label="Primary green" value={brand.primaryColor} onChange={(value) => change("primaryColor", value)} />
          <ColorControl label="Secondary" value={brand.secondaryColor} onChange={(value) => change("secondaryColor", value)} />
          <ColorControl label="Accent" value={brand.accentColor} onChange={(value) => change("accentColor", value)} />
          <ColorControl label="Warm background" value={brand.backgroundColor} onChange={(value) => change("backgroundColor", value)} />
        </div>
        <label>Typography preference
          <select value={brand.fontFamily} onChange={(event) => change("fontFamily", event.target.value as BrandSettings["fontFamily"])}>
            <option>Manrope</option><option>DM Sans</option><option>Georgia</option><option>Playfair Display</option>
          </select>
        </label>
        <label>Standard CTA<input value={brand.standardCta} onChange={(event) => change("standardCta", event.target.value)} maxLength={160} required /></label>
        <div className="brand-contact-grid">
          <label>Phone<input value={brand.phone} onChange={(event) => change("phone", event.target.value)} maxLength={40} required /></label>
          <label>Email<input type="email" value={brand.email} onChange={(event) => change("email", event.target.value)} maxLength={254} required /></label>
          <label>Website<input type="url" value={brand.website} onChange={(event) => change("website", event.target.value)} maxLength={300} required /></label>
          <label>Location<input value={brand.location} onChange={(event) => change("location", event.target.value)} maxLength={120} required /></label>
        </div>
        <p className="creative-help">Official defaults are provided exactly as supplied. Any changes are user-entered; generated content will not invent contact details.</p>
        <div className="settings-form-actions"><button className="button button-primary" type="submit" disabled={busy}><Save size={14} /> Save brand settings</button></div>
      </form>
      <aside className="creative-card brand-logo-card">
        <PanelHeading eyebrow="OFFICIAL MARK" title="Studio logo" />
        <div className="brand-logo-preview">
          {brand.logoUrl ? <img src={`${brand.logoUrl}?v=${encodeURIComponent(brand.updatedAt)}`} alt="Uploaded Thrayee Studio logo" /> : <div><Upload size={23} /><span>No official logo uploaded</span></div>}
        </div>
        <label className="button button-secondary brand-logo-upload">
          <Upload size={14} /> {logoProgress !== null ? `Uploading ${logoProgress}%` : "Upload logo"}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
            onLogoUpload(event.target.files?.[0]);
            event.currentTarget.value = "";
          }} />
        </label>
        <small>PNG, JPEG or WebP up to 5 MB. The source logo is stored and rendered without editing.</small>
      </aside>
    </div>
  );
}

function ColorControl({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="creative-color-control">{label}<span><input type="color" value={value} onChange={(event) => onChange(event.target.value)} /><code>{value}</code></span></label>;
}

function CampaignLibrary({
  campaigns,
  onEdit,
  onNew,
}: {
  campaigns: MarketingCampaign[];
  onEdit: (campaign: MarketingCampaign) => void;
  onNew: () => void;
}) {
  return (
    <section className="campaign-library" aria-label="Saved marketing campaigns">
      <div className="campaign-library-heading"><div><strong>Campaign drafts</strong><span>Saved creative work · no publishing connection</span></div><button className="button button-primary" onClick={onNew}><Plus size={14} /> New campaign</button></div>
      {campaigns.length ? campaigns.map((campaign) => (
        <article className="campaign-library-row" key={campaign.id}>
          <div className="campaign-row-mark"><Palette size={17} /></div>
          <div className="campaign-row-copy"><strong>{campaign.name}</strong><span>{campaign.projectName} · {formats.find((item) => item.id === campaign.format)?.label ?? campaign.format}</span></div>
          <span className={`campaign-status status-${campaign.status}`}>{campaign.status}</span>
          <button className="button button-secondary" onClick={() => onEdit(campaign)}>Open</button>
        </article>
      )) : <div className="creative-image-empty"><Palette size={20} /><strong>No campaigns saved</strong><span>Create a campaign draft to keep copy and creative settings together.</span></div>}
    </section>
  );
}

function CreativeCanvas({
  canvasRef,
  format,
  image,
  brand,
  headline,
  cta,
  layout,
  onLayoutChange,
  onRenderError,
}: {
  canvasRef: RefObject<HTMLCanvasElement>;
  format: CreativeFormat;
  image?: CreativeImage;
  brand: BrandSettings;
  headline: string;
  cta: string;
  layout: CreativeLayout;
  onLayoutChange: (layout: CreativeLayout) => void;
  onRenderError: (message: string) => void;
}) {
  const dragging = useRef(false);
  const dimensions = canvasDimensions[format];
  const logoUrl = brand.logoUrl ? `${brand.logoUrl}?v=${encodeURIComponent(brand.updatedAt)}` : "";
  const photoUrl = image?.imageUrl ?? "";
  const originalUrl = image?.originalUrl ?? "";
  const [assets, setAssets] = useState<{ photo: HTMLImageElement | null; original: HTMLImageElement | null; logo: HTMLImageElement | null }>({
    photo: null,
    original: null,
    logo: null,
  });

  useEffect(() => {
    let active = true;
    setAssets({ photo: null, original: null, logo: null });
    const loadAssets = async () => {
      try {
        const [photo, original, logo] = await Promise.all([
          photoUrl ? loadImage(photoUrl) : Promise.resolve(null),
          photoUrl && format === "before-after" ? loadImage(originalUrl) : Promise.resolve(null),
          logoUrl ? loadImage(logoUrl) : Promise.resolve(null),
        ]);
        if (active) setAssets({ photo, original, logo });
      } catch (reason) {
        if (active) onRenderError(reason instanceof Error ? reason.message : "A preview asset could not be loaded.");
      }
    };
    void loadAssets();
    return () => { active = false; };
  }, [photoUrl, originalUrl, format, logoUrl, onRenderError]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    context.fillStyle = brand.backgroundColor;
    context.fillRect(0, 0, dimensions.width, dimensions.height);
    const marginX = dimensions.width * 0.055;
    const photoTop = dimensions.height * 0.055;
    const photoHeight = dimensions.height * (format === "youtube-thumbnail" ? 0.79 : 0.66);
    const photoWidth = dimensions.width - marginX * 2;
    if (format === "before-after" && assets.photo && assets.original) {
      const gap = dimensions.width * 0.012;
      const halfWidth = (photoWidth - gap) / 2;
      drawContained(context, assets.original, marginX, photoTop, halfWidth, photoHeight);
      drawContained(context, assets.photo, marginX + halfWidth + gap, photoTop, halfWidth, photoHeight);
      context.fillStyle = "#ffffff";
      context.font = `600 ${Math.max(14, dimensions.width * 0.018)}px "DM Sans"`;
      context.textAlign = "left";
      context.fillText("BEFORE", marginX + 10, photoTop + 26);
      context.fillText("AFTER", marginX + halfWidth + gap + 10, photoTop + 26);
    } else if (assets.photo) {
      drawContained(context, assets.photo, marginX, photoTop, photoWidth, photoHeight);
    } else {
      context.fillStyle = brand.secondaryColor;
      context.fillRect(marginX, photoTop, photoWidth, photoHeight);
      context.fillStyle = brand.primaryColor;
      context.font = `500 ${Math.max(20, dimensions.width * 0.035)}px "${brand.fontFamily}"`;
      context.textAlign = "center";
      context.fillText("Select a project photograph", dimensions.width / 2, photoTop + photoHeight / 2);
    }
    const gradient = context.createLinearGradient(0, dimensions.height * 0.56, 0, dimensions.height);
    gradient.addColorStop(0, `${brand.backgroundColor}00`);
    gradient.addColorStop(0.3, `${brand.backgroundColor}ee`);
    gradient.addColorStop(1, brand.backgroundColor);
    context.fillStyle = gradient;
    context.fillRect(0, dimensions.height * 0.56, dimensions.width, dimensions.height * 0.44);
    if (layout.overlayOpacity > 0) {
      context.fillStyle = hexWithAlpha(brand.primaryColor, layout.overlayOpacity);
      context.fillRect(marginX, photoTop, photoWidth, photoHeight);
    }

    const alignmentX = dimensions.width * layout.headlineX;
    context.textAlign = layout.alignment;
    context.textBaseline = "top";
    context.fillStyle = brand.primaryColor;
    context.font = `600 ${layout.headlineSize}px "${brand.fontFamily}"`;
    const maxWidth = dimensions.width * 0.82;
    const headlineLines = wrapText(context, headline || "A landscape shaped around living", maxWidth);
    const maxLines = format === "youtube-thumbnail" ? 2 : 3;
    headlineLines.slice(0, maxLines).forEach((line, index) => {
      context.fillText(line, alignmentX, dimensions.height * layout.headlineY + index * layout.headlineSize * 1.14, maxWidth);
    });

    const ctaY = Math.min(dimensions.height - 155, dimensions.height * layout.headlineY + layout.headlineSize * (Math.min(headlineLines.length, maxLines) * 1.14 + 0.9));
    context.textAlign = "left";
    if (cta) {
      context.fillStyle = brand.accentColor;
      context.font = `600 ${Math.max(20, layout.headlineSize * 0.34)}px "${brand.fontFamily}"`;
      context.fillText(cta.slice(0, 80), alignmentX, ctaY, maxWidth);
    }
    context.fillStyle = brand.primaryColor;
    context.font = `700 ${Math.max(21, dimensions.width * 0.026)}px "${brand.fontFamily}"`;
    context.fillText("Thrayee Studio", marginX, dimensions.height - 105);
    context.font = `400 ${Math.max(13, dimensions.width * 0.014)}px "DM Sans"`;
    context.fillStyle = brand.primaryColor;
    context.fillText(`${brand.location}  ·  ${brand.website.replace(/^https?:\/\//, "")}`, marginX, dimensions.height - 70);
    context.fillText(`${brand.phone}  ·  ${brand.email}`, marginX, dimensions.height - 42);
    if (assets.logo) drawContained(context, assets.logo, dimensions.width - marginX - 150, dimensions.height - 132, 135, 80);
    onRenderError("");
  }, [
    assets, brand, canvasRef, cta, dimensions.height, dimensions.width, format, headline, layout, onRenderError,
  ]);

  const moveHeadline = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0.05, Math.min(0.95, (event.clientX - bounds.left) / bounds.width));
    const y = Math.max(0.38, Math.min(0.94, (event.clientY - bounds.top) / bounds.height));
    onLayoutChange({ ...layout, headlineX: x, headlineY: y });
  };

  return (
    <div className={`creative-canvas-wrap format-${format}`}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`${formats.find((item) => item.id === format)?.label ?? "Social media creative"} preview for ${image?.name ?? "selected project image"}`}
        onPointerDown={(event) => { dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); moveHeadline(event); }}
        onPointerMove={(event) => { if (dragging.current) moveHeadline(event); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
      />
    </div>
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("A creative image or logo could not be loaded."));
    image.src = src;
  });
}

function drawContained(context: CanvasRenderingContext2D, image: CanvasImageSource & { width: number; height: number }, x: number, y: number, width: number, height: number) {
  const scale = Math.min(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function hexWithAlpha(hex: string, opacity: number): string {
  const channels = hex.match(/[a-f\d]{2}/gi);
  if (!channels || channels.length !== 3) return `rgba(53,90,67,${opacity})`;
  return `rgba(${channels.map((channel) => Number.parseInt(channel, 16)).join(",")},${opacity})`;
}
