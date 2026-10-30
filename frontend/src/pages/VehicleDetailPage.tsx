import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Expand,
  FileCheck2,
  Flag,
  Heart,
  MapPin,
  Scale,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";
import { TransferCostCalculator } from "../components/TransferCostCalculator";
import { FinancingSimulator } from "../components/FinancingSimulator";
import { VehicleCard } from "../components/VehicleCard";
import type {
  AnnualOwnershipCostResponse,
  AvailableAppointmentSlot,
  ListingSummarySheet,
  PersonalEconomyCheckResponse,
  SafePurchaseDossierResponse,
  TradeInUpgradeQuoteResponse,
  VehicleInspectionGuideResponse,
  VehicleListing,
  ZbeMobilityCheckResponse,
} from "../types/domain";

export const VehicleDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { config, metadata, formatPrice, formatMileage, isFeatureEnabled, uiLabel } = usePlatform();
  const { user } = useAuth();
  const { toggleCompare, isCompared } = useCompare();
  const navigate = useNavigate();

  const [vehicle, setVehicle] = useState<VehicleListing | null>(null);
  const [activeImage, setActiveImage] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [senderName, setSenderName] = useState(user?.full_name ?? "");
  const [senderEmail, setSenderEmail] = useState(user?.email ?? "");
  const [senderPhone, setSenderPhone] = useState(user?.phone ?? "");
  const [topic, setTopic] = useState(
    config.sections.forms_workflows.contact_topics[0] ?? "Solicitud de información general"
  );
  const [message, setMessage] = useState("");
  const [contactStatus, setContactStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  // Reserva de cita / prueba dinámica
  const [showApptForm, setShowApptForm] = useState(false);
  const [apptKind, setApptKind] = useState("prueba_dinamica");
  const [apptDate, setApptDate] = useState("");
  const [apptName, setApptName] = useState(user?.full_name ?? "");
  const [apptEmail, setApptEmail] = useState(user?.email ?? "");
  const [apptPhone, setApptPhone] = useState(user?.phone ?? "");
  const [apptNotes, setApptNotes] = useState("");
  const [apptStatus, setApptStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Reporte antifraude
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState("kilometraje_manipulado");
  const [reportDetails, setReportDetails] = useState("");
  const [reportStatus, setReportStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Hoja Informativa de Compra Segura (100 % Backend)
  const [dossier, setDossier] = useState<SafePurchaseDossierResponse | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // Resumen Claro en Español para compartir o guardar (100 % Backend)
  const [summarySheet, setSummarySheet] = useState<ListingSummarySheet | null>(null);
  const [loadingSummarySheet, setLoadingSummarySheet] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);

  // Coste Anual de Mantenimiento y Uso (TCO 100 % Backend)
  const [annualKm, setAnnualKm] = useState(15000);
  const [tcoData, setTcoData] = useState<AnnualOwnershipCostResponse | null>(null);
  const [loadingTco, setLoadingTco] = useState(false);

  // Entrega de vehículo actual como parte de pago (100 % Backend)
  const [showTradeIn, setShowTradeIn] = useState(false);
  const [tradeBrandSlug, setTradeBrandSlug] = useState("porsche");
  const [tradeModelName, setTradeModelName] = useState("");
  const [tradeYear, setTradeYear] = useState(2020);
  const [tradeMileageKm, setTradeMileageKm] = useState(65000);
  const [tradePowerCv, setTradePowerCv] = useState(150);
  const [tradeFuel, setTradeFuel] = useState("Gasolina");
  const [tradeTrans, setTradeTrans] = useState("Automático");
  const [tradeQuote, setTradeQuote] = useState<TradeInUpgradeQuoteResponse | null>(null);
  const [loadingTradeIn, setLoadingTradeIn] = useState(false);

  // Alternativas similares recomendadas por el servidor
  const [similarVehicles, setSimilarVehicles] = useState<VehicleListing[]>([]);

  // Guía mecánica personalizada y huecos libres de cita (100 % Backend)
  const [inspectionGuide, setInspectionGuide] = useState<VehicleInspectionGuideResponse | null>(null);
  const [showInspectionGuide, setShowInspectionGuide] = useState(false);
  const [availableSlots, setAvailableSlots] = useState<AvailableAppointmentSlot[]>([]);

  // Visor modal accesible de fotografías ampliadas (Lightbox)
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Comprobador 100 % Backend de Economía Mensual Real
  const [netIncomeEur, setNetIncomeEur] = useState(2800);
  const [econDownPaymentEur, setEconDownPaymentEur] = useState(4500);
  const [economyCheck, setEconomyCheck] = useState<PersonalEconomyCheckResponse | null>(null);
  const [loadingEconomy, setLoadingEconomy] = useState(false);

  // Comprobador 100 % Backend de Movilidad Urbana ZBE y Ahorro SER / IVTM
  const [zbeCity, setZbeCity] = useState("Madrid");
  const [zbeStreetParking, setZbeStreetParking] = useState(true);
  const [zbeResult, setZbeResult] = useState<ZbeMobilityCheckResponse | null>(null);
  const [loadingZbe, setLoadingZbe] = useState(false);
  const [notFoundQuery, setNotFoundQuery] = useState("");

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setLightboxOpen(false);
      } else if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
        const imgs = vehicle?.images ?? [];
        if (imgs.length <= 1) return;
        const idx = imgs.findIndex((i) => i.image_url === activeImage);
        const cur = idx >= 0 ? idx : 0;
        const next = ev.key === "ArrowRight" ? (cur + 1) % imgs.length : (cur - 1 + imgs.length) % imgs.length;
        setActiveImage(imgs[next].image_url);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxOpen, vehicle, activeImage]);

  useEffect(() => {
    if (user) {
      setSenderName((prev) => prev || user.full_name);
      setSenderEmail((prev) => prev || user.email);
      setSenderPhone((prev) => prev || user.phone);
    }
  }, [user]);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setNotFound(false);
    setSimilarVehicles([]);
    void (async () => {
      try {
        const res = await apiRequest<VehicleListing>(`/api/v1/catalog/listings/${slug}/`);
        setVehicle(res);
        setActiveImage(res.images?.[0]?.image_url || res.primary_image);
        try {
          const [simRes, guideRes] = await Promise.all([
            apiRequest<{ results?: VehicleListing[] }>(`/api/v1/catalog/listings/${slug}/similar/`),
            res.status === "published"
              ? apiRequest<VehicleInspectionGuideResponse>(`/api/v1/catalog/listings/${slug}/inspection-guide/`)
              : Promise.resolve(null),
          ]);
          setSimilarVehicles(simRes.results ?? []);
          if (guideRes && Array.isArray(guideRes.inspection_points)) {
            setInspectionGuide(guideRes);
          } else {
            setInspectionGuide(null);
          }
        } catch {
          setSimilarVehicles([]);
          setInspectionGuide(null);
        }
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  if (loading) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-panel">Cargando ficha técnica...</div>
      </div>
    );
  }

  if (notFound || !vehicle) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)", paddingBottom: "var(--vm-space-7)" }}>
        <div className="vm-panel" style={{ maxWidth: "660px", marginInline: "auto", display: "grid", gap: "14px" }}>
          <div>
            <span className="vm-badge vm-badge-accent">Anuncio finalizado o dirección incorrecta</span>
            <h1 style={{ fontSize: "1.75rem", marginTop: "10px", marginBottom: "6px" }}>
              Vehículo no disponible actualmente
            </h1>
            <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
              Esta unidad puede haberse vendido o retirado. Busca directamente una alternativa verificada en nuestro catálogo.
            </p>
          </div>
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              const qTrim = notFoundQuery.trim();
              navigate(qTrim ? `/catalogo?q=${encodeURIComponent(qTrim)}` : "/catalogo");
            }}
            style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}
          >
            <input
              type="search"
              aria-label="Buscar otro vehículo en el catálogo"
              placeholder="Ej. Porsche Taycan, BMW GS, Madrid, Cáceres..."
              className="vm-input"
              style={{ flex: "1 1 240px" }}
              value={notFoundQuery}
              onChange={(e) => setNotFoundQuery(e.target.value)}
            />
            <button type="submit" className="vm-btn vm-btn-primary">
              Buscar alternativas
            </button>
          </form>
          <div>
            <Link to="/catalogo" className="vm-btn vm-btn-secondary vm-btn-sm">
              Ver todo el catálogo disponible
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const categoryAttrs = metadata.dynamicAttributes.filter(
    (a) => a.category_slug === vehicle.category_slug
  );
  const formsCfg = config.sections.forms_workflows;
  const powerUnit = config.sections.regional.power_unit || "CV";
  const gallery =
    vehicle.images && vehicle.images.length > 0
      ? vehicle.images
      : [{ id: 0, image_url: vehicle.primary_image, alt_text: vehicle.title, width: 1600, height: 1000, display_order: 1 }];

  const handleToggleFav = async () => {
    if (!user) {
      navigate("/acceso");
      return;
    }
    const res = await apiRequest<{ favorited: boolean }>("/api/v1/favorites/", {
      method: "POST",
      body: { listing_public_id: vehicle.public_id },
    });
    setVehicle({ ...vehicle, is_favorited: res.favorited });
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setContactStatus(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/v1/catalog/listings/${vehicle.slug}/contact/`,
        {
          method: "POST",
          idempotencyKey: `contact-${vehicle.slug}-${senderEmail}-${message.slice(0, 24)}`,
          body: {
            sender_name: senderName,
            sender_email: senderEmail,
            sender_phone: senderPhone,
            topic,
            message,
          },
        }
      );
      setContactStatus({ ok: true, text: res.message });
      setMessage("");
    } catch (err) {
      setContactStatus({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo enviar la solicitud.",
      });
    } finally {
      setSending(false);
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setApptStatus(null);
    try {
      const isoDate = apptDate.includes("Z") || apptDate.includes("+") ? apptDate : `${apptDate}:00Z`;
      await apiRequest(`/api/v1/catalog/listings/${vehicle.slug}/appointments/`, {
        method: "POST",
        idempotencyKey: `appt-${vehicle.slug}-${apptEmail}-${isoDate}`,
        body: {
          appointment_kind: apptKind,
          scheduled_for: isoDate,
          requester_name: apptName,
          requester_email: apptEmail,
          requester_phone: apptPhone,
          notes: apptNotes,
        },
      });
      setApptStatus({
        ok: true,
        text: "Solicitud de cita registrada. El vendedor confirmará el tramo horario.",
      });
      setApptNotes("");
    } catch (err) {
      setApptStatus({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No fue posible reservar ese tramo horario.",
      });
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportStatus(null);
    try {
      await apiRequest(`/api/v1/catalog/listings/${vehicle.slug}/report/`, {
        method: "POST",
        body: { reason: reportReason, details: reportDetails },
      });
      setReportStatus({
        ok: true,
        text: "Reporte enviado al equipo de moderación y confianza.",
      });
      setReportDetails("");
    } catch (err) {
      setReportStatus({
        ok: false,
        text: err instanceof ApiRequestError ? err.message : "No se pudo registrar el reporte.",
      });
    }
  };

  const jsonLd = config.sections.seo.enable_vehicle_jsonld
    ? {
        "@context": "https://schema.org",
        "@type": "Vehicle",
        name: vehicle.title,
        brand: { "@type": "Brand", name: vehicle.brand_name },
        model: vehicle.model_name,
        vehicleModelDate: String(vehicle.year),
        mileageFromOdometer: {
          "@type": "QuantitativeValue",
          value: vehicle.mileage_km,
          unitCode: "KMT",
        },
        offers: {
          "@type": "Offer",
          price: vehicle.price_eur,
          priceCurrency: config.sections.regional.currency_code || "EUR",
          availability:
            vehicle.status === "published"
              ? "https://schema.org/InStock"
              : "https://schema.org/SoldOut",
        },
      }
    : null;

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}

      <div style={{ marginBottom: "var(--vm-space-4)" }}>
        <Link
          to="/catalogo"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            color: "var(--vm-text-secondary)",
            fontSize: "0.9375rem",
            fontWeight: 500,
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Volver al listado</span>
        </Link>
      </div>

      <div className="vm-detail-grid">
        {/* Bloque 1: Galería fotográfica y resumen técnico rápido */}
        <div className="vm-detail-gallery">
          <div
            style={{
              position: "relative",
              borderRadius: "var(--vm-radius-lg)",
              overflow: "hidden",
              border: "1px solid var(--vm-border-subtle)",
              backgroundColor: "var(--vm-bg-elevated)",
              aspectRatio: "16 / 10",
              marginBottom: "12px",
            }}
          >
            {(activeImage || vehicle.primary_image) ? (
              <>
                <img
                  src={activeImage || vehicle.primary_image}
                  alt={vehicle.title}
                  onClick={() => setLightboxOpen(true)}
                  style={{ width: "100%", height: "100%", objectFit: "cover", cursor: "zoom-in" }}
                />
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Ampliar fotografías del vehículo"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  style={{
                    position: "absolute",
                    right: "12px",
                    bottom: "12px",
                    backgroundColor: "var(--vm-bg-primary)",
                    borderColor: "var(--vm-border-strong)",
                  }}
                >
                  <Expand size={15} aria-hidden="true" />
                  <span>Ampliar fotos{gallery.length > 1 ? ` (${gallery.length})` : ""}</span>
                </button>
              </>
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
          </div>

          {gallery.length > 1 && (
            <div style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "8px" }}>
              {gallery.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(img.image_url)}
                  aria-label={`Mostrar imagen: ${img.alt_text || vehicle.title}`}
                  style={{
                    padding: 0,
                    width: "96px",
                    height: "64px",
                    borderRadius: "var(--vm-radius-md)",
                    overflow: "hidden",
                    border:
                      activeImage === img.image_url
                        ? "2px solid var(--vm-brand-accent)"
                        : "1px solid var(--vm-border-subtle)",
                    cursor: "pointer",
                    background: "none",
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={img.image_url}
                    alt={img.alt_text || vehicle.title}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </button>
              ))}
            </div>
          )}

          {/* Resumen visual instantáneo de datos clave */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))",
              gap: "10px",
              marginTop: "var(--vm-space-4)",
            }}
          >
            {[
              { k: "Año", v: String(vehicle.year) },
              { k: "Kilometraje", v: formatMileage(vehicle.mileage_km) },
              { k: "Potencia", v: `${vehicle.power_cv} ${powerUnit}` },
              {
                k: "Transmisión",
                v: vehicle.transmission === "automatico" ? "Automático" : "Manual",
              },
            ].map((kpi) => (
              <div
                key={kpi.k}
                style={{
                  padding: "8px 0",
                  borderBottom: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>{kpi.k}</div>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "0.95rem", marginTop: "2px" }}>
                  {kpi.v}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bloque 2: Resumen comercial, precio (h1), ZBE y contacto — primero tras la foto en móvil y columna derecha en escritorio */}
        <aside className="vm-panel vm-sticky-aside vm-detail-aside">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
            <span className="vm-badge">{vehicle.category_name}</span>
            {vehicle.status === "sold" && <span className="vm-badge vm-badge-sold">Vendido</span>}
            {vehicle.status === "pending_moderation" && (
              <span className="vm-badge">Pendiente de revisión</span>
            )}
            {vehicle.environmental_badge && (
              <span className="vm-badge vm-badge-accent">{vehicle.environmental_badge.label}</span>
            )}
            {vehicle.commercial_tags.map((tag) => (
              <span key={tag} className="vm-badge vm-badge-accent">
                {tag}
              </span>
            ))}
          </div>

          <h1 style={{ fontSize: "1.6rem", marginBottom: vehicle.version_label ? "4px" : "10px" }}>
            {vehicle.title}
          </h1>
          {vehicle.version_label && (
            <div style={{ fontSize: "0.9rem", color: "var(--vm-text-secondary)", marginBottom: "12px" }}>
              Versión: <strong style={{ color: "var(--vm-text-primary)" }}>{vehicle.version_label}</strong>
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: "12px",
              marginBottom: "12px",
              paddingBottom: "12px",
              borderBottom: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div
              className="vm-mono"
              style={{
                fontSize: "2rem",
                fontWeight: 700,
                color: "var(--vm-accent-ink)",
                lineHeight: 1.1,
              }}
            >
              {formatPrice(vehicle.price_eur)}
            </div>
            {vehicle.monthly_from_eur && vehicle.monthly_from_eur > 0 ? (
              <div style={{ textAlign: "right" }}>
                <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1rem" }}>
                  Desde {formatPrice(vehicle.monthly_from_eur)}/mes
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                  Cuota orientativa sin entrada obligatoria
                </div>
              </div>
            ) : null}
          </div>

          {vehicle.status === "published" && (
            <div style={{ marginBottom: "14px" }}>
              <a
                href="#contacto-vendedor"
                className="vm-btn vm-btn-primary"
                style={{ width: "100%" }}
              >
                Contactar o reservar prueba
              </a>
            </div>
          )}

          {vehicle.price_indicator && (
            <div
              style={{
                marginBottom: "14px",
                padding: "10px 0",
                borderTop: "1px solid var(--vm-border-subtle)",
                borderBottom: "1px solid var(--vm-border-subtle)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                <span className="vm-badge vm-badge-accent">{vehicle.price_indicator.label}</span>
                <span className="vm-mono" style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                  Ref. segmento: {formatPrice(vehicle.price_indicator.reference_eur)}
                </span>
              </div>
              <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
                {vehicle.price_indicator.explanation_es}
              </div>
            </div>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              color: "var(--vm-text-secondary)",
              fontSize: "0.9375rem",
              marginBottom: "18px",
            }}
          >
            <MapPin size={16} aria-hidden="true" />
            <span>
              {vehicle.city} ({vehicle.province}) ·{" "}
              {vehicle.seller?.seller_type === "professional" ? "Vendedor profesional" : "Particular"}:{" "}
              <strong>{vehicle.seller?.display_name}</strong>
            </span>
          </div>

          <div style={{ display: "flex", gap: "10px", marginBottom: "20px" }}>
            {isFeatureEnabled("favorites") && (
              <button
                type="button"
                onClick={() => void handleToggleFav()}
                className="vm-btn vm-btn-secondary vm-btn-sm"
                style={{ flex: 1 }}
              >
                <Heart
                  size={16}
                  aria-hidden="true"
                  fill={vehicle.is_favorited ? "currentColor" : "none"}
                />
                <span>{vehicle.is_favorited ? "Guardado" : "Guardar favorito"}</span>
              </button>
            )}

            {isFeatureEnabled("vehicle_comparison") && (
              <button
                type="button"
                onClick={() => toggleCompare(vehicle)}
                className={`vm-btn vm-btn-sm ${
                  isCompared(vehicle.public_id) ? "vm-btn-primary" : "vm-btn-secondary"
                }`}
                style={{ flex: 1 }}
              >
                <Scale size={16} aria-hidden="true" />
                <span>{isCompared(vehicle.public_id) ? "En comparador" : "Comparar"}</span>
              </button>
            )}
          </div>

          {vehicle.environmental_badge?.zbe_summary && (
            <div
              style={{
                borderTop: "1px solid var(--vm-border-subtle)",
                borderBottom: "1px solid var(--vm-border-subtle)",
                padding: "12px 0",
                marginBottom: "16px",
                display: "grid",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                <strong style={{ color: "var(--vm-text-primary)" }}>Movilidad urbana ZBE:</strong>{" "}
                {vehicle.environmental_badge.zbe_summary}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "8px", alignItems: "end" }}>
                <div className="vm-field">
                  <label htmlFor="zbe-city-select" className="vm-label" style={{ fontSize: "0.8rem" }}>
                    Tu ciudad habitual
                  </label>
                  <select
                    id="zbe-city-select"
                    className="vm-select"
                    value={zbeCity}
                    onChange={(e) => setZbeCity(e.target.value)}
                  >
                    {["Madrid", "Barcelona", "Cáceres", "Valencia", "Sevilla", "Bilbao", "Zaragoza", "Málaga"].map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.8rem",
                    color: "var(--vm-text-secondary)",
                    minHeight: "44px",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={zbeStreetParking}
                    onChange={(e) => setZbeStreetParking(e.target.checked)}
                  />
                  <span>Aparco en calle</span>
                </label>
              </div>

              <button
                type="button"
                disabled={loadingZbe}
                className="vm-btn vm-btn-secondary vm-btn-sm"
                style={{ width: "100%" }}
                onClick={async () => {
                  setLoadingZbe(true);
                  try {
                    const res = await apiRequest<ZbeMobilityCheckResponse>(
                      `/api/v1/catalog/listings/${vehicle.slug}/zbe-mobility-check/`,
                      {
                        method: "POST",
                        body: { city: zbeCity, parks_on_street: zbeStreetParking },
                      }
                    );
                    setZbeResult(res);
                  } finally {
                    setLoadingZbe(false);
                  }
                }}
              >
                {loadingZbe ? "Consultando ordenanza ZBE..." : "Comprobar ZBE y ahorro en mi ciudad"}
              </button>

              {zbeResult && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "var(--vm-radius-md)",
                    backgroundColor: "var(--vm-bg-surface)",
                    border: "1px solid var(--vm-border-strong)",
                    display: "grid",
                    gap: "6px",
                    fontSize: "0.84rem",
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "6px", alignItems: "center" }}>
                    <strong style={{ color: "var(--vm-accent-ink)" }}>{zbeResult.verdict_title_es}</strong>
                    {zbeResult.estimated_annual_urban_saving_eur > 0 && (
                      <span className="vm-badge vm-badge-accent vm-mono">
                        Ahorro ~{formatPrice(zbeResult.estimated_annual_urban_saving_eur)}/año
                      </span>
                    )}
                  </div>
                  <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>{zbeResult.explanation_es}</p>
                  <div className="vm-mono" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                    Parquímetro SER/ORA: -{zbeResult.ser_parking_discount_pct} % · Impuesto municipal IVTM: -{zbeResult.ivtm_tax_discount_pct} %
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ marginBottom: "16px" }}>
            <button
              type="button"
              disabled={loadingDossier}
              onClick={async () => {
                if (dossier) {
                  setDossier(null);
                  return;
                }
                setLoadingDossier(true);
                try {
                  const res = await apiRequest<SafePurchaseDossierResponse>(
                    `/api/v1/catalog/listings/${vehicle.slug}/dossier/`,
                    {
                      method: "POST",
                      body: {
                        region: vehicle.province || "Madrid",
                        sale_mode: vehicle.seller?.seller_type === "professional" ? "professional" : "private",
                        down_payment_pct: 20,
                        months: 60,
                      },
                    }
                  );
                  setDossier(res);
                } catch {
                  // Ignorar si la ficha no está disponible
                } finally {
                  setLoadingDossier(false);
                }
              }}
              className="vm-btn vm-btn-secondary vm-btn-sm"
              style={{ width: "100%" }}
            >
              <FileCheck2 size={16} aria-hidden="true" />
              <span>{dossier ? "Ocultar hoja de compra segura" : "Ver hoja de compra segura"}</span>
            </button>

            {dossier && (
              <div
                className="vm-alert"
                style={{ marginTop: "12px", display: "grid", gap: "10px" }}
              >
                <div style={{ fontWeight: 700 }}>
                  Guía paso a paso para comprar este vehículo sin riesgos
                </div>
                <div className="vm-mono" style={{ fontSize: "0.85rem", color: "var(--vm-accent-ink)" }}>
                  Total llave en mano ({dossier.quote.transfer.region}):{" "}
                  {formatPrice(dossier.quote.transfer.total_acquisition_eur)} · Cuota orientativa:{" "}
                  {formatPrice(dossier.quote.financing.monthly_installment_eur)}/mes
                </div>
                <ol style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "8px", fontSize: "0.85rem" }}>
                  {dossier.buyer_checklist.map((item) => (
                    <li key={item.step}>
                      <strong>{item.title}:</strong> {item.detail}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div style={{ marginTop: "8px" }}>
              <button
                type="button"
                disabled={loadingSummarySheet}
                onClick={async () => {
                  if (summarySheet) {
                    setSummarySheet(null);
                    setSummaryCopied(false);
                    return;
                  }
                  setLoadingSummarySheet(true);
                  setSummaryCopied(false);
                  try {
                    const sheet = await apiRequest<ListingSummarySheet>(
                      `/api/v1/catalog/listings/${vehicle.slug}/summary-sheet/`
                    );
                    if (sheet && typeof sheet.plain_text_summary_es === "string") {
                      setSummarySheet(sheet);
                    }
                  } catch {
                    // Ignorar si no disponible
                  } finally {
                    setLoadingSummarySheet(false);
                  }
                }}
                className="vm-btn vm-btn-secondary vm-btn-sm"
                style={{ width: "100%" }}
              >
                <span>
                  {summarySheet
                    ? "Ocultar resumen claro"
                    : "Resumen claro para compartir o guardar"}
                </span>
              </button>

              {summarySheet && (
                <div
                  className="vm-alert"
                  style={{ marginTop: "10px", display: "grid", gap: "10px", fontSize: "0.85rem" }}
                >
                  <div style={{ fontWeight: 700 }}>
                    Ficha resumida en español claro lista para enviar o guardar
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      fontFamily: "var(--vm-font-mono)",
                      fontSize: "0.8rem",
                      color: "var(--vm-text-primary)",
                    }}
                  >
                    {summarySheet.plain_text_summary_es}
                  </pre>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard?.writeText(summarySheet.plain_text_summary_es);
                        } catch {
                          // Fallback silencioso en entornos restringidos
                        }
                        setSummaryCopied(true);
                      }}
                      className="vm-btn vm-btn-primary vm-btn-sm"
                    >
                      Copiar resumen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([summarySheet.plain_text_summary_es], {
                          type: "text/plain;charset=utf-8",
                        });
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = summarySheet.filename || `resumen-${vehicle.slug}.txt`;
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                        URL.revokeObjectURL(url);
                      }}
                      className="vm-btn vm-btn-secondary vm-btn-sm"
                    >
                      Descargar resumen (.txt)
                    </button>
                    {summaryCopied && (
                      <span
                        role="status"
                        style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--vm-accent-ink)" }}
                      >
                        Resumen copiado al portapapeles
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {inspectionGuide && inspectionGuide.inspection_points.length > 0 && (
              <div style={{ marginTop: "8px" }}>
                <button
                  type="button"
                  onClick={() => setShowInspectionGuide((v) => !v)}
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  style={{ width: "100%" }}
                >
                  <ShieldCheck size={16} aria-hidden="true" />
                  <span>
                    {showInspectionGuide
                      ? "Ocultar puntos a revisar"
                      : "Qué revisar en este vehículo antes de comprar"}
                  </span>
                </button>

                {showInspectionGuide && (
                  <div
                    className="vm-alert"
                    style={{ marginTop: "10px", display: "grid", gap: "10px", fontSize: "0.86rem" }}
                  >
                    <p style={{ margin: 0, fontWeight: 600 }}>{inspectionGuide.powertrain_summary_es}</p>
                    <ul style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "8px" }}>
                      {inspectionGuide.inspection_points.map((pt) => (
                        <li key={pt.area}>
                          <strong>{pt.area}:</strong> {pt.what_to_look_for_es}{" "}
                          <span style={{ color: "var(--vm-text-secondary)" }}>({pt.why_it_matters_es})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <hr className="vm-divider" />

          {vehicle.status !== "published" ? (
            <div className="vm-alert">
              Este vehículo figura actualmente en estado <strong>{vehicle.status}</strong> y no admite nuevas solicitudes comerciales públicas.
            </div>
          ) : !isFeatureEnabled("seller_contact") ? (
            <div className="vm-alert">
              El canal de contacto directo está temporalmente deshabilitado por el administrador.
            </div>
          ) : (
            <form id="contacto-vendedor" onSubmit={handleContactSubmit} style={{ display: "grid", gap: "14px" }}>
              <h2 style={{ marginTop: 0, fontSize: "1.2rem" }}>
                {uiLabel("cta_contact_seller", "Solicitar información al vendedor")}
              </h2>

              {contactStatus && (
                <div
                  role="alert"
                  className={`vm-alert ${contactStatus.ok ? "vm-alert-success" : "vm-alert-error"}`}
                >
                  {contactStatus.text}
                </div>
              )}

              <div className="vm-field">
                <label htmlFor="c-name" className="vm-label">
                  Nombre y apellidos
                </label>
                <input
                  id="c-name"
                  type="text"
                  required
                  className="vm-input"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="c-email" className="vm-label">
                  Correo electrónico
                </label>
                <input
                  id="c-email"
                  type="email"
                  required
                  className="vm-input"
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="c-phone" className="vm-label">
                  Teléfono {formsCfg.contact_require_phone ? "(obligatorio)" : "(opcional)"}
                </label>
                <input
                  id="c-phone"
                  type="tel"
                  required={formsCfg.contact_require_phone}
                  className="vm-input"
                  placeholder="+34 600 000 000"
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="c-topic" className="vm-label">
                  Motivo de la consulta
                </label>
                <select
                  id="c-topic"
                  className="vm-select"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                >
                  {formsCfg.contact_topics.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="vm-field">
                <label htmlFor="c-message" className="vm-label">
                  Mensaje
                </label>
                {inspectionGuide &&
                  Array.isArray(inspectionGuide.suggested_questions_es) &&
                  inspectionGuide.suggested_questions_es.length > 0 && (
                    <div style={{ display: "grid", gap: "6px", marginBottom: "8px" }}>
                      <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                        Preguntas rápidas sugeridas (pulsa una para escribirla automáticamente):
                      </span>
                      <div style={{ display: "grid", gap: "6px" }}>
                        {inspectionGuide.suggested_questions_es.map((q) => (
                          <button
                            key={q}
                            type="button"
                            className="vm-btn vm-btn-secondary vm-btn-sm"
                            style={{
                              fontSize: "0.8rem",
                              textAlign: "left",
                              whiteSpace: "normal",
                              justifyContent: "flex-start",
                              lineHeight: 1.35,
                              paddingBlock: "8px",
                              width: "100%",
                            }}
                            onClick={() =>
                              setMessage((prev) => (prev.trim() ? `${prev.trim()}\n${q}` : q))
                            }
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                <textarea
                  id="c-message"
                  required
                  minLength={12}
                  maxLength={formsCfg.contact_max_message_chars}
                  className="vm-textarea"
                  placeholder="Indique su disponibilidad para visita o consulta específica sobre el vehículo..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              <button type="submit" disabled={sending} className="vm-btn vm-btn-primary">
                {sending ? "Enviando consulta..." : "Enviar consulta al vendedor"}
              </button>
            </form>
          )}

          {vehicle.status === "published" && isFeatureEnabled("appointment_booking") && (
            <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid var(--vm-border-subtle)" }}>
              <button
                type="button"
                onClick={async () => {
                  const nextOpen = !showApptForm;
                  setShowApptForm(nextOpen);
                  if (nextOpen && availableSlots.length === 0) {
                    try {
                      const slotRes = await apiRequest<{ slots?: AvailableAppointmentSlot[] }>(
                        `/api/v1/catalog/listings/${vehicle.slug}/available-slots/`
                      );
                      setAvailableSlots(Array.isArray(slotRes.slots) ? slotRes.slots : []);
                    } catch {
                      setAvailableSlots([]);
                    }
                  }
                }}
                className="vm-btn vm-btn-secondary vm-btn-sm"
                style={{ width: "100%" }}
              >
                <Calendar size={16} aria-hidden="true" />
                <span>Reservar cita o prueba</span>
              </button>

              {showApptForm && (
                <form onSubmit={handleBookAppointment} style={{ display: "grid", gap: "12px", marginTop: "14px" }}>
                  {apptStatus && (
                    <div
                      role="alert"
                      className={`vm-alert ${apptStatus.ok ? "vm-alert-success" : "vm-alert-error"}`}
                    >
                      {apptStatus.text}
                    </div>
                  )}

                  <div className="vm-field">
                    <label htmlFor="appt-kind" className="vm-label">
                      Modalidad de cita
                    </label>
                    <select
                      id="appt-kind"
                      className="vm-select"
                      value={apptKind}
                      onChange={(e) => setApptKind(e.target.value)}
                    >
                      <option value="visita_presencial">Visita presencial en exposición</option>
                      <option value="prueba_dinamica">Prueba dinámica en carretera</option>
                      <option value="videollamada">Inspección guiada por videollamada</option>
                    </select>
                  </div>

                  {availableSlots.length > 0 && (
                    <div style={{ display: "grid", gap: "6px" }}>
                      <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                        Próximos horarios libres recomendados (pulsa uno para elegirlo):
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {availableSlots.map((slot) => (
                          <button
                            key={slot.datetime_local}
                            type="button"
                            className={`vm-btn vm-btn-sm ${
                              apptDate === slot.datetime_local ? "vm-btn-primary" : "vm-btn-secondary"
                            }`}
                            onClick={() => setApptDate(slot.datetime_local)}
                          >
                            {slot.label_es}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="vm-field">
                    <label htmlFor="appt-date" className="vm-label">
                      Fecha y hora deseada
                    </label>
                    <input
                      id="appt-date"
                      type="datetime-local"
                      required
                      className="vm-input vm-mono"
                      value={apptDate}
                      onChange={(e) => setApptDate(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="appt-name" className="vm-label">
                      Nombre para la cita
                    </label>
                    <input
                      id="appt-name"
                      type="text"
                      required
                      className="vm-input"
                      value={apptName}
                      onChange={(e) => setApptName(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="appt-email" className="vm-label">
                      Correo para confirmación
                    </label>
                    <input
                      id="appt-email"
                      type="email"
                      required
                      className="vm-input"
                      value={apptEmail}
                      onChange={(e) => setApptEmail(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="appt-phone" className="vm-label">
                      Teléfono de contacto (opcional)
                    </label>
                    <input
                      id="appt-phone"
                      type="tel"
                      className="vm-input"
                      value={apptPhone}
                      onChange={(e) => setApptPhone(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="appt-notes" className="vm-label">
                      Observaciones (opcional)
                    </label>
                    <input
                      id="appt-notes"
                      type="text"
                      className="vm-input"
                      value={apptNotes}
                      onChange={(e) => setApptNotes(e.target.value)}
                    />
                  </div>

                  <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
                    Confirmar solicitud de cita
                  </button>
                </form>
              )}
            </div>
          )}

          {isFeatureEnabled("abuse_reporting") && (
            <div style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px solid var(--vm-border-subtle)" }}>
              <button
                type="button"
                onClick={() => setShowReportForm((v) => !v)}
                className="vm-btn vm-btn-ghost vm-btn-sm"
                style={{ width: "100%" }}
              >
                <Flag size={15} aria-hidden="true" />
                <span>Reportar incidencia en anuncio</span>
              </button>

              {showReportForm && (
                <form onSubmit={handleReportSubmit} style={{ display: "grid", gap: "12px", marginTop: "12px" }}>
                  {reportStatus && (
                    <div
                      role="alert"
                      className={`vm-alert ${reportStatus.ok ? "vm-alert-success" : "vm-alert-error"}`}
                    >
                      {reportStatus.text}
                    </div>
                  )}

                  <div className="vm-field">
                    <label htmlFor="rep-reason" className="vm-label">
                      Motivo del reporte
                    </label>
                    <select
                      id="rep-reason"
                      className="vm-select"
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                    >
                      <option value="kilometraje_manipulado">Inconsistencia de kilometraje o historial</option>
                      <option value="precio_enganoso">Precio o condiciones engañosas</option>
                      <option value="suplantacion">Suplantación o fotografías ajenas</option>
                      <option value="datos_incorrectos">Ficha técnica incorrecta</option>
                      <option value="otro">Otra incidencia de seguridad</option>
                    </select>
                  </div>

                  <div className="vm-field">
                    <label htmlFor="rep-details" className="vm-label">
                      Detalle de la incidencia
                    </label>
                    <textarea
                      id="rep-details"
                      required
                      minLength={10}
                      className="vm-textarea"
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                    />
                  </div>

                  <button type="submit" className="vm-btn vm-btn-secondary vm-btn-sm">
                    Enviar reporte de revisión
                  </button>
                </form>
              )}
            </div>
          )}
        </aside>

        {/* Bloque 3: Especificaciones detalladas, historial y calculadoras 100 % Backend */}
        <div className="vm-detail-body">
          <section style={{ marginTop: "var(--vm-space-5)" }}>
            <h2 style={{ marginTop: 0 }}>Especificaciones técnicas</h2>
            <dl
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "14px",
                borderTop: "1px solid var(--vm-border-subtle)",
                paddingTop: "16px",
                margin: 0,
              }}
            >
              {[
                ["Marca", vehicle.brand_name],
                ["Modelo", vehicle.model_name],
                ["Año de matriculación", String(vehicle.year)],
                ["Kilometraje", formatMileage(vehicle.mileage_km)],
                ["Potencia", `${vehicle.power_cv} ${powerUnit}`],
                [
                  "Combustible",
                  ({
                    gasolina: "Gasolina",
                    diesel: "Diésel",
                    hibrido: "Híbrido",
                    electrico: "100 % Eléctrico",
                  } as Record<string, string>)[vehicle.fuel_type] ?? vehicle.fuel_type,
                ],
                [
                  "Cambio",
                  ({
                    automatico: "Automático",
                    manual: "Manual",
                  } as Record<string, string>)[vehicle.transmission] ?? vehicle.transmission,
                ],
                ["Color exterior", vehicle.color || "Consultar"],
                ...(vehicle.consumption_label_es
                  ? [["Consumo WLTP", vehicle.consumption_label_es]]
                  : []),
                ...categoryAttrs
                  .filter(
                    (a) =>
                      vehicle.dynamic_attributes?.[a.key] !== undefined &&
                      !Array.isArray(vehicle.dynamic_attributes[a.key])
                  )
                  .map((a) => [
                    a.label,
                    `${String(vehicle.dynamic_attributes[a.key])}${a.unit ? ` ${a.unit}` : ""}`,
                  ]),
              ].map(([label, val]) => (
                <div
                  key={label}
                  style={{
                    paddingBottom: "10px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                  }}
                >
                  <dt style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>{label}</dt>
                  <dd className="vm-mono" style={{ margin: "4px 0 0", fontWeight: 600 }}>
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {(vehicle.equipment_list && vehicle.equipment_list.length > 0) && (
            <section className="vm-panel" style={{ marginTop: "var(--vm-space-6)" }}>
              <h2 style={{ marginTop: 0, fontSize: "1.25rem", marginBottom: "12px" }}>
                Equipamiento destacado y configuración
              </h2>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                  gap: "10px",
                }}
              >
                {vehicle.equipment_list.map((eq) => (
                  <div
                    key={eq}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "8px 0",
                      borderBottom: "1px solid var(--vm-border-subtle)",
                      fontSize: "0.88rem",
                    }}
                  >
                    <ShieldCheck size={15} aria-hidden="true" style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }} />
                    <span>{eq}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section style={{ marginTop: "var(--vm-space-6)" }}>
            <h2 style={{ marginTop: 0 }}>Memoria descriptiva del vehículo</h2>
            <p style={{ color: "var(--vm-text-secondary)", whiteSpace: "pre-line" }}>
              {vehicle.description}
            </p>
          </section>

          {vehicle.price_history && vehicle.price_history.length > 0 && (
            <section className="vm-panel" style={{ marginTop: "var(--vm-space-6)" }}>
              <h2 style={{ marginTop: 0, fontSize: "1.25rem" }}>Evolución verificada de precio</h2>
              <div style={{ display: "grid", gap: "10px", marginTop: "12px" }}>
                {vehicle.price_history.map((entry, idx) => {
                  const diffEur = entry.previous_price_eur - entry.new_price_eur;
                  return (
                    <div
                      key={`${entry.created_at}-${idx}`}
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "10px",
                        paddingBottom: "8px",
                        borderBottom: "1px solid var(--vm-border-subtle)",
                      }}
                    >
                      <span
                        className="vm-mono"
                        style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}
                      >
                        <span style={{ textDecoration: "line-through", color: "var(--vm-text-secondary)" }}>
                          {formatPrice(entry.previous_price_eur)}
                        </span>
                        <ArrowRight size={15} aria-hidden="true" style={{ color: "var(--vm-accent-ink)" }} />
                        <strong style={{ color: "var(--vm-accent-ink)" }}>
                          {formatPrice(entry.new_price_eur)}
                        </strong>
                        {diffEur > 0 && (
                          <span className="vm-badge vm-badge-accent">Ahorro -{formatPrice(diffEur)}</span>
                        )}
                      </span>
                      <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                        {new Date(entry.created_at).toLocaleDateString("es-ES")}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Barra de salto rápido a herramientas de cálculo 100 % servidor */}
          <nav
            aria-label="Accesos directos a calculadoras del vehículo"
            style={{
              marginTop: "var(--vm-space-6)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)", fontWeight: 600 }}>
              Ir directo a:
            </span>
            <a href="#economia-mensual" className="vm-quick-chip">
              ¿Encaja en mi sueldo?
            </a>
            <a href="#calculadora-impuestos" className="vm-quick-chip">
              Impuestos ITP / DGT
            </a>
            <a href="#mantenimiento-anual" className="vm-quick-chip">
              Gasto anual de uso
            </a>
            <a href="#entregar-vehiculo" className="vm-quick-chip">
              Entregar mi vehículo
            </a>
          </nav>

          {/* Comprobador 100 % Backend de Economía Mensual Real */}
          <section id="economia-mensual" className="vm-panel" style={{ marginTop: "var(--vm-space-4)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
              <Wallet size={18} aria-hidden="true" style={{ color: "var(--vm-accent-ink)" }} />
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>
                ¿Encaja este vehículo en tu economía mensual?
              </h2>
            </div>
            <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginBottom: "14px" }}>
              Indica tus ingresos netos al mes y cuánta entrada podrías aportar: nuestro servidor suma la cuota y los gastos mensuales reales (combustible/energía, seguro municipal, revisiones e ITV) para darte una orientación honesta.
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div className="vm-field">
                <label htmlFor="econ-income" className="vm-label">
                  Ingresos netos al mes (€)
                </label>
                <input
                  id="econ-income"
                  type="number"
                  min={600}
                  step={100}
                  className="vm-input"
                  value={netIncomeEur}
                  onChange={(e) => setNetIncomeEur(Number(e.target.value) || 0)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="econ-dp" className="vm-label">
                  Entrada disponible (€)
                </label>
                <input
                  id="econ-dp"
                  type="number"
                  min={0}
                  step={500}
                  className="vm-input"
                  value={econDownPaymentEur}
                  onChange={(e) => setEconDownPaymentEur(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <div style={{ marginTop: "12px" }}>
              <button
                type="button"
                disabled={loadingEconomy}
                onClick={async () => {
                  setLoadingEconomy(true);
                  try {
                    const res = await apiRequest<PersonalEconomyCheckResponse>(
                      `/api/v1/catalog/listings/${vehicle.slug}/economy-check/`,
                      {
                        method: "POST",
                        body: {
                          monthly_net_income_eur: netIncomeEur,
                          down_payment_eur: econDownPaymentEur,
                          months: 60,
                          region: vehicle.province || "Madrid",
                          annual_km: annualKm,
                        },
                      }
                    );
                    setEconomyCheck(res);
                  } catch {
                    setEconomyCheck(null);
                  } finally {
                    setLoadingEconomy(false);
                  }
                }}
                className="vm-btn vm-btn-primary vm-btn-sm"
              >
                {loadingEconomy ? "Calculando en servidor..." : "Comprobar si encaja en mi economía"}
              </button>
            </div>

            {economyCheck && (
              <div
                className={`vm-alert ${economyCheck.tier === "comfortable" ? "vm-alert-success" : ""}`}
                style={{ marginTop: "14px", display: "grid", gap: "8px" }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
                  <span className="vm-badge vm-badge-accent">{economyCheck.label_es}</span>
                  <span className="vm-mono" style={{ fontSize: "0.875rem", fontWeight: 700 }}>
                    Impacto total estimado: {formatPrice(economyCheck.total_monthly_impact_eur)}/mes (
                    {String(economyCheck.income_effort_pct).replace(".", ",")} % de tus ingresos)
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: "0.9rem" }}>{economyCheck.plain_verdict_es}</p>
                <div className="vm-mono" style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                  Desglose servidor: Cuota {formatPrice(economyCheck.monthly_installment_eur)}/mes + Uso y mantenimiento{" "}
                  {formatPrice(economyCheck.monthly_running_cost_eur)}/mes · Trámites compra:{" "}
                  {formatPrice(economyCheck.transfer_taxes_eur)}
                </div>
              </div>
            )}
          </section>

          <FinancingSimulator slug={vehicle.slug} priceEur={vehicle.price_eur} />

          <TransferCostCalculator
            slug={vehicle.slug}
            priceEur={vehicle.price_eur}
            sellerType={vehicle.seller?.seller_type}
            defaultRegion={vehicle.province}
          />

          {/* Coste Anual de Mantenimiento y Uso (TCO 100 % Backend) */}
          <section id="mantenimiento-anual" className="vm-panel" style={{ marginTop: "var(--vm-space-5)", display: "grid", gap: "12px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
              <div>
                <h2 style={{ fontSize: "1.15rem", margin: "0 0 4px" }}>
                  ¿Cuánto cuesta mantener este vehículo al año?
                </h2>
                <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Calculamos en servidor el gasto orientativo en combustible o electricidad, impuesto municipal, revisiones e ITV.
                </p>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                <label htmlFor="tco-km" className="vm-label" style={{ whiteSpace: "nowrap" }}>
                  Uso anual
                </label>
                <select
                  id="tco-km"
                  className="vm-select"
                  value={annualKm}
                  onChange={(e) => setAnnualKm(Number(e.target.value))}
                >
                  <option value={10000}>10.000 km/año</option>
                  <option value={15000}>15.000 km/año</option>
                  <option value={25000}>25.000 km/año</option>
                </select>
                <button
                  type="button"
                  disabled={loadingTco}
                  onClick={async () => {
                    setLoadingTco(true);
                    try {
                      const res = await apiRequest<AnnualOwnershipCostResponse>(
                        `/api/v1/catalog/listings/${vehicle.slug}/ownership-cost/`,
                        { method: "POST", body: { annual_km: annualKm } }
                      );
                      setTcoData(res);
                    } catch {
                      // Ignorado si no disponible
                    } finally {
                      setLoadingTco(false);
                    }
                  }}
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                >
                  Calcular gasto anual de mantenimiento
                </button>
              </div>
            </div>

            {tcoData && (
              <div style={{ borderTop: "1px solid var(--vm-border-subtle)", paddingTop: "12px", display: "grid", gap: "10px" }}>
                <div className="vm-mono" style={{ fontSize: "0.95rem" }}>
                  Coste orientativo de uso:{" "}
                  <strong style={{ color: "var(--vm-accent-ink)" }}>{formatPrice(tcoData.total_monthly_eur)}/mes</strong>{" "}
                  ({formatPrice(tcoData.total_annual_eur)}/año para {formatMileage(tcoData.annual_km)})
                </div>
                <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  Calendario ITV oficial: {tcoData.itv_schedule_es}
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: "10px",
                  }}
                >
                  {tcoData.breakdown.map((b) => (
                    <div
                      key={b.concept}
                      style={{
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        borderRadius: "var(--vm-radius-md)",
                        padding: "10px 12px",
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{b.concept}</div>
                      <div className="vm-mono" style={{ fontSize: "1rem", color: "var(--vm-accent-ink)" }}>
                        {formatPrice(b.annual_eur)}/año
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>{b.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Entrega de vehículo actual como parte de pago (100 % Backend) */}
          <section id="entregar-vehiculo" className="vm-panel" style={{ marginTop: "var(--vm-space-5)", display: "grid", gap: "12px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
              <div>
                <h2 style={{ fontSize: "1.15rem", margin: "0 0 4px" }}>
                  ¿Quieres entregar tu coche o moto actual como parte de pago?
                </h2>
                <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                  Calculamos al instante cuánto descuenta tu vehículo actual y en cuánto queda la diferencia llave en mano.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTradeIn((s) => !s)}
                aria-expanded={showTradeIn}
                className="vm-btn vm-btn-secondary vm-btn-sm"
              >
                Entregar mi vehículo actual como parte de pago
              </button>
            </div>

            {showTradeIn && (
              <div style={{ borderTop: "1px solid var(--vm-border-subtle)", paddingTop: "12px", display: "grid", gap: "12px" }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                    gap: "10px",
                  }}
                >
                  <div className="vm-field">
                    <label htmlFor="ti-brand" className="vm-label">
                      Marca actual
                    </label>
                    <select
                      id="ti-brand"
                      className="vm-select"
                      value={tradeBrandSlug}
                      onChange={(e) => setTradeBrandSlug(e.target.value)}
                    >
                      {(metadata.brands ?? []).length > 0 ? (
                        (metadata.brands ?? []).map((b) => (
                          <option key={b.slug} value={b.slug}>
                            {b.name}
                          </option>
                        ))
                      ) : (
                        <option value="porsche">Porsche</option>
                      )}
                    </select>
                  </div>

                  <div className="vm-field">
                    <label htmlFor="ti-model" className="vm-label">
                      Modelo de tu vehículo actual
                    </label>
                    <input
                      id="ti-model"
                      type="text"
                      className="vm-input"
                      placeholder="Ej. Golf, Macan..."
                      value={tradeModelName}
                      onChange={(e) => setTradeModelName(e.target.value)}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="ti-year" className="vm-label">
                      Año matriculación
                    </label>
                    <input
                      id="ti-year"
                      type="number"
                      min={1990}
                      max={2026}
                      className="vm-input vm-mono"
                      value={tradeYear}
                      onChange={(e) => setTradeYear(Number(e.target.value))}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="ti-km" className="vm-label">
                      Kilómetros actuales
                    </label>
                    <input
                      id="ti-km"
                      type="number"
                      min={0}
                      step={5000}
                      className="vm-input vm-mono"
                      value={tradeMileageKm}
                      onChange={(e) => setTradeMileageKm(Number(e.target.value))}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="ti-cv" className="vm-label">
                      Potencia (CV)
                    </label>
                    <input
                      id="ti-cv"
                      type="number"
                      min={15}
                      max={1500}
                      className="vm-input vm-mono"
                      value={tradePowerCv}
                      onChange={(e) => setTradePowerCv(Number(e.target.value))}
                    />
                  </div>

                  <div className="vm-field">
                    <label htmlFor="ti-fuel" className="vm-label">
                      Combustible
                    </label>
                    <select
                      id="ti-fuel"
                      className="vm-select"
                      value={tradeFuel}
                      onChange={(e) => setTradeFuel(e.target.value)}
                    >
                      <option value="Gasolina">Gasolina</option>
                      <option value="Diésel">Diésel</option>
                      <option value="Híbrido">Híbrido</option>
                      <option value="Eléctrico">Eléctrico</option>
                    </select>
                  </div>

                  <div className="vm-field">
                    <label htmlFor="ti-trans" className="vm-label">
                      Cambio
                    </label>
                    <select
                      id="ti-trans"
                      className="vm-select"
                      value={tradeTrans}
                      onChange={(e) => setTradeTrans(e.target.value)}
                    >
                      <option value="Automático">Automático</option>
                      <option value="Manual">Manual</option>
                    </select>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    disabled={loadingTradeIn}
                    onClick={async () => {
                      setLoadingTradeIn(true);
                      try {
                        const res = await apiRequest<TradeInUpgradeQuoteResponse>(
                          `/api/v1/catalog/listings/${vehicle.slug}/trade-in-quote/`,
                          {
                            method: "POST",
                            body: {
                              region: vehicle.province || "Madrid",
                              sale_mode: vehicle.seller?.seller_type === "professional" ? "professional" : "private",
                              months: 60,
                              trade_category_slug: "coches",
                              trade_brand_slug: tradeBrandSlug,
                              trade_model_name: tradeModelName,
                              trade_year: tradeYear,
                              trade_mileage_km: tradeMileageKm,
                              trade_power_cv: tradePowerCv,
                              trade_fuel_type: tradeFuel,
                              trade_transmission: tradeTrans,
                            },
                          }
                        );
                        setTradeQuote(res);
                      } catch {
                        // Ignorado si no disponible
                      } finally {
                        setLoadingTradeIn(false);
                      }
                    }}
                    className="vm-btn vm-btn-primary vm-btn-sm"
                  >
                    Calcular descuento entregando mi vehículo
                  </button>
                </div>

                {tradeQuote && (
                  <div className="vm-alert vm-alert-success" style={{ display: "grid", gap: "8px" }}>
                    <div>{tradeQuote.summary_es}</div>
                    <div className="vm-mono" style={{ fontSize: "0.85rem" }}>
                      Valoración orientativa de entrega: {formatPrice(tradeQuote.trade_in.min_allowance_eur)} –{" "}
                      <strong>{formatPrice(tradeQuote.trade_in.recommended_allowance_eur)}</strong> –{" "}
                      {formatPrice(tradeQuote.trade_in.max_allowance_eur)} · Diferencia neta:{" "}
                      <strong>{formatPrice(tradeQuote.net_difference_eur)}</strong> · Cuota sobre diferencia:{" "}
                      {formatPrice(tradeQuote.financing_on_balance.monthly_installment_eur)}/mes (TAE{" "}
                      {tradeQuote.financing_on_balance.tae_pct}%)
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {similarVehicles.length > 0 && (
        <section style={{ marginTop: "var(--vm-space-7)" }}>
          <div style={{ marginBottom: "var(--vm-space-4)" }}>
            <h2 style={{ marginTop: 0, marginBottom: "4px" }}>
              Alternativas similares que también pueden encajarte
            </h2>
            <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
              Seleccionadas automáticamente por nuestro servidor según marca, categoría y presupuesto.
            </p>
          </div>
          <div className="vm-vehicle-grid">
            {similarVehicles.map((candidate) => (
              <div key={candidate.public_id} style={{ display: "grid", gap: "8px" }}>
                <VehicleCard vehicle={candidate} />
                {candidate.affinity_reason_es && (
                  <div
                    style={{
                      fontSize: "0.8rem",
                      color: "var(--vm-text-secondary)",
                      padding: "6px 10px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    {candidate.affinity_reason_es}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Galería ampliada del vehículo"
          onClick={() => setLightboxOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1200,
            backgroundColor: "rgba(6, 9, 7, 0.92)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "1040px",
              display: "grid",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
              <div style={{ fontWeight: 700, color: "#EDF3EF" }}>{vehicle.title}</div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Cerrar galería ampliada"
                className="vm-btn vm-btn-secondary vm-btn-sm"
              >
                <X size={16} aria-hidden="true" />
                <span>Cerrar (Esc)</span>
              </button>
            </div>

            <div
              style={{
                position: "relative",
                borderRadius: "var(--vm-radius-lg)",
                overflow: "hidden",
                border: "1px solid var(--vm-border-strong)",
                backgroundColor: "#050706",
                maxHeight: "76vh",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <img
                src={activeImage || vehicle.primary_image}
                alt={vehicle.title}
                style={{ maxHeight: "76vh", width: "100%", objectFit: "contain" }}
              />
              {gallery.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Fotografía anterior"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)" }}
                    onClick={() => {
                      const idx = gallery.findIndex((i) => i.image_url === activeImage);
                      const prevIdx = ((idx >= 0 ? idx : 0) - 1 + gallery.length) % gallery.length;
                      setActiveImage(gallery[prevIdx].image_url);
                    }}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Fotografía siguiente"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    style={{ position: "absolute", right: "12px", top: "50%", transform: "translateY(-50%)" }}
                    onClick={() => {
                      const idx = gallery.findIndex((i) => i.image_url === activeImage);
                      const nextIdx = ((idx >= 0 ? idx : 0) + 1) % gallery.length;
                      setActiveImage(gallery[nextIdx].image_url);
                    }}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Módulo de contacto móvil fijo para conversión fluida */}
      {vehicle.status === "published" && (
        <div className="vm-mobile-sticky-cta" role="region" aria-label="Acciones rápidas del anuncio">
          <div>
            <div style={{ fontSize: "0.72rem", color: "var(--vm-text-muted)" }}>{vehicle.brand_name}</div>
            <div className="vm-mono" style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}>
              {formatPrice(vehicle.price_eur)}
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <a href="#contacto-vendedor" className="vm-btn vm-btn-primary vm-btn-sm">
              Contactar
            </a>
            {isFeatureEnabled("appointment_booking") && (
              <a
                href="#contacto-vendedor"
                onClick={() => setShowApptForm(true)}
                className="vm-btn vm-btn-secondary vm-btn-sm"
              >
                Solicitar prueba
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
