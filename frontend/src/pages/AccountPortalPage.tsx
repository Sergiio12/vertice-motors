import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
  Check,
  Copy,
  Download,
  Edit3,
  Heart,
  MessageSquare,
  PlusCircle,
  Shield,
  Upload,
  UserCheck,
} from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { ResponsiveImage } from "../components/ResponsiveImage";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import type { VehicleListing } from "../types/domain";
import type { AccountNotificationItem } from "./account/AccountInquiriesAppointmentsTab";
import type { PublishStudioPrefill } from "./account/AccountPublishStudioTab";

let resolvedPublishStudioTab: React.ComponentType<{
  isAdmin: boolean;
  userCity?: string;
  prefill: PublishStudioPrefill | null;
  onConsumePrefill: () => void;
  onListingCreated: () => Promise<void>;
}> | null = null;

const loadAccountPublishChunk = () =>
  import("./account/AccountPublishStudioTab").then((m) => {
    resolvedPublishStudioTab = m.AccountPublishStudioTab;
    return { default: m.AccountPublishStudioTab };
  });

const LazyAccountPublishStudioTab = React.lazy(loadAccountPublishChunk);

const AccountFavoritesAlertsTab = React.lazy(() =>
  import("./account/AccountFavoritesAlertsTab").then((m) => ({
    default: m.AccountFavoritesAlertsTab,
  }))
);
const AccountInquiriesAppointmentsTab = React.lazy(() =>
  import("./account/AccountInquiriesAppointmentsTab").then((m) => ({
    default: m.AccountInquiriesAppointmentsTab,
  }))
);
const AccountProfileSecurityTab = React.lazy(() =>
  import("./account/AccountProfileSecurityTab").then((m) => ({
    default: m.AccountProfileSecurityTab,
  }))
);

const prefetchAccountPublishChunk = () => {
  void loadAccountPublishChunk();
};
const prefetchAccountFavoritesChunk = () => {
  void import("./account/AccountFavoritesAlertsTab");
};
const prefetchAccountInquiriesChunk = () => {
  void import("./account/AccountInquiriesAppointmentsTab");
};
const prefetchAccountProfileChunk = () => {
  void import("./account/AccountProfileSecurityTab");
};

const AccountSubtabFallback: React.FC = () => (
  <div className="vm-skeleton" role="status" aria-live="polite" style={{ height: "220px", borderRadius: "var(--vm-radius-md)" }} />
);

type PortalTab = "requests" | "publish" | "favorites" | "inquiries" | "profile";

interface MyValuationItem {
  public_id: string;
  reference_code: string;
  category_slug: string;
  brand_name: string;
  brand_slug: string;
  model_name: string;
  year: number;
  mileage_km: number;
  power_cv: number;
  fuel_type: string;
  transmission?: string;
  estimated_min_eur: number;
  estimated_ideal_eur: number;
  estimated_max_eur: number;
  status: string;
  status_label_es: string;
  admin_appraised_eur?: number | null;
  admin_notes?: string;
  created_at: string;
  reviewed_at?: string | null;
}

const STATUS_BADGES: Record<string, { label: string; color: string }> = {
  published: { label: "Publicado", color: "var(--vm-brand-accent)" },
  paused: { label: "Pausado", color: "#E5B24A" },
  pending_moderation: { label: "Pendiente de aprobación", color: "#E5B24A" },
  rejected: { label: "Rechazado por administración", color: "var(--vm-status-danger)" },
  sold: { label: "Vendido", color: "var(--vm-text-secondary)" },
  withdrawn: { label: "Retirado", color: "var(--vm-text-secondary)" },
  draft: { label: "Borrador (solo admin)", color: "var(--vm-text-secondary)" },
  archived: { label: "Archivado", color: "var(--vm-text-secondary)" },
};

