import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Clock, MapPin, Search, ShieldCheck } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type { PublicDealerProfile, VehicleListing } from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";

export const DealerShowroomPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { formatPrice } = usePlatform();
  const [dealer, setDealer] = useState<PublicDealerProfile | null>(null);
  const [listings, setListings] = useState<VehicleListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError("");
    apiRequest<{ dealer: PublicDealerProfile; listings: VehicleListing[] }>(
      `/api/v1/catalog/dealers/${slug}/`
    )
      .then((res) => {
        setDealer(res.dealer);
        setListings(res.listings ?? []);
      })
      .catch((err) => {
        setError(err instanceof ApiRequestError ? err.message : "Exposición no disponible.");
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of listings) {
      if (item.category_slug && item.category_name) {
        map.set(item.category_slug, item.category_name);
      }
    }
    return Array.from(map.entries());
  }, [listings]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings.filter((item) => {
      if (selectedCategory !== "all" && item.category_slug !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.title} ${item.brand_name} ${item.model_name} ${item.year}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [listings, searchQuery, selectedCategory]);

  if (loading) {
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
            gap: "16px",
          }}
        >
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
              <h1 style={{ margin: 0, fontSize: "1.8rem" }}>{dealer.company_name}</h1>
              {dealer.dealer_verified && (
                <span className="vm-badge vm-badge-accent" style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>Concesionario verificado</span>
                </span>
              )}
            </div>

            {dealer.dealer_bio && (
              <p style={{ color: "var(--vm-text-secondary)", marginTop: "10px", maxWidth: "70ch" }}>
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

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "20px",
              padding: "12px 16px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-elevated)",
            }}
          >
            <div>
              <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Unidades publicadas</div>
              <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700 }}>
                {dealer.published_listings_count}
              </div>
            </div>
            {typeof dealer.min_price_eur === "number" && dealer.min_price_eur > 0 && (
              <div>
                <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Desde contado</div>
                <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                  {formatPrice(dealer.min_price_eur)}
                </div>
              </div>
            )}
            {typeof dealer.min_monthly_from_eur === "number" && dealer.min_monthly_from_eur > 0 && (
              <div>
                <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Cuota orientativa desde</div>
                <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                  {formatPrice(dealer.min_monthly_from_eur)}/mes
                </div>
              </div>
            )}
            <div>
              <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>Tasa de respuesta</div>
              <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                {dealer.response_rate_pct}%
              </div>
            </div>
          </div>
        </div>
      </section>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          marginBottom: "var(--vm-space-4)",
        }}
      >
        <h2 style={{ margin: 0 }}>Inventario disponible ({filteredListings.length})</h2>
        {listings.length > 1 && (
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
                placeholder="Buscar marca o modelo..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ paddingLeft: "36px" }}
              />
            </div>
            {categories.length > 1 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                <button
                  type="button"
                  className={`vm-btn vm-btn-sm ${selectedCategory === "all" ? "vm-btn-primary" : "vm-btn-secondary"}`}
                  onClick={() => setSelectedCategory("all")}
                >
                  Todas
                </button>
                {categories.map(([slug, name]) => (
                  <button
                    key={slug}
                    type="button"
                    className={`vm-btn vm-btn-sm ${selectedCategory === slug ? "vm-btn-primary" : "vm-btn-secondary"}`}
                    onClick={() => setSelectedCategory(slug)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {filteredListings.length === 0 ? (
        <div className="vm-panel">Actualmente no hay unidades publicadas que coincidan con este filtro.</div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
            gap: "var(--vm-space-5)",
          }}
        >
          {filteredListings.map((item) => (
            <VehicleCard key={item.public_id} vehicle={item} />
          ))}
        </div>
      )}
    </div>
  );
};
