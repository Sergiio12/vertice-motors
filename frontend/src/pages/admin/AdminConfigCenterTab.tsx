import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, History, RotateCcw, Save, UploadCloud } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { usePlatform } from "../../context/PlatformContext";
import { ReauthModal } from "../../components/ReauthModal";
import { humanizeAdminKey } from "./adminFieldLabels";

interface SectionMeta {
  key: string;
  order: number;
  title: string;
  permission: string;
  public: boolean;
  requiresReauth: boolean;
}

interface ConfigVersionItem {
  versionNumber: number;
  changeSummary: string;
  publishedBy: string;
  createdAt: string;
}

interface AdminConfigHubResponse {
  publishedVersion: number;
  hasUnpublishedChanges: boolean;
  updatedAt: string;
  sectionsMeta: SectionMeta[];
  published: Record<string, Record<string, unknown>>;
  draft: Record<string, Record<string, unknown>>;
  versions: ConfigVersionItem[];
}

interface AuditLogItem {
  id: number;
  actor_identifier: string;
  actor_role: string;
  domain: string;
  action: string;
  outcome: string;
  summary: string;
  created_at: string;
}

interface ConfigDiffChange {
  section: string;
  field: string;
  before: unknown;
  after: unknown;
}

export const AdminConfigCenterTab: React.FC = () => {
  const { enablePreviewMode, refreshPublicConfig } = usePlatform();
  const navigate = useNavigate();

  const [hub, setHub] = useState<AdminConfigHubResponse | null>(null);
  const [selectedSection, setSelectedSection] = useState<string>("visual_identity");
  const [sectionDraft, setSectionDraft] = useState<Record<string, unknown>>({});
  const [publishSummary, setPublishSummary] = useState("");
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [diffChanges, setDiffChanges] = useState<ConfigDiffChange[] | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => Promise<void>) | null>(null);

  const loadHub = useCallback(async () => {
    try {
      const data = await apiRequest<AdminConfigHubResponse>("/api/v1/admin/config/");
      setHub(data);
      const firstKey = data.sectionsMeta[0]?.key ?? "visual_identity";
      setSelectedSection((curr) =>
        data.sectionsMeta.some((s) => s.key === curr) ? curr : firstKey
      );
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo cargar la configuración.",
      });
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  useEffect(() => {
    if (hub && hub.draft[selectedSection]) {
      setSectionDraft(structuredClone(hub.draft[selectedSection]));
    }
    if (selectedSection === "audit") {
      void apiRequest<{ results: AuditLogItem[] }>("/api/v1/admin/audit-logs/")
        .then((res) => setAuditLogs(res.results))
        .catch(() => setAuditLogs([]));
    }
  }, [hub, selectedSection]);

  if (!hub) {
    return <div className="vm-panel">Cargando las 14 áreas de configuración...</div>;
  }

  const currentMeta = hub.sectionsMeta.find((s) => s.key === selectedSection);

  const handleFieldChange = (fieldKey: string, val: unknown) => {
    setSectionDraft((prev) => ({ ...prev, [fieldKey]: val }));
  };

  const saveCurrentSectionDraft = async () => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/config/sections/${selectedSection}/`, {
        method: "PATCH",
        body: { values: sectionDraft },
      });
      await loadHub();
      setFeedback({
        ok: true,
        text: `Borrador guardado y validado en servidor para '${currentMeta?.title}'.`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingAction(() => saveCurrentSectionDraft);
        setReauthOpen(true);
        return;
      }
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Configuración rechazada por validación.",
      });
    }
  };

  const handlePublish = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ publishedVersion: number }>("/api/v1/admin/config/publish/", {
        method: "POST",
        body: { change_summary: publishSummary || "Actualización administrativa publicada" },
      });
      setPublishSummary("");
      await loadHub();
      await refreshPublicConfig(false);
      setFeedback({
        ok: true,
        text: `Versión v${res.publishedVersion} publicada y aplicada para todos los visitantes.`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingAction(() => handlePublish);
        setReauthOpen(true);
        return;
      }
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Error al publicar la configuración.",
      });
    }
  };

  const handleDiscard = async () => {
    await apiRequest("/api/v1/admin/config/discard/", { method: "POST", body: {} });
    await loadHub();
    await refreshPublicConfig(false);
    setFeedback({ ok: true, text: "Cambios en borrador descartados." });
  };

  const handleRollback = async (versionNumber: number) => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ publishedVersion: number }>(
        `/api/v1/admin/config/rollback/${versionNumber}/`,
        { method: "POST", body: {} }
      );
      await loadHub();
      await refreshPublicConfig(false);
      setFeedback({
        ok: true,
        text: `Configuración restaurada a snapshot v${versionNumber} (publicada como v${res.publishedVersion}).`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingAction(() => () => handleRollback(versionNumber));
        setReauthOpen(true);
        return;
      }
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No fue posible revertir esta versión.",
      });
    }
  };

  const renderControlForField = (key: string, value: unknown) => {
    const id = `cfg-${selectedSection}-${key}`;

    if (typeof value === "boolean") {
      return (
        <label
          key={key}
          htmlFor={id}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            padding: "10px 0",
            borderBottom: "1px solid var(--vm-border-subtle)",
            cursor: "pointer",
          }}
        >
          <span style={{ fontWeight: 500 }}>{humanizeAdminKey(key)}</span>
          <input
            id={id}
            type="checkbox"
            checked={value}
            onChange={(e) => handleFieldChange(key, e.target.checked)}
          />
        </label>
      );
    }

    if (typeof value === "number") {
      return (
        <div key={key} className="vm-field">
          <label htmlFor={id} className="vm-label">
            {humanizeAdminKey(key)}
          </label>
          <input
            id={id}
            type="number"
            className="vm-input vm-mono"
            value={value}
            onChange={(e) => handleFieldChange(key, Number(e.target.value))}
          />
        </div>
      );
    }

    if (typeof value === "string") {
      const isHexColor = /^#[0-9A-Fa-f]{6}$/.test(value);
      if (isHexColor) {
        return (
          <div key={key} className="vm-field">
            <label htmlFor={id} className="vm-label">
              {humanizeAdminKey(key)}
            </label>
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <input
                type="color"
                aria-label={`Selector cromático ${key}`}
                value={value}
                onChange={(e) => handleFieldChange(key, e.target.value)}
                style={{ width: "48px", height: "44px", border: 0, background: "none", cursor: "pointer" }}
              />
              <input
                id={id}
                type="text"
                className="vm-input vm-mono"
                value={value}
                onChange={(e) => handleFieldChange(key, e.target.value)}
              />
            </div>
          </div>
        );
      }

      if (key === "theme_mode") {
        return (
          <div key={key} className="vm-field">
            <label htmlFor={id} className="vm-label">Tema predeterminado</label>
            <select
              id={id}
              className="vm-select"
              value={value}
              onChange={(e) => handleFieldChange(key, e.target.value)}
            >
              <option value="dark">Oscuro VÉRTICE (Obsidiana y Bosque)</option>
              <option value="light">Claro Showroom</option>
            </select>
          </div>
        );
      }

      if (key === "font_display") {
        return (
          <div key={key} className="vm-field">
            <label htmlFor={id} className="vm-label">Tipografía de titulares</label>
            <select
              id={id}
              className="vm-select"
              value={value}
              onChange={(e) => handleFieldChange(key, e.target.value)}
            >
              <option value="Sora">Sora</option>
              <option value="Outfit">Outfit</option>
              <option value="Manrope">Manrope</option>
            </select>
          </div>
        );
      }

      if (key === "font_body") {
        return (
          <div key={key} className="vm-field">
            <label htmlFor={id} className="vm-label">Tipografía de cuerpo e interfaz</label>
            <select
              id={id}
              className="vm-select"
              value={value}
              onChange={(e) => handleFieldChange(key, e.target.value)}
            >
              <option value="Manrope">Manrope</option>
              <option value="DM Sans">DM Sans</option>
            </select>
          </div>
        );
      }

      if (key === "radius_profile") {
        return (
          <div key={key} className="vm-field">
            <label htmlFor={id} className="vm-label">Perfil de bordes y radios</label>
            <select
              id={id}
              className="vm-select"
              value={value}
              onChange={(e) => handleFieldChange(key, e.target.value)}
            >
              <option value="sharp">Recto técnico (sharp)</option>
              <option value="precision">Precisión equilibrada (precision)</option>
              <option value="soft">Suavizado (soft)</option>
            </select>
          </div>
        );
      }

      return (
        <div key={key} className="vm-field">
          <label htmlFor={id} className="vm-label">
            {humanizeAdminKey(key)}
          </label>
          <input
            id={id}
            type="text"
            className="vm-input"
            value={value}
            onChange={(e) => handleFieldChange(key, e.target.value)}
          />
        </div>
      );
    }

    // Listas simples de textos (ej. etiquetas comerciales, asuntos de contacto, idiomas)
    if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
      const strItems = value as string[];
      return (
        <div key={key} className="vm-field" style={{ gridColumn: "1 / -1" }}>
          <span className="vm-label">{humanizeAdminKey(key)}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
            {strItems.map((item, idx) => (
              <span key={`${item}-${idx}`} className="vm-badge" style={{ gap: "8px", padding: "6px 12px" }}>
                <span>{item}</span>
                <button
                  type="button"
                  aria-label={`Quitar ${item}`}
                  onClick={() => handleFieldChange(key, strItems.filter((_, i) => i !== idx))}
                  style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", fontWeight: 700 }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div style={{ display: "flex", gap: "8px", maxWidth: "460px" }}>
            <input
              id={id}
              type="text"
              className="vm-input"
              placeholder="Escriba un nuevo elemento y pulse Enter..."
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const nextVal = e.currentTarget.value.trim();
                  if (nextVal && !strItems.includes(nextVal)) {
                    handleFieldChange(key, [...strItems, nextVal]);
                    e.currentTarget.value = "";
                  }
                }
              }}
            />
          </div>
        </div>
      );
    }

    // Diccionarios de valores simples (ej. impuestos por comunidad, visibilidad de bloques, datos de empresa)
    if (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value as Record<string, unknown>).every((v) => ["string", "number", "boolean"].includes(typeof v))
    ) {
      const objMap = value as Record<string, string | number | boolean>;
      return (
        <fieldset
          key={key}
          style={{
            gridColumn: "1 / -1",
            border: "1px solid var(--vm-border-subtle)",
            borderRadius: "var(--vm-radius-md)",
            padding: "16px",
            margin: 0,
          }}
        >
          <legend style={{ fontWeight: 600, paddingInline: "6px" }}>{humanizeAdminKey(key)}</legend>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "12px",
            }}
          >
            {Object.entries(objMap).map(([subKey, subVal]) => {
              const subId = `${id}-${subKey}`;
              if (typeof subVal === "boolean") {
                return (
                  <label
                    key={subKey}
                    htmlFor={subId}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}
                  >
                    <span>{humanizeAdminKey(subKey)}</span>
                    <input
                      id={subId}
                      type="checkbox"
                      checked={subVal}
                      onChange={(e) => handleFieldChange(key, { ...objMap, [subKey]: e.target.checked })}
                    />
                  </label>
                );
              }
              return (
                <div key={subKey} className="vm-field">
                  <label htmlFor={subId} className="vm-label">
                    {humanizeAdminKey(subKey)}
                  </label>
                  <input
                    id={subId}
                    type={typeof subVal === "number" ? "number" : "text"}
                    step={typeof subVal === "number" ? "0.1" : undefined}
                    className="vm-input"
                    value={subVal}
                    onChange={(e) =>
                      handleFieldChange(key, {
                        ...objMap,
                        [subKey]: typeof subVal === "number" ? Number(e.target.value) : e.target.value,
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        </fieldset>
      );
    }

    // Listas visuales de enlaces de navegación ({ label, href })
    if (
      Array.isArray(value) &&
      value.every(
        (item) => typeof item === "object" && item !== null && "label" in item && "href" in item
      )
    ) {
      const linkItems = value as { label: string; href: string; external?: boolean }[];
      return (
        <fieldset
          key={key}
          style={{
            gridColumn: "1 / -1",
            border: "1px solid var(--vm-border-subtle)",
            borderRadius: "var(--vm-radius-md)",
            padding: "16px",
            margin: 0,
            display: "grid",
            gap: "10px",
          }}
        >
          <legend style={{ fontWeight: 600, paddingInline: "6px" }}>{humanizeAdminKey(key)}</legend>
          {linkItems.map((lnk, idx) => (
            <div
              key={`${idx}-${lnk.href}`}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr auto",
                gap: "10px",
                alignItems: "end",
              }}
            >
              <div className="vm-field">
                <label htmlFor={`${id}-lbl-${idx}`} className="vm-label">
                  Texto del enlace #{idx + 1}
                </label>
                <input
                  id={`${id}-lbl-${idx}`}
                  type="text"
                  className="vm-input"
                  value={lnk.label}
                  onChange={(e) => {
                    const copy = [...linkItems];
                    copy[idx] = { ...copy[idx], label: e.target.value };
                    handleFieldChange(key, copy);
                  }}
                />
              </div>
              <div className="vm-field">
                <label htmlFor={`${id}-href-${idx}`} className="vm-label">
                  Dirección o ruta #{idx + 1}
                </label>
                <input
                  id={`${id}-href-${idx}`}
                  type="text"
                  className="vm-input"
                  value={lnk.href}
                  onChange={(e) => {
                    const copy = [...linkItems];
                    copy[idx] = { ...copy[idx], href: e.target.value };
                    handleFieldChange(key, copy);
                  }}
                />
              </div>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                aria-label={`Eliminar enlace ${lnk.label || idx + 1}`}
                onClick={() => handleFieldChange(key, linkItems.filter((_, i) => i !== idx))}
              >
                Quitar
              </button>
            </div>
          ))}
          <div>
            <button
              type="button"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              onClick={() =>
                handleFieldChange(key, [...linkItems, { label: "Nuevo enlace", href: "/catalogo" }])
              }
            >
              Añadir enlace al menú
            </button>
          </div>
        </fieldset>
      );
    }

    // Listas visuales de opciones seleccionables ({ value, label })
    if (
      Array.isArray(value) &&
      value.every(
        (item) => typeof item === "object" && item !== null && "value" in item && "label" in item
      )
    ) {
      const optItems = value as { value: string; label: string }[];
      return (
        <fieldset
          key={key}
          style={{
            gridColumn: "1 / -1",
            border: "1px solid var(--vm-border-subtle)",
            borderRadius: "var(--vm-radius-md)",
            padding: "16px",
            margin: 0,
            display: "grid",
            gap: "10px",
          }}
        >
          <legend style={{ fontWeight: 600, paddingInline: "6px" }}>{humanizeAdminKey(key)}</legend>
          {optItems.map((opt, idx) => (
            <div
              key={`${idx}-${opt.value}`}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr auto",
                gap: "10px",
                alignItems: "end",
              }}
            >
              <div className="vm-field">
                <label htmlFor={`${id}-olbl-${idx}`} className="vm-label">
                  Nombre visible #{idx + 1}
                </label>
                <input
                  id={`${id}-olbl-${idx}`}
                  type="text"
                  className="vm-input"
                  value={opt.label}
                  onChange={(e) => {
                    const copy = [...optItems];
                    copy[idx] = { ...copy[idx], label: e.target.value };
                    handleFieldChange(key, copy);
                  }}
                />
              </div>
              <div className="vm-field">
                <label htmlFor={`${id}-oval-${idx}`} className="vm-label">
                  Identificador interno #{idx + 1}
                </label>
                <input
                  id={`${id}-oval-${idx}`}
                  type="text"
                  className="vm-input vm-mono"
                  value={opt.value}
                  onChange={(e) => {
                    const copy = [...optItems];
                    copy[idx] = { ...copy[idx], value: e.target.value };
                    handleFieldChange(key, copy);
                  }}
                />
              </div>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                aria-label={`Quitar opción ${opt.label || idx + 1}`}
                onClick={() => handleFieldChange(key, optItems.filter((_, i) => i !== idx))}
              >
                Quitar
              </button>
            </div>
          ))}
          <div>
            <button
              type="button"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              onClick={() =>
                handleFieldChange(key, [...optItems, { value: "nueva_opcion", label: "Nueva opción" }])
              }
            >
              Añadir opción
            </button>
          </div>
        </fieldset>
      );
    }

    // Plantillas visuales de correo ({ clave: { subject, body } })
    if (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value as Record<string, unknown>).every(
        (v) => typeof v === "object" && v !== null && "subject" in v && "body" in v
      )
    ) {
      const tplMap = value as Record<string, { subject: string; body: string }>;
      return (
        <fieldset
          key={key}
          style={{
            gridColumn: "1 / -1",
            border: "1px solid var(--vm-border-subtle)",
            borderRadius: "var(--vm-radius-md)",
            padding: "16px",
            margin: 0,
            display: "grid",
            gap: "14px",
          }}
        >
          <legend style={{ fontWeight: 600, paddingInline: "6px" }}>{humanizeAdminKey(key)}</legend>
          {Object.entries(tplMap).map(([tplKey, tplVal]) => (
            <div
              key={tplKey}
              style={{
                borderBottom: "1px solid var(--vm-border-subtle)",
                paddingBottom: "12px",
                display: "grid",
                gap: "8px",
              }}
            >
              <div style={{ fontWeight: 600 }}>{humanizeAdminKey(tplKey)}</div>
              <div className="vm-field">
                <label htmlFor={`${id}-${tplKey}-subj`} className="vm-label">
                  Asunto del mensaje
                </label>
                <input
                  id={`${id}-${tplKey}-subj`}
                  type="text"
                  className="vm-input"
                  value={tplVal.subject}
                  onChange={(e) =>
                    handleFieldChange(key, {
                      ...tplMap,
                      [tplKey]: { ...tplVal, subject: e.target.value },
                    })
                  }
                />
              </div>
              <div className="vm-field">
                <label htmlFor={`${id}-${tplKey}-body`} className="vm-label">
                  Contenido del mensaje
                </label>
                <textarea
                  id={`${id}-${tplKey}-body`}
                  className="vm-textarea"
                  value={tplVal.body}
                  onChange={(e) =>
                    handleFieldChange(key, {
                      ...tplMap,
                      [tplKey]: { ...tplVal, body: e.target.value },
                    })
                  }
                />
              </div>
            </div>
          ))}
        </fieldset>
      );
    }

    // Listas avanzadas (respaldo excepcional)
    return (
      <div key={key} className="vm-field" style={{ gridColumn: "1 / -1" }}>
        <label htmlFor={id} className="vm-label">
          {humanizeAdminKey(key)}
        </label>
        <textarea
          id={id}
          className="vm-textarea vm-mono"
          style={{ fontSize: "0.85rem", minHeight: "130px" }}
          defaultValue={JSON.stringify(value, null, 2)}
          onBlur={(e) => {
            try {
              const parsed = JSON.parse(e.target.value) as unknown;
              handleFieldChange(key, parsed);
            } catch {
              setFeedback({ ok: false, text: `Formato inválido en el bloque '${humanizeAdminKey(key)}'.` });
            }
          }}
        />
      </div>
    );
  };

  return (
    <div style={{ display: "grid", gap: "var(--vm-space-5)" }}>
      <ReauthModal
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          if (pendingAction) void pendingAction();
        }}
      />

      {/* Barra superior de publicación controlada y previsualización */}
      <div
        className="vm-panel"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
        }}
      >
        <div>
          <div style={{ fontWeight: 700 }}>
            Versión activa publicada: <span className="vm-mono">v{hub.publishedVersion}</span>
          </div>
          <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
            {hub.hasUnpublishedChanges
              ? "Existen modificaciones guardadas en borrador pendientes de publicar."
              : "El borrador coincide actualmente con la versión publicada."}
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
          <button
            type="button"
            onClick={async () => {
              await enablePreviewMode(true);
              navigate("/");
            }}
            className="vm-btn vm-btn-secondary vm-btn-sm"
          >
            <Eye size={16} aria-hidden="true" />
            <span>Previsualizar en tienda</span>
          </button>

          {hub.hasUnpublishedChanges && (
            <>
              <button
                type="button"
                onClick={async () => {
                  const res = await apiRequest<{ changes: ConfigDiffChange[] }>("/api/v1/admin/config/diff/");
                  setDiffChanges(res.changes);
                }}
                className="vm-btn vm-btn-secondary vm-btn-sm"
              >
                <span>Comparar diferencias</span>
              </button>
              <input
                type="text"
                aria-label="Resumen de publicación"
                placeholder="Motivo de publicación..."
                className="vm-input"
                style={{ width: "220px", minHeight: "38px" }}
                value={publishSummary}
                onChange={(e) => setPublishSummary(e.target.value)}
              />
              <button type="button" onClick={() => void handlePublish()} className="vm-btn vm-btn-primary vm-btn-sm">
                <UploadCloud size={16} aria-hidden="true" />
                <span>Publicar versión</span>
              </button>
              <button type="button" onClick={() => void handleDiscard()} className="vm-btn vm-btn-ghost vm-btn-sm">
                <RotateCcw size={15} aria-hidden="true" />
                <span>Descartar</span>
              </button>
            </>
          )}
        </div>
      </div>

      {diffChanges && (
        <section className="vm-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <strong>Diferencias borrador frente a versión publicada ({diffChanges.length})</strong>
            <button type="button" onClick={() => setDiffChanges(null)} className="vm-btn vm-btn-ghost vm-btn-sm">
              Cerrar comparación
            </button>
          </div>
          {diffChanges.length === 0 ? (
            <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>Sin cambios pendientes en sus secciones autorizadas.</p>
          ) : (
            <div style={{ display: "grid", gap: "8px" }}>
              {diffChanges.map((ch) => (
                <div
                  key={`${ch.section}.${ch.field}`}
                  style={{
                    fontSize: "0.875rem",
                    paddingBottom: "8px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <code className="vm-mono" style={{ fontWeight: 700 }}>
                    {ch.section}.{ch.field}
                  </code>
                  : <span className="vm-mono">{JSON.stringify(ch.before)}</span> {"->"}{" "}
                  <strong className="vm-mono" style={{ color: "var(--vm-accent-ink)" }}>
                    {JSON.stringify(ch.after)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {feedback && (
        <div role="alert" className={`vm-alert ${feedback.ok ? "vm-alert-success" : "vm-alert-error"}`}>
          {feedback.text}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(230px, 270px) 1fr",
          gap: "var(--vm-space-5)",
          alignItems: "start",
        }}
        className="vm-admin-config-grid"
      >
        {/* Navegación lateral de las 14 áreas filtrada según permisos del rol */}
        <nav aria-label="Secciones de configuración" className="vm-panel" style={{ padding: "12px" }}>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "4px" }}>
            {hub.sectionsMeta.map((sec) => {
              const active = sec.key === selectedSection;
              return (
                <li key={sec.key}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSection(sec.key);
                      setFeedback(null);
                    }}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-md)",
                      border: 0,
                      cursor: "pointer",
                      fontFamily: "var(--vm-font-body)",
                      fontSize: "0.9rem",
                      fontWeight: active ? 700 : 500,
                      backgroundColor: active ? "var(--vm-brand-forest)" : "transparent",
                      color: active ? "var(--vm-accent-ink)" : "var(--vm-text-secondary)",
                    }}
                  >
                    {sec.order}. {sec.title}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Editor de la sección activa */}
        <div style={{ display: "grid", gap: "var(--vm-space-5)" }}>
          <section className="vm-panel">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                marginBottom: "18px",
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "1.35rem" }}>{currentMeta?.title}</h2>
                <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                  Permiso requerido: <code className="vm-mono">{currentMeta?.permission}</code>
                  {currentMeta?.requiresReauth ? " · Exige reautenticación" : ""}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void saveCurrentSectionDraft()}
                className="vm-btn vm-btn-primary vm-btn-sm"
              >
                <Save size={16} aria-hidden="true" />
                <span>Guardar en borrador</span>
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "16px",
              }}
            >
              {Object.entries(sectionDraft).map(([k, v]) => renderControlForField(k, v))}
            </div>

            {selectedSection === "audit" && (
              <div style={{ marginTop: "24px" }}>
                <h3>Últimos eventos registrados en auditoría</h3>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: "left", padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>Fecha</th>
                        <th style={{ textAlign: "left", padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>Actor</th>
                        <th style={{ textAlign: "left", padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>Dominio / Acción</th>
                        <th style={{ textAlign: "left", padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>Resultado</th>
                        <th style={{ textAlign: "left", padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>Resumen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.slice(0, 30).map((ev) => (
                        <tr key={ev.id}>
                          <td className="vm-mono" style={{ padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>
                            {new Date(ev.created_at).toLocaleString("es-ES")}
                          </td>
                          <td style={{ padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>
                            {ev.actor_identifier} ({ev.actor_role})
                          </td>
                          <td className="vm-mono" style={{ padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>
                            {ev.domain}.{ev.action}
                          </td>
                          <td style={{ padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>
                            {ev.outcome}
                          </td>
                          <td style={{ padding: "8px", borderBottom: "1px solid var(--vm-border-subtle)" }}>
                            {ev.summary}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Historial de versiones con reversión controlada */}
          <section className="vm-panel">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
              <History size={18} aria-hidden="true" />
              <h3 style={{ margin: 0 }}>Historial de versiones publicadas</h3>
            </div>
            <div style={{ display: "grid", gap: "10px" }}>
              {hub.versions.map((ver) => (
                <div
                  key={ver.versionNumber}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                    paddingBottom: "10px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <div>
                    <strong className="vm-mono">v{ver.versionNumber}</strong> — {ver.changeSummary}
                    <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                      Publicado por {ver.publishedBy} · {new Date(ver.createdAt).toLocaleString("es-ES")}
                    </div>
                  </div>
                  {ver.versionNumber !== hub.publishedVersion && (
                    <button
                      type="button"
                      onClick={() => void handleRollback(ver.versionNumber)}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Revertir a v{ver.versionNumber}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .vm-admin-config-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};
