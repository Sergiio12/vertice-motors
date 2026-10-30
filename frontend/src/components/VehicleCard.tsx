import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Camera, ChevronLeft, ChevronRight, Gauge, Heart, MapPin, Scale, Sparkles } from "lucide-react";
import type { VehicleListing } from "../types/domain";
import { usePlatform } from "../context/PlatformContext";
import { useCompare } from "../context/CompareContext";

interface Props {
  vehicle: VehicleListing;
  onToggleFavorite?: (publicId: string) => void;
}

const FUEL_LABELS: Record<string, string> = {
  gasolina: "Gasolina",
  diesel: "Diésel",
  hibrido: "Híbrido",
  electrico: "Eléctrico",
};

const TRANSMISSION_LABELS: Record<string, string> = {
  automatico: "Automático",
  manual: "Manual",
};

const DGT_BADGE_THEMES: Record<string, { bg: string; color: string; border: string; label: string }> = {
  "0": {
    bg: "rgba(53, 200, 121, 0.16)",
    color: "#35C879",
    border: "rgba(53, 200, 121, 0.42)",
    label: "DGT CERO Emisiones",
  },
  ECO: {
    bg: "rgba(23, 97, 62, 0.45)",
    color: "#EDF3EF",
    border: "rgba(53, 200, 121, 0.35)",
    label: "DGT ECO",
  },
  C: {
    bg: "rgba(16, 61, 43, 0.55)",
    color: "#EDF3EF",
    border: "rgba(53, 200, 121, 0.25)",
    label: "DGT C",
  },
  B: {
    bg: "rgba(229, 178, 74, 0.16)",
    color: "#E5B24A",
    border: "rgba(229, 178, 74, 0.36)",
    label: "DGT B",
  },
};

