import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  Calendar,
  Check,
  Copy,
  Download,
  Edit3,
  Heart,
  Lock,
  LogOut,
  MessageSquare,
  PlusCircle,
  Scale,
  Shield,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import { apiRequest, ApiRequestError, setCsrfToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import { useCompare } from "../context/CompareContext";
import { VehicleCard } from "../components/VehicleCard";
import type {
  AppointmentsSummary,
  BuyerInquiriesSummary,
  SellerInquiriesSummary,
  VehicleListing,
} from "../types/domain";

const ReauthModal = React.lazy(() =>
  import("../components/ReauthModal").then((m) => ({ default: m.ReauthModal }))
);

type PortalTab = "requests" | "publish" | "favorites" | "inquiries" | "profile";

interface SessionItem {
  session_token: string;
  user_agent: string;
  device_summary_es?: string;
  created_at: string;
  last_seen_at: string;
  is_current: boolean;
}

interface InquiryItem {
  id: number;
  listing_title: string;
  listing_slug: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  topic: string;
  message: string;
  reply_message: string;
  replied_at: string | null;
  status: string;
  status_label?: string;
  created_at: string;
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
  created_at: string;
}

interface SavedSearchAlertItem {
  public_id: string;
  name: string;
  criteria_summary_es: string;
  live_matches_count: number;
  best_match?: {
    title: string;
    slug: string;
    price_eur: number;
    year: number;
  } | null;
  catalog_url: string;
  is_active: boolean;
}

interface NotificationItem {
  public_id: string;
  category: string;
  title: string;
  body: string;
  action_url?: string;
  is_read: boolean;
  created_at: string;
}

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

const APPOINTMENT_KIND_LABELS: Record<string, string> = {
  visita_presencial: "Visita presencial",
  prueba_dinamica: "Prueba dinámica",
  videollamada: "Videollamada",
};

const APPOINTMENT_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: "Pendiente de confirmar", color: "#E5B24A" },
  confirmed: { label: "Confirmada", color: "var(--vm-brand-accent)" },
  cancelled: { label: "Cancelada", color: "var(--vm-text-secondary)" },
  completed: { label: "Realizada", color: "var(--vm-text-secondary)" },
};

