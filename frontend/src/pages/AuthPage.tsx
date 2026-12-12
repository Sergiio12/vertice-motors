import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bell, CalendarCheck2, Check, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError, setCsrfToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { ResponsiveImage } from "../components/ResponsiveImage";
import { usePlatform } from "../context/PlatformContext";

type AuthMode = "login" | "register" | "recover" | "reset_confirm" | "mfa";

function resolveSafeNextPath(rawNext: string | null, fallback = "/mi-cuenta"): string {
  if (!rawNext) return fallback;
  const trimmed = rawNext.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
    return trimmed;
  }
  return fallback;
}

export const AuthPage: React.FC = () => {
  const { refreshSession } = useAuth();
  const { config, isFeatureEnabled } = usePlatform();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = resolveSafeNextPath(searchParams.get("next"), "/mi-cuenta");
  const initialResetToken = (searchParams.get("reset_token") ?? "").trim();

  const [mode, setMode] = useState<AuthMode>(() =>
    initialResetToken ? "reset_confirm" : "login"
  );
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Login / MFA / Reset
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [mfaManualKey, setMfaManualKey] = useState("");
  const [mfaSetupRequired, setMfaSetupRequired] = useState(false);

  // Registro
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);

  const formsCfg = config.sections.forms_workflows;

  useEffect(() => {
    const modeTitle =
      mode === "register"
        ? "Crear cuenta"
        : mode === "mfa"
          ? "Verificación en dos pasos"
          : mode === "recover" || mode === "reset_confirm"
            ? "Recuperar contraseña"
            : "Acceso";
    document.title = `${modeTitle} — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
  }, [mode, config.sections.visual_identity.brand_name]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        authenticated: boolean;
        mfaRequired?: boolean;
        mfaSetupRequired?: boolean;
        manualEntryKey?: string;
        csrfToken?: string;
      }>("/api/v1/auth/login/", {
        method: "POST",
        body: { email, password },
      });

      if (res.csrfToken) setCsrfToken(res.csrfToken);

      if (res.mfaRequired) {
        setMfaManualKey(res.manualEntryKey ?? "");
        setMfaSetupRequired(Boolean(res.mfaSetupRequired));
        setMode("mfa");
        return;
      }

      await refreshSession();
      navigate(nextPath);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Error al iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{ csrfToken?: string; user?: { role_slug?: string } }>(
        "/api/v1/auth/mfa/verify/",
        {
          method: "POST",
          body: useBackupCode ? { backup_code: mfaCode } : { code: mfaCode },
        }
      );
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      await refreshSession();
      navigate(nextPath !== "/mi-cuenta" || res.user?.role_slug !== "admin" ? nextPath : "/panel-admin");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Código de verificación inválido.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{ csrfToken?: string }>("/api/v1/auth/register/", {
        method: "POST",
        body: {
          email,
          password,
          full_name: fullName,
          phone,
          city,
          accept_terms: acceptTerms,
        },
      });
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      await refreshSession();
      navigate(nextPath);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No fue posible completar el registro.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/v1/auth/password-reset/request/", {
        method: "POST",
        body: { email },
      });
      setInfoMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "No se pudo solicitar la recuperación.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/v1/auth/password-reset/confirm/", {
        method: "POST",
        body: { token: resetToken.trim(), new_password: newPassword },
      });
      setInfoMessage(res.message || "Contraseña actualizada correctamente.");
      setNewPassword("");
      setResetToken("");
      setMode("login");
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : "No se pudo restablecer la contraseña con el código indicado."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="vm-container vm-page-shell">
      <div className="vm-auth-layout">
        {/* Tarjeta interactiva de acceso, registro y MFA (primera en DOM y foco para ergonomía móvil inmediata) */}
        <div className="vm-panel" style={{ padding: "clamp(18px, 3vw, 32px)", border: "1px solid var(--vm-border-strong)" }}>
          {mode !== "mfa" && (
            <div
              data-testid="vm-auth-mode-tabs"
              role="group"
              aria-label="Modo de acceso"
              style={{
                display: "flex",
                gap: "6px",
                padding: "5px",
                borderRadius: "var(--vm-radius-md)",
                backgroundColor: "var(--vm-bg-primary)",
                border: "1px solid var(--vm-border-subtle)",
                marginBottom: "var(--vm-space-5)",
              }}
            >
              <button
                type="button"
                aria-pressed={mode === "login"}
                className={`vm-btn vm-btn-sm ${mode === "login" ? "vm-btn-primary" : "vm-btn-ghost"}`}
                onClick={() => {
                  setMode("login");
                  setError("");
                  setInfoMessage("");
                }}
                style={{ flex: 1 }}
              >
                Iniciar sesión
              </button>
              {isFeatureEnabled("user_registration") && (
                <button
                  type="button"
                  aria-pressed={mode === "register"}
                  className={`vm-btn vm-btn-sm ${mode === "register" ? "vm-btn-primary" : "vm-btn-ghost"}`}
                  onClick={() => {
                    setMode("register");
                    setError("");
                    setInfoMessage("");
                  }}
                  style={{ flex: 1 }}
                >
                  Crear cuenta
                </button>
              )}
            </div>
          )}

          {error && (
            <div role="alert" className="vm-alert vm-alert-error" style={{ marginBottom: "16px" }}>
              {error}
            </div>
          )}
          {infoMessage && (
            <div role="status" className="vm-alert vm-alert-success" style={{ marginBottom: "16px" }}>
              {infoMessage}
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="vm-surface-enter" style={{ display: "grid", gap: "16px" }}>
              <h1 style={{ fontSize: "1.6rem", marginBottom: "2px" }}>Acceso a su cuenta</h1>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", marginBottom: "2px" }}>
                Gestiona tus favoritos, citas, anuncios publicados o administración autorizada.
              </p>

              <div className="vm-field">
                <label htmlFor="login-email" className="vm-label">
                  Correo electrónico
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="nombre@ejemplo.es"
                  className="vm-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="login-password" className="vm-label">
                  Contraseña
                </label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    placeholder="Introduce tu contraseña"
                    className="vm-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
                {submitting ? "Comprobando credenciales..." : "Entrar"}
              </button>

              <button
                type="button"
                onClick={() => setMode("recover")}
                className="vm-btn vm-btn-ghost vm-btn-sm"
              >
                Recuperar contraseña
              </button>
            </form>
          )}

          {mode === "mfa" && (
            <form onSubmit={handleVerifyMfa} className="vm-surface-enter" style={{ display: "grid", gap: "16px" }}>
              <h1 style={{ fontSize: "1.5rem", marginBottom: "4px" }}>Verificación en dos pasos</h1>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                {mfaSetupRequired
                  ? "Registre esta clave en Microsoft Authenticator u otra aplicación TOTP y confirme el código de 6 dígitos."
                  : "Introduzca el código temporal de 6 dígitos de su aplicación autenticadora."}
              </p>

              {mfaManualKey && (
                <div className="vm-alert">
                  <strong>Clave de configuración TOTP:</strong>{" "}
                  <code className="vm-mono">{mfaManualKey}</code>
                </div>
              )}

              <div className="vm-field">
                <label htmlFor="mfa-code" className="vm-label">
                  Código de 6 dígitos
                </label>
                <input
                  id="mfa-code"
                  type="text"
                  inputMode={useBackupCode ? "text" : "numeric"}
                  maxLength={useBackupCode ? 16 : 6}
                  required
                  className="vm-input vm-mono"
                  placeholder={useBackupCode ? "XXXX-XXXX-XXXX" : "000000"}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                />
              </div>

              <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
                {submitting ? "Verificando..." : "Confirmar código"}
              </button>

              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => {
                  setUseBackupCode((v) => !v);
                  setMfaCode("");
                }}
              >
                {useBackupCode
                  ? "Usar código temporal de 6 dígitos (TOTP)"
                  : "Usar código de respaldo de emergencia"}
              </button>
            </form>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegister} className="vm-surface-enter" style={{ display: "grid", gap: "14px" }}>
              <h1 style={{ fontSize: "1.6rem", marginBottom: "4px" }}>Crear cuenta en VÉRTICE Motors</h1>

              <div className="vm-field">
                <label htmlFor="reg-name" className="vm-label">
                  Nombre completo
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  className="vm-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="reg-email" className="vm-label">
                  Correo electrónico
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  className="vm-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="reg-password" className="vm-label">
                  Contraseña (mínimo 10 caracteres)
                </label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    className="vm-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
                <div
                  aria-live="polite"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "10px",
                    marginTop: "6px",
                    fontSize: "0.78rem",
                    color: "var(--vm-text-secondary)",
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      color: password.length >= 10 ? "var(--vm-brand-accent)" : "var(--vm-text-secondary)",
                    }}
                  >
                    <Check size={13} aria-hidden="true" />
                    Mínimo 10 caracteres
                  </span>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      color:
                        /[A-Za-z]/.test(password) && /\d/.test(password)
                          ? "var(--vm-brand-accent)"
                          : "var(--vm-text-secondary)",
                    }}
                  >
                    <Check size={13} aria-hidden="true" />
                    Combina letras y números
                  </span>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))", gap: "12px" }}>
                <div className="vm-field">
                  <label htmlFor="reg-phone" className="vm-label">
                    Teléfono {formsCfg.registration_require_phone ? "*" : ""}
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    required={formsCfg.registration_require_phone}
                    className="vm-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="vm-field">
                  <label htmlFor="reg-city" className="vm-label">
                    Ciudad
                  </label>
                  <input
                    id="reg-city"
                    type="text"
                    autoComplete="address-level2"
                    className="vm-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>
              </div>

              <label style={{ display: "flex", alignItems: "flex-start", gap: "10px", fontSize: "0.875rem" }}>
                <input
                  type="checkbox"
                  required
                  checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)}
                  style={{ marginTop: "4px" }}
                />
                <span>
                  He leído y acepto las{" "}
                  <Link
                    to="/p/aviso-legal-operador"
                    style={{ color: "var(--vm-accent-ink)", textDecoration: "underline" }}
                  >
                    condiciones generales del operador
                  </Link>{" "}
                  y la{" "}
                  <Link
                    to="/p/privacidad"
                    style={{ color: "var(--vm-accent-ink)", textDecoration: "underline" }}
                  >
                    política de privacidad
                  </Link>
                  .
                </span>
              </label>

              <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
                {submitting ? "Creando cuenta..." : "Completar registro"}
              </button>
            </form>
          )}

          {mode === "recover" && (
            <form onSubmit={handleRecover} style={{ display: "grid", gap: "16px" }}>
              <h1 style={{ fontSize: "1.5rem", marginBottom: "4px" }}>Recuperar acceso</h1>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Introduce tu correo electrónico para recibir un enlace temporal de restablecimiento.
              </p>
              <div className="vm-field">
                <label htmlFor="rec-email" className="vm-label">
                  Correo electrónico
                </label>
                <input
                  id="rec-email"
                  type="email"
                  required
                  className="vm-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
                Enviar instrucciones
              </button>
              <button
                type="button"
                onClick={() => setMode("reset_confirm")}
                className="vm-btn vm-btn-secondary vm-btn-sm"
              >
                Ya tengo un código de recuperación
              </button>
              <button
                type="button"
                onClick={() => setMode("login")}
                className="vm-btn vm-btn-ghost vm-btn-sm"
              >
                Volver a iniciar sesión
              </button>
            </form>
          )}

          {mode === "reset_confirm" && (
            <form onSubmit={handleResetConfirm} style={{ display: "grid", gap: "16px" }}>
              <h1 style={{ fontSize: "1.5rem", marginBottom: "4px" }}>Establecer nueva contraseña</h1>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Confirma el código temporal de restablecimiento y define una nueva contraseña segura.
              </p>
              {!initialResetToken && (
                <div className="vm-field">
                  <label htmlFor="reset-token-input" className="vm-label">
                    Código de recuperación
                  </label>
                  <input
                    id="reset-token-input"
                    type="text"
                    required
                    className="vm-input"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                  />
                </div>
              )}
              <div className="vm-field">
                <label htmlFor="reset-new-password" className="vm-label">
                  Nueva contraseña (mínimo 10 caracteres)
                </label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    id="reset-new-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    className="vm-input"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={submitting} className="vm-btn vm-btn-primary">
                {submitting ? "Actualizando..." : "Guardar nueva contraseña"}
              </button>
              <button
                type="button"
                onClick={() => setMode("login")}
                className="vm-btn vm-btn-ghost vm-btn-sm"
              >
                Volver a iniciar sesión
              </button>
            </form>
          )}
        </div>

        {/* Columna comercial de confianza y beneficios claros */}
        <section
          aria-label="Beneficios del área de cliente"
          className="vm-panel"
          style={{
            padding: "clamp(18px, 3vw, 32px)",
            border: "1px solid var(--vm-border-strong)",
            display: "grid",
            gap: "20px",
          }}
        >
          <div
            style={{
              borderRadius: "var(--vm-radius-md)",
              overflow: "hidden",
              border: "1px solid var(--vm-border-emerald)",
              aspectRatio: "21 / 8",
              backgroundColor: "var(--vm-bg-primary)",
            }}
          >
            <ResponsiveImage
              src="/media/vehicles/porsche-911-gt.jpg"
              alt=""
              sizes="(max-width: 900px) 92vw, 560px"
              loading="lazy"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </div>

          <div>
            <span className="vm-badge vm-badge-accent" style={{ marginBottom: "12px" }}>
              <Lock size={13} aria-hidden="true" />
              <span>Área personal protegida</span>
            </span>
            <h2 style={{ marginTop: 0, fontSize: "clamp(1.3rem, 2.8vw, 1.6rem)" }}>
              Ventajas de tu espacio personal VÉRTICE
            </h2>
            <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
              Tanto si buscas tu próximo coche o motocicleta como si deseas solicitar la publicación de una unidad, todo se gestiona desde un panel sencillo y sin llamadas intrusivas.
            </p>
          </div>

          <div style={{ display: "grid", gap: "14px" }}>
            <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
              <Bell size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Vehículos guardados y avisos de precio</div>
                <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Guarda los coches y motocicletas que te interesan y sigue sus actualizaciones desde tu cuenta.
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
              <CalendarCheck2 size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Consultas, visitas y videollamadas</div>
                <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Revisa las respuestas a tus consultas y gestiona tus citas programadas desde un único buzón privado.
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
              <ShieldCheck size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Solicitudes de publicación y privacidad RGPD</div>
                <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Envía solicitudes de alta revisadas por administración, controla tus sesiones activas y descarga o elimina tus datos cuando quieras.
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              paddingTop: "14px",
              borderTop: "1px solid var(--vm-border-subtle)",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              fontSize: "0.875rem",
            }}
          >
            <span style={{ color: "var(--vm-text-secondary)" }}>¿Primera vez usando la plataforma?</span>
            <Link to="/ayuda" className="vm-btn vm-btn-secondary vm-btn-sm">
              Abrir guía fácil paso a paso
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
