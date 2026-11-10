import React, { Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  FileText,
  Flag,
  Heart,
  MapPin,
  Scale,
  Share2,
  Trash2,
  TrendingDown,
  X,
  Check,
} from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";
import { VehicleCard } from "../components/VehicleCard";
import type { VehicleListing } from "../types/domain";

const FinancingSimulator = React.lazy(() =>
  import("../components/FinancingSimulator").then((m) => ({
    default: m.FinancingSimulator,
  }))
);

const prefetchFinancingChunk = () => {
  void import("../components/FinancingSimulator");
};

const TransferCostCalculator = React.lazy(() =>
  import("../components/TransferCostCalculator").then((m) => ({
    default: m.TransferCostCalculator,
  }))
);

const prefetchTransferCostChunk = () => {
  void import("../components/TransferCostCalculator");
};

type CalcToolTab = "none" | "financing" | "transfer" | "appointment" | "inspection" | "summary";

function resolveCalcTabFromSearch(search: string): CalcToolTab {
  const raw = new URLSearchParams(search).get("calc");
  if (
    raw === "financing" ||
    raw === "transfer" ||
    raw === "appointment" ||
    raw === "inspection" ||
    raw === "summary"
  ) {
    return raw;
  }
  return "none";
}

const FUEL_LABELS: Record<string, string> = {
  gasolina: "Gasolina",
  diesel: "Diésel",
  hibrido: "Híbrido",
  electrico: "100% Eléctrico",
};

const TRANSMISSION_LABELS: Record<string, string> = {
  automatico: "Automático",
  manual: "Manual",
};

const DYNAMIC_ATTR_FALLBACK_ES: Record<string, { label: string; unit?: string }> = {
  version: { label: "Versión" },
  carroceria: { label: "Carrocería" },
  etiqueta_dgt: { label: "Distintivo ambiental DGT" },
  traccion: { label: "Tracción" },
  puertas: { label: "Puertas" },
  estado_vehiculo: { label: "Estado" },
  consumo_wltp: { label: "Consumo homologado WLTP" },
  equipamiento: { label: "Equipamiento destacado" },
  tipo_moto: { label: "Segmento de motocicleta" },
  cilindrada_cc: { label: "Cilindrada", unit: "cc" },
  carnet_requerido: { label: "Carnet requerido" },
  peso_kg: { label: "Peso en orden de marcha", unit: "kg" },
};

interface AvailableSlotItem {
  datetime_local: string;
  label_es: string;
}

interface InspectionGuideData {
  vehicle_slug: string;
  vehicle_title: string;
  powertrain_summary_es: string;
  inspection_points: {
    area: string;
    what_to_look_for_es: string;
    why_it_matters_es: string;
  }[];
  suggested_questions_es: string[];
}

interface SummarySheetData {
  filename: string;
  vehicle_title: string;
  plain_text_summary_es: string;
  highlights?: {
    price_eur: number;
    total_key_in_hand_eur: number;
    monthly_from_eur: number;
    annual_tco_eur: number;
    dgt_label: string;
  };
}

