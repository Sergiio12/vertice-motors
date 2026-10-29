import React, { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { useAuth } from "../context/AuthContext";

interface ReauthModalProps {
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
  reason?: string;
}

export const ReauthModal: React.FC<ReauthModalProps> = ({ open, onClose, onVerified, reason }) => {
  const { user, refreshSession } = useAuth();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await apiRequest("/api/v1/auth/reauthenticate/", {
        method: "POST",
        body: { password, code },
      });
      await refreshSession();
      setPassword("");
      setCode("");
      onVerified();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No fue posible verificar su identidad.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reauth-dialog-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        backgroundColor: "rgba(5, 8, 6, 0.78)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <div className="vm-panel" style={{ width: "100%", maxWidth: "460px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
          <ShieldAlert size={22} style={{ color: "var(--vm-accent-ink)" }} aria-hidden="true" />
          <h2 id="reauth-dialog-title" style={{ margin: 0, fontSize: "1.25rem" }}>
            Confirmación de seguridad
          </h2>
        </div>

        <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
          {reason || "Esta operación privilegiada exige verificar nuevamente su contraseña y código MFA."}
        </p>

        {error && (
          <div className="vm-alert vm-alert-error" role="alert" style={{ marginBottom: "16px" }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: "16px" }}>
          <div className="vm-field">
            <label htmlFor="reauth-password" className="vm-label">
              Contraseña actual
            </label>
            <input
              id="reauth-password"
              type="password"
              required
              autoComplete="current-password"
              className="vm-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {user?.requires_mfa && user.mfa_enabled && (
            <div className="vm-field">
              <label htmlFor="reauth-totp" className="vm-label">
                Código MFA de 6 dígitos (TOTP)
              </label>
              <input
                id="reauth-totp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                className="vm-input vm-mono"
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px" }}>
            <button type="button" onClick={onClose} className="vm-btn vm-btn-ghost">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
              {submitting ? "Verificando..." : "Confirmar identidad"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
