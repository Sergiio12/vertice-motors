import React, { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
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
  listing_status_label?: string;
  reporter_identifier: string;
  reason: string;
  reason_label?: string;
  details: string;
  status: string;
  status_label?: string;
  resolution_notes: string;
  resolved_at: string | null;
  created_at: string;
}

const LISTING_STATUS_ES: Record<string, string> = {
  draft: "Borrador",
  pending_moderation: "Pendiente de revisión",
  published: "Publicado",
  paused: "Pausado",
  sold: "Vendido",
  rejected: "Devuelto para corrección",
  withdrawn: "Retirado",
};

const REPORT_REASON_ES: Record<string, string> = {
  precio_enganoso: "Precio o condiciones engañosas",
  kilometraje_manipulado: "Inconsistencia de kilometraje o historial",
  suplantacion: "Suplantación o fotografías ajenas",
  datos_incorrectos: "Datos erróneos del vehículo",
  otro: "Otra incidencia comunicada",
};

const REPORT_STATUS_ES: Record<string, string> = {
  open: "Pendiente de revisión",
  upheld: "Confirmado y aplicado",
  dismissed: "Desestimado",
};

const FIELD_TYPE_ES: Record<string, string> = {
  text: "Texto corto",
  number: "Valor numérico",
  select: "Lista de opciones",
  boolean: "Sí / No",
};