export const VehicleDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { config, metadata, formatPrice, formatMileage, isFeatureEnabled, uiLabel } = usePlatform();
  const { user } = useAuth();
  const {
    compared: comparedItems,
    toggleCompare,
    addToCompare,
    clearCompare,
    isCompared,
    openCompareModal,
  } = useCompare();
  const navigate = useNavigate();
  const location = useLocation();

  const [vehicle, setVehicle] = useState<VehicleListing | null>(null);
  const [similarVehicles, setSimilarVehicles] = useState<VehicleListing[]>([]);
  const [activeImage, setActiveImage] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [calcTab, setCalcTab] = useState<CalcToolTab>(() =>
    resolveCalcTabFromSearch(location.search)
  );
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [priceDropAlertActive, setPriceDropAlertActive] = useState(false);
  const [priceDropAlertSaving, setPriceDropAlertSaving] = useState(false);
  const [inspectionGuide, setInspectionGuide] = useState<InspectionGuideData | null>(null);
  const [inspectionLoading, setInspectionLoading] = useState(false);
  const [inspectionChecks, setInspectionChecks] = useState<
    Record<string, "ok" | "attention" | "pending">
  >({});
  interface InspectionScorecardVerdict {
    checked_count: number;
    total_points: number;
    attention_count: number;
    completion_pct: number;
    readiness_score_pct: number;
    verdict_level: string;
    verdict_title_es: string;
    recommended_next_step_es: string;
    followup_message_es: string;
  }
  const [inspectionVerdict, setInspectionVerdict] = useState<InspectionScorecardVerdict | null>(
    null
  );
  const [inspectionVerdictLoading, setInspectionVerdictLoading] = useState(false);
  const [summarySheet, setSummarySheet] = useState<SummarySheetData | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);

  // Formulario de consulta directa
  const [senderName, setSenderName] = useState(user?.full_name ?? "");
  const [senderEmail, setSenderEmail] = useState(user?.email ?? "");
  const [senderPhone, setSenderPhone] = useState(user?.phone ?? "");
  const [topic, setTopic] = useState(
    config.sections.forms_workflows.contact_topics[0] ?? "Solicitud de información general"
  );
  const [message, setMessage] = useState("");
  const [contactStatus, setContactStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  // Reserva de cita previa (huecos libres desde servidor + formulario)
  const [availableSlots, setAvailableSlots] = useState<AvailableSlotItem[]>([]);
  const [appointmentKind, setAppointmentKind] = useState<
    "visita_presencial" | "prueba_dinamica" | "videollamada"
  >("visita_presencial");
  const [scheduledFor, setScheduledFor] = useState<string>(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    tomorrow.setHours(11, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T11:00`;
  });
  const [apptNotes, setApptNotes] = useState("");
  const [apptStatus, setApptStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [bookedPass, setBookedPass] = useState<{
    reference_code: string;
    ics_filename: string;
    ics_content: string;
  } | null>(null);
  const [bookingAppt, setBookingAppt] = useState(false);

  // Reporte discreto de incidencia sobre el anuncio
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("datos_incorrectos");
  const [reportDetails, setReportDetails] = useState("");
  const [reportStatus, setReportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [sendingReport, setSendingReport] = useState(false);

  // Modal rápido de edición/eliminación para el Administrador (con confirmación en dos pasos)
  const [adminEditOpen, setAdminEditOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editMileage, setEditMileage] = useState("");
  const [editStatus, setEditStatus] = useState("published");
  const [editDesc, setEditDesc] = useState("");
  const [adminFeedback, setAdminFeedback] = useState<string>("");
  const [linkCopied, setLinkCopied] = useState(false);
  interface SafeDossierData {
    quote?: { transfer?: { region?: string; total_acquisition_eur?: number } };
    buyer_checklist?: { step: number; title: string; detail: string }[];
  }
  const [dossierData, setDossierData] = useState<SafeDossierData | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);

  interface ContractDraftData {
    document_kind: string;
    document_title_es: string;
    filename: string;
    agreed_price_eur: number;
    deposit_eur: number;
    pending_balance_eur: number;
    clauses_count: number;
    contract_text_es: string;
  }
  const [contractOpen, setContractOpen] = useState(false);
  const [contractKind, setContractKind] = useState<"compraventa" | "senal_reserva">("compraventa");
  const [contractPrice, setContractPrice] = useState<string>("");
  const [contractDeposit, setContractDeposit] = useState<string>("1500");
  const [contractBuyerName, setContractBuyerName] = useState<string>("");
  const [contractLoading, setContractLoading] = useState(false);
  const [contractCopied, setContractCopied] = useState(false);
  const [contractDraft, setContractDraft] = useState<ContractDraftData | null>(null);

  interface OfferPreviewData {
    listed_price_eur: number;
    offered_price_eur: number;
    delta_eur: number;
    discount_pct: number;
    acceptability_tier: "firm_price" | "strong_offer" | "negotiable_margin" | "low_probability" | string;
    acceptability_label_es: string;
    explanation_es: string;
    region: string;
    transfer_taxes_and_fees_eur: number;
    turnkey_total_eur: number;
    estimated_monthly_60m_eur: number;
    suggested_topic_es: string;
    courteous_message_es: string;
  }
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState<string>("");
  const [offerPaymentMethod, setOfferPaymentMethod] = useState<"cash" | "financing" | "trade_in">("cash");
  const [offerTimelineDays, setOfferTimelineDays] = useState<string>("5");
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerPreview, setOfferPreview] = useState<OfferPreviewData | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const calcRailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (calcTab === "none") return;
    const rail = calcRailRef.current;
    if (!rail || typeof rail.scrollTo !== "function") return;
    const activeBtn = rail.querySelector('[aria-expanded="true"]') as HTMLElement | null;
    if (!activeBtn) return;
    const targetLeft = Math.max(
      0,
      activeBtn.offsetLeft - rail.clientWidth / 2 + activeBtn.offsetWidth / 2
    );
    rail.scrollTo({ left: targetLeft, behavior: "smooth" });
  }, [calcTab]);

  const isAdmin = Boolean(user && user.role_slug === "admin");

  const galleryUrls = vehicle
    ? Array.from(
        new Set(
          [
            vehicle.primary_image,
            ...(vehicle.images?.map((img) => img.image_url) ?? []),
            ...(vehicle.gallery_preview_urls ?? []),
          ].filter((u): u is string => Boolean(u))
        )
      )
    : [];

  useEffect(() => {
    const base = vehicle ? `${vehicle.title} (${vehicle.year})` : "Ficha de vehículo";
    document.title = `${base} — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
  }, [vehicle, config.sections.visual_identity.brand_name]);

  useEffect(() => {
    if (!lightboxOpen && !adminEditOpen) {
      document.body.style.overflow = "";
      return;
    }
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
        setAdminEditOpen(false);
      } else if (lightboxOpen && galleryUrls.length > 1 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        const idx = galleryUrls.indexOf(activeImage);
        const current = idx >= 0 ? idx : 0;
        const nextIdx =
          e.key === "ArrowRight"
            ? (current + 1) % galleryUrls.length
            : (current - 1 + galleryUrls.length) % galleryUrls.length;
        setActiveImage(galleryUrls[nextIdx]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxOpen, adminEditOpen, galleryUrls, activeImage]);

  useEffect(() => {
    if (user) {
      setSenderName((prev) => prev || user.full_name || "");
      setSenderEmail((prev) => prev || user.email || "");
      setSenderPhone((prev) => prev || user.phone || "");
    }
  }, [user]);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setNotFound(false);
    setConfirmDeleteOpen(false);
    setReportOpen(false);
    setPriceDropAlertActive(false);
    setCalcTab("none");
    setInspectionChecks({});
    setInspectionVerdict(null);

    apiRequest<VehicleListing>(`/api/v1/catalog/listings/${encodeURIComponent(slug)}/`)
      .then((res) => {
        if (!active) return;
        setVehicle(res);
        const firstImg =
          res.primary_image ||
          res.images?.[0]?.image_url ||
          res.gallery_preview_urls?.[0] ||
          "";
        setActiveImage(firstImg);
        setEditTitle(res.title);
        setEditPrice(String(res.price_eur));
        setEditMileage(String(res.mileage_km));
        setEditStatus(res.status);
        setEditDesc(res.description || "");
        if (res.status === "published" && typeof window !== "undefined") {
          try {
            const raw = window.sessionStorage.getItem("vm_recent_vehicles_v1");
            const parsed: VehicleListing[] = raw ? JSON.parse(raw) : [];
            const snapshot: VehicleListing = {
              ...res,
              status: "published",
              primary_image: firstImg,
              images: undefined,
              gallery_preview_urls: undefined,
              price_history: undefined,
            };
            const nextRecent = [
              snapshot,
              ...(Array.isArray(parsed) ? parsed : []).filter(
                (item) => item && item.public_id !== res.public_id && item.status === "published"
              ),
            ].slice(0, 4);
            window.sessionStorage.setItem("vm_recent_vehicles_v1", JSON.stringify(nextRecent));
          } catch {
            // Silencioso en modos privados sin sessionStorage
          }
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    apiRequest<{ results?: VehicleListing[] }>(
      `/api/v1/catalog/listings/${encodeURIComponent(slug)}/similar/`
    )
      .then((simRes) => {
        if (active && Array.isArray(simRes?.results)) {
          setSimilarVehicles(
            simRes.results.filter(
              (item) => item && typeof item.slug === "string" && item.slug !== slug
            )
          );
        } else if (active) {
          setSimilarVehicles([]);
        }
      })
      .catch(() => {
        if (active) setSimilarVehicles([]);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    const requested = resolveCalcTabFromSearch(location.search);
    if (requested !== "none") {
      setCalcTab(requested);
    }
  }, [location.search]);

  useEffect(() => {
    if (calcTab !== "appointment" || !vehicle) return;
    let active = true;
    apiRequest<{ slots?: AvailableSlotItem[] }>(
      `/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/available-slots/`
    )
      .then((res) => {
        if (active && Array.isArray(res?.slots)) {
          setAvailableSlots(res.slots);
          if (res.slots[0]?.datetime_local) {
            setScheduledFor(res.slots[0].datetime_local);
          }
        }
      })
      .catch(() => {
        if (active) setAvailableSlots([]);
      });
    return () => {
      active = false;
    };
  }, [calcTab, vehicle]);

  useEffect(() => {
    if (!vehicle) return;
    let active = true;
    if (
      calcTab === "inspection" &&
      !inspectionLoading &&
      (!inspectionGuide || inspectionGuide.vehicle_slug !== vehicle.slug)
    ) {
      setInspectionLoading(true);
      apiRequest<InspectionGuideData>(
        `/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/inspection-guide/`
      )
        .then((res) => {
          if (active) setInspectionGuide(res);
        })
        .catch(() => {
          if (active) setInspectionGuide(null);
        })
        .finally(() => {
          if (active) setInspectionLoading(false);
        });
    } else if (
      calcTab === "summary" &&
      !summaryLoading &&
      (!summarySheet || summarySheet.vehicle_title !== vehicle.title)
    ) {
      setSummaryLoading(true);
      apiRequest<SummarySheetData>(
        `/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/summary-sheet/`
      )
        .then((res) => {
          if (active) setSummarySheet(res);
        })
        .catch(() => {
          if (active) setSummarySheet(null);
        })
        .finally(() => {
          if (active) setSummaryLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [calcTab, vehicle]);

  const handleToggleFavorite = async (targetPublicId?: string) => {
    const pubId = targetPublicId ?? vehicle?.public_id;
    if (!pubId) return;
    if (!user) {
      navigate(`/acceso?next=${encodeURIComponent(location.pathname)}`);
      return;
    }
    try {
      const res = await apiRequest<{ favorited: boolean }>("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: pubId },
      });
      if (vehicle && pubId === vehicle.public_id) {
        setVehicle((prev) => (prev ? { ...prev, is_favorited: res.favorited } : prev));
      } else {
        setSimilarVehicles((prev) =>
          prev.map((v) => (v.public_id === pubId ? { ...v, is_favorited: res.favorited } : v))
        );
      }
    } catch {
      // Silencioso
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicle) return;
    setSending(true);
    setContactStatus(null);
    try {
      await apiRequest(`/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/contact/`, {
        method: "POST",
        body: {
          sender_name: senderName.trim(),
          sender_email: senderEmail.trim(),
          sender_phone: senderPhone.trim(),
          topic,
          message: message.trim(),
        },
      });
      setMessage("");
      setContactStatus({ ok: true, text: "Consulta enviada. Recibirás respuesta en tu correo y en Mi cuenta." });
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : "No se pudo enviar la consulta.";
      setContactStatus({ ok: false, text: msg });
    } finally {
      setSending(false);
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicle) return;
    setBookingAppt(true);
    setApptStatus(null);
    setBookedPass(null);
    try {
      const isoDate = scheduledFor.length === 16 ? `${scheduledFor}:00` : scheduledFor;
      const res = await apiRequest<{
        reference_code?: string;
        ics_filename?: string;
        ics_content?: string;
      }>(`/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/appointments/`, {
        method: "POST",
        body: {
          appointment_kind: appointmentKind,
          scheduled_for: isoDate,
          requester_name: senderName.trim() || user?.full_name || "Interesado",
          requester_email: senderEmail.trim() || user?.email || "",
          requester_phone: senderPhone.trim(),
          notes: apptNotes.trim(),
        },
      });
      setApptNotes("");
      if (res && res.reference_code && res.ics_content) {
        setBookedPass({
          reference_code: res.reference_code,
          ics_filename: res.ics_filename || `cita-${vehicle.slug}.ics`,
          ics_content: res.ics_content,
        });
      }
      setApptStatus({
        ok: true,
        text: "Solicitud de cita registrada. Puedes añadirla ahora a tu calendario o consultarla desde Mi cuenta.",
      });
    } catch (err) {
      setApptStatus({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo reservar ese tramo horario.",
      });
    } finally {
      setBookingAppt(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicle) return;
    setSendingReport(true);
    setReportStatus(null);
    try {
      await apiRequest(`/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/report/`, {
        method: "POST",
        body: {
          reason: reportReason,
          details: reportDetails.trim(),
        },
      });
      setReportDetails("");
      setReportStatus({
        ok: true,
        text: "Aviso registrado para revisión del administrador.",
      });
    } catch (err) {
      setReportStatus({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo registrar el aviso.",
      });
    } finally {
      setSendingReport(false);
    }
  };

  const handleAdminSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicle) return;
    setAdminFeedback("");
    try {
      const updated = await apiRequest<VehicleListing>(
        `/api/v1/seller/listings/${vehicle.public_id}/`,
        {
          method: "PATCH",
          body: {
            title: editTitle.trim(),
            price_eur: Number(editPrice),
            mileage_km: Number(editMileage),
            status: editStatus,
            description: editDesc,
          },
        }
      );
      setVehicle(updated);
      setAdminEditOpen(false);
      setAdminFeedback("Vehículo actualizado.");
    } catch (err) {
      setAdminFeedback(
        err instanceof ApiRequestError ? err.message : "No se pudieron guardar los cambios."
      );
    }
  };

  const handleAdminDelete = async () => {
    if (!vehicle) return;
    try {
      await apiRequest(`/api/v1/seller/listings/${vehicle.public_id}/`, { method: "DELETE" });
      navigate("/catalogo");
    } catch (err) {
      setConfirmDeleteOpen(false);
      setAdminFeedback(
        err instanceof ApiRequestError ? err.message : "No se pudo eliminar el anuncio."
      );
    }
  };

  if (loading) {
    return (
      <div className="vm-container vm-page-shell">
        <div className="vm-skeleton" style={{ height: "420px" }} />
      </div>
    );
  }

  if (notFound || !vehicle) {
    return (
      <div className="vm-container vm-page-shell">
        <div className="vm-card" style={{ padding: "36px 24px", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.45rem", marginBottom: "8px" }}>Vehículo no disponible</h1>
          <p style={{ margin: "0 auto 18px", color: "var(--vm-text-secondary)" }}>
            El anuncio solicitado no existe o no se encuentra publicado actualmente.
          </p>
          <Link to="/catalogo" className="vm-btn vm-btn-primary">
            Volver al catálogo
          </Link>
        </div>
      </div>
    );
  }

  const compared = isCompared(vehicle.public_id);
  const backLabel = uiLabel("detail_back_catalog", "Volver al catálogo");
  const contactTitle = uiLabel("detail_contact_title", "Solicitar información");

  const dynamicEntries = Object.entries(vehicle.dynamic_attributes ?? {}).filter(
    ([, val]) => val !== null && val !== undefined && val !== "" && (!Array.isArray(val) || val.length > 0)
  );
  const scalarAttrs = dynamicEntries.filter(([, val]) => !Array.isArray(val));
  const listAttrs = dynamicEntries.filter(([, val]) => Array.isArray(val)) as [string, unknown[]][];

  const resolveAttrMeta = (key: string) => {
    const metaMatch = metadata.dynamicAttributes.find((d) => d.key === key);
    if (metaMatch) {
      return { label: metaMatch.label, unit: metaMatch.unit || undefined };
    }
    if (DYNAMIC_ATTR_FALLBACK_ES[key]) {
      return DYNAMIC_ATTR_FALLBACK_ES[key];
    }
    const clean = key.replace(/_/g, " ");
    return { label: clean.charAt(0).toUpperCase() + clean.slice(1) };
  };

  const activePhotoIndex = Math.max(0, galleryUrls.indexOf(activeImage));
  const stepLightbox = (delta: number) => {
    if (galleryUrls.length <= 1) return;
    const next = (activePhotoIndex + delta + galleryUrls.length) % galleryUrls.length;
    setActiveImage(galleryUrls[next]);
  };

  const handleGalleryTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };
  const handleGalleryTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || galleryUrls.length <= 1) return;
    const end = e.changedTouches[0];
    if (!end) return;
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy)) {
      stepLightbox(dx < 0 ? 1 : -1);
    }
  };

  const latestPriceChange =
    Array.isArray(vehicle.price_history) && vehicle.price_history.length > 0
      ? vehicle.price_history[0]
      : null;

  const showMobileCtaBar =
    !lightboxOpen &&
    !adminEditOpen &&
    comparedItems.length === 0 &&
    (isFeatureEnabled("seller_contact") ||
      (isFeatureEnabled("appointment_booking") && vehicle.status === "published"));

  return (
    <div className={`vm-container vm-page-shell${showMobileCtaBar ? " vm-has-mobile-cta" : ""}`}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "18px",
        }}
      >
        {backLabel ? (
          <Link to="/catalogo" className="vm-btn vm-btn-ghost" style={{ paddingLeft: 0 }}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        ) : (
          <span />
        )}

        {isAdmin && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              className="vm-btn vm-btn-secondary"
              onClick={() => setAdminEditOpen(true)}
            >
              <Edit3 size={15} aria-hidden="true" />
              <span>Editar anuncio</span>
            </button>

            {!confirmDeleteOpen ? (
              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                onClick={() => setConfirmDeleteOpen(true)}
                style={{ color: "var(--vm-status-danger)" }}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Eliminar</span>
              </button>
            ) : (
              <div
                role="group"
                aria-label="Confirmar borrado del anuncio"
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary"
                  onClick={handleAdminDelete}
                  style={{ borderColor: "var(--vm-status-danger)", color: "var(--vm-status-danger)" }}
                >
                  Confirmar eliminación
                </button>
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost"
                  onClick={() => setConfirmDeleteOpen(false)}
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {adminFeedback && (
        <div
          role="status"
          className="vm-card"
          style={{ padding: "12px 16px", marginBottom: "16px", borderColor: "var(--vm-border-emerald)" }}
        >
          {adminFeedback}
        </div>
      )}

      {/* Cabecera semántica principal (h1 antes que cualquier h2 en móvil y escritorio) */}
      <header
        className="vm-page-hero-band"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.55rem, 2.8vw, 2.2rem)" }}>{vehicle.title}</h1>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              marginTop: "6px",
              color: "var(--vm-text-secondary)",
              fontSize: "0.9rem",
            }}
          >
            <MapPin size={15} aria-hidden="true" />
            <span>
              {vehicle.location_label_es ||
                (vehicle.city &&
                vehicle.province &&
                vehicle.city.trim().toLowerCase() !== vehicle.province.trim().toLowerCase()
                  ? `${vehicle.city} (${vehicle.province})`
                  : vehicle.city || vehicle.province)}
            </span>
          </div>
        </div>

        <div>
          <div
            className="vm-mono"
            style={{
              fontSize: "clamp(1.55rem, 3vw, 2.2rem)",
              fontWeight: 700,
              color: "var(--vm-brand-accent)",
            }}
          >
            {formatPrice(vehicle.price_eur)}
          </div>
          {latestPriceChange && latestPriceChange.previous_price_eur > vehicle.price_eur && (
            <div
              className="vm-mono"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                marginTop: "2px",
                fontSize: "0.8rem",
                color: "var(--vm-text-secondary)",
              }}
            >
              <TrendingDown size={14} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
              <span>Antes {formatPrice(latestPriceChange.previous_price_eur)}</span>
            </div>
          )}
          {isFeatureEnabled("saved_search_alerts") &&
            !vehicle.is_owner &&
            vehicle.status === "published" && (
              <div style={{ marginTop: "8px", display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  data-testid="btn-watch-price-drop"
                  disabled={priceDropAlertSaving || priceDropAlertActive}
                  className={`vm-btn vm-btn-sm ${
                    priceDropAlertActive ? "vm-btn-secondary" : "vm-btn-ghost"
                  }`}
                  style={{
                    minHeight: "36px",
                    padding: "6px 12px",
                    fontSize: "0.78rem",
                    border: "1px solid var(--vm-border-emerald)",
                    color: priceDropAlertActive
                      ? "var(--vm-brand-accent)"
                      : "var(--vm-text-primary)",
                  }}
                  onClick={async () => {
                    if (!user) {
                      navigate("/acceso");
                      return;
                    }
                    setPriceDropAlertSaving(true);
                    try {
                      await apiRequest("/api/v1/alerts/saved-searches/", {
                        method: "POST",
                        body: {
                          name: `Bajada: ${vehicle.title}`.slice(0, 75),
                          category_slug: vehicle.category_slug,
                          brand_slug: vehicle.brand_slug,
                          query_text: vehicle.model_name || vehicle.title,
                          max_price: Math.max(250, vehicle.price_eur - 1),
                        },
                      });
                      setPriceDropAlertActive(true);
                    } catch {
                      // Error transitorio silencioso
                    } finally {
                      setPriceDropAlertSaving(false);
                    }
                  }}
                >
                  <TrendingDown size={14} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
                  <span>
                    {priceDropAlertActive
                      ? "Alerta de bajada activada"
                      : priceDropAlertSaving
                      ? "Activando aviso..."
                      : "Avísame si baja de precio"}
                  </span>
                </button>
              </div>
            )}
        </div>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))",
          gap: "24px",
          alignItems: "start",
        }}
      >
        {/* Galería limpia con soporte táctil nativo (swipe) */}
        <div style={{ display: "grid", gap: "12px" }}>
          <div
            data-testid="vehicle-gallery-stage"
            onTouchStart={handleGalleryTouchStart}
            onTouchEnd={handleGalleryTouchEnd}
            className="vm-card"
            style={{
              position: "relative",
              padding: 0,
              overflow: "hidden",
              aspectRatio: "16 / 10",
              backgroundColor: "var(--vm-bg-primary)",
              touchAction: "pan-y",
            }}
          >
            {activeImage ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={`Ampliar fotografía de ${vehicle.title}`}
                style={{
                  display: "block",
                  width: "100%",
                  height: "100%",
                  padding: 0,
                  border: "none",
                  background: "transparent",
                  cursor: "zoom-in",
                }}
              >
                <img
                  key={activeImage}
                  src={activeImage}
                  alt={vehicle.title}
                  className="vm-surface-enter"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </button>
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--vm-text-secondary)",
                }}
              >
                {vehicle.brand_name} {vehicle.model_name}
              </div>
            )}

            {galleryUrls.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepLightbox(-1);
                  }}
                  aria-label="Fotografía anterior"
                  className="vm-btn vm-btn-secondary"
                  style={{
                    position: "absolute",
                    left: "10px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    minWidth: "40px",
                    minHeight: "40px",
                    padding: "6px",
                    backgroundColor: "rgba(7, 11, 9, 0.82)",
                    zIndex: 2,
                  }}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepLightbox(1);
                  }}
                  aria-label="Fotografía siguiente"
                  className="vm-btn vm-btn-secondary"
                  style={{
                    position: "absolute",
                    right: "10px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    minWidth: "40px",
                    minHeight: "40px",
                    padding: "6px",
                    backgroundColor: "rgba(7, 11, 9, 0.82)",
                    zIndex: 2,
                  }}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <span
                  className="vm-mono"
                  style={{
                    position: "absolute",
                    right: "10px",
                    bottom: "10px",
                    padding: "4px 9px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "rgba(7, 11, 9, 0.86)",
                    border: "1px solid var(--vm-border-subtle)",
                    fontSize: "0.75rem",
                    color: "var(--vm-text-primary)",
                    pointerEvents: "none",
                    zIndex: 2,
                  }}
                >
                  {activePhotoIndex + 1} / {galleryUrls.length}
                </span>
              </>
            )}
          </div>

          {galleryUrls.length > 1 && (
            <div style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "4px" }}>
              {galleryUrls.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setActiveImage(url)}
                  aria-label={`Ver fotografía ${idx + 1} de ${galleryUrls.length}`}
                  aria-pressed={activeImage === url}
                  style={{
                    padding: 0,
                    width: "88px",
                    height: "58px",
                    borderRadius: "var(--vm-radius-sm)",
                    overflow: "hidden",
                    border:
                      activeImage === url
                        ? "2px solid var(--vm-brand-accent)"
                        : "1px solid var(--vm-border-subtle)",
                    cursor: "pointer",
                    background: "transparent",
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={url}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </button>
              ))}
            </div>
          )}

          {vehicle.price_evolution_summary?.has_history && (
            <section
              data-testid="vm-price-evolution-card"
              className="vm-card vm-surface-enter"
              style={{
                padding: "18px 20px",
                borderColor:
                  vehicle.price_evolution_summary.trend === "dropped"
                    ? "var(--vm-border-emerald)"
                    : "var(--vm-border-subtle)",
                display: "grid",
                gap: "12px",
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
                <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <TrendingDown
                    size={16}
                    aria-hidden="true"
                    style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }}
                  />
                  <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Evolución verificada de precio</h2>
                </div>
                <span className="vm-badge vm-badge-accent vm-mono" style={{ fontSize: "0.75rem" }}>
                  {vehicle.price_evolution_summary.events_count}{" "}
                  {vehicle.price_evolution_summary.events_count === 1 ? "ajuste" : "ajustes"}
                </span>
              </div>

              <div
                style={{
                  fontSize: "0.92rem",
                  fontWeight: 700,
                  color:
                    vehicle.price_evolution_summary.trend === "dropped"
                      ? "var(--vm-brand-accent)"
                      : "var(--vm-text-primary)",
                }}
              >
                {vehicle.price_evolution_summary.headline_es}
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  fontSize: "0.82rem",
                  color: "var(--vm-text-secondary)",
                }}
              >
                <span>
                  Salida inicial:{" "}
                  <strong className="vm-mono" style={{ color: "var(--vm-text-primary)" }}>
                    {formatPrice(vehicle.price_evolution_summary.initial_price_eur)}
                  </strong>
                </span>
                <span>
                  Precio actual:{" "}
                  <strong className="vm-mono" style={{ color: "var(--vm-brand-accent)" }}>
                    {formatPrice(vehicle.price_evolution_summary.current_price_eur)}
                  </strong>
                </span>
              </div>

              {Array.isArray(vehicle.price_evolution_summary.events) &&
                vehicle.price_evolution_summary.events.length > 0 && (
                  <div style={{ display: "grid", gap: "6px" }}>
                    {vehicle.price_evolution_summary.events.map((ev, idx) => (
                      <div
                        key={`${ev.created_at}-${idx}`}
                        style={{
                          padding: "8px 12px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          fontSize: "0.8rem",
                        }}
                      >
                        <span className="vm-mono" style={{ color: "var(--vm-text-primary)" }}>
                          {formatPrice(ev.previous_price_eur)} → {formatPrice(ev.new_price_eur)}
                        </span>
                        <span
                          className="vm-mono"
                          style={{
                            fontWeight: 700,
                            color:
                              ev.direction === "down"
                                ? "var(--vm-brand-accent)"
                                : "var(--vm-text-primary)",
                          }}
                        >
                          {ev.label_es}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
            </section>
          )}

          {/* Descripción y equipamiento */}
          <section className="vm-card" style={{ padding: "22px", display: "grid", gap: "14px" }}>
            <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Descripción y especificaciones</h2>
            {vehicle.description && (
              <p style={{ margin: 0, color: "var(--vm-text-secondary)", whiteSpace: "pre-line", maxWidth: "none" }}>
                {vehicle.description}
              </p>
            )}

            {Array.isArray(vehicle.commercial_tags) && vehicle.commercial_tags.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {vehicle.commercial_tags.map((tag) => (
                  <span key={tag} className="vm-badge">
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {scalarAttrs.length > 0 && (
              <dl
                style={{
                  margin: 0,
                  paddingTop: "12px",
                  borderTop: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: "12px",
                }}
              >
                {scalarAttrs.map(([k, val]) => {
                  const meta = resolveAttrMeta(k);
                  const formattedValue =
                    meta.unit && !String(val).toLowerCase().includes(meta.unit.toLowerCase())
                      ? `${String(val)} ${meta.unit}`
                      : String(val);
                  return (
                    <div key={k}>
                      <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                        {meta.label}
                      </dt>
                      <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>{formattedValue}</dd>
                    </div>
                  );
                })}
              </dl>
            )}

            {listAttrs.map(([k, items]) => {
              const meta = resolveAttrMeta(k);
              return (
                <div
                  key={k}
                  style={{
                    paddingTop: "12px",
                    borderTop: "1px solid var(--vm-border-subtle)",
                    display: "grid",
                    gap: "8px",
                  }}
                >
                  <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--vm-text-secondary)" }}>
                    {meta.label}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {items.map((entry) => (
                      <span
                        key={String(entry)}
                        style={{
                          padding: "5px 11px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                          fontSize: "0.82rem",
                          color: "var(--vm-text-primary)",
                        }}
                      >
                        {String(entry)}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>

          {/* Herramientas opcionales bajo demanda según configuración de módulos */}
          <div ref={calcRailRef} className="vm-pill-rail" style={{ paddingBottom: "4px" }}>
            {isFeatureEnabled("financing_simulator") && (
              <button
                type="button"
                aria-expanded={calcTab === "financing"}
                className={`vm-btn ${calcTab === "financing" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                onPointerEnter={prefetchFinancingChunk}
                onFocus={prefetchFinancingChunk}
                onClick={() => setCalcTab((t) => (t === "financing" ? "none" : "financing"))}
              >
                Calcular cuota orientativa
              </button>
            )}
            {isFeatureEnabled("transfer_cost_calculator") && (
              <button
                type="button"
                aria-expanded={calcTab === "transfer"}
                className={`vm-btn ${calcTab === "transfer" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                onPointerEnter={prefetchTransferCostChunk}
                onFocus={prefetchTransferCostChunk}
                onClick={() => setCalcTab((t) => (t === "transfer" ? "none" : "transfer"))}
              >
                Calcular gastos de transferencia
              </button>
            )}
            {isFeatureEnabled("appointment_booking") && vehicle.status === "published" && (
              <button
                type="button"
                aria-expanded={calcTab === "appointment"}
                className={`vm-btn ${calcTab === "appointment" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                onClick={() => setCalcTab((t) => (t === "appointment" ? "none" : "appointment"))}
              >
                <Calendar size={15} aria-hidden="true" />
                <span>Solicitar cita</span>
              </button>
            )}
            <button
              type="button"
              aria-expanded={calcTab === "inspection"}
              className={`vm-btn ${calcTab === "inspection" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              onClick={async () => {
                if (calcTab === "inspection") {
                  setCalcTab("none");
                  return;
                }
                setCalcTab("inspection");
                if (!inspectionGuide || inspectionGuide.vehicle_slug !== vehicle.slug) {
                  setInspectionLoading(true);
                  try {
                    const res = await apiRequest<InspectionGuideData>(
                      `/api/v1/catalog/listings/${vehicle.slug}/inspection-guide/`
                    );
                    setInspectionGuide(res);
                  } catch {
                    setInspectionGuide(null);
                  } finally {
                    setInspectionLoading(false);
                  }
                }
              }}
            >
              <ClipboardCheck size={15} aria-hidden="true" />
              <span>Guía de revisión</span>
            </button>
            <button
              type="button"
              aria-expanded={calcTab === "summary"}
              className={`vm-btn ${calcTab === "summary" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              onClick={async () => {
                if (calcTab === "summary") {
                  setCalcTab("none");
                  return;
                }
                setCalcTab("summary");
                setSummaryCopied(false);
                if (!summarySheet || summarySheet.vehicle_title !== vehicle.title) {
                  setSummaryLoading(true);
                  try {
                    const res = await apiRequest<SummarySheetData>(
                      `/api/v1/catalog/listings/${vehicle.slug}/summary-sheet/`
                    );
                    setSummarySheet(res);
                  } catch {
                    setSummarySheet(null);
                  } finally {
                    setSummaryLoading(false);
                  }
                }
              }}
            >
              <FileText size={15} aria-hidden="true" />
              <span>Resumen para guardar</span>
            </button>
          </div>

          {calcTab === "financing" && isFeatureEnabled("financing_simulator") && (
            <Suspense
              fallback={
                <div
                  className="vm-card"
                  style={{ padding: "20px", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}
                >
                  Cargando simulador de financiación...
                </div>
              }
            >
              <FinancingSimulator slug={vehicle.slug} priceEur={vehicle.price_eur} />
            </Suspense>
          )}
          {calcTab === "transfer" && isFeatureEnabled("transfer_cost_calculator") && (
            <Suspense
              fallback={
                <div
                  className="vm-card"
                  style={{ padding: "20px", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}
                >
                  Cargando calculadora de transferencia...
                </div>
              }
            >
              <TransferCostCalculator
                slug={vehicle.slug}
                priceEur={vehicle.price_eur}
                sellerType={vehicle.seller?.seller_type === "professional" ? "professional" : "private"}
                defaultRegion={vehicle.province || "Madrid"}
                defaultCity={vehicle.city || vehicle.province || "Madrid"}
              />
            </Suspense>
          )}

          {calcTab === "inspection" && (
            <section
              className="vm-card vm-surface-enter"
              style={{ padding: "22px", display: "grid", gap: "14px", minWidth: 0 }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Guía práctica de revisión</h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                  Puntos recomendados según su motorización y kilometraje antes de formalizar la operación. Marca cada apartado durante la visita o videollamada.
                </p>
              </div>
              {inspectionLoading ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                  Preparando puntos de comprobación...
                </p>
              ) : inspectionGuide ? (
                <>
                  <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--vm-text-primary)", fontWeight: 500 }}>
                    {inspectionGuide.powertrain_summary_es}
                  </p>
                  <div style={{ display: "grid", gap: "10px" }}>
                    {(inspectionGuide.inspection_points ?? []).map((pt, idx) => {
                      const currentState = inspectionChecks[pt.area] ?? "pending";
                      return (
                        <div
                          key={`${pt.area}-${idx}`}
                          style={{
                            padding: "12px 14px",
                            borderRadius: "var(--vm-radius-md)",
                            backgroundColor: "var(--vm-bg-elevated)",
                            border:
                              currentState === "ok"
                                ? "1px solid var(--vm-border-emerald)"
                                : currentState === "attention"
                                  ? "1px solid var(--vm-status-warning)"
                                  : "1px solid var(--vm-border-subtle)",
                            display: "grid",
                            gap: "8px",
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>{pt.area}</div>
                            <div style={{ marginTop: "4px", fontSize: "0.84rem", color: "var(--vm-text-primary)" }}>
                              {pt.what_to_look_for_es}
                            </div>
                            <div style={{ marginTop: "3px", fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                              {pt.why_it_matters_es}
                            </div>
                          </div>

                          <div
                            role="group"
                            aria-label={`Estado de comprobación: ${pt.area}`}
                            style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
                          >
                            <button
                              type="button"
                              aria-pressed={currentState === "ok"}
                              aria-label={`Marcar correcto en ${pt.area}`}
                              onClick={() => {
                                setInspectionChecks((prev) => ({ ...prev, [pt.area]: "ok" }));
                                setInspectionVerdict(null);
                              }}
                              className={`vm-btn vm-btn-sm ${
                                currentState === "ok" ? "vm-btn-primary" : "vm-btn-secondary"
                              }`}
                              style={{ minHeight: "36px", padding: "5px 10px", fontSize: "0.76rem" }}
                            >
                              Correcto
                            </button>

                            <button
                              type="button"
                              aria-pressed={currentState === "attention"}
                              aria-label={`Marcar observación en ${pt.area}`}
                              onClick={() => {
                                setInspectionChecks((prev) => ({ ...prev, [pt.area]: "attention" }));
                                setInspectionVerdict(null);
                              }}
                              className={`vm-btn vm-btn-sm ${
                                currentState === "attention" ? "vm-btn-primary" : "vm-btn-secondary"
                              }`}
                              style={{ minHeight: "36px", padding: "5px 10px", fontSize: "0.76rem" }}
                            >
                              Observación
                            </button>

                            <button
                              type="button"
                              aria-pressed={currentState === "pending"}
                              aria-label={`Dejar pendiente en ${pt.area}`}
                              onClick={() => {
                                setInspectionChecks((prev) => ({ ...prev, [pt.area]: "pending" }));
                                setInspectionVerdict(null);
                              }}
                              className="vm-btn vm-btn-ghost vm-btn-sm"
                              style={{ minHeight: "36px", padding: "5px 10px", fontSize: "0.76rem" }}
                            >
                              Pendiente
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {(inspectionGuide.inspection_points ?? []).length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                        paddingTop: "4px",
                      }}
                    >
                      <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                        Evalúa en servidor tus comprobaciones para recibir recomendación y consulta lista.
                      </span>
                      <button
                        type="button"
                        disabled={inspectionVerdictLoading}
                        className="vm-btn vm-btn-primary vm-btn-sm"
                        onClick={async () => {
                          setInspectionVerdictLoading(true);
                          try {
                            const checksPayload = (inspectionGuide.inspection_points ?? []).map(
                              (pt) => ({
                                area: pt.area,
                                status: inspectionChecks[pt.area] ?? "pending",
                              })
                            );
                            const res = await apiRequest<InspectionScorecardVerdict>(
                              `/api/v1/catalog/listings/${vehicle.slug}/inspection-score/`,
                              {
                                method: "POST",
                                body: { checks: checksPayload },
                              }
                            );
                            if (res && typeof res.readiness_score_pct === "number") {
                              setInspectionVerdict(res);
                            }
                          } catch {
                            setInspectionVerdict(null);
                          } finally {
                            setInspectionVerdictLoading(false);
                          }
                        }}
                      >
                        {inspectionVerdictLoading
                          ? "Evaluando revisión..."
                          : "Obtener dictamen de visita"}
                      </button>
                    </div>
                  )}

                  {inspectionVerdict && (
                    <div
                      data-testid="vm-inspection-scorecard-verdict"
                      className="vm-surface-enter"
                      style={{
                        padding: "14px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-emerald)",
                        display: "grid",
                        gap: "8px",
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
                        <h3 style={{ margin: 0, fontSize: "0.96rem" }}>
                          {inspectionVerdict.verdict_title_es}
                        </h3>
                        <span className="vm-badge vm-badge-accent">
                          Índice de revisión: {inspectionVerdict.readiness_score_pct}/100 ·{" "}
                          {inspectionVerdict.completion_pct} % completado
                        </span>
                      </div>

                      <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                        {inspectionVerdict.recommended_next_step_es}
                      </p>

                      {inspectionVerdict.followup_message_es && (
                        <div>
                          <button
                            type="button"
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            onClick={() => {
                              setMessage(inspectionVerdict.followup_message_es);
                              const el = document.getElementById("cnt-msg");
                              el?.focus();
                            }}
                          >
                            Pasar observaciones a la consulta
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {(inspectionGuide.suggested_questions_es ?? []).length > 0 && (
                    <div>
                      <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "8px" }}>
                        Preguntas útiles (pulsa una para copiarla al formulario de consulta):
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        {inspectionGuide.suggested_questions_es.map((question, qIdx) => (
                          <button
                            key={qIdx}
                            type="button"
                            className="vm-btn vm-btn-secondary"
                            style={{
                              minHeight: "38px",
                              padding: "6px 12px",
                              fontSize: "0.8rem",
                              textAlign: "left",
                            }}
                            onClick={() => {
                              setMessage(question);
                              const el = document.getElementById("cnt-msg");
                              el?.focus();
                            }}
                          >
                            {question}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                  No se pudo cargar la guía de revisión en este momento.
                </p>
              )}
            </section>
          )}

          {calcTab === "summary" && (
            <section className="vm-card" style={{ padding: "22px", display: "grid", gap: "14px", minWidth: 0 }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Resumen claro del vehículo</h2>
                  <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                    Ficha en texto llano y hoja de compra segura paso a paso para revisarla o imprimirla con calma.
                  </p>
                </div>
                <div className="vm-no-print" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {summarySheet && (
                    <>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary"
                        onClick={async () => {
                          const txt =
                            summarySheet.plain_text_summary_es ||
                            (summarySheet as { plain_text_es?: string }).plain_text_es ||
                            "";
                          try {
                            await navigator.clipboard?.writeText(txt);
                          } catch {
                            // fallback silencioso en entornos sin portapapeles
                          }
                          setSummaryCopied(true);
                        }}
                      >
                        <Copy size={14} aria-hidden="true" />
                        <span>{summaryCopied ? "Resumen copiado" : "Copiar resumen"}</span>
                      </button>
                      <button
                        type="button"
                        className="vm-btn vm-btn-primary"
                        onClick={() => {
                          const txt =
                            summarySheet.plain_text_summary_es ||
                            (summarySheet as { plain_text_es?: string }).plain_text_es ||
                            "";
                          const blob = new Blob([txt], {
                            type: "text/plain;charset=utf-8",
                          });
                          const href = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = href;
                          a.download = summarySheet.filename || `resumen-${vehicle.slug}.txt`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(href);
                        }}
                      >
                        <Download size={14} aria-hidden="true" />
                        <span>Descargar (.txt)</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost"
                    onClick={() => {
                      if (typeof window !== "undefined" && typeof window.print === "function") {
                        window.print();
                      }
                    }}
                  >
                    <span>Imprimir ficha</span>
                  </button>
                </div>
              </div>
              {summaryLoading ? (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                  Generando resumen claro...
                </p>
              ) : summarySheet ? (
                <pre
                  style={{
                    margin: 0,
                    padding: "14px",
                    maxWidth: "100%",
                    minWidth: 0,
                    overflowX: "auto",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-subtle)",
                    color: "var(--vm-text-primary)",
                    fontFamily: "var(--vm-font-mono)",
                    fontSize: "0.8rem",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                    lineHeight: 1.55,
                  }}
                >
                  {summarySheet.plain_text_summary_es ||
                    (summarySheet as { plain_text_es?: string }).plain_text_es ||
                    ""}
                </pre>
              ) : (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                  No se pudo generar el resumen en este momento.
                </p>
              )}

              <div style={{ paddingTop: "8px", borderTop: "1px solid var(--vm-border-subtle)", display: "grid", gap: "12px" }}>
                <div className="vm-no-print" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                  <span style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                    Guía legal oficial de compra segura y cambio de titularidad en España:
                  </span>
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    disabled={dossierLoading}
                    onClick={async () => {
                      if (dossierData) {
                        setDossierData(null);
                        return;
                      }
                      setDossierLoading(true);
                      try {
                        const res = await apiRequest<SafeDossierData>(
                          `/api/v1/catalog/listings/${vehicle.slug}/dossier/`,
                          {
                            method: "POST",
                            body: {
                              region: vehicle.province || "Madrid",
                              sale_mode:
                                vehicle.seller?.seller_type === "professional" ? "professional" : "private",
                              down_payment_pct: 20,
                              months: 60,
                            },
                          }
                        );
                        if (res && Array.isArray(res.buyer_checklist)) {
                          setDossierData(res);
                        }
                      } catch {
                        setDossierData(null);
                      } finally {
                        setDossierLoading(false);
                      }
                    }}
                  >
                    {dossierData
                      ? "Ocultar hoja de compra segura"
                      : "Ver hoja de compra segura paso a paso"}
                  </button>
                </div>

                {dossierData && Array.isArray(dossierData.buyer_checklist) && (
                  <div
                    style={{
                      padding: "14px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-emerald)",
                      display: "grid",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <strong style={{ fontSize: "0.94rem" }}>
                        Pasos verificados para cerrar la operación con total seguridad
                      </strong>
                      {typeof dossierData.quote?.transfer?.total_acquisition_eur === "number" && (
                        <span className="vm-mono" style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                          Total llave en mano ({dossierData.quote.transfer.region || "España"}):{" "}
                          {formatPrice(dossierData.quote.transfer.total_acquisition_eur)}
                        </span>
                      )}
                    </div>
                    <ol style={{ margin: 0, paddingLeft: "20px", display: "grid", gap: "8px" }}>
                      {dossierData.buyer_checklist.map((item) => (
                        <li key={item.step} style={{ fontSize: "0.86rem", color: "var(--vm-text-primary)" }}>
                          <strong>{item.title}:</strong>{" "}
                          <span style={{ color: "var(--vm-text-secondary)" }}>{item.detail}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <div className="vm-no-print" style={{ paddingTop: "8px", borderTop: "1px solid var(--vm-border-subtle)", display: "grid", gap: "10px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <span style={{ fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                      Documento bilateral orientativo listo para revisar entre comprador y vendedor:
                    </span>
                    <button
                      type="button"
                      aria-expanded={contractOpen}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => {
                        setContractOpen((prev) => !prev);
                        if (!contractPrice) {
                          setContractPrice(String(vehicle.price_eur));
                        }
                      }}
                    >
                      {contractOpen
                        ? "Ocultar borrador de contrato"
                        : "Generar borrador de contrato o reserva"}
                    </button>
                  </div>

                  {contractOpen && (
                    <div
                      style={{
                        padding: "14px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "grid",
                        gap: "12px",
                        minWidth: 0,
                      }}
                    >
                      <div className="vm-mobile-pair-grid">
                        <div>
                          <label htmlFor="vm-cnt-kind" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                            Tipo de documento
                          </label>
                          <select
                            id="vm-cnt-kind"
                            className="vm-select"
                            value={contractKind}
                            onChange={(e) => {
                              setContractKind(e.target.value as "compraventa" | "senal_reserva");
                              setContractDraft(null);
                            }}
                          >
                            <option value="compraventa">Contrato de compraventa</option>
                            <option value="senal_reserva">Acuerdo de señal y reserva</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="vm-cnt-price" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                            Precio pactado (€)
                          </label>
                          <input
                            id="vm-cnt-price"
                            type="number"
                            min={250}
                            step={100}
                            className="vm-input"
                            value={contractPrice || String(vehicle.price_eur)}
                            onChange={(e) => setContractPrice(e.target.value)}
                          />
                        </div>

                        {contractKind === "senal_reserva" && (
                          <div>
                            <label htmlFor="vm-cnt-dep" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                              Señal de reserva (€)
                            </label>
                            <input
                              id="vm-cnt-dep"
                              type="number"
                              min={100}
                              step={50}
                              className="vm-input"
                              value={contractDeposit}
                              onChange={(e) => setContractDeposit(e.target.value)}
                            />
                          </div>
                        )}

                        <div>
                          <label htmlFor="vm-cnt-buyer" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                            Nombre comprador/a (opcional)
                          </label>
                          <input
                            id="vm-cnt-buyer"
                            type="text"
                            className="vm-input"
                            placeholder="Se deja hueco si está vacío"
                            value={contractBuyerName}
                            onChange={(e) => setContractBuyerName(e.target.value)}
                          />
                        </div>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        <button
                          type="button"
                          className="vm-btn vm-btn-primary vm-btn-sm"
                          disabled={contractLoading}
                          onClick={async () => {
                            setContractLoading(true);
                            setContractCopied(false);
                            try {
                              const res = await apiRequest<ContractDraftData>(
                                `/api/v1/catalog/listings/${vehicle.slug}/contract-template/`,
                                {
                                  method: "POST",
                                  body: {
                                    document_kind: contractKind,
                                    agreed_price_eur: Number(contractPrice) || vehicle.price_eur,
                                    deposit_eur: Number(contractDeposit) || 1500,
                                    region: vehicle.province || "Madrid",
                                    buyer_full_name: contractBuyerName.trim(),
                                  },
                                }
                              );
                              if (res && res.contract_text_es) {
                                setContractDraft(res);
                              }
                            } catch {
                              setContractDraft(null);
                            } finally {
                              setContractLoading(false);
                            }
                          }}
                        >
                          {contractLoading ? "Generando en servidor..." : "Generar documento orientativo"}
                        </button>

                        {contractDraft && (
                          <>
                            <button
                              type="button"
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard?.writeText(contractDraft.contract_text_es);
                                } catch {
                                  // silencioso
                                }
                                setContractCopied(true);
                              }}
                            >
                              <Copy size={13} aria-hidden="true" />
                              <span>{contractCopied ? "Borrador copiado" : "Copiar borrador"}</span>
                            </button>
                            <button
                              type="button"
                              className="vm-btn vm-btn-secondary vm-btn-sm"
                              onClick={() => {
                                const blob = new Blob([contractDraft.contract_text_es], {
                                  type: "text/plain;charset=utf-8",
                                });
                                const href = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = href;
                                a.download = contractDraft.filename || `contrato-${vehicle.slug}.txt`;
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                URL.revokeObjectURL(href);
                              }}
                            >
                              <Download size={13} aria-hidden="true" />
                              <span>Descargar borrador (.txt)</span>
                            </button>
                          </>
                        )}
                      </div>

                      {contractDraft && (
                        <pre
                          style={{
                            margin: 0,
                            padding: "12px",
                            maxWidth: "100%",
                            minWidth: 0,
                            overflowX: "auto",
                            borderRadius: "var(--vm-radius-sm)",
                            backgroundColor: "var(--vm-bg-surface)",
                            border: "1px solid var(--vm-border-emerald)",
                            color: "var(--vm-text-primary)",
                            fontFamily: "var(--vm-font-mono)",
                            fontSize: "0.78rem",
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                            wordBreak: "break-word",
                            lineHeight: 1.5,
                          }}
                        >
                          {contractDraft.contract_text_es}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {calcTab === "appointment" && isFeatureEnabled("appointment_booking") && (
            <section className="vm-card" style={{ padding: "22px", display: "grid", gap: "14px" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.12rem" }}>Solicitar visita, prueba o videollamada</h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                  Elige uno de los próximos tramos libres o selecciona fecha y hora preferidas.
                </p>
              </div>

              {availableSlots.length > 0 && (
                <div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "8px" }}>
                    Próximos huecos disponibles:
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {availableSlots.map((slot) => {
                      const selected = scheduledFor === slot.datetime_local;
                      return (
                        <button
                          key={slot.datetime_local}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setScheduledFor(slot.datetime_local)}
                          className={`vm-btn ${selected ? "vm-btn-primary" : "vm-btn-secondary"}`}
                          style={{ minHeight: "38px", padding: "6px 12px", fontSize: "0.8rem" }}
                        >
                          {slot.label_es}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <form onSubmit={handleBookAppointment} style={{ display: "grid", gap: "12px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px" }}>
                  <div>
                    <label htmlFor="appt-kind" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Modalidad
                    </label>
                    <select
                      id="appt-kind"
                      className="vm-select"
                      value={appointmentKind}
                      onChange={(e) =>
                        setAppointmentKind(
                          e.target.value as "visita_presencial" | "prueba_dinamica" | "videollamada"
                        )
                      }
                    >
                      <option value="visita_presencial">Visita presencial</option>
                      <option value="prueba_dinamica">Prueba dinámica</option>
                      <option value="videollamada">Inspección por videollamada</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="appt-dt" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Fecha y hora
                    </label>
                    <input
                      id="appt-dt"
                      type="datetime-local"
                      required
                      className="vm-input"
                      value={scheduledFor}
                      onChange={(e) => setScheduledFor(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px" }}>
                  <div>
                    <label htmlFor="appt-name" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Nombre
                    </label>
                    <input
                      id="appt-name"
                      required
                      className="vm-input"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="appt-email" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Correo electrónico
                    </label>
                    <input
                      id="appt-email"
                      type="email"
                      required
                      className="vm-input"
                      value={senderEmail}
                      onChange={(e) => setSenderEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="appt-notes" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                    Observaciones (opcional)
                  </label>
                  <input
                    id="appt-notes"
                    className="vm-input"
                    placeholder="Preferencia horaria o detalles que desees revisar..."
                    value={apptNotes}
                    onChange={(e) => setApptNotes(e.target.value)}
                  />
                </div>

                {apptStatus && (
                  <div
                    role="status"
                    style={{
                      fontSize: "0.85rem",
                      color: apptStatus.ok ? "var(--vm-brand-accent)" : "var(--vm-status-danger)",
                    }}
                  >
                    {apptStatus.text}
                  </div>
                )}

                {bookedPass && (
                  <div
                    data-testid="vm-booked-appointment-pass"
                    style={{
                      padding: "12px 14px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-emerald)",
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      minWidth: 0,
                    }}
                  >
                    <div style={{ fontSize: "0.82rem", color: "var(--vm-text-primary)" }}>
                      Referencia de reserva:{" "}
                      <strong className="vm-mono" style={{ fontVariantNumeric: "tabular-nums" }}>
                        {bookedPass.reference_code}
                      </strong>
                    </div>
                    <button
                      type="button"
                      data-testid="vm-download-booked-ics-btn"
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                      onClick={() => {
                        const blob = new Blob([bookedPass.ics_content], {
                          type: "text/calendar;charset=utf-8",
                        });
                        const href = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = href;
                        a.download = bookedPass.ics_filename;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(href);
                      }}
                    >
                      <Download size={14} aria-hidden="true" />
                      <span>Añadir cita al calendario (.ics)</span>
                    </button>
                  </div>
                )}

                <div>
                  <button type="submit" className="vm-btn vm-btn-primary" disabled={bookingAppt}>
                    {bookingAppt ? "Reservando..." : "Confirmar solicitud de cita"}
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>

        {/* Columna derecha: resumen técnico + acciones únicas + contacto */}
        <div style={{ display: "grid", gap: "18px" }}>
          <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "16px" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Ficha técnica</h2>

            <dl
              data-testid="vm-detail-quick-specs"
              className="vm-quick-spec-grid"
              style={{
                margin: 0,
                padding: "4px 0",
              }}
            >
              <div className="vm-quick-spec-cell">
                <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Año</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem" }}>
                  {vehicle.year}
                </dd>
              </div>
              <div className="vm-quick-spec-cell">
                <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Kilometraje</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem" }}>
                  {formatMileage(vehicle.mileage_km)}
                </dd>
              </div>
              <div className="vm-quick-spec-cell">
                <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Potencia</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem" }}>
                  {vehicle.power_cv} CV
                </dd>
              </div>
              <div className="vm-quick-spec-cell">
                <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Motorización</dt>
                <dd style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem" }}>
                  {FUEL_LABELS[vehicle.fuel_type] ?? vehicle.fuel_type}
                </dd>
              </div>
              <div className="vm-quick-spec-cell">
                <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Transmisión</dt>
                <dd style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem" }}>
                  {TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission}
                </dd>
              </div>
              {vehicle.color && (
                <div className="vm-quick-spec-cell">
                  <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Color</dt>
                  <dd style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem" }}>{vehicle.color}</dd>
                </div>
              )}
              {vehicle.environmental_badge?.label && (
                <div className="vm-quick-spec-cell">
                  <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Distintivo ambiental</dt>
                  <dd style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem", color: "var(--vm-brand-accent)" }}>
                    {vehicle.environmental_badge.label}
                  </dd>
                </div>
              )}
              {vehicle.consumption_label_es && (
                <div className="vm-quick-spec-cell">
                  <dt style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Consumo WLTP est.</dt>
                  <dd className="vm-mono" style={{ margin: "2px 0 0", fontWeight: 700, fontSize: "0.94rem" }}>
                    {vehicle.consumption_label_es}
                  </dd>
                </div>
              )}
            </dl>

            {vehicle.price_indicator?.label && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border:
                    vehicle.price_indicator.tier === "great_deal" ||
                    vehicle.price_indicator.tier === "good_price"
                      ? "1px solid var(--vm-border-emerald)"
                      : "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "4px",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                  <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}>
                    {vehicle.price_indicator.label}
                  </span>
                  {typeof vehicle.price_indicator.reference_eur === "number" && vehicle.price_indicator.reference_eur > 0 && (
                    <span className="vm-mono" style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
                      Ref. segmento: {formatPrice(vehicle.price_indicator.reference_eur)}
                    </span>
                  )}
                </div>
                {vehicle.price_indicator.explanation_es && (
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                    {vehicle.price_indicator.explanation_es}
                  </p>
                )}
              </div>
            )}

            {vehicle.seller?.display_name && (
              <div
                data-testid="vm-seller-trust-strip"
                style={{
                  padding: "10px 12px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "grid",
                  gap: "6px",
                  minWidth: 0,
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <strong style={{ fontSize: "0.88rem", color: "var(--vm-text-primary)" }}>
                      {vehicle.seller.display_name}
                    </strong>
                    <span className="vm-badge" style={{ fontSize: "0.75rem" }}>
                      {vehicle.seller.seller_type === "professional"
                        ? "Vendedor profesional"
                        : "Vendedor particular"}
                    </span>
                  </div>
                  {vehicle.seller.response_badge_es && (
                    <span className="vm-badge vm-badge-accent" style={{ fontSize: "0.75rem" }}>
                      {vehicle.seller.response_badge_es}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "6px 10px",
                    fontSize: "0.78rem",
                    color: "var(--vm-text-primary)",
                  }}
                >
                  {typeof vehicle.seller.member_since_year === "number" && (
                    <span>
                      En VÉRTICE desde <strong className="vm-mono">{vehicle.seller.member_since_year}</strong>
                    </span>
                  )}
                  {typeof vehicle.seller.published_listings_count === "number" && (
                    <span>
                      · <strong className="vm-mono">{vehicle.seller.published_listings_count}</strong> en escaparate
                    </span>
                  )}
                  {typeof vehicle.seller.response_rate_pct === "number" && (
                    <span>
                      · Consultas respondidas:{" "}
                      <strong className="vm-mono" style={{ color: "var(--vm-brand-accent)" }}>
                        {vehicle.seller.response_rate_pct} %
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {isFeatureEnabled("favorites") && (
                <button
                  type="button"
                  onClick={() => void handleToggleFavorite()}
                  className={`vm-btn ${vehicle.is_favorited ? "vm-btn-primary" : "vm-btn-secondary"}`}
                  style={{ flex: 1 }}
                >
                  <Heart
                    size={16}
                    aria-hidden="true"
                    fill={vehicle.is_favorited ? "currentColor" : "none"}
                  />
                  <span>{vehicle.is_favorited ? "Guardado" : "Guardar"}</span>
                </button>
              )}

              {isFeatureEnabled("vehicle_comparison") && (
                <button
                  type="button"
                  onClick={() => {
                    if (!compared) {
                      toggleCompare(vehicle);
                    }
                    openCompareModal();
                  }}
                  className="vm-btn vm-btn-secondary"
                  style={{ flex: 1 }}
                >
                  <Scale size={16} aria-hidden="true" />
                  <span>{compared ? "Ver en comparador" : "Comparar"}</span>
                </button>
              )}

              <button
                type="button"
                className="vm-btn vm-btn-secondary"
                style={{ flex: "1 1 140px" }}
                onClick={async () => {
                  const shareUrl =
                    typeof window !== "undefined"
                      ? `${window.location.origin}/vehiculo/${vehicle.slug}`
                      : `/vehiculo/${vehicle.slug}`;
                  try {
                    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
                      await navigator.share({ title: vehicle.title, url: shareUrl });
                      return;
                    }
                  } catch {
                    // Continuar con copia al portapapeles si el usuario cancela el diálogo nativo
                  }
                  try {
                    await navigator.clipboard?.writeText(shareUrl);
                    setLinkCopied(true);
                    window.setTimeout(() => setLinkCopied(false), 2400);
                  } catch {
                    setLinkCopied(true);
                  }
                }}
              >
                {linkCopied ? <Check size={16} aria-hidden="true" /> : <Share2 size={16} aria-hidden="true" />}
                <span>{linkCopied ? "Enlace copiado" : "Compartir enlace"}</span>
              </button>
            </div>
          </section>

          {/* Formulario limpio de contacto + Estudio 100 % Backend de Propuesta Económica */}
          {isFeatureEnabled("seller_contact") && (
            <section id="vm-seller-contact-section" className="vm-card" style={{ padding: "clamp(18px, 3vw, 24px)" }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  marginBottom: "14px",
                }}
              >
                {contactTitle && (
                  <h2 style={{ margin: 0, fontSize: "1.18rem" }}>{contactTitle}</h2>
                )}
                  {vehicle.status === "published" && (
                  <button
                    type="button"
                    aria-expanded={offerOpen}
                    className={`vm-btn vm-btn-sm ${offerOpen ? "vm-btn-primary" : "vm-btn-secondary"}`}
                    onClick={() => {
                      setOfferOpen((prev) => !prev);
                      if (!offerAmount) {
                        setOfferAmount(String(vehicle.price_eur));
                      }
                    }}
                  >
                    {offerOpen ? "Ocultar propuesta económica" : "Preparar propuesta económica"}
                  </button>
                )}
              </div>

              {offerOpen && (
                <div
                  className="vm-surface-enter"
                  style={{
                    padding: "14px",
                    marginBottom: "16px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border: "1px solid var(--vm-border-emerald)",
                    display: "grid",
                    gap: "12px",
                  }}
                >
                  <div>
                    <strong style={{ fontSize: "0.92rem", display: "block" }}>
                      Simulador de propuesta formal (100 % en servidor)
                    </strong>
                    <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                      Comprueba el encaje de tu oferta, su total llave en mano con impuestos y genera un mensaje cortés en 1 clic.
                    </span>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 145px), 1fr))",
                      gap: "10px",
                      alignItems: "end",
                    }}
                  >
                    <div>
                      <label
                        htmlFor="vm-offer-amount"
                        style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                      >
                        Importe propuesto (€)
                      </label>
                      <input
                        id="vm-offer-amount"
                        type="number"
                        min={250}
                        step={100}
                        className="vm-input"
                        value={offerAmount}
                        onChange={(e) => setOfferAmount(e.target.value)}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="vm-offer-method"
                        style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                      >
                        Modalidad de pago
                      </label>
                      <select
                        id="vm-offer-method"
                        className="vm-select"
                        value={offerPaymentMethod}
                        onChange={(e) =>
                          setOfferPaymentMethod(e.target.value as "cash" | "financing" | "trade_in")
                        }
                      >
                        <option value="cash">Contado inmediato</option>
                        <option value="financing">Financiación</option>
                        <option value="trade_in">Vehículo a cambio</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="vm-offer-days"
                        style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                      >
                        Cierre estimado (días)
                      </label>
                      <input
                        id="vm-offer-days"
                        type="number"
                        min={1}
                        max={60}
                        className="vm-input"
                        value={offerTimelineDays}
                        onChange={(e) => setOfferTimelineDays(e.target.value)}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    disabled={offerLoading}
                    onClick={async () => {
                      setOfferLoading(true);
                      try {
                        const res = await apiRequest<OfferPreviewData>(
                          `/api/v1/catalog/listings/${encodeURIComponent(vehicle.slug)}/offer-preview/`,
                          {
                            method: "POST",
                            body: {
                              offered_price_eur: Number(offerAmount) || vehicle.price_eur,
                              payment_method: offerPaymentMethod,
                              region: vehicle.province || "Madrid",
                              timeline_days: Number(offerTimelineDays) || 7,
                            },
                          }
                        );
                        setOfferPreview(res);
                      } catch {
                        setOfferPreview(null);
                      } finally {
                        setOfferLoading(false);
                      }
                    }}
                  >
                    {offerLoading ? "Calculando propuesta..." : "Evaluar propuesta en servidor"}
                  </button>

                  {offerPreview && (
                    <div
                      role="status"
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
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                        <span
                          className="vm-badge"
                          style={{
                            borderColor:
                              offerPreview.acceptability_tier === "low_probability"
                                ? "var(--vm-border-strong)"
                                : "var(--vm-border-emerald)",
                            color:
                              offerPreview.acceptability_tier === "low_probability"
                                ? "var(--vm-text-secondary)"
                                : "var(--vm-brand-accent)",
                          }}
                        >
                          {offerPreview.acceptability_label_es}
                        </span>
                        <span className="vm-mono" style={{ fontSize: "0.82rem", fontWeight: 700 }}>
                          Total llave en mano ({offerPreview.region}): {formatPrice(offerPreview.turnkey_total_eur)}
                        </span>
                      </div>

                      <p style={{ margin: 0, fontSize: "0.81rem", color: "var(--vm-text-secondary)" }}>
                        {offerPreview.explanation_es}
                      </p>

                      <button
                        type="button"
                        className="vm-btn vm-btn-primary vm-btn-sm"
                        onClick={() => {
                          const topicsList = config.sections.forms_workflows.contact_topics ?? [];
                          if (topicsList.includes(offerPreview.suggested_topic_es)) {
                            setTopic(offerPreview.suggested_topic_es);
                          }
                          setMessage(offerPreview.courteous_message_es);
                          document.getElementById("cnt-msg")?.focus();
                        }}
                      >
                        Rellenar consulta con esta propuesta
                      </button>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleContactSubmit} style={{ display: "grid", gap: "12px" }}>
                <div>
                  <label htmlFor="cnt-name" style={{ display: "block", fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                    Nombre
                  </label>
                  <input
                    id="cnt-name"
                    required
                    className="vm-input"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="cnt-email" style={{ display: "block", fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                    Correo electrónico
                  </label>
                  <input
                    id="cnt-email"
                    type="email"
                    required
                    className="vm-input"
                    value={senderEmail}
                    onChange={(e) => setSenderEmail(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="cnt-phone" style={{ display: "block", fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                    Teléfono (opcional)
                  </label>
                  <input
                    id="cnt-phone"
                    type="tel"
                    required={Boolean(config.sections.forms_workflows.contact_require_phone)}
                    className="vm-input"
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="cnt-topic" style={{ display: "block", fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                    Motivo
                  </label>
                  <select
                    id="cnt-topic"
                    className="vm-select"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                  >
                    {(config.sections.forms_workflows.contact_topics ?? ["Información general"]).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cnt-msg" style={{ display: "block", fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                    Mensaje
                  </label>
                  <div
                    role="group"
                    aria-label=" Consultas rápidas sugeridas"
                    style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}
                  >
                    {[
                      {
                        testId: "btn-quick-msg-availability",
                        label: "¿Sigue disponible?",
                        text: `Hola, me interesa el ${vehicle.title} (${vehicle.year}) anunciado en ${vehicle.city || vehicle.province}. ¿Sigue disponible para coordinar una visita?`,
                      },
                      {
                        testId: "btn-quick-msg-history",
                        label: "Historial y libro",
                        text: `Hola, estoy valorando el ${vehicle.title} y querría confirmar si dispone de libro de mantenimiento sellado e informe de revisiones al día.`,
                      },
                      {
                        testId: "btn-quick-msg-tradein",
                        label: "Entregar vehículo",
                        text: `Hola, me interesa el ${vehicle.title}. ¿Valorarían la entrega de mi vehículo actual como parte de la operación?`,
                      },
                    ].map((tpl) => (
                      <button
                        key={tpl.testId}
                        type="button"
                        data-testid={tpl.testId}
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        style={{ minHeight: "32px", padding: "4px 10px", fontSize: "0.76rem" }}
                        onClick={() => {
                          setMessage(tpl.text);
                          document.getElementById("cnt-msg")?.focus();
                        }}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="cnt-msg"
                    required
                    rows={3}
                    maxLength={config.sections.forms_workflows.contact_max_message_chars ?? 1200}
                    className="vm-textarea"
                    placeholder="Indica tu consulta o disponibilidad para ver el vehículo..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>

                {contactStatus && (
                  <div
                    role="status"
                    style={{
                      fontSize: "0.85rem",
                      color: contactStatus.ok ? "var(--vm-brand-accent)" : "var(--vm-status-danger)",
                    }}
                  >
                    {contactStatus.text}
                  </div>
                )}

                <button type="submit" className="vm-btn vm-btn-primary" disabled={sending}>
                  {sending ? "Enviando..." : "Enviar consulta"}
                </button>
              </form>
            </section>
          )}

          {/* Canal discreto bajo demanda para reportar incidencias sobre el anuncio */}
          {isFeatureEnabled("abuse_reporting") && (
            <div>
              <button
                type="button"
                aria-expanded={reportOpen}
                className="vm-btn vm-btn-ghost"
                onClick={() => setReportOpen((v) => !v)}
                style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)", paddingLeft: 0 }}
              >
                <Flag size={14} aria-hidden="true" />
                <span>Reportar incidencia en este anuncio</span>
              </button>

              {reportOpen && (
                <form
                  onSubmit={handleReportSubmit}
                  className="vm-card"
                  style={{ marginTop: "8px", padding: "18px", display: "grid", gap: "10px" }}
                >
                  <div>
                    <label htmlFor="rep-reason" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Motivo del aviso
                    </label>
                    <select
                      id="rep-reason"
                      className="vm-select"
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                    >
                      <option value="datos_incorrectos">Ficha técnica incorrecta</option>
                      <option value="precio_enganoso">Precio o condiciones engañosas</option>
                      <option value="kilometraje_manipulado">Inconsistencia de kilometraje</option>
                      <option value="suplantacion">Fotografías o identidad dudosa</option>
                      <option value="otro">Otra incidencia</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="rep-details" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                      Detalle (mínimo 10 caracteres)
                    </label>
                    <textarea
                      id="rep-details"
                      required
                      minLength={10}
                      rows={2}
                      className="vm-textarea"
                      placeholder="Describe brevemente el error detectado..."
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                    />
                  </div>

                  {reportStatus && (
                    <div
                      role="status"
                      style={{
                        fontSize: "0.82rem",
                        color: reportStatus.ok ? "var(--vm-brand-accent)" : "var(--vm-status-danger)",
                      }}
                    >
                      {reportStatus.text}
                    </div>
                  )}

                  <div>
                    <button type="submit" className="vm-btn vm-btn-secondary" disabled={sendingReport}>
                      {sendingReport ? "Enviando..." : "Enviar aviso a moderación"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Vehículos similares calculados en servidor */}
      {similarVehicles.length > 0 && (
        <section
          data-testid="vm-similar-vehicles-section"
          aria-label="Vehículos similares disponibles"
          style={{ marginTop: "clamp(2.5rem, 5vw, 3.75rem)" }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              marginBottom: "18px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1.35rem" }}>Vehículos similares disponibles</h2>
            {similarVehicles.length >= 2 && isFeatureEnabled("vehicle_comparison") && (
              <button
                type="button"
                data-testid="btn-compare-all-similar"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                style={{ minHeight: "38px" }}
                onPointerEnter={() => void import("../components/CompareModal")}
                onFocus={() => void import("../components/CompareModal")}
                onClick={() => {
                  clearCompare();
                  addToCompare(vehicle);
                  similarVehicles.slice(0, 3).forEach((sim) => addToCompare(sim));
                  openCompareModal();
                }}
              >
                <Scale size={15} aria-hidden="true" />
                <span>
                  Comparar con las similares ({1 + similarVehicles.slice(0, 3).length})
                </span>
              </button>
            )}
          </div>
          <div className="vm-catalog-grid vm-stagger-grid">
            {similarVehicles.slice(0, 3).map((sim) => (
              <div key={sim.public_id} style={{ display: "grid", gap: "8px", alignContent: "start", minWidth: 0 }}>
                <VehicleCard
                  vehicle={sim}
                  onToggleFavorite={(pubId) => void handleToggleFavorite(pubId)}
                />
                {(sim.comparison_delta?.delta_badge_es || isFeatureEnabled("vehicle_comparison")) && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      padding: "8px 12px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      minWidth: 0,
                    }}
                  >
                    {sim.comparison_delta?.delta_badge_es && (
                      <span
                        className="vm-mono"
                        style={{
                          fontSize: "0.76rem",
                          fontWeight: 600,
                          color:
                            sim.comparison_delta.price_diff_eur < 0
                              ? "var(--vm-brand-accent)"
                              : "var(--vm-text-secondary)",
                        }}
                      >
                        {sim.comparison_delta.delta_badge_es}
                      </span>
                    )}
                    {isFeatureEnabled("vehicle_comparison") && (
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        style={{ fontSize: "0.78rem", minHeight: "34px", padding: "4px 10px" }}
                        onClick={() => {
                          clearCompare();
                          addToCompare(vehicle);
                          addToCompare(sim);
                          openCompareModal();
                        }}
                      >
                        <Scale size={14} aria-hidden="true" />
                        <span>Comparar frente a esta unidad</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Visor modal de fotografía ampliada con navegación por teclado */}
      {lightboxOpen && activeImage && (
        <div
          className="vm-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 96,
            backgroundColor: "rgba(3, 6, 4, 0.92)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Fotografía ampliada de ${vehicle.title}`}
            onTouchStart={handleGalleryTouchStart}
            onTouchEnd={handleGalleryTouchEnd}
            style={{ position: "relative", maxWidth: "1080px", width: "100%", touchAction: "pan-y" }}
          >
            <div
              style={{
                position: "absolute",
                top: "12px",
                right: "12px",
                zIndex: 2,
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              {galleryUrls.length > 1 && (
                <span
                  className="vm-mono"
                  style={{
                    padding: "6px 10px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "#070B09",
                    border: "1px solid var(--vm-border-subtle)",
                    fontSize: "0.78rem",
                    color: "var(--vm-text-primary)",
                  }}
                >
                  {activePhotoIndex + 1} / {galleryUrls.length}
                </span>
              )}
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Cerrar fotografía ampliada"
                className="vm-btn vm-btn-secondary"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {galleryUrls.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => stepLightbox(-1)}
                  aria-label="Fotografía anterior"
                  className="vm-btn vm-btn-secondary"
                  style={{
                    position: "absolute",
                    left: "12px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    zIndex: 2,
                  }}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => stepLightbox(1)}
                  aria-label="Fotografía siguiente"
                  className="vm-btn vm-btn-secondary"
                  style={{
                    position: "absolute",
                    right: "12px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    zIndex: 2,
                  }}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </>
            )}

            <img
              src={activeImage}
              alt={vehicle.title}
              style={{
                width: "100%",
                maxHeight: "84vh",
                objectFit: "contain",
                borderRadius: "var(--vm-radius-lg)",
              }}
            />
          </div>
        </div>
      )}

      {/* Modal de edición directa para el Administrador */}
      {isAdmin && adminEditOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdminEditOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 95,
            backgroundColor: "rgba(3, 6, 4, 0.84)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Editar vehículo como administrador"
            className="vm-card"
            style={{ width: "min(560px, 100%)", padding: "24px", display: "grid", gap: "14px" }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Editar anuncio (Administrador)</h2>
              <button
                type="button"
                className="vm-btn vm-btn-ghost"
                aria-label="Cerrar edición"
                onClick={() => setAdminEditOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAdminSave} style={{ display: "grid", gap: "12px" }}>
              <div>
                <label htmlFor="adm-ed-title" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Título
                </label>
                <input
                  id="adm-ed-title"
                  required
                  className="vm-input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label htmlFor="adm-ed-price" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Precio (€)
                  </label>
                  <input
                    id="adm-ed-price"
                    type="number"
                    required
                    className="vm-input"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="adm-ed-km" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                    Kilometraje (km)
                  </label>
                  <input
                    id="adm-ed-km"
                    type="number"
                    required
                    className="vm-input"
                    value={editMileage}
                    onChange={(e) => setEditMileage(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="adm-ed-status" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Estado de visibilidad
                </label>
                <select
                  id="adm-ed-status"
                  className="vm-select"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                >
                  <option value="published">Publicado</option>
                  <option value="draft">Borrador (oculto a usuarios)</option>
                  <option value="pending_moderation">Pendiente de revisión</option>
                  <option value="sold">Vendido</option>
                  <option value="archived">Archivado</option>
                </select>
              </div>

              <div>
                <label htmlFor="adm-ed-desc" style={{ display: "block", fontSize: "0.8rem", marginBottom: "4px" }}>
                  Descripción
                </label>
                <textarea
                  id="adm-ed-desc"
                  rows={4}
                  className="vm-textarea"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button type="button" className="vm-btn vm-btn-ghost" onClick={() => setAdminEditOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="vm-btn vm-btn-primary">
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barra inferior fija de acción rápida optimizada para pulgar en dispositivos móviles */}
      {showMobileCtaBar && (
        <div
          role="region"
          aria-label="Acciones rápidas del vehículo"
          className="vm-mobile-vehicle-cta-bar"
        >
          <div style={{ minWidth: 0 }}>
            <div
              className="vm-mono"
              style={{
                fontWeight: 700,
                fontSize: "1.05rem",
                color: "var(--vm-brand-accent)",
                whiteSpace: "nowrap",
              }}
            >
              {formatPrice(vehicle.price_eur)}
            </div>
            {typeof vehicle.monthly_from_eur === "number" && vehicle.monthly_from_eur > 0 && (
              <div
                className="vm-mono"
                style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)", whiteSpace: "nowrap" }}
              >
                Desde {formatPrice(vehicle.monthly_from_eur)}/mes
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            {isFeatureEnabled("appointment_booking") && vehicle.status === "published" && (
              <button
                type="button"
                className="vm-btn vm-btn-secondary"
                style={{ minHeight: "42px", padding: "6px 12px", fontSize: "0.84rem" }}
                onClick={() => {
                  setCalcTab("appointment");
                  setTimeout(() => {
                    document
                      .getElementById("appt-kind")
                      ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
                  }, 60);
                }}
              >
                <Calendar size={15} aria-hidden="true" />
                <span>Cita</span>
              </button>
            )}

            {isFeatureEnabled("seller_contact") && (
              <button
                type="button"
                className="vm-btn vm-btn-primary"
                style={{ minHeight: "42px", padding: "6px 14px", fontSize: "0.85rem" }}
                onClick={() => {
                  const section = document.getElementById("vm-seller-contact-section");
                  section?.scrollIntoView?.({ behavior: "smooth", block: "start" });
                  const input = document.getElementById("cnt-name") as HTMLInputElement | null;
                  input?.focus();
                }}
              >
                <span>Consultar</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
