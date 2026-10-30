import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, MapPin, ShieldCheck } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type { PublicDealerProfile } from "../types/domain";

interface DealersDirectorySummary {
  total_dealers: number;
  verified_dealers: number;
  total_published_vehicles: number;
  available_cities: string[];
}

export const DealersPage: React.FC = () => {
  const { isFeatureEnabled, formatPrice } = usePlatform();
  const [dealers, setDealers] = useState<PublicDealerProfile[]>([]);
  const [summary, setSummary] = useState<DealersDirectorySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [cityFilter, setCityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [ordering, setOrdering] = useState("stock");
  const [onlyVerified, setOnlyVerified] = useState(false);

  const loadDealers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (cityFilter.trim()) params.set("city", cityFilter.trim());
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      if (ordering !== "stock") params.set("ordering", ordering);
      if (onlyVerified) params.set("verified", "1");
      const qs = params.toString();
      const res = await apiRequest<{
        summary?: DealersDirectorySummary;
        results: PublicDealerProfile[];
      }>(`/api/v1/catalog/dealers/${qs ? `?${qs}` : ""}`);
      setDealers(res.results ?? []);
      if (res.summary) setSummary(res.summary);
    } catch {
      setDealers([]);
    } finally {
      setLoading(false);
    }
  }, [cityFilter, categoryFilter, ordering, onlyVerified]);

  useEffect(() => {
    void loadDealers();
  }, [loadDealers]);

  if (!isFeatureEnabled("dealer_directory")) {
    return (
      <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
        <div className="vm-panel">El directorio de concesionarios está temporalmente deshabilitado.</div>
      </div>
    );
  }

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: "16px",
          marginBottom: "var(--vm-space-5)",
        }}
      >
        <div style={{ flex: "1 1 460px" }}>
          <h1 style={{ marginBottom: "6px" }}>Red de concesionarios y especialistas</h1>
          <p style={{ color: "var(--vm-text-secondary)", margin: 0, maxWidth: "62ch" }}>
            Exposiciones profesionales con inventario revisado, atención directa verificada y entrega con factura oficial en España.
          </p>
        </div>

        {summary && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "18px",
              padding: "12px 18px",
              borderRadius: "var(--vm-radius-md)",
              backgroundColor: "var(--vm-bg-surface)",
              border: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Exposiciones activas</div>
              <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                {summary.total_dealers}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Verificadas VÉRTICE</div>
              <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                {summary.verified_dealers}
              </div>
            </div>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>Vehículos en stock</div>
              <div className="vm-mono" style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                {summary.total_published_vehicles}
              </div>
            </div>
          </div>
        )}
      </div>

      <section
        aria-label="Filtrar concesionarios"
        className="vm-panel"
        style={{
          display: "grid",
          gap: "14px",
          marginBottom: "var(--vm-space-6)",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "14px",
            alignItems: "end",
          }}
        >
          <div className="vm-field" style={{ marginBottom: 0 }}>
            <label htmlFor="dealer-city" className="vm-label">
              Ciudad o provincia
            </label>
            <input
              id="dealer-city"
              type="text"
              className="vm-input"
              placeholder="Ej. Madrid, Cáceres, Barcelona..."
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
            />
          </div>

          <div className="vm-field" style={{ marginBottom: 0 }}>
            <label htmlFor="dealer-category" className="vm-label">
              Especialidad
            </label>
            <select
              id="dealer-category"
              className="vm-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">Coches y motocicletas</option>
              <option value="coches">Solo exposiciones con coches</option>
              <option value="motos">Solo exposiciones con motos</option>
            </select>
          </div>

          <div className="vm-field" style={{ marginBottom: 0 }}>
            <label htmlFor="dealer-ordering" className="vm-label">
              Ordenar por
            </label>
            <select
              id="dealer-ordering"
              className="vm-select"
              value={ordering}
              onChange={(e) => setOrdering(e.target.value)}
            >
              <option value="stock">Mayor stock disponible</option>
              <option value="price_asc">Precio de entrada más accesible</option>
              <option value="name">Orden alfabético</option>
            </select>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            paddingTop: "10px",
            borderTop: "1px solid var(--vm-border-subtle)",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            {summary && summary.available_cities.length > 0 && (
              <>
                <span style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>Sedes rápidas:</span>
                <button
                  type="button"
                  className={`vm-btn vm-btn-sm ${cityFilter === "" ? "vm-btn-primary" : "vm-btn-ghost"}`}
                  onClick={() => setCityFilter("")}
                >
                  Toda España
                </button>
                {summary.available_cities.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`vm-btn vm-btn-sm ${cityFilter.toLowerCase() === c.toLowerCase() ? "vm-btn-primary" : "vm-btn-ghost"}`}
                    onClick={() => setCityFilter(c)}
                  >
                    {c}
                  </button>
                ))}
              </>
            )}
          </div>

          <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={onlyVerified}
              onChange={(e) => setOnlyVerified(e.target.checked)}
            />
            <span style={{ fontSize: "0.9rem" }}>Mostrar solo concesionarios verificados</span>
          </label>
        </div>
      </section>

      {loading ? (
        <div className="vm-panel" role="status">
          Cargando exposiciones profesionales...
        </div>
      ) : dealers.length === 0 ? (
        <div className="vm-panel">No se encontraron concesionarios con inventario activo para este filtro.</div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(330px, 1fr))",
            gap: "var(--vm-space-5)",
          }}
        >
          {dealers.map((dealer) => (
            <article key={dealer.dealer_slug} className="vm-card-commercial">
              <div>
                <div style={{ position: "relative", aspectRatio: "16 / 9", backgroundColor: "var(--vm-bg-elevated)" }}>
                  <Link
                    to={`/concesionario/${dealer.dealer_slug}`}
                    aria-label={`Abrir exposición de ${dealer.company_name}`}
                  >
                    <img
                      src={dealer.cover_image_url || "/media/vehicles/porsche-911-gt.jpg"}
                      alt={`Exposición ${dealer.company_name}`}
                      loading="lazy"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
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
                    {dealer.dealer_verified && (
                      <span
                        className="vm-badge vm-photo-badge-accent"
                        style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                      >
                        <ShieldCheck size={13} aria-hidden="true" />
                        <span>Concesionario verificado</span>
                      </span>
                    )}
                    {dealer.categories_summary_es && (
                      <span className="vm-badge vm-photo-badge">{dealer.categories_summary_es}</span>
                    )}
                  </div>
                </div>

                <div style={{ padding: "var(--vm-space-4) var(--vm-space-5)" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: "8px" }}>
                    <div
                      aria-hidden="true"
                      style={{
                        width: "42px",
                        height: "42px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-brand-forest)",
                        color: "var(--vm-accent-ink)",
                        border: "1px solid var(--vm-border-strong)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontFamily: "var(--vm-font-display)",
                        fontWeight: 700,
                        fontSize: "0.92rem",
                        flexShrink: 0,
                      }}
                    >
                      {dealer.initials || "VM"}
                    </div>
                    <div style={{ flex: 1 }}>
                      <h2 style={{ margin: "0 0 4px", fontSize: "1.18rem" }}>
                        <Link to={`/concesionario/${dealer.dealer_slug}`}>{dealer.company_name}</Link>
                      </h2>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: "10px",
                          color: "var(--vm-text-secondary)",
                          fontSize: "0.85rem",
                        }}
                      >
                        {dealer.city && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            <MapPin size={14} aria-hidden="true" />
                            <span>{dealer.city}</span>
                          </span>
                        )}
                        <span style={{ color: "var(--vm-accent-ink)", fontWeight: 600 }}>
                          {dealer.response_badge_es || `${dealer.response_rate_pct}% consultas atendidas`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {dealer.brands_summary_es && (
                    <div
                      style={{
                        fontSize: "0.825rem",
                        fontWeight: 600,
                        color: "var(--vm-text-primary)",
                        marginBottom: "6px",
                      }}
                    >
                      {dealer.brands_summary_es}
                    </div>
                  )}

                  {dealer.dealer_bio && (
                    <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", margin: "6px 0 0" }}>
                      {dealer.dealer_bio}
                    </p>
                  )}

                  {dealer.dealer_schedule && (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "0.8rem",
                        color: "var(--vm-text-muted)",
                        marginTop: "10px",
                      }}
                    >
                      <Clock size={13} aria-hidden="true" />
                      <span>{dealer.dealer_schedule}</span>
                    </div>
                  )}

                  {typeof dealer.min_price_eur === "number" && dealer.min_price_eur > 0 && (
                    <div
                      style={{
                        marginTop: "12px",
                        paddingTop: "10px",
                        borderTop: "1px solid var(--vm-border-subtle)",
                        fontSize: "0.85rem",
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <span>
                        Desde <strong className="vm-mono">{formatPrice(dealer.min_price_eur)}</strong>
                      </span>
                      {typeof dealer.min_monthly_from_eur === "number" && dealer.min_monthly_from_eur > 0 && (
                        <span className="vm-mono" style={{ color: "var(--vm-accent-ink)", fontWeight: 700 }}>
                          Desde {formatPrice(dealer.min_monthly_from_eur)}/mes
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div
                style={{
                  padding: "12px var(--vm-space-5) var(--vm-space-4)",
                  borderTop: "1px solid var(--vm-border-subtle)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                  <strong className="vm-mono">{dealer.published_listings_count}</strong>{" "}
                  {dealer.published_listings_count === 1 ? "vehículo disponible" : "vehículos disponibles"}
                </div>

                <Link
                  to={`/concesionario/${dealer.dealer_slug}`}
                  className="vm-btn vm-btn-primary vm-btn-sm"
                >
                  Ver exposición
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
