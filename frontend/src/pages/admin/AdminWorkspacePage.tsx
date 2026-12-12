import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  CheckSquare,
  Download,
  Eye,
  Lock,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { ReauthCountdownBadge } from "../../components/ReauthCountdownBadge";
import { ResponsiveImage } from "../../components/ResponsiveImage";
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";
import { useToast } from "../../context/ToastContext";
import type {
  AdminModerationTriageSummary,
  UserProfile,
  VehicleListing,
} from "../../types/domain";
import { AdminCommandPalette, type AdminCommandItem } from "./AdminCommandPalette";

const AdminConfigCenterTab = React.lazy(() =>
  import("./AdminConfigCenterTab").then((m) => ({ default: m.AdminConfigCenterTab }))
);
const AdminInternalNoticeTab = React.lazy(() =>
  import("./AdminInternalNoticeTab").then((m) => ({ default: m.AdminInternalNoticeTab }))
);
const AdminAnalyticsTab = React.lazy(() =>
  import("./AdminAnalyticsTab").then((m) => ({ default: m.AdminAnalyticsTab }))
);
const AdminSecurityCenterTab = React.lazy(() =>
  import("./AdminSecurityCenterTab").then((m) => ({ default: m.AdminSecurityCenterTab }))
);
const AdminSchemaTab = React.lazy(() =>
  import("./AdminSchemaTab").then((m) => ({ default: m.AdminSchemaTab }))
);
const AdminCmsTab = React.lazy(() =>
  import("./AdminCmsTab").then((m) => ({ default: m.AdminCmsTab }))
);
const AdminReportsTab = React.lazy(() =>
  import("./AdminReportsTab").then((m) => ({ default: m.AdminReportsTab }))
);
const AdminUsersDirectoryTab = React.lazy(() =>
  import("./AdminUsersDirectoryTab").then((m) => ({ default: m.AdminUsersDirectoryTab }))
);
const AdminValuationsTab = React.lazy(() =>
  import("./AdminValuationsTab").then((m) => ({ default: m.AdminValuationsTab }))
);
const AdminInquiriesTab = React.lazy(() =>
  import("./AdminInquiriesTab").then((m) => ({ default: m.AdminInquiriesTab }))
);
const AdminVehiclesTab = React.lazy(() =>
  import("./AdminVehiclesTab").then((m) => ({ default: m.AdminVehiclesTab }))
);
const ReauthModal = React.lazy(() =>
  import("../../components/ReauthModal").then((m) => ({ default: m.ReauthModal }))
);

const prefetchAdminConfigChunk = () => {
  void import("./AdminConfigCenterTab");
};
const prefetchAdminAnalyticsChunk = () => {
  void import("./AdminAnalyticsTab");
};
const prefetchAdminSecurityChunk = () => {
  void import("./AdminSecurityCenterTab");
};
const prefetchAdminInternalNoticeChunk = () => {
  void import("./AdminInternalNoticeTab");
};
const prefetchAdminSchemaChunk = () => {
  void import("./AdminSchemaTab");
};
const prefetchAdminCmsChunk = () => {
  void import("./AdminCmsTab");
};
const prefetchAdminReportsChunk = () => {
  void import("./AdminReportsTab");
};
const prefetchAdminUsersChunk = () => {
  void import("./AdminUsersDirectoryTab");
};
const prefetchAdminValuationsChunk = () => {
  void import("./AdminValuationsTab");
};

const AdminSubtabFallback: React.FC = () => (
  <div className="vm-skeleton" role="status" aria-live="polite" style={{ height: "220px", borderRadius: "var(--vm-radius-md)" }} />
);

const LISTING_STATUS_ES: Record<string, string> = {
  draft: "Borrador",
  pending_moderation: "Pendiente de revisión",
  published: "Publicado",
  paused: "Pausado",
  sold: "Vendido",
  rejected: "Devuelto para corrección",
  withdrawn: "Retirado",
};

const MOD_ACTION_CONFIRMATION_ES: Record<"approve" | "reject" | "withdraw" | "draft", string> = {
  approve: "Anuncio aprobado y publicado en el escaparate.",
  reject: "Solicitud rechazada con indicaciones para el usuario.",
  withdraw: "Anuncio retirado del catálogo público.",
  draft: "Anuncio movido a estado borrador (oculto para usuarios).",
};

export function sanitizeCsvCell(val: string): string {
  const text = String(val ?? "");
  const trimmedStart = text.replace(/^ +/, "");
  if (
    trimmedStart.startsWith("=") ||
    trimmedStart.startsWith("+") ||
    trimmedStart.startsWith("-") ||
    trimmedStart.startsWith("@") ||
    trimmedStart.startsWith("\t") ||
    trimmedStart.startsWith("\r") ||
    text.startsWith("\t") ||
    text.startsWith("\r")
  ) {
    return `'${text}`;
  }
  return text;
}

