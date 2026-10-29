import React, { useCallback, useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { apiRequest, ApiRequestError } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";
import type { FaqItem, PublicPageData, UserProfile, VehicleListing } from "../../types/domain";
import { AdminConfigCenterTab } from "./AdminConfigCenterTab";
import { AdminInternalNoticeTab } from "./AdminInternalNoticeTab";
import { AdminAnalyticsTab } from "./AdminAnalyticsTab";
import { ReauthModal } from "../../components/ReauthModal";

interface RoleItem {
  slug: string;
  name: string;
  description: string;
  hierarchy_level: number;
  is_system: boolean;
  requires_mfa: boolean;
  permissions: string[];
}

interface AbuseReportItem {
  public_id: string;
  listing_title: string;
  listing_slug: string;
  listing_status: string;
  reporter_identifier: string;
  reason: string;
  details: string;
  status: string;
  resolution_notes: string;
  resolved_at: string | null;
  created_at: string;
}

export const AdminWorkspacePage: React.FC = () => {
  const { user, loading, hasPerm } = useAuth();
  const { formatPrice, metadata, refreshCatalogMetadata } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();

  const canModerate = hasPerm("moderation.review_listings");
  const canConfig = hasPerm("config.view_admin");
  const canSchema = hasPerm("catalog.manage_schema");
  const canCms = hasPerm("cms.manage_content");
  const canUsers = hasPerm("users.view_directory");
  const canInternalNotice = hasPerm("legal_internal.view_developer_liability_notice");

  const defaultTab = canConfig
    ? "config"
    : canModerate
      ? "moderation"
      : canUsers
        ? "users"
        : "internal_notice";

  const activeTab = searchParams.get("tab") ?? defaultTab;
  const setTab = (tab: string) => setSearchParams({ tab });

  const [modListings, setModListings] = useState<VehicleListing[]>([]);
  const [modCounts, setModCounts] = useState<Record<string, number>>({});
  const [modFilter, setModFilter] = useState<string>("");
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [abuseReports, setAbuseReports] = useState<AbuseReportItem[]>([]);
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [rolesList, setRolesList] = useState<RoleItem[]>([]);
  const [cmsPages, setCmsPages] = useState<PublicPageData[]>([]);
  const [cmsFaqs, setCmsFaqs] = useState<FaqItem[]>([]);

  // Alta dinámica de atributo técnico sin migración
  const [newAttrCat, setNewAttrCat] = useState("coches");
  const [newAttrKey, setNewAttrKey] = useState("");
  const [newAttrLabel, setNewAttrLabel] = useState("");
  const [newAttrType, setNewAttrType] = useState<"text" | "number" | "select">("text");
  const [newAttrUnit, setNewAttrUnit] = useState("");
  const [newAttrOptions, setNewAttrOptions] = useState("");

  // Alta dinámica de pregunta frecuente
  const [newFaqQ, setNewFaqQ] = useState("");
  const [newFaqA, setNewFaqA] = useState("");

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingOp, setPendingOp] = useState<(() => Promise<void>) | null>(null);

  const loadModeration = useCallback(async () => {
    if (!canModerate) return;
    const qs = modFilter ? `?status=${modFilter}` : "";
    const res = await apiRequest<{ results: VehicleListing[]; counts: Record<string, number> }>(
      `/api/v1/admin/moderation/listings/${qs}`
    );
    setModListings(res.results ?? []);
    setModCounts(res.counts ?? {});
  }, [canModerate, modFilter]);

  const loadAbuseReports = useCallback(async () => {
    if (!canModerate) return;
    const res = await apiRequest<{ results: AbuseReportItem[] }>("/api/v1/admin/moderation/reports/");
    setAbuseReports(res.results ?? []);
  }, [canModerate]);

  const loadUsersAndRoles = useCallback(async () => {
    if (!canUsers) return;
    const [uRes, rRes] = await Promise.all([
      apiRequest<{ results: UserProfile[] }>("/api/v1/admin/users/"),
      apiRequest<{ roles: RoleItem[] }>("/api/v1/admin/roles/"),
    ]);
    setUsersList(uRes.results);
    setRolesList(rRes.roles);
  }, [canUsers]);

  const loadCms = useCallback(async () => {
    if (!canCms) return;
    const [pRes, fRes] = await Promise.all([
      apiRequest<{ results: PublicPageData[] }>("/api/v1/admin/cms/pages/"),
      apiRequest<{ results: FaqItem[] }>("/api/v1/admin/cms/faqs/"),
    ]);
    setCmsPages(pRes.results);
    setCmsFaqs(fRes.results);
  }, [canCms]);

  useEffect(() => {
    if (!user) return;
    if (activeTab === "moderation") void loadModeration();
    if (activeTab === "reports") void loadAbuseReports();
    if (activeTab === "users") void loadUsersAndRoles();
    if (activeTab === "cms") void loadCms();
  }, [user, activeTab, loadModeration, loadAbuseReports, loadUsersAndRoles, loadCms]);

  if (loading) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-panel">Cargando panel administrativo...</div>
      </div>
    );
  }

  const anyAdminAccess =
    canModerate || canConfig || canSchema || canCms || canUsers || canInternalNotice;

  if (!user || !anyAdminAccess) {
    return <Navigate to="/" replace />;
  }

  const handleModAction = async (publicId: string, action: "approve" | "reject" | "withdraw") => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/transition/`, {
        method: "POST",
        body: { action, notes: rejectNotes[publicId] ?? "" },
      });
      await loadModeration();
      setFeedback({ ok: true, text: `Acción '${action}' aplicada al anuncio.` });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "Error de moderación." });
    }
  };

  const handleToggleFeatured = async (publicId: string, nextFeatured: boolean) => {
    await apiRequest(`/api/v1/admin/moderation/listings/${publicId}/feature/`, {
      method: "PATCH",
      body: { is_featured: nextFeatured },
    });
    await loadModeration();
  };

  const handleCreateDynamicAttr = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/admin/catalog/attributes/", {
        method: "POST",
        body: {
          category_slug: newAttrCat,
          key: newAttrKey,
          label: newAttrLabel,
          field_type: newAttrType,
          unit: newAttrUnit,
          options:
            newAttrType === "select"
              ? newAttrOptions
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [],
          is_required: false,
          is_filterable: newAttrType === "select",
          display_order: 20,
          is_active: true,
        },
      });
      setNewAttrKey("");
      setNewAttrLabel("");
      setNewAttrUnit("");
      setNewAttrOptions("");
      await refreshCatalogMetadata();
      setFeedback({
        ok: true,
        text: "Nuevo campo técnico añadido dinámicamente al catálogo sin necesidad de migración.",
      });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "Error al crear atributo." });
    }
  };

  const handleUpdateUserAccount = async (targetId: string, body: Record<string, unknown>) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/users/${targetId}/`, {
        method: "PATCH",
        body,
      });
      await loadUsersAndRoles();
      setFeedback({ ok: true, text: "Cuenta actualizada y registrada en auditoría." });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingOp(() => () => handleUpdateUserAccount(targetId, body));
        setReauthOpen(true);
        return;
      }
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "Operación denegada." });
    }
  };

  const handleCreateFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/admin/cms/faqs/", {
        method: "POST",
        body: { question: newFaqQ, answer: newFaqA, display_order: cmsFaqs.length + 1, is_visible: true },
      });
      setNewFaqQ("");
      setNewFaqA("");
      await loadCms();
      setFeedback({ ok: true, text: "Pregunta frecuente añadida." });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "Error al guardar FAQ." });
    }
  };

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
      <ReauthModal
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          if (pendingOp) void pendingOp();
        }}
      />

      <div
        className="vm-panel"
        style={{
          marginBottom: "var(--vm-space-4)",
          padding: "var(--vm-space-4) var(--vm-space-5)",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          border: "1px solid var(--vm-border-strong)",
        }}
      >
        <div>
          <h1 style={{ marginBottom: "4px", fontSize: "1.75rem" }}>
            Administración y Gobierno de Plataforma
          </h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0, fontSize: "0.925rem" }}>
            Área administrativa independiente · Sesión autenticada como{" "}
            <strong>{user.full_name.replace(/\s*\([^)]*\)\s*$/, "")}</strong> · Rol:{" "}
            <strong>{user.role_name}</strong>
          </p>
        </div>
        <span className="vm-badge vm-badge-accent">Control sin código activo · MFA verificado</span>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`vm-alert ${feedback.ok ? "vm-alert-success" : "vm-alert-error"}`}
          style={{ marginBottom: "var(--vm-space-4)" }}
        >
          {feedback.text}
        </div>
      )}

      <nav
        aria-label="Módulos de administración"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px",
          marginBottom: "var(--vm-space-5)",
          paddingBottom: "var(--vm-space-4)",
          borderBottom: "1px solid var(--vm-border-subtle)",
        }}
      >
        {canConfig && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "config" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("config")}
          >
            Configuración (14 áreas)
          </button>
        )}
        {canConfig && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "analytics" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("analytics")}
          >
            Métricas y escalabilidad
          </button>
        )}
        {canModerate && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "moderation" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("moderation")}
          >
            Moderación e inventario
          </button>
        )}
        {canModerate && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "reports" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("reports")}
          >
            Reportes antifraude
          </button>
        )}
        {canSchema && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "schema" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("schema")}
          >
            Campos y categorías
          </button>
        )}
        {canCms && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "cms" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("cms")}
          >
            Páginas públicas y FAQs
          </button>
        )}
        {canUsers && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "users" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("users")}
          >
            Usuarios y permisos
          </button>
        )}
        {canInternalNotice && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${
              activeTab === "internal_notice" ? "vm-btn-primary" : "vm-btn-secondary"
            }`}
            onClick={() => setTab("internal_notice")}
          >
            Aviso interno exclusivo
          </button>
        )}
      </nav>

      {activeTab === "config" && canConfig && <AdminConfigCenterTab />}
      {activeTab === "analytics" && canConfig && <AdminAnalyticsTab />}

      {activeTab === "reports" && canModerate && (
        <section style={{ display: "grid", gap: "var(--vm-space-4)" }}>
          <h2 style={{ margin: 0 }}>Cola antifraude y reportes ciudadanos ({abuseReports.length})</h2>
          {abuseReports.length === 0 ? (
            <div className="vm-panel">No existen incidencias ni reportes antifraude pendientes.</div>
          ) : (
            abuseReports.map((rep) => (
              <div key={rep.public_id} className="vm-panel" style={{ display: "grid", gap: "10px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                  <div>
                    <strong>{rep.listing_title}</strong> · <span className="vm-mono">{rep.reason}</span>
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <span className="vm-badge">{rep.listing_status}</span>
                    <span className="vm-badge vm-badge-accent">{rep.status}</span>
                  </div>
                </div>
                <p style={{ margin: 0 }}>{rep.details}</p>
                <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  Reportado por: <span className="vm-mono">{rep.reporter_identifier}</span>
                </div>

                {rep.status === "open" && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                    <input
                      type="text"
                      aria-label={`Nota de resolución para reporte ${rep.public_id}`}
                      placeholder="Nota de resolución para auditoría..."
                      className="vm-input"
                      style={{ flex: 1, minWidth: "220px" }}
                      value={reportNotes[rep.public_id] ?? ""}
                      onChange={(e) => setReportNotes({ ...reportNotes, [rep.public_id]: e.target.value })}
                    />
                    <button
                      type="button"
                      className="vm-btn vm-btn-primary vm-btn-sm"
                      onClick={async () => {
                        await apiRequest(`/api/v1/admin/moderation/reports/${rep.public_id}/`, {
                          method: "PATCH",
                          body: { status: "upheld", resolution_notes: reportNotes[rep.public_id] ?? "" },
                        });
                        await loadAbuseReports();
                        setFeedback({ ok: true, text: "Incidencia confirmada y auditada." });
                      }}
                    >
                      Confirmar incidencia
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={async () => {
                        await apiRequest(`/api/v1/admin/moderation/reports/${rep.public_id}/`, {
                          method: "PATCH",
                          body: { status: "dismissed", resolution_notes: reportNotes[rep.public_id] ?? "" },
                        });
                        await loadAbuseReports();
                        setFeedback({ ok: true, text: "Reporte desestimado y auditado." });
                      }}
                    >
                      Desestimar
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {activeTab === "moderation" && canModerate && (
        <section style={{ display: "grid", gap: "var(--vm-space-4)" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            {[
              ["", "Todos"],
              ["pending_moderation", `En revisión (${modCounts.pending_moderation ?? 0})`],
              ["published", `Publicados (${modCounts.published ?? 0})`],
              ["sold", `Vendidos (${modCounts.sold ?? 0})`],
              ["rejected", `Rechazados (${modCounts.rejected ?? 0})`],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`vm-btn vm-btn-sm ${modFilter === val ? "vm-btn-primary" : "vm-btn-ghost"}`}
                onClick={() => setModFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          {modListings.map((item) => (
            <div
              key={item.public_id}
              className="vm-panel"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: "16px",
                alignItems: "center",
              }}
            >
              <div>
                <div style={{ display: "flex", gap: "8px", marginBottom: "6px" }}>
                  <span className="vm-badge">{item.status}</span>
                  {item.is_featured && <span className="vm-badge vm-badge-accent">Destacado</span>}
                </div>
                <h3 style={{ margin: "0 0 4px", fontSize: "1.05rem" }}>{item.title}</h3>
                <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  {formatPrice(item.price_eur)} · {item.city} ({item.province}) · Vendedor:{" "}
                  {item.seller?.display_name}
                </div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end" }}>
                <input
                  type="text"
                  aria-label={`Nota de moderación para ${item.title}`}
                  placeholder="Nota de revisión..."
                  className="vm-input"
                  style={{ maxWidth: "220px", minHeight: "38px" }}
                  value={rejectNotes[item.public_id] ?? ""}
                  onChange={(e) => setRejectNotes({ ...rejectNotes, [item.public_id]: e.target.value })}
                />
                {item.status !== "published" && (
                  <button
                    type="button"
                    onClick={() => void handleModAction(item.public_id, "approve")}
                    className="vm-btn vm-btn-primary vm-btn-sm"
                  >
                    Aprobar
                  </button>
                )}
                {item.status !== "rejected" && (
                  <button
                    type="button"
                    onClick={() => void handleModAction(item.public_id, "reject")}
                    className="vm-btn vm-btn-danger vm-btn-sm"
                  >
                    Rechazar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleToggleFeatured(item.public_id, !item.is_featured)}
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                >
                  {item.is_featured ? "Quitar destacado" : "Destacar"}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {activeTab === "schema" && canSchema && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <form onSubmit={handleCreateDynamicAttr} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
            <h2 style={{ marginTop: 0 }}>Añadir atributo técnico configurable (sin migración)</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
              <div className="vm-field">
                <label htmlFor="da-cat" className="vm-label">Categoría destino</label>
                <select
                  id="da-cat"
                  className="vm-select"
                  value={newAttrCat}
                  onChange={(e) => setNewAttrCat(e.target.value)}
                >
                  {metadata.categories.map((c) => (
                    <option key={c.slug} value={c.slug}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="vm-field">
                <label htmlFor="da-key" className="vm-label">Clave interna (slug)</label>
                <input
                  id="da-key"
                  type="text"
                  required
                  placeholder="ej. autonomia_wltp"
                  className="vm-input vm-mono"
                  value={newAttrKey}
                  onChange={(e) => setNewAttrKey(e.target.value)}
                />
              </div>
              <div className="vm-field">
                <label htmlFor="da-label" className="vm-label">Etiqueta visible</label>
                <input
                  id="da-label"
                  type="text"
                  required
                  placeholder="Ej. Autonomía WLTP"
                  className="vm-input"
                  value={newAttrLabel}
                  onChange={(e) => setNewAttrLabel(e.target.value)}
                />
              </div>
              <div className="vm-field">
                <label htmlFor="da-type" className="vm-label">Tipo de dato</label>
                <select
                  id="da-type"
                  className="vm-select"
                  value={newAttrType}
                  onChange={(e) => setNewAttrType(e.target.value as "text" | "number" | "select")}
                >
                  <option value="text">Texto corto</option>
                  <option value="number">Numérico</option>
                  <option value="select">Lista desplegable</option>
                </select>
              </div>
              <div className="vm-field">
                <label htmlFor="da-unit" className="vm-label">Unidad (opcional)</label>
                <input
                  id="da-unit"
                  type="text"
                  placeholder="km, kWh, cc..."
                  className="vm-input"
                  value={newAttrUnit}
                  onChange={(e) => setNewAttrUnit(e.target.value)}
                />
              </div>
            </div>
            {newAttrType === "select" && (
              <div className="vm-field">
                <label htmlFor="da-opts" className="vm-label">Opciones permitidas (separadas por coma)</label>
                <input
                  id="da-opts"
                  type="text"
                  required
                  placeholder="Opción A, Opción B, Opción C"
                  className="vm-input"
                  value={newAttrOptions}
                  onChange={(e) => setNewAttrOptions(e.target.value)}
                />
              </div>
            )}
            <div>
              <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
                Incorporar campo al esquema
              </button>
            </div>
          </form>

          <section className="vm-panel">
            <h3 style={{ marginTop: 0 }}>Atributos dinámicos activos</h3>
            <div style={{ display: "grid", gap: "8px" }}>
              {metadata.dynamicAttributes.map((attr) => (
                <div
                  key={attr.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    paddingBottom: "8px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                    fontSize: "0.9375rem",
                  }}
                >
                  <span>
                    <strong>{attr.label}</strong> (<code className="vm-mono">{attr.category_slug}.{attr.key}</code>)
                  </span>
                  <span style={{ color: "var(--vm-text-secondary)" }}>
                    {attr.field_type} {attr.unit ? `· ${attr.unit}` : ""} ·{" "}
                    {attr.is_required ? "Obligatorio" : "Opcional"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeTab === "cms" && canCms && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <section className="vm-panel">
            <h2 style={{ marginTop: 0 }}>Páginas públicas informativas y legales del operador</h2>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
              Estas páginas públicas son independientes de la nota interna reservada a administradores.
            </p>
            <div style={{ display: "grid", gap: "12px" }}>
              {cmsPages.map((pg) => (
                <div
                  key={pg.slug}
                  style={{
                    paddingBottom: "12px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <div>
                    <strong>{pg.title}</strong> (<code className="vm-mono">/p/{pg.slug}</code>)
                    <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>{pg.summary}</div>
                  </div>
                  <span className="vm-badge">{pg.is_published ? "Publicada" : "Oculta"}</span>
                </div>
              ))}
            </div>
          </section>

          <form onSubmit={handleCreateFaq} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
            <h2 style={{ marginTop: 0 }}>Añadir pregunta frecuente</h2>
            <div className="vm-field">
              <label htmlFor="faq-q" className="vm-label">Pregunta</label>
              <input
                id="faq-q"
                type="text"
                required
                className="vm-input"
                value={newFaqQ}
                onChange={(e) => setNewFaqQ(e.target.value)}
              />
            </div>
            <div className="vm-field">
              <label htmlFor="faq-a" className="vm-label">Respuesta</label>
              <textarea
                id="faq-a"
                required
                className="vm-textarea"
                value={newFaqA}
                onChange={(e) => setNewFaqA(e.target.value)}
              />
            </div>
            <div>
              <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
                Publicar FAQ
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "users" && canUsers && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <section className="vm-panel">
            <h2 style={{ marginTop: 0 }}>Directorio de cuentas y control de acceso</h2>
            <div style={{ display: "grid", gap: "12px" }}>
              {usersList.map((u) => (
                <div
                  key={u.public_id}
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
                  <div>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                      <strong>{u.full_name}</strong>
                      <span className="vm-mono" style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                        {u.email}
                      </span>
                      <span
                        className={`vm-badge ${u.account_status === "active" ? "vm-badge-accent" : "vm-badge-sold"}`}
                      >
                        {u.account_status === "active" ? "Cuenta activa" : "Suspendida"}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                      Rol: <strong>{u.role_name}</strong> · Doble verificación MFA:{" "}
                      <strong>{u.mfa_enabled ? "Activa" : "No configurada"}</strong>
                    </div>
                  </div>

                  {u.public_id !== user.public_id && hasPerm("users.manage_accounts") && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                      {u.seller_type === "dealer" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateUserAccount(u.public_id, {
                              dealer_verified: !u.dealer_verified,
                            })
                          }
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                        >
                          {u.dealer_verified ? "Retirar verificación" : "Verificar concesionario"}
                        </button>
                      )}
                      {hasPerm("users.manage_roles") && (
                        <select
                          aria-label={`Cambiar rol de ${u.email}`}
                          className="vm-select"
                          style={{ minHeight: "38px", width: "auto", minWidth: "185px" }}
                          value={u.role_slug}
                          onChange={(e) =>
                            void handleUpdateUserAccount(u.public_id, { role_slug: e.target.value })
                          }
                        >
                          {rolesList.map((r) => (
                            <option key={r.slug} value={r.slug}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateUserAccount(u.public_id, {
                            account_status: u.account_status === "active" ? "suspended" : "active",
                          })
                        }
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                      >
                        {u.account_status === "active" ? "Suspender" : "Reactivar"}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="vm-panel">
            <h3 style={{ marginTop: 0 }}>Matriz activa de roles</h3>
            <div style={{ display: "grid", gap: "10px" }}>
              {rolesList.map((r) => (
                <div
                  key={r.slug}
                  style={{ paddingBottom: "10px", borderBottom: "1px solid var(--vm-border-subtle)" }}
                >
                  <strong>{r.name}</strong> (<code className="vm-mono">{r.slug}</code> · Nivel {r.hierarchy_level} · MFA{" "}
                  {r.requires_mfa ? "obligatorio" : "opcional"})
                  <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>{r.description}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeTab === "internal_notice" && canInternalNotice && <AdminInternalNoticeTab />}
    </div>
  );
};
