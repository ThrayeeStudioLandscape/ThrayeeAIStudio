import { useState, type FormEvent } from "react";
import { Check, KeyRound, LoaderCircle, Save, ShieldCheck, UserRound } from "lucide-react";
import { api } from "../api";
import type { AuthUser } from "../../server/types";

export default function SettingsPage({ user, onUserUpdated }: { user: AuthUser; onUserUpdated: (user: AuthUser) => void }) {
  const [profileBusy, setProfileBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileMessage, setProfileMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProfileBusy(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const result = await api.updateProfile({
        displayName: String(form.get("displayName") ?? ""),
        email: String(form.get("email") ?? ""),
      });
      onUserUpdated(result.user);
      setProfileMessage("Your profile has been updated.");
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : "Unable to update your profile.");
    } finally {
      setProfileBusy(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const nextPassword = String(form.get("newPassword") ?? "");
    if (nextPassword !== String(form.get("confirmPassword") ?? "")) {
      setPasswordError("The new passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    setPasswordError("");
    setPasswordMessage("");
    try {
      await api.changePassword({
        currentPassword: String(form.get("currentPassword") ?? ""),
        newPassword: nextPassword,
      });
      formElement.reset();
      setPasswordMessage("Password updated. Other active sessions were signed out.");
    } catch (reason) {
      setPasswordError(reason instanceof Error ? reason.message : "Unable to update your password.");
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <section aria-labelledby="settings-title">
      <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR ACCOUNT</div><h1 id="settings-title">Settings<span className="heading-period">.</span></h1><p className="page-subtitle">A few details that make this workspace yours.</p></div></div>
      <div className="settings-layout">
        <div className="settings-main">
          <section className="settings-card">
            <div className="settings-card-heading"><span className="settings-card-icon"><UserRound size={17} /></span><div><h2>Profile</h2><p>Update your account name and email address.</p></div></div>
            <form className="settings-form" onSubmit={saveProfile}>
              <label>Display name<input name="displayName" required maxLength={100} defaultValue={user.displayName} /></label>
              <label>Email address<input name="email" type="email" required maxLength={254} defaultValue={user.email} /></label>
              {profileError && <div className="form-error" role="alert">{profileError}</div>}
              {profileMessage && <div className="form-success" role="status"><Check size={14} />{profileMessage}</div>}
              <div className="settings-form-actions"><button className="button button-primary" type="submit" disabled={profileBusy}>{profileBusy ? <LoaderCircle className="spin" size={15} /> : <Save size={15} />}{profileBusy ? "Saving…" : "Save profile"}</button></div>
            </form>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading"><span className="settings-card-icon"><KeyRound size={17} /></span><div><h2>Change password</h2><p>Use at least 12 characters. You’ll stay signed in on this device.</p></div></div>
            <form className="settings-form" onSubmit={changePassword}>
              <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} /></label>
              <label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={12} required maxLength={128} /></label>
              <label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} required maxLength={128} /></label>
              {passwordError && <div className="form-error" role="alert">{passwordError}</div>}
              {passwordMessage && <div className="form-success" role="status"><Check size={14} />{passwordMessage}</div>}
              <div className="settings-form-actions"><button className="button button-secondary" type="submit" disabled={passwordBusy}>{passwordBusy ? <LoaderCircle className="spin" size={15} /> : <KeyRound size={15} />}{passwordBusy ? "Updating…" : "Update password"}</button></div>
            </form>
          </section>
        </div>
        <aside className="security-card"><span><ShieldCheck size={19} /></span><strong>Private by design</strong><p>Sign-in uses an HTTP-only session cookie. Passwords are salted and hashed on the server; session tokens are never stored in the browser’s local storage.</p><small>Account role · {user.role}</small></aside>
      </div>
    </section>
  );
}
