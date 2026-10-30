import React, { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Download, LogOut, Plus, Upload } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import { useCompare } from "../context/CompareContext";
import type {
  SellerDashboardSummaryResponse,
  SellerListingQualityScore,
  SellerPriceImpactSimulation,
  ValuationEstimateResponse,
  VehicleListing,
} from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";
import { ReauthModal } from "../components/ReauthModal";

interface InquiryItem {
  id: number;
  listing_title: string;
  listing_slug: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  topic: string;
  message: string;
  reply_message?: string;
  replied_at?: string | null;
  status: string;
  status_label?: string;
  created_at: string;
}

interface NotificationItem {
  public_id: string;
  category: string;
  title: string;
  body: string;
  action_url: string;
  is_read: boolean;
  created_at: string;
}

interface SavedAlertItem {
  public_id: string;
  name: string;
  category_slug: string;
  brand_slug: string;
  fuel_type: string;
  province: string;
  max_price: number | null;
  min_year: number | null;
  frequency: string;
  matches_count: number;
  live_matches_count?: number;
  criteria_summary_es?: string;
  catalog_url?: string;
  is_active: boolean;
}

interface AppointmentItem {
  public_id: string;
  listing_title: string;
  listing_slug: string;
  appointment_kind: string;
  scheduled_for: string;
  requester_name: string;
  requester_email: string;
  requester_phone: string;
  notes: string;
  seller_response: string;
  status: string;
}

interface SessionItem {
  session_token: string;
  user_agent: string;
  device_summary_es?: string;
  mfa_verified: boolean;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  is_current: boolean;
}

type PortalTab =
  | "overview"
  | "listings"
  | "inquiries"
  | "my_activity"
  | "favorites"
  | "searches"
  | "compare"
  | "notifications"
  | "security";

const APPOINTMENT_KIND_LABELS: Record<string, string> = {
  visita_presencial: "Visita presencial",
  prueba_dinamica: "Prueba en carretera",
  videollamada: "Videollamada en directo",
};

const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente de confirmar",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
  completed: "Realizada",
};

