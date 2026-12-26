import { useState, type FormEvent } from "react";
import { ArrowRight, Leaf, LoaderCircle, LockKeyhole } from "lucide-react";
import { api } from "../api";
import type { AuthUser } from "../../server/types";

interface AuthScreenProps {
  setupRequired: boolean;
  setupEnabled: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

export default function AuthScreen({ setupRequired, setupEnabled, onAuthenticated }: AuthScreenProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const result = setupRequired
        ? await api.setup({
          setupToken: String(form.get("setupToken") ?? ""),
          email: String(form.get("email") ?? ""),
          displayName: String(form.get("displayName") ?? ""),
          password: String(form.get("password") ?? ""),
        })
        : await api.login({
          email: String(form.get("email") ?? ""),
          password: String(form.get("password") ?? ""),
        });
      onAuthenticated(result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to authenticate. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <div className="auth-brand">
          <span className="brand-mark"><Leaf size={19} /></span>
          <span className="brand-name">thrayee<span>studio</span></span>
        </div>
        <div className="auth-visual">
          <div className="auth-orbit auth-orbit-one" />
          <div className="auth-orbit auth-orbit-two" />
          <div className="auth-hill auth-hill-back" />
          <div className="auth-hill auth-hill-front" />
          <Leaf className="auth-leaf" size={43} strokeWidth={1.1} />
        </div>
        <div className="auth-brand-copy">
          <span>THRAYEE STUDIO · HYDERABAD</span>
          <h1>Thoughtfully<br />rooted in place.</h1>
          <p>A considered workspace for the landscapes you bring to life.</p>
        </div>
        <div className="auth-brand-footer">DESIGN WITH THE LAND, NOT AGAINST IT.</div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form-wrap">
          <div className="auth-form-icon"><LockKeyhole size={18} /></div>
          <div className="eyebrow">{setupRequired ? "FIRST-TIME SETUP" : "PRIVATE WORKSPACE"}</div>
          <h2>{setupRequired ? "Create your account." : "Welcome back."}</h2>
          <p className="auth-intro">{setupRequired
            ? "Set up the studio administrator account to get started."
            : "Sign in to continue to your landscape workspace."}</p>

          {setupRequired && !setupEnabled ? (
            <div className="auth-config-warning" role="alert">
              <strong>Administrator setup is disabled.</strong>
              <span>Set a private, random SETUP_TOKEN of at least 32 characters in the server environment, then restart the app. Do not share that token.</span>
            </div>
          ) : (
            <form className="auth-form" onSubmit={submit}>
              {setupRequired && (
                <>
                  <label>Setup token<input name="setupToken" type="password" autoComplete="off" required minLength={32} /></label>
                  <label>Your name<input name="displayName" autoComplete="name" required maxLength={100} /></label>
                </>
              )}
              <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
              <label>Password<input name="password" type="password" autoComplete={setupRequired ? "new-password" : "current-password"} required minLength={setupRequired ? 12 : 1} maxLength={128} /></label>
              {setupRequired && <span className="field-note">Use at least 12 characters. Passwords are stored as salted scrypt hashes.</span>}
              {error && <div className="form-error" role="alert">{error}</div>}
              <button className="button button-primary auth-submit" type="submit" disabled={busy}>
                {busy ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />}
                {busy ? "Please wait…" : setupRequired ? "Create administrator" : "Sign in"}
              </button>
            </form>
          )}
          <div className="auth-privacy"><LockKeyhole size={13} /><span>Private to your studio. Your project originals remain unchanged.</span></div>
        </div>
      </section>
    </main>
  );
}