const MOD_ACTION_CONFIRMATION_ES: Record<"approve" | "reject" | "withdraw", string> = {
  approve: "Anuncio aprobado y publicado en el escaparate.",
  reject: "Anuncio devuelto al vendedor con indicaciones de mejora.",
  withdraw: "Anuncio retirado del catálogo público.",
};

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

  // Alta funcional de nueva característica para fichas de vehículos (clave generada por el servidor)
  const [newAttrCat, setNewAttrCat] = useState("coches");
  const [newAttrLabel, setNewAttrLabel] = useState("");
  const [newAttrType, setNewAttrType] = useState<"text" | "number" | "select">("text");
  const [newAttrUnit, setNewAttrUnit] = useState("");
  const [newAttrOptions, setNewAttrOptions] = useState("");

  // Alta funcional de nueva marca oficial en el catálogo (identificador generado por el servidor)
  const [newBrandName, setNewBrandName] = useState("");
  const [newBrandCountry, setNewBrandCountry] = useState("");
  const [newBrandCategories, setNewBrandCategories] = useState<string[]>(["coches"]);

  // Alta funcional de pregunta frecuente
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
        <div className="vm-panel">Cargando panel de gestión comercial...</div>
      </div>
    );
  }

  const anyAdminAccess =
    canModerate || canConfig || canSchema || canCms || canUsers || canInternalNotice;

  if (!user || !anyAdminAccess) {
    return <Navigate to="/" replace />;
  }

  const categoryNameBySlug = Object.fromEntries(
    (metadata?.categories ?? []).map((c) => [c.slug, c.name])
  );

  const handleModAction = async (publicId: string, action: "approve" | "reject" | "withdraw") => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/transition/`, {
        method: "POST",
        body: { action, notes: rejectNotes[publicId] ?? "" },
      });
      await loadModeration();
      setFeedback({ ok: true, text: MOD_ACTION_CONFIRMATION_ES[action] });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo actualizar el estado del anuncio.",
      });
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
      setNewAttrLabel("");
      setNewAttrUnit("");
      setNewAttrOptions("");
      await refreshCatalogMetadata();
      setFeedback({
        ok: true,
        text: "Nueva característica añadida y disponible de inmediato en las fichas de vehículos.",
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo guardar la característica.",
      });
    }
  };

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/admin/catalog/brands/", {
        method: "POST",
        body: {
          name: newBrandName,
          country_origin: newBrandCountry,
          category_slugs: newBrandCategories.length > 0 ? newBrandCategories : ["coches"],
          is_active: true,
        },
      });
      setNewBrandName("");
      setNewBrandCountry("");
      await refreshCatalogMetadata();
      setFeedback({
        ok: true,
        text: "Nueva marca incorporada al catálogo de la tienda.",
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo incorporar la marca.",
      });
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
      setFeedback({ ok: true, text: "Cuenta actualizada correctamente." });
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
        body: {
          question: newFaqQ,
          answer: newFaqA,
          display_order: cmsFaqs.length + 1,
          is_visible: true,
        },
      });
      setNewFaqQ("");
      setNewFaqA("");
      await loadCms();
      setFeedback({ ok: true, text: "Pregunta frecuente publicada en la ayuda." });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo guardar la pregunta frecuente.",
      });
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
            Gestión Comercial de la Tienda
          </h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0, fontSize: "0.925rem" }}>
            Panel de administración funcional · Sesión iniciada como{" "}
            <strong>{user.full_name.replace(/\s*\([^)]*\)\s*$/, "")}</strong> · Perfil:{" "}
            <strong>{user.role_name}</strong>
          </p>
        </div>
        <span className="vm-badge vm-badge-accent">Gestión funcional activa · Acceso verificado</span>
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
            Personalización y reglas
          </button>
        )}
        {canConfig && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "analytics" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("analytics")}
          >
            Resumen comercial
          </button>
        )}
        {canModerate && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "moderation" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("moderation")}
          >
            Revisión de anuncios
          </button>
        )}
        {canModerate && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "reports" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("reports")}
          >
            Avisos de usuarios
          </button>
        )}
        {canSchema && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "schema" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("schema")}
          >
            Características y marcas
          </button>
        )}
        {canCms && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "cms" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("cms")}
          >
            Páginas informativas y ayuda
          </button>
        )}
        {canUsers && (
          <button
            type="button"
            className={`vm-btn vm-btn-sm ${activeTab === "users" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => setTab("users")}
          >
            Cuentas de usuarios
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
          <h2 style={{ margin: 0 }}>Avisos e incidencias comunicados por usuarios ({abuseReports.length})</h2>
          {abuseReports.length === 0 ? (
            <div className="vm-panel">No existen avisos ni incidencias pendientes de revisar.</div>
          ) : (
            abuseReports.map((rep) => (
              <div key={rep.public_id} className="vm-panel" style={{ display: "grid", gap: "10px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                  <div>
                    <strong>{rep.listing_title}</strong> ·{" "}
                    <span>{rep.reason_label ?? REPORT_REASON_ES[rep.reason] ?? "Incidencia reportada"}</span>
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <span className="vm-badge">
                      {rep.listing_status_label ?? LISTING_STATUS_ES[rep.listing_status] ?? "En revisión"}
                    </span>
                    <span className="vm-badge vm-badge-accent">
                      {rep.status_label ?? REPORT_STATUS_ES[rep.status] ?? "Pendiente"}
                    </span>
                  </div>
                </div>
                <p style={{ margin: 0 }}>{rep.details}</p>
                <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  Comunicado por: <strong>{rep.reporter_identifier}</strong>
                </div>

                {rep.status === "open" && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                    <input
                      type="text"
                      aria-label={`Nota de resolución para aviso ${rep.public_id}`}
                      placeholder="Explicación de la decisión adoptada..."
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
                        setFeedback({ ok: true, text: "Incidencia confirmada y gestionada." });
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
                        setFeedback({ ok: true, text: "Aviso desestimado tras comprobación." });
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
              ["rejected", `Devueltos (${modCounts.rejected ?? 0})`],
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
                <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                  <span className="vm-badge">
                    {item.status_label ?? LISTING_STATUS_ES[item.status] ?? "En catálogo"}
                  </span>
                  <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                    {item.category_name} · {item.city}
                  </span>
                </div>
                <strong style={{ fontSize: "1.1rem" }}>{item.title}</strong>
                <div
                  className="vm-mono"
                  style={{ fontWeight: 700, color: "var(--vm-accent-ink)", marginTop: "2px" }}
                >
                  {formatPrice(item.price_eur)} · {item.year} · {item.mileage_km.toLocaleString("es-ES")} km
                </div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end" }}>
                <input
                  type="text"
                  aria-label={`Nota de revisión para ${item.title}`}
                  placeholder="Observaciones para el vendedor..."
                  className="vm-input"
                  style={{ maxWidth: "240px", minHeight: "38px" }}
                  value={rejectNotes[item.public_id] ?? ""}
                  onChange={(e) => setRejectNotes({ ...rejectNotes, [item.public_id]: e.target.value })}
                />
                {item.status === "pending_moderation" && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleModAction(item.public_id, "approve")}
                      className="vm-btn vm-btn-primary vm-btn-sm"
                    >
                      Aprobar y publicar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleModAction(item.public_id, "reject")}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Solicitar corrección
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void handleToggleFeatured(item.public_id, !item.is_featured)}
                  className={`vm-btn vm-btn-sm ${item.is_featured ? "vm-btn-primary" : "vm-btn-ghost"}`}
                >
                  {item.is_featured ? "★ Destacado en portada" : "☆ Destacar"}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {activeTab === "schema" && canSchema && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "var(--vm-space-5)",
            }}
          >
            <form onSubmit={handleCreateDynamicAttr} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
              <div>
                <h2 style={{ marginTop: 0, marginBottom: "4px", fontSize: "1.25rem" }}>
                  Añadir característica a las fichas de vehículos
                </h2>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  Escriba únicamente el nombre comercial del dato; la plataforma lo incorpora automáticamente a los formularios y fichas.
                </p>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "12px",
                }}
              >
                <div className="vm-field">
                  <label className="vm-label" htmlFor="da-cat">
                    Tipo de vehículo
                  </label>
                  <select
                    id="da-cat"
                    className="vm-select"
                    value={newAttrCat}
                    onChange={(e) => setNewAttrCat(e.target.value)}
                  >
                    {metadata?.categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="vm-field">
                  <label className="vm-label" htmlFor="da-label">
                    Nombre de la característica
                  </label>
                  <input
                    id="da-label"
                    type="text"
                    required
                    className="vm-input"
                    placeholder="Ej. Autonomía homologada"
                    value={newAttrLabel}
                    onChange={(e) => setNewAttrLabel(e.target.value)}
                  />
                </div>
                <div className="vm-field">
                  <label className="vm-label" htmlFor="da-type">
                    Formato de respuesta
                  </label>
                  <select
                    id="da-type"
                    className="vm-select"
                    value={newAttrType}
                    onChange={(e) => setNewAttrType(e.target.value as "text" | "number" | "select")}
                  >
                    <option value="text">Texto corto</option>
                    <option value="number">Valor numérico</option>
                    <option value="select">Lista de opciones</option>
                  </select>
                </div>
                <div className="vm-field">
                  <label className="vm-label" htmlFor="da-unit">
                    Unidad de medida (opcional)
                  </label>
                  <input
                    id="da-unit"
                    type="text"
                    className="vm-input"
                    placeholder="Ej. km, kWh, plazas"
                    value={newAttrUnit}
                    onChange={(e) => setNewAttrUnit(e.target.value)}
                  />
                </div>
              </div>
              {newAttrType === "select" && (
                <div className="vm-field">
                  <label className="vm-label" htmlFor="da-opts">
                    Opciones disponibles (separadas por comas)
                  </label>
                  <input
                    id="da-opts"
                    type="text"
                    className="vm-input"
                    placeholder="Ej. Tracción total, Tracción trasera, Tracción delantera"
                    value={newAttrOptions}
                    onChange={(e) => setNewAttrOptions(e.target.value)}
                  />
                </div>
              )}
              <div>
                <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
                  Guardar característica
                </button>
              </div>
            </form>

            <form
              onSubmit={handleCreateBrand}
              className="vm-panel"
              style={{ display: "grid", gap: "14px", alignContent: "start" }}
            >
              <div>
                <h2 style={{ marginTop: 0, marginBottom: "4px", fontSize: "1.25rem" }}>
                  Incorporar nueva marca oficial
                </h2>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  Añada fabricantes de coches o motocicletas para que los vendedores puedan seleccionarlos al publicar.
                </p>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                  gap: "12px",
                }}
              >
                <div className="vm-field">
                  <label className="vm-label" htmlFor="nb-name">
                    Nombre de la marca
                  </label>
                  <input
                    id="nb-name"
                    type="text"
                    required
                    className="vm-input"
                    placeholder="Ej. Alpine, Aprilia..."
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                  />
                </div>
                <div className="vm-field">
                  <label className="vm-label" htmlFor="nb-country">
                    País de origen
                  </label>
                  <input
                    id="nb-country"
                    type="text"
                    className="vm-input"
                    placeholder="Ej. Francia, Italia..."
                    value={newBrandCountry}
                    onChange={(e) => setNewBrandCountry(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
                <span className="vm-label" style={{ margin: 0 }}>
                  Disponible en:
                </span>
                {metadata?.categories.map((cat) => {
                  const checked = newBrandCategories.includes(cat.slug);
                  return (
                    <label
                      key={cat.slug}
                      style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setNewBrandCategories((prev) =>
                            e.target.checked
                              ? [...prev, cat.slug]
                              : prev.filter((item) => item !== cat.slug)
                          );
                        }}
                      />
                      <span>{cat.name}</span>
                    </label>
                  );
                })}
              </div>
              <div>
                <button type="submit" className="vm-btn vm-btn-secondary vm-btn-sm">
                  Incorporar marca
                </button>
              </div>
            </form>
          </div>

          <section className="vm-panel">
            <h3 style={{ marginTop: 0 }}>Características activas en las fichas</h3>
            <div style={{ display: "grid", gap: "8px" }}>
              {metadata?.dynamicAttributes.map((attr) => {
                const catTitle =
                  attr.category_name ?? categoryNameBySlug[attr.category_slug] ?? "Vehículos";
                const typeTitle =
                  attr.field_type_label ?? FIELD_TYPE_ES[attr.field_type] ?? "Texto corto";
                return (
                  <div
                    key={attr.id}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                      paddingBottom: "8px",
                      borderBottom: "1px solid var(--vm-border-subtle)",
                      fontSize: "0.9375rem",
                    }}
                  >
                    <span>
                      <span className="vm-badge" style={{ marginRight: "8px" }}>
                        {catTitle}
                      </span>
                      <strong>{attr.label}</strong>
                    </span>
                    <span style={{ color: "var(--vm-text-secondary)" }}>
                      {typeTitle} {attr.unit ? `(${attr.unit})` : ""} ·{" "}
                      {attr.is_required ? "Obligatorio al publicar" : "Opcional"}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {activeTab === "cms" && canCms && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <section className="vm-panel" style={{ display: "grid", gap: "16px" }}>
            <h2 style={{ marginTop: 0 }}>Páginas informativas de la tienda</h2>
            {cmsPages.map((pg) => (
              <div
                key={pg.slug}
                style={{
                  padding: "14px",
                  background: "var(--vm-bg-elevated)",
                  borderRadius: "var(--vm-radius-md)",
                  display: "grid",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <strong>{pg.title}</strong>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <Link
                      to={`/p/${pg.slug}`}
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                    >
                      Ver en la tienda
                    </Link>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={async () => {
                        await apiRequest(`/api/v1/admin/cms/pages/${pg.slug}/`, {
                          method: "PATCH",
                          body: {
                            title: pg.title,
                            summary: pg.summary,
                            body_markdown: pg.body_markdown,
                          },
                        });
                        setFeedback({ ok: true, text: `Página '${pg.title}' guardada con éxito.` });
                      }}
                    >
                      Guardar cambios
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  aria-label={`Título de ${pg.title}`}
                  className="vm-input"
                  value={pg.title}
                  onChange={(e) =>
                    setCmsPages((prev) =>
                      prev.map((item) =>
                        item.slug === pg.slug ? { ...item, title: e.target.value } : item
                      )
                    )
                  }
                />
                <textarea
                  rows={4}
                  aria-label={`Contenido de ${pg.title}`}
                  className="vm-textarea"
                  value={pg.body_markdown}
                  onChange={(e) =>
                    setCmsPages((prev) =>
                      prev.map((item) =>
                        item.slug === pg.slug ? { ...item, body_markdown: e.target.value } : item
                      )
                    )
                  }
                />
              </div>
            ))}
          </section>

          <form onSubmit={handleCreateFaq} className="vm-panel" style={{ display: "grid", gap: "12px" }}>
            <h3 style={{ marginTop: 0 }}>Añadir nueva pregunta frecuente</h3>
            <div className="vm-field">
              <label className="vm-label" htmlFor="faq-q">
                Pregunta habitual del cliente
              </label>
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
              <label className="vm-label" htmlFor="faq-a">
                Respuesta clara
              </label>
              <textarea
                id="faq-a"
                rows={3}
                required
                className="vm-textarea"
                value={newFaqA}
                onChange={(e) => setNewFaqA(e.target.value)}
              />
            </div>
            <div>
              <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
                Publicar pregunta frecuente
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "users" && canUsers && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <section className="vm-panel">
            <h2 style={{ marginTop: 0 }}>Directorio de cuentas de usuarios</h2>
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
                      <strong>{u.full_name.replace(/\s*\([^)]*\)\s*$/, "")}</strong>
                      <span style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                        {u.email}
                      </span>
                      <span
                        className={`vm-badge ${u.account_status === "active" ? "vm-badge-accent" : "vm-badge-sold"}`}
                      >
                        {u.account_status === "active" ? "Cuenta activa" : "Suspendida"}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                      Perfil: <strong>{u.role_name}</strong> · Doble verificación:{" "}
                      <strong>{u.mfa_enabled ? "Activa" : "No configurada"}</strong>
                    </div>
                  </div>

                  {u.public_id !== user.public_id && hasPerm("users.manage_accounts") && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                      {u.seller_type === "dealer" && u.role_slug === "seller" && (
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
                          aria-label={`Cambiar perfil de ${u.email}`}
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
            <h3 style={{ marginTop: 0 }}>Perfiles de usuario disponibles</h3>
            <div style={{ display: "grid", gap: "10px" }}>
              {rolesList.map((r) => (
                <div
                  key={r.slug}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    paddingBottom: "10px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <div>
                    <strong>{r.name}</strong>
                    <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                      {r.description}
                    </div>
                  </div>
                  <span className="vm-badge">
                    {r.requires_mfa ? "Doble verificación obligatoria" : "Acceso con contraseña"}
                  </span>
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
