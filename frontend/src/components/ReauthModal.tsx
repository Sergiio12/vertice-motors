import React, { useEffect, useRef, useState } from "react";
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
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setError("");
      setUseBackupCode(false);
      window.setTimeout(() => {
        passwordInputRef.current?.focus();
      }, 0);
    } else {
      document.body.style.overflow = "";
      if (previousFocusRef.current) {
        const prev = previousFocusRef.current;
        previousFocusRef.current = null;
        prev.focus?.();
      }
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await apiRequest("/api/v1/auth/reauthenticate/", {
        method: "POST",
        body: { password, code: code.trim() },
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
      className="vm-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        backgroundColor: "rgba(4, 7, 5, 0.88)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <div
        ref={dialogRef}
        className="vm-panel vm-modal-dialog"
        style={{
          width: "100%",
          maxWidth: "460px",
          background: "var(--vm-bg-elevated, #141E18)",
          border: "1px solid var(--vm-border-strong, var(--vm-border-subtle))",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.72)",
        }}
      >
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
              ref={passwordInputRef}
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
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <label htmlFor="reauth-totp" className="vm-label" style={{ marginBottom: 0 }}>
                  {useBackupCode ? "Código de respaldo de un solo uso" : "Código MFA de 6 dígitos (TOTP)"}
                </label>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost vm-btn-sm"
                  style={{ minHeight: "26px", padding: "2px 8px", fontSize: "0.76rem" }}
                  onClick={() => {
                    setUseBackupCode((prev) => !prev);
                    setCode("");
                  }}
                >
                  {useBackupCode ? "Usar código de 6 dígitos" : "Usar código de respaldo"}
                </button>
              </div>
              {useBackupCode ? (
                <input
                  id="reauth-totp"
                  type="text"
                  maxLength={20}
                  required
                  className="vm-input vm-mono"
                  placeholder="ABCD-EFGH-JKLM"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              ) : (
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
              )}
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