function downloadCsvFile(filename: string, headers: string[], rows: string[][]): void {
  const escapeCell = (val: string) => `"${sanitizeCsvCell(val).replace(/"/g, '""')}"`;
  const csvBody = [headers.map(escapeCell).join(";"), ...rows.map((r) => r.map(escapeCell).join(";"))].join(
    "\r\n"
  );
  const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const AdminWorkspacePage: React.FC = () => {
  const {
    user,
    loading,
    mfaSatisfied,
    refreshSession,
    logout,
    hasPerm,
  } = useAuth();
  const { config, formatPrice, formatMileage, metadata } = usePlatform();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const canModerate = hasPerm("moderation.review_listings");
  const canConfig = hasPerm("config.view_admin");
  const canSchema = hasPerm("catalog.manage_schema");
  const canCms = hasPerm("cms.manage_content");
  const canUsers = hasPerm("users.view_directory");
  const canInternalNotice = hasPerm("legal_internal.view_developer_liability_notice");

  const anyAdminAccess =
    canModerate || canConfig || canSchema || canCms || canUsers || canInternalNotice;
  const mfaLocked = Boolean(user && user.requires_mfa && !mfaSatisfied);
  const simpleMode = config.sections.modules_features?.simple_mode === true;
  const [newInquiriesCount, setNewInquiriesCount] = useState(0);

  const defaultTab = simpleMode && canModerate
    ? "inquiries"
    : simpleMode && canUsers
      ? "users"
      : canConfig
        ? "config"
        : canModerate
          ? "moderation"
          : canUsers
            ? "users"
            : "internal_notice";

  const requestedTab = searchParams.get("tab");
  // En modo simple la consola queda reducida a Consultas y Cuentas; cualquier otra pestaña
  // antigua en la URL se resuelve a la primera sección permitida para el usuario.
  const activeTab = simpleMode
    ? requestedTab === "inquiries" && canModerate
      ? "inquiries"
      : requestedTab === "users" && canUsers
        ? "users"
        : defaultTab
    : requestedTab ?? defaultTab;

  const setTab = useCallback(
    (tab: string) => {
      if (simpleMode && tab !== "inquiries" && tab !== "users") return;
      setSearchParams({ tab });
    },
    [setSearchParams, simpleMode]
  );

  useEffect(() => {
    document.title = "Administración ejecutiva — VÉRTICE Motors";
  }, [activeTab]);

  // En vista móvil horizontal, centra automáticamente la píldora activa del módulo seleccionado
  useEffect(() => {
    const rail = document.querySelector(".vm-admin-sidebar") as HTMLElement | null;
    const activeBtn = rail?.querySelector(".vm-admin-nav-btn--active") as HTMLElement | null;
    if (rail && activeBtn && rail.scrollWidth > rail.clientWidth) {
      const targetLeft = Math.max(
        0,
        activeBtn.offsetLeft - rail.clientWidth / 2 + activeBtn.clientWidth / 2
      );
      if (typeof rail.scrollTo === "function") {
        rail.scrollTo({ left: targetLeft, behavior: "auto" });
      } else {
        rail.scrollLeft = targetLeft;
      }
    }
  }, [activeTab]);

  // Estado de moderación avanzada y selección en lote
  const [modListings, setModListings] = useState<VehicleListing[]>([]);
  const [modCounts, setModCounts] = useState<Record<string, number>>({});
  const [modTriageSummary, setModTriageSummary] = useState<AdminModerationTriageSummary | null>(null);
  const [modFilter, setModFilter] = useState<string>(() =>
    searchParams.get("tab") === "moderation" ? searchParams.get("status") ?? "" : ""
  );
  const [modCategoryFilter, setModCategoryFilter] = useState<string>("");
  const [modReadinessFilter, setModReadinessFilter] = useState<string>("");
  const [modSearch, setModSearch] = useState<string>("");
  const [selectedListingIds, setSelectedListingIds] = useState<string[]>([]);
  const [bulkNotes, setBulkNotes] = useState<string>("");
  const [inspectedListing, setInspectedListing] = useState<VehicleListing | null>(null);
  const [confirmModDeleteId, setConfirmModDeleteId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  // Avisos de usuarios (contador sincronizado desde pestaña diferida)
  const [openReportsCount, setOpenReportsCount] = useState<number>(0);
  const [pendingValuationsCount, setPendingValuationsCount] = useState<number>(0);

  const urlStatusParam = searchParams.get("status") ?? "";
  useEffect(() => {
    if (!urlStatusParam) return;
    if (activeTab === "moderation") {
      setModFilter(urlStatusParam);
    }
  }, [activeTab, urlStatusParam]);

  // Cuentas de usuarios cargadas bajo demanda (alimenta paleta Ctrl+K)
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState<string>("");

  // Seguridad, paleta rápida y desbloqueo MFA en pantalla
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Todo resultado de una acción administrativa se anuncia en el aviso global superior.
  useEffect(() => {
    if (feedback?.text) {
      notify(feedback.text, feedback.ok ? "success" : "error");
    }
  }, [feedback, notify]);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingOp, setPendingOp] = useState<(() => Promise<void>) | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlockCode, setUnlockCode] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const [unlockSubmitting, setUnlockSubmitting] = useState(false);

  useEffect(() => {
    if (!inspectedListing) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setInspectedListing(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectedListing]);

  const loadModeration = useCallback(async () => {
    if (!canModerate || mfaLocked) return;
    const qs = modFilter ? `?status=${modFilter}` : "";
    const res = await apiRequest<{
      results: VehicleListing[];
      counts: Record<string, number>;
      triage_summary?: AdminModerationTriageSummary;
    }>(`/api/v1/admin/moderation/listings/${qs}`);
    setModListings(res?.results ?? []);
    setModCounts(res?.counts ?? {});
    setModTriageSummary(res?.triage_summary ?? null);
    setSelectedListingIds([]);
  }, [canModerate, mfaLocked, modFilter]);

  const handleSubtabLoadError = useCallback((err: unknown) => {
    setFeedback({
      ok: false,
      text:
        err instanceof ApiRequestError
          ? err.message
          : "No se pudieron cargar los datos de administración.",
    });
  }, []);

  useEffect(() => {
    if (!user || !anyAdminAccess || mfaLocked) return;
    if (!simpleMode && activeTab === "moderation") void loadModeration().catch(handleSubtabLoadError);
  }, [
    user,
    anyAdminAccess,
    mfaLocked,
    activeTab,
    simpleMode,
    loadModeration,
    handleSubtabLoadError,
  ]);

  // Atajo global Ctrl+K / Cmd+K para abrir la paleta rápida de administración
  useEffect(() => {
    if (simpleMode || !user || !anyAdminAccess || mfaLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setInspectedListing(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user, anyAdminAccess, mfaLocked, simpleMode]);

  useEffect(() => {
    if (!inspectedListing) {
      document.body.style.overflow = "";
      return;
    }
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [inspectedListing]);

  const handleLockConsole = useCallback(async () => {
    setFeedback(null);
    try {
      await apiRequest("/api/v1/admin/security/lock-session/", { method: "POST", body: {} });
      setModListings([]);
      setUsersList([]);
      setOpenReportsCount(0);
      setInspectedListing(null);
      setPaletteOpen(false);
      await refreshSession();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo bloquear la sesión en este momento.",
      });
    }
  }, [refreshSession]);

  const filteredModListings = useMemo(() => {
    return modListings.filter((item) => {
      if (modCategoryFilter && item.category_name !== modCategoryFilter) {
        return false;
      }
      if (modReadinessFilter === "ready" && item.moderation_readiness_es !== "Listo para publicar") {
        return false;
      }
      if (modReadinessFilter === "review" && item.moderation_readiness_es === "Listo para publicar") {
        return false;
      }
      if (modReadinessFilter === "anomaly" && !item.price_triage?.is_anomalous) {
        return false;
      }
      const q = modSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.brand_name ?? "").toLowerCase().includes(q) ||
        (item.city ?? "").toLowerCase().includes(q)
      );
    });
  }, [modListings, modCategoryFilter, modReadinessFilter, modSearch]);

  const commandItems = useMemo<AdminCommandItem[]>(() => {
    const list: AdminCommandItem[] = [];
    if (canConfig) {
      list.push(
        {
          id: "mod-config",
          group: "Módulos",
          label: "Personalización y reglas",
          hint: "Colores, estilos, textos e impuestos",
          onSelect: () => setTab("config"),
        },
        {
          id: "mod-analytics",
          group: "Módulos",
          label: "Resumen comercial",
          hint: "Cifras de stock, consultas y citas",
          onSelect: () => setTab("analytics"),
        },
        {
          id: "mod-security",
          group: "Seguridad",
          label: "Protección y sesiones",
          hint: "Equipos conectados, códigos MFA y alertas",
          onSelect: () => setTab("security"),
        }
      );
    }
    if (canModerate) {
      list.push(
        {
          id: "mod-moderation",
          group: "Operación",
          label: "Revisión de anuncios",
          hint: `${modCounts.pending_moderation ?? 0} pendientes`,
          onSelect: () => setTab("moderation"),
        },
        {
          id: "mod-valuations",
          group: "Operación",
          label: "Tasaciones por revisar",
          hint: `${pendingValuationsCount} pendientes`,
          keywords: "tasaciones valoracion precio tasar",
          onSelect: () => {
            setSearchParams({ tab: "valuations", status: "pending" });
          },
        },
        {
          id: "mod-pending-only",
          group: "Acciones rápidas",
          label: "Filtrar solicitudes pendientes de publicación",
          onSelect: () => {
            setModFilter("pending_moderation");
            setTab("moderation");
          },
        },
        {
          id: "mod-reports",
          group: "Operación",
          label: "Avisos de usuarios",
          onSelect: () => setTab("reports"),
        }
      );
    }
    if (canSchema) {
      list.push({
        id: "mod-schema",
        group: "Catálogo",
        label: "Características y marcas",
        onSelect: () => setTab("schema"),
      });
    }
    if (canCms) {
      list.push({
        id: "mod-cms",
        group: "Contenidos",
        label: "Páginas informativas y ayuda",
        onSelect: () => setTab("cms"),
      });
    }
    if (canUsers) {
      list.push({
        id: "mod-users",
        group: "Gobernanza",
        label: "Cuentas de usuarios",
        onSelect: () => setTab("users"),
      });
    }
    if (canInternalNotice) {
      list.push({
        id: "mod-internal-notice",
        group: "Gobernanza",
        label: "Aviso interno exclusivo",
        onSelect: () => setTab("internal_notice"),
      });
    }
    list.push(
      {
        id: "act-reauth",
        group: "Seguridad",
        label: "Confirmar identidad para operaciones críticas",
        onSelect: () => {
          setPendingOp(null);
          setReauthOpen(true);
        },
      },
      {
        id: "act-lock",
        group: "Seguridad",
        label: "Bloquear consola administrativa ahora",
        hint: "Exige confirmación reforzada para volver a entrar",
        onSelect: () => {
          void handleLockConsole();
        },
      },
      {
        id: "act-public-catalog",
        group: "Tienda",
        label: "Abrir escaparate público de vehículos",
        onSelect: () => navigate("/catalogo"),
      }
    );

    modListings.slice(0, 12).forEach((veh) => {
      list.push({
        id: `veh-${veh.public_id}`,
        group: "Vehículos en revisión",
        label: veh.title,
        hint: `${formatPrice(veh.price_eur)} · ${veh.city}`,
        onSelect: () => {
          setTab("moderation");
          setInspectedListing(veh);
        },
      });
    });

    usersList.slice(0, 10).forEach((usr) => {
      list.push({
        id: `usr-${usr.public_id}`,
        group: "Directorio de cuentas",
        label: usr.full_name,
        hint: usr.email,
        onSelect: () => {
          setUserSearch(usr.email);
          setTab("users");
        },
      });
    });

    return list;
  }, [
    canConfig,
    canModerate,
    canSchema,
    canCms,
    canUsers,
    canInternalNotice,
    modCounts.pending_moderation,
    pendingValuationsCount,
    setSearchParams,
    modListings,
    usersList,
    formatPrice,
    setTab,
    handleLockConsole,
    navigate,
  ]);

  if (loading) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-panel">Cargando panel de gestión comercial...</div>
      </div>
    );
  }

  if (!user || !anyAdminAccess) {
    return <Navigate to="/" replace />;
  }

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError("");
    setUnlockSubmitting(true);
    try {
      await apiRequest("/api/v1/auth/reauthenticate/", {
        method: "POST",
        body: { password: unlockPassword, code: unlockCode },
      });
      setUnlockPassword("");
      setUnlockCode("");
      await refreshSession();
    } catch (err) {
      setUnlockError(
        err instanceof ApiRequestError
          ? err.message
          : "No fue posible verificar sus credenciales de administración."
      );
    } finally {
      setUnlockSubmitting(false);
    }
  };

  if (mfaLocked) {
    return (
      <div className="vm-container" style={{ paddingBlock: "var(--vm-space-6)" }}>
        <section className="vm-admin-lock-vault" aria-labelledby="admin-lock-vault-title">
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-strong)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--vm-brand-accent)",
                flexShrink: 0,
              }}
            >
              <Lock size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 id="admin-lock-vault-title" style={{ margin: 0, fontSize: "1.45rem" }}>
                Sesión administrativa protegida
              </h1>
              <p style={{ margin: "2px 0 0", fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                Operador: <strong>{user.full_name.replace(/\s*\([^)]*\)\s*$/, "")}</strong>
              </p>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: "0.92rem", color: "var(--vm-text-secondary)" }}>
            La consola de gestión se encuentra bloqueada preventivamente. Confirme su contraseña y el código temporal de 6 dígitos de su aplicación de doble verificación para reanudar la actividad.
          </p>

          {unlockError && (
            <div role="alert" className="vm-alert vm-alert-error">
              {unlockError}
            </div>
          )}

          <form onSubmit={handleUnlockSubmit} style={{ display: "grid", gap: "14px" }}>
            <div className="vm-field">
              <label htmlFor="admin-unlock-password" className="vm-label">
                Contraseña de administrador
              </label>
              <input
                id="admin-unlock-password"
                type="password"
                required
                autoComplete="current-password"
                className="vm-input"
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="admin-unlock-totp" className="vm-label">
                Código MFA de 6 dígitos
              </label>
              <input
                id="admin-unlock-totp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                placeholder="000000"
                className="vm-input vm-mono"
                value={unlockCode}
                onChange={(e) => setUnlockCode(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "10px", marginTop: "4px" }}>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => void logout()}
              >
                Cerrar sesión por completo
              </button>
              <button type="submit" disabled={unlockSubmitting} className="vm-btn vm-btn-primary">
                {unlockSubmitting ? "Verificando..." : "Desbloquear consola"}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  const pendingModCount = modCounts.pending_moderation ?? 0;

  const handleModAction = async (
    publicId: string,
    action: "approve" | "reject" | "withdraw" | "draft"
  ) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/moderation/listings/${publicId}/decision/`, {
        method: "POST",
        body: { action, decision: action, notes: rejectNotes[publicId] ?? "" },
      });
      if (inspectedListing?.public_id === publicId) {
        setInspectedListing(null);
      }
      await loadModeration();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
      setFeedback({ ok: true, text: MOD_ACTION_CONFIRMATION_ES[action] });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo actualizar el estado del anuncio.",
      });
    }
  };

  const handleApproveAllReady = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{
        processed_count: number;
        skipped_count: number;
        pending_remaining: number;
      }>("/api/v1/admin/moderation/listings/approve-ready/", {
        method: "POST",
        body: {},
      });
      await loadModeration();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
      const processed = res?.processed_count ?? 0;
      const skipped = res?.skipped_count ?? 0;
      setFeedback({
        ok: true,
        text:
          processed > 0
            ? `${processed} anuncio(s) completos publicados en 1 clic${
                skipped > 0 ? ` · ${skipped} pendiente(s) requieren revisión manual` : ""
              }.`
            : "Ningún anuncio pendiente cumple todavía los criterios automáticos de publicación.",
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudo publicar en lote los anuncios completos.",
      });
    }
  };

  const handleBulkModAction = async (
    action: "approve" | "reject" | "draft" | "withdraw" | "feature" | "unfeature"
  ) => {
    if (selectedListingIds.length === 0) return;
    setFeedback(null);
    try {
      const res = await apiRequest<{ processed_count: number }>(
        "/api/v1/admin/moderation/listings/bulk-decision/",
        {
          method: "POST",
          body: {
            public_ids: selectedListingIds,
            action,
            notes: bulkNotes,
          },
        }
      );
      setBulkNotes("");
      await loadModeration();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
      setFeedback({
        ok: true,
        text: `Operación en lote completada sobre ${res.processed_count ?? selectedListingIds.length} anuncios.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo completar la acción en lote.",
      });
    }
  };

  const handleToggleFeatured = async (publicId: string, nextFeatured: boolean) => {
    await apiRequest(`/api/v1/admin/moderation/listings/${publicId}/feature/`, {
      method: "PATCH",
      body: { is_featured: nextFeatured },
    });
    setInspectedListing((prev) =>
      prev && prev.public_id === publicId ? { ...prev, is_featured: nextFeatured } : prev
    );
    await loadModeration();
  };

  const toggleSelectListing = (publicId: string) => {
    setSelectedListingIds((prev) =>
      prev.includes(publicId) ? prev.filter((id) => id !== publicId) : [...prev, publicId]
    );
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredModListings.map((i) => i.public_id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedListingIds.includes(id));
    setSelectedListingIds(allSelected ? [] : visibleIds);
  };

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-5)", paddingBottom: "var(--vm-space-7)" }}>
      {reauthOpen && (
        <Suspense fallback={null}>
          <ReauthModal
            open={reauthOpen}
            onClose={() => setReauthOpen(false)}
            onVerified={() => {
              setReauthOpen(false);
              if (pendingOp) void pendingOp();
            }}
          />
        </Suspense>
      )}

      <AdminCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={commandItems}
      />

      {inspectedListing && (
        <div
          className="vm-admin-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectedListing(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Inspección de anuncio"
            className="vm-admin-drawer vm-drawer-slide-in"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
              <div>
                <span className="vm-badge vm-badge-accent">
                  {inspectedListing.status_label ?? LISTING_STATUS_ES[inspectedListing.status] ?? "En revisión"}
                </span>
                <h2 style={{ margin: "8px 0 2px", fontSize: "1.3rem" }}>{inspectedListing.title}</h2>
                <div className="vm-mono" style={{ fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                  {formatPrice(inspectedListing.price_eur)} · {inspectedListing.year} ·{" "}
                  {formatMileage(inspectedListing.mileage_km)}
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar inspección"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => setInspectedListing(null)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {(inspectedListing.primary_image || inspectedListing.cover_image_url) && (
              <ResponsiveImage
                src={inspectedListing.primary_image || inspectedListing.cover_image_url || ""}
                alt={inspectedListing.title}
                sizes="(max-width: 900px) 92vw, 720px"
                loading="lazy"
                style={{
                  width: "100%",
                  maxHeight: "230px",
                  objectFit: "cover",
                  borderRadius: "var(--vm-radius-md)",
                  border: "1px solid var(--vm-border-subtle)",
                }}
              />
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "8px",
                padding: "12px",
                borderRadius: "var(--vm-radius-md)",
                background: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
                fontSize: "0.85rem",
              }}
            >
              <div>
                <span style={{ color: "var(--vm-text-secondary)" }}>Categoría:</span>{" "}
                <strong>{inspectedListing.category_name}</strong>
              </div>
              <div>
                <span style={{ color: "var(--vm-text-secondary)" }}>Ubicación:</span>{" "}
                <strong>{inspectedListing.city}</strong>
              </div>
              {inspectedListing.power_cv ? (
                <div>
                  <span style={{ color: "var(--vm-text-secondary)" }}>Potencia:</span>{" "}
                  <strong className="vm-mono">{inspectedListing.power_cv} CV</strong>
                </div>
              ) : null}
              {inspectedListing.seller_badge_es ? (
                <div>
                  <span style={{ color: "var(--vm-text-secondary)" }}>Anunciante:</span>{" "}
                  <strong>{inspectedListing.seller_badge_es}</strong>
                </div>
              ) : null}
            </div>

            {inspectedListing.description && (
              <div style={{ display: "grid", gap: "6px" }}>
                <strong style={{ fontSize: "0.875rem" }}>Descripción aportada por el anunciante</strong>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.9rem",
                    lineHeight: 1.55,
                    color: "var(--vm-text-secondary)",
                    whiteSpace: "pre-line",
                  }}
                >
                  {inspectedListing.description}
                </p>
              </div>
            )}

            {inspectedListing.moderation_hints_es && inspectedListing.moderation_hints_es.length > 0 && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--vm-radius-md)",
                  background: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  fontSize: "0.82rem",
                  color: "var(--vm-text-secondary)",
                }}
              >
                <strong style={{ color: "var(--vm-text-primary)", display: "block", marginBottom: "4px" }}>
                  Comprobaciones automáticas de calidad
                </strong>
                {inspectedListing.moderation_hints_es.join(" · ")}
              </div>
            )}

            {inspectedListing.price_triage && (
              <div
                data-testid="vm-admin-moderation-price-triage"
                style={{
                  padding: "12px",
                  borderRadius: "var(--vm-radius-md)",
                  background: inspectedListing.price_triage.is_anomalous
                    ? "rgba(239, 68, 68, 0.08)"
                    : "var(--vm-bg-elevated)",
                  border: inspectedListing.price_triage.is_anomalous
                    ? "1px solid var(--vm-status-danger)"
                    : "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "6px",
                  fontSize: "0.82rem",
                  minWidth: 0,
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", alignItems: "center" }}>
                  <strong style={{ color: "var(--vm-text-primary)" }}>
                    Triaje de precio frente a mercado
                  </strong>
                  <span className="vm-mono" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                    Ref. {formatPrice(inspectedListing.price_triage.reference_eur)} (
                    {inspectedListing.price_triage.deviation_pct > 0 ? "+" : ""}
                    {inspectedListing.price_triage.deviation_pct} %)
                  </span>
                </div>
                <span style={{ color: "var(--vm-text-secondary)" }}>
                  Diagnóstico: <strong style={{ color: "var(--vm-text-primary)" }}>{inspectedListing.price_triage.label_es}</strong>
                </span>
                {inspectedListing.price_triage.is_anomalous && inspectedListing.price_triage.anomaly_warning_es && (
                  <p
                    style={{
                      margin: "2px 0 0",
                      color: "var(--vm-text-primary)",
                      fontWeight: 600,
                      lineHeight: 1.45,
                    }}
                  >
                    {inspectedListing.price_triage.anomaly_warning_es}
                  </p>
                )}
              </div>
            )}

            {inspectedListing.status === "pending_moderation" && (
              <div style={{ display: "grid", gap: "8px", minWidth: 0 }}>
                <label
                  htmlFor="vm-drawer-review-note"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}
                >
                  Nota para el vendedor (opcional al aprobar, recomendada al solicitar corrección)
                </label>
                <input
                  id="vm-drawer-review-note"
                  type="text"
                  aria-label={`Nota de revisión en cajón para ${inspectedListing.title}`}
                  placeholder="Ej. Añadir fotografías nítidas del interior..."
                  className="vm-input"
                  value={rejectNotes[inspectedListing.public_id] ?? ""}
                  onChange={(e) =>
                    setRejectNotes({
                      ...rejectNotes,
                      [inspectedListing.public_id]: e.target.value,
                    })
                  }
                />

                {inspectedListing.quick_review_templates_es &&
                  inspectedListing.quick_review_templates_es.length > 0 && (
                    <div style={{ display: "grid", gap: "6px" }}>
                      <span style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                        Plantillas rápidas de revisión (1 toque):
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {inspectedListing.quick_review_templates_es.map((tpl) => (
                          <button
                            key={tpl}
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            style={{
                              fontSize: "0.76rem",
                              textAlign: "left",
                              whiteSpace: "normal",
                              height: "auto",
                              minHeight: "34px",
                              padding: "6px 10px",
                            }}
                            onClick={() =>
                              setRejectNotes((prev) => ({
                                ...prev,
                                [inspectedListing.public_id]: tpl,
                              }))
                            }
                          >
                            {tpl}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}

            <div
              style={{
                marginTop: "auto",
                paddingTop: "14px",
                borderTop: "1px solid var(--vm-border-subtle)",
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                justifyContent: "space-between",
              }}
            >
              <Link to={`/vehiculo/${inspectedListing.slug}`} className="vm-btn vm-btn-secondary vm-btn-sm">
                Abrir ficha completa
              </Link>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost vm-btn-sm"
                  onClick={() =>
                    void handleToggleFeatured(inspectedListing.public_id, !inspectedListing.is_featured)
                  }
                >
                  {inspectedListing.is_featured ? "Quitar destacado" : "Destacar en portada"}
                </button>
                {inspectedListing.status === "published" && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    onClick={async () => {
                      await handleModAction(inspectedListing.public_id, "draft");
                      setInspectedListing(null);
                    }}
                  >
                    Pasar a borrador
                  </button>
                )}
                {inspectedListing.status !== "published" && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-primary vm-btn-sm"
                    onClick={async () => {
                      await handleModAction(inspectedListing.public_id, "approve");
                      setInspectedListing(null);
                    }}
                  >
                    Aprobar y publicar
                  </button>
                )}
                {inspectedListing.status === "pending_moderation" && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={async () => {
                      await handleModAction(inspectedListing.public_id, "reject");
                      setInspectedListing(null);
                    }}
                  >
                    Solicitar corrección
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <header className="vm-admin-topbar">
        <div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", marginBottom: "4px" }}>
            <h1 style={{ margin: 0, fontSize: "1.4rem" }}>
              {simpleMode ? "Panel de administración" : "Gestión Comercial de la Tienda"}
            </h1>
            {user.mfa_enabled && mfaSatisfied && (
              <span className="vm-badge vm-badge-accent">
                <ShieldCheck size={13} aria-hidden="true" style={{ marginRight: "4px" }} />
                Verificación en dos pasos activa
              </span>
            )}
          </div>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0, fontSize: "0.9rem" }}>
            {simpleMode ? "Sesión de " : "Operador activo: "}
            <strong>{user.full_name.replace(/\s*\([^)]*\)\s*$/, "")}</strong>
            {!simpleMode && (
              <>
                {" "}· Perfil: <strong>{user.role_name}</strong>
              </>
            )}
          </p>
        </div>

        <div className="vm-admin-topbar-actions">
          {simpleMode ? (
            <Link to="/" className="vm-btn vm-btn-secondary vm-btn-sm">
              Ver web
            </Link>
          ) : (
            <>
              <ReauthCountdownBadge
                onRequestReauth={() => {
                  setPendingOp(null);
                  setReauthOpen(true);
                }}
              />

              <button
                type="button"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => setPaletteOpen(true)}
              >
                <Search size={15} aria-hidden="true" />
                <span>Ir a…</span>
                <span className="vm-admin-kbd" aria-hidden="true">
                  Ctrl+K
                </span>
              </button>

              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => void handleLockConsole()}
              >
                <Lock size={15} aria-hidden="true" />
                <span>Bloquear consola</span>
              </button>
            </>
          )}
        </div>
      </header>

      {!simpleMode && feedback && (
        <div
          role="alert"
          className={`vm-alert ${feedback.ok ? "vm-alert-success" : "vm-alert-error"}`}
          style={{ marginBottom: "var(--vm-space-4)" }}
        >
          {feedback.text}
        </div>
      )}

      <div className="vm-admin-shell">
        <nav aria-label="Módulos de administración" className="vm-admin-sidebar">
          {simpleMode && (
            <div className="vm-admin-nav-group">
              <span className="vm-admin-nav-group-label">Administración</span>
              {canModerate && (
                <button
                  type="button"
                  className={"vm-admin-nav-btn " + (activeTab === "inquiries" ? "vm-admin-nav-btn--active" : "")}
                  onClick={() => setTab("inquiries")}
                >
                  <span>Consultas</span>
                  {newInquiriesCount > 0 && <span className="vm-admin-nav-count">{newInquiriesCount}</span>}
                </button>
              )}
              {canUsers && (
                <button
                  type="button"
                  className={"vm-admin-nav-btn " + (activeTab === "users" ? "vm-admin-nav-btn--active" : "")}
                  onClick={() => setTab("users")}
                >
                  <span>Cuentas</span>
                </button>
              )}
            </div>
          )}
          {!simpleMode && (canConfig || canModerate) && (
            <div className="vm-admin-nav-group" style={{ display: simpleMode ? "none" : undefined }}>
              <span className="vm-admin-nav-group-label">Operación comercial</span>
              {canConfig && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "analytics" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminAnalyticsChunk}
                  onFocus={prefetchAdminAnalyticsChunk}
                  onClick={() => setTab("analytics")}
                >
                  <span>Resumen comercial</span>
                </button>
              )}
              {canModerate && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "moderation" ? "vm-admin-nav-btn--active" : ""}`}
                  onClick={() => setTab("moderation")}
                >
                  <span>Revisión de anuncios</span>
                  {pendingModCount > 0 && <span className="vm-admin-nav-count">{pendingModCount}</span>}
                </button>
              )}
              {canModerate && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "valuations" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminValuationsChunk}
                  onFocus={prefetchAdminValuationsChunk}
                  onClick={() => setTab("valuations")}
                >
                  <span>Tasaciones por revisar</span>
                  {pendingValuationsCount > 0 && (
                    <span className="vm-admin-nav-count">{pendingValuationsCount}</span>
                  )}
                </button>
              )}
              {canModerate && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "reports" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminReportsChunk}
                  onFocus={prefetchAdminReportsChunk}
                  onClick={() => setTab("reports")}
                >
                  <span>Avisos de usuarios</span>
                  {openReportsCount > 0 && <span className="vm-admin-nav-count">{openReportsCount}</span>}
                </button>
              )}
            </div>
          )}

          {(canConfig || canSchema || canCms) && (
            <div className="vm-admin-nav-group" style={{ display: simpleMode ? "none" : undefined }}>
              <span className="vm-admin-nav-group-label">Tienda y contenidos</span>
              {canConfig && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "config" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminConfigChunk}
                  onFocus={prefetchAdminConfigChunk}
                  onClick={() => setTab("config")}
                >
                  <span>Personalización y reglas</span>
                </button>
              )}
              {canSchema && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "schema" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminSchemaChunk}
                  onFocus={prefetchAdminSchemaChunk}
                  onClick={() => setTab("schema")}
                >
                  <span>Características y marcas</span>
                </button>
              )}
              {canCms && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "cms" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminCmsChunk}
                  onFocus={prefetchAdminCmsChunk}
                  onClick={() => setTab("cms")}
                >
                  <span>Páginas informativas y ayuda</span>
                </button>
              )}
            </div>
          )}

          {(canUsers || canConfig || canInternalNotice) && (
            <div className="vm-admin-nav-group" style={{ display: simpleMode ? "none" : undefined }}>
              <span className="vm-admin-nav-group-label">Gobernanza y protección</span>
              {canUsers && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "users" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminUsersChunk}
                  onFocus={prefetchAdminUsersChunk}
                  onClick={() => setTab("users")}
                >
                  <span>Cuentas de usuarios</span>
                </button>
              )}
              {canConfig && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "security" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminSecurityChunk}
                  onFocus={prefetchAdminSecurityChunk}
                  onClick={() => setTab("security")}
                >
                  <span>Protección y sesiones</span>
                </button>
              )}
              {canInternalNotice && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "internal_notice" ? "vm-admin-nav-btn--active" : ""}`}
                  onPointerEnter={prefetchAdminInternalNoticeChunk}
                  onFocus={prefetchAdminInternalNoticeChunk}
                  onClick={() => setTab("internal_notice")}
                >
                  <span>Aviso interno exclusivo</span>
                </button>
              )}
            </div>
          )}
        </nav>

        <div key={activeTab} className="vm-surface-enter" style={{ minWidth: 0 }}>
          {activeTab === "inquiries" && canModerate && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminInquiriesTab onCountChange={setNewInquiriesCount} />
            </Suspense>
          )}
          {activeTab === "config" && canConfig && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminConfigCenterTab />
            </Suspense>
          )}
          {activeTab === "analytics" && canConfig && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminAnalyticsTab />
            </Suspense>
          )}
          {activeTab === "security" && canConfig && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminSecurityCenterTab
                onLockConsole={handleLockConsole}
                onRequestReauth={(afterVerified) => {
                  setPendingOp(() => async () => {
                    afterVerified();
                  });
                  setReauthOpen(true);
                }}
              />
            </Suspense>
          )}

          {activeTab === "valuations" && canModerate && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminValuationsTab
                initialStatusFilter={
                  searchParams.get("tab") === "valuations" ? searchParams.get("status") ?? "" : ""
                }
                onPendingCountChange={setPendingValuationsCount}
                onFeedback={setFeedback}
                onDownloadCsv={downloadCsvFile}
              />
            </Suspense>
          )}

          {activeTab === "reports" && canModerate && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminReportsTab
                initialStatusFilter={searchParams.get("tab") === "reports" ? searchParams.get("status") ?? "" : ""}
                onOpenCountChange={setOpenReportsCount}
                onFeedback={setFeedback}
                onDownloadCsv={downloadCsvFile}
              />
            </Suspense>
          )}

          {activeTab === "moderation" && canModerate && (
            simpleMode ? (
              <Suspense fallback={<AdminSubtabFallback />}>
                <AdminVehiclesTab />
              </Suspense>
            ) : (
            <section style={{ display: "grid", gap: "var(--vm-space-4)", minWidth: 0, maxWidth: "100%" }}>
              {modTriageSummary && (
                <div
                  data-testid="vm-admin-moderation-triage-strip"
                  className="vm-panel"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                    gap: "12px",
                    padding: "12px 16px",
                    borderColor: "var(--vm-border-emerald)",
                    minWidth: 0,
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      En vista actual
                    </div>
                    <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                      {modTriageSummary.visible_count}
                    </strong>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Listos para aprobar
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "2px" }}>
                      <strong className="vm-mono" style={{ fontSize: "1.15rem", color: "var(--vm-brand-accent)" }}>
                        {modTriageSummary.ready_to_publish_count}
                      </strong>
                      {modTriageSummary.ready_to_publish_count > 0 && (
                        <>
                          <button
                            type="button"
                            data-testid="btn-approve-all-ready"
                            className="vm-btn vm-btn-primary vm-btn-sm"
                            style={{ minHeight: "32px", padding: "4px 10px", fontSize: "0.75rem" }}
                            onClick={() => void handleApproveAllReady()}
                          >
                            Aprobar listos ({modTriageSummary.ready_to_publish_count})
                          </button>
                          <button
                            type="button"
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{ minHeight: "32px", padding: "4px 10px", fontSize: "0.75rem" }}
                            onClick={() => {
                              const readyIds = filteredModListings
                                .filter(
                                  (item) =>
                                    item.status === "pending_moderation" &&
                                    item.moderation_readiness_es === "Listo para publicar" &&
                                    !item.price_triage?.is_anomalous
                                )
                                .map((item) => item.public_id);
                              setSelectedListingIds(readyIds);
                            }}
                          >
                            Seleccionar listos para aprobar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Faltan fotos o datos
                    </div>
                    <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                      {modTriageSummary.needs_attention_count}
                    </strong>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Anomalías de precio
                    </div>
                    <strong
                      className="vm-mono"
                      style={{
                        fontSize: "1.15rem",
                        color:
                          modTriageSummary.price_anomaly_count > 0
                            ? "var(--vm-status-danger)"
                            : "var(--vm-text-primary)",
                      }}
                    >
                      {modTriageSummary.price_anomaly_count}
                    </strong>
                  </div>
                </div>
              )}

              <div className="vm-panel" style={{ display: "grid", gap: "12px", padding: "var(--vm-space-4)", minWidth: 0 }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "10px", alignItems: "center", minWidth: 0 }}>
                  <div
                    className="vm-pill-rail"
                    tabIndex={0}
                    role="region"
                    aria-label="Filtros por estado de moderación"
                    style={{ flex: "1 1 260px", minWidth: 0, maxWidth: "100%" }}
                  >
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
                        style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                        className={`vm-btn vm-btn-sm ${modFilter === val ? "vm-btn-primary" : "vm-btn-ghost"}`}
                        onClick={() => setModFilter(val)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                    {filteredModListings.length > 0 && (
                      <button
                        type="button"
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        onClick={toggleSelectAllVisible}
                      >
                        <CheckSquare size={15} aria-hidden="true" /> Seleccionar visibles
                      </button>
                    )}
                    {filteredModListings.length > 0 && (
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={() =>
                          downloadCsvFile(
                            "inventario-administracion.csv",
                            ["Título", "Categoría", "Estado", "Precio EUR", "Año", "Kilometraje", "Ciudad"],
                            filteredModListings.map((row) => [
                              row.title,
                              row.category_name,
                              row.status_label ?? LISTING_STATUS_ES[row.status] ?? row.status,
                              String(row.price_eur),
                              String(row.year),
                              String(row.mileage_km),
                              row.city,
                            ])
                          )
                        }
                      >
                        <Download size={15} aria-hidden="true" /> Exportar CSV
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                  <SlidersHorizontal size={16} style={{ color: "var(--vm-text-secondary)" }} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Filtrar anuncios en moderación"
                    className="vm-input"
                    placeholder="Buscar por título, marca o ciudad..."
                    value={modSearch}
                    onChange={(e) => setModSearch(e.target.value)}
                    style={{ flex: "1 1 240px", minHeight: "38px" }}
                  />
                  <select
                    aria-label="Filtrar por categoría de vehículo"
                    className="vm-select"
                    style={{ width: "auto", minWidth: "160px", minHeight: "38px" }}
                    value={modCategoryFilter}
                    onChange={(e) => setModCategoryFilter(e.target.value)}
                  >
                    <option value="">Todas las categorías</option>
                    {(metadata?.categories ?? []).map((c) => (
                      <option key={c.slug} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filtrar por preparación del anuncio"
                    className="vm-select"
                    style={{ width: "auto", minWidth: "185px", minHeight: "38px" }}
                    value={modReadinessFilter}
                    onChange={(e) => setModReadinessFilter(e.target.value)}
                  >
                    <option value="">Cualquier nivel de detalle</option>
                    <option value="ready">Listos para publicar</option>
                    <option value="review">Requieren ampliar datos</option>
                    <option value="anomaly">Con anomalía de precio</option>
                  </select>
                </div>
              </div>

              {selectedListingIds.length > 0 && (
                <div className="vm-admin-bulk-bar" role="region" aria-label="Acciones masivas de moderación">
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", flex: "1 1 280px" }}>
                    <strong className="vm-mono">
                      {selectedListingIds.length}{" "}
                      {selectedListingIds.length === 1 ? "anuncio seleccionado" : "anuncios seleccionados"}
                    </strong>
                    <input
                      type="text"
                      aria-label="Nota común para los anuncios seleccionados"
                      placeholder="Nota común opcional para el lote..."
                      className="vm-input"
                      style={{ flex: "1 1 220px", minHeight: "36px" }}
                      value={bulkNotes}
                      onChange={(e) => setBulkNotes(e.target.value)}
                    />
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <button
                      type="button"
                      className="vm-btn vm-btn-primary vm-btn-sm"
                      onClick={() => void handleBulkModAction("approve")}
                    >
                      Aprobar seleccionados
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => void handleBulkModAction("feature")}
                    >
                      Destacar seleccionados
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={() => void handleBulkModAction("unfeature")}
                    >
                      Quitar destacado
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => void handleBulkModAction("draft")}
                    >
                      Pasar lote a borrador
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={() => void handleBulkModAction("reject")}
                    >
                      Solicitar corrección al lote
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      onClick={() => setSelectedListingIds([])}
                    >
                      Limpiar selección
                    </button>
                  </div>
                </div>
              )}

              {filteredModListings.length === 0 ? (
                <div className="vm-panel" style={{ color: "var(--vm-text-secondary)" }}>
                  No hay vehículos que coincidan con los filtros seleccionados actualmente.
                </div>
              ) : (
                filteredModListings.map((item) => {
                  const thumbUrl = item.primary_image || item.cover_image_url;
                  const isPending = item.status === "pending_moderation";
                  const isChecked = selectedListingIds.includes(item.public_id);
                  const locationLabel =
                    item.city && item.province && item.city.trim().toLowerCase() !== item.province.trim().toLowerCase()
                      ? `${item.city} (${item.province})`
                      : item.city;

                  return (
                    <div key={item.public_id} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "16px",
                        }}
                      >
                        <div className="vm-admin-mod-card-lead" style={{ display: "flex", gap: "12px", alignItems: "center", minWidth: 0, flex: "1 1 320px" }}>
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar ${item.title}`}
                            checked={isChecked}
                            onChange={() => toggleSelectListing(item.public_id)}
                            style={{ width: "20px", height: "20px", flexShrink: 0, cursor: "pointer" }}
                          />

                          {thumbUrl ? (
                            <ResponsiveImage
                              src={thumbUrl}
                              alt={item.title}
                              sizes="96px"
                              widths={[160]}
                              width={160}
                              height={87}
                              loading="lazy"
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

                          <div className="vm-admin-mod-card-body" style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                              <span className={`vm-badge ${isPending ? "vm-badge-accent" : ""}`}>
                                {item.status_label ?? LISTING_STATUS_ES[item.status] ?? "En catálogo"}
                              </span>
                              {item.seller_badge_es && <span className="vm-badge">{item.seller_badge_es}</span>}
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

                        <div className="vm-admin-mod-card-actions" style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            onClick={() => setInspectedListing(item)}
                          >
                            <Eye size={15} aria-hidden="true" /> Inspeccionar ficha
                          </button>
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
                })
              )}
            </section>
            )
          )}

          {activeTab === "schema" && canSchema && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminSchemaTab onFeedback={setFeedback} />
            </Suspense>
          )}

          {activeTab === "cms" && canCms && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminCmsTab
                mfaLocked={mfaLocked}
                onFeedback={setFeedback}
                onLoadError={handleSubtabLoadError}
              />
            </Suspense>
          )}

          {activeTab === "users" && canUsers && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminUsersDirectoryTab
                currentUserPublicId={user.public_id}
                canManageAccounts={hasPerm("users.manage_accounts")}
                canManageRoles={hasPerm("users.manage_roles")}
                userSearch={userSearch}
                setUserSearch={setUserSearch}
                onUsersLoaded={setUsersList}
                onFeedback={setFeedback}
                onRequestReauth={(afterVerified) => {
                  setPendingOp(() => afterVerified);
                  setReauthOpen(true);
                }}
                onDownloadCsv={downloadCsvFile}
              />
            </Suspense>
          )}

          {activeTab === "internal_notice" && canInternalNotice && (
            <Suspense fallback={<AdminSubtabFallback />}>
              <AdminInternalNoticeTab />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
};
