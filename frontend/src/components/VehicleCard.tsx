import React from "react";
import { Link } from "react-router-dom";
import { Heart, MapPin, Scale } from "lucide-react";
import type { VehicleListing } from "../types/domain";
import { usePlatform } from "../context/PlatformContext";
import { useCompare } from "../context/CompareContext";

interface VehicleCardProps {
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

export const VehicleCard: React.FC<VehicleCardProps> = ({ vehicle, onToggleFavorite }) => {
  const { formatPrice, formatMileage, isFeatureEnabled, config } = usePlatform();
  const { toggleCompare, isCompared } = useCompare();
  const powerUnit = config.sections.regional.power_unit || "CV";
  const selectedForCompare = isCompared(vehicle.public_id);

  return (
    <article className="vm-card-commercial">
      <div>
        <div style={{ position: "relative", aspectRatio: "16 / 10", backgroundColor: "var(--vm-bg-elevated)" }}>
          <Link to={`/vehiculo/${vehicle.slug}`} aria-label={`Ver ficha de ${vehicle.title}`}>
            {vehicle.primary_image ? (
              <img
                src={vehicle.primary_image}
                alt={`${vehicle.brand_name} ${vehicle.model_name} (${vehicle.year})`}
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

          <div
            style={{
              position: "absolute",
              top: "12px",
              left: "12px",
              display: "flex",
              flexWrap: "wrap",
              gap: "6px",
            }}
          >
            {vehicle.status === "sold" ? (
              <span className="vm-badge vm-badge-sold">Vendido</span>
            ) : vehicle.is_featured ? (
              <span className="vm-badge vm-photo-badge-accent">Selección</span>
            ) : null}
            <span className="vm-badge vm-photo-badge">{vehicle.category_name}</span>
            {vehicle.environmental_badge && vehicle.environmental_badge.code !== "SIN_DISTINTIVO" && (
              <span
                className="vm-badge vm-photo-badge-accent"
                title={vehicle.environmental_badge.label}
              >
                DGT {vehicle.environmental_badge.code === "0" ? "CERO Emisiones" : vehicle.environmental_badge.code}
              </span>
            )}
          </div>
        </div>

        <div style={{ padding: "var(--vm-space-4) var(--vm-space-5)" }}>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: "12px",
              marginBottom: "6px",
            }}
          >
            <div>
              <span className="vm-mono" style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                {formatPrice(vehicle.price_eur)}
              </span>
              {vehicle.monthly_from_eur && vehicle.monthly_from_eur > 0 ? (
                <div className="vm-mono" style={{ fontSize: "0.775rem", color: "var(--vm-text-secondary)" }}>
                  Desde {formatPrice(vehicle.monthly_from_eur)}/mes
                </div>
              ) : null}
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
              <span className="vm-mono" style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                {vehicle.year}
              </span>
              {vehicle.price_indicator ? (
                <span
                  className={`vm-badge ${
                    vehicle.price_indicator.tier === "great_deal" || vehicle.price_indicator.tier === "good_price"
                      ? "vm-badge-accent"
                      : ""
                  }`}
                  title={vehicle.price_indicator.explanation_es}
                  style={{ fontSize: "0.72rem" }}
                >
                  {vehicle.price_indicator.label}
                </span>
              ) : null}
            </div>
          </div>

          <h3 style={{ fontSize: "1.125rem", marginBottom: "10px" }}>
            <Link to={`/vehiculo/${vehicle.slug}`}>{vehicle.title}</Link>
          </h3>

          <dl
            className="vm-mono"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: "8px",
              margin: "12px 0",
              padding: "10px 0",
              borderTop: "1px solid var(--vm-border-subtle)",
              borderBottom: "1px solid var(--vm-border-subtle)",
              fontSize: "0.8125rem",
              color: "var(--vm-text-secondary)",
            }}
          >
            <div>
              <dt style={{ position: "absolute", left: "-9999px" }}>Kilometraje</dt>
              <dd style={{ margin: 0 }}>{formatMileage(vehicle.mileage_km)}</dd>
            </div>
            <div>
              <dt style={{ position: "absolute", left: "-9999px" }}>Potencia</dt>
              <dd style={{ margin: 0 }}>
                {vehicle.power_cv} {powerUnit}
              </dd>
            </div>
            <div>
              <dt style={{ position: "absolute", left: "-9999px" }}>Combustible</dt>
              <dd style={{ margin: 0 }}>{FUEL_LABELS[vehicle.fuel_type] ?? vehicle.fuel_type}</dd>
            </div>
            <div>
              <dt style={{ position: "absolute", left: "-9999px" }}>Cambio</dt>
              <dd style={{ margin: 0 }}>{TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission}</dd>
            </div>
          </dl>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              fontSize: "0.875rem",
              color: "var(--vm-text-secondary)",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <MapPin size={14} aria-hidden="true" />
              {vehicle.location_label_es ??
                (vehicle.city && vehicle.province && vehicle.city.toLowerCase() !== vehicle.province.toLowerCase()
                  ? `${vehicle.city} (${vehicle.province})`
                  : vehicle.city || vehicle.province)}
            </span>
            {vehicle.commercial_tags[0] && (
              <span style={{ fontSize: "0.75rem", color: "var(--vm-text-muted)" }}>
                {vehicle.commercial_tags[0]}
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        style={{
          padding: "0 var(--vm-space-5) var(--vm-space-4)",
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <Link to={`/vehiculo/${vehicle.slug}`} className="vm-btn vm-btn-secondary vm-btn-sm" style={{ flex: 1 }}>
          Ver ficha
        </Link>

        {isFeatureEnabled("vehicle_comparison") && (
          <button
            type="button"
            onClick={() => toggleCompare(vehicle)}
            className={`vm-btn vm-btn-sm ${selectedForCompare ? "vm-btn-primary" : "vm-btn-ghost"}`}
            aria-pressed={selectedForCompare}
            aria-label={
              selectedForCompare
                ? `Quitar ${vehicle.title} del comparador`
                : `Añadir ${vehicle.title} al comparador`
            }
          >
            <Scale size={15} aria-hidden="true" />
            <span>{selectedForCompare ? "En comparador" : "Comparar"}</span>
          </button>
        )}

        {isFeatureEnabled("favorites") && onToggleFavorite && (
          <button
            type="button"
            onClick={() => onToggleFavorite(vehicle.public_id)}
            className="vm-btn vm-btn-ghost vm-btn-sm"
            aria-pressed={vehicle.is_favorited}
            aria-label={
              vehicle.is_favorited
                ? `Quitar ${vehicle.title} de favoritos`
                : `Guardar ${vehicle.title} en favoritos`
            }
          >
            <Heart
              size={16}
              aria-hidden="true"
              fill={vehicle.is_favorited ? "currentColor" : "none"}
              style={{ color: vehicle.is_favorited ? "var(--vm-accent-ink)" : undefined }}
            />
          </button>
        )}
      </div>
    </article>
  );
};
