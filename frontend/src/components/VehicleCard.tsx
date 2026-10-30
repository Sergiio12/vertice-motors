import React from "react";
import { Link } from "react-router-dom";
import { Heart, MapPin, Scale } from "lucide-react";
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

export const VehicleCard: React.FC<Props> = ({ vehicle, onToggleFavorite }) => {
  const { formatPrice, formatMileage, isFeatureEnabled, uiLabel } = usePlatform();
  const { isCompared, toggleCompare } = useCompare();

  const compared = isCompared(vehicle.public_id);
  const photoUrl =
    vehicle.primary_image ||
    (vehicle.gallery_preview_urls && vehicle.gallery_preview_urls[0]) ||
    "";

  const fuelLabel = FUEL_LABELS[vehicle.fuel_type] ?? vehicle.fuel_type;
  const transLabel = TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission;
  const locationText =
    vehicle.location_label_es || (vehicle.city ? `${vehicle.city} (${vehicle.province})` : vehicle.province);

  const detailCtaLabel = uiLabel("card_detail_cta", "Ver ficha");
  const compareBtnLabel = uiLabel("card_compare_cta", "Comparar");
  const comparedBtnLabel = uiLabel("card_compared_cta", "En comparador");

  return (
    <article
      className="vm-card"
      style={{
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        padding: 0,
      }}
    >
      <div style={{ position: "relative", aspectRatio: "16 / 10", backgroundColor: "var(--vm-bg-primary)" }}>
        <Link
          to={`/vehiculo/${vehicle.slug}`}
          tabIndex={-1}
          aria-hidden="true"
          style={{ display: "block", width: "100%", height: "100%" }}
        >
          {photoUrl ? (
            <img
              src={photoUrl}
              alt=""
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
        </Link>

        {vehicle.status === "sold" && (
          <span
            style={{
              position: "absolute",
              top: "10px",
              left: "10px",
              padding: "4px 10px",
              borderRadius: "var(--vm-radius-sm)",
              backgroundColor: "rgba(5, 7, 6, 0.88)",
              color: "#E5B24A",
              fontSize: "0.75rem",
              fontWeight: 700,
            }}
          >
            Vendido
          </span>
        )}

        {isFeatureEnabled("favorites") && onToggleFavorite && (
          <button
            type="button"
            onClick={() => onToggleFavorite(vehicle.public_id)}
            aria-label={
              vehicle.is_favorited
                ? `Quitar ${vehicle.title} de guardados`
                : `Guardar ${vehicle.title}`
            }
            aria-pressed={Boolean(vehicle.is_favorited)}
            style={{
              position: "absolute",
              top: "10px",
              right: "10px",
              width: "44px",
              height: "44px",
              borderRadius: "var(--vm-radius-md)",
              border: "1px solid var(--vm-border-subtle)",
              backgroundColor: "rgba(5, 7, 6, 0.82)",
              color: vehicle.is_favorited ? "var(--vm-brand-accent)" : "var(--vm-text-primary)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Heart
              size={18}
              aria-hidden="true"
              fill={vehicle.is_favorited ? "currentColor" : "none"}
            />
          </button>
        )}
      </div>

      <div style={{ padding: "18px", display: "flex", flexDirection: "column", gap: "12px", flex: 1 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.05rem", lineHeight: 1.28 }}>
              <Link to={`/vehiculo/${vehicle.slug}`} style={{ color: "var(--vm-text-primary)" }}>
                {vehicle.title}
              </Link>
            </h2>
            {locationText && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  marginTop: "4px",
                  fontSize: "0.8rem",
                  color: "var(--vm-text-secondary)",
                }}
              >
                <MapPin size={13} aria-hidden="true" />
                <span>{locationText}</span>
              </div>
            )}
          </div>

          <div
            className="vm-mono"
            style={{
              fontWeight: 700,
              fontSize: "1.08rem",
              color: "var(--vm-brand-accent)",
              whiteSpace: "nowrap",
            }}
          >
            {formatPrice(vehicle.price_eur)}
          </div>
        </div>

        <div
          className="vm-mono"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px 12px",
            fontSize: "0.8rem",
            color: "var(--vm-text-secondary)",
            paddingTop: "8px",
            borderTop: "1px solid var(--vm-border-subtle)",
          }}
        >
          <span>{vehicle.year}</span>
          <span>·</span>
          <span>{formatMileage(vehicle.mileage_km)}</span>
          <span>·</span>
          <span>{vehicle.power_cv} CV</span>
          <span>·</span>
          <span>{fuelLabel}</span>
          <span>·</span>
          <span>{transLabel}</span>
        </div>

        <div
          style={{
            marginTop: "auto",
            paddingTop: "6px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          {detailCtaLabel && (
            <Link
              to={`/vehiculo/${vehicle.slug}`}
              className="vm-btn vm-btn-secondary"
              style={{ flex: 1, minHeight: "44px", fontSize: "0.85rem" }}
            >
              {detailCtaLabel}
            </Link>
          )}

          {isFeatureEnabled("vehicle_comparison") && compareBtnLabel && (
            <button
              type="button"
              aria-label={
                compared
                  ? `Quitar ${vehicle.title} del comparador`
                  : `Añadir ${vehicle.title} al comparador`
              }
              aria-pressed={compared}
              className={`vm-btn ${compared ? "vm-btn-primary" : "vm-btn-secondary"}`}
              onClick={() => toggleCompare(vehicle)}
              style={{ minHeight: "44px", padding: "6px 12px", fontSize: "0.83rem" }}
            >
              <Scale size={15} aria-hidden="true" />
              <span>{compared ? comparedBtnLabel || "En comparador" : compareBtnLabel}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