function formatDateTimeEs(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const AccountPortalPage: React.FC = () => {
  const { user, loading, refreshSession, logout } = useAuth();
  const { config, metadata, formatPrice, formatMileage, isFeatureEnabled } = usePlatform();
  const { addToCompare, clearCompare, openCompareModal } = useCompare();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    document.title = `Mi cuenta — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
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
  const [favorites, setFavorites] = useState<VehicleListing[]>([]);
  const [favoritesOnlyDrops, setFavoritesOnlyDrops] = useState<boolean>(false);
  const [favoritesPortfolio, setFavoritesPortfolio] = useState<{
    saved_count: number;
    min_price_eur: number;
    max_price_eur: number;
    min_monthly_from_eur: number;
    eco_zero_count: number;
    price_drops_count: number;
    max_price_drop_eur: number;
    headline_es: string;
  } | null>(null);
  const [savedAlerts, setSavedAlerts] = useState<SavedSearchAlertItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [backupCodesRemaining, setBackupCodesRemaining] = useState<number | null>(null);
  const [generatedBackupCodes, setGeneratedBackupCodes] = useState<string[]>([]);
  const [sentInquiries, setSentInquiries] = useState<InquiryItem[]>([]);
  const [receivedInquiries, setReceivedInquiries] = useState<InquiryItem[]>([]);
  const [myAppointments, setMyAppointments] = useState<AppointmentItem[]>([]);
  const [receivedAppointments, setReceivedAppointments] = useState<AppointmentItem[]>([]);
  const [sellerInqSummary, setSellerInqSummary] = useState<SellerInquiriesSummary | null>(null);
  const [buyerInqSummary, setBuyerInqSummary] = useState<BuyerInquiriesSummary | null>(null);
  const [sellerApptSummary, setSellerApptSummary] = useState<AppointmentsSummary | null>(null);
  const [buyerApptSummary, setBuyerApptSummary] = useState<AppointmentsSummary | null>(null);
  const [inquiriesViewFilter, setInquiriesViewFilter] = useState<
    "all" | "pending" | "appointments" | "inquiries"
  >(() => {
    const f = searchParams.get("filter");
    return f === "pending" || f === "appointments" || f === "inquiries" ? f : "all";
  });
  const [copiedListingSlug, setCopiedListingSlug] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [smartReplyLoadingKey, setSmartReplyLoadingKey] = useState<string | null>(null);
  const [loadingTab, setLoadingTab] = useState(false);

  const handleComposeSmartReply = async (
    inquiryId: number,
    intent: "accept" | "counteroffer" | "schedule_visit" | "provide_details"
  ) => {
    const key = `${inquiryId}:${intent}`;
    setSmartReplyLoadingKey(key);
    try {
      const res = await apiRequest<{ reply_text_es: string }>(
        `/api/v1/seller/inquiries/${inquiryId}/smart-reply/`,
        {
          method: "POST",
          body: { intent },
        }
      );
      if (res?.reply_text_es) {
        setReplyDrafts((prev) => ({ ...prev, [inquiryId]: res.reply_text_es }));
      }
    } catch {
      // Silencioso si falla temporalmente la red
    } finally {
      setSmartReplyLoadingKey(null);
    }
  };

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
  const [valuationResult, setValuationResult] = useState<{
    min_recommended_eur: number;
    ideal_recommended_eur: number;
    max_recommended_eur: number;
    suggested_title?: string;
    explanation_es: string;
  } | null>(null);
  const [valuationLoading, setValuationLoading] = useState(false);

  // Simulador 100 % en servidor de importe limpio para el vendedor
  const [netProceedsOpen, setNetProceedsOpen] = useState(false);
  const [outstandingLoanEur, setOutstandingLoanEur] = useState("0");
  const [preSalePrepEur, setPreSalePrepEur] = useState("0");
  const [netProceedsLoading, setNetProceedsLoading] = useState(false);
  const [netProceedsResult, setNetProceedsResult] = useState<{
    asking_price_eur: number;
    outstanding_loan_eur: number;
    pre_sale_prep_eur: number;
    net_in_pocket_eur: number;
    buyer_monthly_from_eur: number;
    buyer_turnkey_eur: number;
    has_loan_payoff: boolean;
    summary_es: string;
  } | null>(null);

  // Formulario limpio de solicitud de publicación de coche o motocicleta
  const [categorySlug, setCategorySlug] = useState<"coches" | "motos">(() =>
    searchParams.get("category") === "motos" ? "motos" : "coches"
  );
  const [brandSlug, setBrandSlug] = useState(() => searchParams.get("brand") || "porsche");
  const [modelName, setModelName] = useState(() => searchParams.get("model") || "");
  const [title, setTitle] = useState(() => searchParams.get("title") || "");
  const [year, setYear] = useState(() => searchParams.get("year") || "2024");
  const [mileageKm, setMileageKm] = useState(() => searchParams.get("km") || "12000");
  const [powerCv, setPowerCv] = useState(() => searchParams.get("cv") || "300");
  const [fuelType, setFuelType] = useState(() => searchParams.get("fuel") || "gasolina");
  const [transmission, setTransmission] = useState("automatico");
  const [priceEur, setPriceEur] = useState(() => searchParams.get("price") || "48900");
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvImporting, setCsvImporting] = useState(false);
  const [province, setProvince] = useState("Madrid");
  const [city, setCity] = useState(user?.city || "Madrid");
  const [color, setColor] = useState("Negro Metalizado");
  const [description, setDescription] = useState("");
  const [adminInitialStatus, setAdminInitialStatus] = useState<"published" | "draft">("published");
  const [dynAttrs, setDynAttrs] = useState<Record<string, string>>({
    carroceria: "Coupé",
    etiqueta_dgt: "C",
    tipo_moto: "Superbike / Sport",
    cilindrada_cc: "998",
    carnet_requerido: "A",
  });
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [submitFeedback, setSubmitFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const firstFile = photoFiles[0];
    if (!firstFile || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      setPhotoPreviewUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(firstFile);
    setPhotoPreviewUrl(objUrl);
    return () => {
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objUrl);
      }
    };
  }, [photoFiles]);

  // Edición de perfil, sesiones, reautenticación RGPD y borrado de cuenta
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [userCity, setUserCity] = useState(user?.city ?? "");
  const [profileMsg, setProfileMsg] = useState("");
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingSensitiveOp, setPendingSensitiveOp] = useState<(() => Promise<void>) | null>(null);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [backupCopied, setBackupCopied] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setPhone(user.phone || "");
      setUserCity(user.city || "");
    }
  }, [user]);

  const loadRequests = useCallback(async () => {
    setLoadingTab(true);
    try {
      const [res, sumRes, valRes] = await Promise.all([
        apiRequest<{ results: VehicleListing[] }>("/api/v1/seller/listings/", {
          bypassCache: true,
        }).catch(() => ({ results: [] })),
        apiRequest<{
          published_count: number;
          pending_moderation_count: number;
          draft_count: number;
          sold_count: number;
          favorites_received_count: number;
          unanswered_inquiries_count: number;
          action_tips_es: string[];
        }>("/api/v1/seller/dashboard-summary/", { bypassCache: true }).catch(() => null),
        apiRequest<{ results?: MyValuationItem[] }>("/api/v1/valuations/mine/", {
          bypassCache: true,
        }).catch(() => ({ results: [] })),
      ]);
      const list = Array.isArray(res?.results) ? res.results : [];
      // El usuario estándar jamás visualiza borradores
      setMyListings(isAdmin ? list : list.filter((item) => item.status !== "draft"));
      setMyValuations(Array.isArray(valRes?.results) ? valRes.results : []);
      if (sumRes && typeof sumRes.published_count === "number") {
        setSellerSummary(sumRes);
      }
    } catch {
      setMyListings([]);
      setMyValuations([]);
    } finally {
      setLoadingTab(false);
    }
  }, [isAdmin]);

  const loadFavorites = useCallback(async () => {
    setLoadingTab(true);
    try {
      const [favRes, alertsRes] = await Promise.all([
        apiRequest<{
          results: VehicleListing[];
          portfolio_summary?: {
            saved_count: number;
            min_price_eur: number;
            max_price_eur: number;
            min_monthly_from_eur: number;
            eco_zero_count: number;
            price_drops_count: number;
            max_price_drop_eur: number;
            headline_es: string;
          };
        }>("/api/v1/favorites/", {
          bypassCache: true,
        }).catch(() => ({ results: [], portfolio_summary: undefined })),
        isFeatureEnabled("saved_search_alerts")
          ? apiRequest<{ results?: SavedSearchAlertItem[] }>("/api/v1/alerts/saved-searches/", {
              bypassCache: true,
            }).catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] }),
      ]);
      setFavorites(Array.isArray(favRes?.results) ? favRes.results : []);
      setFavoritesPortfolio(favRes?.portfolio_summary ?? null);
      setSavedAlerts(Array.isArray(alertsRes?.results) ? alertsRes.results : []);
    } finally {
      setLoadingTab(false);
    }
  }, [isFeatureEnabled]);

  const notificationsEnabled = isFeatureEnabled("notifications_center");
  const loadNotifications = useCallback(async () => {
    if (!notificationsEnabled) return;
    try {
      const res = await apiRequest<{ unread_count?: number; results?: NotificationItem[] }>(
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

  const loadInquiriesAndAppointments = useCallback(async () => {
    setLoadingTab(true);
    try {
      const [sentInq, myAppt, recvInq, recvAppt] = await Promise.all([
        apiRequest<{ results?: InquiryItem[]; summary?: BuyerInquiriesSummary }>(
          "/api/v1/inquiries/mine/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        apiRequest<{ results?: AppointmentItem[]; summary?: AppointmentsSummary }>(
          "/api/v1/appointments/mine/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        apiRequest<{ results?: InquiryItem[]; summary?: SellerInquiriesSummary }>(
          "/api/v1/seller/inquiries/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        apiRequest<{ results?: AppointmentItem[]; summary?: AppointmentsSummary }>(
          "/api/v1/seller/appointments/",
          { bypassCache: true }
        ).catch(() => ({ results: [], summary: undefined })),
        loadNotifications(),
      ]);
      setSentInquiries(Array.isArray(sentInq?.results) ? sentInq.results : []);
      setBuyerInqSummary(sentInq?.summary ?? null);
      setMyAppointments(Array.isArray(myAppt?.results) ? myAppt.results : []);
      setBuyerApptSummary(myAppt?.summary ?? null);
      setReceivedInquiries(Array.isArray(recvInq?.results) ? recvInq.results : []);
      setSellerInqSummary(recvInq?.summary ?? null);
      setReceivedAppointments(Array.isArray(recvAppt?.results) ? recvAppt.results : []);
      setSellerApptSummary(recvAppt?.summary ?? null);
    } finally {
      setLoadingTab(false);
    }
  }, [loadNotifications]);

  const loadSecurity = useCallback(async () => {
    try {
      const [res, backupRes] = await Promise.all([
        apiRequest<{ sessions?: SessionItem[]; results?: SessionItem[] }>(
          "/api/v1/auth/sessions/",
          { bypassCache: true }
        ).catch(() => ({ sessions: [] as SessionItem[], results: [] as SessionItem[] })),
        user?.mfa_enabled
          ? apiRequest<{ remaining_count?: number }>("/api/v1/auth/mfa/backup-codes/", {
              bypassCache: true,
            }).catch(() => ({ remaining_count: undefined }))
          : Promise.resolve({ remaining_count: undefined }),
      ]);
      const list = Array.isArray(res?.sessions)
        ? res.sessions
        : Array.isArray(res?.results)
        ? res.results
        : [];
      setSessions(list);
      if (typeof backupRes?.remaining_count === "number") {
        setBackupCodesRemaining(backupRes.remaining_count);
      }
    } catch {
      setSessions([]);
    }
  }, [user?.mfa_enabled]);

  const userIdentityKey = user ? user.public_id || user.email || "authenticated" : "";
  const urlInquiryFilter = searchParams.get("filter") ?? "";

  useEffect(() => {
    if (
      urlInquiryFilter === "pending" ||
      urlInquiryFilter === "appointments" ||
      urlInquiryFilter === "inquiries" ||
      urlInquiryFilter === "all"
    ) {
      setInquiriesViewFilter(urlInquiryFilter);
    }
  }, [urlInquiryFilter]);

  useEffect(() => {
    if (!userIdentityKey || activeTab === "inquiries") return;
    void loadNotifications();
  }, [userIdentityKey, activeTab, loadNotifications]);

  useEffect(() => {
    if (!userIdentityKey) return;
    if (activeTab === "requests") void loadRequests();
    if (activeTab === "favorites") void loadFavorites();
    if (activeTab === "inquiries") void loadInquiriesAndAppointments();
    if (activeTab === "profile") void loadSecurity();
  }, [userIdentityKey, activeTab, loadRequests, loadFavorites, loadInquiriesAndAppointments, loadSecurity]);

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

  const fallbackBrands =
    categorySlug === "motos"
      ? [
          { slug: "ducati", name: "Ducati", category_slugs: ["motos"] },
          { slug: "bmw", name: "BMW", category_slugs: ["coches", "motos"] },
          { slug: "triumph", name: "Triumph", category_slugs: ["motos"] },
        ]
      : [
          { slug: "porsche", name: "Porsche", category_slugs: ["coches"] },
          { slug: "bmw", name: "BMW", category_slugs: ["coches", "motos"] },
          { slug: "mercedes-benz", name: "Mercedes-Benz", category_slugs: ["coches"] },
        ];

  const categoryBrands =
    metadata.brands.length > 0
      ? metadata.brands.filter(
          (b) => !b.category_slugs?.length || b.category_slugs.includes(categorySlug)
        )
      : fallbackBrands;

  const suggestedModels = (metadata.models ?? []).filter(
    (m) => m.category_slug === categorySlug && (!brandSlug || m.brand_slug === brandSlug)
  );

  const categoryDynamicDefinitions = (metadata.dynamicAttributes ?? []).filter(
    (d) => d.category_slug === categorySlug
  );

  const handleCategoryChange = (nextCategory: "coches" | "motos") => {
    setCategorySlug(nextCategory);
    const matchingBrands =
      metadata.brands.length > 0
        ? metadata.brands.filter(
            (b) => !b.category_slugs?.length || b.category_slugs.includes(nextCategory)
          )
        : nextCategory === "motos"
        ? [{ slug: "ducati", name: "Ducati" }]
        : [{ slug: "porsche", name: "Porsche" }];
    if (matchingBrands.length > 0 && !matchingBrands.some((b) => b.slug === brandSlug)) {
      setBrandSlug(matchingBrands[0].slug);
    }
    if (nextCategory === "motos" && transmission === "automatico") {
      setTransmission("manual");
    }
  };

  const handlePublishRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitFeedback(null);

    const dynamicPayload: Record<string, string | number> = {};
    if (categorySlug === "coches") {
      dynamicPayload.carroceria = dynAttrs.carroceria || "Coupé";
      dynamicPayload.etiqueta_dgt = dynAttrs.etiqueta_dgt || "C";
    } else {
      dynamicPayload.tipo_moto = dynAttrs.tipo_moto || "Superbike / Sport";
      dynamicPayload.cilindrada_cc = Number(dynAttrs.cilindrada_cc || 998);
      dynamicPayload.carnet_requerido = dynAttrs.carnet_requerido || "A";
    }
    for (const def of categoryDynamicDefinitions) {
      if (dynAttrs[def.key] !== undefined && dynAttrs[def.key] !== "") {
        dynamicPayload[def.key] =
          def.field_type === "number" ? Number(dynAttrs[def.key]) : dynAttrs[def.key];
      }
    }

    try {
      const created = await apiRequest<VehicleListing>("/api/v1/seller/listings/", {
        method: "POST",
        body: {
          category_slug: categorySlug,
          brand_slug: brandSlug,
          model_name: modelName.trim(),
          title: title.trim(),
          year: Number(year),
          mileage_km: Number(mileageKm),
          power_cv: Number(powerCv),
          fuel_type: fuelType,
          transmission,
          price_eur: Number(priceEur),
          province: province.trim(),
          city: city.trim(),
          color: color.trim() || "Negro",
          description: description.trim(),
          dynamic_attributes: dynamicPayload,
          ...(isAdmin ? { status: adminInitialStatus } : {}),
        },
      });

      if (photoFiles.length > 0 && created?.public_id) {
        for (let i = 0; i < photoFiles.length; i += 1) {
          const fd = new FormData();
          fd.append("image", photoFiles[i]);
          if (i === 0) fd.append("is_primary", "true");
          await apiRequest(`/api/v1/seller/listings/${created.public_id}/images/`, {
            method: "POST",
            body: fd,
            isFormData: true,
          }).catch(() => null);
        }
      }

      setModelName("");
      setTitle("");
      setDescription("");
      setPhotoFiles([]);
      setSubmitFeedback({
        ok: true,
        text: isAdmin
          ? `Vehículo guardado (${created.status === "draft" ? "en borrador" : "publicado"}).`
          : "Solicitud enviada correctamente. El administrador la revisará y aprobará antes de su publicación.",
      });
      await loadRequests();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError
          ? err.message
          : "No se pudo registrar la solicitud. Revisa los campos obligatorios.";
      setSubmitFeedback({ ok: false, text: msg });
    } finally {
      setSubmitting(false);
    }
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

  const handleExportFavoritesTxt = () => {
    if (favorites.length === 0 || typeof window === "undefined") return;
    const brandTitle = config.sections.visual_identity.brand_name || "VÉRTICE Motors";
    const origin = window.location.origin || "https://verticemotors.es";
    const lines: string[] = [
      `${brandTitle} — Selección personal de vehículos guardados`,
      `Unidades guardadas: ${favorites.length}`,
      favoritesPortfolio ? `Resumen: ${favoritesPortfolio.headline_es}` : "",
      "------------------------------------------------------------",
      "",
    ].filter(Boolean);

    favorites.forEach((veh, idx) => {
      const monthlyPart =
        typeof veh.monthly_from_eur === "number" && veh.monthly_from_eur > 0
          ? ` (desde ${formatPrice(veh.monthly_from_eur)}/mes)`
          : "";
      const badgePart = veh.environmental_badge?.label
        ? ` · Distintivo ${veh.environmental_badge.label}`
        : "";
      lines.push(`${idx + 1}. ${veh.title} (${veh.year})`);
      lines.push(`   Precio: ${formatPrice(veh.price_eur)}${monthlyPart}`);
      lines.push(
        `   Datos clave: ${formatMileage(veh.mileage_km)} · ${veh.power_cv} CV · ${veh.city}${badgePart}`
      );
      lines.push(`   Ficha: ${origin}/vehiculo/${veh.slug}`);
      lines.push("");
    });

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "seleccion-vehiculos-guardados.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const handleEstimateValuation = async () => {
    setValuationLoading(true);
    try {
      const res = await apiRequest<{
        min_recommended_eur: number;
        ideal_recommended_eur: number;
        max_recommended_eur: number;
        suggested_title?: string;
        explanation_es: string;
      }>("/api/v1/catalog/valuation-estimate/", {
        method: "POST",
        body: {
          category_slug: categorySlug,
          brand_slug: brandSlug,
          model_name: modelName.trim() || "Modelo",
          year: Number(year) || 2023,
          mileage_km: Number(mileageKm) || 15000,
          power_cv: Number(powerCv) || 150,
          fuel_type: fuelType,
          transmission,
        },
      });
      setValuationResult(res);
    } catch {
      setValuationResult(null);
    } finally {
      setValuationLoading(false);
    }
  };

  const handleCancelMyAppointment = async (publicId: string) => {
    try {
      await apiRequest(`/api/v1/appointments/mine/${publicId}/cancel/`, { method: "POST" });
      await loadInquiriesAndAppointments();
    } catch {
      // Silencioso
    }
  };

  const handleReplyInquiry = async (inquiryId: number) => {
    const replyText = (replyDrafts[inquiryId] ?? "").trim();
    if (!replyText) return;
    try {
      await apiRequest(`/api/v1/seller/inquiries/${inquiryId}/`, {
        method: "PATCH",
        body: { reply_message: replyText },
      });
      setReplyDrafts((prev) => ({ ...prev, [inquiryId]: "" }));
      await loadInquiriesAndAppointments();
    } catch {
      // Silencioso
    }
  };

  const handleUpdateSellerAppointment = async (
    publicId: string,
    nextStatus: "confirmed" | "cancelled"
  ) => {
    try {
      await apiRequest(`/api/v1/seller/appointments/${publicId}/`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      await loadInquiriesAndAppointments();
    } catch {
      // Silencioso
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg("");
    try {
      await apiRequest("/api/v1/auth/profile/", {
        method: "PATCH",
        body: { full_name: fullName.trim(), phone: phone.trim(), city: userCity.trim() },
      });
      await refreshSession();
      setProfileMsg("Datos actualizados correctamente.");
    } catch (err) {
      setProfileMsg(err instanceof ApiRequestError ? err.message : "No se pudo actualizar el perfil.");
    }
  };

  const executeGdprExport = async () => {
    if (!user) return;
    const payload = await apiRequest<Record<string, unknown>>("/api/v1/auth/gdpr/export/", {
      bypassCache: true,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vertice-motors-datos-${user.public_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setProfileMsg("Archivo de datos personales descargado.");
  };

  const handleDownloadGdpr = async () => {
    setProfileMsg("");
    try {
      await executeGdprExport();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingSensitiveOp(() => executeGdprExport);
        setReauthOpen(true);
        return;
      }
      setProfileMsg(
        err instanceof ApiRequestError ? err.message : "No se pudo descargar el archivo de portabilidad."
      );
    }
  };

  const executeRegenerateBackupCodes = async () => {
    const res = await apiRequest<{ backup_codes?: string[]; remaining_count?: number }>(
      "/api/v1/auth/mfa/backup-codes/regenerate/",
      { method: "POST" }
    );
    if (Array.isArray(res?.backup_codes)) {
      setGeneratedBackupCodes(res.backup_codes);
    }
    if (typeof res?.remaining_count === "number") {
      setBackupCodesRemaining(res.remaining_count);
    }
    setProfileMsg("Nuevos códigos MFA de respaldo generados. Guárdalos en un lugar seguro.");
  };

  const handleRegenerateBackupCodes = async () => {
    setProfileMsg("");
    try {
      await executeRegenerateBackupCodes();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "reauth_required") {
        setPendingSensitiveOp(() => executeRegenerateBackupCodes);
        setReauthOpen(true);
        return;
      }
      setProfileMsg(
        err instanceof ApiRequestError
          ? err.message
          : "No se pudieron regenerar los códigos de respaldo."
      );
    }
  };

  const handleToggleAlertActive = async (alert: SavedSearchAlertItem) => {
    try {
      await apiRequest(`/api/v1/alerts/saved-searches/${alert.public_id}/`, {
        method: "PATCH",
        body: { is_active: !alert.is_active },
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  const handleDeleteAlert = async (publicId: string) => {
    try {
      await apiRequest(`/api/v1/alerts/saved-searches/${publicId}/`, {
        method: "DELETE",
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await apiRequest("/api/v1/notifications/read-all/", { method: "POST" });
      await loadNotifications();
    } catch {
      // Silencioso
    }
  };

  const handleMarkNotificationRead = async (publicId: string) => {
    try {
      await apiRequest(`/api/v1/notifications/${publicId}/read/`, { method: "POST" });
      await loadNotifications();
    } catch {
      // Silencioso
    }
  };

  const handleRevokeSession = async (sessionToken: string) => {
    try {
      await apiRequest(`/api/v1/auth/sessions/${encodeURIComponent(sessionToken)}/revoke/`, {
        method: "POST",
      });
      setProfileMsg("Sesión cerrada correctamente.");
      await loadSecurity();
    } catch {
      setProfileMsg("No se pudo cerrar esa sesión.");
    }
  };

  const handleRevokeOtherSessions = async () => {
    try {
      await apiRequest("/api/v1/auth/sessions/revoke-others/", { method: "POST" });
      setProfileMsg("Se han cerrado todas las demás sesiones activas.");
      await loadSecurity();
    } catch {
      setProfileMsg("No se pudieron cerrar las demás sesiones.");
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError("");
    try {
      await apiRequest("/api/v1/auth/account/delete/", {
        method: "POST",
        body: { password: deletePassword },
      });
      await logout();
      navigate("/");
    } catch (err) {
      setDeleteError(
        err instanceof ApiRequestError ? err.message : "No se pudo eliminar la cuenta."
      );
    }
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

  const handleDownloadAppointmentIcs = async (publicId: string) => {
    try {
      const res = await apiRequest<{ filename?: string; ics_content?: string }>(
        `/api/v1/appointments/mine/${publicId}/calendar-ics/`
      );
      if (res?.ics_content) {
        const blob = new Blob([res.ics_content], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = res.filename || "cita-vertice.ics";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch {
      // Silencioso
    }
  };

  const handleToggleFavorite = async (publicId: string) => {
    try {
      await apiRequest("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: publicId },
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  const otherActiveSessionsCount = sessions.filter((s) => !s.is_current).length;

  return (
    <div className="vm-container vm-page-shell">
      {reauthOpen && (
        <Suspense fallback={null}>
          <ReauthModal
            open={reauthOpen}
            onClose={() => setReauthOpen(false)}
            onVerified={() => {
              setReauthOpen(false);
              if (pendingSensitiveOp) {
                void pendingSensitiveOp().catch(() => {
                  setProfileMsg("No se pudo completar la operación solicitada.");
                });
              }
            }}
          />
        </Suspense>
      )}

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
                          setCategorySlug(val.category_slug === "motos" ? "motos" : "coches");
                          setBrandSlug(val.brand_slug || "porsche");
                          setModelName(val.model_name);
                          setTitle(`${val.brand_name} ${val.model_name} (${val.year})`);
                          setYear(String(val.year));
                          setMileageKm(String(val.mileage_km));
                          setPowerCv(String(val.power_cv));
                          setFuelType(val.fuel_type || "gasolina");
                          if (val.transmission) setTransmission(val.transmission);
                          setPriceEur(String(targetPrice));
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
                          const cat = item.category_slug === "motos" ? "motos" : "coches";
                          setCategorySlug(cat);
                          if (item.brand_slug) setBrandSlug(item.brand_slug);
                          setModelName(item.model_name || "");
                          setTitle(item.title || "");
                          setYear(String(item.year || 2024));
                          setMileageKm(String(item.mileage_km ?? 0));
                          setPowerCv(String(item.power_cv || 150));
                          if (item.fuel_type) setFuelType(item.fuel_type);
                          if (item.transmission) setTransmission(item.transmission);
                          if (item.province) setProvince(item.province);
                          if (item.city) setCity(item.city);
                          setPriceEur(String(item.price_eur || 25000));
                          setSubmitFeedback(null);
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
                            transition: "transform 280ms var(--ease-out)",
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
                                <img
                                  src={img.image_url}
                                  alt={img.alt_text || item.title}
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
        const minDescChars = config.sections.forms_workflows.listing_min_description_chars ?? 40;
        const selectedBrandLabel =
          categoryBrands.find((b) => b.slug === brandSlug)?.name || brandSlug.toUpperCase();
        const liveTitle =
          title.trim() ||
          `${selectedBrandLabel} ${modelName.trim() || "Modelo por indicar"}`.trim();
        const numericPrice = Number(priceEur);
        const numericYear = Number(year);
        const numericKm = Number(mileageKm);
        const numericCv = Number(powerCv);
        const readinessSteps = [
          { ok: Boolean(brandSlug), label: "Marca seleccionada" },
          { ok: modelName.trim().length >= 2, label: "Modelo especificado" },
          { ok: Number.isFinite(numericPrice) && numericPrice >= 500, label: "Precio definido" },
          { ok: Number.isFinite(numericYear) && numericYear >= 1980, label: "Año válido" },
          { ok: mileageKm.trim() !== "" && numericKm >= 0, label: "Kilometraje indicado" },
          { ok: Number.isFinite(numericCv) && numericCv >= 5, label: "Potencia (CV)" },
          { ok: province.trim().length >= 2 && city.trim().length >= 2, label: "Ubicación completa" },
          { ok: description.trim().length >= minDescChars, label: `Descripción (${minDescChars}+ car.)` },
        ];
        const completedCount = readinessSteps.filter((s) => s.ok).length;
        const readinessPct = Math.round((completedCount / readinessSteps.length) * 100);

        return (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
              gap: "24px",
              alignItems: "start",
            }}
          >
            <section className="vm-card" style={{ padding: "24px" }}>
              <h2 style={{ margin: "0 0 6px", fontSize: "1.28rem" }}>
                {isAdmin ? "Registrar vehículo en el catálogo" : "Solicitar publicación de vehículo"}
              </h2>
              <p style={{ margin: "0 0 18px", color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                {isAdmin
                  ? "Como administrador puedes publicar directamente o guardar en borrador interno."
                  : "Completa los datos de tu coche o motocicleta. Un administrador revisará y aprobará la solicitud antes de que sea visible en el catálogo."}
              </p>

              <form onSubmit={handlePublishRequest} style={{ display: "grid", gap: "14px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
              <div>
                <label htmlFor="pub-cat" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Tipo de vehículo
                </label>
                <select
                  id="pub-cat"
                  className="vm-select"
                  value={categorySlug}
                  onChange={(e) => handleCategoryChange(e.target.value as "coches" | "motos")}
                >
                  <option value="coches">Coche</option>
                  <option value="motos">Motocicleta</option>
                </select>
              </div>

              <div>
                <label htmlFor="pub-brand" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Marca
                </label>
                <select
                  id="pub-brand"
                  className="vm-select"
                  value={brandSlug}
                  onChange={(e) => setBrandSlug(e.target.value)}
                >
                  {categoryBrands.map((b) => (
                    <option key={b.slug} value={b.slug}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pub-model" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Modelo
                </label>
                <input
                  id="pub-model"
                  list={suggestedModels.length > 0 ? "vm-pub-models" : undefined}
                  required
                  className="vm-input"
                  placeholder={categorySlug === "coches" ? "Ej. 911 Carrera" : "Ej. Panigale V4"}
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                />
                {suggestedModels.length > 0 && (
                  <datalist id="vm-pub-models">
                    {suggestedModels.map((m) => (
                      <option key={m.slug || m.name} value={m.name} />
                    ))}
                  </datalist>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="pub-title" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Título del anuncio (opcional)
              </label>
              <input
                id="pub-title"
                className="vm-input"
                placeholder="Se generará automáticamente si lo dejas vacío"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="vm-mobile-pair-grid">
              <div>
                <label htmlFor="pub-price" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Precio (€)
                </label>
                <input
                  id="pub-price"
                  type="number"
                  min="500"
                  required
                  className="vm-input"
                  value={priceEur}
                  onChange={(e) => setPriceEur(e.target.value)}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost"
                    disabled={valuationLoading}
                    onClick={() => void handleEstimateValuation()}
                    style={{
                      minHeight: "32px",
                      padding: "4px 2px",
                      justifyContent: "flex-start",
                      textAlign: "left",
                      fontSize: "0.76rem",
                      color: "var(--vm-brand-accent)",
                    }}
                  >
                    {valuationLoading ? "Calculando..." : "Calcular horquilla orientativa"}
                  </button>

                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost"
                    aria-expanded={netProceedsOpen}
                    onClick={() => setNetProceedsOpen((prev) => !prev)}
                    style={{
                      minHeight: "32px",
                      padding: "4px 2px",
                      justifyContent: "flex-start",
                      textAlign: "left",
                      fontSize: "0.76rem",
                      color: "var(--vm-text-secondary)",
                    }}
                  >
                    {netProceedsOpen ? "Ocultar importe limpio" : "Calcular cuánto recibiré limpio"}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="pub-year" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Año
                </label>
                <input
                  id="pub-year"
                  type="number"
                  min="1980"
                  max="2027"
                  required
                  className="vm-input"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="pub-km" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Kilometraje (km)
                </label>
                <input
                  id="pub-km"
                  type="number"
                  min="0"
                  required
                  className="vm-input"
                  value={mileageKm}
                  onChange={(e) => setMileageKm(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="pub-cv" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Potencia (CV)
                </label>
                <input
                  id="pub-cv"
                  type="number"
                  min="5"
                  required
                  className="vm-input"
                  value={powerCv}
                  onChange={(e) => setPowerCv(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="pub-color" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Color exterior
              </label>
              <input
                id="pub-color"
                required
                className="vm-input"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
            </div>

            {netProceedsOpen && (
              <div
                className="vm-surface-enter"
                style={{
                  padding: "14px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-emerald)",
                  display: "grid",
                  gap: "12px",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--vm-text-primary)" }}>
                    Simulador de importe limpio y atractivo comercial (100 % servidor)
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                    Indica si tienes financiación pendiente o gastos previos opcionales para conocer cuánto percibirás neto.
                  </div>
                </div>

                <div className="vm-mobile-pair-grid">
                  <div>
                    <label
                      htmlFor="pub-loan-payoff"
                      style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                    >
                      Préstamo o reserva pendiente (€)
                    </label>
                    <input
                      id="pub-loan-payoff"
                      type="number"
                      min="0"
                      className="vm-input"
                      value={outstandingLoanEur}
                      onChange={(e) => setOutstandingLoanEur(e.target.value)}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pub-prep-cost"
                      style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                    >
                      Puesta a punto o ITV opcional (€)
                    </label>
                    <input
                      id="pub-prep-cost"
                      type="number"
                      min="0"
                      className="vm-input"
                      value={preSalePrepEur}
                      onChange={(e) => setPreSalePrepEur(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    disabled={netProceedsLoading}
                    onClick={async () => {
                      setNetProceedsLoading(true);
                      try {
                        const res = await apiRequest<NonNullable<typeof netProceedsResult>>(
                          "/api/v1/catalog/seller-net-proceeds/",
                          {
                            method: "POST",
                            body: {
                              asking_price_eur: Number(priceEur) || 0,
                              outstanding_loan_eur: Number(outstandingLoanEur) || 0,
                              pre_sale_prep_eur: Number(preSalePrepEur) || 0,
                              region: province || "Madrid",
                            },
                          }
                        );
                        if (res && typeof res.net_in_pocket_eur === "number") {
                          setNetProceedsResult(res);
                        }
                      } catch {
                        setNetProceedsResult(null);
                      } finally {
                        setNetProceedsLoading(false);
                      }
                    }}
                  >
                    {netProceedsLoading ? "Calculando..." : "Ver importe limpio en cuenta"}
                  </button>
                </div>

                {netProceedsResult && (
                  <div
                    data-testid="vm-seller-net-proceeds-panel"
                    className="vm-surface-enter"
                    style={{
                      padding: "12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "8px",
                    }}
                  >
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Importe limpio estimado
                        </div>
                        <div
                          className="vm-mono"
                          style={{
                            fontWeight: 700,
                            fontSize: "1.12rem",
                            color:
                              netProceedsResult.net_in_pocket_eur >= 0
                                ? "var(--vm-accent-ink)"
                                : "var(--vm-status-danger)",
                          }}
                        >
                          {formatPrice(netProceedsResult.net_in_pocket_eur)}
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Cuota visible comprador
                        </div>
                        <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem" }}>
                          {formatPrice(netProceedsResult.buyer_monthly_from_eur)}/mes
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Llave en mano comprador
                        </div>
                        <div className="vm-mono" style={{ fontWeight: 600, fontSize: "0.95rem" }}>
                          {formatPrice(netProceedsResult.buyer_turnkey_eur)}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                      {netProceedsResult.summary_es}
                    </div>
                  </div>
                )}
              </div>
            )}

            {valuationResult && (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div style={{ display: "grid", gap: "3px" }}>
                  <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "var(--vm-brand-accent)" }}>
                    Horquilla orientativa: {formatPrice(valuationResult.min_recommended_eur)} –{" "}
                    {formatPrice(valuationResult.max_recommended_eur)} · Recomendado:{" "}
                    {formatPrice(valuationResult.ideal_recommended_eur)}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                    {valuationResult.explanation_es}
                  </div>
                </div>
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary"
                  onClick={() => {
                    setPriceEur(String(valuationResult.ideal_recommended_eur));
                    if (!title.trim() && valuationResult.suggested_title) {
                      setTitle(valuationResult.suggested_title);
                    }
                  }}
                >
                  Aplicar precio recomendado
                </button>
              </div>
            )}

            <div className="vm-mobile-pair-grid">
              <div>
                <label htmlFor="pub-fuel" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Combustible
                </label>
                <select
                  id="pub-fuel"
                  className="vm-select"
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value)}
                >
                  {(config.sections.catalog_schema.allowed_fuel_types ?? []).map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pub-trans" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Transmisión
                </label>
                <select
                  id="pub-trans"
                  className="vm-select"
                  value={transmission}
                  onChange={(e) => setTransmission(e.target.value)}
                >
                  {(config.sections.catalog_schema.allowed_transmissions ?? []).map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pub-prov" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Provincia
                </label>
                <input
                  id="pub-prov"
                  required
                  className="vm-input"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="pub-city" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Localidad
                </label>
                <input
                  id="pub-city"
                  required
                  className="vm-input"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </div>

            {/* Atributos específicos de coche o moto */}
            {categorySlug === "coches" ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                <div>
                  <label htmlFor="pub-body" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Carrocería
                  </label>
                  <select
                    id="pub-body"
                    className="vm-select"
                    value={dynAttrs.carroceria}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, carroceria: e.target.value }))}
                  >
                    {["Berlina", "SUV", "Coupé", "Compacto", "Familiar", "Cabrio"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pub-dgt" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Distintivo DGT
                  </label>
                  <select
                    id="pub-dgt"
                    className="vm-select"
                    value={dynAttrs.etiqueta_dgt}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, etiqueta_dgt: e.target.value }))}
                  >
                    {["0 Emisiones", "ECO", "C", "B"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                <div>
                  <label htmlFor="pub-moto-type" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Segmento de motocicleta
                  </label>
                  <select
                    id="pub-moto-type"
                    className="vm-select"
                    value={dynAttrs.tipo_moto}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, tipo_moto: e.target.value }))}
                  >
                    {["Superbike / Sport", "Naked", "Trail / Adventure", "Touring", "Scooter GT"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pub-cc" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Cilindrada (cc)
                  </label>
                  <input
                    id="pub-cc"
                    type="number"
                    min="49"
                    className="vm-input"
                    value={dynAttrs.cilindrada_cc}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, cilindrada_cc: e.target.value }))}
                  />
                </div>

                <div>
                  <label htmlFor="pub-license" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Carnet requerido
                  </label>
                  <select
                    id="pub-license"
                    className="vm-select"
                    value={dynAttrs.carnet_requerido}
                    onChange={(e) => setDynAttrs((p) => ({ ...p, carnet_requerido: e.target.value }))}
                  >
                    {["A", "A2", "A1 / B"].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="pub-desc" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                Descripción detallada (historial de mantenimiento, equipamiento y estado)
              </label>
              <textarea
                id="pub-desc"
                required
                minLength={config.sections.forms_workflows.listing_min_description_chars ?? 40}
                rows={4}
                className="vm-textarea"
                placeholder="Describe el estado mecánico, revisiones realizadas, extras incluidos..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
              <div>
                <label htmlFor="pub-photo" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Fotografías del vehículo (opcional, puedes elegir varias)
                </label>
                <input
                  id="pub-photo"
                  type="file"
                  multiple
                  accept="image/*"
                  className="vm-input"
                  onChange={(e) => setPhotoFiles(Array.from(e.target.files ?? []))}
                />
              </div>

              {isAdmin && (
                <div>
                  <label htmlFor="pub-admin-status" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Estado inicial (solo Administrador)
                  </label>
                  <select
                    id="pub-admin-status"
                    className="vm-select"
                    value={adminInitialStatus}
                    onChange={(e) => setAdminInitialStatus(e.target.value as "published" | "draft")}
                  >
                    <option value="published">Publicar inmediatamente</option>
                    <option value="draft">Guardar en borrador</option>
                  </select>
                </div>
              )}
            </div>

            {submitFeedback && (
              <div
                role="status"
                style={{
                  fontSize: "0.88rem",
                  color: submitFeedback.ok ? "var(--vm-brand-accent)" : "var(--vm-status-danger)",
                }}
              >
                {submitFeedback.text}
              </div>
            )}

              <div>
                <button type="submit" className="vm-btn vm-btn-primary" disabled={submitting}>
                  {submitting
                    ? "Enviando..."
                    : isAdmin
                    ? "Guardar vehículo"
                    : "Enviar solicitud al administrador"}
                </button>
              </div>
            </form>
          </section>

          <aside
            data-testid="vm-publish-live-preview"
            aria-label="Vista previa en vivo de la tarjeta del anuncio"
            className="vm-card vm-surface-enter"
            style={{
              padding: "20px",
              position: "sticky",
              top: "128px",
              display: "grid",
              gap: "14px",
              borderColor: "var(--vm-border-emerald)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <div>
                <span
                  className="vm-mono"
                  style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--vm-brand-accent)" }}
                >
                  Vista previa en vivo
                </span>
                <h3 style={{ margin: "2px 0 0", fontSize: "1.02rem" }}>Así lucirá en el escaparate</h3>
              </div>
              <span className="vm-badge vm-mono">{readinessPct} % listo</span>
            </div>

            <div
              data-testid="vm-publish-readiness-bar"
              role="progressbar"
              aria-label="Grado de completitud del anuncio"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={readinessPct}
              className="vm-readiness-track"
            >
              <div
                className="vm-readiness-fill"
                style={{ transform: `scaleX(${readinessPct / 100})` }}
              />
            </div>

            <div
              className="vm-card"
              style={{
                overflow: "hidden",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div
                style={{
                  position: "relative",
                  aspectRatio: "16 / 10",
                  background: photoPreviewUrl
                    ? "#050907"
                    : "radial-gradient(circle at 30% 25%, rgba(16, 185, 129, 0.22), rgba(7, 13, 10, 0.96) 72%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                {photoPreviewUrl ? (
                  <img
                    src={photoPreviewUrl}
                    alt={`Vista previa de ${liveTitle}`}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <div style={{ textAlign: "center", padding: "16px", color: "var(--vm-text-secondary)", fontSize: "0.82rem" }}>
                    {photoFiles.length > 0
                      ? `${photoFiles.length} fotografía(s) lista(s)`
                      : "Añade fotografías reales para multiplicar el interés"}
                  </div>
                )}
                <span
                  className="vm-badge"
                  style={{
                    position: "absolute",
                    top: "10px",
                    left: "10px",
                    backgroundColor: "rgba(6, 11, 8, 0.86)",
                  }}
                >
                  {categorySlug === "motos" ? "Motocicleta" : "Coche"} · {year || "—"}
                </span>
              </div>

              <div style={{ padding: "14px 16px", display: "grid", gap: "8px" }}>
                <div style={{ fontWeight: 700, fontSize: "1.02rem", lineHeight: 1.3 }}>
                  {liveTitle}
                </div>
                <div
                  className="vm-mono"
                  style={{ fontSize: "1.22rem", fontWeight: 800, color: "var(--vm-brand-accent)" }}
                >
                  {Number.isFinite(numericPrice) && numericPrice > 0
                    ? formatPrice(numericPrice)
                    : "Precio pendiente"}
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "6px",
                    fontSize: "0.78rem",
                    color: "var(--vm-text-secondary)",
                  }}
                >
                  <span className="vm-badge">
                    {mileageKm.trim() !== "" && Number.isFinite(numericKm)
                      ? `${numericKm.toLocaleString("es-ES")} km`
                      : "— km"}
                  </span>
                  <span className="vm-badge">
                    {Number.isFinite(numericCv) && numericCv > 0 ? `${numericCv} CV` : "— CV"}
                  </span>
                  <span className="vm-badge">
                    {city.trim() || province.trim()
                      ? `${city.trim() || province.trim()}`
                      : "Ubicación pendiente"}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "6px", fontSize: "0.78rem" }}>
              {readinessSteps.map((step) => (
                <div
                  key={step.label}
                  style={{
                    color: step.ok ? "var(--vm-brand-accent)" : "var(--vm-text-muted)",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                  }}
                >
                  <span aria-hidden="true">{step.ok ? "✓" : "○"}</span>
                  <span>{step.label}</span>
                </div>
              ))}
            </div>
          </aside>
        </div>
        );
      })()}

      {/* Pestaña 3: Vehículos guardados y alertas de búsqueda */}
      {activeTab === "favorites" && (
        <div style={{ display: "grid", gap: "20px" }}>
          <section>
            {loadingTab ? (
              <div className="vm-skeleton" style={{ height: "200px" }} />
            ) : favorites.length === 0 ? (
              <div className="vm-card" style={{ padding: "28px", textAlign: "center" }}>
                <p style={{ margin: "0 auto 14px", color: "var(--vm-text-secondary)" }}>
                  Aún no tienes vehículos guardados.
                </p>
                <Link to="/catalogo" className="vm-btn vm-btn-secondary">
                  Explorar catálogo
                </Link>
              </div>
            ) : (
              <div style={{ display: "grid", gap: "14px" }}>
                {favoritesPortfolio && (
                  <div
                    data-testid="vm-favorites-portfolio-summary"
                    className="vm-card"
                    style={{
                      padding: "16px 18px",
                      display: "grid",
                      gap: "12px",
                      borderColor: "var(--vm-border-emerald)",
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                          Resumen de tu selección guardada
                        </strong>
                        <span style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                          {favoritesPortfolio.headline_es}
                        </span>
                      </div>

                      {favoritesPortfolio.price_drops_count > 0 && (
                        <span className="vm-badge vm-badge-accent" style={{ fontSize: "0.76rem" }}>
                          Hasta −{formatPrice(favoritesPortfolio.max_price_drop_eur)} en rebajas
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div
                        style={{
                          padding: "8px 12px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                        }}
                      >
                        <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Desde contado
                        </span>
                        <strong className="vm-mono" style={{ fontSize: "0.96rem", color: "var(--vm-brand-accent)" }}>
                          {formatPrice(favoritesPortfolio.min_price_eur)}
                        </strong>
                      </div>

                      <div
                        style={{
                          padding: "8px 12px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                        }}
                      >
                        <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Cuota mínima
                        </span>
                        <strong className="vm-mono" style={{ fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                          {formatPrice(favoritesPortfolio.min_monthly_from_eur)}/mes
                        </strong>
                      </div>

                      <div
                        style={{
                          padding: "8px 12px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                        }}
                      >
                        <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          Etiqueta ECO / 0
                        </span>
                        <strong className="vm-mono" style={{ fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                          {favoritesPortfolio.eco_zero_count} de {favoritesPortfolio.saved_count}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    {(favoritesPortfolio?.price_drops_count ?? 0) > 0 && (
                      <button
                        type="button"
                        data-testid="btn-filter-favorites-price-drop"
                        aria-pressed={favoritesOnlyDrops}
                        className={`vm-btn vm-btn-sm ${
                          favoritesOnlyDrops ? "vm-btn-primary" : "vm-btn-secondary"
                        }`}
                        onClick={() => setFavoritesOnlyDrops((prev) => !prev)}
                      >
                        Con rebaja reciente ({favoritesPortfolio?.price_drops_count})
                      </button>
                    )}
                    {isFeatureEnabled("vehicle_comparison") && favorites.length >= 2 && (
                      <span style={{ fontSize: "0.88rem", color: "var(--vm-text-secondary)" }}>
                        Tienes {favorites.length} vehículos guardados listos para analizar frente a frente.
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <button
                      type="button"
                      data-testid="btn-export-favorites-txt"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={handleExportFavoritesTxt}
                    >
                      <Download size={15} aria-hidden="true" />
                      <span>Exportar selección (.txt)</span>
                    </button>

                    {isFeatureEnabled("vehicle_comparison") && favorites.length >= 2 && (
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={() => {
                          clearCompare();
                          favorites.slice(0, 3).forEach((item) => addToCompare(item));
                          openCompareModal();
                        }}
                      >
                        <Scale size={15} aria-hidden="true" />
                        <span>Comparar guardados ({Math.min(favorites.length, 3)})</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="vm-catalog-grid">
                  {(favoritesOnlyDrops
                    ? favorites.filter((veh) => veh.has_recent_price_drop)
                    : favorites
                  ).map((veh) => (
                    <VehicleCard
                      key={veh.public_id}
                      vehicle={veh}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>

          {isFeatureEnabled("saved_search_alerts") && savedAlerts.length > 0 && (
            <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
              <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Alertas de búsqueda guardadas</h2>
              <div style={{ display: "grid", gap: "10px" }}>
                {savedAlerts.map((alert) => (
                  <div
                    key={alert.public_id}
                    style={{
                      padding: "14px 16px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                        <strong style={{ fontSize: "0.95rem" }}>{alert.name}</strong>
                        <span
                          className={`vm-badge ${alert.is_active ? "vm-badge-accent" : ""}`}
                          style={{ fontSize: "0.75rem" }}
                        >
                          {alert.is_active ? "Activa" : "Pausada"}
                        </span>
                        <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                          {alert.live_matches_count} disponibles
                        </span>
                      </div>
                      <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                        {alert.criteria_summary_es}
                      </div>
                      {alert.best_match && (
                        <div style={{ marginTop: "6px" }}>
                          <Link
                            to={`/vehiculo/${alert.best_match.slug}`}
                            data-testid="vm-saved-alert-best-match"
                            style={{
                              display: "inline-flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              gap: "6px",
                              fontSize: "0.8rem",
                              color: "var(--vm-brand-accent)",
                              fontWeight: 600,
                              textDecoration: "none",
                            }}
                          >
                            <span>Mejor unidad actual: {alert.best_match.title}</span>
                            <span className="vm-mono">· {formatPrice(alert.best_match.price_eur)}</span>
                          </Link>
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                      <Link
                        to={alert.catalog_url || "/catalogo"}
                        className="vm-btn vm-btn-secondary"
                        style={{ minHeight: "36px", padding: "4px 12px", fontSize: "0.8rem" }}
                      >
                        Ver resultados
                      </Link>
                      <button
                        type="button"
                        className="vm-btn vm-btn-ghost"
                        style={{ minHeight: "36px", padding: "4px 10px", fontSize: "0.8rem" }}
                        onClick={() => void handleToggleAlertActive(alert)}
                      >
                        {alert.is_active ? "Pausar" : "Activar"}
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar alerta ${alert.name}`}
                        className="vm-btn vm-btn-ghost"
                        style={{
                          minHeight: "36px",
                          padding: "4px 10px",
                          fontSize: "0.8rem",
                          color: "var(--vm-status-danger)",
                        }}
                        onClick={() => void handleDeleteAlert(alert.public_id)}
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Pestaña 4: Bandeja de consultas, citas y avisos */}
      {activeTab === "inquiries" && (() => {
        const inquiryListingSlug = (searchParams.get("listing") ?? "").trim();
        const byVehicle = <T extends { listing_slug?: string }>(arr: T[]) =>
          inquiryListingSlug ? arr.filter((row) => row.listing_slug === inquiryListingSlug) : arr;

        const scopedReceivedAppointments = byVehicle(receivedAppointments);
        const scopedReceivedInquiries = byVehicle(receivedInquiries);
        const scopedMyAppointments = byVehicle(myAppointments);
        const scopedSentInquiries = byVehicle(sentInquiries);

        const matchedListingTitle =
          scopedReceivedInquiries[0]?.listing_title ??
          scopedReceivedAppointments[0]?.listing_title ??
          scopedSentInquiries[0]?.listing_title ??
          scopedMyAppointments[0]?.listing_title ??
          myListings.find((l) => l.slug === inquiryListingSlug)?.title ??
          inquiryListingSlug;

        const showApptSections =
          inquiriesViewFilter === "all" ||
          inquiriesViewFilter === "pending" ||
          inquiriesViewFilter === "appointments";
        const showInquirySections =
          inquiriesViewFilter === "all" ||
          inquiriesViewFilter === "pending" ||
          inquiriesViewFilter === "inquiries";

        const filteredReceivedAppointments = showApptSections
          ? inquiriesViewFilter === "pending"
            ? scopedReceivedAppointments.filter((a) => a.status === "pending")
            : scopedReceivedAppointments
          : [];
        const filteredReceivedInquiries = showInquirySections
          ? inquiriesViewFilter === "pending"
            ? scopedReceivedInquiries.filter((i) => !i.reply_message)
            : scopedReceivedInquiries
          : [];
        const filteredMyAppointments = showApptSections
          ? inquiriesViewFilter === "pending"
            ? scopedMyAppointments.filter((a) => a.status === "pending")
            : scopedMyAppointments
          : [];
        const filteredSentInquiries = showInquirySections
          ? inquiriesViewFilter === "pending"
            ? scopedSentInquiries.filter((i) => !i.reply_message)
            : scopedSentInquiries
          : [];

        const hasExecutiveSummary = Boolean(
          sellerInqSummary ||
            buyerInqSummary ||
            sellerApptSummary ||
            buyerApptSummary ||
            receivedInquiries.length > 0 ||
            sentInquiries.length > 0 ||
            myAppointments.length > 0 ||
            receivedAppointments.length > 0
        );

        return (
        <div style={{ display: "grid", gap: "20px" }}>
          {inquiryListingSlug && (
            <div
              data-testid="seller-inquiry-vehicle-filter-banner"
              className="vm-card"
              style={{
                padding: "12px 16px",
                borderColor: "var(--vm-border-emerald)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              <span style={{ fontSize: "0.88rem" }}>
                Mostrando gestiones del vehículo:{" "}
                <strong style={{ color: "var(--vm-brand-accent)" }}>{matchedListingTitle}</strong>
              </span>
              <button
                type="button"
                data-testid="btn-clear-inquiry-vehicle-filter"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => {
                  setInquiriesViewFilter("all");
                  setSearchParams({ tab: "inquiries" });
                }}
              >
                Ver todos los vehículos
              </button>
            </div>
          )}
          {hasExecutiveSummary && (
            <section
              data-testid="vm-inquiries-executive-strip"
              className="vm-card vm-surface-enter"
              style={{
                padding: "18px 20px",
                borderColor: "var(--vm-border-emerald)",
                display: "grid",
                gap: "14px",
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <MessageSquare
                    size={17}
                    aria-hidden="true"
                    style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }}
                  />
                  <h2 style={{ margin: 0, fontSize: "1.08rem" }}>
                    Resumen de gestiones y agenda
                  </h2>
                </div>
                {sellerInqSummary?.status_label_es && (
                  <span className="vm-badge vm-badge-accent" style={{ fontSize: "0.75rem" }}>
                    {sellerInqSummary.status_label_es}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 155px), 1fr))",
                  gap: "10px",
                  minWidth: 0,
                }}
              >
                {sellerInqSummary && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}>
                      Tasa de respuesta
                    </span>
                    <strong className="vm-mono" style={{ fontSize: "1rem", color: "var(--vm-brand-accent)" }}>
                      {sellerInqSummary.response_rate_pct} %
                    </strong>
                    {typeof sellerInqSummary.avg_response_minutes === "number" && (
                      <span
                        className="vm-mono"
                        style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}
                      >
                        Media: {sellerInqSummary.avg_response_minutes} min
                      </span>
                    )}
                  </div>
                )}

                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}>
                    Citas activas
                  </span>
                  <strong className="vm-mono" style={{ fontSize: "1rem", color: "var(--vm-text-primary)" }}>
                    {(buyerApptSummary?.confirmed_count ?? 0) + (sellerApptSummary?.confirmed_count ?? 0)} confirmadas
                  </strong>
                  <span
                    className="vm-mono"
                    style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}
                  >
                    {(buyerApptSummary?.pending_count ?? 0) + (sellerApptSummary?.pending_count ?? 0)} pendientes
                  </span>
                </div>

                {buyerInqSummary && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}>
                      Seguimiento comprador
                    </span>
                    <strong className="vm-mono" style={{ fontSize: "1rem", color: "var(--vm-text-primary)" }}>
                      {buyerInqSummary.answered_count} respondidas
                    </strong>
                    <span
                      className="vm-mono"
                      style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-primary)" }}
                    >
                      {buyerInqSummary.awaiting_reply_count} en espera
                    </span>
                  </div>
                )}
              </div>

              <div
                role="group"
                aria-label="Filtrar bandeja de consultas y citas"
                className="vm-pill-rail"
                style={{ minWidth: 0 }}
              >
                {(
                  [
                    { id: "all", label: "Todas las gestiones" },
                    { id: "pending", label: "Pendientes de acción" },
                    { id: "appointments", label: "Solo citas" },
                    { id: "inquiries", label: "Solo consultas" },
                  ] as const
                ).map((pill) => {
                  const active = inquiriesViewFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setInquiriesViewFilter(pill.id)}
                      className={`vm-segment-pill${active ? " is-active" : ""}`}
                      style={{ fontSize: "0.78rem", padding: "5px 12px", flexShrink: 0 }}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          {isFeatureEnabled("notifications_center") && notifications.length > 0 && (
            <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Avisos recientes</h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary"
                    style={{ minHeight: "36px", padding: "4px 12px", fontSize: "0.8rem" }}
                    onClick={() => void handleMarkAllNotificationsRead()}
                  >
                    Marcar todos como leídos
                  </button>
                )}
              </div>

              <div style={{ display: "grid", gap: "10px" }}>
                {notifications.map((notif) => (
                  <div
                    key={notif.public_id}
                    style={{
                      padding: "12px 16px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: `1px solid ${notif.is_read ? "var(--vm-border-subtle)" : "var(--vm-border-emerald)"}`,
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: notif.is_read ? 600 : 700, fontSize: "0.92rem" }}>
                        {notif.title}
                      </div>
                      <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                        {notif.body}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      {notif.action_url && (
                        <Link
                          to={notif.action_url}
                          onClick={() => {
                            if (!notif.is_read) {
                              void handleMarkNotificationRead(notif.public_id);
                            }
                          }}
                          className="vm-btn vm-btn-secondary"
                          style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
                        >
                          Abrir
                        </Link>
                      )}
                      {!notif.is_read && (
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
                          onClick={() => void handleMarkNotificationRead(notif.public_id)}
                        >
                          Marcar leído
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {(filteredReceivedInquiries.length > 0 || filteredReceivedAppointments.length > 0) && (
            <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
              <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Consultas y citas recibidas en mis anuncios</h2>

              {filteredReceivedAppointments.map((appt) => (
                <div
                  key={appt.public_id}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{appt.listing_title}</div>
                    <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                      {appt.requester_name} ({appt.requester_email}) ·{" "}
                      {APPOINTMENT_KIND_LABELS[appt.appointment_kind] ?? appt.appointment_kind} ·{" "}
                      {formatDateTimeEs(appt.scheduled_for)}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {appt.status !== "cancelled" && (
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary"
                        onClick={() => void handleDownloadAppointmentIcs(appt.public_id)}
                      >
                        <Calendar size={14} aria-hidden="true" />
                        <span>Añadir al calendario (.ics)</span>
                      </button>
                    )}
                    {appt.status === "pending" && (
                      <>
                        <button
                          type="button"
                          className="vm-btn vm-btn-primary"
                          onClick={() => void handleUpdateSellerAppointment(appt.public_id, "confirmed")}
                        >
                          Confirmar cita
                        </button>
                        <button
                          type="button"
                          className="vm-btn vm-btn-ghost"
                          onClick={() => void handleUpdateSellerAppointment(appt.public_id, "cancelled")}
                        >
                          Rechazar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}

              {filteredReceivedInquiries.map((inq) => (
                <div
                  key={inq.id}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                    display: "grid",
                    gap: "8px",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {inq.listing_title} · De: {inq.sender_name} ({inq.sender_email})
                    </div>
                    <div style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                      {inq.message}
                    </div>
                  </div>
                  {inq.reply_message ? (
                    <div style={{ fontSize: "0.84rem", color: "var(--vm-brand-accent)" }}>
                      Respondida: {inq.reply_message}
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: "8px", minWidth: 0 }}>
                      <div
                        role="group"
                        aria-label={`Respuestas rápidas sugeridas para ${inq.sender_name}`}
                        className="vm-pill-rail"
                        style={{ gap: "6px" }}
                      >
                        {(
                          [
                            { intent: "schedule_visit", label: "Invitar a visita" },
                            { intent: "counteroffer", label: "Proponer contraoferta" },
                            { intent: "provide_details", label: "Confirmar estado" },
                            { intent: "accept", label: "Aceptar condiciones" },
                          ] as const
                        ).map((opt) => {
                          const busy = smartReplyLoadingKey === `${inq.id}:${opt.intent}`;
                          return (
                            <button
                              key={opt.intent}
                              type="button"
                              disabled={Boolean(smartReplyLoadingKey)}
                              onClick={() => void handleComposeSmartReply(inq.id, opt.intent)}
                              className="vm-segment-pill"
                              style={{ fontSize: "0.76rem", padding: "5px 10px" }}
                            >
                              {busy ? "Redactando..." : opt.label}
                            </button>
                          );
                        })}
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        <input
                          className="vm-input"
                          aria-label={`Responder a ${inq.sender_name}`}
                          placeholder="Escribe tu respuesta..."
                          value={replyDrafts[inq.id] ?? ""}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [inq.id]: e.target.value }))
                          }
                          style={{ flex: 1, minWidth: "220px" }}
                        />
                        <button
                          type="button"
                          className="vm-btn vm-btn-primary"
                          onClick={() => void handleReplyInquiry(inq.id)}
                        >
                          Enviar respuesta
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {showApptSections && (
          <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Mis citas programadas</h2>
            {loadingTab ? (
              <div className="vm-skeleton" style={{ height: "110px" }} />
            ) : filteredMyAppointments.length === 0 ? (
              <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                No tienes citas programadas actualmente. Puedes reservar una desde la ficha de cualquier vehículo publicado.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "10px" }}>
                {filteredMyAppointments.map((appt) => {
                  const st = APPOINTMENT_STATUS_LABELS[appt.status] ?? {
                    label: appt.status,
                    color: "var(--vm-text-secondary)",
                  };
                  return (
                    <div
                      key={appt.public_id}
                      style={{
                        padding: "14px 16px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                          <Link
                            to={`/vehiculo/${appt.listing_slug}`}
                            style={{ fontWeight: 700, color: "var(--vm-text-primary)" }}
                          >
                            {appt.listing_title}
                          </Link>
                          <span style={{ fontSize: "0.78rem", fontWeight: 700, color: st.color }}>
                            {st.label}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                          {APPOINTMENT_KIND_LABELS[appt.appointment_kind] ?? appt.appointment_kind} ·{" "}
                          {formatDateTimeEs(appt.scheduled_for)}
                        </div>
                        {appt.seller_response && (
                          <div style={{ fontSize: "0.84rem", color: "var(--vm-text-primary)", marginTop: "4px" }}>
                            Nota: {appt.seller_response}
                          </div>
                        )}
                      </div>

                      {appt.status !== "cancelled" && appt.status !== "completed" && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                          <button
                            type="button"
                            className="vm-btn vm-btn-secondary"
                            onClick={() => void handleDownloadAppointmentIcs(appt.public_id)}
                          >
                            <Calendar size={14} aria-hidden="true" />
                            <span>Añadir al calendario (.ics)</span>
                          </button>
                          <button
                            type="button"
                            className="vm-btn vm-btn-ghost"
                            onClick={() => void handleCancelMyAppointment(appt.public_id)}
                          >
                            Cancelar cita
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          )}

          {showInquirySections && (
          <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Consultas enviadas</h2>
            {loadingTab ? (
              <div className="vm-skeleton" style={{ height: "110px" }} />
            ) : filteredSentInquiries.length === 0 ? (
              <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                Aún no has enviado consultas sobre vehículos del catálogo.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "10px" }}>
                {filteredSentInquiries.map((inq) => (
                  <div
                    key={inq.id}
                    style={{
                      padding: "14px 16px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      display: "grid",
                      gap: "6px",
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <Link
                        to={`/vehiculo/${inq.listing_slug}`}
                        style={{ fontWeight: 700, color: "var(--vm-text-primary)" }}
                      >
                        {inq.listing_title}
                      </Link>
                      <span
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          color: inq.reply_message ? "var(--vm-brand-accent)" : "var(--vm-text-secondary)",
                        }}
                      >
                        {inq.status_label ?? (inq.reply_message ? "Respondida" : "Pendiente de respuesta")}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                      <strong>{inq.topic}:</strong> {inq.message}
                    </div>
                    {inq.reply_message && (
                      <div
                        style={{
                          marginTop: "4px",
                          padding: "10px 12px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-surface)",
                          border: "1px solid var(--vm-border-subtle)",
                          fontSize: "0.86rem",
                          color: "var(--vm-text-primary)",
                        }}
                      >
                        <strong>Respuesta:</strong> {inq.reply_message}
                      </div>
                    )}
                    {inq.listing_slug && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                        <Link
                          to={`/vehiculo/${inq.listing_slug}?calc=appointment`}
                          data-testid="btn-book-from-inquiry"
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.8rem" }}
                        >
                          <Calendar size={14} aria-hidden="true" />
                          <span>Solicitar visita</span>
                        </Link>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
          )}
        </div>
        );
      })()}

      {/* Pestaña 5: Perfil, sesiones y portabilidad RGPD */}
      {activeTab === "profile" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
            gap: "20px",
            alignItems: "start",
          }}
        >
          <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "16px" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Datos personales</h2>
            <form onSubmit={handleSaveProfile} style={{ display: "grid", gap: "12px" }}>
              <div>
                <label htmlFor="prf-name" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Nombre completo
                </label>
                <input
                  id="prf-name"
                  className="vm-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="prf-phone" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Teléfono
                </label>
                <input
                  id="prf-phone"
                  className="vm-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="prf-city" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Ciudad
                </label>
                <input
                  id="prf-city"
                  className="vm-input"
                  value={userCity}
                  onChange={(e) => setUserCity(e.target.value)}
                />
              </div>

              {profileMsg && (
                <div role="status" style={{ fontSize: "0.85rem", color: "var(--vm-brand-accent)" }}>
                  {profileMsg}
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button type="submit" className="vm-btn vm-btn-primary">
                  Guardar perfil
                </button>
                <button type="button" className="vm-btn vm-btn-secondary" onClick={handleDownloadGdpr}>
                  <Download size={15} aria-hidden="true" />
                  <span>Descargar mis datos (RGPD)</span>
                </button>
              </div>
            </form>

            <div style={{ paddingTop: "12px", borderTop: "1px solid var(--vm-border-subtle)" }}>
              {!deleteAccountOpen ? (
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost"
                  onClick={() => setDeleteAccountOpen(true)}
                  style={{ color: "var(--vm-status-danger)", paddingLeft: 0, fontSize: "0.82rem" }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Solicitar baja y anonimización de cuenta</span>
                </button>
              ) : (
                <form onSubmit={handleDeleteAccount} style={{ display: "grid", gap: "10px" }}>
                  <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                    Esta acción retirará tus anuncios activos, revocará tus sesiones y anonimizará tus datos personales de forma irreversible.
                  </p>
                  <div>
                    <label htmlFor="del-acc-pwd" style={{ display: "block", fontSize: "0.78rem", marginBottom: "4px" }}>
                      Confirma tu contraseña actual
                    </label>
                    <input
                      id="del-acc-pwd"
                      type="password"
                      required
                      className="vm-input"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                    />
                  </div>
                  {deleteError && (
                    <div role="alert" style={{ fontSize: "0.82rem", color: "var(--vm-status-danger)" }}>
                      {deleteError}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="submit"
                      className="vm-btn vm-btn-secondary"
                      style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                    >
                      Confirmar eliminación definitiva
                    </button>
                    <button
                      type="button"
                      className="vm-btn vm-btn-ghost"
                      onClick={() => {
                        setDeleteAccountOpen(false);
                        setDeletePassword("");
                        setDeleteError("");
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </div>
          </section>

          <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Lock size={18} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
              <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Cambiar contraseña</h2>
            </div>
            <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
              Al actualizar tu contraseña se mantiene activa esta sesión y se cierran de inmediato el resto de dispositivos abiertos por seguridad.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPwdSaving(true);
                setPwdFeedback(null);
                try {
                  const res = await apiRequest<{
                    updated: boolean;
                    revoked_other_sessions: number;
                    csrfToken?: string;
                  }>("/api/v1/auth/password/change/", {
                    method: "POST",
                    body: {
                      current_password: currentPassword,
                      new_password: newPassword,
                    },
                  });
                  if (res.csrfToken) {
                    setCsrfToken(res.csrfToken);
                  }
                  setCurrentPassword("");
                  setNewPassword("");
                  const extra = res.revoked_other_sessions || 0;
                  setPwdFeedback({
                    ok: true,
                    text:
                      extra > 0
                        ? `Contraseña actualizada correctamente (${extra} sesiones adicionales cerradas).`
                        : "Contraseña actualizada correctamente.",
                  });
                  await refreshSession();
                } catch (err) {
                  setPwdFeedback({
                    ok: false,
                    text:
                      err instanceof ApiRequestError
                        ? err.message
                        : "No se pudo actualizar la contraseña.",
                  });
                } finally {
                  setPwdSaving(false);
                }
              }}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div>
                <label htmlFor="pwd-current" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                  Contraseña actual
                </label>
                <input
                  id="pwd-current"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="vm-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="pwd-new" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                  Nueva contraseña (mínimo 10 caracteres)
                </label>
                <input
                  id="pwd-new"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  className="vm-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div>
                <button
                  type="submit"
                  className="vm-btn vm-btn-primary"
                  disabled={pwdSaving}
                  style={{ width: "100%" }}
                >
                  {pwdSaving ? "Actualizando..." : "Actualizar contraseña"}
                </button>
              </div>
            </form>

            {pwdFeedback && (
              <div
                role={pwdFeedback.ok ? "status" : "alert"}
                className={`vm-alert ${pwdFeedback.ok ? "vm-alert-success" : "vm-alert-error"}`}
              >
                {pwdFeedback.text}
              </div>
            )}
          </section>

          <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Sesiones activas</h2>
              {otherActiveSessionsCount > 0 && (
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost"
                  onClick={handleRevokeOtherSessions}
                  style={{ fontSize: "0.8rem" }}
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>Cerrar demás sesiones</span>
                </button>
              )}
            </div>

            <div style={{ display: "grid", gap: "10px" }}>
              {sessions.length === 0 ? (
                <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.88rem" }}>
                  Sesión actual protegida mediante cookies HttpOnly.
                </p>
              ) : (
                sessions.map((s) => {
                  const deviceLabel = s.device_summary_es || s.user_agent || "Navegador web";
                  return (
                    <div
                      key={s.session_token}
                      style={{
                        padding: "12px 14px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                        fontSize: "0.84rem",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {deviceLabel}
                          {s.is_current ? " (sesión actual)" : ""}
                        </div>
                        {s.last_seen_at && (
                          <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginTop: "2px" }}>
                            Última actividad: {formatDateTimeEs(s.last_seen_at)}
                          </div>
                        )}
                      </div>

                      {!s.is_current && (
                        <button
                          type="button"
                          aria-label={`Cerrar sesión en ${deviceLabel}`}
                          className="vm-btn vm-btn-secondary"
                          onClick={() => void handleRevokeSession(s.session_token)}
                          style={{ minHeight: "38px", padding: "4px 12px", fontSize: "0.78rem" }}
                        >
                          Cerrar sesión
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {user.mfa_enabled && (
              <div
                style={{
                  marginTop: "6px",
                  paddingTop: "14px",
                  borderTop: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "10px",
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
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                      Códigos MFA de respaldo
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                      {backupCodesRemaining !== null
                        ? `${backupCodesRemaining} disponibles para acceso de emergencia`
                        : "Códigos de un solo uso para recuperar el acceso"}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary"
                    style={{ minHeight: "38px", padding: "4px 12px", fontSize: "0.8rem" }}
                    onClick={() => void handleRegenerateBackupCodes()}
                  >
                    Regenerar códigos de respaldo
                  </button>
                </div>

                {generatedBackupCodes.length > 0 && (
                  <div style={{ display: "grid", gap: "8px" }}>
                    <div
                      style={{
                        padding: "12px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-emerald)",
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))",
                        gap: "8px",
                      }}
                    >
                      {generatedBackupCodes.map((code) => (
                        <code
                          key={code}
                          className="vm-mono"
                          style={{
                            fontSize: "0.84rem",
                            fontWeight: 700,
                            color: "var(--vm-accent-ink)",
                            textAlign: "center",
                            padding: "4px 6px",
                            backgroundColor: "var(--vm-bg-surface)",
                            borderRadius: "var(--vm-radius-sm)",
                          }}
                        >
                          {code}
                        </code>
                      ))}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={async () => {
                          try {
                            await navigator.clipboard?.writeText(generatedBackupCodes.join("\n"));
                            setBackupCopied(true);
                            window.setTimeout(() => setBackupCopied(false), 2200);
                          } catch {
                            setBackupCopied(true);
                          }
                        }}
                      >
                        {backupCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                        <span>{backupCopied ? "Códigos copiados" : "Copiar códigos"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
      </div>
    </div>
  );
};
