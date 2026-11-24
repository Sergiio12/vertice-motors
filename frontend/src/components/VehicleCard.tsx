import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { prefetchVehicleDetail } from "../utils/routePrefetch";
import {
  VEHICLE_DETAIL_TITLE_ID,
  markTransitionSource,
  runViewTransition,
  setPendingFocusTarget,
} from "../utils/viewTransitions";
import { ResponsiveImage, HERO_PHOTO_WIDTH, HERO_PHOTO_HEIGHT } from "./ResponsiveImage";
import { ChevronLeft, ChevronRight, Heart, MapPin, Scale } from "lucide-react";
import type { VehicleListing } from "../types/domain";
import { usePlatform } from "../context/PlatformContext";
import { useCompare } from "../context/CompareContext";

interface Props {
  vehicle: VehicleListing;
  onToggleFavorite?: (publicId: string) => void;
  compact?: boolean;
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

function formatDgtShortCode(code?: string): string | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  if (!normalized || normalized === "SIN") return null;
  if (normalized === "0" || normalized.startsWith("0 ")) return "DGT CERO";
  if (normalized === "ECO") return "DGT ECO";
  if (normalized === "C") return "DGT C";
  if (normalized === "B") return "DGT B";
  return `DGT ${normalized}`;
}


const VehicleCardInner: React.FC<Props> = ({ vehicle, onToggleFavorite, compact = false }) => {
  const { formatPrice, formatMileage, isFeatureEnabled, uiLabel } = usePlatform();
  const { isCompared, toggleCompare } = useCompare();

  const compared = isCompared(vehicle.public_id);
  const previewPhotos = React.useMemo(() => {
    const out: string[] = [];
    if (vehicle.primary_image) out.push(vehicle.primary_image);
    if (Array.isArray(vehicle.gallery_preview_urls)) {
      for (const u of vehicle.gallery_preview_urls) {
        if (u && !out.includes(u)) out.push(u);
      }
    }
    return out;
  }, [vehicle.primary_image, vehicle.gallery_preview_urls]);

  const [photoIdx, setPhotoIdx] = useState<number>(0);
  const touchStartXRef = useRef<number | null>(null);
  const mediaRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  /**
   * Abre la ficha con un morph entre la fotografía de la tarjeta y la de la ficha.
   * Solo se intercepta el clic principal sin modificadores: abrir en otra pestaña o
   * descargar el enlace debe seguir funcionando como siempre.
   */
  const handleDetailNavigation = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      markTransitionSource(mediaRef.current);
      setPendingFocusTarget(VEHICLE_DETAIL_TITLE_ID);
      runViewTransition(() => navigate(`/vehiculo/${vehicle.slug}`));
    },
    [navigate, vehicle.slug]
  );

  useEffect(() => {
    setPhotoIdx(0);
  }, [vehicle.public_id]);

  const safeIdx = previewPhotos.length > 0 ? photoIdx % previewPhotos.length : 0;
  const photoUrl = previewPhotos[safeIdx] || "";
  const hasMultiplePreviewPhotos = previewPhotos.length > 1;

  const fuelLabel = FUEL_LABELS[vehicle.fuel_type] ?? vehicle.fuel_type;
  const transLabel = TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission;
  const locationText =
    vehicle.location_label_es ||
    (vehicle.city &&
    vehicle.province &&
    vehicle.city.trim().toLowerCase() !== vehicle.province.trim().toLowerCase()
      ? `${vehicle.city} (${vehicle.province})`
      : vehicle.city || vehicle.province);

  const dgtChip = formatDgtShortCode(vehicle.environmental_badge?.code);
  const showMonthly =
    isFeatureEnabled("financing_simulator") &&
    typeof vehicle.monthly_from_eur === "number" &&
    vehicle.monthly_from_eur > 0;

  const detailCtaLabel = uiLabel("card_detail_cta", "Ver ficha");
  const compareBtnLabel = uiLabel("card_compare_cta", "Comparar");
  const comparedBtnLabel = uiLabel("card_compared_cta", "En comparador");

  return (
    <article
      className={`vm-card vm-vehicle-card${compact ? " vm-vehicle-card--compact" : ""}`}
      onPointerEnter={() => void prefetchVehicleDetail(vehicle.slug)}
      onFocus={() => void prefetchVehicleDetail(vehicle.slug)}
      onTouchStart={() => void prefetchVehicleDetail(vehicle.slug)}
    >
      <div
        ref={mediaRef}
        className="vm-vehicle-card-media"
        onTouchStart={(e) => {
          if (!hasMultiplePreviewPhotos) return;
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (!hasMultiplePreviewPhotos || touchStartXRef.current === null) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          const deltaX = endX - touchStartXRef.current;
          touchStartXRef.current = null;
          if (Math.abs(deltaX) >= 36) {
            setPhotoIdx((prev) =>
              deltaX < 0
                ? (prev + 1) % previewPhotos.length
                : (prev - 1 + previewPhotos.length) % previewPhotos.length
            );
          }
        }}
      >
        <Link
          to={`/vehiculo/${vehicle.slug}`}
          onClick={handleDetailNavigation}
          tabIndex={-1}
          aria-hidden="true"
          style={{ display: "block", width: "100%", height: "100%" }}
        >
          {photoUrl ? (
            <ResponsiveImage
              key={photoUrl}
              src={photoUrl}
              alt=""
              // La tarjeta mide entre 260 y 380 px de ancho: nunca hace falta el original de 1408 px.
              sizes="(max-width: 720px) 92vw, (max-width: 1180px) 46vw, 32vw"
              widths={[160, 560, 1100]}
              width={HERO_PHOTO_WIDTH}
              height={HERO_PHOTO_HEIGHT}
              loading="lazy"
              className="vm-surface-enter"
            />
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background:
                  "radial-gradient(circle at 50% 35%, rgba(23, 97, 62, 0.25), transparent 70%), var(--vm-bg-primary)",
                color: "var(--vm-text-secondary)",
                fontSize: "0.875rem",
                fontWeight: 600,
              }}
            >
              {vehicle.brand_name} {vehicle.model_name}
            </div>
          )}
        </Link>

        <div
          style={{
            position: "absolute",
            top: "10px",
            left: "10px",
            zIndex: 2,
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            pointerEvents: "none",
          }}
        >
          {vehicle.status === "sold" && (
            <span
              style={{
                padding: "4px 10px",
                borderRadius: "var(--vm-radius-sm)",
                backgroundColor: "#070B09",
                border: "1px solid #594418",
                color: "#F5B942",
                fontSize: "0.78rem",
                fontWeight: 700,
              }}
            >
              Vendido
            </span>
          )}

          {dgtChip && (
            <span
              title={vehicle.environmental_badge?.label}
              style={{
                padding: "4px 9px",
                borderRadius: "var(--vm-radius-sm)",
                backgroundColor: "#070B09",
                border: "1px solid #1C3A2B",
                color: "#EDF3EF",
                fontSize: "0.78rem",
                fontWeight: 700,
                letterSpacing: "0.01em",
              }}
            >
              {dgtChip}
            </span>
          )}

          {hasMultiplePreviewPhotos ? (
            <span
              className="vm-mono"
              style={{
                padding: "4px 8px",
                borderRadius: "var(--vm-radius-sm)",
                backgroundColor: "#070B09",
                border: "1px solid var(--vm-border-subtle)",
                color: "var(--vm-text-secondary)",
                fontSize: "0.75rem",
                fontWeight: 600,
              }}
            >
              {safeIdx + 1} / {previewPhotos.length}
            </span>
          ) : (
            typeof vehicle.image_count === "number" &&
            vehicle.image_count > 1 && (
              <span
                style={{
                  padding: "4px 8px",
                  borderRadius: "var(--vm-radius-sm)",
                  backgroundColor: "#070B09",
                  border: "1px solid var(--vm-border-subtle)",
                  color: "var(--vm-text-secondary)",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                }}
              >
                {vehicle.image_count} fotos
              </span>
            )
          )}
        </div>

        {hasMultiplePreviewPhotos && (
          <div
            style={{
              position: "absolute",
              bottom: "8px",
              right: "8px",
              zIndex: 2,
              display: "inline-flex",
              gap: "4px",
            }}
          >
            <button
              type="button"
              aria-label={`Foto anterior de ${vehicle.title}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setPhotoIdx((prev) => (prev - 1 + previewPhotos.length) % previewPhotos.length);
              }}
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "var(--vm-radius-sm)",
                border: "1px solid var(--vm-border-strong)",
                backgroundColor: "rgba(7, 11, 9, 0.88)",
                color: "var(--vm-text-primary)",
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
              aria-label={`Foto siguiente de ${vehicle.title}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setPhotoIdx((prev) => (prev + 1) % previewPhotos.length);
              }}
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "var(--vm-radius-sm)",
                border: "1px solid var(--vm-border-strong)",
                backgroundColor: "rgba(7, 11, 9, 0.88)",
                color: "var(--vm-text-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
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
              zIndex: 2,
              width: "44px",
              height: "44px",
              borderRadius: "var(--vm-radius-md)",
              border: "1px solid var(--vm-border-strong)",
              backgroundColor: "rgba(7, 11, 9, 0.86)",
              backdropFilter: "blur(8px)",
              color: vehicle.is_favorited ? "var(--vm-brand-accent)" : "var(--vm-text-primary)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transition: "transform 160ms var(--vm-ease-out), border-color 180ms var(--vm-ease-out), color 180ms var(--vm-ease-out)",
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
              <Link
                to={`/vehiculo/${vehicle.slug}`}
                onClick={handleDetailNavigation}
                style={{ color: "var(--vm-text-primary)" }}
              >
                {vehicle.title}
              </Link>
            </h2>
            {locationText && (
              <div
                style={{
                  display: "inline-flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "4px",
                  marginTop: "4px",
                  fontSize: "0.8rem",
                  color: "var(--vm-text-secondary)",
                }}
              >
                <MapPin size={13} aria-hidden="true" />
                <span>{locationText}</span>
                {typeof vehicle.distance_km_from_origin === "number" && (
                  <span className="vm-mono" style={{ color: "var(--vm-text-primary)", fontWeight: 600 }}>
                    {vehicle.distance_km_from_origin === 0
                      ? "· en tu localidad"
                      : `· a ${vehicle.distance_km_from_origin} km`}
                  </span>
                )}
              </div>
            )}
          </div>

          <div style={{ textAlign: "right", flexShrink: 0 }}>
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
            {showMonthly && (
              <div
                className="vm-mono"
                style={{
                  marginTop: "2px",
                  fontSize: "0.78rem",
                  color: "var(--vm-text-secondary)",
                  whiteSpace: "nowrap",
                }}
              >
                Desde {formatPrice(vehicle.monthly_from_eur!)}/mes
              </div>
            )}
            {vehicle.price_indicator?.label && (
              <div style={{ marginTop: "4px" }}>
                <span
                  title={vehicle.price_indicator.explanation_es}
                  style={{
                    display: "inline-block",
                    padding: "2px 8px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "var(--vm-bg-elevated)",
                    border:
                      vehicle.price_indicator.tier === "great_deal" ||
                      vehicle.price_indicator.tier === "good_price"
                        ? "1px solid var(--vm-border-emerald)"
                        : "1px solid var(--vm-border-subtle)",
                    color:
                      vehicle.price_indicator.tier === "great_deal" ||
                      vehicle.price_indicator.tier === "good_price"
                        ? "var(--vm-brand-accent)"
                        : "var(--vm-text-primary)",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                  }}
                >
                  {vehicle.price_indicator.label}
                </span>
              </div>
            )}
          </div>
        </div>

        <div
          className="vm-mono"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px 10px",
            fontSize: "0.79rem",
            color: "var(--vm-text-secondary)",
            padding: "8px 10px",
            borderRadius: "var(--vm-radius-sm)",
            backgroundColor: "rgba(9, 14, 11, 0.72)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <span style={{ color: "var(--vm-text-primary)", fontWeight: 600 }}>{vehicle.year}</span>
          <span aria-hidden="true">·</span>
          <span>{formatMileage(vehicle.mileage_km)}</span>
          <span aria-hidden="true">·</span>
          <span>{vehicle.power_cv} CV</span>
          <span aria-hidden="true">·</span>
          <span>{fuelLabel}</span>
          <span aria-hidden="true">·</span>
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
              onClick={handleDetailNavigation}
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
                  ? `${comparedBtnLabel || "En comparador"} — Quitar ${vehicle.title} del comparador`
                  : `${compareBtnLabel} — Añadir ${vehicle.title} al comparador`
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

export const VehicleCard = React.memo(VehicleCardInner);