export const AccountPortalPage: React.FC = () => {
  const { user, loading, logout, refreshSession, hasPerm } = useAuth();
  const { config, metadata, formatPrice, formatMileage, isFeatureEnabled } = usePlatform();
  const { compared } = useCompare();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const canSell = hasPerm("marketplace.create_listings") || user?.role_slug === "seller";
  const defaultTab: PortalTab = canSell ? "listings" : "favorites";
  const rawTabParam = searchParams.get("tab");
  const normalizedTabParam: PortalTab | null =
    rawTabParam === "publicar"
      ? canSell
        ? "listings"
        : "overview"
      : rawTabParam === "favoritos"
      ? "favorites"
      : rawTabParam &&
        [
          "overview",
          "listings",
          "inquiries",
          "my_activity",
          "favorites",
          "searches",
          "compare",
          "notifications",
          "security",
        ].includes(rawTabParam)
      ? (rawTabParam as PortalTab)
      : null;
  const activeTab: PortalTab = normalizedTabParam ?? defaultTab;

  const setActiveTab = (next: PortalTab) => setSearchParams({ tab: next });

  const [myListings, setMyListings] = useState<VehicleListing[]>([]);
  const [sellerSummary, setSellerSummary] = useState<SellerDashboardSummaryResponse | null>(null);
  const [qualityScores, setQualityScores] = useState<Record<string, SellerListingQualityScore>>({});
  const [loadingQualityId, setLoadingQualityId] = useState<string | null>(null);
  const [openPriceSimIds, setOpenPriceSimIds] = useState<Record<string, boolean>>({});
  const [priceSimInputs, setPriceSimInputs] = useState<Record<string, number>>({});
  const [priceSimResults, setPriceSimResults] = useState<Record<string, SellerPriceImpactSimulation>>({});
  const [loadingPriceSimId, setLoadingPriceSimId] = useState<string | null>(null);
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    price_eur: number;
    mileage_km: number;
    city: string;
    description: string;
  }>({ title: "", price_eur: 0, mileage_km: 0, city: "", description: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [mySentInquiries, setMySentInquiries] = useState<InquiryItem[]>([]);
  const [myBookedAppointments, setMyBookedAppointments] = useState<AppointmentItem[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [favorites, setFavorites] = useState<VehicleListing[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [savedAlerts, setSavedAlerts] = useState<SavedAlertItem[]>([]);
  const [sellerAppointments, setSellerAppointments] = useState<AppointmentItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [gdprJsonPreview, setGdprJsonPreview] = useState<string>("");
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingReauthAction, setPendingReauthAction] = useState<(() => Promise<void>) | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Creación de nuevo anuncio — Asistente guiado de 8 pasos con autoguardado de sesión
  const [showCreateForm, setShowCreateForm] = useState(() => searchParams.get("tab") === "publicar");
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [catSlug, setCatSlug] = useState("coches");
  const [brandSlug, setBrandSlug] = useState("porsche");
  const [modelName, setModelName] = useState("");
  const [versionInput, setVersionInput] = useState("");
  const [equipmentInput, setEquipmentInput] = useState("");
  const [initialPhotoFile, setInitialPhotoFile] = useState<File | null>(null);
  const [submitDirectToReview, setSubmitDirectToReview] = useState(false);
  const [autosaveTimestamp, setAutosaveTimestamp] = useState<string>("");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState(2024);
  const [priceEur, setPriceEur] = useState(35000);
  const [mileageKm, setMileageKm] = useState(12000);
  const [powerCv, setPowerCv] = useState(190);
  const [fuelType, setFuelType] = useState("gasolina");
  const [transmission, setTransmission] = useState("automatico");
  const [color, setColor] = useState("");
  const [province, setProvince] = useState("Madrid");
  const [city, setCity] = useState("Madrid");
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [dynValues, setDynValues] = useState<Record<string, string | number | boolean>>({});
  const [valuationHint, setValuationHint] = useState<ValuationEstimateResponse | null>(null);
  const [valuating, setValuating] = useState(false);

  useEffect(() => {
    if (rawTabParam === "publicar" && canSell) {
      setShowCreateForm(true);
    }
  }, [rawTabParam, canSell]);

  useEffect(() => {
    if (!showCreateForm) return;
    try {
      window.sessionStorage.setItem(
        "vm_sell_wizard_draft_v21",
        JSON.stringify({
          catSlug,
          brandSlug,
          modelName,
          versionInput,
          equipmentInput,
          title,
          year,
          priceEur,
          mileageKm,
          powerCv,
          fuelType,
          transmission,
          color,
          province,
          city,
          description,
        })
      );
      setAutosaveTimestamp(new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }));
    } catch {
      // Ignorado en modo privado estricto
    }
  }, [
    showCreateForm,
    catSlug,
    brandSlug,
    modelName,
    versionInput,
    equipmentInput,
    title,
    year,
    priceEur,
    mileageKm,
    powerCv,
    fuelType,
    transmission,
    color,
    province,
    city,
    description,
  ]);

  // Perfil & borrado
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [userCity, setUserCity] = useState(user?.city ?? "");
  const [deletePassword, setDeletePassword] = useState("");

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setPhone(user.phone);
      setUserCity(user.city);
    }
  }, [user]);

  const loadAllPortalData = useCallback(async () => {
    if (!user) return;
    try {
      const [favRes, sessRes, notifRes, alertRes, sentInqRes, bookedApptRes] = await Promise.all([
        apiRequest<{ results: VehicleListing[] }>("/api/v1/favorites/"),
        apiRequest<{ sessions: SessionItem[] }>("/api/v1/auth/sessions/"),
        apiRequest<{ unread_count?: number; results?: NotificationItem[] }>("/api/v1/notifications/"),
        apiRequest<{ results?: SavedAlertItem[] }>("/api/v1/alerts/saved-searches/"),
        apiRequest<{ results?: InquiryItem[] }>("/api/v1/inquiries/mine/"),
        apiRequest<{ results?: AppointmentItem[] }>("/api/v1/appointments/mine/"),
      ]);
      setFavorites(favRes.results ?? []);
      setSessions(sessRes.sessions ?? []);
      setNotifications(notifRes.results ?? []);
      setUnreadCount(notifRes.unread_count ?? 0);
      setSavedAlerts(alertRes.results ?? []);
      setMySentInquiries(sentInqRes.results ?? []);
      setMyBookedAppointments(bookedApptRes.results ?? []);

      if (user.permissions.includes("marketplace.create_listings") || user.role_slug === "seller") {
        const [listRes, inqRes, apptRes, sumRes] = await Promise.all([
          apiRequest<{ results: VehicleListing[] }>("/api/v1/seller/listings/"),
          apiRequest<{ results: InquiryItem[] }>("/api/v1/seller/inquiries/"),
          apiRequest<{ results: AppointmentItem[] }>("/api/v1/seller/appointments/"),
          apiRequest<SellerDashboardSummaryResponse>("/api/v1/seller/dashboard-summary/").catch(() => null),
        ]);
        setMyListings(listRes.results ?? []);
        setInquiries(inqRes.results ?? []);
        setSellerAppointments(apptRes.results ?? []);
        setSellerSummary(sumRes);
      }
    } catch {
      // Silenciado ante expiración
    }
  }, [user]);

  useEffect(() => {
    void loadAllPortalData();
  }, [loadAllPortalData]);

  if (loading) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-panel">Cargando área privada...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/acceso" replace />;
  }

  const categoryDynamicAttrs = (metadata.dynamicAttributes ?? []).filter((a) => a.category_slug === catSlug);
  const availableBrands = (metadata.brands ?? []).filter((b) => (b.category_slugs ?? []).includes(catSlug));

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const mergedDyn: Record<string, unknown> = { ...dynValues };
      if (versionInput.trim()) mergedDyn.version = versionInput.trim();
      if (equipmentInput.trim()) {
        mergedDyn.equipamiento = equipmentInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      const created = await apiRequest<{ public_id?: string }>("/api/v1/seller/listings/", {
        method: "POST",
        body: {
          category_slug: catSlug,
          brand_slug: brandSlug,
          model_name: modelName,
          title,
          year,
          price_eur: priceEur,
          mileage_km: mileageKm,
          power_cv: powerCv,
          fuel_type: fuelType,
          transmission,
          color,
          province,
          city,
          description,
          commercial_tags: selectedTags,
          dynamic_attributes: mergedDyn,
        },
      });
      if (created?.public_id && initialPhotoFile) {
        const fd = new FormData();
        fd.append("image", initialPhotoFile);
        await apiRequest(`/api/v1/seller/listings/${created.public_id}/images/`, {
          method: "POST",
          body: fd,
          isFormData: true,
        }).catch(() => null);
      }
      if (created?.public_id && submitDirectToReview) {
        await apiRequest(`/api/v1/seller/listings/${created.public_id}/transition/`, {
          method: "POST",
          body: { action: "submit_for_review" },
        }).catch(() => null);
      }
      setShowCreateForm(false);
      setTitle("");
      setModelName("");
      setVersionInput("");
      setEquipmentInput("");
      setInitialPhotoFile(null);
      setDescription("");
      try {
        window.sessionStorage.removeItem("vm_sell_wizard_draft_v21");
      } catch {
        // Ignorado
      }
      setFeedback({
        ok: true,
        text: submitDirectToReview
          ? "Vehículo registrado y enviado a revisión de moderación para su publicación."
          : "Anuncio guardado en borrador. Puede subir fotografías y enviarlo a revisión para su publicación.",
      });
      await loadAllPortalData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Error al guardar el anuncio.",
      });
    }
  };

  const handleTransition = async (publicId: string, action: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/transition/`, {
        method: "POST",
        body: { action },
      });
      setFeedback({ ok: true, text: "Estado del anuncio actualizado correctamente." });
      await loadAllPortalData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No fue posible cambiar el estado.",
      });
    }
  };

  const handleUploadImage = async (publicId: string, file: File) => {
    setFeedback(null);
    const fd = new FormData();
    fd.append("image", file);
    try {
      await apiRequest(`/api/v1/seller/listings/${publicId}/images/`, {
        method: "POST",
        body: fd,
        isFormData: true,
      });
      setFeedback({ ok: true, text: "Fotografía verificada y añadida al anuncio." });
      await loadAllPortalData();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Imagen rechazada por seguridad o tamaño.",
      });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/auth/profile/", {
        method: "PATCH",
        body: { full_name: fullName, phone, city: userCity },
      });
      await refreshSession();
      setFeedback({ ok: true, text: "Datos de perfil actualizados." });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "Error al guardar." });
    }
  };

  const handleRevokeSession = async (token: string) => {
    const res = await apiRequest<{ loggedOutCurrent: boolean }>(
      `/api/v1/auth/sessions/${token}/revoke/`,
      { method: "POST", body: {} }
    );
    if (res.loggedOutCurrent) {
      await refreshSession();
      navigate("/");
    } else {
      await loadAllPortalData();
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest("/api/v1/auth/account/delete/", {
        method: "POST",
        body: { password: deletePassword },
      });
      await refreshSession();
      navigate("/");
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo eliminar la cuenta.",
      });
    }
  };

  const handleImportCsv = async (file: File) => {
    setFeedback(null);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await apiRequest<{ imported_count: number }>("/api/v1/seller/listings/import-csv/", {
        method: "POST",
        body: fd,
        isFormData: true,
      });
      await loadAllPortalData();
      setFeedback({ ok: true, text: `Importación completada: ${res.imported_count} vehículos creados en borrador.` });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "Error al importar inventario CSV.",
      });
    }
  };

  const handleExportCsv = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ filename: string; rows_count: number; csv_content: string }>(
        "/api/v1/seller/listings/export-csv/?enc_csv=1"
      );
      const blob = new Blob([res.csv_content], { type: "text/csv;charset=utf-8" });
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = res.filename || "inventario_vertice_motors.csv";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(href);
      setFeedback({
        ok: true,
        text: `Inventario exportado de forma cifrada (${res.rows_count} vehículos descargados en CSV).`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo descargar el archivo CSV.",
      });
    }
  };

  const handleSendInquiryReply = async (inqId: number) => {
    const msg = (replyDrafts[inqId] ?? "").trim();
    if (!msg) return;
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/seller/inquiries/${inqId}/`, {
        method: "PATCH",
        body: { reply_message: msg },
      });
      setReplyDrafts((prev) => ({ ...prev, [inqId]: "" }));
      await loadAllPortalData();
      setFeedback({ ok: true, text: "Respuesta registrada y enviada al interesado." });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "No se pudo responder." });
    }
  };

  const handleRegenerateBackupCodes = async () => {
    setFeedback(null);
    try {
      const res = await apiRequest<{ backup_codes: string[] }>("/api/v1/auth/mfa/backup-codes/regenerate/", {
        method: "POST",
        body: {},
      });
      setBackupCodes(res.backup_codes);
      setFeedback({
        ok: true,
        text: "Nuevos códigos MFA de respaldo generados. Guárdelos en un gestor seguro; solo se muestran una vez.",
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingReauthAction(() => handleRegenerateBackupCodes);
        setReauthOpen(true);
        return;
      }
      setFeedback({ ok: false, text: err instanceof ApiRequestError ? err.message : "Error al generar códigos." });
    }
  };

  const handleExportGdprData = async () => {
    setFeedback(null);
    try {
      const data = await apiRequest<Record<string, unknown>>("/api/v1/auth/gdpr/export/");
      const formatted = JSON.stringify(data, null, 2);
      setGdprJsonPreview(formatted);
      setFeedback({
        ok: true,
        text: "Archivo estructurado de portabilidad RGPD (Art. 15 y 20) generado correctamente.",
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingReauthAction(() => handleExportGdprData);
        setReauthOpen(true);
        return;
      }
      setFeedback({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No fue posible exportar sus datos.",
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
          if (pendingReauthAction) void pendingReauthAction();
        }}
        reason="Confirme su identidad reciente para ejecutar esta operación protegida de seguridad o privacidad."
      />

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "16px",
          marginBottom: "var(--vm-space-5)",
        }}
      >
        <div>
          <h1 style={{ marginBottom: "4px" }}>Hola, {user.full_name}</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
            Rol activo: <strong>{user.role_name}</strong> · {user.email}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void logout().then(() => navigate("/"))}
          className="vm-btn vm-btn-ghost vm-btn-sm"
        >
          <LogOut size={16} aria-hidden="true" />
          <span>Cerrar sesión</span>
        </button>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`vm-alert ${feedback.ok ? "vm-alert-success" : "vm-alert-error"}`}
          style={{ marginBottom: "var(--vm-space-5)" }}
        >
          {feedback.text}
        </div>
      )}

      <div className="vm-control-layout">
        <aside
          className="vm-panel"
          style={{
            padding: "16px",
            position: "sticky",
            top: "92px",
          }}
        >
          <div style={{ marginBottom: "14px", paddingBottom: "12px", borderBottom: "1px solid var(--vm-border-subtle)" }}>
            <div style={{ fontSize: "0.72rem", letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--vm-brand-accent)", fontWeight: 700 }}>
              Centro de control privado
            </div>
            <div style={{ fontWeight: 700, fontSize: "0.95rem", marginTop: "3px" }}>{user.full_name}</div>
          </div>

          <nav aria-label="Navegación del centro de control" style={{ display: "grid", gap: "6px" }}>
            <button
              type="button"
              className={`vm-btn vm-btn-sm ${activeTab === "overview" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              style={{ justifyContent: "space-between", width: "100%" }}
              onClick={() => setActiveTab("overview")}
            >
              <span>Resumen de actividad</span>
            </button>

            {canSell && (
              <button
                type="button"
                className={`vm-btn vm-btn-sm ${activeTab === "listings" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                style={{ justifyContent: "space-between", width: "100%" }}
                onClick={() => setActiveTab("listings")}
              >
                <span>Mis vehículos publicados</span>
                <span className="vm-mono">({myListings.length})</span>
              </button>
            )}

            <button
              type="button"
              className={`vm-btn vm-btn-sm ${activeTab === "favorites" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              style={{ justifyContent: "space-between", width: "100%" }}
              onClick={() => setActiveTab("favorites")}
            >
              <span>Mis favoritos</span>
              <span className="vm-mono">({favorites.length})</span>
            </button>

            <button
              type="button"
              className={`vm-btn vm-btn-sm ${activeTab === "searches" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              style={{ justifyContent: "space-between", width: "100%" }}
              onClick={() => setActiveTab("searches")}
            >
              <span>Mis búsquedas</span>
              <span className="vm-mono">({savedAlerts.length})</span>
            </button>

            <button
              type="button"
              className={`vm-btn vm-btn-sm ${activeTab === "compare" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              style={{ justifyContent: "space-between", width: "100%" }}
              onClick={() => setActiveTab("compare")}
            >
              <span>Comparador</span>
              <span className="vm-mono">({compared.length}/3)</span>
            </button>

            {canSell && (
              <button
                type="button"
                className={`vm-btn vm-btn-sm ${activeTab === "inquiries" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                style={{ justifyContent: "space-between", width: "100%" }}
                onClick={() => setActiveTab("inquiries")}
              >
                <span>Mensajes y consultas</span>
                <span className="vm-mono">({inquiries.length})</span>
              </button>
            )}

            <button
              type="button"
              className={`vm-btn vm-btn-sm ${activeTab === "my_activity" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              style={{ justifyContent: "space-between", width: "100%" }}
              onClick={() => setActiveTab("my_activity")}
            >
              <span>Mis consultas y citas</span>
              <span className="vm-mono">({mySentInquiries.length + myBookedAppointments.length})</span>
            </button>

            {isFeatureEnabled("notifications_center") && (
              <button
                type="button"
                className={`vm-btn vm-btn-sm ${activeTab === "notifications" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                style={{ justifyContent: "space-between", width: "100%" }}
                onClick={() => setActiveTab("notifications")}
              >
                <span>Notificaciones</span>
                <span className="vm-mono">({unreadCount})</span>
              </button>
            )}

            <button
              type="button"
              className={`vm-btn vm-btn-sm ${activeTab === "security" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              style={{ justifyContent: "space-between", width: "100%" }}
              onClick={() => setActiveTab("security")}
            >
              <span>Datos personales · Perfil y sesiones</span>
            </button>
          </nav>
        </aside>

        <div style={{ minWidth: 0 }}>
          {activeTab === "overview" && (
            <section className="vm-panel" style={{ display: "grid", gap: "18px" }}>
              <div>
                <h2 style={{ margin: "0 0 6px" }}>Resumen de actividad</h2>
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                  Indicadores reales de su cartera, seguimiento de mercado, mensajes y alertas activas.
                </p>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                  gap: "12px",
                }}
              >
                {[
                  { label: "Vehículos publicados", val: myListings.length, max: Math.max(5, myListings.length) },
                  { label: "Favoritos guardados", val: favorites.length, max: Math.max(8, favorites.length) },
                  { label: "Búsquedas activas", val: savedAlerts.length, max: Math.max(5, savedAlerts.length) },
                  {
                    label: "Mensajes y citas",
                    val: inquiries.length + mySentInquiries.length + myBookedAppointments.length,
                    max: Math.max(8, inquiries.length + mySentInquiries.length + myBookedAppointments.length),
                  },
                ].map((metric) => {
                  const pct = Math.min(100, Math.round((metric.val / Math.max(1, metric.max)) * 100));
                  return (
                    <div key={metric.label} className="vm-subsurface">
                      <div className="vm-mono" style={{ fontSize: "1.45rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}>
                        {metric.val}
                      </div>
                      <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)", marginBottom: "8px" }}>
                        {metric.label}
                      </div>
                      <div
                        aria-hidden="true"
                        style={{
                          height: "5px",
                          borderRadius: "999px",
                          backgroundColor: "rgba(237, 243, 239, 0.08)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${Math.max(10, pct)}%`,
                            backgroundColor: "var(--vm-brand-accent)",
                            borderRadius: "999px",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <Link to="/catalogo" className="vm-btn vm-btn-primary vm-btn-sm">
                  Explorar catálogo
                </Link>
                {canSell && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => {
                      setActiveTab("listings");
                      setShowCreateForm(true);
                    }}
                  >
                    Iniciar venta en 8 pasos
                  </button>
                )}
                <Link to="/comparar" className="vm-btn vm-btn-secondary vm-btn-sm">
                  Abrir comparador ({compared.length}/3)
                </Link>
              </div>
            </section>
          )}

          {activeTab === "searches" && (
            <section className="vm-panel" style={{ display: "grid", gap: "14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                <h2 style={{ margin: 0 }}>Mis búsquedas guardadas ({savedAlerts.length})</h2>
                <Link to="/catalogo" className="vm-btn vm-btn-primary vm-btn-sm">
                  Crear nueva alerta desde el catálogo
                </Link>
              </div>
              {savedAlerts.length === 0 ? (
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                  Aún no tiene búsquedas guardadas. Filtre vehículos en el catálogo y guarde su alerta personalizada.
                </p>
              ) : (
                <div style={{ display: "grid", gap: "10px" }}>
                  {savedAlerts.map((al) => (
                    <div
                      key={al.public_id}
                      className="vm-subsurface"
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}
                    >
                      <div>
                        <div style={{ fontWeight: 700 }}>{al.name}</div>
                        <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                          {al.criteria_summary_es || "Criterios personalizados"} ·{" "}
                          <strong style={{ color: "var(--vm-brand-accent)" }}>
                            {al.live_matches_count ?? al.matches_count} coincidencias activas
                          </strong>
                        </div>
                      </div>
                      <Link to={al.catalog_url || "/catalogo"} className="vm-btn vm-btn-secondary vm-btn-sm">
                        Ver vehículos
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === "compare" && (
            <section className="vm-panel" style={{ display: "grid", gap: "14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                <h2 style={{ margin: 0 }}>Mi comparador activo ({compared.length}/3)</h2>
                <Link to="/comparar" className="vm-btn vm-btn-primary vm-btn-sm">
                  Abrir matriz comparativa completa
                </Link>
              </div>
              {compared.length === 0 ? (
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                  Añada hasta tres unidades desde cualquier tarjeta del catálogo para contrastar precio llave en mano, consumo WLTP y equipamiento diferencial.
                </p>
              ) : (
                <div className="vm-vehicle-grid">
                  {compared.map((v) => (
                    <VehicleCard key={v.public_id} vehicle={v} />
                  ))}
                </div>
              )}
            </section>
          )}

      {activeTab === "listings" && canSell && (
        <section>
          {sellerSummary && typeof sellerSummary.published_count === "number" && (
            <div
              className="vm-panel"
              style={{
                marginBottom: "20px",
                display: "grid",
                gap: "14px",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                <h2 style={{ fontSize: "1.125rem", margin: 0 }}>Resumen comercial de tu actividad</h2>
                <span className="vm-mono" style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  Valor en escaparate: <strong style={{ color: "var(--vm-accent-ink)" }}>{formatPrice(sellerSummary.total_portfolio_eur ?? 0)}</strong>
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                  gap: "10px",
                }}
              >
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                    {sellerSummary.published_count}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Anuncios publicados</div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                    {sellerSummary.favorites_received_count ?? 0}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Guardados en favoritos</div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                    {sellerSummary.unanswered_inquiries_count ?? 0}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Consultas por responder</div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                    {sellerSummary.pending_appointments_count ?? 0}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Citas por confirmar</div>
                </div>
              </div>

              {(sellerSummary.action_tips_es ?? []).length > 0 && (
                <div style={{ borderTop: "1px solid var(--vm-border-subtle)", paddingTop: "10px", display: "grid", gap: "6px" }}>
                  <div style={{ fontSize: "0.825rem", fontWeight: 600 }}>Consejos prácticos para vender antes:</div>
                  <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                    {(sellerSummary.action_tips_es ?? []).map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              marginBottom: "20px",
            }}
          >
            <h2 style={{ margin: 0 }}>Gestión de mis vehículos</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              <label className="vm-btn vm-btn-secondary vm-btn-sm" style={{ cursor: "pointer" }}>
                <Upload size={15} aria-hidden="true" />
                <span>Importar CSV</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportCsv(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="vm-btn vm-btn-secondary vm-btn-sm"
              >
                <Download size={15} aria-hidden="true" />
                <span>Exportar CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="vm-btn vm-btn-primary vm-btn-sm"
              >
                <Plus size={16} aria-hidden="true" />
                <span>{showCreateForm ? "Cerrar formulario" : "Nuevo anuncio"}</span>
              </button>
            </div>
          </div>

          {showCreateForm && (
            <form onSubmit={handleCreateListing} className="vm-panel" style={{ marginBottom: "24px", display: "grid", gap: "18px" }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                <div>
                  <h3 style={{ margin: "0 0 4px" }}>Publicación guiada de vehículo (8 pasos)</h3>
                  <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
                    Complete las 8 secciones guiadas con validación en tiempo real y previsualización instantánea.
                  </p>
                </div>
                {autosaveTimestamp && (
                  <span className="vm-badge vm-badge-accent">
                    Autoguardado activo · {autosaveTimestamp}
                  </span>
                )}
              </div>

              {/* Indicador visual interactivo de progreso en 8 pasos */}
              <div
                role="navigation"
                aria-label="Progreso de publicación en 8 pasos"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                  gap: "8px",
                }}
              >
                {[
                  { n: 1, label: "Identificación del vehículo" },
                  { n: 2, label: "Características técnicas" },
                  { n: 3, label: "Equipamiento" },
                  { n: 4, label: "Fotografías" },
                  { n: 5, label: "Precio" },
                  { n: 6, label: "Descripción" },
                  { n: 7, label: "Datos de contacto" },
                  { n: 8, label: "Publicación" },
                ].map((st) => {
                  const isCurrent = wizardStep === st.n;
                  return (
                    <button
                      key={st.n}
                      type="button"
                      onClick={() => {
                        setWizardStep(st.n);
                        document.getElementById(`wizard-step-${st.n}`)?.scrollIntoView({
                          behavior: "smooth",
                          block: "nearest",
                        });
                      }}
                      style={{
                        textAlign: "left",
                        padding: "9px 11px",
                        borderRadius: "var(--vm-radius-md)",
                        border: isCurrent
                          ? "1px solid var(--vm-brand-accent)"
                          : "1px solid var(--vm-border-subtle)",
                        backgroundColor: isCurrent ? "rgba(53, 200, 121, 0.14)" : "rgba(7, 28, 21, 0.34)",
                        color: "var(--vm-text-primary)",
                        cursor: "pointer",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                      }}
                    >
                      <span className="vm-mono" style={{ color: "var(--vm-brand-accent)", marginRight: "5px" }}>
                        {st.n}/8
                      </span>
                      {st.label}
                    </button>
                  );
                })}
              </div>

              {/* PASO 1: IDENTIFICACIÓN DEL VEHÍCULO */}
              <div id="wizard-step-1" className="vm-subsurface" onFocus={() => setWizardStep(1)}>
                <h4 style={{ margin: "0 0 12px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  1. Identificación del vehículo
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
                  <div className="vm-field">
                    <label htmlFor="nl-cat" className="vm-label">Categoría</label>
                    <select
                      id="nl-cat"
                      className="vm-select"
                      value={catSlug}
                      onChange={(e) => {
                        const nextCat = e.target.value;
                        setCatSlug(nextCat);
                        const firstBrand = metadata.brands.find((b) => b.category_slugs.includes(nextCat));
                        if (firstBrand) setBrandSlug(firstBrand.slug);
                        setDynValues({});
                      }}
                    >
                      {metadata.categories.map((c) => (
                        <option key={c.slug} value={c.slug}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-brand" className="vm-label">Marca</label>
                    <select
                      id="nl-brand"
                      className="vm-select"
                      value={brandSlug}
                      onChange={(e) => setBrandSlug(e.target.value)}
                    >
                      {availableBrands.map((b) => (
                        <option key={b.slug} value={b.slug}>{b.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-model" className="vm-label">Modelo</label>
                    <input
                      id="nl-model"
                      type="text"
                      required
                      className="vm-input"
                      placeholder="Ej. 911 Carrera / Panigale V4"
                      value={modelName}
                      onChange={(e) => setModelName(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-version" className="vm-label">Versión / Acabado</label>
                    <input
                      id="nl-version"
                      type="text"
                      className="vm-input"
                      placeholder="Ej. GTS Sport Chrono PDK"
                      value={versionInput}
                      onChange={(e) => setVersionInput(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-year" className="vm-label">Año</label>
                    <input
                      id="nl-year"
                      type="number"
                      required
                      min={1950}
                      max={2027}
                      className="vm-input vm-mono"
                      value={year}
                      onChange={(e) => setYear(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>

              {/* PASO 2: CARACTERÍSTICAS TÉCNICAS */}
              <div id="wizard-step-2" className="vm-subsurface" onFocus={() => setWizardStep(2)}>
                <h4 style={{ margin: "0 0 12px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  2. Características técnicas
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
                  <div className="vm-field">
                    <label htmlFor="nl-km" className="vm-label">Kilometraje (km)</label>
                    <input
                      id="nl-km"
                      type="number"
                      required
                      min={0}
                      className="vm-input vm-mono"
                      value={mileageKm}
                      onChange={(e) => setMileageKm(Number(e.target.value))}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-cv" className="vm-label">Potencia (CV)</label>
                    <input
                      id="nl-cv"
                      type="number"
                      required
                      min={5}
                      className="vm-input vm-mono"
                      value={powerCv}
                      onChange={(e) => setPowerCv(Number(e.target.value))}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-fuel" className="vm-label">Combustible</label>
                    <select
                      id="nl-fuel"
                      className="vm-select"
                      value={fuelType}
                      onChange={(e) => setFuelType(e.target.value)}
                    >
                      {config.sections.catalog_schema.allowed_fuel_types.map((f) => (
                        <option key={f.value} value={f.value}>{f.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-trans" className="vm-label">Transmisión</label>
                    <select
                      id="nl-trans"
                      className="vm-select"
                      value={transmission}
                      onChange={(e) => setTransmission(e.target.value)}
                    >
                      {config.sections.catalog_schema.allowed_transmissions.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-color" className="vm-label">Color exterior</label>
                    <input
                      id="nl-color"
                      type="text"
                      className="vm-input"
                      placeholder="Ej. Verde Esmeralda Metalizado"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                    />
                  </div>

                  {categoryDynamicAttrs.map((attr) => {
                    const showUnit =
                      Boolean(attr.unit) && attr.unit.trim().toLowerCase() !== attr.label.trim().toLowerCase();
                    return (
                      <div key={attr.id} className="vm-field">
                        <label htmlFor={`nl-dyn-${attr.key}`} className="vm-label">
                          {attr.label}
                          {showUnit ? ` (${attr.unit})` : ""}
                          {attr.is_required ? " *" : ""}
                        </label>
                        {attr.field_type === "select" ? (
                          <select
                            id={`nl-dyn-${attr.key}`}
                            required={attr.is_required}
                            className="vm-select"
                            value={String(dynValues[attr.key] ?? "")}
                            onChange={(e) => setDynValues({ ...dynValues, [attr.key]: e.target.value })}
                          >
                            <option value="">Seleccionar...</option>
                            {attr.options.map((o) => (
                              <option key={o} value={o}>{o}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={`nl-dyn-${attr.key}`}
                            type={attr.field_type === "number" ? "number" : "text"}
                            required={attr.is_required}
                            className="vm-input"
                            value={String(dynValues[attr.key] ?? "")}
                            onChange={(e) =>
                              setDynValues({
                                ...dynValues,
                                [attr.key]: attr.field_type === "number" ? Number(e.target.value) : e.target.value,
                              })
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* PASO 3: EQUIPAMIENTO */}
              <div id="wizard-step-3" className="vm-subsurface" onFocus={() => setWizardStep(3)}>
                <h4 style={{ margin: "0 0 12px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  3. Equipamiento y trazabilidad
                </h4>
                <div className="vm-field" style={{ marginBottom: "12px" }}>
                  <label htmlFor="nl-equip" className="vm-label">
                    Equipamiento destacado (separado por comas)
                  </label>
                  <input
                    id="nl-equip"
                    type="text"
                    className="vm-input"
                    placeholder="Ej. Techo panorámico, Suspensión neumática, Sonido Burmester, Frenos cerámicos"
                    value={equipmentInput}
                    onChange={(e) => setEquipmentInput(e.target.value)}
                  />
                </div>
                <span className="vm-label" style={{ display: "block", marginBottom: "8px" }}>
                  Etiquetas comerciales aplicables
                </span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                  {config.sections.catalog_schema.commercial_tags.map((tag) => {
                    const checked = selectedTags.includes(tag);
                    return (
                      <label key={tag} style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.875rem" }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedTags(
                              e.target.checked
                                ? [...selectedTags, tag]
                                : selectedTags.filter((t) => t !== tag)
                            )
                          }
                        />
                        <span>{tag}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* PASO 4: FOTOGRAFÍAS */}
              <div id="wizard-step-4" className="vm-subsurface" onFocus={() => setWizardStep(4)}>
                <h4 style={{ margin: "0 0 8px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  4. Fotografías reales del vehículo
                </h4>
                <p style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginBottom: "10px" }}>
                  Adjunte una imagen principal verificada ahora o añada su galería completa tras guardar el anuncio (máx.{" "}
                  {config.sections.operational_public.max_photos_per_listing} fotografías).
                </p>
                <div className="vm-field">
                  <label htmlFor="nl-initial-photo" className="vm-label">
                    Fotografía de portada (opcional en este paso)
                  </label>
                  <input
                    id="nl-initial-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="vm-input"
                    onChange={(e) => setInitialPhotoFile(e.target.files?.[0] ?? null)}
                  />
                </div>
              </div>

              {/* PASO 5: PRECIO Y VALORACIÓN EN SERVIDOR */}
              <div id="wizard-step-5" className="vm-subsurface" onFocus={() => setWizardStep(5)}>
                <h4 style={{ margin: "0 0 12px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  5. Precio y posicionamiento de mercado
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(200px, 280px) 1fr", gap: "14px", alignItems: "end", marginBottom: "12px" }}>
                  <div className="vm-field">
                    <label htmlFor="nl-price" className="vm-label">Precio (€)</label>
                    <input
                      id="nl-price"
                      type="number"
                      required
                      min={250}
                      className="vm-input vm-mono"
                      value={priceEur}
                      onChange={(e) => setPriceEur(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={valuating}
                      onClick={async () => {
                        setValuating(true);
                        try {
                          const est = await apiRequest<ValuationEstimateResponse>(
                            "/api/v1/catalog/valuation-estimate/",
                            {
                              method: "POST",
                              body: {
                                category_slug: catSlug,
                                brand_slug: brandSlug,
                                model_name: modelName,
                                year,
                                mileage_km: mileageKm,
                                power_cv: powerCv,
                                fuel_type: fuelType,
                                transmission,
                              },
                            }
                          );
                          setValuationHint(est);
                        } catch {
                          // Ignorado si no disponible
                        } finally {
                          setValuating(false);
                        }
                      }}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Calcular precio recomendado y título
                    </button>
                  </div>
                </div>

                {valuationHint && (
                  <div
                    style={{
                      borderTop: "1px solid var(--vm-border-subtle)",
                      paddingTop: "10px",
                      display: "grid",
                      gap: "8px",
                    }}
                  >
                    <div className="vm-mono" style={{ fontSize: "0.9rem" }}>
                      Rango sugerido: {formatPrice(valuationHint.min_recommended_eur)} –{" "}
                      <strong style={{ color: "var(--vm-accent-ink)" }}>
                        {formatPrice(valuationHint.ideal_recommended_eur)}
                      </strong>{" "}
                      – {formatPrice(valuationHint.max_recommended_eur)} · {valuationHint.environmental_badge.label}
                    </div>
                    <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                      Título sugerido: <strong>{valuationHint.suggested_title}</strong>
                    </div>
                    <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                      {valuationHint.explanation_es}
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setPriceEur(valuationHint.ideal_recommended_eur);
                          setTitle(valuationHint.suggested_title);
                        }}
                        className="vm-btn vm-btn-primary vm-btn-sm"
                      >
                        Aplicar precio y título recomendados
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* PASO 6: DESCRIPCIÓN */}
              <div id="wizard-step-6" className="vm-subsurface" onFocus={() => setWizardStep(6)}>
                <h4 style={{ margin: "0 0 12px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  6. Titular y memoria descriptiva
                </h4>
                <div className="vm-field" style={{ marginBottom: "12px" }}>
                  <label htmlFor="nl-title" className="vm-label">Titular comercial del anuncio</label>
                  <input
                    id="nl-title"
                    type="text"
                    required
                    className="vm-input"
                    placeholder="Ej. Porsche 911 Carrera GTS PDK Nacional"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="nl-desc" className="vm-label">
                    Descripción detallada (mínimo {config.sections.forms_workflows.listing_min_description_chars} caracteres)
                  </label>
                  <textarea
                    id="nl-desc"
                    required
                    className="vm-textarea"
                    placeholder="Detalle historial de revisiones, estado de neumáticos, número de propietarios y extras..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </div>

              {/* PASO 7: DATOS DE CONTACTO Y UBICACIÓN */}
              <div id="wizard-step-7" className="vm-subsurface" onFocus={() => setWizardStep(7)}>
                <h4 style={{ margin: "0 0 12px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  7. Datos de contacto y ubicación del vehículo
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "12px" }}>
                  <div className="vm-field">
                    <label htmlFor="nl-prov" className="vm-label">Provincia</label>
                    <input
                      id="nl-prov"
                      type="text"
                      required
                      className="vm-input"
                      value={province}
                      onChange={(e) => setProvince(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="nl-city" className="vm-label">Ciudad</label>
                    <input
                      id="nl-city"
                      type="text"
                      required
                      className="vm-input"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <span className="vm-label">Canal verificado de recepción</span>
                    <div style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)", paddingTop: "8px" }}>
                      {user.full_name} · {user.email}
                    </div>
                  </div>
                </div>
              </div>

              {/* PASO 8: PREVISUALIZACIÓN Y PUBLICACIÓN */}
              <div id="wizard-step-8" className="vm-subsurface" onFocus={() => setWizardStep(8)}>
                <h4 style={{ margin: "0 0 10px", fontSize: "0.98rem", color: "var(--vm-brand-accent)" }}>
                  8. Previsualización del anuncio y confirmación de publicación
                </h4>
                <div
                  style={{
                    padding: "14px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "#050706",
                    border: "1px solid rgba(53, 200, 121, 0.28)",
                    marginBottom: "14px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--vm-brand-accent)", fontWeight: 700 }}>
                      {brandSlug.toUpperCase()} · {year} · {city} ({province})
                    </div>
                    <div style={{ fontWeight: 700, fontSize: "1.05rem", marginTop: "2px" }}>
                      {title || `${brandSlug.toUpperCase()} ${modelName || "Modelo"} ${versionInput}`.trim()}
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                      {formatMileage(mileageKm)} · {powerCv} CV · {fuelType} · {transmission}
                    </div>
                  </div>
                  <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}>
                    {formatPrice(priceEur)}
                  </div>
                </div>

                <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.875rem", marginBottom: "14px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={submitDirectToReview}
                    onChange={(e) => setSubmitDirectToReview(e.target.checked)}
                  />
                  <span>Enviar directamente a revisión de moderación al guardar</span>
                </label>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                  <button type="submit" className="vm-btn vm-btn-primary">
                    {submitDirectToReview ? "Guardar y solicitar publicación" : "Guardar borrador de anuncio"}
                  </button>
                  {wizardStep < 8 && (
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary"
                      onClick={() => setWizardStep((s) => Math.min(8, s + 1))}
                    >
                      Siguiente paso ({wizardStep + 1}/8)
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}

          {myListings.length === 0 ? (
            <div className="vm-panel">Aún no ha registrado ningún anuncio de vehículo.</div>
          ) : (
            <div style={{ display: "grid", gap: "14px" }}>
              {myListings.map((item) => (
                <div
                  key={item.public_id}
                  className="vm-panel"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px",
                  }}
                >
                <div style={{ display: "flex", gap: "14px", alignItems: "center" }}>
                  {item.primary_image && (
                    <img
                      src={item.primary_image}
                      alt={item.title}
                      style={{
                        width: "92px",
                        height: "62px",
                        objectFit: "cover",
                        borderRadius: "var(--vm-radius-md)",
                        border: "1px solid var(--vm-border-subtle)",
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "4px" }}>
                      <span className="vm-badge">
                        {item.status_label ??
                          (
                            {
                              draft: "Borrador",
                              pending_moderation: "En revisión",
                              published: "Publicado",
                              paused: "Pausado",
                              sold: "Vendido",
                              rejected: "Requiere corrección",
                              withdrawn: "Retirado",
                            } as Record<string, string>
                          )[item.status] ??
                          item.status}
                      </span>
                      <span className="vm-mono" style={{ fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                        {formatPrice(item.price_eur)}
                      </span>
                      <span className="vm-mono" style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                        {item.year} · {formatMileage(item.mileage_km)} · {item.city}
                      </span>
                    </div>
                    <h3 style={{ margin: 0, fontSize: "1.08rem" }}>{item.title}</h3>
                    {item.moderation_notes && (
                      <p style={{ fontSize: "0.875rem", color: "var(--vm-status-warning)", marginTop: "6px", marginBottom: 0 }}>
                        Observación de moderación: {item.moderation_notes}
                      </p>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                  {item.status === "published" && (
                    <Link
                      to={`/vehiculo/${item.slug}`}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Ver anuncio
                    </Link>
                  )}

                  {item.status !== "sold" && item.status !== "withdrawn" && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingListingId === item.public_id) {
                            setEditingListingId(null);
                            return;
                          }
                          setEditingListingId(item.public_id);
                          setEditDraft({
                            title: item.title,
                            price_eur: item.price_eur,
                            mileage_km: item.mileage_km,
                            city: item.city,
                            description: item.description ?? "",
                          });
                        }}
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                      >
                        {editingListingId === item.public_id ? "Cerrar edición" : "Modificar datos"}
                      </button>

                      <button
                        type="button"
                        disabled={loadingQualityId === item.public_id}
                        onClick={async () => {
                          if (qualityScores[item.public_id]) {
                            setQualityScores((prev) => {
                              const next = { ...prev };
                              delete next[item.public_id];
                              return next;
                            });
                            return;
                          }
                          setLoadingQualityId(item.public_id);
                          try {
                            const score = await apiRequest<SellerListingQualityScore>(
                              `/api/v1/seller/listings/${item.public_id}/quality-score/`
                            );
                            if (score && typeof score.score_pct === "number") {
                              setQualityScores((prev) => ({ ...prev, [item.public_id]: score }));
                            }
                          } catch (err) {
                            setFeedback({
                              ok: false,
                              text:
                                err instanceof ApiRequestError
                                  ? err.message
                                  : "No se pudo analizar la calidad comercial del anuncio.",
                            });
                          } finally {
                            setLoadingQualityId(null);
                          }
                        }}
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                      >
                        {qualityScores[item.public_id] ? "Ocultar análisis" : "Analizar calidad comercial"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const currentlyOpen = Boolean(openPriceSimIds[item.public_id]);
                          setOpenPriceSimIds((prev) => ({ ...prev, [item.public_id]: !currentlyOpen }));
                          if (!currentlyOpen && priceSimInputs[item.public_id] === undefined) {
                            setPriceSimInputs((prev) => ({ ...prev, [item.public_id]: item.price_eur }));
                          }
                        }}
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                      >
                        {openPriceSimIds[item.public_id] ? "Cerrar simulador de precio" : "Simular cambio de precio"}
                      </button>

                      <label className="vm-btn vm-btn-secondary vm-btn-sm" style={{ cursor: "pointer" }}>
                        <Upload size={15} aria-hidden="true" />
                        <span>Subir foto</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          style={{ display: "none" }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleUploadImage(item.public_id, file);
                          }}
                        />
                      </label>
                    </>
                  )}

                  {(item.allowed_actions
                    ? item.allowed_actions.includes("submit") || item.allowed_actions.includes("resume")
                    : ["draft", "rejected", "paused"].includes(item.status)) && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleTransition(
                          item.public_id,
                          item.allowed_actions?.includes("resume") ? "resume" : "submit"
                        )
                      }
                      className="vm-btn vm-btn-primary vm-btn-sm"
                    >
                      {item.status === "paused" ? "Reactivar anuncio" : "Enviar a publicación"}
                    </button>
                  )}
                  {(item.allowed_actions
                    ? item.allowed_actions.includes("pause")
                    : item.status === "published") && (
                    <button
                      type="button"
                      onClick={() => void handleTransition(item.public_id, "pause")}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Pausar
                    </button>
                  )}
                  {(item.allowed_actions
                    ? item.allowed_actions.includes("mark_sold")
                    : item.status === "published") && (
                    <button
                      type="button"
                      onClick={() => void handleTransition(item.public_id, "mark_sold")}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Marcar vendido
                    </button>
                  )}
                  {(item.allowed_actions
                    ? item.allowed_actions.includes("withdraw")
                    : item.status !== "withdrawn" && item.status !== "sold") && (
                      <button
                        type="button"
                        onClick={() => void handleTransition(item.public_id, "withdraw")}
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                      >
                        Retirar
                      </button>
                    )}
                  </div>

                  {qualityScores[item.public_id] && (
                    <div
                      style={{
                        flexBasis: "100%",
                        borderTop: "1px solid var(--vm-border-subtle)",
                        paddingTop: "14px",
                        display: "grid",
                        gap: "12px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: "0.95rem" }}>
                            Calidad comercial del anuncio:{" "}
                            <span className="vm-mono" style={{ color: "var(--vm-accent-ink)" }}>
                              {qualityScores[item.public_id].score_pct}/100
                            </span>
                          </strong>{" "}
                          <span className="vm-badge vm-badge-accent" style={{ marginLeft: "6px" }}>
                            {qualityScores[item.public_id].grade_label_es}
                          </span>
                        </div>
                        <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                          Diagnóstico orientativo calculado en servidor
                        </span>
                      </div>

                      <div
                        role="progressbar"
                        aria-label={`Puntuación comercial de ${item.title}`}
                        aria-valuenow={qualityScores[item.public_id].score_pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        style={{
                          height: "8px",
                          borderRadius: "999px",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${qualityScores[item.public_id].score_pct}%`,
                            height: "100%",
                            backgroundColor: "var(--vm-brand-accent)",
                          }}
                        />
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                          gap: "12px",
                          fontSize: "0.875rem",
                        }}
                      >
                        <div
                          style={{
                            padding: "12px",
                            borderRadius: "var(--vm-radius-md)",
                            backgroundColor: "var(--vm-bg-elevated)",
                            border: "1px solid var(--vm-border-subtle)",
                          }}
                        >
                          <div style={{ fontWeight: 700, marginBottom: "6px" }}>Puntos fuertes detectados</div>
                          <ul style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "4px", color: "var(--vm-text-secondary)" }}>
                            {(qualityScores[item.public_id].completed_strengths_es ?? []).map((st, idx) => (
                              <li key={idx}>{st}</li>
                            ))}
                          </ul>
                        </div>

                        <div
                          style={{
                            padding: "12px",
                            borderRadius: "var(--vm-radius-md)",
                            backgroundColor: "var(--vm-bg-elevated)",
                            border: "1px solid var(--vm-border-subtle)",
                          }}
                        >
                          <div style={{ fontWeight: 700, marginBottom: "6px" }}>Pasos sugeridos para vender antes</div>
                          <ul style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "4px", color: "var(--vm-text-secondary)" }}>
                            {(qualityScores[item.public_id].next_improvements_es ?? []).map((imp, idx) => (
                              <li key={idx}>{imp}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  )}

                  {openPriceSimIds[item.public_id] && (
                    <div
                      style={{
                        flexBasis: "100%",
                        borderTop: "1px solid var(--vm-border-subtle)",
                        paddingTop: "14px",
                        display: "grid",
                        gap: "12px",
                      }}
                    >
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "flex-end" }}>
                        <div className="vm-field" style={{ minWidth: "220px", marginBottom: 0 }}>
                          <label htmlFor={`price-sim-${item.public_id}`} className="vm-label">
                            Nuevo precio a simular (€)
                          </label>
                          <input
                            id={`price-sim-${item.public_id}`}
                            type="number"
                            min={500}
                            className="vm-input vm-mono"
                            value={priceSimInputs[item.public_id] ?? item.price_eur}
                            onChange={(e) =>
                              setPriceSimInputs((prev) => ({
                                ...prev,
                                [item.public_id]: Number(e.target.value),
                              }))
                            }
                          />
                        </div>
                        <button
                          type="button"
                          disabled={loadingPriceSimId === item.public_id}
                          onClick={async () => {
                            setLoadingPriceSimId(item.public_id);
                            try {
                              const sim = await apiRequest<SellerPriceImpactSimulation>(
                                `/api/v1/seller/listings/${item.public_id}/price-impact/`,
                                {
                                  method: "POST",
                                  body: {
                                    simulated_price_eur: priceSimInputs[item.public_id] ?? item.price_eur,
                                  },
                                }
                              );
                              if (sim && typeof sim.simulated_price_eur === "number") {
                                setPriceSimResults((prev) => ({ ...prev, [item.public_id]: sim }));
                              }
                            } catch (err) {
                              setFeedback({
                                ok: false,
                                text:
                                  err instanceof ApiRequestError
                                    ? err.message
                                    : "No se pudo simular el impacto del precio.",
                              });
                            } finally {
                              setLoadingPriceSimId(null);
                            }
                          }}
                          className="vm-btn vm-btn-primary vm-btn-sm"
                        >
                          Calcular impacto del precio
                        </button>
                      </div>

                      {priceSimResults[item.public_id] && (
                        <div
                          style={{
                            padding: "12px 14px",
                            borderRadius: "var(--vm-radius-md)",
                            backgroundColor: "var(--vm-bg-elevated)",
                            border: "1px solid var(--vm-border-subtle)",
                            display: "grid",
                            gap: "10px",
                            fontSize: "0.875rem",
                          }}
                        >
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                            <span className="vm-badge vm-badge-accent">
                              {priceSimResults[item.public_id].new_market_indicator.label}
                            </span>
                            <span className="vm-mono" style={{ fontWeight: 600 }}>
                              Cuota comprador desde {formatPrice(priceSimResults[item.public_id].buyer_monthly_from_eur)}/mes
                            </span>
                          </div>
                          <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
                            {priceSimResults[item.public_id].plain_explanation_es}
                          </p>
                          <div>
                            <button
                              type="button"
                              onClick={async () => {
                                const targetPrice = priceSimResults[item.public_id].simulated_price_eur;
                                try {
                                  await apiRequest(`/api/v1/seller/listings/${item.public_id}/`, {
                                    method: "PATCH",
                                    body: { price_eur: targetPrice },
                                  });
                                  await loadAllPortalData();
                                  setFeedback({
                                    ok: true,
                                    text: `Nuevo precio aplicado correctamente (${formatPrice(targetPrice)}).`,
                                  });
                                } catch (err) {
                                  setFeedback({
                                    ok: false,
                                    text:
                                      err instanceof ApiRequestError
                                        ? err.message
                                        : "No se pudo actualizar el precio del anuncio.",
                                  });
                                }
                              }}
                              className="vm-btn vm-btn-primary vm-btn-sm"
                            >
                              Aplicar este nuevo precio
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {editingListingId === item.public_id && (
                    <form
                      onSubmit={async (ev) => {
                        ev.preventDefault();
                        setSavingEdit(true);
                        try {
                          const patchBody: Record<string, unknown> = {
                            title: editDraft.title,
                            price_eur: editDraft.price_eur,
                            mileage_km: editDraft.mileage_km,
                            city: editDraft.city,
                          };
                          if (editDraft.description.trim()) {
                            patchBody.description = editDraft.description.trim();
                          }
                          await apiRequest(`/api/v1/seller/listings/${item.public_id}/`, {
                            method: "PATCH",
                            body: patchBody,
                          });
                          setEditingListingId(null);
                          await loadAllPortalData();
                          setFeedback({
                            ok: true,
                            text: `Anuncio «${editDraft.title}» actualizado correctamente.`,
                          });
                        } catch (err) {
                          setFeedback({
                            ok: false,
                            text:
                              err instanceof ApiRequestError
                                ? err.message
                                : "No se pudieron guardar los cambios del anuncio.",
                          });
                        } finally {
                          setSavingEdit(false);
                        }
                      }}
                      style={{
                        flexBasis: "100%",
                        borderTop: "1px solid var(--vm-border-subtle)",
                        paddingTop: "14px",
                        display: "grid",
                        gap: "12px",
                      }}
                    >
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                          gap: "12px",
                        }}
                      >
                        <div className="vm-field" style={{ marginBottom: 0 }}>
                          <label htmlFor={`edit-title-${item.public_id}`} className="vm-label">
                            Titular comercial
                          </label>
                          <input
                            id={`edit-title-${item.public_id}`}
                            type="text"
                            required
                            className="vm-input"
                            value={editDraft.title}
                            onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))}
                          />
                        </div>

                        <div className="vm-field" style={{ marginBottom: 0 }}>
                          <label htmlFor={`edit-price-${item.public_id}`} className="vm-label">
                            Precio de venta (€)
                          </label>
                          <input
                            id={`edit-price-${item.public_id}`}
                            type="number"
                            min={500}
                            required
                            className="vm-input vm-mono"
                            value={editDraft.price_eur}
                            onChange={(e) => setEditDraft((d) => ({ ...d, price_eur: Number(e.target.value) }))}
                          />
                        </div>

                        <div className="vm-field" style={{ marginBottom: 0 }}>
                          <label htmlFor={`edit-km-${item.public_id}`} className="vm-label">
                            Kilómetros actuales
                          </label>
                          <input
                            id={`edit-km-${item.public_id}`}
                            type="number"
                            min={0}
                            required
                            className="vm-input vm-mono"
                            value={editDraft.mileage_km}
                            onChange={(e) => setEditDraft((d) => ({ ...d, mileage_km: Number(e.target.value) }))}
                          />
                        </div>

                        <div className="vm-field" style={{ marginBottom: 0 }}>
                          <label htmlFor={`edit-city-${item.public_id}`} className="vm-label">
                            Ciudad del vehículo
                          </label>
                          <input
                            id={`edit-city-${item.public_id}`}
                            type="text"
                            required
                            className="vm-input"
                            value={editDraft.city}
                            onChange={(e) => setEditDraft((d) => ({ ...d, city: e.target.value }))}
                          />
                        </div>
                      </div>

                      {editDraft.description && (
                        <div className="vm-field" style={{ marginBottom: 0 }}>
                          <label htmlFor={`edit-desc-${item.public_id}`} className="vm-label">
                            Descripción del vehículo
                          </label>
                          <textarea
                            id={`edit-desc-${item.public_id}`}
                            className="vm-textarea"
                            value={editDraft.description}
                            onChange={(e) => setEditDraft((d) => ({ ...d, description: e.target.value }))}
                          />
                        </div>
                      )}

                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        <button type="submit" disabled={savingEdit} className="vm-btn vm-btn-primary vm-btn-sm">
                          Guardar actualización
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingListingId(null)}
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "inquiries" && canSell && (
        <section>
          <h2 style={{ marginTop: 0 }}>Consultas recibidas sobre sus anuncios</h2>
          {inquiries.length === 0 ? (
            <div className="vm-panel">No hay solicitudes pendientes en su bandeja.</div>
          ) : (
            <div style={{ display: "grid", gap: "14px" }}>
              {inquiries.map((inq) => (
                <div key={inq.id} className="vm-panel" style={{ display: "grid", gap: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                    <strong>{inq.listing_title}</strong>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <span className="vm-badge">{inq.topic}</span>
                      <span className="vm-badge vm-badge-accent">{inq.status}</span>
                    </div>
                  </div>
                  <p style={{ margin: 0 }}>{inq.message}</p>
                  <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                    Remitente: {inq.sender_name} · {inq.sender_email}{" "}
                    {inq.sender_phone ? `· ${inq.sender_phone}` : ""}
                  </div>

                  {inq.reply_message ? (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        fontSize: "0.9rem",
                      }}
                    >
                      <strong>Respuesta enviada:</strong> {inq.reply_message}
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                      <input
                        type="text"
                        aria-label={`Responder consulta de ${inq.sender_name}`}
                        placeholder="Escribir respuesta oficial al interesado..."
                        className="vm-input"
                        style={{ flex: 1, minWidth: "220px" }}
                        value={replyDrafts[inq.id] ?? ""}
                        onChange={(e) => setReplyDrafts({ ...replyDrafts, [inq.id]: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSendInquiryReply(inq.id)}
                        className="vm-btn vm-btn-primary vm-btn-sm"
                      >
                        Enviar respuesta
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {sellerAppointments.length > 0 && (
            <div style={{ marginTop: "var(--vm-space-6)" }}>
              <h3>Citas y pruebas dinámicas solicitadas ({sellerAppointments.length})</h3>
              <div style={{ display: "grid", gap: "12px" }}>
                {sellerAppointments.map((ap) => (
                  <div key={ap.public_id} className="vm-panel" style={{ display: "grid", gap: "8px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                      <strong>{ap.listing_title}</strong>
                      <span className="vm-badge vm-badge-accent">{ap.status}</span>
                    </div>
                    <div style={{ fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
                      {ap.appointment_kind} · {new Date(ap.scheduled_for).toLocaleString("es-ES")} · {ap.requester_name} (
                      {ap.requester_email})
                    </div>
                    {ap.status === "pending" && (
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button
                          type="button"
                          className="vm-btn vm-btn-primary vm-btn-sm"
                          onClick={async () => {
                            await apiRequest(`/api/v1/seller/appointments/${ap.public_id}/`, {
                              method: "PATCH",
                              body: { status: "confirmed", seller_response: "Cita confirmada por el vendedor." },
                            });
                            await loadAllPortalData();
                          }}
                        >
                          Confirmar cita
                        </button>
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          onClick={async () => {
                            await apiRequest(`/api/v1/seller/appointments/${ap.public_id}/`, {
                              method: "PATCH",
                              body: { status: "cancelled", seller_response: "Tramo no disponible." },
                            });
                            await loadAllPortalData();
                          }}
                        >
                          Rechazar tramo
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {activeTab === "my_activity" && (
        <div className="vm-security-grid">
          <section className="vm-panel">
            <h2 style={{ marginTop: 0 }}>Mis consultas enviadas a vendedores ({mySentInquiries.length})</h2>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.92rem", maxWidth: "72ch" }}>
              Aquí puedes leer todas las preguntas que has enviado sobre vehículos y las respuestas privadas de cada
              vendedor.
            </p>
            {mySentInquiries.length === 0 ? (
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Todavía no has enviado ninguna consulta sobre vehículos del catálogo.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "12px", marginTop: "14px" }}>
                {mySentInquiries.map((inq) => (
                  <article key={inq.id} className="vm-panel" style={{ display: "grid", gap: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                      <div>
                        <strong>{inq.listing_title}</strong>
                        <span style={{ color: "var(--vm-text-secondary)", fontSize: "0.875rem" }}> · {inq.topic}</span>
                      </div>
                      <span className="vm-badge vm-badge-accent">
                        {inq.status_label ??
                          (inq.status === "answered" ? "Respondida por el vendedor" : "Enviada — pendiente de respuesta")}
                      </span>
                    </div>
                    <p style={{ margin: 0 }}>{inq.message}</p>
                    {inq.reply_message && (
                      <div
                        style={{
                          padding: "12px 14px",
                          borderRadius: "var(--vm-radius-md)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                        }}
                      >
                        <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: "4px" }}>
                          Respuesta del vendedor
                        </div>
                        <p style={{ margin: 0 }}>{inq.reply_message}</p>
                      </div>
                    )}
                    <div>
                      <Link to={`/vehiculo/${inq.listing_slug}`} className="vm-btn vm-btn-secondary vm-btn-sm">
                        Ver ficha del vehículo
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="vm-panel">
            <h2 style={{ marginTop: 0 }}>Mis citas de visita o prueba ({myBookedAppointments.length})</h2>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.92rem", maxWidth: "72ch" }}>
              Revisa tus reservas para ver o probar un vehículo. Si no puedes acudir, cancélala en un clic para liberar
              el horario.
            </p>
            {myBookedAppointments.length === 0 ? (
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                No tienes citas programadas actualmente.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "12px", marginTop: "14px" }}>
                {myBookedAppointments.map((ap) => (
                  <article key={ap.public_id} className="vm-panel" style={{ display: "grid", gap: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                      <strong>{ap.listing_title}</strong>
                      <span className="vm-badge vm-badge-accent">
                        {APPOINTMENT_STATUS_LABELS[ap.status] ?? ap.status}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
                      {APPOINTMENT_KIND_LABELS[ap.appointment_kind] ?? ap.appointment_kind} ·{" "}
                      {new Date(ap.scheduled_for).toLocaleString("es-ES")}
                    </div>
                    {ap.seller_response && (
                      <p style={{ margin: 0, fontSize: "0.92rem" }}>
                        <strong>Nota del vendedor:</strong> {ap.seller_response}
                      </p>
                    )}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      <Link to={`/vehiculo/${ap.listing_slug}`} className="vm-btn vm-btn-secondary vm-btn-sm">
                        Ver ficha del vehículo
                      </Link>
                      {(ap.status === "pending" || ap.status === "confirmed") && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          onClick={async () => {
                            await apiRequest(`/api/v1/appointments/mine/${ap.public_id}/cancel/`, {
                              method: "POST",
                              body: {},
                            });
                            setFeedback({ ok: true, text: "Cita cancelada y tramo horario liberado." });
                            await loadAllPortalData();
                          }}
                        >
                          Cancelar mi cita
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "notifications" && (
        <div style={{ display: "grid", gap: "var(--vm-space-6)" }}>
          <section className="vm-panel">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                marginBottom: "14px",
              }}
            >
              <h2 style={{ margin: 0 }}>Centro de notificaciones</h2>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={async () => {
                    await apiRequest("/api/v1/notifications/read-all/", { method: "POST", body: {} });
                    await loadAllPortalData();
                  }}
                >
                  Marcar todas como leídas
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                No tiene notificaciones registradas en este momento.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "12px" }}>
                {notifications.map((n) => (
                  <div
                    key={n.public_id}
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
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <strong>{n.title}</strong>
                        {!n.is_read && <span className="vm-badge vm-badge-accent">Nueva</span>}
                      </div>
                      <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
                        {n.body}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      {n.action_url && (
                        <Link to={n.action_url} className="vm-btn vm-btn-secondary vm-btn-sm">
                          Ver vehículo
                        </Link>
                      )}
                      {!n.is_read && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost vm-btn-sm"
                          onClick={async () => {
                            await apiRequest(`/api/v1/notifications/${n.public_id}/read/`, {
                              method: "POST",
                              body: {},
                            });
                            await loadAllPortalData();
                          }}
                        >
                          Marcar leída
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="vm-panel">
            <h2 style={{ marginTop: 0 }}>Alertas de búsqueda guardadas</h2>
            {savedAlerts.length === 0 ? (
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Guarde criterios desde el catálogo para recibir avisos automáticos ante nuevas unidades o bajadas de precio.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "12px" }}>
                {savedAlerts.map((al) => (
                  <div
                    key={al.public_id}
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
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong>{al.name}</strong>
                        <span className="vm-badge vm-badge-accent">
                          {typeof al.live_matches_count === "number" ? al.live_matches_count : al.matches_count} disponibles ahora
                        </span>
                      </div>
                      <div style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                        {al.criteria_summary_es || "Todo el catálogo disponible"}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {al.catalog_url && (
                        <Link to={al.catalog_url} className="vm-btn vm-btn-secondary vm-btn-sm">
                          Ver vehículos disponibles
                        </Link>
                      )}
                      <button
                        type="button"
                        className="vm-btn vm-btn-ghost vm-btn-sm"
                        onClick={async () => {
                          await apiRequest(`/api/v1/alerts/saved-searches/${al.public_id}/`, {
                            method: "DELETE",
                          });
                          await loadAllPortalData();
                        }}
                      >
                        Eliminar alerta
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "favorites" && (
        <section>
          <h2 style={{ marginTop: 0 }}>Vehículos guardados en favoritos</h2>
          {favorites.length === 0 ? (
            <div className="vm-panel" style={{ display: "grid", gap: "12px", maxWidth: "680px" }}>
              <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
                Todavía no has guardado ningún coche o motocicleta en tu lista de seguimiento. Pulsa el icono del corazón en cualquier anuncio para compararlo con calma y recibir avisos si baja de precio.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <Link to="/catalogo" className="vm-btn vm-btn-primary vm-btn-sm">
                  Explorar catálogo de vehículos
                </Link>
              </div>
            </div>
          ) : (
            <div className="vm-vehicle-grid">
              {favorites.map((v) => (
                <VehicleCard
                  key={v.public_id}
                  vehicle={v}
                  onToggleFavorite={async (pid) => {
                    await apiRequest("/api/v1/favorites/", {
                      method: "POST",
                      body: { listing_public_id: pid },
                    });
                    await loadAllPortalData();
                  }}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "security" && (
        <div className="vm-security-grid">
          <div style={{ display: "grid", gap: "var(--vm-space-5)" }}>
            <form onSubmit={handleSaveProfile} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
              <h2 style={{ marginTop: 0 }}>Datos personales y de contacto</h2>
              <div className="vm-field">
                <label htmlFor="pf-name" className="vm-label">Nombre completo</label>
                <input
                  id="pf-name"
                  type="text"
                  required
                  className="vm-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div className="vm-field">
                  <label htmlFor="pf-phone" className="vm-label">Teléfono</label>
                  <input
                    id="pf-phone"
                    type="tel"
                    className="vm-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="vm-field">
                  <label htmlFor="pf-city" className="vm-label">Ciudad</label>
                  <input
                    id="pf-city"
                    type="text"
                    className="vm-input"
                    value={userCity}
                    onChange={(e) => setUserCity(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
                  Guardar cambios
                </button>
              </div>
            </form>

            {(user.requires_mfa || user.mfa_enabled) && (
              <section className="vm-panel" style={{ display: "grid", gap: "12px" }}>
                <h2 style={{ margin: 0 }}>Códigos de emergencia de un solo uso</h2>
                <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", margin: 0 }}>
                  Genera 8 códigos de emergencia de un solo uso para recuperar el acceso a tu cuenta si cambias o pierdes tu teléfono móvil.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => void handleRegenerateBackupCodes()}
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                  >
                    Generar nuevos códigos de respaldo
                  </button>
                </div>
                {backupCodes.length > 0 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                      gap: "8px",
                      padding: "12px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                    }}
                  >
                    {backupCodes.map((c) => (
                      <code key={c} className="vm-mono" style={{ fontWeight: 700 }}>
                        {c}
                      </code>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          <div style={{ display: "grid", gap: "var(--vm-space-5)" }}>
            <section className="vm-panel">
              <h2 style={{ marginTop: 0 }}>Dispositivos con sesión abierta</h2>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Comprueba dónde tienes abierta tu cuenta y cierra en un clic cualquier dispositivo que ya no utilices.
              </p>
              <div style={{ display: "grid", gap: "10px" }}>
                {sessions.map((s) => (
                  <div
                    key={s.session_token}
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
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.9375rem", fontWeight: 600 }}>
                          {s.is_current ? "Este dispositivo actual" : "Otro dispositivo conectado"}
                        </span>
                        {s.is_current && <span className="vm-badge vm-badge-accent">Activa ahora</span>}
                      </div>
                      <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                        {s.device_summary_es || `${s.user_agent || "Navegador web"} · MFA: ${s.mfa_verified ? "Sí" : "Estándar"}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(s.session_token)}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Cerrar dispositivo
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="vm-panel" style={{ display: "grid", gap: "12px" }}>
              <h2 style={{ margin: 0 }}>Portabilidad y acceso a datos personales (RGPD)</h2>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", margin: 0 }}>
                Conforme a los artículos 15 y 20 del RGPD (UE) 2016/679 y la LOPDGDD, puedes obtener al instante una copia completa de tus datos, sesiones, favoritos, citas y actividad. Exige reautenticación reciente.
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => void handleExportGdprData()}
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                >
                  Exportar mis datos personales (RGPD)
                </button>
              </div>
              {gdprJsonPreview && (
                <div style={{ display: "grid", gap: "10px" }}>
                  <div>
                    <button
                      type="button"
                      className="vm-btn vm-btn-primary vm-btn-sm"
                      onClick={() => {
                        const blob = new Blob([gdprJsonPreview], { type: "application/json;charset=utf-8" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "mis_datos_vertice_motors.json";
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                      }}
                    >
                      <Download size={14} aria-hidden="true" />
                      <span>Descargar copia en mi dispositivo</span>
                    </button>
                  </div>
                  <pre
                    className="vm-mono"
                    style={{
                      maxHeight: "220px",
                      overflow: "auto",
                      padding: "12px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      fontSize: "0.8rem",
                      margin: 0,
                    }}
                  >
                    {gdprJsonPreview}
                  </pre>
                </div>
              )}
            </section>

            <form onSubmit={handleDeleteAccount} className="vm-panel" style={{ display: "grid", gap: "14px" }}>
              <h2 style={{ marginTop: 0, color: "var(--vm-status-danger)" }}>Eliminación de cuenta</h2>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", marginBottom: 0 }}>
                Esta acción retira tus anuncios activos, cierra todas tus sesiones y anonimiza tus datos personales conforme al RGPD.
              </p>
              <div className="vm-field">
                <label htmlFor="del-pw" className="vm-label">Confirma tu contraseña actual</label>
                <input
                  id="del-pw"
                  type="password"
                  required
                  className="vm-input"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
              </div>
              <div>
                <button type="submit" className="vm-btn vm-btn-danger vm-btn-sm">
                  Eliminar y anonimizar mi cuenta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </div>
      </div>
    </div>
  );
};