export const AccountPortalPage: React.FC = () => {
  const { user, loading } = useAuth();
  const { config, formatPrice, formatMileage, isFeatureEnabled } = usePlatform();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    document.title = `Mi cuenta — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
    prefetchAccountPublishChunk();
  }, [config.sections.visual_identity.brand_name]);

  const rawTab = searchParams.get("tab") ?? "requests";
  const activeTab: PortalTab =
    rawTab === "publish" || rawTab === "publicar"
      ? "publish"
      : rawTab === "favorites" || rawTab === "guardados"
      ? "favorites"
      : rawTab === "inquiries" || rawTab === "consultas" || rawTab === "appointments"
      ? "inquiries"
      : rawTab === "profile" || rawTab === "security"
      ? "profile"
      : "requests";

  const isAdmin = Boolean(user && user.role_slug === "admin");
  const tabRailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const rail = tabRailRef.current;
    if (!rail || typeof rail.scrollTo !== "function") return;
    const activeBtn = rail.querySelector('[role="tab"][aria-selected="true"]') as HTMLElement | null;
    if (!activeBtn) return;
    const targetLeft = Math.max(
      0,
      activeBtn.offsetLeft - rail.clientWidth / 2 + activeBtn.offsetWidth / 2
    );
    rail.scrollTo({ left: targetLeft, behavior: "smooth" });
  }, [activeTab]);

  const [myListings, setMyListings] = useState<VehicleListing[]>([]);
  const [myValuations, setMyValuations] = useState<MyValuationItem[]>([]);
  const [requestsFilter, setRequestsFilter] = useState<
    "all" | "published" | "pending_moderation" | "with_unanswered"
  >("all");
  const [requestsSearch, setRequestsSearch] = useState<string>("");
  const [bulkListingSelection, setBulkListingSelection] = useState<string[]>([]);
  const [bulkListingBusy, setBulkListingBusy] = useState(false);
  const [notifications, setNotifications] = useState<AccountNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [copiedListingSlug, setCopiedListingSlug] = useState<string | null>(null);
  const [loadingTab, setLoadingTab] = useState(false);

  // Edición rápida en línea de anuncio propio
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [editPriceEur, setEditPriceEur] = useState("");
  const [editMileageKm, setEditMileageKm] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editingImages, setEditingImages] = useState<
    { id: number; image_url: string; alt_text: string }[]
  >([]);
  const [uploadingEditImage, setUploadingEditImage] = useState(false);
  const [listingActionMsg, setListingActionMsg] = useState("");
  const [sellerSummary, setSellerSummary] = useState<{
    published_count: number;
    pending_moderation_count: number;
    draft_count: number;
    sold_count: number;
    favorites_received_count: number;
    unanswered_inquiries_count: number;
    action_tips_es: string[];
  } | null>(null);
  const [qualityReports, setQualityReports] = useState<
    Record<
      string,
      {
        score_pct: number;
        grade_label_es: string;
        completed_strengths_es: string[];
        next_improvements_es: string[];
        matching_saved_alerts_count?: number;
        inquiries_count?: number;
        ideal_market_price_eur?: number;
        estimated_sale_window_label_es?: string;
      }
    >
  >({});
  const [priceImpactNotes, setPriceImpactNotes] = useState<Record<string, string>>({});
  const [publishPrefill, setPublishPrefill] = useState<PublishStudioPrefill | null>(null);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvImporting, setCsvImporting] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoadingTab(true);
    type SellerSummaryPayload = {
      published_count: number;
      pending_moderation_count: number;
      draft_count: number;
      sold_count: number;
      favorites_received_count: number;
      unanswered_inquiries_count: number;
      action_tips_es: string[];
    };
    type ListingsBootstrap = {
      results?: VehicleListing[];
      summary?: SellerSummaryPayload;
      valuations?: MyValuationItem[];
    };
    try {
      // «Mis solicitudes» se hidrata con 1 sola petición: anuncios + resumen comercial + tasaciones.
      const bundled = await apiRequest<ListingsBootstrap>(
        "/api/v1/seller/listings/?include_summary=1",
        { bypassCache: true }
      ).catch(() => null);

      let list: VehicleListing[] = Array.isArray(bundled?.results) ? bundled.results : [];
      let summary: SellerSummaryPayload | null = bundled?.summary ?? null;
      let valuations: MyValuationItem[] = Array.isArray(bundled?.valuations) ? bundled.valuations : [];
      let bundledOk = Boolean(bundled?.summary) || Array.isArray(bundled?.valuations);

      if (!bundledOk) {
        // Compatibilidad con respuestas antiguas o mocks parciales: peticiones individuales.
        const [res, sumRes, valRes] = await Promise.all([
          apiRequest<{ results: VehicleListing[] }>("/api/v1/seller/listings/", {
            bypassCache: true,
          }).catch(() => ({ results: [] })),
          apiRequest<SellerSummaryPayload>("/api/v1/seller/dashboard-summary/", {
            bypassCache: true,
          }).catch(() => null),
          apiRequest<{ results?: MyValuationItem[] }>("/api/v1/valuations/mine/", {
            bypassCache: true,
          }).catch(() => ({ results: [] })),
        ]);
        list = Array.isArray(res?.results) ? res.results : list;
        summary = sumRes ?? summary;
        valuations = Array.isArray(valRes?.results) ? valRes.results : valuations;
      }

      // El usuario estándar jamás visualiza borradores
      setMyListings(isAdmin ? list : list.filter((item) => item.status !== "draft"));
      setMyValuations(valuations);
      if (summary && typeof summary.published_count === "number") {
        setSellerSummary(summary);
      }
    } catch {
      setMyListings([]);
      setMyValuations([]);
    } finally {
      setLoadingTab(false);
    }
  }, [isAdmin]);

  const notificationsEnabled = isFeatureEnabled("notifications_center");
  const loadNotifications = useCallback(async () => {
    if (!notificationsEnabled) return;
    try {
      const res = await apiRequest<{ unread_count?: number; results?: AccountNotificationItem[] }>(
        "/api/v1/notifications/",
        { bypassCache: true }
      );
      if (Array.isArray(res?.results)) {
        setNotifications(res.results);
      }
      if (typeof res?.unread_count === "number") {
        setUnreadCount(res.unread_count);
      }
    } catch {
      // Silencioso en mocks parciales
    }
  }, [notificationsEnabled]);

  const handleSyncNotifications = useCallback(
    (items: AccountNotificationItem[], unread: number) => {
      setNotifications(items);
      setUnreadCount(unread);
    },
    []
  );

  const userIdentityKey = user ? user.public_id || user.email || "authenticated" : "";

  useEffect(() => {
    if (!userIdentityKey || activeTab === "inquiries") return;
    void loadNotifications();
  }, [userIdentityKey, activeTab, loadNotifications]);

  useEffect(() => {
    if (!userIdentityKey) return;
    if (activeTab === "requests") void loadRequests();
  }, [userIdentityKey, activeTab, loadRequests]);

  if (loading) {
    return (
      <div className="vm-container vm-page-shell">
        <div className="vm-skeleton" style={{ height: "240px" }} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/acceso" replace />;
  }

  const setTab = (tab: PortalTab) => {
    setSearchParams({ tab });
  };

  const openOwnerEdit = (item: VehicleListing) => {
    setEditingListingId(item.public_id);
    setEditPriceEur(String(item.price_eur));
    setEditMileageKm(String(item.mileage_km));
    setEditDescription(item.description ?? "");
    setEditingImages(Array.isArray(item.images) ? item.images : []);
    setListingActionMsg("");
    void apiRequest<{ images?: { id: number; image_url: string; alt_text: string }[] }>(
      `/api/v1/seller/listings/${item.public_id}/`
    )
      .then((det) => {
        if (Array.isArray(det?.images)) {
          setEditingImages(det.images);
        }
      })
      .catch(() => {
        // Silencioso en mocks parciales
      });
  };

  const handleDeleteListingImage = async (publicId: string, imageId: number) => {
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/images/${imageId}/`, {
        method: "DELETE",
      });
      setEditingImages((prev) => prev.filter((img) => img.id !== imageId));
      setListingActionMsg("Fotografía eliminada del anuncio.");
      await loadRequests();
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError ? err.message : "No se pudo eliminar la fotografía."
      );
    }
  };

  const handleUploadListingImage = async (publicId: string, file: File) => {
    setUploadingEditImage(true);
    setListingActionMsg("");
    try {
      const fd = new FormData();
      fd.append("image", file);
      const createdImg = await apiRequest<{ id: number; image_url: string; alt_text: string }>(
        `/api/v1/seller/listings/${publicId}/images/`,
        {
          method: "POST",
          body: fd,
          isFormData: true,
        }
      );
      if (createdImg?.id) {
        setEditingImages((prev) => [...prev, createdImg]);
      }
      setListingActionMsg("Fotografía añadida al anuncio.");
      await loadRequests();
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError ? err.message : "No se pudo adjuntar la fotografía."
      );
    } finally {
      setUploadingEditImage(false);
    }
  };

  const handleSaveOwnerListing = async (e: React.FormEvent, publicId: string) => {
    e.preventDefault();
    setListingActionMsg("");
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/`, {
        method: "PATCH",
        body: {
          price_eur: Number(editPriceEur),
          mileage_km: Number(editMileageKm),
          ...(editDescription.trim() ? { description: editDescription.trim() } : {}),
        },
      });
      setEditingListingId(null);
      setListingActionMsg("Anuncio actualizado correctamente.");
      await loadRequests();
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError ? err.message : "No se pudieron guardar los cambios."
      );
    }
  };

  const handleListingTransition = async (
    publicId: string,
    action: "mark_sold" | "withdraw" | "pause" | "resume"
  ) => {
    setListingActionMsg("");
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/transition/`, {
        method: "POST",
        body: { action },
      });
      const messages: Record<string, string> = {
        mark_sold: "Vehículo marcado como vendido.",
        withdraw: "Solicitud retirada del catálogo.",
        pause: "Anuncio pausado temporalmente.",
        resume: "Anuncio reanudado correctamente.",
      };
      setListingActionMsg(messages[action] ?? "Estado actualizado.");
      await loadRequests();
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError ? err.message : "No se pudo actualizar el estado."
      );
    }
  };

  const toggleBulkListingSelection = (publicId: string) => {
    setBulkListingSelection((prev) =>
      prev.includes(publicId) ? prev.filter((id) => id !== publicId) : [...prev, publicId]
    );
  };

  const selectBulkPausableListings = () => {
    setBulkListingSelection(myListings.filter((item) => item.status === "published").map((item) => item.public_id));
  };

  const handleBulkListingTransition = async (action: "pause" | "resume") => {
    if (bulkListingSelection.length === 0) return;
    setBulkListingBusy(true);
    setListingActionMsg("");
    try {
      const res = await apiRequest<{ processed_count: number; skipped_count: number }>(
        "/api/v1/seller/listings/bulk-transition/",
        {
          method: "POST",
          body: { public_ids: bulkListingSelection, action },
        }
      );
      const verb = action === "pause" ? "pausados" : "reactivados";
      setListingActionMsg(
        `${res.processed_count} anuncio(s) ${verb} en una sola operación` +
          (res.skipped_count > 0 ? ` (${res.skipped_count} sin cambios por estado incompatible).` : ".")
      );
      setBulkListingSelection([]);
      await loadRequests();
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError
          ? err.message
          : "No se pudo aplicar la acción masiva sobre los anuncios."
      );
    } finally {
      setBulkListingBusy(false);
    }
  };

  const handleBulkReprice = async (discountPct: number) => {
    if (bulkListingSelection.length === 0) return;
    setBulkListingBusy(true);
    setListingActionMsg("");
    try {
      const res = await apiRequest<{
        processed_count: number;
        skipped_count: number;
        repriced?: Record<string, { previous_price_eur: number; new_price_eur: number }>;
      }>("/api/v1/seller/listings/bulk-transition/", {
        method: "POST",
        body: {
          public_ids: bulkListingSelection,
          action: "reprice",
          discount_pct: discountPct,
        },
      });
      setListingActionMsg(
        `Rebaja del ${discountPct} % aplicada a ${res.processed_count} anuncio(s)` +
          (res.skipped_count > 0 ? ` (${res.skipped_count} sin cambios).` : ".")
      );
      setBulkListingSelection([]);
      await loadRequests();
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError
          ? err.message
          : "No se pudo aplicar la rebaja masiva sobre los anuncios."
      );
    } finally {
      setBulkListingBusy(false);
    }
  };

  const handleToggleQualityScore = async (publicId: string) => {
    if (qualityReports[publicId]) {
      setQualityReports((prev) => {
        const copy = { ...prev };
        delete copy[publicId];
        return copy;
      });
      return;
    }
    try {
      const res = await apiRequest<{
        score_pct: number;
        grade_label_es: string;
        completed_strengths_es: string[];
        next_improvements_es: string[];
        matching_saved_alerts_count?: number;
        inquiries_count?: number;
        ideal_market_price_eur?: number;
        estimated_sale_window_label_es?: string;
      }>(`/api/v1/seller/listings/${publicId}/quality-score/`);
      setQualityReports((prev) => ({ ...prev, [publicId]: res }));
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError ? err.message : "No se pudo analizar la calidad del anuncio."
      );
    }
  };

  const handleSimulatePriceImpact = async (publicId: string, candidateOverrideEur?: number) => {
    const sim =
      typeof candidateOverrideEur === "number" ? candidateOverrideEur : Number(editPriceEur);
    if (!Number.isFinite(sim) || sim < 500) return;
    try {
      const res = await apiRequest<{ plain_explanation_es: string }>(
        `/api/v1/seller/listings/${publicId}/price-impact/`,
        {
          method: "POST",
          body: { simulated_price_eur: sim },
        }
      );
      setPriceImpactNotes((prev) => ({ ...prev, [publicId]: res.plain_explanation_es }));
    } catch (err) {
      setPriceImpactNotes((prev) => ({
        ...prev,
        [publicId]:
          err instanceof ApiRequestError
            ? err.message
            : "No se pudo simular el impacto del precio.",
      }));
    }
  };

  const applyQuickOwnPriceAdjustment = (
    publicId: string,
    mode: "pct" | "eur",
    deltaValue: number,
    fallbackPriceEur: number
  ) => {
    const currentBase = Number(editPriceEur) > 0 ? Number(editPriceEur) : fallbackPriceEur;
    const rawCandidate =
      mode === "pct" ? currentBase * (1 + deltaValue / 100) : currentBase + deltaValue;
    const nextPrice = Math.max(500, Math.round(rawCandidate / 100) * 100);
    setEditPriceEur(String(nextPrice));
    void handleSimulatePriceImpact(publicId, nextPrice);
  };

  const handleExportCsv = async () => {
    try {
      const payload = await apiRequest<{ filename?: string; csv_content?: string }>(
        "/api/v1/seller/listings/export-csv/?enc_csv=1"
      );
      if (payload?.csv_content) {
        const blob = new Blob([payload.csv_content], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = payload.filename || "mis_solicitudes.csv";
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      // Silencioso
    }
  };

  const handleDownloadCsvTemplate = () => {
    const sample =
      "category_slug,brand_slug,model_name,title,year,mileage_km,power_cv,fuel_type,transmission,price_eur,province,city,color,description\n" +
      "coches,porsche,911 Carrera S,Porsche 911 Carrera S PDK,2023,14500,450,gasolina,automatico,142900,Madrid,Madrid,Negro Metalizado,Unidad nacional con historial completo.\n";
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "plantilla_vehiculos_vertice.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) return;
    setCsvImporting(true);
    setListingActionMsg("");
    try {
      const fd = new FormData();
      fd.append("file", csvFile);
      const res = await apiRequest<{ created_count?: number; errors?: { row: number; error: string }[] }>(
        "/api/v1/seller/listings/import-csv/",
        {
          method: "POST",
          body: fd,
        }
      );
      const count = res?.created_count ?? 0;
      const errCount = Array.isArray(res?.errors) ? res.errors.length : 0;
      setListingActionMsg(
        errCount > 0
          ? `${count} solicitudes importadas (${errCount} filas con avisos de validación).`
          : `${count} solicitudes importadas correctamente.`
      );
      setCsvFile(null);
      setCsvImportOpen(false);
      await loadRequests();
    } catch (err) {
      setListingActionMsg(
        err instanceof ApiRequestError
          ? err.message
          : "No se pudo procesar el archivo CSV. Revisa las columnas de la plantilla."
      );
    } finally {
      setCsvImporting(false);
    }
  };

  return (
    <div className="vm-container vm-page-shell">
      <div
        className="vm-page-hero-band"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "14px",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.55rem, 2.8vw, 2.1rem)" }}>
            Hola, {user.full_name || user.email}
          </h1>
          <p style={{ margin: "4px 0 0", color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
            Rol asignado: <strong>{isAdmin ? "Administrador" : "Usuario"}</strong>
          </p>
        </div>

        {isAdmin && (
          <Link to="/panel-admin" className="vm-btn vm-btn-secondary">
            <Shield size={16} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
            <span>Ir al panel de administración</span>
          </Link>
        )}
      </div>

      {/* Navegación limpia de cuenta (deslizable horizontalmente en una sola fila en móvil con autocentrado) */}
      <div
        ref={tabRailRef}
        role="tablist"
        aria-label="Secciones de mi cuenta"
        className="vm-pill-rail"
        style={{
          marginBottom: "20px",
          borderBottom: "1px solid var(--vm-border-subtle)",
          paddingBottom: "10px",
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "requests"}
          className={`vm-btn ${activeTab === "requests" ? "vm-btn-primary" : "vm-btn-secondary"}`}
          onClick={() => setTab("requests")}
        >
          <span>{isAdmin ? "Mis anuncios" : "Mis solicitudes"}</span>
        </button>

        {isFeatureEnabled("user_listing_publication") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "publish"}
            className={`vm-btn ${activeTab === "publish" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onPointerEnter={prefetchAccountPublishChunk}
            onFocus={prefetchAccountPublishChunk}
            onClick={() => setTab("publish")}
          >
            <PlusCircle size={16} aria-hidden="true" />
            <span>{isAdmin ? "Publicar vehículo" : "Solicitar publicación"}</span>
          </button>
        )}

        {isFeatureEnabled("favorites") && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "favorites"}
            className={`vm-btn ${activeTab === "favorites" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onPointerEnter={prefetchAccountFavoritesChunk}
            onFocus={prefetchAccountFavoritesChunk}
            onClick={() => setTab("favorites")}
          >
            <Heart size={16} aria-hidden="true" />
            <span>Guardados</span>
          </button>
        )}

        {(isFeatureEnabled("seller_contact") ||
          isFeatureEnabled("appointment_booking") ||
          isFeatureEnabled("notifications_center")) && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "inquiries"}
            className={`vm-btn ${activeTab === "inquiries" ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onPointerEnter={prefetchAccountInquiriesChunk}
            onFocus={prefetchAccountInquiriesChunk}
            onClick={() => setTab("inquiries")}
          >
            <MessageSquare size={16} aria-hidden="true" />
            <span>
              Consultas y citas{unreadCount > 0 ? ` (${unreadCount})` : ""}
            </span>
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "profile"}
          className={`vm-btn ${activeTab === "profile" ? "vm-btn-primary" : "vm-btn-secondary"}`}
          onPointerEnter={prefetchAccountProfileChunk}
          onFocus={prefetchAccountProfileChunk}
          onClick={() => setTab("profile")}
        >
          <UserCheck size={16} aria-hidden="true" />
          <span>Perfil y seguridad</span>
        </button>
      </div>

      <div key={activeTab} className="vm-surface-enter">
      {/* Pestaña 1: Solicitudes enviadas */}
      {activeTab === "requests" && (
        <section style={{ display: "grid", gap: "14px" }}>
          {sellerSummary && (
            <div
              className="vm-card"
              style={{
                padding: "14px 16px",
                display: "grid",
                gap: "10px",
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))",
                  gap: "8px",
                  fontSize: "0.84rem",
                }}
              >
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  Publicados: <strong className="vm-mono">{sellerSummary.published_count}</strong>
                </div>
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  En revisión: <strong className="vm-mono">{sellerSummary.pending_moderation_count}</strong>
                </div>
                {isAdmin && (
                  <div
                    style={{
                      padding: "8px 10px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    Borradores: <strong className="vm-mono">{sellerSummary.draft_count}</strong>
                  </div>
                )}
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  Guardado en favoritos:{" "}
                  <strong className="vm-mono">{sellerSummary.favorites_received_count}</strong>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSearchParams(
                      sellerSummary.unanswered_inquiries_count > 0
                        ? { tab: "inquiries", filter: "pending" }
                        : { tab: "inquiries" }
                    )
                  }
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border:
                      sellerSummary.unanswered_inquiries_count > 0
                        ? "1px solid var(--vm-brand-accent)"
                        : "1px solid var(--vm-border-subtle)",
                    color: "var(--vm-text-primary)",
                    fontFamily: "inherit",
                    fontSize: "0.84rem",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  Consultas nuevas:{" "}
                  <strong className="vm-mono" style={{ color: "var(--vm-brand-accent)" }}>
                    {sellerSummary.unanswered_inquiries_count}
                  </strong>
                </button>
              </div>
              {(sellerSummary.action_tips_es ?? [])[0] && (
                <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                  {sellerSummary.action_tips_es[0]}
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
            {listingActionMsg ? (
              <span role="status" style={{ fontSize: "0.86rem", color: "var(--vm-brand-accent)" }}>
                {listingActionMsg}
              </span>
            ) : (
              <span />
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {(isFeatureEnabled("user_listing_publication") || isAdmin) && (
                <button
                  type="button"
                  aria-expanded={csvImportOpen}
                  className="vm-btn vm-btn-secondary"
                  onClick={() => setCsvImportOpen((v) => !v)}
                >
                  <Upload size={15} aria-hidden="true" />
                  <span>{csvImportOpen ? "Cerrar importador CSV" : "Importar lote CSV"}</span>
                </button>
              )}
              <button type="button" className="vm-btn vm-btn-ghost" onClick={handleExportCsv}>
                <Download size={15} aria-hidden="true" />
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>

          {csvImportOpen && (
            <form
              onSubmit={handleImportCsv}
              className="vm-card"
              style={{
                padding: "18px",
                borderColor: "var(--vm-border-emerald)",
                display: "grid",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <div>
                  <strong style={{ fontSize: "0.96rem" }}>Importar varios vehículos desde archivo CSV</strong>
                  <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                    Sube un archivo UTF-8 (máx. 2 MB) siguiendo las columnas estándar para crear varias solicitudes de golpe.
                  </p>
                </div>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost vm-btn-sm"
                  onClick={handleDownloadCsvTemplate}
                >
                  Descargar plantilla CSV
                </button>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
                <label htmlFor="vm-seller-csv-file" style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                  Archivo CSV de vehículos
                </label>
                <input
                  id="vm-seller-csv-file"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                  style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}
                />
                <button
                  type="submit"
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  disabled={!csvFile || csvImporting}
                >
                  {csvImporting ? "Importando..." : "Subir lote CSV"}
                </button>
              </div>
            </form>
          )}

          {myValuations.length > 0 && (
            <div
              data-testid="my-valuations-panel"
              className="vm-card"
              style={{ padding: "18px", display: "grid", gap: "12px" }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <div>
                  <strong style={{ fontSize: "0.98rem" }}>Mis tasaciones solicitadas</strong>
                  <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                    Convierte en 1 clic cualquier tasación en una solicitud de anuncio precargada.
                  </p>
                </div>
                <span className="vm-badge vm-mono">{myValuations.length}</span>
              </div>

              <div style={{ display: "grid", gap: "10px" }}>
                {myValuations.map((val) => {
                  const targetPrice = val.admin_appraised_eur ?? val.estimated_ideal_eur;
                  return (
                    <article
                      key={val.public_id}
                      style={{
                        padding: "12px 14px",
                        borderRadius: "var(--vm-radius-sm)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                          <span className="vm-badge vm-mono">{val.reference_code}</span>
                          <strong>
                            {val.brand_name} {val.model_name} ({val.year})
                          </strong>
                          <span className="vm-badge">
                            {val.status === "reviewed" ? "Tasación confirmada" : val.status_label_es}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.83rem", color: "var(--vm-text-secondary)" }}>
                          {formatMileage(val.mileage_km)} · {val.power_cv} CV ·{" "}
                          {val.admin_appraised_eur ? (
                            <>
                              Importe confirmado:{" "}
                              <strong style={{ color: "var(--vm-brand-accent)" }}>
                                {formatPrice(val.admin_appraised_eur)}
                              </strong>
                            </>
                          ) : (
                            <>
                              Punto óptimo estimado:{" "}
                              <strong style={{ color: "var(--vm-text-primary)" }}>
                                {formatPrice(val.estimated_ideal_eur)}
                              </strong>
                            </>
                          )}
                        </div>
                        {val.admin_notes && (
                          <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                            Nota de administración: {val.admin_notes}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        className="vm-btn vm-btn-primary vm-btn-sm"
                        onClick={() => {
                          setPublishPrefill({
                            categorySlug: val.category_slug === "motos" ? "motos" : "coches",
                            brandSlug: val.brand_slug || "porsche",
                            modelName: val.model_name,
                            title: `${val.brand_name} ${val.model_name} (${val.year})`,
                            year: String(val.year),
                            mileageKm: String(val.mileage_km),
                            powerCv: String(val.power_cv),
                            fuelType: val.fuel_type || "gasolina",
                            transmission: val.transmission || undefined,
                            priceEur: String(targetPrice),
                          });
                          setTab("publish");
                        }}
                      >
                        Publicar con esta tasación
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {loadingTab ? (
            <div className="vm-skeleton" style={{ height: "160px" }} />
          ) : myListings.length === 0 ? (
            <div className="vm-card" style={{ padding: "28px", textAlign: "center" }}>
              <p style={{ margin: "0 auto 14px", color: "var(--vm-text-secondary)" }}>
                Aún no has enviado ninguna solicitud de publicación de coche o motocicleta.
              </p>
              <button type="button" className="vm-btn vm-btn-primary" onClick={() => setTab("publish")}>
                Solicitar publicación
              </button>
            </div>
          ) : (
            <>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  minWidth: 0,
                }}
              >
                <div
                  data-testid="vm-seller-requests-filter-rail"
                  role="region"
                  aria-label="Filtrar mis solicitudes por estado"
                  tabIndex={0}
                  className="vm-pill-rail"
                  style={{ flex: "1 1 auto", minWidth: 0 }}
                >
                  {(
                    [
                      { id: "all", label: `Todos (${myListings.length})` },
                      {
                        id: "published",
                        label: `Publicados (${myListings.filter((l) => l.status === "published").length})`,
                      },
                      {
                        id: "pending_moderation",
                        label: `En revisión (${myListings.filter((l) => l.status === "pending_moderation").length})`,
                      },
                      {
                        id: "with_unanswered",
                        label: `Con consultas nuevas (${myListings.filter((l) => (l.seller_traction?.unanswered_inquiries_count ?? 0) > 0).length})`,
                      },
                    ] as const
                  ).map((pill) => {
                    const active = requestsFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        aria-pressed={active}
                        className={`vm-btn vm-btn-sm ${active ? "vm-btn-primary" : "vm-btn-secondary"}`}
                        style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                        onClick={() => setRequestsFilter(pill.id)}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="search"
                  aria-label="Filtrar mis solicitudes"
                  className="vm-input"
                  placeholder="Buscar por modelo o ciudad..."
                  value={requestsSearch}
                  onChange={(e) => setRequestsSearch(e.target.value)}
                  style={{ flex: "1 1 220px", minWidth: "min(100%, 230px)", maxWidth: "320px" }}
                />
              </div>

              <div
                role="region"
                aria-label="Acciones masivas sobre mis anuncios"
                className="vm-card"
                style={{
                  padding: "12px 14px",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <span style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                  Seleccionados: <strong className="vm-mono">{bulkListingSelection.length}</strong>
                </span>
                <button
                  type="button"
                  data-testid="btn-select-pausable-listings"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={selectBulkPausableListings}
                  disabled={bulkListingBusy}
                >
                  Seleccionar publicados (
                  {myListings.filter((item) => item.status === "published").length})
                </button>
                <button
                  type="button"
                  data-testid="btn-bulk-pause-listings"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => void handleBulkListingTransition("pause")}
                  disabled={bulkListingBusy || bulkListingSelection.length === 0}
                >
                  Pausar seleccionados ({bulkListingSelection.length})
                </button>
                <button
                  type="button"
                  data-testid="btn-bulk-resume-listings"
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  onClick={() => void handleBulkListingTransition("resume")}
                  disabled={bulkListingBusy || bulkListingSelection.length === 0}
                >
                  Reactivar seleccionados ({bulkListingSelection.length})
                </button>
                <button
                  type="button"
                  data-testid="btn-bulk-reprice-3"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => void handleBulkReprice(3)}
                  disabled={bulkListingBusy || bulkListingSelection.length === 0}
                >
                  Rebajar 3 % ({bulkListingSelection.length})
                </button>
                <button
                  type="button"
                  data-testid="btn-bulk-reprice-5"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => void handleBulkReprice(5)}
                  disabled={bulkListingBusy || bulkListingSelection.length === 0}
                >
                  Rebajar 5 % ({bulkListingSelection.length})
                </button>
                {bulkListingSelection.length > 0 && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost vm-btn-sm"
                    onClick={() => setBulkListingSelection([])}
                    disabled={bulkListingBusy}
                  >
                    Limpiar selección
                  </button>
                )}
                {bulkListingBusy && (
                  <span role="status" style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                    Aplicando acción masiva...
                  </span>
                )}
              </div>

              {myListings
                .filter((item) => {
                  if (requestsFilter === "published" && item.status !== "published") return false;
                  if (
                    requestsFilter === "pending_moderation" &&
                    item.status !== "pending_moderation"
                  ) {
                    return false;
                  }
                  if (
                    requestsFilter === "with_unanswered" &&
                    (item.seller_traction?.unanswered_inquiries_count ?? 0) <= 0
                  ) {
                    return false;
                  }
                  const q = requestsSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    item.title.toLowerCase().includes(q) ||
                    item.brand_name.toLowerCase().includes(q) ||
                    item.model_name.toLowerCase().includes(q) ||
                    item.city.toLowerCase().includes(q)
                  );
                })
                .map((item) => {
              const badge = STATUS_BADGES[item.status] ?? {
                label: item.status,
                color: "var(--vm-text-secondary)",
              };
              const isEditingThis = editingListingId === item.public_id;
              return (
                <article
                  key={item.public_id}
                  className="vm-card"
                  style={{
                    padding: "18px 20px",
                    display: "grid",
                    gap: "12px",
                  }}
                >
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "10px",
                      minHeight: "24px",
                      fontSize: "0.82rem",
                      color: "var(--vm-text-secondary)",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      data-testid={`chk-bulk-listing-${item.public_id}`}
                      aria-label={`Seleccionar ${item.title} para acciones masivas`}
                      checked={bulkListingSelection.includes(item.public_id)}
                      onChange={() => toggleBulkListingSelection(item.public_id)}
                      style={{ width: "18px", height: "18px", accentColor: "var(--vm-brand-accent)" }}
                    />
                    <span>Seleccionar para acciones masivas</span>
                  </label>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "14px",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                        <h2 style={{ margin: 0, fontSize: "1.08rem" }}>{item.title}</h2>
                        <span
                          style={{
                            fontSize: "0.78rem",
                            fontWeight: 700,
                            color: badge.color,
                            padding: "3px 10px",
                            borderRadius: "var(--vm-radius-sm)",
                            backgroundColor: "var(--vm-bg-elevated)",
                          }}
                        >
                          {badge.label}
                        </span>
                        {item.price_indicator?.label && (
                          <span
                            title={item.price_indicator.explanation_es}
                            style={{
                              fontSize: "0.76rem",
                              fontWeight: 700,
                              color:
                                item.price_indicator.tier === "great_deal" ||
                                item.price_indicator.tier === "good_price"
                                  ? "var(--vm-brand-accent)"
                                  : "var(--vm-text-secondary)",
                              padding: "3px 9px",
                              borderRadius: "var(--vm-radius-sm)",
                              backgroundColor: "var(--vm-bg-elevated)",
                              border: "1px solid var(--vm-border-subtle)",
                            }}
                          >
                            {item.price_indicator.label}
                          </span>
                        )}
                      </div>
                      <div className="vm-mono" style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                        {formatPrice(item.price_eur)} · {item.year} · {formatMileage(item.mileage_km)} · {item.city}
                      </div>
                      {item.seller_traction && (
                        <div
                          data-testid="vm-seller-listing-traction"
                          style={{
                            marginTop: "6px",
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: "8px",
                            padding: "6px 10px",
                            borderRadius: "var(--vm-radius-sm)",
                            backgroundColor: "var(--vm-bg-elevated)",
                            border: "1px solid var(--vm-border-subtle)",
                            fontSize: "0.78rem",
                            color: "var(--vm-text-primary)",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <span>
                            <strong>{item.seller_traction.favorites_count}</strong> en guardados ·{" "}
                            <strong>{item.seller_traction.inquiries_count}</strong>{" "}
                            {item.seller_traction.inquiries_count === 1 ? "consulta" : "consultas"} ·{" "}
                            <strong>{item.seller_traction.appointments_count}</strong>{" "}
                            {item.seller_traction.appointments_count === 1 ? "cita" : "citas"}
                            {typeof item.seller_traction.days_on_market === "number"
                              ? ` · ${item.seller_traction.days_on_market} días publicado`
                              : ""}
                          </span>
                          {item.seller_traction.unanswered_inquiries_count > 0 && (
                            <button
                              type="button"
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              style={{ minHeight: "28px", padding: "2px 8px", fontSize: "0.75rem" }}
                              onClick={() =>
                                setSearchParams({
                                  tab: "inquiries",
                                  listing: item.slug,
                                  filter: "pending",
                                })
                              }
                            >
                              {item.seller_traction.unanswered_inquiries_count} sin responder
                            </button>
                          )}
                        </div>
                      )}
                      {item.moderation_notes && (
                        <p style={{ margin: "6px 0 0", fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                          Nota de revisión: {item.moderation_notes}
                        </p>
                      )}
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                      {item.status === "published" && (
                        <>
                          <Link to={`/vehiculo/${item.slug}`} className="vm-btn vm-btn-secondary">
                            Ver anuncio público
                          </Link>
                          <button
                            type="button"
                            data-testid="btn-copy-seller-listing-link"
                            className="vm-btn vm-btn-secondary"
                            onClick={() => {
                              const fullUrl =
                                typeof window !== "undefined"
                                  ? `${window.location.origin}/vehiculo/${item.slug}`
                                  : `/vehiculo/${item.slug}`;
                              if (navigator?.clipboard?.writeText) {
                                void navigator.clipboard.writeText(fullUrl).catch(() => undefined);
                              }
                              setCopiedListingSlug(item.slug);
                              setListingActionMsg(`Enlace copiado: ${item.title}`);
                              window.setTimeout(() => {
                                setCopiedListingSlug((cur) => (cur === item.slug ? null : cur));
                              }, 2200);
                            }}
                          >
                            {copiedListingSlug === item.slug ? (
                              <>
                                <Check size={14} aria-hidden="true" />
                                <span>Enlace copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy size={14} aria-hidden="true" />
                                <span>Copiar enlace</span>
                              </>
                            )}
                          </button>
                        </>
                      )}

                      {item.status !== "sold" && item.status !== "withdrawn" && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-secondary"
                          onClick={() => void handleToggleQualityScore(item.public_id)}
                        >
                          {qualityReports[item.public_id] ? "Ocultar calidad" : "Analizar calidad"}
                        </button>
                      )}

                      {item.status !== "sold" && item.status !== "withdrawn" && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-secondary"
                          onClick={() =>
                            isEditingThis ? setEditingListingId(null) : openOwnerEdit(item)
                          }
                        >
                          <Edit3 size={15} aria-hidden="true" />
                          <span>{isEditingThis ? "Cerrar edición" : "Editar"}</span>
                        </button>
                      )}

                      {item.status === "published" && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          onClick={() => void handleListingTransition(item.public_id, "pause")}
                        >
                          Pausar
                        </button>
                      )}

                      {item.status === "paused" && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          onClick={() => void handleListingTransition(item.public_id, "resume")}
                        >
                          Reanudar
                        </button>
                      )}

                      {item.status === "published" && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          onClick={() => void handleListingTransition(item.public_id, "mark_sold")}
                        >
                          Marcar vendido
                        </button>
                      )}

                      {item.status !== "sold" && item.status !== "withdrawn" && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          onClick={() => void handleListingTransition(item.public_id, "withdraw")}
                        >
                          Retirar
                        </button>
                      )}

                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary"
                        onClick={() => {
                          setPublishPrefill({
                            categorySlug: item.category_slug === "motos" ? "motos" : "coches",
                            brandSlug: item.brand_slug || undefined,
                            modelName: item.model_name || "",
                            title: item.title || "",
                            year: String(item.year || 2024),
                            mileageKm: String(item.mileage_km ?? 0),
                            powerCv: String(item.power_cv || 150),
                            fuelType: item.fuel_type || undefined,
                            transmission: item.transmission || undefined,
                            province: item.province || undefined,
                            city: item.city || undefined,
                            priceEur: String(item.price_eur || 25000),
                          });
                          setSearchParams({ tab: "publish" });
                        }}
                      >
                        Usar como plantilla
                      </button>
                    </div>
                  </div>

                  {qualityReports[item.public_id] && (
                    <div
                      data-testid="vm-seller-quality-card"
                      className="vm-surface-enter"
                      style={{
                        padding: "12px 14px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-emerald)",
                        display: "grid",
                        gap: "8px",
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--vm-brand-accent)" }}>
                          {qualityReports[item.public_id].score_pct}/100 ·{" "}
                          {qualityReports[item.public_id].grade_label_es}
                        </div>
                        {qualityReports[item.public_id].estimated_sale_window_label_es && (
                          <span className="vm-badge vm-badge-accent">
                            {qualityReports[item.public_id].estimated_sale_window_label_es}
                          </span>
                        )}
                      </div>

                      <div
                        aria-hidden="true"
                        style={{
                          height: "6px",
                          borderRadius: "999px",
                          backgroundColor: "var(--vm-bg-surface)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            backgroundColor: "var(--vm-brand-accent)",
                            transform: `scaleX(${Math.max(0.08, Math.min(1, qualityReports[item.public_id].score_pct / 100))})`,
                            transformOrigin: "left",
                            transition: "transform 280ms var(--vm-ease-out)",
                          }}
                        />
                      </div>

                      {(typeof qualityReports[item.public_id].matching_saved_alerts_count === "number" ||
                        typeof qualityReports[item.public_id].ideal_market_price_eur === "number") && (
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            paddingTop: "2px",
                          }}
                        >
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", fontSize: "0.8rem" }}>
                            {typeof qualityReports[item.public_id].matching_saved_alerts_count === "number" && (
                              <span style={{ color: "var(--vm-text-primary)", fontWeight: 600 }}>
                                {qualityReports[item.public_id].matching_saved_alerts_count}{" "}
                                {qualityReports[item.public_id].matching_saved_alerts_count === 1
                                  ? "alerta activa compatible"
                                  : "alertas activas compatibles"}
                              </span>
                            )}
                            {typeof qualityReports[item.public_id].ideal_market_price_eur === "number" &&
                              qualityReports[item.public_id].ideal_market_price_eur! > 0 && (
                                <span className="vm-mono" style={{ color: "var(--vm-text-secondary)" }}>
                                  Precio óptimo est.:{" "}
                                  {formatPrice(qualityReports[item.public_id].ideal_market_price_eur!)}
                                </span>
                              )}
                          </div>

                          {typeof qualityReports[item.public_id].ideal_market_price_eur === "number" &&
                            qualityReports[item.public_id].ideal_market_price_eur! > 0 &&
                            item.status !== "sold" &&
                            item.status !== "withdrawn" && (
                              <button
                                type="button"
                                className="vm-btn vm-btn-secondary vm-btn-sm"
                                onClick={() => {
                                  const opt = qualityReports[item.public_id].ideal_market_price_eur!;
                                  openOwnerEdit(item);
                                  setEditPriceEur(String(opt));
                                }}
                              >
                                Aplicar precio óptimo
                              </button>
                            )}
                        </div>
                      )}

                      {(qualityReports[item.public_id].completed_strengths_es ?? []).length > 0 && (
                        <div style={{ fontSize: "0.82rem", color: "var(--vm-text-primary)" }}>
                          Puntos fuertes: {qualityReports[item.public_id].completed_strengths_es.join(" · ")}
                        </div>
                      )}
                      {(qualityReports[item.public_id].next_improvements_es ?? []).length > 0 && (
                        <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                          Sugerencias: {qualityReports[item.public_id].next_improvements_es.join(" · ")}
                        </div>
                      )}
                    </div>
                  )}

                  {isEditingThis && (
                    <form
                      onSubmit={(e) => void handleSaveOwnerListing(e, item.public_id)}
                      style={{
                        paddingTop: "12px",
                        borderTop: "1px solid var(--vm-border-subtle)",
                        display: "grid",
                        gap: "12px",
                      }}
                    >
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                        <div>
                          <label
                            htmlFor={`own-price-${item.public_id}`}
                            style={{ display: "block", fontSize: "0.78rem", marginBottom: "4px" }}
                          >
                            Precio (€)
                          </label>
                          <input
                            id={`own-price-${item.public_id}`}
                            type="number"
                            min="500"
                            required
                            className="vm-input"
                            value={editPriceEur}
                            onChange={(e) => setEditPriceEur(e.target.value)}
                          />
                          <div
                            role="group"
                            aria-label="Ajuste rápido de precio"
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: "6px",
                              marginTop: "6px",
                            }}
                          >
                            <button
                              type="button"
                              data-testid="btn-own-price-minus-3pct"
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
                              onClick={() =>
                                applyQuickOwnPriceAdjustment(
                                  item.public_id,
                                  "pct",
                                  -3,
                                  item.price_eur
                                )
                              }
                            >
                              −3 %
                            </button>
                            <button
                              type="button"
                              data-testid="btn-own-price-minus-5pct"
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
                              onClick={() =>
                                applyQuickOwnPriceAdjustment(
                                  item.public_id,
                                  "pct",
                                  -5,
                                  item.price_eur
                                )
                              }
                            >
                              −5 %
                            </button>
                            <button
                              type="button"
                              data-testid="btn-own-price-minus-1000"
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
                              onClick={() =>
                                applyQuickOwnPriceAdjustment(
                                  item.public_id,
                                  "eur",
                                  -1000,
                                  item.price_eur
                                )
                              }
                            >
                              −1.000 €
                            </button>
                          </div>
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost"
                            onClick={() => void handleSimulatePriceImpact(item.public_id)}
                            style={{
                              marginTop: "6px",
                              minHeight: "34px",
                              padding: "4px 10px",
                              fontSize: "0.78rem",
                              color: "var(--vm-brand-accent)",
                            }}
                          >
                            Simular impacto del precio
                          </button>
                          {priceImpactNotes[item.public_id] && (
                            <p style={{ margin: "6px 0 0", fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                              {priceImpactNotes[item.public_id]}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor={`own-km-${item.public_id}`}
                            style={{ display: "block", fontSize: "0.78rem", marginBottom: "4px" }}
                          >
                            Kilometraje (km)
                          </label>
                          <input
                            id={`own-km-${item.public_id}`}
                            type="number"
                            min="0"
                            required
                            className="vm-input"
                            value={editMileageKm}
                            onChange={(e) => setEditMileageKm(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`own-desc-${item.public_id}`}
                          style={{ display: "block", fontSize: "0.78rem", marginBottom: "4px" }}
                        >
                          Descripción (opcional: si modificas el texto volverá a revisión)
                        </label>
                        <textarea
                          id={`own-desc-${item.public_id}`}
                          rows={3}
                          className="vm-textarea"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                        />
                      </div>

                      <div style={{ display: "grid", gap: "8px" }}>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                          <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>
                            Fotografías del anuncio ({editingImages.length})
                          </span>
                          <div>
                            <label
                              htmlFor={`own-add-img-${item.public_id}`}
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              style={{ cursor: uploadingEditImage ? "wait" : "pointer" }}
                            >
                              {uploadingEditImage ? "Subiendo..." : "Añadir fotografía"}
                            </label>
                            <input
                              id={`own-add-img-${item.public_id}`}
                              type="file"
                              accept="image/*"
                              disabled={uploadingEditImage}
                              style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px" }}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) {
                                  void handleUploadListingImage(item.public_id, f);
                                  e.target.value = "";
                                }
                              }}
                            />
                          </div>
                        </div>

                        {editingImages.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                            {editingImages.map((img) => (
                              <div
                                key={img.id}
                                style={{
                                  padding: "6px",
                                  borderRadius: "var(--vm-radius-sm)",
                                  backgroundColor: "var(--vm-bg-elevated)",
                                  border: "1px solid var(--vm-border-subtle)",
                                  display: "grid",
                                  gap: "6px",
                                  width: "128px",
                                }}
                              >
                                <ResponsiveImage
                                  src={img.image_url}
                                  alt={img.alt_text || item.title}
                                  sizes="120px"
                                  widths={[160]}
                                  width={160}
                                  height={87}
                                  loading="lazy"
                                  style={{
                                    width: "100%",
                                    height: "74px",
                                    objectFit: "cover",
                                    borderRadius: "4px",
                                  }}
                                />
                                <button
                                  type="button"
                                  aria-label={`Eliminar fotografía ${img.alt_text || img.id}`}
                                  className="vm-btn vm-btn-ghost vm-btn-sm"
                                  style={{ minHeight: "30px", padding: "2px 6px", fontSize: "0.75rem" }}
                                  onClick={() => void handleDeleteListingImage(item.public_id, img.id)}
                                >
                                  Eliminar foto
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          onClick={() => setEditingListingId(null)}
                        >
                          Cancelar
                        </button>
                        <button type="submit" className="vm-btn vm-btn-primary">
                          Guardar cambios
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
            </>
          )}
        </section>
      )}

      {/* Pestaña 2: Solicitar publicación de coche o motocicleta + Vista previa en tiempo real */}
      {activeTab === "publish" && (() => {
        const ResolvedPublish = resolvedPublishStudioTab;
        const publishProps = {
          isAdmin,
          userCity: user.city || undefined,
          prefill: publishPrefill,
          onConsumePrefill: () => setPublishPrefill(null),
          onListingCreated: loadRequests,
        };
        if (ResolvedPublish) {
          return <ResolvedPublish {...publishProps} />;
        }
        return (
          <Suspense fallback={<AccountSubtabFallback />}>
            <LazyAccountPublishStudioTab {...publishProps} />
          </Suspense>
        );
      })()}

      {/* Pestaña 3: Vehículos guardados y alertas de búsqueda */}
      {activeTab === "favorites" && (
        <Suspense fallback={<AccountSubtabFallback />}>
          <AccountFavoritesAlertsTab />
        </Suspense>
      )}

      {/* Pestaña 4: Bandeja de consultas, citas y avisos */}
      {activeTab === "inquiries" && (
        <Suspense fallback={<AccountSubtabFallback />}>
          <AccountInquiriesAppointmentsTab
            myListings={myListings}
            notifications={notifications}
            unreadCount={unreadCount}
            loadNotifications={loadNotifications}
            onSyncNotifications={handleSyncNotifications}
          />
        </Suspense>
      )}

      {/* Pestaña 5: Perfil, sesiones y portabilidad RGPD */}
      {activeTab === "profile" && (
        <Suspense fallback={<AccountSubtabFallback />}>
          <AccountProfileSecurityTab />
        </Suspense>
      )}
      </div>
    </div>
  );
};
