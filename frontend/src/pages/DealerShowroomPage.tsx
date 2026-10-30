import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Clock, MapPin, Search, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type { PublicDealerProfile, VehicleListing } from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";

interface ShowroomCategoryOption {
  slug: string;
  name: string;
  count: number;
}

interface DealerShowroomPayload {
  dealer: PublicDealerProfile;
  total_published_count?: number;
  filtered_count?: number;
  available_categories?: ShowroomCategoryOption[];
  listings: VehicleListing[];
}

export const DealerShowroomPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { formatPrice } = usePlatform();
  const [dealer, setDealer] = useState<PublicDealerProfile | null>(null);
  const [listings, setListings] = useState<VehicleListing[]>([]);
  const [availableCategories, setAvailableCategories] = useState<ShowroomCategoryOption[]>([]);
  const [totalPublishedCount, setTotalPublishedCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [ordering, setOrdering] = useState("featured");

  const loadShowroom = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (selectedCategory !== "all") params.set("category", selectedCategory);
      if (ordering !== "featured") params.set("ordering", ordering);
      const qs = params.toString();

      const res = await apiRequest<DealerShowroomPayload>(
        `/api/v1/catalog/dealers/${slug}/${qs ? `?${qs}` : ""}`
      );
      setDealer(res.dealer);
      const nextListings = res.listings ?? [];
      setListings(nextListings);
      if (Array.isArray(res.available_categories)) {
        setAvailableCategories(res.available_categories);
      }
      setTotalPublishedCount(
        typeof res.total_published_count === "number"
          ? res.total_published_count
          : res.dealer?.published_listings_count ?? nextListings.length
      );
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Exposición no disponible.");
    } finally {
      setLoading(false);
    }
  }, [slug, searchQuery, selectedCategory, ordering]);

  useEffect(() => {
    void loadShowroom();
  }, [loadShowroom]);

  if (loading && !dealer) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-panel" role="status">
          Cargando exposición del concesionario...
        </div>
      </div>
    );
  }

  if (error || !dealer) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
        <div className="vm-alert vm-alert-error" role="alert">
          {error || "Concesionario no encontrado."}
        </div>
      </div>
    );
  }

  const hasFiltersActive = searchQuery.trim() !== "" || selectedCategory !== "all";

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
      <div style={{ marginBottom: "var(--vm-space-4)" }}>
        <Link to="/concesionarios" className="vm-btn vm-btn-ghost vm-btn-sm">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Volver a concesionarios</span>
        </Link>
      </div>

      <section className="vm-panel" style={{ marginBottom: "var(--vm-space-6)" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "20px",
          }}
        >
          <div style={{ flex: "1 1 420px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
              <h1 style={{ margin: 0, fontSize: "1.8rem" }}>{dealer.company_name}</h1>
              {dealer.dealer_verified && (
                <span
                  className="vm-badge vm-badge-accent"
                  style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
                >
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>Concesionario verificado</span>
                </span>
              )}
            </div>

            {dealer.brands_summary_es && (
              <div style={{ fontWeight: 600, color: "var(--vm-accent-ink)", marginTop: "8px", fontSize: "0.95rem" }}>
                {dealer.brands_summary_es}
              </div>
            )}

            {dealer.dealer_bio && (
              <p style={{ color: "var(--vm-text-secondary)", marginTop: "8px", maxWidth: "70ch" }}>
                {dealer.dealer_bio}
              </p>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "18px",
                color: "var(--vm-text-secondary)",
                fontSize: "0.9rem",
                marginTop: "12px",
              }}
            >
              {dealer.city && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <MapPin size={15} aria-hidden="true" />
                  <span>{dealer.city}</span>
                </span>
              )}
              {dealer.dealer_schedule && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <Clock size={15} aria-hidden="true" />
                  <span>{dealer.dealer_schedule}</span>
                </span>
              )}
            </div>
          </div>

          <dl
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "24px",
              margin: 0,
              paddingTop: "14px",
              borderTop: "1px solid var(--vm-border-subtle)",
              width: "100%",
            }}
          >
            <div>
              <dt style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Unidades publicadas</dt>
              <dd className="vm-mono" style={{ margin: "2px 0 0", fontSize: "1.35rem", fontWeight: 700 }}>
                {dealer.published_listings_count}
              </dd>
            </div>
            {typeof dealer.min_price_eur === "number" && dealer.min_price_eur > 0 && (
              <div>
                <dt style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Desde contado</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontSize: "1.2rem", fontWeight: 700 }}>
                  {formatPrice(dealer.min_price_eur)}
                </dd>
              </div>
            )}
            {typeof dealer.min_monthly_from_eur === "number" && dealer.min_monthly_from_eur > 0 && (
              <div>
                <dt style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Cuota orientativa desde</dt>
                <dd className="vm-mono" style={{ margin: "2px 0 0", fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                  {formatPrice(dealer.min_monthly_from_eur)}/mes
                </dd>
              </div>
            )}
            <div>
              <dt style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Atención al cliente</dt>
              <dd className="vm-mono" style={{ margin: "2px 0 0", fontSize: "1.05rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                {dealer.response_badge_es || `${dealer.response_rate_pct}%`}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <div
        className="vm-panel"
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "14px",
          marginBottom: "var(--vm-space-5)",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
            Inventario disponible ({listings.length}
            {hasFiltersActive && totalPublishedCount > listings.length ? ` de ${totalPublishedCount}` : ""})
          </h2>
        </div>

        {(totalPublishedCount > 1 || listings.length > 1) && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
            <div style={{ position: "relative", minWidth: "240px" }}>
              <Search
                size={15}
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--vm-text-muted)",
                }}
              />
              <input
                type="search"
                className="vm-input"
                aria-label="Buscar modelo dentro de esta exposición"
                placeholder="Ej. Porsche, Taycan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ paddingLeft: "36px" }}
              />
            </div>

            {availableCategories.length > 1 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                <button
                  type="button"
                  className={`vm-btn vm-btn-sm ${selectedCategory === "all" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                  onClick={() => setSelectedCategory("all")}
                >
                  Todas ({totalPublishedCount})
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat.slug}
                    type="button"
                    className={`vm-btn vm-btn-sm ${selectedCategory === cat.slug ? "vm-btn-primary" : "vm-btn-secondary"}`}
                    onClick={() => setSelectedCategory(cat.slug)}
                  >
                    {cat.name} ({cat.count})
                  </button>
                ))}
              </div>
            )}

            <select
              aria-label="Ordenar vehículos de la exposición"
              className="vm-select"
              style={{ width: "auto", minWidth: "185px" }}
              value={ordering}
              onChange={(e) => setOrdering(e.target.value)}
            >
              <option value="featured">Destacados primero</option>
              <option value="price_asc">Menor precio primero</option>
              <option value="price_desc">Mayor precio primero</option>
              <option value="mileage_asc">Menos kilómetros</option>
            </select>
          </div>
        )}
      </div>

      {listings.length === 0 ? (
        <div className="vm-panel" style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
          <span>Actualmente no hay unidades publicadas que coincidan con este filtro.</span>
          {hasFiltersActive && (
            <button
              type="button"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("all");
              }}
            >
              Ver todo el inventario de la exposición
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
            gap: "var(--vm-space-5)",
          }}
        >
          {listings.map((item) => (
            <VehicleCard key={item.public_id} vehicle={item} />
          ))}
        </div>
      )}
    </div>
  );
};
