import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Edit3, Heart, MapPin, Scale, Trash2, X } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";
import { TransferCostCalculator } from "../components/TransferCostCalculator";
import { FinancingSimulator } from "../components/FinancingSimulator";
import type { VehicleListing } from "../types/domain";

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

export const VehicleDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { config, formatPrice, formatMileage, isFeatureEnabled, uiLabel } = usePlatform();
  const { user } = useAuth();
  const { toggleCompare, isCompared, openCompareModal } = useCompare();
  const navigate = useNavigate();

  const [vehicle, setVehicle] = useState<VehicleListing | null>(null);
  const [activeImage, setActiveImage] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [calcTab, setCalcTab] = useState<"none" | "financing" | "transfer">("none");
  const [lightboxOpen, setLightboxOpen] = useState(false);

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

  // Modal rápido de edición/eliminación para el Administrador
  const [adminEditOpen, setAdminEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editMileage, setEditMileage] = useState("");
  const [editStatus, setEditStatus] = useState("published");
  const [editDesc, setEditDesc] = useState("");
  const [adminFeedback, setAdminFeedback] = useState<string>("");

  const isAdmin = Boolean(user && user.role_slug === "admin");

  useEffect(() => {
    const base = vehicle ? `${vehicle.title} (${vehicle.year})` : "Ficha de vehículo";
    document.title = `${base} — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
  }, [vehicle, config.sections.visual_identity.brand_name]);

  useEffect(() => {
    if (!lightboxOpen && !adminEditOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
        setAdminEditOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen, adminEditOpen]);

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
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const handleToggleFavorite = async () => {
    if (!vehicle) return;
    if (!user) {
      navigate("/acceso");
      return;
    }
    try {
      const res = await apiRequest<{ favorited: boolean }>("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: vehicle.public_id },
      });
      setVehicle((prev) => (prev ? { ...prev, is_favorited: res.favorited } : prev));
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
      setContactStatus({ ok: true, text: "Consulta enviada. Recibirás respuesta en tu correo." });
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : "No se pudo enviar la consulta.";
      setContactStatus({ ok: false, text: msg });
    } finally {
      setSending(false);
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
      setAdminFeedback(
        err instanceof ApiRequestError ? err.message : "No se pudo eliminar el anuncio."
      );
    }
  };

  if (loading) {
    return (
      <div className="vm-container" style={{ padding: "var(--vm-space-8) 0" }}>
        <div className="vm-skeleton" style={{ height: "420px" }} />
      </div>
    );
  }

  if (notFound || !vehicle) {
    return (
      <div className="vm-container" style={{ padding: "var(--vm-space-12) 0" }}>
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

  const galleryUrls = Array.from(
    new Set(
      [
        vehicle.primary_image,
        ...(vehicle.images?.map((img) => img.image_url) ?? []),
        ...(vehicle.gallery_preview_urls ?? []),
      ].filter((u): u is string => Boolean(u))
    )
  );
  const compared = isCompared(vehicle.public_id);
  const backLabel = uiLabel("detail_back_catalog", "Volver al catálogo");
  const contactTitle = uiLabel("detail_contact_title", "Solicitar información");

  return (
    <div className="vm-container" style={{ padding: "var(--vm-space-6) 0 var(--vm-space-12)" }}>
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
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              className="vm-btn vm-btn-secondary"
              onClick={() => setAdminEditOpen(true)}
            >
              <Edit3 size={15} aria-hidden="true" />
              <span>Editar anuncio</span>
            </button>
            <button
              type="button"
              className="vm-btn vm-btn-ghost"
              onClick={handleAdminDelete}
              style={{ color: "var(--vm-status-danger)" }}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>Eliminar</span>
            </button>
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
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "20px",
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
              {vehicle.city &&
              vehicle.province &&
              vehicle.city.trim().toLowerCase() !== vehicle.province.trim().toLowerCase()
                ? `${vehicle.city} (${vehicle.province})`
                : vehicle.city || vehicle.province}
            </span>
          </div>
        </div>

        <div
          className="vm-mono"
          style={{
            fontSize: "clamp(1.65rem, 3vw, 2.2rem)",
            fontWeight: 700,
            color: "var(--vm-brand-accent)",
          }}
        >
          {formatPrice(vehicle.price_eur)}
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
        {/* Galería limpia */}
        <div style={{ display: "grid", gap: "12px" }}>
          <div
            className="vm-card"
            style={{
              padding: 0,
              overflow: "hidden",
              aspectRatio: "16 / 10",
              backgroundColor: "var(--vm-bg-primary)",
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
                  src={activeImage}
                  alt={vehicle.title}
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
          </div>

          {galleryUrls.length > 1 && (
            <div style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "4px" }}>
              {galleryUrls.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setActiveImage(url)}
                  aria-label={`Ver fotografía ${idx + 1}`}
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

          {/* Descripción y equipamiento */}
          <section className="vm-card" style={{ padding: "22px", display: "grid", gap: "14px" }}>
            <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Descripción y especificaciones</h2>
            {vehicle.description && (
              <p style={{ margin: 0, color: "var(--vm-text-secondary)", whiteSpace: "pre-line" }}>
                {vehicle.description}
              </p>
            )}

            {vehicle.dynamic_attributes && Object.keys(vehicle.dynamic_attributes).length > 0 && (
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
                {Object.entries(vehicle.dynamic_attributes).map(([k, val]) => (
                  <div key={k}>
                    <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                      {k.replace(/_/g, " ")}
                    </dt>
                    <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>{String(val)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          {/* Calculadoras opcionales bajo demanda */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              type="button"
              className={`vm-btn ${calcTab === "financing" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              onClick={() => setCalcTab((t) => (t === "financing" ? "none" : "financing"))}
            >
              Calcular cuota orientativa
            </button>
            <button
              type="button"
              className={`vm-btn ${calcTab === "transfer" ? "vm-btn-primary" : "vm-btn-secondary"}`}
              onClick={() => setCalcTab((t) => (t === "transfer" ? "none" : "transfer"))}
            >
              Calcular gastos de transferencia
            </button>
          </div>

          {calcTab === "financing" && <FinancingSimulator slug={vehicle.slug} priceEur={vehicle.price_eur} />}
          {calcTab === "transfer" && <TransferCostCalculator slug={vehicle.slug} priceEur={vehicle.price_eur} />}
        </div>

        {/* Columna derecha: resumen técnico + acciones únicas + contacto */}
        <div style={{ display: "grid", gap: "18px" }}>
          <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "16px" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Ficha técnica</h2>

            <dl
              style={{
                margin: 0,
                padding: "14px 0",
                borderTop: "1px solid var(--vm-border-subtle)",
                borderBottom: "1px solid var(--vm-border-subtle)",
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "12px",
              }}
            >
              <div>
                <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Año</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontWeight: 600 }}>
                  {vehicle.year}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Kilometraje</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontWeight: 600 }}>
                  {formatMileage(vehicle.mileage_km)}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Potencia</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontWeight: 600 }}>
                  {vehicle.power_cv} CV
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Motorización</dt>
                <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>
                  {FUEL_LABELS[vehicle.fuel_type] ?? vehicle.fuel_type}
                </dd>
              </div>
              <div>
                <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Transmisión</dt>
                <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>
                  {TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission}
                </dd>
              </div>
              {vehicle.color && (
                <div>
                  <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Color</dt>
                  <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>{vehicle.color}</dd>
                </div>
              )}
              {vehicle.environmental_badge?.label && (
                <div>
                  <dt style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Distintivo ambiental</dt>
                  <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>{vehicle.environmental_badge.label}</dd>
                </div>
              )}
            </dl>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {isFeatureEnabled("favorites") && (
                <button
                  type="button"
                  onClick={handleToggleFavorite}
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
            </div>
          </section>

          {/* Formulario limpio de contacto */}
          <section className="vm-card" style={{ padding: "24px" }}>
            {contactTitle && (
              <h2 style={{ margin: "0 0 14px", fontSize: "1.18rem" }}>{contactTitle}</h2>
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
                <label htmlFor="cnt-msg" style={{ display: "block", fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Mensaje
                </label>
                <textarea
                  id="cnt-msg"
                  required
                  rows={3}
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
        </div>
      </div>

      {/* Visor modal de fotografía ampliada */}
      {lightboxOpen && activeImage && (
        <div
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
            style={{ position: "relative", maxWidth: "1080px", width: "100%" }}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Cerrar fotografía ampliada"
              className="vm-btn vm-btn-secondary"
              style={{ position: "absolute", top: "12px", right: "12px", zIndex: 2 }}
            >
              <X size={18} aria-hidden="true" />
            </button>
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
    </div>
  );
};
