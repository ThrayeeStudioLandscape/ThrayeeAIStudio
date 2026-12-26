import { ArrowLeft, Leaf, Sparkles } from "lucide-react";
import type { StudioSection } from "../components/StudioShell";

const details: Partial<Record<StudioSection, { eyebrow: string; title: string; description: string; note: string }>> = {
  "ai-photo": {
    eyebrow: "PHASE 2 · PHOTO ENHANCEMENT",
    title: "Keep the landscape true.",
    description: "Photo cleaning and enhancement will work on separate copies. Your project’s architecture, planting, geometry, paving, boundaries, and water features will remain untouched.",
    note: "No AI provider or image-processing service is configured yet.",
  },
  creative: {
    eyebrow: "PHASE 3 · MARKETING CONTENT",
    title: "Tell the story, beautifully.",
    description: "Creative layouts and captions will be generated from your approved project media and brand details.",
    note: "Creative generation is not connected yet.",
  },
  video: {
    eyebrow: "PHASE 4 · VIDEO",
    title: "A closer look at the garden.",
    description: "Video editing and image-to-video workflows are planned for a later phase.",
    note: "Video uploads and generation are not enabled in this phase.",
  },
  approvals: {
    eyebrow: "PHASE 5 · HUMAN REVIEW",
    title: "People stay in the loop.",
    description: "A review and approval center will let your team check every creative before export.",
    note: "There are no approval actions in this build.",
  },
};

export default function ComingSoonPage({ section, onBack }: { section: StudioSection; onBack: () => void }) {
  const content = details[section];
  if (!content) return null;
  return (
    <section className="coming-page">
      <button className="back-link" onClick={onBack}><ArrowLeft size={15} /> Back to dashboard</button>
      <div className="coming-art"><span className="coming-art-ring" /><Leaf size={35} strokeWidth={1.2} /><Sparkles className="coming-sparkle" size={17} /></div>
      <div className="eyebrow"><span className="eyebrow-dot" />{content.eyebrow}</div>
      <h1>{content.title}<span className="heading-period">.</span></h1>
      <p className="coming-description">{content.description}</p>
      <div className="coming-status"><span className="coming-status-dot" />{content.note}</div>
    </section>
  );
}
