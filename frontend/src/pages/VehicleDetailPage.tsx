import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Calendar, FileCheck2, Flag, Heart, MapPin, Scale, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";
import { TransferCostCalculator } from "../components/TransferCostCalculator";
import { FinancingSimulator } from "../components/FinancingSimulator";
import type { SafePurchaseDossierResponse, VehicleListing } from "../types/domain";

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
    void (async () => {
      try {
        const res = await apiRequest<VehicleListing>(`/api/v1/catalog/listings/${slug}/`);
        setVehicle(res);
        setActiveImage(res.images?.[0]?.image_url || res.primary_image);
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
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
        <div className="vm-panel" style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: "1.75rem" }}>Vehículo no disponible</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginInline: "auto" }}>
            Es posible que el anuncio haya sido retirado, esté en revisión o la dirección no sea correcta.
          </p>
          <Link to="/catalogo" className="vm-btn vm-btn-primary">
            Volver al catálogo
          </Link>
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

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "var(--vm-space-6)",
          alignItems: "start",
        }}
      >
        {/* Columna principal: Galería y especificaciones */}
        <div>
          <div
            style={{
              borderRadius: "var(--vm-radius-lg)",
              overflow: "hidden",
              border: "1px solid var(--vm-border-subtle)",
              backgroundColor: "var(--vm-bg-elevated)",
              aspectRatio: "16 / 10",
              marginBottom: "12px",
            }}
          >
            <img
              src={activeImage || vehicle.primary_image}
              alt={vehicle.title}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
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

          <section style={{ marginTop: "var(--vm-space-6)" }}>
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
                ...categoryAttrs
                  .filter((a) => vehicle.dynamic_attributes?.[a.key] !== undefined)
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
                {vehicle.price_history.map((entry, idx) => (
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
                    <span className="vm-mono">
                      {formatPrice(entry.previous_price_eur)} →{" "}
                      <strong style={{ color: "var(--vm-accent-ink)" }}>
                        {formatPrice(entry.new_price_eur)}
                      </strong>
                    </span>
                    <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                      {new Date(entry.created_at).toLocaleDateString("es-ES")}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <FinancingSimulator slug={vehicle.slug} priceEur={vehicle.price_eur} />

          <TransferCostCalculator
            slug={vehicle.slug}
            priceEur={vehicle.price_eur}
            sellerType={vehicle.seller?.seller_type}
            defaultRegion={vehicle.province}
          />
        </div>

        {/* Columna comercial: Precio, estado, vendedor y contacto */}
        <aside className="vm-panel">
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

          <h1 style={{ fontSize: "1.65rem", marginBottom: "8px" }}>{vehicle.title}</h1>

          <div
            className="vm-mono"
            style={{
              fontSize: "2rem",
              fontWeight: 700,
              color: "var(--vm-accent-ink)",
              marginBottom: "12px",
            }}
          >
            {formatPrice(vehicle.price_eur)}
          </div>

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
              {vehicle.seller?.seller_type === "dealer" ? "Concesionario / Profesional" : "Particular"}:{" "}
              {vehicle.seller?.dealer_slug ? (
                <Link to={`/concesionario/${vehicle.seller.dealer_slug}`} style={{ textDecoration: "underline", fontWeight: 700 }}>
                  {vehicle.seller.display_name}
                </Link>
              ) : (
                <strong>{vehicle.seller?.display_name}</strong>
              )}
              {vehicle.seller?.dealer_verified && (
                <span
                  className="vm-badge vm-badge-accent"
                  style={{ marginLeft: "6px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                >
                  <ShieldCheck size={13} aria-hidden="true" />
                  <span>Verificado</span>
                </span>
              )}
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
            <p
              style={{
                fontSize: "0.85rem",
                color: "var(--vm-text-secondary)",
                backgroundColor: "var(--vm-bg-elevated)",
                padding: "10px 12px",
                borderRadius: "var(--vm-radius-md)",
                marginBottom: "14px",
              }}
            >
              <strong>Movilidad urbana:</strong> {vehicle.environmental_badge.zbe_summary}
            </p>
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
                        sale_mode: vehicle.seller?.seller_type === "dealer" ? "dealer" : "private",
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
            <form onSubmit={handleContactSubmit} style={{ display: "grid", gap: "14px" }}>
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
                onClick={() => setShowApptForm((v) => !v)}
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
      </div>
    </div>
  );
};
