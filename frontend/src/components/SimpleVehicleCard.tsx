import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import { ApiRequestError, apiRequest } from "../api/client";
import { ResponsiveImage } from "./ResponsiveImage";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import { useToast } from "../context/ToastContext";
import type { VehicleListing } from "../types/domain";

function fuelLabel(value: string, fuels: { value: string; label: string }[]): string {
  return fuels.find((fuel) => fuel.value === value)?.label ?? value;
}

export const SimpleVehicleCard: React.FC<{ vehicle: VehicleListing }> = ({ vehicle }) => {
  const { config, formatPrice, formatMileage } = usePlatform();
  const { user, hasPerm } = useAuth();
  const { notify } = useToast();
  const isStaff = Boolean(user && (user.role_slug === "admin" || hasPerm("moderation.review_listings")));
  const [featured, setFeatured] = useState(vehicle.is_featured);
  const [featuredBusy, setFeaturedBusy] = useState(false);
  const fuels = config.sections.catalog_schema.allowed_fuel_types ?? [];
  const image =
    vehicle.primary_image ||
    vehicle.cover_image_url ||
    vehicle.gallery_preview_urls?.[0] ||
    "/media/vehicles/porsche-911-gt.jpg";
  const detailPath = "/vehiculo/" + vehicle.slug;

  useEffect(() => {
    setFeatured(vehicle.is_featured);
  }, [vehicle.is_featured]);

  const toggleFeatured = async () => {
    setFeaturedBusy(true);
    try {
      const updated = await apiRequest<{ is_featured: boolean }>(
        "/api/v1/admin/moderation/listings/" + vehicle.public_id + "/feature/",
        { method: "PATCH", body: { is_featured: !featured } }
      );
      setFeatured(Boolean(updated.is_featured));
      notify(
        updated.is_featured ? "Vehículo destacado en el catálogo." : "Vehículo retirado de los destacados.",
        "success"
      );
    } catch (caught) {
      notify(
        caught instanceof ApiRequestError
          ? caught.message
          : "No se pudo cambiar el estado destacado.",
        "error"
      );
    } finally {
      setFeaturedBusy(false);
    }
  };

  return (
    <article className="vm-simple-card">
      <div className="vm-simple-card-media-wrap">
        <Link to={detailPath} className="vm-simple-card-media" aria-label={vehicle.title}>
          <ResponsiveImage
            src={image}
            alt={vehicle.title}
            sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 33vw"
            widths={[400, 760]}
            loading="lazy"
          />
          {vehicle.status === "sold" && <span className="vm-badge vm-badge-sold">Vendido</span>}
        </Link>
        {isStaff && (
          <button
            type="button"
            className={"vm-simple-card-admin-star" + (featured ? " is-active" : "")}
            aria-label={(featured ? "Quitar destacado a " : "Destacar ") + vehicle.title}
            aria-pressed={featured}
            disabled={featuredBusy}
            onClick={() => void toggleFeatured()}
          >
            <Star size={16} aria-hidden="true" fill={featured ? "currentColor" : "none"} />
          </button>
        )}
      </div>
      <div className="vm-simple-card-body">
        <span className="vm-simple-card-kicker">{vehicle.category_name || "Vehículo"}</span>
        <h3>
          <Link to={detailPath}>{vehicle.title}</Link>
        </h3>
        <p className="vm-simple-card-price">{formatPrice(vehicle.price_eur)}</p>
        <p className="vm-simple-card-meta">
          {vehicle.year} · {formatMileage(vehicle.mileage_km)} · {fuelLabel(vehicle.fuel_type, fuels)} · {vehicle.city}
        </p>
        <div className="vm-simple-card-actions">
          {isStaff ? (
            <Link to={detailPath + "#admin-gestion"} className="vm-btn vm-btn-secondary vm-btn-sm">
              Gestionar
            </Link>
          ) : (
            <Link to={detailPath + "#solicitar-informacion"} className="vm-btn vm-btn-primary vm-btn-sm">
              Solicitar información
            </Link>
          )}
          <Link to={detailPath} className="vm-simple-text-link">
            Ver ficha
          </Link>
        </div>
      </div>
    </article>
  );
};
