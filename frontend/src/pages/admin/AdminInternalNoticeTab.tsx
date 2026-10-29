import React, { useCallback, useEffect, useState } from "react";
import { Lock } from "lucide-react";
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

      <div className="vm-panel">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            marginBottom: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Lock size={18} style={{ color: "var(--vm-accent-ink)" }} aria-hidden="true" />
            <span className="vm-badge vm-badge-accent">
              Visibilidad restringida a administración autorizada · v{notice.current_version}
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
          <div className="vm-alert vm-alert-success" role="status" style={{ marginBottom: "16px" }}>
            {statusMsg}
          </div>
        )}
        {error && (
          <div className="vm-alert vm-alert-error" role="alert" style={{ marginBottom: "16px" }}>
            {error}
          </div>
        )}

        {!editing ? (
          <>
            <h2 style={{ marginTop: 0, fontSize: "1.35rem" }}>{notice.title}</h2>
            <p style={{ fontSize: "1.03rem", lineHeight: 1.7 }}>{notice.body}</p>
            <div className="vm-alert" style={{ marginTop: "16px" }}>
              <strong>Nota metodológica y jurídica:</strong> {notice.legal_review_advisory}
            </div>
          </>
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

            <div>
              <button type="submit" className="vm-btn vm-btn-primary">
                Guardar nueva versión auditada
              </button>
            </div>
          </form>
        )}
      </div>

      <section className="vm-panel">
        <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Historial de versiones y trazabilidad</h2>
        <div style={{ display: "grid", gap: "12px" }}>
          {notice.versions.map((ver) => (
            <div
              key={ver.version_number}
              style={{
                paddingBottom: "12px",
                borderBottom: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                <strong>Versión {ver.version_number}</strong>
                <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                  {ver.changed_by_identifier === "sistema" ? "Plataforma VÉRTICE" : ver.changed_by_identifier} ·{" "}
                  {new Date(ver.created_at).toLocaleString("es-ES")}
                </span>
              </div>
              <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                Motivo: {ver.change_reason}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
