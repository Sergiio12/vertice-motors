import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Check, Copy, Download, Link2, Plus, Scale, Search, Trash2, X } from "lucide-react";
import { apiRequest } from "../api/client";
import { useCompare } from "../context/CompareContext";
import { usePlatform } from "../context/PlatformContext";
import type { PaginatedResponse, VehicleListing } from "../types/domain";

interface ComparedVehicleItem extends VehicleListing {
  on_the_road_Region_eur?: number;
  transfer_tax_eur?: number;
  estimated_monthly_60m_20down_eur?: number;
  estimated_annual_running_eur?: number;
  horizon_total_outlay_eur?: number;
  horizon_years?: number;
  annual_km?: number;
  price_per_cv_eur?: number;
}

interface CompareHighlights {
  priority_profile?: "balanced" | "economy" | "performance" | "urban_eco";
  priority_label_es?: string;
  recommended_winner_public_id?: string | null;
  recommended_winner_title?: string;
  recommended_reason_es?: string;
  profile_scores_pct?: Record<string, number>;
  best_price_public_id?: string | null;
  best_turnkey_public_id?: string | null;
  lowest_mileage_public_id?: string | null;
  highest_power_public_id?: string | null;
  lowest_tco_public_id?: string | null;
  best_horizon_outlay_public_id?: string | null;
  price_per_cv_eur?: Record<string, number>;
  turnkey_price_eur?: Record<string, number>;
  annual_tco_eur?: Record<string, number>;
  horizon_total_outlay_eur?: Record<string, number>;
  horizon_saving_vs_max_eur?: number;
  plain_text_comparison_es?: string;
  comparison_filename?: string;
  verdict_es?: string;
}

interface CompareApiPayload {
  vehicles: ComparedVehicleItem[];
  share_relative_url?: string;
  highlights?: CompareHighlights;
  decision_summary_es?: string[];
}

const FUEL_LABELS: Record<string, string> = {
  gasolina: "Gasolina",
  diesel: "Diésel",
  hibrido: "Híbrido",
  electrico: "100% Eléctrico",
};

const TRANSMISSION_LABELS: Record<string, string> = {
  automatico: "Automático",
  manual: "Manual",
};

export const CompareDock: React.FC = () => {
  const { compared, isModalOpen, openCompareModal, removeFromCompare, clearCompare } = useCompare();
  const { isFeatureEnabled } = usePlatform();
  const location = useLocation();

  const isShowroomRoute =
    location.pathname === "/" ||
    location.pathname.startsWith("/catalogo") ||
    location.pathname.startsWith("/vehiculo/");

  if (!isShowroomRoute || !isFeatureEnabled("vehicle_comparison") || compared.length === 0 || isModalOpen) {
    return null;
  }

  const isVehicleDetailRoute = location.pathname.startsWith("/vehiculo/");

  return (
    <aside
      aria-label="Selección activa del comparador"
      className={`vm-compare-dock${isVehicleDetailRoute ? " vm-compare-dock--above-cta" : ""}`}
      style={{
        position: "fixed",
        bottom: "max(14px, env(safe-area-inset-bottom))",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 62,
        width: "min(94vw, 760px)",
        backgroundColor: "var(--vm-bg-surface)",
        border: "1px solid var(--vm-border-emerald)",
        borderRadius: "var(--vm-radius-lg)",
        boxShadow: "var(--vm-shadow-elevated)",
        padding: "8px 12px",
        display: "grid",
        gap: "6px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "nowrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            fontWeight: 700,
            fontSize: "0.78rem",
            color: "var(--vm-text-primary)",
            whiteSpace: "nowrap",
          }}
        >
          <Scale size={14} aria-hidden="true" style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }} />
          Comparador ({compared.length}/3)
        </span>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          <button
            type="button"
            className="vm-btn vm-btn-ghost"
            onClick={clearCompare}
            style={{ minHeight: "34px", padding: "4px 7px", fontSize: "0.75rem" }}
          >
            Vaciar
          </button>
          <button
            type="button"
            className="vm-btn vm-btn-primary"
            onClick={openCompareModal}
            style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.76rem", whiteSpace: "nowrap" }}
          >
            Abrir comparador
          </button>
        </div>
      </div>

      <div className="vm-pill-rail" style={{ gap: "6px" }}>
        {compared.map((item) => (
          <span
            key={item.public_id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              flexShrink: 0,
              whiteSpace: "nowrap",
              padding: "3px 8px 3px 10px",
              borderRadius: "var(--vm-radius-sm)",
              backgroundColor: "var(--vm-bg-elevated)",
              border: "1px solid var(--vm-border-subtle)",
              fontSize: "0.78rem",
              color: "var(--vm-text-primary)",
            }}
          >
            <span>
              {item.brand_name} {item.model_name}
            </span>
            <button
              type="button"
              onClick={() => removeFromCompare(item.public_id)}
              aria-label={`Quitar ${item.title} del comparador`}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--vm-text-secondary)",
                cursor: "pointer",
                padding: "4px",
                minWidth: "28px",
                minHeight: "28px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </span>
        ))}
      </div>
    </aside>
  );
};

