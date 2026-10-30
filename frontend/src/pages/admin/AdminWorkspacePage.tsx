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

const MOD_ACTION_CONFIRMATION_ES: Record<"approve" | "reject" | "withdraw" | "draft", string> = {
  approve: "Anuncio aprobado y publicado en el escaparate.",
  reject: "Solicitud rechazada con indicaciones para el usuario.",
  withdraw: "Anuncio retirado del catálogo público.",
  draft: "Anuncio movido a estado borrador (oculto para usuarios).",
};

export const AdminWorkspacePage: React.FC = () => {
  const { user, loading, hasPerm } = useAuth();
  const { formatPrice, formatMileage, metadata, refreshCatalogMetadata } = usePlatform();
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
  const [modSearch, setModSearch] = useState<string>("");
  const [confirmModDeleteId, setConfirmModDeleteId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [abuseReports, setAbuseReports] = useState<AbuseReportItem[]>([]);
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState<string>("");
  const [confirmUserDeleteId, setConfirmUserDeleteId] = useState<string | null>(null);
  const [confirmAttrDeleteId, setConfirmAttrDeleteId] = useState<number | null>(null);
  const [confirmBrandDeleteId, setConfirmBrandDeleteId] = useState<number | null>(null);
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
    const handleLoadError = (err: unknown) => {
      setFeedback({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudieron cargar los datos de administración.",
      });
    };
    if (activeTab === "moderation") void loadModeration().catch(handleLoadError);
    if (activeTab === "reports") void loadAbuseReports().catch(handleLoadError);
    if (activeTab === "users") void loadUsersAndRoles().catch(handleLoadError);
    if (activeTab === "cms") void loadCms().catch(handleLoadError);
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

  const handleModAction = async (
    publicId: string,
    action: "approve" | "reject" | "withdraw" | "draft"
  ) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/moderation/listings/${publicId}/decision/`, {
        method: "POST",
        body: { decision: action, notes: rejectNotes[publicId] ?? "" },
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
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "10px", alignItems: "center" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              {[
                ["", "Todos"],
                ["pending_moderation", `Solicitudes pendientes (${modCounts.pending_moderation ?? 0})`],
                ["published", `Publicados (${modCounts.published ?? 0})`],
                ["draft", `Borradores (${modCounts.draft ?? 0})`],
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

            <input
              type="search"
              aria-label="Filtrar anuncios en moderación"
              className="vm-input"
              placeholder="Buscar por título, marca o ciudad..."
              value={modSearch}
              onChange={(e) => setModSearch(e.target.value)}
              style={{ maxWidth: "290px", minHeight: "40px" }}
            />
          </div>

          {modListings
            .filter((item) => {
              const q = modSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                item.title.toLowerCase().includes(q) ||
                (item.brand_name ?? "").toLowerCase().includes(q) ||
                (item.city ?? "").toLowerCase().includes(q)
              );
            })
            .map((item) => {
            const thumbUrl = item.primary_image || item.cover_image_url;
            const isPending = item.status === "pending_moderation";
            const locationLabel =
              item.city && item.province && item.city.trim().toLowerCase() !== item.province.trim().toLowerCase()
                ? `${item.city} (${item.province})`
                : item.city;

            return (
              <div
                key={item.public_id}
                className="vm-panel"
                style={{
                  display: "grid",
                  gap: "14px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px",
                  }}
                >
                  <div style={{ display: "flex", gap: "14px", alignItems: "center", minWidth: 0, flex: "1 1 320px" }}>
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={item.title}
                        style={{
                          width: "96px",
                          height: "68px",
                          objectFit: "cover",
                          borderRadius: "var(--vm-radius-md)",
                          flexShrink: 0,
                          border: "1px solid var(--vm-border-subtle)",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: "96px",
                          height: "68px",
                          borderRadius: "var(--vm-radius-md)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "0.75rem",
                          color: "var(--vm-text-secondary)",
                          flexShrink: 0,
                          textAlign: "center",
                          padding: "4px",
                        }}
                      >
                        Sin foto
                      </div>
                    )}

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                        <span className={`vm-badge ${isPending ? "vm-badge-accent" : ""}`}>
                          {item.status_label ?? LISTING_STATUS_ES[item.status] ?? "En catálogo"}
                        </span>
                        {item.seller_badge_es && (
                          <span className="vm-badge">{item.seller_badge_es}</span>
                        )}
                        {isPending && item.moderation_readiness_es && (
                          <span className="vm-badge vm-badge-accent">{item.moderation_readiness_es}</span>
                        )}
                        <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                          {item.category_name} · {locationLabel}
                        </span>
                      </div>

                      <strong style={{ fontSize: "1.075rem", display: "block" }}>{item.title}</strong>

                      <div
                        className="vm-mono"
                        style={{ fontWeight: 700, color: "var(--vm-accent-ink)", marginTop: "2px" }}
                      >
                        {formatPrice(item.price_eur)} · {item.year} · {formatMileage(item.mileage_km)}
                      </div>

                      {item.moderation_hints_es && item.moderation_hints_es.length > 0 && (
                        <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                          {item.moderation_hints_es.join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                    <Link
                      to={`/vehiculo/${item.slug}`}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Ver / Editar
                    </Link>
                    {item.status !== "draft" && (
                      <button
                        type="button"
                        onClick={() => void handleModAction(item.public_id, "draft")}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                      >
                        Pasar a borrador
                      </button>
                    )}
                    {item.status === "draft" && (
                      <button
                        type="button"
                        onClick={() => void handleModAction(item.public_id, "approve")}
                        className="vm-btn vm-btn-primary vm-btn-sm"
                      >
                        Publicar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleFeatured(item.public_id, !item.is_featured)}
                      className={`vm-btn vm-btn-sm ${item.is_featured ? "vm-btn-primary" : "vm-btn-ghost"}`}
                    >
                      {item.is_featured ? "★ Destacado" : "☆ Destacar"}
                    </button>
                    {confirmModDeleteId !== item.public_id ? (
                      <button
                        type="button"
                        onClick={() => setConfirmModDeleteId(item.public_id)}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        style={{ color: "var(--vm-status-danger)" }}
                      >
                        Eliminar
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/v1/seller/listings/${item.public_id}/`, {
                              method: "DELETE",
                            });
                            setConfirmModDeleteId(null);
                            await loadModeration();
                            setFeedback({ ok: true, text: "Anuncio eliminado permanentemente." });
                          }}
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmModDeleteId(null)}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                        >
                          Cancelar
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isPending && (
                  <div
                    style={{
                      paddingTop: "12px",
                      borderTop: "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                      <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                        Notas rápidas para el vendedor:
                      </span>
                      {[
                        "Añadir fotografías exteriores e interiores nítidas",
                        "Detallar historial de revisiones y mantenimiento",
                        "Confirmar kilometraje e importe anunciado",
                      ].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ fontSize: "0.78rem", minHeight: "32px", paddingBlock: "4px" }}
                          onClick={() =>
                            setRejectNotes({
                              ...rejectNotes,
                              [item.public_id]: suggestion,
                            })
                          }
                        >
                          + {suggestion}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                      <input
                        type="text"
                        aria-label={`Nota de revisión para ${item.title}`}
                        placeholder="Indique qué debe corregir o ampliar el vendedor (opcional al aprobar)..."
                        className="vm-input"
                        style={{ flex: "1 1 280px", minHeight: "40px" }}
                        value={rejectNotes[item.public_id] ?? ""}
                        onChange={(e) => setRejectNotes({ ...rejectNotes, [item.public_id]: e.target.value })}
                      />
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
                    </div>
                  </div>
                )}
              </div>
            );
          })}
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
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                      <span style={{ color: "var(--vm-text-secondary)", fontSize: "0.85rem" }}>
                        {typeTitle} {attr.unit ? `(${attr.unit})` : ""} ·{" "}
                        {attr.is_required ? "Obligatorio al publicar" : "Opcional"}
                      </span>
                      {typeof attr.id === "number" && (
                        <>
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            style={{ minHeight: "32px", padding: "3px 10px", fontSize: "0.78rem" }}
                            onClick={async () => {
                              try {
                                await apiRequest(`/api/v1/admin/catalog/attributes/${attr.id}/`, {
                                  method: "PATCH",
                                  body: { is_required: !attr.is_required },
                                });
                                await refreshCatalogMetadata();
                                setFeedback({
                                  ok: true,
                                  text: `Característica «${attr.label}» actualizada.`,
                                });
                              } catch (err) {
                                setFeedback({
                                  ok: false,
                                  text:
                                    err instanceof ApiRequestError
                                      ? err.message
                                      : "No se pudo actualizar la característica.",
                                });
                              }
                            }}
                          >
                            {attr.is_required ? "Hacer opcional" : "Hacer obligatorio"}
                          </button>

                          {confirmAttrDeleteId !== attr.id ? (
                            <button
                              type="button"
                              aria-label={`Retirar característica ${attr.label}`}
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{
                                minHeight: "32px",
                                padding: "3px 10px",
                                fontSize: "0.78rem",
                                color: "var(--vm-status-danger)",
                              }}
                              onClick={() => setConfirmAttrDeleteId(attr.id)}
                            >
                              Retirar
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                aria-label={`Confirmar retirada de ${attr.label}`}
                                className="vm-btn vm-btn-secondary vm-btn-sm"
                                style={{
                                  minHeight: "32px",
                                  padding: "3px 10px",
                                  fontSize: "0.78rem",
                                  borderColor: "var(--vm-status-danger)",
                                  color: "var(--vm-status-danger)",
                                }}
                                onClick={async () => {
                                  try {
                                    await apiRequest(`/api/v1/admin/catalog/attributes/${attr.id}/`, {
                                      method: "DELETE",
                                    });
                                    setConfirmAttrDeleteId(null);
                                    await refreshCatalogMetadata();
                                    setFeedback({
                                      ok: true,
                                      text: `Característica «${attr.label}» retirada de las fichas.`,
                                    });
                                  } catch (err) {
                                    setConfirmAttrDeleteId(null);
                                    setFeedback({
                                      ok: false,
                                      text:
                                        err instanceof ApiRequestError
                                          ? err.message
                                          : "No se pudo retirar la característica.",
                                    });
                                  }
                                }}
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                className="vm-btn vm-btn-ghost vm-btn-sm"
                                style={{ minHeight: "32px", padding: "3px 10px", fontSize: "0.78rem" }}
                                onClick={() => setConfirmAttrDeleteId(null)}
                              >
                                Cancelar
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="vm-panel">
            <h3 style={{ marginTop: 0 }}>Marcas oficiales registradas</h3>
            <div style={{ display: "grid", gap: "8px" }}>
              {(metadata?.brands ?? []).map((br) => (
                <div
                  key={br.slug}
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
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <strong>{br.name}</strong>
                    {br.country_origin && (
                      <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                        ({br.country_origin})
                      </span>
                    )}
                    {(br.category_slugs ?? []).map((cs) => (
                      <span key={cs} className="vm-badge" style={{ fontSize: "0.75rem" }}>
                        {categoryNameBySlug[cs] ?? cs}
                      </span>
                    ))}
                  </div>

                  {typeof br.id === "number" && (
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      {confirmBrandDeleteId !== br.id ? (
                        <button
                          type="button"
                          aria-label={`Retirar marca ${br.name}`}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{
                            minHeight: "32px",
                            padding: "3px 10px",
                            fontSize: "0.78rem",
                            color: "var(--vm-status-danger)",
                          }}
                          onClick={() => setConfirmBrandDeleteId(br.id)}
                        >
                          Retirar
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            aria-label={`Confirmar retirada de ${br.name}`}
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{
                              minHeight: "32px",
                              padding: "3px 10px",
                              fontSize: "0.78rem",
                              borderColor: "var(--vm-status-danger)",
                              color: "var(--vm-status-danger)",
                            }}
                            onClick={async () => {
                              try {
                                await apiRequest(`/api/v1/admin/catalog/brands/${br.id}/`, {
                                  method: "DELETE",
                                });
                                setConfirmBrandDeleteId(null);
                                await refreshCatalogMetadata();
                                setFeedback({
                                  ok: true,
                                  text: `Marca «${br.name}» retirada del catálogo.`,
                                });
                              } catch (err) {
                                setConfirmBrandDeleteId(null);
                                setFeedback({
                                  ok: false,
                                  text:
                                    err instanceof ApiRequestError
                                      ? err.message
                                      : "No se pudo retirar la marca porque tiene vehículos asociados.",
                                });
                              }
                            }}
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            style={{ minHeight: "32px", padding: "3px 10px", fontSize: "0.78rem" }}
                            onClick={() => setConfirmBrandDeleteId(null)}
                          >
                            Cancelar
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeTab === "cms" && canCms && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <section className="vm-panel" style={{ display: "grid", gap: "16px" }}>
            <div>
              <h2 style={{ marginTop: 0, marginBottom: "4px" }}>Páginas informativas de la tienda</h2>
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                Edite libremente el texto legal y corporativo en español. Use los botones de apoyo si desea añadir apartados o listas sin necesidad de códigos.
              </p>
            </div>
            {cmsPages.map((pg) => {
              const appendSnippet = (snippet: string) => {
                setCmsPages((prev) =>
                  prev.map((item) =>
                    item.slug === pg.slug
                      ? {
                          ...item,
                          body_markdown: `${item.body_markdown.trimEnd()}\n\n${snippet}`,
                        }
                      : item
                  )
                );
              };

              return (
                <div
                  key={pg.slug}
                  style={{
                    padding: "16px",
                    background: "var(--vm-bg-elevated)",
                    borderRadius: "var(--vm-radius-md)",
                    border: "1px solid var(--vm-border-subtle)",
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                    <strong>{pg.title}</strong>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                      <Link
                        to={`/p/${pg.slug}`}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                      >
                        Ver en la tienda
                      </Link>
                      <button
                        type="button"
                        className="vm-btn vm-btn-primary vm-btn-sm"
                        onClick={async () => {
                          await apiRequest(`/api/v1/admin/cms/pages/${pg.slug}/`, {
                            method: "PATCH",
                            body: {
                              title: pg.title,
                              summary: pg.summary,
                              body_markdown: pg.body_markdown,
                            },
                          });
                          setFeedback({ ok: true, text: `Página «${pg.title}» guardada con éxito.` });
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
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                    <span style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                      Insertar formato rápido:
                    </span>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      style={{ fontSize: "0.78rem", minHeight: "30px", paddingBlock: "3px" }}
                      onClick={() => appendSnippet("## Nuevo apartado informativo")}
                    >
                      + Subtítulo
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      style={{ fontSize: "0.78rem", minHeight: "30px", paddingBlock: "3px" }}
                      onClick={() => appendSnippet("**Dato importante para el cliente:** escriba aquí el detalle.")}
                    >
                      + Frase destacada
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      style={{ fontSize: "0.78rem", minHeight: "30px", paddingBlock: "3px" }}
                      onClick={() => appendSnippet("- Primer punto claro\n- Segundo punto claro")}
                    >
                      + Lista de puntos
                    </button>
                  </div>
                  <textarea
                    rows={5}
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
              );
            })}
          </section>

          <section className="vm-panel" style={{ display: "grid", gap: "14px" }}>
            <div>
              <h2 style={{ marginTop: 0, marginBottom: "4px" }}>Preguntas frecuentes publicadas ({cmsFaqs.length})</h2>
              <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                Respuestas visibles en portada y en la ayuda de la tienda para resolver dudas habituales de clientes.
              </p>
            </div>

            {cmsFaqs.length === 0 ? (
              <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
                Todavía no hay preguntas frecuentes registradas.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "12px" }}>
                {cmsFaqs.map((faq) => (
                  <div
                    key={faq.id}
                    style={{
                      padding: "14px",
                      background: "var(--vm-bg-elevated)",
                      borderRadius: "var(--vm-radius-md)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "8px",
                    }}
                  >
                    <input
                      type="text"
                      aria-label={`Pregunta frecuente: ${faq.question}`}
                      className="vm-input"
                      value={faq.question}
                      onChange={(e) =>
                        setCmsFaqs((prev) =>
                          prev.map((f) => (f.id === faq.id ? { ...f, question: e.target.value } : f))
                        )
                      }
                    />
                    <textarea
                      rows={2}
                      aria-label={`Respuesta para: ${faq.question}`}
                      className="vm-textarea"
                      value={faq.answer}
                      onChange={(e) =>
                        setCmsFaqs((prev) =>
                          prev.map((f) => (f.id === faq.id ? { ...f, answer: e.target.value } : f))
                        )
                      }
                    />
                    <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={async () => {
                          await apiRequest(`/api/v1/admin/cms/faqs/${faq.id}/`, {
                            method: "PATCH",
                            body: {
                              question: faq.question,
                              answer: faq.answer,
                              is_visible: faq.is_visible,
                            },
                          });
                          setFeedback({ ok: true, text: "Pregunta frecuente actualizada." });
                        }}
                      >
                        Guardar respuesta
                      </button>
                      <button
                        type="button"
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        onClick={async () => {
                          await apiRequest(`/api/v1/admin/cms/faqs/${faq.id}/`, {
                            method: "DELETE",
                          });
                          await loadCms();
                          setFeedback({ ok: true, text: "Pregunta frecuente retirada de la tienda." });
                        }}
                      >
                        Retirar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <form onSubmit={handleCreateFaq} className="vm-panel" style={{ display: "grid", gap: "12px" }}>
            <h2 style={{ marginTop: 0, fontSize: "1.15rem" }}>Añadir nueva pregunta frecuente</h2>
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
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                marginBottom: "16px",
              }}
            >
              <h2 style={{ margin: 0 }}>Directorio de cuentas de usuarios</h2>
              <input
                type="search"
                aria-label="Buscar cuenta de usuario"
                className="vm-input"
                placeholder="Filtrar por nombre o correo..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                style={{ maxWidth: "280px", minHeight: "40px" }}
              />
            </div>
            <div style={{ display: "grid", gap: "12px" }}>
              {usersList
                .filter((u) => {
                  const q = userSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    u.full_name.toLowerCase().includes(q) ||
                    u.email.toLowerCase().includes(q) ||
                    u.role_slug.toLowerCase().includes(q)
                  );
                })
                .map((u) => (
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
                      Rol: <strong>{u.role_slug === "admin" ? "Administrador" : "Usuario"}</strong> · Doble verificación:{" "}
                      <strong>{u.mfa_enabled ? "Activa" : "No configurada"}</strong>
                      {u.sanction_reason ? ` · Motivo sanción: ${u.sanction_reason}` : ""}
                    </div>
                  </div>

                  {u.public_id !== user.public_id && hasPerm("users.manage_accounts") && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                      {hasPerm("users.manage_roles") && (
                        <select
                          aria-label={`Cambiar rol de ${u.email}`}
                          className="vm-select"
                          style={{ minHeight: "40px", width: "auto", minWidth: "165px" }}
                          value={u.role_slug}
                          onChange={(e) =>
                            void handleUpdateUserAccount(u.public_id, { role_slug: e.target.value })
                          }
                        >
                          <option value="user">Usuario</option>
                          <option value="admin">Administrador</option>
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateUserAccount(u.public_id, {
                            account_status: u.account_status === "active" ? "suspended" : "active",
                            sanction_reason:
                              u.account_status === "active"
                                ? "Cuenta sancionada por administración"
                                : "",
                          })
                        }
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                      >
                        {u.account_status === "active" ? "Sancionar / Suspender" : "Reactivar cuenta"}
                      </button>
                      {confirmUserDeleteId !== u.public_id ? (
                        <button
                          type="button"
                          onClick={() => setConfirmUserDeleteId(u.public_id)}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          style={{ color: "var(--vm-status-danger)" }}
                        >
                          Eliminar cuenta
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/v1/admin/users/${u.public_id}/`, {
                                method: "DELETE",
                              });
                              setConfirmUserDeleteId(null);
                              await loadUsersAndRoles();
                              setFeedback({ ok: true, text: "Cuenta de usuario eliminada." });
                            }}
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                          >
                            Confirmar baja
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUserDeleteId(null)}
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                          >
                            Cancelar
                          </button>
                        </>
                      )}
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