export const VehicleCard: React.FC<Props> = ({ vehicle, onToggleFavorite }) => {
  const { formatPrice, formatMileage, isFeatureEnabled, uiLabel } = usePlatform();
  const { isCompared, toggleCompare } = useCompare();
  const [photoIdx, setPhotoIdx] = useState(0);

  const compared = isCompared(vehicle.public_id);
  const gallery = (
    vehicle.gallery_preview_urls && vehicle.gallery_preview_urls.length > 0
      ? vehicle.gallery_preview_urls
      : [vehicle.primary_image]
  ).filter(Boolean);
  const safeIdx = gallery.length > 0 ? photoIdx % gallery.length : 0;
  const activePhotoUrl = gallery[safeIdx] || "";

  const fuelLabel = FUEL_LABELS[vehicle.fuel_type] ?? vehicle.fuel_type;
  const transLabel = TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission;
  const dgtCode = vehicle.environmental_badge?.code ?? "";
  const dgtStyle = DGT_BADGE_THEMES[dgtCode];
  const priceInd = vehicle.price_indicator;
  const locationText =
    vehicle.location_label_es || (vehicle.city ? `${vehicle.city} (${vehicle.province})` : vehicle.province);
  const conditionText =
    vehicle.condition_label ||
    (vehicle.status === "sold" ? "Vendido" : vehicle.mileage_km <= 8000 ? "Reestreno" : "Disponible");
  const versionText =
    vehicle.version_label ||
    String(vehicle.dynamic_attributes?.version || vehicle.dynamic_attributes?.carroceria || "");

  return (
    <article
      className="vm-card-commercial"
      style={{
        background: "linear-gradient(180deg, #090D0A 0%, #050706 100%)",
        border: "1px solid var(--vm-border-subtle)",
        borderRadius: "var(--vm-radius-lg)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Fotografía protagonista 16:10 con acceso rápido a galería */}
      <div style={{ position: "relative", aspectRatio: "16 / 10", backgroundColor: "#050706" }}>
        <Link
          to={`/vehiculo/${vehicle.slug}`}
          aria-label={`Ver ficha completa de ${vehicle.title}`}
          style={{ display: "block", width: "100%", height: "100%" }}
        >
          {activePhotoUrl ? (
            <img
              src={activePhotoUrl}
              alt={`${vehicle.brand_name} ${vehicle.model_name} (${vehicle.year}) en ${vehicle.city}`}
              loading="lazy"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--vm-text-secondary)",
                fontSize: "0.875rem",
              }}
            >
              {vehicle.brand_name} {vehicle.model_name}
            </div>
          )}
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(5,7,6,0.38) 0%, rgba(5,7,6,0) 35%, rgba(5,7,6,0.72) 100%)",
              pointerEvents: "none",
            }}
          />
        </Link>

        {/* Etiqueta de estado + Selección + DGT */}
        <div
          style={{
            position: "absolute",
            top: "12px",
            left: "12px",
            display: "flex",
            gap: "6px",
            flexWrap: "wrap",
            maxWidth: "calc(100% - 68px)",
          }}
        >
          <span
            className="vm-badge"
            style={{
              backgroundColor:
                vehicle.status === "sold" ? "rgba(232, 106, 106, 0.22)" : "rgba(5, 7, 6, 0.84)",
              color: vehicle.status === "sold" ? "#F4A3A3" : "#EDF3EF",
              borderColor:
                vehicle.status === "sold" ? "rgba(232, 106, 106, 0.48)" : "rgba(53, 200, 121, 0.36)",
              backdropFilter: "blur(8px)",
            }}
          >
            {conditionText}
          </span>
          {vehicle.is_featured && isFeatureEnabled("featured_vehicles") && (
            <span className="vm-badge vm-badge-accent" style={{ backdropFilter: "blur(8px)" }}>
              <Sparkles size={11} aria-hidden="true" />
              {uiLabel("badge_featured", "Selección VÉRTICE")}
            </span>
          )}
          {dgtStyle && (
            <span
              className="vm-badge"
              title={vehicle.environmental_badge?.zbe_summary}
              style={{
                backgroundColor: dgtStyle.bg,
                color: dgtStyle.color,
                border: `1px solid ${dgtStyle.border}`,
                backdropFilter: "blur(8px)",
              }}
            >
              {dgtStyle.label}
            </span>
          )}
        </div>

        {/* Botón rápido de favoritos */}
        {isFeatureEnabled("favorites") && onToggleFavorite && (
          <button
            type="button"
            aria-label={
              vehicle.is_favorited
                ? `Quitar ${vehicle.title} de favoritos`
                : `Guardar ${vehicle.title} en favoritos`
            }
            onClick={() => onToggleFavorite(vehicle.public_id)}
            style={{
              position: "absolute",
              top: "10px",
              right: "10px",
              width: "40px",
              height: "40px",
              borderRadius: "999px",
              border: "1px solid rgba(237, 243, 239, 0.18)",
              backgroundColor: "rgba(5, 7, 6, 0.82)",
              backdropFilter: "blur(8px)",
              color: vehicle.is_favorited ? "var(--vm-brand-accent)" : "var(--vm-text-primary)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Heart
              size={17}
              fill={vehicle.is_favorited ? "currentColor" : "none"}
              aria-hidden="true"
            />
          </button>
        )}

        {/* Controles rápidos de galería si existen múltiples imágenes */}
        {gallery.length > 1 && (
          <>
            <button
              type="button"
              aria-label={`Fotografía anterior de ${vehicle.title}`}
              onClick={(e) => {
                e.preventDefault();
                setPhotoIdx((prev) => (prev - 1 + gallery.length) % gallery.length);
              }}
              style={{
                position: "absolute",
                bottom: "10px",
                left: "10px",
                width: "32px",
                height: "32px",
                borderRadius: "999px",
                border: "1px solid rgba(237, 243, 239, 0.2)",
                backgroundColor: "rgba(5, 7, 6, 0.78)",
                color: "#EDF3EF",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <ChevronLeft size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Siguiente fotografía de ${vehicle.title}`}
              onClick={(e) => {
                e.preventDefault();
                setPhotoIdx((prev) => (prev + 1) % gallery.length);
              }}
              style={{
                position: "absolute",
                bottom: "10px",
                left: "48px",
                width: "32px",
                height: "32px",
                borderRadius: "999px",
                border: "1px solid rgba(237, 243, 239, 0.2)",
                backgroundColor: "rgba(5, 7, 6, 0.78)",
                color: "#EDF3EF",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </>
        )}

        <span
          className="vm-mono"
          style={{
            position: "absolute",
            bottom: "10px",
            right: "12px",
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "3px 8px",
            borderRadius: "999px",
            backgroundColor: "rgba(5, 7, 6, 0.8)",
            border: "1px solid rgba(237, 243, 239, 0.14)",
            fontSize: "0.72rem",
            color: "var(--vm-text-secondary)",
          }}
        >
          <Camera size={12} aria-hidden="true" />
          {gallery.length > 1 ? `${safeIdx + 1}/${gallery.length}` : `${vehicle.image_count ?? 1}`}
        </span>
      </div>

      {/* Cuerpo editorial de la tarjeta */}
      <div
        style={{
          padding: "var(--vm-space-4) var(--vm-space-5) var(--vm-space-5)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          flex: 1,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
          <span
            style={{
              fontSize: "0.75rem",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "var(--vm-brand-accent)",
            }}
          >
            {vehicle.brand_name}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "0.78rem",
              color: "var(--vm-text-secondary)",
            }}
          >
            <MapPin size={13} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
            {locationText}
            {typeof vehicle.distance_km_from_origin === "number" && (
              <span className="vm-mono" style={{ color: "var(--vm-text-muted)" }}>
                · {vehicle.distance_km_from_origin} km
              </span>
            )}
          </span>
        </div>

        {/* Marca, modelo y versión */}
        <div>
          <h3 style={{ fontSize: "1.125rem", marginBottom: "4px", lineHeight: 1.26 }}>
            <Link to={`/vehiculo/${vehicle.slug}`} style={{ color: "var(--vm-text-primary)" }}>
              {vehicle.title}
            </Link>
          </h3>
          {versionText && (
            <div
              style={{
                fontSize: "0.82rem",
                color: "var(--vm-text-secondary)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {versionText}
            </div>
          )}
        </div>

        {/* Precio protagonista + cuota orientativa */}
        <div
          style={{
            paddingBlock: "10px",
            borderTop: "1px solid var(--vm-border-subtle)",
            borderBottom: "1px solid var(--vm-border-subtle)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          <div>
            <div
              className="vm-mono"
              style={{
                fontSize: "1.4rem",
                fontWeight: 700,
                color: "var(--vm-text-primary)",
                letterSpacing: "-0.02em",
              }}
            >
              {formatPrice(vehicle.price_eur)}
            </div>
            {typeof vehicle.monthly_from_eur === "number" && vehicle.monthly_from_eur > 0 && (
              <div
                className="vm-mono"
                style={{ fontSize: "0.78rem", color: "var(--vm-brand-accent)", marginTop: "2px", fontWeight: 600 }}
              >
                {`Desde ${formatPrice(vehicle.monthly_from_eur)}/mes orientativos`}
              </div>
            )}
          </div>

          {priceInd && (
            <span
              className="vm-badge"
              title={priceInd.explanation_es}
              style={{
                fontSize: "0.72rem",
                backgroundColor:
                  priceInd.tier === "great_deal" || priceInd.tier === "good_price"
                    ? "rgba(53, 200, 121, 0.14)"
                    : "rgba(25, 35, 29, 0.85)",
                color:
                  priceInd.tier === "great_deal" || priceInd.tier === "good_price"
                    ? "var(--vm-brand-accent)"
                    : "var(--vm-text-secondary)",
              }}
            >
              {priceInd.label}
            </span>
          )}
        </div>

        {/* Ficha sintética: Año · Kilómetros · Combustible · Potencia · Transmisión */}
        <dl
          style={{
            margin: 0,
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: "8px 10px",
            fontSize: "0.8rem",
          }}
        >
          <div>
            <dt style={{ color: "var(--vm-text-muted)", fontSize: "0.75rem" }}>Año</dt>
            <dd className="vm-mono" style={{ margin: 0, fontWeight: 600, color: "var(--vm-text-primary)" }}>
              {vehicle.year}
            </dd>
          </div>
          <div>
            <dt style={{ color: "var(--vm-text-muted)", fontSize: "0.75rem" }}>Kilometraje</dt>
            <dd className="vm-mono" style={{ margin: 0, fontWeight: 600, color: "var(--vm-text-primary)" }}>
              {formatMileage(vehicle.mileage_km)}
            </dd>
          </div>
          <div>
            <dt style={{ color: "var(--vm-text-muted)", fontSize: "0.75rem" }}>Potencia</dt>
            <dd
              className="vm-mono"
              style={{
                margin: 0,
                fontWeight: 600,
                color: "var(--vm-text-primary)",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <Gauge size={12} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
              {vehicle.power_cv} CV
            </dd>
          </div>
          <div>
            <dt style={{ color: "var(--vm-text-muted)", fontSize: "0.75rem" }}>Combustible</dt>
            <dd style={{ margin: 0, fontWeight: 600, color: "var(--vm-text-secondary)" }}>{fuelLabel}</dd>
          </div>
          <div style={{ gridColumn: "span 2" }}>
            <dt style={{ color: "var(--vm-text-muted)", fontSize: "0.75rem" }}>Transmisión</dt>
            <dd style={{ margin: 0, fontWeight: 600, color: "var(--vm-text-secondary)" }}>{transLabel}</dd>
          </div>
        </dl>

        {/* Acciones de pie: Detalle completo + Comparador */}
        <div
          style={{
            marginTop: "auto",
            paddingTop: "6px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
          }}
        >
          <Link
            to={`/vehiculo/${vehicle.slug}`}
            className="vm-btn vm-btn-secondary"
            style={{ flex: 1, minHeight: "42px", fontSize: "0.86rem" }}
          >
            Ver detalle completo
          </Link>

          {isFeatureEnabled("vehicle_comparison") && (
            <button
              type="button"
              aria-label={
                compared
                  ? `Quitar ${vehicle.title} del comparador`
                  : `Añadir ${vehicle.title} al comparador`
              }
              className="vm-btn"
              onClick={() => toggleCompare(vehicle)}
              style={{
                minHeight: "42px",
                padding: "6px 12px",
                fontSize: "0.8125rem",
                backgroundColor: compared ? "var(--vm-brand-accent)" : "#090D0A",
                color: compared ? "var(--vm-text-on-accent)" : "var(--vm-text-secondary)",
                borderColor: compared ? "var(--vm-brand-accent)" : "var(--vm-border-strong)",
              }}
            >
              <Scale size={14} aria-hidden="true" />
              {compared ? "En comparador" : "Comparar"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
