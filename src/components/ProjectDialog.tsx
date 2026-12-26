import { useState, type FormEvent } from "react";
import { Check, Leaf, LoaderCircle, Plus, X } from "lucide-react";
import type { Project } from "../../server/types";
import type { ProjectInput } from "../api";
import { projectCategories, projectStatuses } from "../project-options";

interface ProjectDialogProps {
  project: Project | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (values: ProjectInput) => Promise<void>;
}

export default function ProjectDialog({ project, saving, onClose, onSubmit }: ProjectDialogProps) {
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const categoryValue = String(form.get("category") ?? "");
    const statusValue = String(form.get("status") ?? "");
    const values: ProjectInput = {
      name: String(form.get("name") ?? ""),
      clientName: String(form.get("clientName") ?? ""),
      location: String(form.get("location") ?? ""),
      category: projectCategories.find((item) => item.value === categoryValue)?.value ?? "other",
      status: projectStatuses.find((item) => item.value === statusValue)?.value ?? "planning",
      description: String(form.get("description") ?? ""),
    };
    try {
      await onSubmit(values);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save the project.");
    }
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="project-dialog project-dialog-wide" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div className="dialog-top">
          <span className="dialog-mark"><Leaf size={18} /></span>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose} disabled={saving}><X size={18} /></button>
        </div>
        <div className="dialog-copy">
          <div className="eyebrow">{project ? "PROJECT DETAILS" : "A NEW LANDSCAPE"}</div>
          <h2 id="dialog-title">{project ? "Make it yours." : "Give it a name."}</h2>
          <p>{project ? "Keep the details up to date as the project grows." : "Start with the place. Add its photographs whenever you’re ready."}</p>
        </div>
        <form className="project-form project-form-grid" onSubmit={submit}>
          <label>Project name<input autoFocus name="name" required maxLength={120} placeholder="e.g. Jubilee Hills Residence" defaultValue={project?.name ?? ""} /></label>
          <label>Client name <span className="optional-label">OPTIONAL</span><input name="clientName" maxLength={120} placeholder="Client or family" defaultValue={project?.clientName ?? ""} /></label>
          <label>Location<input name="location" required maxLength={160} placeholder="Hyderabad, India" defaultValue={project?.location ?? "Hyderabad, India"} /></label>
          <label>Project category<select name="category" defaultValue={project?.category ?? "other"}>{projectCategories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label>Project status<select name="status" defaultValue={project?.status ?? "planning"}>{projectStatuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="form-full-row">Description <span className="optional-label">OPTIONAL</span><textarea name="description" maxLength={2000} rows={3} placeholder="A little context about this landscape…" defaultValue={project?.description ?? ""} /></label>
          {error && <div className="form-error form-full-row" role="alert">{error}</div>}
          <div className="dialog-actions form-full-row"><button type="button" className="button button-quiet" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : project ? <Check size={16} /> : <Plus size={16} />}{saving ? "Saving…" : project ? "Save changes" : "Create project"}</button></div>
        </form>
      </section>
    </div>
  );
}
