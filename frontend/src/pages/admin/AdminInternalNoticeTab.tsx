import React, { useCallback, useEffect, useState } from "react";
import { History, Lock, RotateCcw, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { ReauthModal } from "../../components/ReauthModal";

interface NoticeVersion {
  version_number: number;
  title: string;
  body: string;
  legal_review_advisory: string;
  change_reason: string;
  changed_by_identifier: string;
  created_at: string;
}

interface InternalNoticePayload {
  title: string;
  body: string;
  legal_review_advisory: string;
  current_version: number;
  updated_at: string;
  can_edit: boolean;
  versions: NoticeVersion[];
}

export const AdminInternalNoticeTab: React.FC = () => {
  const [notice, setNotice] = useState<InternalNoticePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [expandedVersion, setExpandedVersion] = useState<number | null>(null);

  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editAdvisory, setEditAdvisory] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [reauthOpen, setReauthOpen] = useState(false);

  const fetchNotice = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<InternalNoticePayload>("/api/v1/admin/internal-legal-notice/");
      setNotice(data);
      setEditTitle(data.title);
      setEditBody(data.body);
      setEditAdvisory(data.legal_review_advisory);
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : "No dispone de permisos para consultar esta nota administrativa restringida."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchNotice();
  }, [fetchNotice]);

  const performSave = async () => {
    setError("");
    setStatusMsg("");
    try {
      const updated = await apiRequest<InternalNoticePayload>("/api/v1/admin/internal-legal-notice/", {
        method: "PUT",
        body: {
          title: editTitle,
          body: editBody,
          legal_review_advisory: editAdvisory,
          change_reason: changeReason,
        },
      });
      setNotice(updated);
      setEditing(false);
      setChangeReason("");
      setStatusMsg(`Nueva versión v${updated.current_version} registrada y auditada.`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setReauthOpen(true);
        return;
      }
      setError(err instanceof ApiRequestError ? err.message : "Error al actualizar el documento interno.");
    }
  };

  const handleLoadVersionIntoEditor = (ver: NoticeVersion) => {
    setEditTitle(ver.title);
    setEditBody(ver.body);
    setEditAdvisory(ver.legal_review_advisory);
    setChangeReason(`Restauración revisada a partir de la versión v${ver.version_number}`);
    setEditing(true);
    setStatusMsg(`Versión v${ver.version_number} cargada en el editor para su revisión antes de guardar.`);
  };

  if (loading) {
    return <div className="vm-panel">Verificando permisos y recuperando documento interno...</div>;
  }

  if (error && !notice) {
    return (
      <div className="vm-alert vm-alert-error" role="alert">
        {error}
      </div>
    );
  }

  if (!notice) return null;

  const wordCount = (notice.body || "").trim().split(/\s+/).filter(Boolean).length;

  return (
    <div style={{ display: "grid", gap: "var(--vm-space-5)" }}>
      <ReauthModal
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          void performSave();
        }}
        reason="La actualización versionada de este documento interno requiere confirmar su identidad."
      />

      <div className="vm-panel" style={{ display: "grid", gap: "var(--vm-space-4)" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            paddingBottom: "12px",
            borderBottom: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            <Lock size={18} style={{ color: "var(--vm-accent-ink)" }} aria-hidden="true" />
            <span className="vm-badge vm-badge-accent">
              Visibilidad restringida a administración autorizada · v{notice.current_version}
            </span>
            <span className="vm-badge">
              <ShieldCheck size={13} aria-hidden="true" style={{ marginRight: "4px" }} />
              {wordCount} palabras · Consulta auditada
            </span>
          </div>

          {notice.can_edit && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="vm-btn vm-btn-secondary vm-btn-sm"
            >
              {editing ? "Cancelar edición" : "Revisar o actualizar texto"}
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="vm-alert vm-alert-success" role="status">
            {statusMsg}
          </div>
        )}
        {error && (
          <div className="vm-alert vm-alert-error" role="alert">
            {error}
          </div>
        )}

        {!editing ? (
          <div style={{ display: "grid", gap: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1.35rem" }}>{notice.title}</h2>
            <p style={{ margin: 0, maxWidth: "84ch", fontSize: "1rem", lineHeight: 1.72, whiteSpace: "pre-line" }}>{notice.body}</p>
            <div className="vm-alert" style={{ marginTop: "4px" }}>
              <strong>Nota metodológica y jurídica:</strong> {notice.legal_review_advisory}
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
              Última revisión registrada: {new Date(notice.updated_at).toLocaleString("es-ES")}
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void performSave();
            }}
            style={{ display: "grid", gap: "14px" }}
          >
            <div className="vm-field">
              <label htmlFor="in-title" className="vm-label">
                Título del documento interno
              </label>
              <input
                id="in-title"
                type="text"
                required
                className="vm-input"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="in-body" className="vm-label">
                Contenido del aviso interno
              </label>
              <textarea
                id="in-body"
                required
                className="vm-textarea"
                style={{ minHeight: "150px" }}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="in-adv" className="vm-label">
                Advertencia complementaria de revisión jurídica
              </label>
              <textarea
                id="in-adv"
                required
                className="vm-textarea"
                value={editAdvisory}
                onChange={(e) => setEditAdvisory(e.target.value)}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="in-reason" className="vm-label">
                Motivo del cambio (quedará registrado en el historial de versiones)
              </label>
              <input
                id="in-reason"
                type="text"
                required
                minLength={6}
                className="vm-input"
                placeholder="Ej. Adaptación validada por asesoría jurídica externa"
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button type="submit" className="vm-btn vm-btn-primary">
                Guardar nueva versión auditada
              </button>
              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                onClick={() => {
                  setEditTitle(notice.title);
                  setEditBody(notice.body);
                  setEditAdvisory(notice.legal_review_advisory);
                  setChangeReason("");
                  setEditing(false);
                }}
              >
                Descartar edición
              </button>
            </div>
          </form>
        )}
      </div>

      <section className="vm-panel" style={{ display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <History size={17} aria-hidden="true" style={{ color: "var(--vm-accent-ink)" }} />
          <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Historial de versiones y trazabilidad</h2>
        </div>
        <div style={{ display: "grid", gap: "12px" }}>
          {notice.versions.map((ver) => {
            const isCurrent = ver.version_number === notice.current_version;
            const isExpanded = expandedVersion === ver.version_number;
            return (
              <div
                key={ver.version_number}
                style={{
                  padding: "12px 14px",
                  borderRadius: "var(--vm-radius-md)",
                  background: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong>Versión {ver.version_number}</strong>
                    {isCurrent && <span className="vm-badge vm-badge-accent">Vigente</span>}
                    <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                      {ver.changed_by_identifier === "sistema" ? "Plataforma VÉRTICE" : ver.changed_by_identifier} ·{" "}
                      {new Date(ver.created_at).toLocaleString("es-ES")}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={() => setExpandedVersion(isExpanded ? null : ver.version_number)}
                    >
                      {isExpanded ? "Ocultar redacción" : "Ver redacción"}
                    </button>
                    {notice.can_edit && !isCurrent && (
                      <button
                        type="button"
                        aria-label={`Cargar versión ${ver.version_number} en el editor`}
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={() => handleLoadVersionIntoEditor(ver)}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Cargar en el editor</span>
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  Motivo: {ver.change_reason}
                </div>
                {isExpanded && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      background: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-subtle)",
                      fontSize: "0.86rem",
                      lineHeight: 1.6,
                      whiteSpace: "pre-line",
                    }}
                  >
                    <strong>{ver.title}</strong>
                    <p style={{ margin: "6px 0 0" }}>{ver.body}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