export const CompareComparisonSurface: React.FC<{
  embeddedInPage?: boolean;
  onCloseModal?: () => void;
}> = ({ embeddedInPage = false, onCloseModal }) => {
  const { compared, addToCompare, removeFromCompare, clearCompare } = useCompare();
  const { config, formatPrice, formatMileage, uiLabel } = usePlatform();
  const [searchParams] = useSearchParams();

  const regions = Object.keys(config.sections.regional.transfer_tax_rates_by_region ?? { Madrid: 4.0 });
  const initialUrlRegion = searchParams.get("region") ?? "";
  const initialUrlKm = Number(searchParams.get("km") ?? "");
  const initialUrlYears = Number(searchParams.get("years") ?? "");
  const initialUrlPriority = searchParams.get("priority") ?? "";
  const urlSlugsParam = (searchParams.get("slugs") ?? "").trim();

  const [region, setRegion] = useState<string>(() =>
    initialUrlRegion && regions.includes(initialUrlRegion) ? initialUrlRegion : regions[0] ?? "Madrid"
  );
  const [annualKm, setAnnualKm] = useState<number>(() =>
    [10000, 15000, 25000, 35000].includes(initialUrlKm) ? initialUrlKm : 15000
  );
  const [horizonYears, setHorizonYears] = useState<number>(() =>
    [3, 5, 8].includes(initialUrlYears) ? initialUrlYears : 5
  );
  const [priorityProfile, setPriorityProfile] = useState<
    "balanced" | "economy" | "performance" | "urban_eco"
  >(() =>
    initialUrlPriority === "economy" ||
    initialUrlPriority === "performance" ||
    initialUrlPriority === "urban_eco"
      ? initialUrlPriority
      : "balanced"
  );
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [serverCompare, setServerCompare] = useState<CompareApiPayload | null>(null);
  const [loadingCompare, setLoadingCompare] = useState(false);

  // Pop-up integrado para buscar y añadir otro vehículo sin cambiar de pantalla
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerResults, setPickerResults] = useState<VehicleListing[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [compareCopied, setCompareCopied] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const hydratedDeepLinkRef = useRef<string>("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const idsKey = compared.map((v) => v.public_id).join(",");

  useEffect(() => {
    if (!embeddedInPage || compared.length > 0 || !urlSlugsParam) return;
    if (hydratedDeepLinkRef.current === urlSlugsParam) return;
    const parsedSlugs = urlSlugsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
    if (parsedSlugs.length === 0) return;

    let cancelled = false;
    setLoadingCompare(true);
    apiRequest<CompareApiPayload>("/api/v1/catalog/compare/", {
      method: "POST",
      body: {
        slugs: parsedSlugs,
        region,
        annual_km: annualKm,
        horizon_years: horizonYears,
        priority_profile: priorityProfile,
      },
    })
      .then((res) => {
        if (!cancelled) {
          hydratedDeepLinkRef.current = urlSlugsParam;
          if (res && Array.isArray(res.vehicles) && res.vehicles.length > 0) {
            setServerCompare(res);
            res.vehicles.forEach((veh) => addToCompare(veh));
          }
        }
      })
      .catch(() => {
        // Silencioso si algún slug ya no está publicado
      })
      .finally(() => {
        if (!cancelled) setLoadingCompare(false);
      });
    return () => {
      cancelled = true;
    };
  }, [embeddedInPage, compared.length, urlSlugsParam, region, annualKm, horizonYears, priorityProfile, addToCompare]);

  useEffect(() => {
    if (compared.length === 0) {
      if (!urlSlugsParam) {
        setServerCompare(null);
      }
      return;
    }
    let cancelled = false;
    setLoadingCompare(true);
    apiRequest<CompareApiPayload>("/api/v1/catalog/compare/", {
      method: "POST",
      body: {
        public_ids: compared.map((v) => v.public_id),
        slugs: compared.map((v) => v.slug),
        region,
        annual_km: annualKm,
        horizon_years: horizonYears,
        priority_profile: priorityProfile,
      },
    })
      .then((res) => {
        if (!cancelled && res && Array.isArray(res.vehicles)) {
          setServerCompare(res);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServerCompare({ vehicles: compared });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCompare(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idsKey, region, annualKm, horizonYears, priorityProfile, compared]);

  useEffect(() => {
    if (!pickerOpen) return;
    let cancelled = false;
    setPickerLoading(true);
    const qs = new URLSearchParams({ page_size: "8" });
    if (pickerQuery.trim()) {
      qs.set("q", pickerQuery.trim());
    }
    apiRequest<PaginatedResponse<VehicleListing>>(`/api/v1/catalog/listings/?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) {
          setPickerResults(Array.isArray(res?.results) ? res.results : []);
        }
      })
      .catch(() => {
        if (!cancelled) setPickerResults([]);
      })
      .finally(() => {
        if (!cancelled) setPickerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pickerOpen, pickerQuery]);

  useEffect(() => {
    if (pickerOpen) {
      searchInputRef.current?.focus();
    }
  }, [pickerOpen]);

  const items: ComparedVehicleItem[] =
    serverCompare && serverCompare.vehicles.length > 0 ? serverCompare.vehicles : compared;
  const hl = serverCompare?.highlights;
  const verdictLines = [
    ...(hl?.verdict_es ? [hl.verdict_es] : []),
    ...(serverCompare?.decision_summary_es ?? []),
  ];

  const titleText = uiLabel("comparator_title", "Comparador de vehículos");
  const subtitleText = uiLabel(
    "comparator_subtitle",
    "Compara especificaciones y costes de transferencia sin salir de tu búsqueda."
  );

  const specRows: {
    key: string;
    label: string;
    render: (v: ComparedVehicleItem) => React.ReactNode;
    rawValue: (v: ComparedVehicleItem) => string | number;
  }[] = [
    {
      key: "price",
      label: "Precio al contado",
      rawValue: (v) => v.price_eur,
      render: (v) => (
        <span
          className="vm-mono"
          style={{
            fontWeight: 700,
            color:
              items.length > 1 && hl?.best_price_public_id === v.public_id
                ? "var(--vm-brand-accent)"
                : "var(--vm-text-primary)",
          }}
        >
          {formatPrice(v.price_eur)}
        </span>
      ),
    },
    {
      key: "otr",
      label: `Llave en mano (${region})`,
      rawValue: (v) => hl?.turnkey_price_eur?.[v.public_id] ?? v.on_the_road_Region_eur ?? v.price_eur,
      render: (v) => {
        const turnkey = hl?.turnkey_price_eur?.[v.public_id] ?? v.on_the_road_Region_eur;
        return (
          <span
            className="vm-mono"
            style={{
              color:
                items.length > 1 && hl?.best_turnkey_public_id === v.public_id
                  ? "var(--vm-brand-accent)"
                  : "var(--vm-text-primary)",
            }}
          >
            {turnkey ? formatPrice(turnkey) : formatPrice(v.price_eur)}
          </span>
        );
      },
    },
    ...(items.some((v) => typeof v.monthly_from_eur === "number" || typeof v.estimated_monthly_60m_20down_eur === "number")
      ? [
          {
            key: "monthly",
            label: "Cuota orientativa",
            rawValue: (v: ComparedVehicleItem) =>
              v.estimated_monthly_60m_20down_eur ?? v.monthly_from_eur ?? 0,
            render: (v: ComparedVehicleItem) => {
              const monthly = v.estimated_monthly_60m_20down_eur ?? v.monthly_from_eur;
              return (
                <span className="vm-mono">
                  {monthly ? `${formatPrice(monthly)}/mes` : "—"}
                </span>
              );
            },
          },
        ]
      : []),
    ...(items.some(
      (v) =>
        typeof hl?.annual_tco_eur?.[v.public_id] === "number" ||
        typeof v.estimated_annual_running_eur === "number"
    )
      ? [
          {
            key: "annual_tco",
            label: "Gasto anual estimado",
            rawValue: (v: ComparedVehicleItem) =>
              hl?.annual_tco_eur?.[v.public_id] ?? v.estimated_annual_running_eur ?? 0,
            render: (v: ComparedVehicleItem) => {
              const tco = hl?.annual_tco_eur?.[v.public_id] ?? v.estimated_annual_running_eur;
              return (
                <span
                  className="vm-mono"
                  style={{
                    color:
                      items.length > 1 && hl?.lowest_tco_public_id === v.public_id
                        ? "var(--vm-brand-accent)"
                        : "var(--vm-text-primary)",
                  }}
                >
                  {tco ? `${formatPrice(tco)}/año` : "—"}
                </span>
              );
            },
          },
        ]
      : []),
    ...(items.some(
      (v) =>
        typeof hl?.horizon_total_outlay_eur?.[v.public_id] === "number" ||
        typeof v.horizon_total_outlay_eur === "number"
    )
      ? [
          {
            key: "horizon_outlay",
            label: `Desembolso total (${horizonYears} años)`,
            rawValue: (v: ComparedVehicleItem) =>
              hl?.horizon_total_outlay_eur?.[v.public_id] ?? v.horizon_total_outlay_eur ?? 0,
            render: (v: ComparedVehicleItem) => {
              const total =
                hl?.horizon_total_outlay_eur?.[v.public_id] ?? v.horizon_total_outlay_eur;
              return (
                <span
                  className="vm-mono"
                  style={{
                    fontWeight:
                      items.length > 1 && hl?.best_horizon_outlay_public_id === v.public_id ? 700 : 500,
                    color:
                      items.length > 1 && hl?.best_horizon_outlay_public_id === v.public_id
                        ? "var(--vm-brand-accent)"
                        : "var(--vm-text-primary)",
                  }}
                >
                  {total ? formatPrice(total) : "—"}
                </span>
              );
            },
          },
        ]
      : []),
    ...(items.some(
      (v) =>
        typeof hl?.price_per_cv_eur?.[v.public_id] === "number" ||
        typeof v.price_per_cv_eur === "number"
    )
      ? [
          {
            key: "price_per_cv",
            label: "Relación €/CV",
            rawValue: (v: ComparedVehicleItem) =>
              hl?.price_per_cv_eur?.[v.public_id] ?? v.price_per_cv_eur ?? 0,
            render: (v: ComparedVehicleItem) => {
              const ratio = hl?.price_per_cv_eur?.[v.public_id] ?? v.price_per_cv_eur ?? 0;
              return <span className="vm-mono">{ratio ? `${formatPrice(ratio)}/CV` : "—"}</span>;
            },
          },
        ]
      : []),
    {
      key: "year",
      label: "Año",
      rawValue: (v) => v.year,
      render: (v) => <span className="vm-mono">{v.year}</span>,
    },
    {
      key: "mileage",
      label: "Kilometraje",
      rawValue: (v) => v.mileage_km,
      render: (v) => (
        <span
          className="vm-mono"
          style={{
            color:
              items.length > 1 && hl?.lowest_mileage_public_id === v.public_id
                ? "var(--vm-brand-accent)"
                : "var(--vm-text-primary)",
          }}
        >
          {formatMileage(v.mileage_km)}
        </span>
      ),
    },
    {
      key: "power",
      label: "Potencia",
      rawValue: (v) => v.power_cv,
      render: (v) => (
        <span
          className="vm-mono"
          style={{
            fontWeight: items.length > 1 && hl?.highest_power_public_id === v.public_id ? 700 : 500,
            color:
              items.length > 1 && hl?.highest_power_public_id === v.public_id
                ? "var(--vm-brand-accent)"
                : "var(--vm-text-primary)",
          }}
        >
          {v.power_cv} CV
        </span>
      ),
    },
    {
      key: "fuel",
      label: "Motorización",
      rawValue: (v) => v.fuel_type,
      render: (v) => FUEL_LABELS[v.fuel_type] ?? v.fuel_type,
    },
    {
      key: "transmission",
      label: "Transmisión",
      rawValue: (v) => v.transmission,
      render: (v) => TRANSMISSION_LABELS[v.transmission] ?? v.transmission,
    },
    {
      key: "location",
      label: "Ubicación",
      rawValue: (v) => `${v.city}-${v.province}`,
      render: (v) =>
        v.city && v.province && v.city.trim().toLowerCase() !== v.province.trim().toLowerCase()
          ? `${v.city} (${v.province})`
          : v.city || v.province,
    },
  ];

  const visibleRows = onlyDifferences && items.length > 1
    ? specRows.filter((row) => {
        const distinct = new Set(items.map((item) => String(row.rawValue(item))));
        return distinct.size > 1;
      })
    : specRows;

  return (
    <div style={{ display: "grid", gap: "18px" }}>
      {/* Cabecera limpia y controles rápidos */}
      <div
        style={{
          display: "grid",
          gap: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div>
            {titleText &&
              (embeddedInPage ? (
                <h1
                  id="vm-compare-dialog-title"
                  style={{ margin: 0, fontSize: "clamp(1.45rem, 2.8vw, 1.85rem)" }}
                >
                  {titleText}
                </h1>
              ) : (
                <h2
                  id="vm-compare-dialog-title"
                  style={{ margin: 0, fontSize: "1.35rem" }}
                >
                  {titleText}
                </h2>
              ))}
            {subtitleText && (
              <p style={{ margin: "4px 0 0", color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                {subtitleText}
              </p>
            )}
          </div>

          {onCloseModal && (
            <button
              type="button"
              className="vm-btn vm-btn-secondary"
              onClick={onCloseModal}
              aria-label="Cerrar ventana del comparador"
              style={{ minHeight: "42px", minWidth: "42px", padding: "6px 10px", flexShrink: 0 }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <label htmlFor="vm-compare-region" style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
              Comunidad:
            </label>
            <select
              id="vm-compare-region"
              className="vm-select"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              style={{ minHeight: "44px", width: "auto", padding: "6px 12px" }}
            >
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <label htmlFor="vm-compare-km" style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
              Km/año:
            </label>
            <select
              id="vm-compare-km"
              className="vm-select"
              value={annualKm}
              onChange={(e) => setAnnualKm(Number(e.target.value) || 15000)}
              style={{ minHeight: "44px", width: "auto", padding: "6px 12px" }}
            >
              {[10000, 15000, 25000, 35000].map((km) => (
                <option key={km} value={km}>
                  {km.toLocaleString("es-ES")} km
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <label htmlFor="vm-compare-horizon" style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
              Horizonte:
            </label>
            <select
              id="vm-compare-horizon"
              className="vm-select"
              value={horizonYears}
              onChange={(e) => setHorizonYears(Number(e.target.value) || 5)}
              style={{ minHeight: "44px", width: "auto", padding: "6px 12px" }}
            >
              {[3, 5, 8].map((yr) => (
                <option key={yr} value={yr}>
                  {yr} años
                </option>
              ))}
            </select>
          </div>

          {items.length > 1 && (
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label htmlFor="vm-compare-priority" style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                Prioridad:
              </label>
              <select
                id="vm-compare-priority"
                className="vm-select"
                value={priorityProfile}
                onChange={(e) =>
                  setPriorityProfile(
                    e.target.value as "balanced" | "economy" | "performance" | "urban_eco"
                  )
                }
                style={{ minHeight: "44px", width: "auto", padding: "6px 12px" }}
              >
                <option value="balanced">Equilibrio global</option>
                <option value="economy">Menor coste total</option>
                <option value="performance">Prestaciones y potencia</option>
                <option value="urban_eco">Ciudad y etiqueta DGT</option>
              </select>
            </div>
          )}

          {items.length > 1 && (
            <button
              type="button"
              className={`vm-btn ${onlyDifferences ? "vm-btn-primary" : "vm-btn-secondary"}`}
              aria-pressed={onlyDifferences}
              onClick={() => setOnlyDifferences((v) => !v)}
              style={{ minHeight: "44px", padding: "6px 12px", fontSize: "0.84rem" }}
            >
              Solo diferencias
            </button>
          )}

          {compared.length < 3 && (
            <div style={{ position: "relative", flex: "0 1 auto", maxWidth: "100%" }}>
              <button
                type="button"
                className="vm-btn vm-btn-secondary"
                aria-expanded={pickerOpen}
                onClick={() => setPickerOpen((prev) => !prev)}
                style={{ minHeight: "44px", padding: "6px 14px", fontSize: "0.85rem" }}
              >
                <Plus size={16} aria-hidden="true" />
                Añadir vehículo
              </button>

              {/* Pop-up flotante en escritorio y tarjeta integrada en móvil sin desbordamiento */}
              {pickerOpen && (
                <div
                  role="region"
                  aria-label="Buscador rápido para añadir vehículo al comparador"
                  className="vm-compare-picker-popover vm-surface-enter"
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "calc(100% + 8px)",
                    zIndex: 80,
                    width: "min(calc(100vw - 40px), 370px)",
                    backgroundColor: "#0a110d",
                    border: "1px solid var(--vm-brand-accent)",
                    borderRadius: "var(--vm-radius-lg)",
                    boxShadow: "0 22px 54px rgba(0, 0, 0, 0.9)",
                    padding: "14px",
                    display: "grid",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <span style={{ fontWeight: 700, fontSize: "0.86rem" }}>Seleccionar vehículo ({compared.length}/3)</span>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(false)}
                      aria-label="Cerrar selector de vehículos"
                      className="vm-btn vm-btn-ghost"
                      style={{ minHeight: "36px", padding: "4px 8px" }}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </div>
                  <div style={{ position: "relative" }}>
                    <Search
                      size={15}
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        left: "12px",
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: "var(--vm-text-secondary)",
                      }}
                    />
                    <input
                      ref={searchInputRef}
                      type="search"
                      className="vm-input"
                      aria-label="Buscar vehículo por marca o modelo"
                      placeholder="Buscar marca o modelo..."
                      value={pickerQuery}
                      onChange={(e) => setPickerQuery(e.target.value)}
                      style={{ paddingLeft: "36px", minHeight: "44px" }}
                    />
                  </div>
                  <div style={{ maxHeight: "240px", overflowY: "auto", display: "grid", gap: "6px" }}>
                    {pickerLoading ? (
                      <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", padding: "8px 4px" }}>
                        Buscando vehículos disponibles...
                      </div>
                    ) : pickerResults.length === 0 ? (
                      <div style={{ fontSize: "0.84rem", color: "var(--vm-text-secondary)", padding: "8px 4px" }}>
                        No se encontraron vehículos publicados.
                      </div>
                    ) : (
                      pickerResults.map((cand) => {
                        const alreadyIn = compared.some((c) => c.public_id === cand.public_id);
                        return (
                          <button
                            key={cand.public_id}
                            type="button"
                            disabled={alreadyIn}
                            onClick={() => {
                              addToCompare(cand);
                              setPickerOpen(false);
                              setPickerQuery("");
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "10px",
                              width: "100%",
                              minHeight: "46px",
                              padding: "8px 10px",
                              borderRadius: "var(--vm-radius-md)",
                              border: "1px solid var(--vm-border-subtle)",
                              backgroundColor: alreadyIn ? "var(--vm-bg-primary)" : "var(--vm-bg-elevated)",
                              color: "var(--vm-text-primary)",
                              cursor: alreadyIn ? "default" : "pointer",
                              textAlign: "left",
                              opacity: alreadyIn ? 0.6 : 1,
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>
                                {cand.brand_name} {cand.model_name} ({cand.year})
                              </div>
                              <div className="vm-mono" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                                {formatPrice(cand.price_eur)} · {cand.power_cv} CV
                              </div>
                            </div>
                            {alreadyIn ? (
                              <Check size={15} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
                            ) : (
                              <Plus size={15} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {(compared.length > 0 || items.length > 0) && (
            <button
              type="button"
              data-testid="vm-compare-share-link-btn"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              style={{ minHeight: "44px", padding: "6px 12px", fontSize: "0.84rem" }}
              onClick={async () => {
                const relPath =
                  serverCompare?.share_relative_url ||
                  `/comparar?slugs=${items.map((v) => v.slug).join(",")}`;
                const fullUrl =
                  typeof window !== "undefined" ? `${window.location.origin}${relPath}` : relPath;
                try {
                  await navigator.clipboard?.writeText(fullUrl);
                } catch {
                  // silencioso en entornos sin portapapeles
                }
                setShareLinkCopied(true);
              }}
            >
              {shareLinkCopied ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
              <span>{shareLinkCopied ? "Enlace copiado" : "Compartir enlace"}</span>
            </button>
          )}

          {compared.length > 0 && (
            <button
              type="button"
              className="vm-btn vm-btn-ghost"
              onClick={clearCompare}
              style={{ minHeight: "44px", padding: "6px 10px", fontSize: "0.84rem" }}
            >
              <Trash2 size={15} aria-hidden="true" />
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Ganador recomendado en servidor según prioridad elegida */}
      {items.length > 1 && hl?.recommended_winner_public_id && hl?.recommended_winner_title && (
        <div
          data-testid="vm-compare-winner-banner"
          className="vm-surface-enter"
          style={{
            padding: "12px 16px",
            borderRadius: "var(--vm-radius-md)",
            background: "linear-gradient(135deg, rgba(16, 61, 43, 0.45), rgba(9, 13, 10, 0.92))",
            border: "1px solid var(--vm-border-emerald)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px 14px",
          }}
        >
          <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
              <span className="vm-badge vm-badge-accent">
                Opción recomendada · {hl.priority_label_es || "Equilibrio global"}
              </span>
              <strong style={{ fontSize: "0.95rem", color: "var(--vm-text-primary)" }}>
                {hl.recommended_winner_title}
              </strong>
              {typeof hl.horizon_saving_vs_max_eur === "number" && hl.horizon_saving_vs_max_eur > 0 && (
                <span
                  className="vm-mono"
                  style={{
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: "var(--vm-radius-sm)",
                    backgroundColor: "rgba(5, 7, 6, 0.72)",
                    border: "1px solid var(--vm-border-emerald)",
                    color: "var(--vm-brand-accent)",
                  }}
                >
                  Ahorro a {horizonYears} años: {formatPrice(hl.horizon_saving_vs_max_eur)}
                </span>
              )}
            </div>
            {hl.recommended_reason_es && (
              <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                {hl.recommended_reason_es}
              </div>
            )}
          </div>

          {hl.plain_text_comparison_es && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <button
                type="button"
                className="vm-btn vm-btn-secondary vm-btn-sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(hl.plain_text_comparison_es ?? "");
                  } catch {
                    // silencioso en entornos sin portapapeles
                  }
                  setCompareCopied(true);
                }}
              >
                <Copy size={14} aria-hidden="true" />
                <span>{compareCopied ? "Comparativa copiada" : "Copiar comparativa"}</span>
              </button>
              <button
                type="button"
                className="vm-btn vm-btn-ghost vm-btn-sm"
                onClick={() => {
                  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return;
                  const blob = new Blob([hl.plain_text_comparison_es ?? ""], {
                    type: "text/plain;charset=utf-8",
                  });
                  const href = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = href;
                  a.download = hl.comparison_filename || "comparativa-vertice-motors.txt";
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(href);
                }}
              >
                <Download size={14} aria-hidden="true" />
                <span>Descargar (.txt)</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Síntesis rápida calculada en servidor */}
      {verdictLines.length > 0 && (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: "var(--vm-radius-md)",
            backgroundColor: "var(--vm-bg-elevated)",
            border: "1px solid var(--vm-border-emerald)",
            display: "grid",
            gap: "4px",
            fontSize: "0.86rem",
          }}
        >
          {verdictLines.map((line) => (
            <div key={line} style={{ color: "var(--vm-text-primary)" }}>
              {line}
            </div>
          ))}
        </div>
      )}

      {/* Estado vacío con buscador directo */}
      {items.length === 0 ? (
        <div
          className="vm-card"
          style={{
            padding: "28px 20px",
            textAlign: "center",
            display: "grid",
            justifyItems: "center",
            gap: "12px",
          }}
        >
          <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
            Aún no has seleccionado vehículos para comparar. Elige hasta 3 unidades para contrastar precio llave en mano y ficha técnica.
          </p>
          <button
            type="button"
            className="vm-btn vm-btn-primary"
            onClick={() => setPickerOpen(true)}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Seleccionar primer vehículo</span>
          </button>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Tabla comparativa de especificaciones"
          style={{ overflowX: "auto" }}
        >
          {loadingCompare && (
            <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)", marginBottom: "8px" }}>
              Actualizando cálculos de transferencia...
            </div>
          )}
          <table
            style={{
              width: "100%",
              borderCollapse: "separate",
              borderSpacing: 0,
              minWidth: items.length > 1 ? "480px" : "300px",
            }}
          >
            <thead>
              <tr>
                <th
                  scope="col"
                  className="vm-compare-sticky-col"
                  style={{
                    textAlign: "left",
                    padding: "10px",
                    borderBottom: "1px solid var(--vm-border-subtle)",
                    color: "var(--vm-text-secondary)",
                    fontSize: "0.8rem",
                  }}
                >
                  Especificación
                </th>
                {items.map((veh) => (
                  <th
                    key={veh.public_id}
                    scope="col"
                    style={{
                      textAlign: "left",
                      padding: "12px",
                      borderBottom: "1px solid var(--vm-border-subtle)",
                      verticalAlign: "top",
                    }}
                  >
                    <div style={{ display: "grid", gap: "8px" }}>
                      {veh.primary_image && (
                        <img
                          src={veh.primary_image}
                          alt={veh.title}
                          style={{
                            width: "100%",
                            maxWidth: "220px",
                            height: "110px",
                            objectFit: "cover",
                            borderRadius: "var(--vm-radius-md)",
                          }}
                        />
                      )}
                      <div>
                        <Link
                          to={`/vehiculo/${veh.slug}`}
                          onClick={onCloseModal}
                          style={{
                            fontWeight: 700,
                            fontSize: "0.95rem",
                            color: "var(--vm-text-primary)",
                            textDecoration: "underline",
                            textUnderlineOffset: "3px",
                          }}
                        >
                          {veh.brand_name} {veh.model_name}
                        </Link>
                      </div>
                      {items.length > 1 &&
                        typeof hl?.profile_scores_pct?.[veh.public_id] === "number" && (
                          <div>
                            <span
                              className={`vm-badge ${
                                hl.recommended_winner_public_id === veh.public_id
                                  ? "vm-badge-accent"
                                  : ""
                              }`}
                              style={{ fontSize: "0.75rem" }}
                            >
                              Encaje {hl.profile_scores_pct[veh.public_id]}/100
                            </span>
                          </div>
                        )}
                      <div>
                        <button
                          type="button"
                          onClick={() => removeFromCompare(veh.public_id)}
                          className="vm-btn vm-btn-ghost"
                          aria-label={`Quitar ${veh.brand_name} ${veh.model_name} de la comparativa`}
                          style={{ minHeight: "36px", padding: "4px 10px", fontSize: "0.78rem" }}
                        >
                          <X size={14} aria-hidden="true" />
                          Quitar
                        </button>
                      </div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.key}>
                  <th
                    scope="row"
                    className="vm-compare-sticky-col"
                    style={{
                      textAlign: "left",
                      padding: "10px",
                      borderBottom: "1px solid var(--vm-border-subtle)",
                      color: "var(--vm-text-secondary)",
                      fontWeight: 500,
                      fontSize: "0.83rem",
                    }}
                  >
                    {row.label}
                  </th>
                  {items.map((veh) => (
                    <td
                      key={`${veh.public_id}-${row.key}`}
                      style={{
                        padding: "11px 12px",
                        borderBottom: "1px solid var(--vm-border-subtle)",
                        fontSize: "0.9rem",
                      }}
                    >
                      {row.render(veh)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const CompareModal: React.FC = () => {
  const { isModalOpen, closeCompareModal } = useCompare();

  useEffect(() => {
    if (!isModalOpen) {
      document.body.style.overflow = "";
      return;
    }
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCompareModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isModalOpen, closeCompareModal]);

  if (!isModalOpen) return null;

  return (
    <div
      className="vm-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeCompareModal();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        backgroundColor: "rgba(3, 6, 4, 0.82)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "clamp(10px, 2.5vw, 16px)",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vm-compare-dialog-title"
        className="vm-modal-dialog"
        style={{
          width: "min(1060px, 100%)",
          maxHeight: "92dvh",
          overflowY: "auto",
          backgroundColor: "var(--vm-bg-surface)",
          border: "1px solid var(--vm-border-emerald)",
          borderRadius: "var(--vm-radius-xl)",
          boxShadow: "var(--vm-shadow-elevated)",
          padding: "clamp(14px, 3vw, 22px)",
        }}
      >
        <CompareComparisonSurface onCloseModal={closeCompareModal} />
      </div>
    </div>
  );
};
