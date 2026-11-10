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
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";
import type {
  AdminModerationTriageSummary,
  AdminReportsSummary,
  AdminUsersGovernanceSummary,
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

const AdminSubtabFallback: React.FC = () => (
  <div className="vm-skeleton" role="status" aria-live="polite" style={{ height: "220px", borderRadius: "var(--vm-radius-md)" }} />
);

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
  severity_tier?: "high" | "standard";
  severity_label_es?: string;
  open_reports_on_listing?: number;
  details: string;
  status: string;
  status_label?: string;
  resolution_notes: string;
  resolved_at: string | null;
  created_at: string;
}

interface ValuationQueueItem {
  public_id: string;
  reference_code: string;
  category_slug: string;
  brand_name: string;
  brand_slug?: string;
  model_name: string;
  year: number;
  mileage_km: number;
  power_cv: number;
  fuel_type: string;
  transmission: string;
  estimated_min_eur: number;
  estimated_ideal_eur: number;
  estimated_max_eur: number;
  requester_name: string;
  requester_email: string;
  requester_phone: string;
  notes: string;
  status: "pending" | "reviewed" | "archived";
  status_label_es: string;
  admin_appraised_eur: number | null;
  admin_notes: string;
  created_at: string;
  reviewed_at: string | null;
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
  fraud_suspected: "Sospecha de condiciones irregulares",
  otro: "Otra incidencia comunicada",
};

const REPORT_STATUS_ES: Record<string, string> = {
  open: "Pendiente de revisión",
  upheld: "Confirmado y aplicado",
  dismissed: "Desestimado",
};

const MOD_ACTION_CONFIRMATION_ES: Record<"approve" | "reject" | "withdraw" | "draft", string> = {
  approve: "Anuncio aprobado y publicado en el escaparate.",
  reject: "Solicitud rechazada con indicaciones para el usuario.",
  withdraw: "Anuncio retirado del catálogo público.",
  draft: "Anuncio movido a estado borrador (oculto para usuarios).",
};

function formatCountdownMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(safe / 60);
  const ss = safe % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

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
    reauthenticatedRecently,
    reauthRemainingSeconds,
    refreshSession,
    logout,
    hasPerm,
  } = useAuth();
  const { formatPrice, formatMileage, metadata } = usePlatform();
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

  const defaultTab = canConfig
    ? "config"
    : canModerate
      ? "moderation"
      : canUsers
        ? "users"
        : "internal_notice";

  const activeTab = searchParams.get("tab") ?? defaultTab;
  const setTab = useCallback(
    (tab: string) => {
      setSearchParams({ tab });
    },
    [setSearchParams]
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

  // Avisos de usuarios
  const [abuseReports, setAbuseReports] = useState<AbuseReportItem[]>([]);
  const [abuseReportsSummary, setAbuseReportsSummary] = useState<AdminReportsSummary | null>(null);
  const [reportFilter, setReportFilter] = useState<string>(() =>
    searchParams.get("tab") === "reports" ? searchParams.get("status") ?? "" : ""
  );
  const [reportSearch, setReportSearch] = useState<string>("");
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  // Tasaciones recibidas por revisar
  const [valuationsList, setValuationsList] = useState<ValuationQueueItem[]>([]);
  const [valuationsSummary, setValuationsSummary] = useState<{
    pending_count: number;
    reviewed_count: number;
    total_count: number;
  } | null>(null);
  const [valFilterStatus, setValFilterStatus] = useState<"pending" | "reviewed" | "">(() => {
    const st = searchParams.get("tab") === "valuations" ? searchParams.get("status") : "";
    return st === "pending" || st === "reviewed" ? st : "";
  });
  const [valSearch, setValSearch] = useState<string>("");
  const [valAmountDrafts, setValAmountDrafts] = useState<Record<string, string>>({});
  const [valNotesDrafts, setValNotesDrafts] = useState<Record<string, string>>({});

  const urlStatusParam = searchParams.get("status") ?? "";
  useEffect(() => {
    if (!urlStatusParam) return;
    if (activeTab === "moderation") {
      setModFilter(urlStatusParam);
    } else if (activeTab === "valuations" && (urlStatusParam === "pending" || urlStatusParam === "reviewed")) {
      setValFilterStatus(urlStatusParam);
    } else if (activeTab === "reports") {
      setReportFilter(urlStatusParam);
    }
  }, [activeTab, urlStatusParam]);

  // Cuentas de usuarios y roles
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [usersGovernanceSummary, setUsersGovernanceSummary] =
    useState<AdminUsersGovernanceSummary | null>(null);
  const [userSearch, setUserSearch] = useState<string>("");
  const [userRoleFilter, setUserRoleFilter] = useState<string>("");
  const [sanctionNotes, setSanctionNotes] = useState<Record<string, string>>({});
  const [confirmUserDeleteId, setConfirmUserDeleteId] = useState<string | null>(null);
  const [rolesList, setRolesList] = useState<RoleItem[]>([]);

  // Seguridad, paleta rápida y desbloqueo MFA en pantalla
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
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

  const loadAbuseReports = useCallback(async () => {
    if (!canModerate || mfaLocked) return;
    const res = await apiRequest<{ results: AbuseReportItem[]; summary?: AdminReportsSummary }>(
      "/api/v1/admin/moderation/reports/"
    );
    setAbuseReports(res?.results ?? []);
    setAbuseReportsSummary(res?.summary ?? null);
  }, [canModerate, mfaLocked]);

  const loadUsersAndRoles = useCallback(async () => {
    if (!canUsers || mfaLocked) return;
    const [uRes, rRes] = await Promise.all([
      apiRequest<{ results: UserProfile[]; summary?: AdminUsersGovernanceSummary }>(
        "/api/v1/admin/users/"
      ),
      apiRequest<{ roles: RoleItem[] }>("/api/v1/admin/roles/"),
    ]);
    setUsersList(uRes?.results ?? []);
    setUsersGovernanceSummary(uRes?.summary ?? null);
    setRolesList(rRes?.roles ?? []);
  }, [canUsers, mfaLocked]);

  const loadValuations = useCallback(async () => {
    if (!canModerate || mfaLocked) return;
    const qs = valFilterStatus ? `?status=${encodeURIComponent(valFilterStatus)}` : "";
    const res = await apiRequest<{
      summary: { pending_count: number; reviewed_count: number; total_count: number };
      results: ValuationQueueItem[];
    }>(`/api/v1/admin/valuations/${qs}`);
    setValuationsList(res?.results ?? []);
    setValuationsSummary(res?.summary ?? null);
  }, [canModerate, mfaLocked, valFilterStatus]);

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
    if (activeTab === "moderation") void loadModeration().catch(handleSubtabLoadError);
    if (activeTab === "valuations") void loadValuations().catch(handleSubtabLoadError);
    if (activeTab === "reports") void loadAbuseReports().catch(handleSubtabLoadError);
    if (activeTab === "users") void loadUsersAndRoles().catch(handleSubtabLoadError);
  }, [
    user,
    anyAdminAccess,
    mfaLocked,
    activeTab,
    loadModeration,
    loadValuations,
    loadAbuseReports,
    loadUsersAndRoles,
    handleSubtabLoadError,
  ]);

  // Atajo global Ctrl+K / Cmd+K para abrir la paleta rápida de administración
  useEffect(() => {
    if (!user || !anyAdminAccess || mfaLocked) return;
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
  }, [user, anyAdminAccess, mfaLocked]);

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
      setAbuseReports([]);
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

  const filteredAbuseReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return abuseReports.filter((r) => {
      if (reportFilter === "open" && r.status !== "open") return false;
      if (reportFilter === "resolved" && r.status === "open") return false;
      if (reportFilter === "high" && r.severity_tier !== "high") return false;
      if (!q) return true;
      const reasonText = (r.reason_label ?? REPORT_REASON_ES[r.reason] ?? r.reason).toLowerCase();
      return (
        r.listing_title.toLowerCase().includes(q) ||
        r.details.toLowerCase().includes(q) ||
        r.reporter_identifier.toLowerCase().includes(q) ||
        reasonText.includes(q)
      );
    });
  }, [abuseReports, reportFilter, reportSearch]);

  const filteredUsers = useMemo(() => {
    return usersList.filter((u) => {
      if (userRoleFilter === "admin" && u.role_slug !== "admin") return false;
      if (userRoleFilter === "user" && u.role_slug !== "user") return false;
      if (userRoleFilter === "suspended" && u.account_status === "active") return false;
      if (userRoleFilter === "no_mfa" && u.mfa_enabled) return false;
      if (userRoleFilter === "active_sessions" && (u.active_sessions_count ?? 0) <= 0) return false;
      const q = userSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role_name.toLowerCase().includes(q)
      );
    });
  }, [usersList, userRoleFilter, userSearch]);

  const filteredValuations = useMemo(() => {
    const q = valSearch.trim().toLowerCase();
    if (!q) return valuationsList;
    return valuationsList.filter((v) =>
      `${v.reference_code} ${v.brand_name} ${v.model_name} ${v.requester_name} ${v.requester_email}`
        .toLowerCase()
        .includes(q)
    );
  }, [valuationsList, valSearch]);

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
          hint: `${valuationsSummary?.pending_count ?? 0} pendientes`,
          keywords: "tasaciones valoracion precio tasar",
          onSelect: () => {
            setValFilterStatus("pending");
            setTab("valuations");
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
        hint: "Exige código MFA para volver a entrar",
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

  const openReportsCount = abuseReports.filter((r) => r.status === "open").length;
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

  const handleRevokeUserSessions = async (targetUser: UserProfile) => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ revoked_count: number }>(
        `/api/v1/admin/users/${targetUser.public_id}/revoke-sessions/`,
        { method: "POST", body: {} }
      );
      setFeedback({
        ok: true,
        text: `Sesiones cerradas remotamente para ${targetUser.full_name} (${res.revoked_count ?? 0} dispositivos).`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingOp(() => () => handleRevokeUserSessions(targetUser));
        setReauthOpen(true);
        return;
      }
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No fue posible cerrar las sesiones de la cuenta.",
      });
    }
  };

  const handleDeleteUserAccount = async (targetId: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/users/${targetId}/`, {
        method: "DELETE",
      });
      setConfirmUserDeleteId(null);
      await loadUsersAndRoles();
      setFeedback({ ok: true, text: "Cuenta de usuario eliminada." });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingOp(() => () => handleDeleteUserAccount(targetId));
        setReauthOpen(true);
        return;
      }
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo dar de baja la cuenta.",
      });
    }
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
              <img
                src={inspectedListing.primary_image || inspectedListing.cover_image_url || ""}
                alt={inspectedListing.title}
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
            <h1 style={{ margin: 0, fontSize: "1.65rem" }}>Gestión Comercial de la Tienda</h1>
            <span className="vm-badge vm-badge-accent">
              <ShieldCheck size={13} aria-hidden="true" style={{ marginRight: "4px" }} />
              Acceso MFA verificado
            </span>
          </div>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0, fontSize: "0.9rem" }}>
            Operador activo:{" "}
            <strong>{user.full_name.replace(/\s*\([^)]*\)\s*$/, "")}</strong> · Perfil:{" "}
            <strong>{user.role_name}</strong>
          </p>
        </div>

        <div className="vm-admin-topbar-actions">
          {reauthenticatedRecently && reauthRemainingSeconds > 0 ? (
            <span
              className="vm-badge vm-badge-accent vm-mono"
              title="Ventana temporal de confirmación para operaciones sensibles"
            >
              Confirmación activa · {formatCountdownMmSs(reauthRemainingSeconds)}
            </span>
          ) : (
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => {
                setPendingOp(null);
                setReauthOpen(true);
              }}
            >
              Confirmar identidad
            </button>
          )}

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
        </div>
      </header>

      {feedback && (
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
          {(canConfig || canModerate) && (
            <div className="vm-admin-nav-group">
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
                  onClick={() => setTab("valuations")}
                >
                  <span>Tasaciones por revisar</span>
                  {(valuationsSummary?.pending_count ?? 0) > 0 && (
                    <span className="vm-admin-nav-count">{valuationsSummary?.pending_count}</span>
                  )}
                </button>
              )}
              {canModerate && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "reports" ? "vm-admin-nav-btn--active" : ""}`}
                  onClick={() => setTab("reports")}
                >
                  <span>Avisos de usuarios</span>
                  {openReportsCount > 0 && <span className="vm-admin-nav-count">{openReportsCount}</span>}
                </button>
              )}
            </div>
          )}

          {(canConfig || canSchema || canCms) && (
            <div className="vm-admin-nav-group">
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
            <div className="vm-admin-nav-group">
              <span className="vm-admin-nav-group-label">Gobernanza y protección</span>
              {canUsers && (
                <button
                  type="button"
                  className={`vm-admin-nav-btn ${activeTab === "users" ? "vm-admin-nav-btn--active" : ""}`}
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
            <section style={{ display: "grid", gap: "var(--vm-space-4)", minWidth: 0, maxWidth: "100%" }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                  minWidth: 0,
                }}
              >
                <h2 style={{ margin: 0, minWidth: 0 }}>
                  Tasaciones solicitadas por revisar ({valuationsList.length})
                </h2>
                <div
                  className="vm-pill-rail"
                  tabIndex={0}
                  role="region"
                  aria-label="Filtros de tasaciones"
                  style={{ minWidth: 0, maxWidth: "100%" }}
                >
                  {(
                    [
                      { k: "", label: "Todas" },
                      { k: "pending", label: "Pendientes" },
                      { k: "reviewed", label: "Revisadas" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.k || "all"}
                      type="button"
                      className={`vm-segment-pill ${valFilterStatus === opt.k ? "is-active" : ""}`}
                      aria-pressed={valFilterStatus === opt.k}
                      onClick={() => setValFilterStatus(opt.k)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {valuationsSummary && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                    gap: "12px",
                  }}
                >
                  <div className="vm-card" style={{ padding: "14px 16px" }}>
                    <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                      Pendientes por revisar
                    </div>
                    <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, marginTop: "4px" }}>
                      {valuationsSummary.pending_count}
                    </div>
                  </div>
                  <div className="vm-card" style={{ padding: "14px 16px" }}>
                    <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                      Tasaciones revisadas
                    </div>
                    <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, marginTop: "4px" }}>
                      {valuationsSummary.reviewed_count}
                    </div>
                  </div>
                  <div className="vm-card" style={{ padding: "14px 16px" }}>
                    <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                      Total recibidas
                    </div>
                    <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, marginTop: "4px" }}>
                      {valuationsSummary.total_count}
                    </div>
                  </div>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "10px",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <input
                  type="search"
                  className="vm-input"
                  aria-label="Buscar en tasaciones recibidas"
                  placeholder="Filtrar por referencia, marca, modelo o correo..."
                  value={valSearch}
                  onChange={(e) => setValSearch(e.target.value)}
                  style={{ flex: "1 1 260px", maxWidth: "460px" }}
                />
                {filteredValuations.length > 0 && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    onClick={() =>
                      downloadCsvFile(
                        "tasaciones-vertice-motors.csv",
                        [
                          "Referencia",
                          "Estado",
                          "Marca",
                          "Modelo",
                          "Año",
                          "Kilometraje",
                          "Solicitante",
                          "Correo",
                          "Óptimo estimado EUR",
                          "Tasado admin EUR",
                        ],
                        filteredValuations.map((v) => [
                          v.reference_code,
                          v.status_label_es,
                          v.brand_name,
                          v.model_name,
                          String(v.year),
                          String(v.mileage_km),
                          v.requester_name,
                          v.requester_email,
                          String(v.estimated_ideal_eur),
                          String(v.admin_appraised_eur ?? ""),
                        ])
                      )
                    }
                  >
                    Exportar CSV
                  </button>
                )}
              </div>

              {filteredValuations.length === 0 ? (
                <div className="vm-card" style={{ padding: "24px", color: "var(--vm-text-secondary)" }}>
                  No hay solicitudes de tasación en esta bandeja.
                </div>
              ) : (
                <div style={{ display: "grid", gap: "12px" }}>
                  {filteredValuations.map((val) => {
                    const draftAmt =
                      valAmountDrafts[val.public_id] ??
                      String(val.admin_appraised_eur ?? val.estimated_ideal_eur);
                    const draftNotes = valNotesDrafts[val.public_id] ?? val.admin_notes ?? "";
                    const handleDecide = async (decision: "review" | "archive") => {
                      setFeedback(null);
                      try {
                        await apiRequest(`/api/v1/admin/valuations/${val.public_id}/review/`, {
                          method: "POST",
                          body: {
                            decision,
                            admin_appraised_eur: Number(draftAmt) || val.estimated_ideal_eur,
                            admin_notes: draftNotes,
                          },
                        });
                        await loadValuations();
                        if (typeof window !== "undefined") {
                          window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                        }
                        setFeedback({
                          ok: true,
                          text:
                            decision === "review"
                              ? `Tasación ${val.reference_code} confirmada.`
                              : `Tasación ${val.reference_code} archivada.`,
                        });
                      } catch (err) {
                        setFeedback({
                          ok: false,
                          text:
                            err instanceof ApiRequestError
                              ? err.message
                              : "No se pudo actualizar la tasación.",
                        });
                      }
                    };

                    const handleQuickConfirmOptimal = async () => {
                      setFeedback(null);
                      try {
                        const optimalNote =
                          draftNotes.trim() ||
                          "Valoración confirmada en el punto óptimo de mercado según referencias actuales para año, potencia y kilometraje.";
                        await apiRequest(`/api/v1/admin/valuations/${val.public_id}/review/`, {
                          method: "POST",
                          body: {
                            decision: "review",
                            admin_appraised_eur: val.estimated_ideal_eur,
                            admin_notes: optimalNote,
                          },
                        });
                        await loadValuations();
                        if (typeof window !== "undefined") {
                          window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                        }
                        setFeedback({
                          ok: true,
                          text: `Tasación ${val.reference_code} confirmada en punto óptimo (${formatPrice(val.estimated_ideal_eur)}).`,
                        });
                      } catch (err) {
                        setFeedback({
                          ok: false,
                          text:
                            err instanceof ApiRequestError
                              ? err.message
                              : "No se pudo actualizar la tasación.",
                        });
                      }
                    };

                    return (
                      <article
                        key={val.public_id}
                        className="vm-card"
                        style={{ padding: "16px", display: "grid", gap: "12px", minWidth: 0 }}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "8px",
                          }}
                        >
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                            <span className="vm-badge">{val.reference_code}</span>
                            <strong style={{ fontSize: "1rem" }}>
                              {val.brand_name} {val.model_name} ({val.year})
                            </strong>
                            <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                              {formatMileage(val.mileage_km)} · {val.power_cv} CV · {val.fuel_type}
                            </span>
                          </div>
                          <span className="vm-badge">{val.status_label_es}</span>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "14px",
                            fontSize: "0.84rem",
                            color: "var(--vm-text-secondary)",
                          }}
                        >
                          <span>
                            Solicitante:{" "}
                            <strong style={{ color: "var(--vm-text-primary)" }}>{val.requester_name}</strong>
                          </span>
                          <span>{val.requester_email}</span>
                          {val.requester_phone && <span>{val.requester_phone}</span>}
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "14px",
                            fontSize: "0.84rem",
                            padding: "10px 12px",
                            borderRadius: "var(--vm-radius-sm)",
                            backgroundColor: "var(--vm-bg-primary)",
                            border: "1px solid var(--vm-border-subtle)",
                          }}
                        >
                          <span>Mínimo: <strong>{formatPrice(val.estimated_min_eur)}</strong></span>
                          <span style={{ color: "var(--vm-brand-accent)" }}>
                            Punto óptimo: <strong>{formatPrice(val.estimated_ideal_eur)}</strong>
                          </span>
                          <span>Máximo: <strong>{formatPrice(val.estimated_max_eur)}</strong></span>
                        </div>

                        {val.notes && (
                          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                            Notas del propietario: {val.notes}
                          </p>
                        )}

                        {val.status === "pending" && (
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                              gap: "10px",
                              alignItems: "end",
                            }}
                          >
                            <div style={{ display: "grid", gap: "4px" }}>
                              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                                <label
                                  htmlFor={`val-amt-${val.public_id}`}
                                  style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}
                                >
                                  Importe tasado (€)
                                </label>
                                <div style={{ display: "inline-flex", gap: "4px" }}>
                                  {[
                                    { label: "Óptimo", valEur: val.estimated_ideal_eur },
                                    {
                                      label: "-3 %",
                                      valEur: Math.round((val.estimated_ideal_eur * 0.97) / 100) * 100,
                                    },
                                    {
                                      label: "+3 %",
                                      valEur: Math.round((val.estimated_ideal_eur * 1.03) / 100) * 100,
                                    },
                                  ].map((preset) => (
                                    <button
                                      key={preset.label}
                                      type="button"
                                      className="vm-btn vm-btn-ghost vm-btn-sm"
                                      style={{ minHeight: "26px", padding: "2px 6px", fontSize: "0.75rem" }}
                                      onClick={() =>
                                        setValAmountDrafts((prev) => ({
                                          ...prev,
                                          [val.public_id]: String(preset.valEur),
                                        }))
                                      }
                                    >
                                      {preset.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <input
                                id={`val-amt-${val.public_id}`}
                                type="number"
                                className="vm-input"
                                value={draftAmt}
                                onChange={(e) =>
                                  setValAmountDrafts((prev) => ({
                                    ...prev,
                                    [val.public_id]: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div style={{ display: "grid", gap: "6px" }}>
                              <label
                                htmlFor={`val-note-${val.public_id}`}
                                style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}
                              >
                                Observaciones de tasación
                              </label>
                              <div
                                role="group"
                                aria-label="Plantillas rápidas de valoración"
                                style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
                              >
                                {[
                                  {
                                    testId: "btn-val-note-optimal",
                                    label: "En línea con mercado",
                                    note: "Valoración alineada con referencias reales de mercado para año, potencia y kilometraje declarados.",
                                  },
                                  {
                                    testId: "btn-val-note-inspection",
                                    label: "Sujeto a revisión física",
                                    note: "Horquilla orientativa confirmada, sujeta a verificación presencial de estado estético, neumáticos y libro de mantenimiento.",
                                  },
                                  {
                                    testId: "btn-val-note-mileage",
                                    label: "Ajustado por kilometraje",
                                    note: "Importe ponderado conforme al kilometraje acumulado y la rotación actual del segmento.",
                                  },
                                ].map((tpl) => (
                                  <button
                                    key={tpl.testId}
                                    type="button"
                                    data-testid={tpl.testId}
                                    className="vm-btn vm-btn-secondary vm-btn-sm"
                                    style={{ minHeight: "30px", padding: "3px 9px", fontSize: "0.75rem" }}
                                    onClick={() =>
                                      setValNotesDrafts((prev) => ({
                                        ...prev,
                                        [val.public_id]: tpl.note,
                                      }))
                                    }
                                  >
                                    {tpl.label}
                                  </button>
                                ))}
                              </div>
                              <input
                                id={`val-note-${val.public_id}`}
                                type="text"
                                className="vm-input"
                                value={draftNotes}
                                placeholder="Nota interna o valoración revisada"
                                onChange={(e) =>
                                  setValNotesDrafts((prev) => ({
                                    ...prev,
                                    [val.public_id]: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                              <button
                                type="button"
                                className="vm-btn vm-btn-primary"
                                onClick={() => void handleDecide("review")}
                              >
                                Confirmar tasación
                              </button>
                              <button
                                type="button"
                                data-testid="btn-quick-confirm-optimal-valuation"
                                className="vm-btn vm-btn-secondary"
                                onClick={() => void handleQuickConfirmOptimal()}
                              >
                                Confirmar en punto óptimo ({formatPrice(val.estimated_ideal_eur)})
                              </button>
                              <button
                                type="button"
                                className="vm-btn vm-btn-secondary"
                                onClick={() => void handleDecide("archive")}
                              >
                                Archivar
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === "reports" && canModerate && (
            <section style={{ display: "grid", gap: "var(--vm-space-4)", minWidth: 0, maxWidth: "100%" }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px", minWidth: 0 }}>
                <h2 style={{ margin: 0, minWidth: 0 }}>
                  Avisos e incidencias comunicados por usuarios ({filteredAbuseReports.length})
                </h2>
                <div
                  className="vm-pill-rail"
                  tabIndex={0}
                  role="region"
                  aria-label="Filtros de avisos e incidencias"
                  style={{ minWidth: 0, maxWidth: "100%" }}
                >
                  {[
                    ["", "Todos"],
                    ["open", "Pendientes"],
                    ["high", "Prioridad alta"],
                    ["resolved", "Resueltos"],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                      className={`vm-btn vm-btn-sm ${reportFilter === val ? "vm-btn-primary" : "vm-btn-ghost"}`}
                      onClick={() => setReportFilter(val)}
                    >
                      {label}
                    </button>
                  ))}
                  {filteredAbuseReports.length > 0 && (
                    <button
                      type="button"
                      style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() =>
                        downloadCsvFile(
                          "avisos-incidencias.csv",
                          ["Anuncio", "Motivo", "Estado", "Comunicado por", "Detalle", "Resolución"],
                          filteredAbuseReports.map((r) => [
                            r.listing_title,
                            r.reason_label ?? REPORT_REASON_ES[r.reason] ?? r.reason,
                            r.status_label ?? REPORT_STATUS_ES[r.status] ?? r.status,
                            r.reporter_identifier,
                            r.details,
                            r.resolution_notes ?? "",
                          ])
                        )
                      }
                    >
                      <Download size={14} aria-hidden="true" /> Exportar avisos CSV
                    </button>
                  )}
                </div>
              </div>

              {abuseReportsSummary && (
                <div
                  data-testid="vm-admin-reports-triage-strip"
                  className="vm-panel"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                    gap: "12px",
                    padding: "14px 16px",
                    borderColor: "var(--vm-border-emerald)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Avisos abiertos
                    </div>
                    <strong className="vm-mono" style={{ fontSize: "1.2rem" }}>
                      {abuseReportsSummary.open_count}
                    </strong>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Prioridad alta
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "2px" }}>
                      <strong
                        className="vm-mono"
                        style={{
                          fontSize: "1.2rem",
                          color:
                            abuseReportsSummary.high_priority_open_count > 0
                              ? "var(--vm-status-danger)"
                              : "var(--vm-text-primary)",
                        }}
                      >
                        {abuseReportsSummary.high_priority_open_count}
                      </strong>
                      {abuseReportsSummary.high_priority_open_count > 0 && reportFilter !== "high" && (
                        <button
                          type="button"
                          data-testid="btn-filter-high-priority-reports"
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          style={{ minHeight: "28px", padding: "3px 10px", fontSize: "0.75rem" }}
                          onClick={() => setReportFilter("high")}
                        >
                          Ver urgentes
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Anuncios en cuarentena
                    </div>
                    <strong className="vm-mono" style={{ fontSize: "1.2rem", color: "var(--vm-brand-accent)" }}>
                      {abuseReportsSummary.quarantined_listings_count}
                    </strong>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Umbral auto-cuarentena
                    </div>
                    <strong className="vm-mono" style={{ fontSize: "1.2rem" }}>
                      {abuseReportsSummary.auto_quarantine_threshold} avisos
                    </strong>
                  </div>
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                <div style={{ position: "relative", flex: "1 1 260px", minWidth: 0 }}>
                  <Search
                    size={15}
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left: "12px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--vm-text-secondary)",
                    }}
                  />
                  <input
                    type="search"
                    aria-label="Filtrar avisos e incidencias"
                    className="vm-input"
                    style={{ paddingLeft: "36px" }}
                    placeholder="Buscar por título del vehículo, motivo, detalle o correo..."
                    value={reportSearch}
                    onChange={(e) => setReportSearch(e.target.value)}
                  />
                </div>
                {reportSearch && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    onClick={() => setReportSearch("")}
                  >
                    Limpiar búsqueda
                  </button>
                )}
              </div>

              {filteredAbuseReports.length === 0 ? (
                <div className="vm-panel">No existen avisos ni incidencias en esta vista.</div>
              ) : (
                filteredAbuseReports.map((rep) => (
                  <div key={rep.public_id} className="vm-panel" style={{ display: "grid", gap: "10px", minWidth: 0 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", alignItems: "center" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                        <strong>{rep.listing_title}</strong> ·{" "}
                        <span>{rep.reason_label ?? REPORT_REASON_ES[rep.reason] ?? "Incidencia reportada"}</span>
                        {rep.listing_slug && (
                          <Link
                            to={`/vehiculo/${rep.listing_slug}`}
                            className="vm-btn vm-btn-ghost vm-btn-sm"
                            style={{ minHeight: "28px", padding: "2px 8px", fontSize: "0.78rem" }}
                          >
                            Ver anuncio afectado
                          </Link>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        {rep.severity_label_es && (
                          <span
                            className={`vm-badge ${
                              rep.severity_tier === "high" ? "vm-badge-sold" : ""
                            }`}
                          >
                            {rep.severity_label_es}
                          </span>
                        )}
                        {typeof rep.open_reports_on_listing === "number" && rep.open_reports_on_listing > 1 && (
                          <span className="vm-badge vm-mono">
                            {rep.open_reports_on_listing} avisos abiertos
                          </span>
                        )}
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
                      {rep.status !== "open" && rep.resolution_notes
                        ? ` · Resolución: ${rep.resolution_notes}`
                        : ""}
                    </div>

                    {rep.status === "open" && (
                      <div style={{ display: "grid", gap: "8px", marginTop: "4px" }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                          <span style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                            Notas rápidas:
                          </span>
                          {[
                            "Incidencia verificada y corregida",
                            "Anuncio retirado cautelarmente por incumplimiento",
                            "Comprobado sin anomalías aparentes",
                          ].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{ minHeight: "28px", padding: "2px 8px", fontSize: "0.76rem" }}
                              onClick={() => setReportNotes({ ...reportNotes, [rep.public_id]: preset })}
                            >
                              + {preset}
                            </button>
                          ))}
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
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
                            if (typeof window !== "undefined") {
                              window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                            }
                            setFeedback({ ok: true, text: "Incidencia confirmada y gestionada." });
                          }}
                        >
                          Confirmar incidencia
                        </button>
                        <button
                          type="button"
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/moderation/reports/${rep.public_id}/`, {
                              method: "PATCH",
                              body: {
                                status: "upheld",
                                listing_action: "withdraw",
                                resolution_notes: reportNotes[rep.public_id] ?? "",
                              },
                            });
                            await loadAbuseReports();
                            if (typeof window !== "undefined") {
                              window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                            }
                            setFeedback({
                              ok: true,
                              text: "Incidencia confirmada y anuncio retirado cautelarmente del escaparate.",
                            });
                          }}
                        >
                          Confirmar y retirar anuncio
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
                            if (typeof window !== "undefined") {
                              window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
                            }
                            setFeedback({ ok: true, text: "Aviso desestimado tras comprobación." });
                          }}
                        >
                          Desestimar
                        </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </section>
          )}

          {activeTab === "moderation" && canModerate && (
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
                      {filteredModListings.some(
                        (item) =>
                          item.status === "pending_moderation" &&
                          item.moderation_readiness_es === "Listo para publicar" &&
                          !item.price_triage?.is_anomalous
                      ) && (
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
            <div style={{ display: "grid", gap: "var(--vm-space-6)", minWidth: 0, maxWidth: "100%" }}>
              <section className="vm-panel" style={{ display: "grid", gap: "16px", minWidth: 0, maxWidth: "100%" }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ margin: 0 }}>Directorio de cuentas de usuarios ({filteredUsers.length})</h2>
                    <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                      Gestione permisos, estado operativo y sesiones conectadas en tiempo real.
                    </p>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", minWidth: 0, maxWidth: "100%" }}>
                    <input
                      type="search"
                      aria-label="Buscar cuenta de usuario"
                      className="vm-input"
                      placeholder="Filtrar por nombre o correo..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      style={{ minWidth: "min(100%, 230px)", minHeight: "38px" }}
                    />
                    {filteredUsers.length > 0 && (
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={() =>
                          downloadCsvFile(
                            "directorio-cuentas.csv",
                            ["Nombre", "Correo", "Rol", "Estado", "Doble verificación"],
                            filteredUsers.map((u) => [
                              u.full_name,
                              u.email,
                              u.role_slug === "admin" ? "Administrador" : "Usuario",
                              u.account_status === "active" ? "Activa" : "Suspendida",
                              u.mfa_enabled ? "Activa" : "No configurada",
                            ])
                          )
                        }
                      >
                        <Download size={15} aria-hidden="true" /> Exportar CSV
                      </button>
                    )}
                  </div>
                </div>

                {usersGovernanceSummary && (
                  <div
                    data-testid="vm-admin-users-governance-strip"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                      gap: "12px",
                      padding: "12px 14px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-emerald)",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                        Cuentas registradas
                      </div>
                      <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                        {usersGovernanceSummary.total_accounts}
                      </strong>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                        Adopción MFA
                      </div>
                      <strong className="vm-mono" style={{ fontSize: "1.15rem", color: "var(--vm-brand-accent)" }}>
                        {usersGovernanceSummary.mfa_adoption_pct} %
                      </strong>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                        Sesiones activas
                      </div>
                      <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                        {usersGovernanceSummary.active_sessions_count}
                      </strong>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.75rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                        Suspendidas
                      </div>
                      <strong className="vm-mono" style={{ fontSize: "1.15rem" }}>
                        {usersGovernanceSummary.suspended_count}
                      </strong>
                    </div>
                  </div>
                )}

                <div
                  className="vm-pill-rail"
                  tabIndex={0}
                  role="region"
                  aria-label="Filtros del directorio de cuentas"
                  style={{ minWidth: 0, maxWidth: "100%" }}
                >
                  {(
                    [
                      ["", "Todas las cuentas", undefined],
                      ["admin", "Administradores", undefined],
                      ["user", "Usuarios", undefined],
                      ["no_mfa", "Sin MFA", "btn-users-filter-no-mfa"],
                      ["active_sessions", "Con sesión activa", "btn-users-filter-active-sessions"],
                      ["suspended", "Cuentas suspendidas", undefined],
                    ] as const
                  ).map(([val, label, testId]) => (
                    <button
                      key={val}
                      type="button"
                      data-testid={testId}
                      style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                      className={`vm-btn vm-btn-sm ${userRoleFilter === val ? "vm-btn-primary" : "vm-btn-ghost"}`}
                      onClick={() => setUserRoleFilter(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div style={{ display: "grid", gap: "12px" }}>
                  {filteredUsers.map((u) => {
                    const cleanName = u.full_name.replace(/\s*\([^)]*\)\s*$/, "");
                    return (
                      <div
                        key={u.public_id}
                        style={{
                          display: "grid",
                          gap: "10px",
                          paddingBottom: "14px",
                          borderBottom: "1px solid var(--vm-border-subtle)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "12px",
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                              <strong>{cleanName}</strong>
                              <span style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                                {u.email}
                              </span>
                              <span
                                className={`vm-badge ${
                                  u.account_status === "active" ? "vm-badge-accent" : "vm-badge-sold"
                                }`}
                              >
                                {u.account_status === "active" ? "Cuenta activa" : "Suspendida"}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                              Rol: <strong>{u.role_slug === "admin" ? "Administrador" : "Usuario"}</strong> · Doble
                              verificación: <strong>{u.mfa_enabled ? "Activa" : "No configurada"}</strong>
                              {typeof u.published_listings_count === "number"
                                ? ` · ${u.published_listings_count} publicados`
                                : ""}
                              {typeof u.active_sessions_count === "number"
                                ? ` · ${u.active_sessions_count} sesiones activas`
                                : ""}
                              {u.sanction_reason ? ` · Motivo sanción: ${u.sanction_reason}` : ""}
                            </div>
                          </div>

                          {u.public_id !== user.public_id && hasPerm("users.manage_accounts") && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                              {hasPerm("users.manage_roles") && (
                                <select
                                  aria-label={`Cambiar rol de ${u.email}`}
                                  className="vm-select"
                                  style={{ minHeight: "38px", width: "auto", minWidth: "155px" }}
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
                                aria-label={`Cerrar sesiones de ${cleanName}`}
                                className="vm-btn vm-btn-ghost vm-btn-sm"
                                onClick={() => void handleRevokeUserSessions(u)}
                              >
                                Cerrar sesiones
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateUserAccount(u.public_id, {
                                    account_status: u.account_status === "active" ? "suspended" : "active",
                                    sanction_reason:
                                      u.account_status === "active"
                                        ? sanctionNotes[u.public_id]?.trim() ||
                                          "Cuenta sancionada por administración"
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
                                    onClick={() => void handleDeleteUserAccount(u.public_id)}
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

                        {u.public_id !== user.public_id &&
                          hasPerm("users.manage_accounts") &&
                          u.account_status === "active" && (
                            <input
                              type="text"
                              aria-label={`Motivo de sanción opcional para ${cleanName}`}
                              placeholder="Motivo de suspensión opcional (visible para el titular si se suspende)..."
                              className="vm-input"
                              style={{ minHeight: "34px", fontSize: "0.84rem" }}
                              value={sanctionNotes[u.public_id] ?? ""}
                              onChange={(e) =>
                                setSanctionNotes({ ...sanctionNotes, [u.public_id]: e.target.value })
                              }
                            />
                          )}
                      </div>
                    );
                  })}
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
