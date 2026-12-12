import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Mail, Phone } from "lucide-react";
import { apiRequest, ApiRequestError } from "../../api/client";
import { AdminListingTools } from "../../components/AdminListingTools";
import { ResponsiveImage } from "../../components/ResponsiveImage";
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";
import { useToast } from "../../context/ToastContext";
import type { VehicleListing } from "../../types/domain";

export const SimpleVehicleDetailPage: React.FC = () => {
  const { slug = "" } = useParams();
  const { config, formatPrice, formatMileage } = usePlatform();
  const { user, hasPerm } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const isStaff = Boolean(user && (user.role_slug === "admin" || hasPerm("moderation.review_listings")));
  const [vehicle, setVehicle] = useState<VehicleListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [selectedImage, setSelectedImage] = useState("");
  const [form, setForm] = useState({ sender_name: "", sender_email: "", sender_phone: "", message: "" });
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState("");

  const fuels = config.sections.catalog_schema.allowed_fuel_types ?? [];
  const transmissions = config.sections.catalog_schema.allowed_transmissions ?? [];

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    apiRequest<VehicleListing>("/api/v1/catalog/listings/" + encodeURIComponent(slug) + "/")
      .then((data) => {
        if (!active) return;
        setVehicle(data);
        setSelectedImage(
          data.primary_image || data.cover_image_url || data.gallery_preview_urls?.[0] || ""
        );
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

  useEffect(() => {
    if (vehicle) {
      document.title = vehicle.title + " — " + (config.sections.visual_identity.brand_name || "VÉRTICE Motors");
    }
  }, [vehicle, config.sections.visual_identity.brand_name]);

  // La consulta se envía con la cuenta ya identificada: no hacer teclear de nuevo sus datos.
  useEffect(() => {
    if (!user || isStaff) return;
    setForm((prev) => ({
      ...prev,
      sender_name: prev.sender_name || user.full_name || "",
      sender_email: prev.sender_email || user.email || "",
    }));
  }, [user, isStaff]);

  const gallery = useMemo(() => {
    if (!vehicle) return [] as { url: string; alt: string }[];
    const rows = Array.isArray(vehicle.images) && vehicle.images.length
      ? vehicle.images.map((image) => ({ url: image.image_url, alt: image.alt_text || vehicle.title }))
      : [];
    if (rows.length === 0 && (vehicle.primary_image || vehicle.cover_image_url)) {
      rows.push({ url: vehicle.primary_image || vehicle.cover_image_url || "", alt: vehicle.title });
    }
    return rows;
  }, [vehicle]);

  const fuelLabel = fuels.find((item) => item.value === vehicle?.fuel_type)?.label ?? vehicle?.fuel_type ?? "";
  const transmissionLabel =
    transmissions.find((item) => item.value === vehicle?.transmission)?.label ?? vehicle?.transmission ?? "";

  const submitContact = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    setSent(false);
    if (!vehicle) return;
    if (form.message.trim().length < 12) {
      const message = "Escribe un mensaje de al menos 12 caracteres.";
      setFormError(message);
      notify(message, "error");
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest("/api/v1/catalog/listings/" + encodeURIComponent(vehicle.slug) + "/contact/", {
        method: "POST",
        body: {
          sender_name: form.sender_name.trim(),
          sender_email: form.sender_email.trim(),
          sender_phone: form.sender_phone.trim(),
          topic: "Solicitud de información",
          message: form.message.trim(),
        },
      });
      setSent(true);
      notify("Consulta enviada. El vendedor te responderá en tu cuenta.", "success");
      setForm({ sender_name: "", sender_email: "", sender_phone: "", message: "" });
    } catch (error) {
      const message =
        error instanceof ApiRequestError ? error.message : "No se pudo enviar la solicitud. Inténtalo de nuevo.";
      setFormError(message);
      notify(message, "error");
      if (error instanceof ApiRequestError && error.code === "duplicate_inquiry") {
        setSent(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="vm-container vm-simple-section">
        <div className="vm-skeleton" style={{ height: "420px", borderRadius: "var(--vm-radius-lg)" }} />
      </div>
    );
  }

  if (notFound || !vehicle) {
    return (
      <div className="vm-container vm-simple-section">
        <div className="vm-simple-empty">
          <p>Este vehículo ya no está disponible.</p>
          <Link to="/catalogo" className="vm-btn vm-btn-primary">
            Volver al catálogo
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="vm-container vm-simple-section vm-simple-detail-page">
      <Link to="/catalogo" className="vm-simple-back">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Volver al catálogo</span>
      </Link>

      <div className="vm-simple-detail">
        <div>
          <div className="vm-simple-gallery-main">
            <ResponsiveImage
              src={selectedImage || "/media/vehicles/porsche-911-gt.jpg"}
              alt={vehicle.title}
              sizes="(max-width: 900px) 100vw, 60vw"
              widths={[760, 1100]}
              loading="eager"
              fetchPriority="high"
            />
            {vehicle.status === "sold" && <span className="vm-badge vm-badge-sold">Vendido</span>}
          </div>

          {gallery.length > 1 && (
            <div className="vm-simple-thumbs" aria-label="Fotografías del vehículo">
              {gallery.map((image, index) => (
                <button
                  key={image.url + index}
                  type="button"
                  className={"vm-simple-thumb" + (selectedImage === image.url ? " is-active" : "")}
                  onClick={() => setSelectedImage(image.url)}
                  aria-label={"Ver fotografía " + (index + 1)}
                >
                  <ResponsiveImage src={image.url} alt="" sizes="80px" widths={[160]} loading="lazy" />
                </button>
              ))}
            </div>
          )}

          <div className="vm-simple-detail-block">
            <h2 className="vm-simple-section-title">Descripción</h2>
            <div className="vm-simple-description">
              {(vehicle.description || "Sin descripción disponible.")
                .split("\n")
                .filter((paragraph) => paragraph.trim())
                .map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
            </div>
          </div>
        </div>

        <aside className="vm-simple-detail-aside vm-simple-detail-aside-card">
          <div>
            <h1 className="vm-simple-detail-title">{vehicle.title}</h1>
            <p className="vm-simple-detail-price">{formatPrice(vehicle.price_eur)}</p>
            <p className="vm-simple-card-meta">
              {vehicle.city} · {vehicle.province}
            </p>
          </div>

          <div className="vm-simple-specs">
            <div className="vm-simple-spec">
              <span>Año</span>
              <strong>{vehicle.year}</strong>
            </div>
            <div className="vm-simple-spec">
              <span>Kilómetros</span>
              <strong>{formatMileage(vehicle.mileage_km)}</strong>
            </div>
            <div className="vm-simple-spec">
              <span>Combustible</span>
              <strong>{fuelLabel}</strong>
            </div>
            <div className="vm-simple-spec">
              <span>Transmisión</span>
              <strong>{transmissionLabel}</strong>
            </div>
            <div className="vm-simple-spec">
              <span>Potencia</span>
              <strong>{vehicle.power_cv} CV</strong>
            </div>
            {vehicle.environmental_badge?.label && (
              <div className="vm-simple-spec">
                <span>Etiqueta DGT</span>
                <strong>{vehicle.environmental_badge.label}</strong>
              </div>
            )}
          </div>

          {isStaff ? (
            <AdminListingTools
              vehicle={vehicle}
              onVehicleChange={(updated) => setVehicle(updated)}
              onDeleted={() => navigate("/catalogo")}
            />
          ) : (
          <section id="solicitar-informacion" className="vm-simple-contact">
            <h2 className="vm-simple-contact-title">Solicitar información</h2>
            <p className="vm-simple-contact-copy">
              Déjanos tus datos y te contactamos sobre este vehículo.
            </p>

            {vehicle.viewer_has_inquired || sent ? (
              <div className="vm-alert vm-alert-success" role="status">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  Ya has enviado una consulta sobre este vehículo. El vendedor te responderá en
                  «Mi cuenta».
                </span>
              </div>
            ) : !user ? (
              <div className="vm-alert">
                <Link to={"/acceso?next=" + encodeURIComponent("/vehiculo/" + vehicle.slug + "#solicitar-informacion")}>
                  Inicia sesión para solicitar información de este vehículo.
                </Link>
              </div>
            ) : (
              <form onSubmit={submitContact}>
                <div>
                  <label htmlFor="simple-contact-name">Nombre</label>
                  <input
                    id="simple-contact-name"
                    className="vm-input"
                    required
                    value={form.sender_name}
                    onChange={(event) => setForm({ ...form, sender_name: event.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="simple-contact-email">Email</label>
                  <input
                    id="simple-contact-email"
                    className="vm-input"
                    type="email"
                    required
                    value={form.sender_email}
                    onChange={(event) => setForm({ ...form, sender_email: event.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="simple-contact-phone">Teléfono (opcional)</label>
                  <input
                    id="simple-contact-phone"
                    className="vm-input"
                    type="tel"
                    value={form.sender_phone}
                    onChange={(event) => setForm({ ...form, sender_phone: event.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="simple-contact-message">Mensaje</label>
                  <textarea
                    id="simple-contact-message"
                    className="vm-input"
                    rows={4}
                    required
                    value={form.message}
                    onChange={(event) => setForm({ ...form, message: event.target.value })}
                    placeholder="¿Sigue disponible? ¿Puedo verlo?"
                  />
                </div>
                {formError && (
                  <div className="vm-alert vm-alert-error" role="alert">
                    {formError}
                  </div>
                )}
                <button type="submit" className="vm-btn vm-btn-primary" disabled={submitting}>
                  {submitting ? "Enviando..." : "Enviar solicitud"}
                </button>
              </form>
            )}

            <div className="vm-simple-contact-direct">
              {config.sections.content_pages.corporate_info.contact_phone && (
                <a href={"tel:" + config.sections.content_pages.corporate_info.contact_phone.replace(/\s+/g, "")}>
                  <Phone size={15} aria-hidden="true" />
                  <span>{config.sections.content_pages.corporate_info.contact_phone}</span>
                </a>
              )}
              {config.sections.content_pages.corporate_info.contact_email && (
                <a href={"mailto:" + config.sections.content_pages.corporate_info.contact_email}>
                  <Mail size={15} aria-hidden="true" />
                  <span>{config.sections.content_pages.corporate_info.contact_email}</span>
                </a>
              )}
            </div>
          </section>
          )}
        </aside>
      </div>
    </div>
  );
};
