import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CalendarCheck2, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError, setCsrfToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";

type AuthMode = "login" | "register" | "recover" | "mfa";

export const AuthPage: React.FC = () => {
  const { refreshSession } = useAuth();
  const { config, isFeatureEnabled } = usePlatform();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>("login");
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Login / MFA
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [mfaManualKey, setMfaManualKey] = useState("");

  // Registro
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [accountKind, setAccountKind] = useState<"buyer" | "seller">("buyer");
  const [sellerType, setSellerType] = useState<"private" | "professional">("private");
  const [companyName, setCompanyName] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);

  const formsCfg = config.sections.forms_workflows;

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
        setMode("mfa");
        return;
      }

      await refreshSession();
      navigate("/mi-cuenta");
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
      const res = await apiRequest<{ csrfToken?: string }>("/api/v1/auth/mfa/verify/", {
        method: "POST",
        body: useBackupCode ? { backup_code: mfaCode } : { code: mfaCode },
      });
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      await refreshSession();
      navigate("/panel-admin");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Código MFA inválido.");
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
          account_kind: accountKind,
          seller_type: sellerType,
          company_name: companyName,
          accept_terms: acceptTerms,
        },
      });
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      await refreshSession();
      navigate("/mi-cuenta");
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

  return (
    <div className="vm-container" style={{ paddingBlock: "var(--vm-space-6)" }}>
      <div className="vm-auth-layout">
        {/* Columna comercial de confianza y beneficios claros */}
        <section
          aria-label="Beneficios del área de cliente"
          className="vm-panel"
          style={{
            padding: "var(--vm-space-6)",
            border: "1px solid var(--vm-border-strong)",
            display: "grid",
            gap: "20px",
          }}
        >
          <div>
            <span className="vm-badge vm-badge-accent" style={{ marginBottom: "12px" }}>
              <Lock size={13} aria-hidden="true" />
              <span>Canal cifrado de extremo a extremo</span>
            </span>
            <h2 style={{ marginTop: 0, fontSize: "1.6rem" }}>
              Ventajas de tu espacio personal VÉRTICE
            </h2>
            <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
              Tanto si buscas tu próximo coche o motocicleta como si deseas poner a la venta una unidad, todo se gestiona desde un panel sencillo y sin llamadas intrusivas.
            </p>
          </div>

          <div style={{ display: "grid", gap: "14px" }}>
            <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
              <Bell size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Favoritos y avisos de bajada de precio</div>
                <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Guarda los vehículos que te gustan y recibe alertas instantáneas cuando cambie su precio o entren unidades similares.
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
              <CalendarCheck2 size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Citas de visita, prueba o videollamada</div>
                <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Consulta el estado de tus solicitudes con vendedores profesionales y propietarios particulares desde un único buzón privado.
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
              <ShieldCheck size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Publicación asistida y privacidad RGPD</div>
                <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Asistente paso a paso para valorar y anunciar tu vehículo, con control total de sesiones activas y descarga o borrado de datos en un clic.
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

        {/* Tarjeta interactiva de acceso, registro y MFA */}
        <div className="vm-panel" style={{ padding: "var(--vm-space-6)", border: "1px solid var(--vm-border-strong)" }}>
          {mode !== "mfa" && (
            <div style={{ display: "flex", gap: "8px", marginBottom: "var(--vm-space-5)" }}>
              <button
                type="button"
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
            <form onSubmit={handleLogin} style={{ display: "grid", gap: "16px" }}>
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
            <form onSubmit={handleVerifyMfa} style={{ display: "grid", gap: "16px" }}>
              <h1 style={{ fontSize: "1.5rem", marginBottom: "4px" }}>Verificación MFA administrativa</h1>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Las cuentas administrativas exigen un segundo factor temporal TOTP de 6 dígitos.
              </p>

              {mfaManualKey && (
                <div className="vm-alert">
                  <strong>Configuración inicial TOTP:</strong> registre esta clave en su aplicación autenticadora:{" "}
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
                {submitting ? "Verificando MFA..." : "Confirmar código MFA"}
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
            <form onSubmit={handleRegister} style={{ display: "grid", gap: "14px" }}>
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
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div className="vm-field">
                  <label htmlFor="reg-phone" className="vm-label">
                    Teléfono {formsCfg.registration_require_phone ? "*" : ""}
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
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
                    className="vm-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>
              </div>

              {formsCfg.allow_seller_self_registration && (
                <div className="vm-field">
                  <label htmlFor="reg-kind" className="vm-label">
                    Finalidad principal de la cuenta
                  </label>
                  <select
                    id="reg-kind"
                    className="vm-select"
                    value={accountKind}
                    onChange={(e) => setAccountKind(e.target.value as "buyer" | "seller")}
                  >
                    <option value="buyer">Comprar y guardar favoritos</option>
                    <option value="seller">Publicar y vender vehículos</option>
                  </select>
                </div>
              )}

              {accountKind === "seller" && (
                <div style={{ display: "grid", gap: "12px" }}>
                  <div className="vm-field">
                    <label htmlFor="reg-seller-type" className="vm-label">
                      Tipo de anunciante
                    </label>
                    <select
                      id="reg-seller-type"
                      className="vm-select"
                      value={sellerType}
                      onChange={(e) => setSellerType(e.target.value as "private" | "professional")}
                    >
                      <option value="private">Propietario particular</option>
                      <option value="professional">Vendedor profesional / Empresa</option>
                    </select>
                  </div>
                  {sellerType === "professional" && (
                    <div className="vm-field">
                      <label htmlFor="reg-company" className="vm-label">
                        Nombre comercial o empresa
                      </label>
                      <input
                        id="reg-company"
                        type="text"
                        required
                        className="vm-input"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}

              <label style={{ display: "flex", alignItems: "flex-start", gap: "10px", fontSize: "0.875rem" }}>
                <input
                  type="checkbox"
                  required
                  checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)}
                  style={{ marginTop: "4px" }}
                />
                <span>
                  He leído y acepto las condiciones generales del operador y la política de privacidad.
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
                onClick={() => setMode("login")}
                className="vm-btn vm-btn-ghost vm-btn-sm"
              >
                Volver a iniciar sesión
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
