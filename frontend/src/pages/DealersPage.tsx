import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, ShieldCheck } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import type { PublicDealerProfile } from "../types/domain";

export const DealersPage: React.FC = () => {
  const { isFeatureEnabled, formatPrice } = usePlatform();
  const [dealers, setDealers] = useState<PublicDealerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [cityFilter, setCityFilter] = useState("");
  const [onlyVerified, setOnlyVerified] = useState(false);

  const loadDealers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (cityFilter.trim()) params.set("city", cityFilter.trim());
      if (onlyVerified) params.set("verified", "1");
      const qs = params.toString();
      const res = await apiRequest<{ results: PublicDealerProfile[] }>(
        `/api/v1/catalog/dealers/${qs ? `?${qs}` : ""}`
      );
      setDealers(res.results ?? []);
    } catch {
      setDealers([]);
    } finally {
      setLoading(false);
    }
  }, [cityFilter, onlyVerified]);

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
      <div style={{ marginBottom: "var(--vm-space-5)" }}>
        <h1 style={{ marginBottom: "6px" }}>Red de concesionarios y especialistas</h1>
        <p style={{ color: "var(--vm-text-secondary)", margin: 0, maxWidth: "70ch" }}>
          Exposiciones profesionales con inventario activo, ratio de respuesta auditado y trazabilidad verificada en España.
        </p>
      </div>

      <section
        aria-label="Filtrar concesionarios"
        className="vm-panel"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "16px",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "var(--vm-space-6)",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", flex: 1 }}>
          <label htmlFor="dealer-city" className="vm-label" style={{ whiteSpace: "nowrap" }}>
            Ciudad o provincia
          </label>
          <input
            id="dealer-city"
            type="text"
            className="vm-input"
            style={{ maxWidth: "260px" }}
            placeholder="Ej. Madrid, Cáceres, Valencia..."
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
          />
        </div>

        <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={onlyVerified}
            onChange={(e) => setOnlyVerified(e.target.checked)}
          />
          <span style={{ fontSize: "0.9375rem" }}>Mostrar solo concesionarios verificados</span>
        </label>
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
            gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))",
            gap: "var(--vm-space-5)",
          }}
        >
          {dealers.map((dealer) => {
            const initials = dealer.company_name
              .split(" ")
              .filter(Boolean)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() ?? "")
              .join("");
            return (
              <article
                key={dealer.dealer_slug}
                className="vm-panel"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "16px",
                  border: "1px solid var(--vm-border-strong)",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: "10px" }}>
                    <div
                      aria-hidden="true"
                      style={{
                        width: "44px",
                        height: "44px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-brand-forest)",
                        color: "var(--vm-accent-ink)",
                        border: "1px solid var(--vm-border-strong)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontFamily: "var(--vm-font-display)",
                        fontWeight: 700,
                        fontSize: "0.95rem",
                        flexShrink: 0,
                      }}
                    >
                      {initials || "VM"}
                    </div>
                    <div style={{ flex: 1 }}>
                      <h2 style={{ margin: "0 0 6px", fontSize: "1.2rem" }}>{dealer.company_name}</h2>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                        {dealer.dealer_verified && (
                          <span
                            className="vm-badge vm-badge-accent"
                            style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            <ShieldCheck size={14} aria-hidden="true" />
                            <span>Concesionario verificado</span>
                          </span>
                        )}
                        {dealer.city && (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              color: "var(--vm-text-secondary)",
                              fontSize: "0.85rem",
                            }}
                          >
                            <MapPin size={14} aria-hidden="true" />
                            <span>{dealer.city}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {dealer.dealer_bio && (
                    <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.92rem", margin: "10px 0 0" }}>
                      {dealer.dealer_bio}
                    </p>
                  )}

                  {dealer.dealer_schedule && (
                    <div style={{ fontSize: "0.8rem", color: "var(--vm-text-muted)", marginTop: "8px" }}>
                      Horario: {dealer.dealer_schedule}
                    </div>
                  )}

                  {typeof dealer.min_price_eur === "number" && dealer.min_price_eur > 0 && (
                    <div
                      style={{
                        marginTop: "12px",
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        fontSize: "0.85rem",
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <span>
                        Vehículos desde <strong className="vm-mono">{formatPrice(dealer.min_price_eur)}</strong>
                      </span>
                      {typeof dealer.min_monthly_from_eur === "number" && dealer.min_monthly_from_eur > 0 && (
                        <span className="vm-mono" style={{ color: "var(--vm-accent-ink)", fontWeight: 700 }}>
                          Desde {formatPrice(dealer.min_monthly_from_eur)}/mes
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    paddingTop: "12px",
                    borderTop: "1px solid var(--vm-border-subtle)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <div style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                    Stock: <strong className="vm-mono">{dealer.published_listings_count}</strong> · Respuesta:{" "}
                    <strong className="vm-mono">{dealer.response_rate_pct}%</strong>
                  </div>

                  <Link
                    to={`/concesionario/${dealer.dealer_slug}`}
                    className="vm-btn vm-btn-primary vm-btn-sm"
                  >
                    Ver exposición
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
