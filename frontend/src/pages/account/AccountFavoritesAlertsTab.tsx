import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Scale } from "lucide-react";
import { apiRequest } from "../../api/client";
import { VehicleCard } from "../../components/VehicleCard";
import { useCompare } from "../../context/CompareContext";
import { usePlatform } from "../../context/PlatformContext";
import type { VehicleListing } from "../../types/domain";

interface SavedSearchAlertItem {
  public_id: string;
  name: string;
  criteria_summary_es: string;
  live_matches_count: number;
  best_match?: {
    title: string;
    slug: string;
    price_eur: number;
    year: number;
  } | null;
  catalog_url: string;
  is_active: boolean;
}

interface FavoritesPortfolioSummary {
  saved_count: number;
  min_price_eur: number;
  max_price_eur: number;
  min_monthly_from_eur: number;
  eco_zero_count: number;
  price_drops_count: number;
  max_price_drop_eur: number;
  headline_es: string;
}

export const AccountFavoritesAlertsTab: React.FC = () => {
  const { config, formatPrice, formatMileage, isFeatureEnabled } = usePlatform();
  const { addToCompare, clearCompare, openCompareModal } = useCompare();

  const [loadingTab, setLoadingTab] = useState(true);
  const [favorites, setFavorites] = useState<VehicleListing[]>([]);
  const [favoritesOnlyDrops, setFavoritesOnlyDrops] = useState<boolean>(false);
  const [favoritesPortfolio, setFavoritesPortfolio] = useState<FavoritesPortfolioSummary | null>(null);
  const [savedAlerts, setSavedAlerts] = useState<SavedSearchAlertItem[]>([]);

  const loadFavorites = useCallback(async () => {
    setLoadingTab(true);
    type FavoritesBootstrap = {
      results?: VehicleListing[];
      portfolio_summary?: FavoritesPortfolioSummary;
      saved_alerts?: SavedSearchAlertItem[];
    };
    try {
      const alertsFeature = isFeatureEnabled("saved_search_alerts");
      // Pestaña «Guardados» en 1 sola petición: vehículos guardados + resumen + alertas de búsqueda.
      const bundled = await apiRequest<FavoritesBootstrap>(
        `/api/v1/favorites/${alertsFeature ? "?include_alerts=1" : ""}`,
        { bypassCache: true }
      ).catch(() => null);

      if (bundled && Array.isArray(bundled.saved_alerts)) {
        setFavorites(Array.isArray(bundled.results) ? bundled.results : []);
        setFavoritesPortfolio(bundled.portfolio_summary ?? null);
        setSavedAlerts(bundled.saved_alerts);
        return;
      }

      // Compatibilidad con respuestas antiguas o mocks parciales: 2 peticiones en paralelo.
      const [favRes, alertsRes] = await Promise.all([
        bundled
          ? Promise.resolve(bundled)
          : apiRequest<FavoritesBootstrap>("/api/v1/favorites/", { bypassCache: true }).catch(() => ({
              results: [],
              portfolio_summary: undefined,
            })),
        alertsFeature
          ? apiRequest<{ results?: SavedSearchAlertItem[] }>("/api/v1/alerts/saved-searches/", {
              bypassCache: true,
            }).catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] }),
      ]);
      setFavorites(Array.isArray(favRes?.results) ? favRes.results : []);
      setFavoritesPortfolio(favRes?.portfolio_summary ?? null);
      setSavedAlerts(Array.isArray(alertsRes?.results) ? alertsRes.results : []);
    } finally {
      setLoadingTab(false);
    }
  }, [isFeatureEnabled]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const handleToggleFavorite = async (publicId: string) => {
    try {
      await apiRequest("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: publicId },
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  const handleToggleAlertActive = async (alert: SavedSearchAlertItem) => {
    try {
      await apiRequest(`/api/v1/alerts/saved-searches/${alert.public_id}/`, {
        method: "PATCH",
        body: { is_active: !alert.is_active },
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  const handleBulkToggleAlerts = async (nextActive: boolean) => {
    try {
      await apiRequest("/api/v1/alerts/saved-searches/bulk-toggle/", {
        method: "POST",
        body: { is_active: nextActive },
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  const handleDeleteAlert = async (publicId: string) => {
    try {
      await apiRequest(`/api/v1/alerts/saved-searches/${publicId}/`, {
        method: "DELETE",
      });
      await loadFavorites();
    } catch {
      // Silencioso
    }
  };

  const handleExportFavoritesTxt = () => {
    if (favorites.length === 0 || typeof window === "undefined") return;
    const brandTitle = config.sections.visual_identity.brand_name || "VÉRTICE Motors";
    const origin = window.location.origin || "https://verticemotors.es";
    const lines: string[] = [
      `${brandTitle} — Selección personal de vehículos guardados`,
      `Unidades guardadas: ${favorites.length}`,
      favoritesPortfolio ? `Resumen: ${favoritesPortfolio.headline_es}` : "",
      "------------------------------------------------------------",
      "",
    ].filter(Boolean);

    favorites.forEach((veh, idx) => {
      const monthlyPart =
        typeof veh.monthly_from_eur === "number" && veh.monthly_from_eur > 0
          ? ` (desde ${formatPrice(veh.monthly_from_eur)}/mes)`
          : "";
      const badgePart = veh.environmental_badge?.label
        ? ` · Distintivo ${veh.environmental_badge.label}`
        : "";
      lines.push(`${idx + 1}. ${veh.title} (${veh.year})`);
      lines.push(`   Precio: ${formatPrice(veh.price_eur)}${monthlyPart}`);
      lines.push(
        `   Datos clave: ${formatMileage(veh.mileage_km)} · ${veh.power_cv} CV · ${veh.city}${badgePart}`
      );
      lines.push(`   Ficha: ${origin}/vehiculo/${veh.slug}`);
      lines.push("");
    });

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "seleccion-vehiculos-guardados.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: "grid", gap: "20px" }}>
      <section>
        {loadingTab ? (
          <div className="vm-skeleton" style={{ height: "200px" }} />
        ) : favorites.length === 0 ? (
          <div className="vm-card" style={{ padding: "28px", textAlign: "center" }}>
            <p style={{ margin: "0 auto 14px", color: "var(--vm-text-secondary)" }}>
              Aún no tienes vehículos guardados.
            </p>
            <Link to="/catalogo" className="vm-btn vm-btn-secondary">
              Explorar catálogo
            </Link>
          </div>
        ) : (
          <div style={{ display: "grid", gap: "14px" }}>
            {favoritesPortfolio && (
              <div
                data-testid="vm-favorites-portfolio-summary"
                className="vm-card"
                style={{
                  padding: "16px 18px",
                  display: "grid",
                  gap: "12px",
                  borderColor: "var(--vm-border-emerald)",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: "block", fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                      Resumen de tu selección guardada
                    </strong>
                    <span style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                      {favoritesPortfolio.headline_es}
                    </span>
                  </div>

                  {favoritesPortfolio.price_drops_count > 0 && (
                    <span className="vm-badge vm-badge-accent" style={{ fontSize: "0.76rem" }}>
                      Hasta −{formatPrice(favoritesPortfolio.max_price_drop_eur)} en rebajas
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
                    gap: "10px",
                  }}
                >
                  <div
                    style={{
                      padding: "8px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                      Desde contado
                    </span>
                    <strong className="vm-mono" style={{ fontSize: "0.96rem", color: "var(--vm-brand-accent)" }}>
                      {formatPrice(favoritesPortfolio.min_price_eur)}
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: "8px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                      Cuota mínima
                    </span>
                    <strong className="vm-mono" style={{ fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                      {formatPrice(favoritesPortfolio.min_monthly_from_eur)}/mes
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: "8px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <span style={{ display: "block", fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                      Etiqueta ECO / 0
                    </span>
                    <strong className="vm-mono" style={{ fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                      {favoritesPortfolio.eco_zero_count} de {favoritesPortfolio.saved_count}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                {(favoritesPortfolio?.price_drops_count ?? 0) > 0 && (
                  <button
                    type="button"
                    data-testid="btn-filter-favorites-price-drop"
                    aria-pressed={favoritesOnlyDrops}
                    className={`vm-btn vm-btn-sm ${
                      favoritesOnlyDrops ? "vm-btn-primary" : "vm-btn-secondary"
                    }`}
                    onClick={() => setFavoritesOnlyDrops((prev) => !prev)}
                  >
                    Con rebaja reciente ({favoritesPortfolio?.price_drops_count})
                  </button>
                )}
                {isFeatureEnabled("vehicle_comparison") && favorites.length >= 2 && (
                  <span style={{ fontSize: "0.88rem", color: "var(--vm-text-secondary)" }}>
                    Tienes {favorites.length} vehículos guardados listos para analizar frente a frente.
                  </span>
                )}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  data-testid="btn-export-favorites-txt"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={handleExportFavoritesTxt}
                >
                  <Download size={15} aria-hidden="true" />
                  <span>Exportar selección (.txt)</span>
                </button>

                {isFeatureEnabled("vehicle_comparison") && favorites.length >= 2 && (
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={() => {
                      clearCompare();
                      favorites.slice(0, 3).forEach((item) => addToCompare(item));
                      openCompareModal();
                    }}
                  >
                    <Scale size={15} aria-hidden="true" />
                    <span>Comparar guardados ({Math.min(favorites.length, 3)})</span>
                  </button>
                )}
              </div>
            </div>
            <div className="vm-catalog-grid">
              {(favoritesOnlyDrops
                ? favorites.filter((veh) => veh.has_recent_price_drop)
                : favorites
              ).map((veh) => (
                <VehicleCard
                  key={veh.public_id}
                  vehicle={veh}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {isFeatureEnabled("saved_search_alerts") && savedAlerts.length > 0 && (
        <section className="vm-card" style={{ padding: "24px", display: "grid", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1.18rem" }}>Alertas de búsqueda guardadas</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <button
                type="button"
                data-testid="btn-activate-all-alerts"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={() => void handleBulkToggleAlerts(true)}
                disabled={savedAlerts.every((alert) => alert.is_active)}
              >
                Activar todas ({savedAlerts.filter((alert) => !alert.is_active).length})
              </button>
              <button
                type="button"
                data-testid="btn-pause-all-alerts"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => void handleBulkToggleAlerts(false)}
                disabled={savedAlerts.every((alert) => !alert.is_active)}
              >
                Pausar todas ({savedAlerts.filter((alert) => alert.is_active).length})
              </button>
            </div>
          </div>
          <div style={{ display: "grid", gap: "10px" }}>
            {savedAlerts.map((alert) => (
              <div
                key={alert.public_id}
                style={{
                  padding: "14px 16px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-subtle)",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <strong style={{ fontSize: "0.95rem" }}>{alert.name}</strong>
                    <span
                      className={`vm-badge ${alert.is_active ? "vm-badge-accent" : ""}`}
                      style={{ fontSize: "0.75rem" }}
                    >
                      {alert.is_active ? "Activa" : "Pausada"}
                    </span>
                    <span style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                      {alert.live_matches_count} disponibles
                    </span>
                  </div>
                  <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                    {alert.criteria_summary_es}
                  </div>
                  {alert.best_match && (
                    <div style={{ marginTop: "6px" }}>
                      <Link
                        to={`/vehiculo/${alert.best_match.slug}`}
                        data-testid="vm-saved-alert-best-match"
                        style={{
                          display: "inline-flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: "6px",
                          fontSize: "0.8rem",
                          color: "var(--vm-brand-accent)",
                          fontWeight: 600,
                          textDecoration: "none",
                        }}
                      >
                        <span>Mejor unidad actual: {alert.best_match.title}</span>
                        <span className="vm-mono">· {formatPrice(alert.best_match.price_eur)}</span>
                      </Link>
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                  <Link
                    to={alert.catalog_url || "/catalogo"}
                    className="vm-btn vm-btn-secondary"
                    style={{ minHeight: "36px", padding: "4px 12px", fontSize: "0.8rem" }}
                  >
                    Ver resultados
                  </Link>
                  <button
                    type="button"
                    className="vm-btn vm-btn-ghost"
                    style={{ minHeight: "36px", padding: "4px 10px", fontSize: "0.8rem" }}
                    onClick={() => void handleToggleAlertActive(alert)}
                  >
                    {alert.is_active ? "Pausar" : "Activar"}
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar alerta ${alert.name}`}
                    className="vm-btn vm-btn-ghost"
                    style={{
                      minHeight: "36px",
                      padding: "4px 10px",
                      fontSize: "0.8rem",
                      color: "var(--vm-status-danger)",
                    }}
                    onClick={() => void handleDeleteAlert(alert.public_id)}
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
