import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { BellPlus, Calculator, Check, LayoutGrid, Link2, RotateCcw, Rows3, Scale, SlidersHorizontal, Sparkles, TrendingDown, X } from "lucide-react";
import { apiRequest, ApiRequestError } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { useCompare } from "../context/CompareContext";
import type { CatalogPulseResponse, PaginatedResponse, VehicleListing } from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";

const PROXIMITY_CITIES = [
  "Madrid",
  "Barcelona",
  "Cáceres",
  "Badajoz",
  "Mérida",
  "Valencia",
  "Sevilla",
  "Málaga",
  "Bilbao",
  "San Sebastián",
  "Zaragoza",
  "A Coruña",
  "Vigo",
  "Alicante",
  "Murcia",
  "Valladolid",
  "Salamanca",
  "Palma",
];

const CATEGORY_LABELS: Record<string, string> = {
  coches: "Coches",
  motos: "Motos",
};

export const CatalogPage: React.FC = () => {
  const { config, metadata, formatPrice, formatMileage, isFeatureEnabled, uiLabel } = usePlatform();
  const { user } = useAuth();
  const { addToCompare, clearCompare, openCompareModal } = useCompare();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [data, setData] = useState<PaginatedResponse<VehicleListing> | null>(null);
  const [pulse, setPulse] = useState<CatalogPulseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = typeof window !== "undefined" ? window.sessionStorage.getItem("vm_recent_searches") : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 4)
        : [];
    } catch {
      return [];
    }
  });
  const [filtersExpanded, setFiltersExpanded] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 900
  );
  const [alertFormOpen, setAlertFormOpen] = useState(false);
  const [alertName, setAlertName] = useState("");
  const [alertSaving, setAlertSaving] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [smartSearchLoading, setSmartSearchLoading] = useState(false);
  const [smartSearchNote, setSmartSearchNote] = useState<string | null>(null);
  const [advisorOpen, setAdvisorOpen] = useState(false);
  const [advisorUsage, setAdvisorUsage] = useState("ciudad_diario");
  const [advisorMonthlyEur, setAdvisorMonthlyEur] = useState("550");
  const [advisorNeedsZbe, setAdvisorNeedsZbe] = useState(false);
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorResult, setAdvisorResult] = useState<{
    advisor_summary_es: string;
    results: VehicleListing[];
  } | null>(null);
  const [affordabilityOpen, setAffordabilityOpen] = useState(false);
  const [affordabilityMonthly, setAffordabilityMonthly] = useState("480");
  const [affordabilitySavings, setAffordabilitySavings] = useState("8500");
  const [affordabilityTermMonths, setAffordabilityTermMonths] = useState("60");
  const [affordabilityRegion, setAffordabilityRegion] = useState("Madrid");
  const [affordabilityLoading, setAffordabilityLoading] = useState(false);
  const [affordabilityResult, setAffordabilityResult] = useState<{
    max_monthly_eur: number;
    down_payment_eur: number;
    months: number;
    region: string;
    max_vehicle_price_eur: number;
    max_total_budget_eur: number;
    max_financed_principal_eur?: number;
    estimated_transfer_eur: number;
    matching_vehicles_count?: number;
    summary_es: string;
    recommended_listings?: VehicleListing[];
  } | null>(null);

  const category = searchParams.get("category") ?? "";
  const brand = searchParams.get("brand") ?? "";
  const modelFilter = searchParams.get("model") ?? "";
  const q = searchParams.get("q") ?? "";
  const [qInput, setQInput] = useState(() => searchParams.get("q") ?? "");
  const qDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [typedDrafts, setTypedDrafts] = useState<Record<string, string>>({});
  const typedDebounceRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;

  useEffect(() => {
    setQInput(q);
  }, [q]);

  useEffect(() => {
    return () => {
      if (qDebounceRef.current) clearTimeout(qDebounceRef.current);
      Object.values(typedDebounceRef.current).forEach((t) => clearTimeout(t));
    };
  }, []);
  const province = searchParams.get("province") ?? "";
  const fuelType = searchParams.get("fuel_type") ?? "";
  const transmission = searchParams.get("transmission") ?? "";
  const environmentalBadge = searchParams.get("environmental_badge") ?? "";
  const minPrice = searchParams.get("min_price") ?? "";
  const maxPrice = searchParams.get("max_price") ?? "";
  const maxMonthlyEur = searchParams.get("max_monthly_eur") ?? "";
  const minYear = searchParams.get("min_year") ?? "";
  const maxMileage = searchParams.get("max_mileage") ?? searchParams.get("max_km") ?? "";
  const minPower = searchParams.get("min_power") ?? "";
  const bodyStyle = searchParams.get("body_style") ?? "";
  const originCity = searchParams.get("origin_city") ?? "";
  const distanceKm = searchParams.get("distance_km") ?? "";
  const sort = searchParams.get("sort") ?? config.sections.catalog_schema.default_sort;
  const page = Number(searchParams.get("page") ?? "1") || 1;

  const catalogTitle = uiLabel("catalog_title", "Catálogo de vehículos");
  const catalogSubtitle = uiLabel(
    "catalog_subtitle",
    "Filtra coches y motocicletas disponibles por marca, motorización o presupuesto."
  );

  useEffect(() => {
    document.title = `${catalogTitle || "Catálogo"} — ${config.sections.visual_identity.brand_name || "VÉRTICE Motors"}`;
  }, [catalogTitle, config.sections.visual_identity.brand_name]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName?.toUpperCase() ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(active?.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      setFiltersExpanded(true);
      const input = document.getElementById("flt-q") as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.select?.();
      } else {
        window.requestAnimationFrame(() => {
          const deferredInput = document.getElementById("flt-q") as HTMLInputElement | null;
          deferredInput?.focus();
          deferredInput?.select?.();
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filterableDynamicAttrs = (metadata.dynamicAttributes ?? []).filter(
    (attr) =>
      attr.is_filterable &&
      attr.key !== "etiqueta_dgt" &&
      (!category || attr.category_slug === category)
  );

  const queryString = searchParams.toString();
  const [viewMode, setViewMode] = useState<"grid" | "compact">("grid");
  const [searchLinkCopied, setSearchLinkCopied] = useState(false);

  useEffect(() => {
    setSearchLinkCopied(false);
  }, [queryString]);

  useEffect(() => {
    let active = true;
    void apiRequest<CatalogPulseResponse>("/api/v1/catalog/pulse/")
      .then((res) => {
        if (active && res && Array.isArray(res.price_drop_highlights)) {
          setPulse(res);
        }
      })
      .catch(() => {
        // Silencioso en mocks parciales
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const abortCtrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    if (data === null) {
      setLoading(true);
    }
    const fetchParams = new URLSearchParams(searchParams);
    fetchParams.set("include_facets", "1");
    const url = `/api/v1/catalog/listings/?${fetchParams.toString()}`;

    apiRequest<PaginatedResponse<VehicleListing>>(url, abortCtrl ? { signal: abortCtrl.signal } : {})
      .then((res) => {
        if (!cancelled) {
          setData(res);
          const trimmedQ = (searchParams.get("q") ?? "").trim();
          if (trimmedQ.length >= 2) {
            setRecentSearches((prev) => {
              const next = [
                trimmedQ,
                ...prev.filter((item) => item.toLowerCase() !== trimmedQ.toLowerCase()),
              ].slice(0, 4);
              try {
                window.sessionStorage.setItem("vm_recent_searches", JSON.stringify(next));
              } catch {
                // Storage no disponible
              }
              return next;
            });
          }
        }
      })
      .catch((err) => {
        if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") {
          return;
        }
        if (!cancelled) {
          setData({
            count: 0,
            total_pages: 1,
            current_page: 1,
            page_size: 12,
            next: null,
            previous: null,
            results: [],
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      abortCtrl?.abort();
    };
  }, [queryString]);

  const updateFilter = (key: string, value: string, opts?: { replace?: boolean }) => {
    if (key === "q") {
      if (qDebounceRef.current) clearTimeout(qDebounceRef.current);
      setQInput(value);
    }
    if (typedDebounceRef.current[key]) {
      clearTimeout(typedDebounceRef.current[key]);
      delete typedDebounceRef.current[key];
    }
    setTypedDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSearchParamsRef.current(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
        if (key === "origin_city" && !value) {
          next.delete("distance_km");
        }
        if (key === "category") {
          if (value && next.get("brand")) {
            const chosenBrand = metadata.brands.find((b) => b.slug === next.get("brand"));
            if (chosenBrand && chosenBrand.category_slugs?.length && !chosenBrand.category_slugs.includes(value)) {
              next.delete("brand");
            }
          }
          next.delete("model");
          Array.from(next.keys())
            .filter((k) => k.startsWith("attr_"))
            .forEach((k) => next.delete(k));
        }
        if (key === "brand") {
          next.delete("model");
        }
        if (key !== "page") {
          next.delete("page");
        }
        return next;
      },
      { replace: opts?.replace ?? key === "q" }
    );
  };

  const updateDebouncedFilter = (key: string, value: string) => {
    setTypedDrafts((prev) => ({ ...prev, [key]: value }));
    if (typedDebounceRef.current[key]) {
      clearTimeout(typedDebounceRef.current[key]);
    }
    typedDebounceRef.current[key] = setTimeout(() => {
      delete typedDebounceRef.current[key];
      updateFilter(key, value, { replace: true });
    }, 160);
  };

  const flushDebouncedFilter = (key: string) => {
    if (typedDebounceRef.current[key] && key in typedDrafts) {
      updateFilter(key, typedDrafts[key] ?? "", { replace: true });
    }
  };

  const handleQInputChange = (value: string) => {
    setQInput(value);
    if (qDebounceRef.current) clearTimeout(qDebounceRef.current);
    qDebounceRef.current = setTimeout(() => {
      setSearchParamsRef.current(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value) {
            next.set("q", value);
          } else {
            next.delete("q");
          }
          next.delete("page");
          return next;
        },
        { replace: true }
      );
    }, 110);
  };

  const resetAllFilters = () => {
    if (qDebounceRef.current) clearTimeout(qDebounceRef.current);
    setQInput("");
    setSmartSearchNote(null);
    setSearchParams(new URLSearchParams());
  };

  const handleSmartSearch = async () => {
    if (qDebounceRef.current) clearTimeout(qDebounceRef.current);
    const cleanQuery = qInput.trim();
    if (cleanQuery.length < 3) return;
    setSmartSearchLoading(true);
    setSmartSearchNote(null);
    try {
      const res = await apiRequest<{
        catalog_params?: Record<string, string>;
        interpretation_es?: string;
      }>("/api/v1/catalog/smart-search/", {
        method: "POST",
        body: { query_es: cleanQuery },
      });
      const next = new URLSearchParams();
      for (const [k, v] of Object.entries(res.catalog_params ?? {})) {
        if (v) next.set(k, String(v));
      }
      setSearchParams(next);
      setSmartSearchNote(
        res.interpretation_es || "Hemos traducido tu consulta a los filtros del catálogo."
      );
    } catch (err) {
      setSmartSearchNote(
        err instanceof ApiRequestError
          ? err.message
          : "No se pudo interpretar la búsqueda en este momento."
      );
    } finally {
      setSmartSearchLoading(false);
    }
  };

  const handleToggleFavorite = async (publicId: string) => {
    if (!user) {
      const returnUrl = `${location.pathname}${location.search}`;
      navigate(`/acceso?next=${encodeURIComponent(returnUrl)}`);
      return;
    }
    try {
      const res = await apiRequest<{ favorited: boolean }>("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: publicId },
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              results: prev.results.map((v) =>
                v.public_id === publicId ? { ...v, is_favorited: res.favorited } : v
              ),
            }
          : prev
      );
    } catch {
      // Silencioso si expiró la sesión
    }
  };

  const catSchema = config.sections.catalog_schema;
  const availableBrands = (metadata.brands ?? []).filter(
    (b) => !category || !b.category_slugs?.length || b.category_slugs.includes(category)
  );
  const availableModels = (metadata.models ?? []).filter(
    (m) => (!brand || m.brand_slug === brand) && (!category || m.category_slug === category)
  );

  // Construcción de chips legibles para todos los filtros activos
  const activeFilterChips: { key: string; label: string }[] = [];
  if (q) activeFilterChips.push({ key: "q", label: `Búsqueda: «${q}»` });
  if (province) activeFilterChips.push({ key: "province", label: `Provincia: ${province}` });
  if (category) {
    activeFilterChips.push({
      key: "category",
      label: `Categoría: ${CATEGORY_LABELS[category] ?? category}`,
    });
  }
  if (brand) {
    const brandName = metadata.brands.find((b) => b.slug === brand)?.name ?? brand;
    activeFilterChips.push({ key: "brand", label: `Marca: ${brandName}` });
  }
  if (modelFilter) {
    const modelName = metadata.models.find((m) => m.slug === modelFilter)?.name ?? modelFilter;
    activeFilterChips.push({ key: "model", label: `Modelo: ${modelName}` });
  }
  if (fuelType) {
    const fuelLabel =
      (catSchema.allowed_fuel_types ?? []).find((f) => f.value === fuelType)?.label ?? fuelType;
    activeFilterChips.push({ key: "fuel_type", label: `Combustible: ${fuelLabel}` });
  }
  if (transmission) {
    const transLabel =
      (catSchema.allowed_transmissions ?? []).find((t) => t.value === transmission)?.label ?? transmission;
    activeFilterChips.push({ key: "transmission", label: `Transmisión: ${transLabel}` });
  }
  if (environmentalBadge) {
    activeFilterChips.push({
      key: "environmental_badge",
      label: `DGT: ${environmentalBadge}`,
    });
  }
  if (minPrice && Number(minPrice) > 0) {
    activeFilterChips.push({
      key: "min_price",
      label: `Precio mín.: ${formatPrice(Number(minPrice))}`,
    });
  }
  if (maxPrice && Number(maxPrice) > 0) {
    activeFilterChips.push({
      key: "max_price",
      label: `Precio máx.: ${formatPrice(Number(maxPrice))}`,
    });
  }
  if (maxMonthlyEur && Number(maxMonthlyEur) > 0) {
    activeFilterChips.push({
      key: "max_monthly_eur",
      label: `Cuota máx.: ${formatPrice(Number(maxMonthlyEur))}/mes`,
    });
  }
  if (minYear) {
    activeFilterChips.push({ key: "min_year", label: `Desde ${minYear}` });
  }
  if (maxMileage && Number(maxMileage) > 0) {
    activeFilterChips.push({
      key: "max_mileage",
      label: `Máx.: ${formatMileage(Number(maxMileage))}`,
    });
  }
  if (minPower && Number(minPower) > 0) {
    activeFilterChips.push({
      key: "min_power",
      label: `Potencia mín.: ${Number(minPower)} CV`,
    });
  }
  if (bodyStyle) {
    const bodyLabels: Record<string, string> = {
      suv: "SUV",
      berlina: "Berlina",
      coupe: "Coupé",
      compacto: "Compacto",
      deportivo: "Deportivo",
      naked: "Naked",
      superbike: "Superbike",
    };
    activeFilterChips.push({
      key: "body_style",
      label: `Estilo: ${bodyLabels[bodyStyle.toLowerCase()] ?? bodyStyle}`,
    });
  }
  if (originCity) {
    activeFilterChips.push({
      key: "origin_city",
      label: distanceKm ? `Cerca de ${originCity} (≤ ${distanceKm} km)` : `Desde ${originCity}`,
    });
  }
  for (const [paramKey, val] of searchParams.entries()) {
    if (paramKey.startsWith("attr_") && val) {
      const rawAttrKey = paramKey.slice(5);
      const attrDef = metadata.dynamicAttributes.find((a) => a.key === rawAttrKey);
      activeFilterChips.push({
        key: paramKey,
        label: `${attrDef?.label ?? rawAttrKey}: ${val}`,
      });
    }
  }

  const hasActiveFilters = activeFilterChips.length > 0;
  const isInitialLoading = loading && !data;
  const quickSegmentItems =
    metadata.categories.length > 0
      ? metadata.categories.map((c) => ({ slug: c.slug, label: c.name }))
      : [
          { slug: "coches", label: CATEGORY_LABELS.coches },
          { slug: "motos", label: CATEGORY_LABELS.motos },
        ];

  return (
    <div className="vm-container vm-page-shell">
      <div
        className="vm-page-hero-band"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "14px",
        }}
      >
        <div>
          {catalogTitle && (
            <h1 style={{ margin: 0, fontSize: "clamp(1.55rem, 3vw, 2.35rem)" }}>{catalogTitle}</h1>
          )}
          {catalogSubtitle && (
            <p style={{ margin: "6px 0 0", color: "var(--vm-text-secondary)", fontSize: "0.94rem" }}>
              {catalogSubtitle}
            </p>
          )}
        </div>

        <div className="vm-catalog-toolbar">
          {isFeatureEnabled("advanced_search") && (
            <button
              type="button"
              className={`vm-btn vm-toolbar-full ${advisorOpen ? "vm-btn-primary" : "vm-btn-secondary"}`}
              aria-expanded={advisorOpen}
              onClick={() => {
                setAdvisorOpen((v) => !v);
                setAffordabilityOpen(false);
              }}
            >
              <Sparkles size={16} aria-hidden="true" />
              <span>Asistente de recomendación</span>
            </button>
          )}

          {isFeatureEnabled("financing_simulator") && (
            <button
              type="button"
              className={`vm-btn vm-toolbar-full ${affordabilityOpen ? "vm-btn-primary" : "vm-btn-secondary"}`}
              aria-expanded={affordabilityOpen}
              onClick={() => {
                setAffordabilityOpen((v) => !v);
                setAdvisorOpen(false);
              }}
            >
              <Calculator size={16} aria-hidden="true" />
              <span>Calcular mi presupuesto mensual</span>
            </button>
          )}

          <button
            type="button"
            className="vm-btn vm-btn-secondary"
            aria-expanded={filtersExpanded}
            onClick={() => setFiltersExpanded((v) => !v)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>
              {filtersExpanded ? "Ocultar filtros" : "Mostrar filtros"}
              {activeFilterChips.length > 0 ? ` (${activeFilterChips.length})` : ""}
            </span>
          </button>

          <div>
            <label htmlFor="vm-catalog-sort" className="sr-only" style={{ position: "absolute", left: "-9999px" }}>
              Ordenar vehículos
            </label>
            <select
              id="vm-catalog-sort"
              aria-label="Ordenar vehículos"
              className="vm-select"
              value={sort}
              onChange={(e) => updateFilter("sort", e.target.value)}
              style={{ minHeight: "44px" }}
            >
              {(catSchema.sort_options ?? []).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Selector rápido de segmento táctil de un solo toque */}
      <div
        role="group"
        aria-label="Segmento rápido"
        className="vm-pill-rail"
        style={{ marginBottom: "8px" }}
      >
        <button
          type="button"
          aria-pressed={!category}
          onClick={() => updateFilter("category", "")}
          className={`vm-segment-pill${!category ? " is-active" : ""}`}
        >
          Todos
        </button>
        {quickSegmentItems.map((seg) => {
          const active = category === seg.slug;
          const facetCount = data?.facets?.by_category?.[seg.slug];
          return (
            <button
              key={seg.slug}
              type="button"
              aria-pressed={active}
              onClick={() => updateFilter("category", active ? "" : seg.slug)}
              className={`vm-segment-pill${active ? " is-active" : ""}`}
            >
              {typeof facetCount === "number" ? `${seg.label} (${facetCount})` : seg.label}
            </button>
          );
        })}
      </div>

      {/* Atajos táctiles de compra rápida (DGT, cambio, cuota, kilometraje) */}
      <div
        role="group"
        aria-label="Atajos inteligentes de compra"
        className="vm-pill-rail"
        style={{ marginBottom: "16px" }}
      >
        {[
          {
            id: "eco",
            label: "Etiqueta ECO",
            active: environmentalBadge === "ECO",
            toggle: () => updateFilter("environmental_badge", environmentalBadge === "ECO" ? "" : "ECO"),
          },
          {
            id: "zero",
            label: "Etiqueta 0 Emisiones",
            active: environmentalBadge === "0",
            toggle: () => updateFilter("environmental_badge", environmentalBadge === "0" ? "" : "0"),
          },
          {
            id: "auto",
            label: "Automáticos",
            active: transmission === "automatico",
            toggle: () => updateFilter("transmission", transmission === "automatico" ? "" : "automatico"),
          },
          {
            id: "monthly350",
            label: "Cuota ≤ 350 €/mes",
            active: maxMonthlyEur === "350",
            toggle: () => updateFilter("max_monthly_eur", maxMonthlyEur === "350" ? "" : "350"),
          },
          {
            id: "price35k",
            label: "Hasta 35.000 €",
            active: maxPrice === "35000",
            toggle: () => updateFilter("max_price", maxPrice === "35000" ? "" : "35000"),
          },
          {
            id: "km25k",
            label: "Menos de 25.000 km",
            active: maxMileage === "25000",
            toggle: () => updateFilter("max_mileage", maxMileage === "25000" ? "" : "25000"),
          },
        ].map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={preset.active}
            onClick={preset.toggle}
            className={`vm-segment-pill${preset.active ? " is-active" : ""}`}
            style={{ fontSize: "0.78rem", padding: "6px 12px", minHeight: "36px" }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {pulse && pulse.price_drop_highlights && pulse.price_drop_highlights.length > 0 && (
        <div
          style={{
            marginBottom: "14px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              fontSize: "0.78rem",
              fontWeight: 700,
              color: "var(--vm-brand-accent)",
            }}
          >
            <TrendingDown size={14} aria-hidden="true" />
            <span>Rebajas recientes verificadas:</span>
          </span>
          <div className="vm-pill-rail" style={{ flex: 1 }}>
            {pulse.price_drop_highlights.slice(0, 4).map((drop) => (
              <Link
                key={drop.slug}
                to={`/vehiculo/${drop.slug}`}
                className="vm-segment-pill"
                style={{ textDecoration: "none", fontSize: "0.76rem", padding: "5px 10px", minHeight: "34px" }}
              >
                <span>{drop.title}</span>
                <span className="vm-mono" style={{ color: "var(--vm-brand-accent)", marginLeft: "6px", fontWeight: 700 }}>
                  −{formatPrice(drop.drop_eur)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {filtersExpanded && (
        <section
          aria-label="Filtros del catálogo"
          className="vm-card vm-surface-enter"
          style={{
            padding: "16px",
            marginBottom: "18px",
            display: "grid",
            gap: "14px",
          }}
        >
          <div className="vm-catalog-filters-grid">
            <div className="vm-filter-full">
              <label htmlFor="flt-q" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Búsqueda
              </label>
              <input
                id="flt-q"
                type="search"
                className="vm-input"
                placeholder="Marca, modelo, ciudad o frase..."
                value={qInput}
                onChange={(e) => handleQInputChange(e.target.value)}
              />
              {!qInput.trim() && recentSearches.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "6px",
                    marginTop: "8px",
                  }}
                >
                  <span style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                    Recientes:
                  </span>
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      className="vm-btn vm-btn-ghost vm-btn-sm"
                      style={{ minHeight: "30px", padding: "3px 10px", fontSize: "0.75rem" }}
                      onClick={() => updateFilter("q", term)}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              )}
              {isFeatureEnabled("advanced_search") && qInput.trim().length >= 3 && (
                <button
                  type="button"
                  className="vm-btn vm-btn-ghost"
                  disabled={smartSearchLoading}
                  onClick={handleSmartSearch}
                  style={{
                    marginTop: "6px",
                    minHeight: "34px",
                    padding: "4px 10px",
                    fontSize: "0.76rem",
                    color: "var(--vm-accent)",
                  }}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>
                    {smartSearchLoading
                      ? "Interpretando..."
                      : "Interpretar con lenguaje natural"}
                  </span>
                </button>
              )}
            </div>

            <div>
              <label htmlFor="flt-cat" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Categoría
              </label>
              <select
                id="flt-cat"
                className="vm-select"
                value={category}
                onChange={(e) => updateFilter("category", e.target.value)}
              >
                <option value="">Todas</option>
                <option value="coches">Coches</option>
                <option value="motos">Motos</option>
              </select>
            </div>

            <div>
              <label htmlFor="flt-brand" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Marca
              </label>
              <select
                id="flt-brand"
                className="vm-select"
                value={brand}
                onChange={(e) => updateFilter("brand", e.target.value)}
              >
                <option value="">Todas</option>
                {availableBrands.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.name}
                    {typeof b.published_listings_count === "number" && b.published_listings_count > 0
                      ? ` (${b.published_listings_count})`
                      : ""}
                  </option>
                ))}
              </select>
            </div>

            {availableModels.length > 0 && (
              <div>
                <label htmlFor="flt-model" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                  Modelo
                </label>
                <select
                  id="flt-model"
                  className="vm-select"
                  value={modelFilter}
                  onChange={(e) => updateFilter("model", e.target.value)}
                >
                  <option value="">Todos</option>
                  {availableModels.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="flt-fuel" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Combustible
              </label>
              <select
                id="flt-fuel"
                className="vm-select"
                value={fuelType}
                onChange={(e) => updateFilter("fuel_type", e.target.value)}
              >
                <option value="">Cualquiera</option>
                {(catSchema.allowed_fuel_types ?? []).map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="flt-trans" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Transmisión
              </label>
              <select
                id="flt-trans"
                className="vm-select"
                value={transmission}
                onChange={(e) => updateFilter("transmission", e.target.value)}
              >
                <option value="">Cualquiera</option>
                {(catSchema.allowed_transmissions ?? []).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="flt-dgt" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Etiqueta DGT
              </label>
              <select
                id="flt-dgt"
                className="vm-select"
                value={environmentalBadge}
                onChange={(e) => updateFilter("environmental_badge", e.target.value)}
              >
                <option value="">Cualquiera</option>
                <option value="CERO">0 Emisiones</option>
                <option value="ECO">ECO</option>
                <option value="C">Etiqueta C</option>
                <option value="B">Etiqueta B</option>
              </select>
            </div>

            <div>
              <label htmlFor="flt-min-price" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Precio mín. (€)
              </label>
              <input
                id="flt-min-price"
                type="number"
                min="0"
                step="1000"
                className="vm-input"
                placeholder="Desde"
                value={typedDrafts.min_price ?? minPrice}
                onChange={(e) => updateDebouncedFilter("min_price", e.target.value)}
                onBlur={() => flushDebouncedFilter("min_price")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") flushDebouncedFilter("min_price");
                }}
              />
            </div>

            <div>
              <label htmlFor="flt-price" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Precio máx. (€)
              </label>
              <input
                id="flt-price"
                type="number"
                min="0"
                step="1000"
                className="vm-input"
                placeholder="Sin límite"
                value={typedDrafts.max_price ?? maxPrice}
                onChange={(e) => updateDebouncedFilter("max_price", e.target.value)}
                onBlur={() => flushDebouncedFilter("max_price")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") flushDebouncedFilter("max_price");
                }}
              />
            </div>

            <div>
              <label htmlFor="flt-year" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Año mínimo
              </label>
              <input
                id="flt-year"
                type="number"
                min="1980"
                max="2030"
                className="vm-input"
                placeholder="Ej. 2021"
                value={typedDrafts.min_year ?? minYear}
                onChange={(e) => updateDebouncedFilter("min_year", e.target.value)}
                onBlur={() => flushDebouncedFilter("min_year")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") flushDebouncedFilter("min_year");
                }}
              />
            </div>

            <div>
              <label htmlFor="flt-km" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Kilómetros máx.
              </label>
              <input
                id="flt-km"
                type="number"
                min="0"
                step="5000"
                className="vm-input"
                placeholder="Sin límite"
                value={typedDrafts.max_mileage ?? maxMileage}
                onChange={(e) => updateDebouncedFilter("max_mileage", e.target.value)}
                onBlur={() => flushDebouncedFilter("max_mileage")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") flushDebouncedFilter("max_mileage");
                }}
              />
            </div>

            <div>
              <label htmlFor="flt-prov" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Provincia
              </label>
              <input
                id="flt-prov"
                className="vm-input"
                placeholder="Ej. Madrid, Cáceres..."
                value={typedDrafts.province ?? province}
                onChange={(e) => updateDebouncedFilter("province", e.target.value)}
                onBlur={() => flushDebouncedFilter("province")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") flushDebouncedFilter("province");
                }}
              />
            </div>

            <div>
              <label htmlFor="flt-origin-city" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Tu ciudad (cercanía)
              </label>
              <input
                id="flt-origin-city"
                list="vm-origin-cities-list"
                className="vm-input"
                placeholder="Ej. Cáceres, Madrid..."
                value={typedDrafts.origin_city ?? originCity}
                onChange={(e) => updateDebouncedFilter("origin_city", e.target.value)}
                onBlur={() => flushDebouncedFilter("origin_city")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") flushDebouncedFilter("origin_city");
                }}
              />
              <datalist id="vm-origin-cities-list">
                {PROXIMITY_CITIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            {originCity && (
              <div>
                <label htmlFor="flt-distance-km" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                  Radio máximo
                </label>
                <select
                  id="flt-distance-km"
                  className="vm-select"
                  value={distanceKm}
                  onChange={(e) => updateFilter("distance_km", e.target.value)}
                >
                  <option value="">Cualquier distancia (mostrar km)</option>
                  <option value="50">Hasta 50 km</option>
                  <option value="150">Hasta 150 km</option>
                  <option value="300">Hasta 300 km</option>
                  <option value="500">Hasta 500 km</option>
                </select>
              </div>
            )}

            <div>
              <label htmlFor="flt-monthly" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Cuota máx. (€/mes)
              </label>
              <input
                id="flt-monthly"
                type="number"
                min="0"
                step="25"
                className="vm-input"
                placeholder="Sin límite"
                value={maxMonthlyEur}
                onChange={(e) => updateFilter("max_monthly_eur", e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="flt-min-power" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Potencia mín. (CV)
              </label>
              <input
                id="flt-min-power"
                type="number"
                min="0"
                step="20"
                className="vm-input"
                placeholder="Ej. 260"
                value={minPower}
                onChange={(e) => updateFilter("min_power", e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="flt-body-style" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Carrocería / Estilo
              </label>
              <select
                id="flt-body-style"
                className="vm-select"
                value={bodyStyle}
                onChange={(e) => updateFilter("body_style", e.target.value)}
              >
                <option value="">Cualquier estilo</option>
                <option value="suv">SUV / Todocamino</option>
                <option value="berlina">Berlina</option>
                <option value="coupe">Coupé / Gran Turismo</option>
                <option value="compacto">Compacto</option>
                <option value="deportivo">Deportivo</option>
                <option value="naked">Naked (Moto)</option>
                <option value="superbike">Superbike (Moto)</option>
              </select>
            </div>

            {filterableDynamicAttrs.map((attr) => {
              const paramKey = `attr_${attr.key}`;
              const currentVal = searchParams.get(paramKey) ?? "";
              if (attr.field_type === "select" && attr.options.length > 0) {
                return (
                  <div key={attr.key}>
                    <label
                      htmlFor={`flt-${attr.key}`}
                      style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                    >
                      {attr.label}
                    </label>
                    <select
                      id={`flt-${attr.key}`}
                      className="vm-select"
                      value={currentVal}
                      onChange={(e) => updateFilter(paramKey, e.target.value)}
                    >
                      <option value="">Todos</option>
                      {attr.options.map((opt: string) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }
              return null;
            })}
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              paddingTop: "12px",
              borderTop: "1px solid var(--vm-border-subtle)",
            }}
          >
            <button
              type="button"
              onClick={resetAllFilters}
              className="vm-btn vm-btn-ghost"
              style={{ flex: "1 1 140px" }}
            >
              Restablecer filtros
            </button>
            <button
              type="button"
              onClick={() => setFiltersExpanded(false)}
              className="vm-btn vm-btn-primary"
              style={{ flex: "2 1 190px" }}
            >
              Ver resultados ({data?.count ?? 0})
            </button>
          </div>
        </section>
      )}

      {advisorOpen && isFeatureEnabled("advanced_search") && (
        <section
          aria-label="Asistente de recomendación"
          className="vm-card vm-surface-enter"
          style={{ padding: "18px", marginBottom: "18px", display: "grid", gap: "14px" }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px", alignItems: "end" }}>
            <div>
              <label htmlFor="adv-usage" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Uso habitual
              </label>
              <select
                id="adv-usage"
                className="vm-select"
                value={advisorUsage}
                onChange={(e) => setAdvisorUsage(e.target.value)}
              >
                <option value="ciudad_diario">Ciudad y trayectos diarios</option>
                <option value="viajes_familia">Viajes largos y espacio</option>
                <option value="mixto_polivalente">Uso mixto polivalente</option>
                <option value="disfrute_deportivo">Conducción deportiva / ocio</option>
              </select>
            </div>
            <div>
              <label htmlFor="adv-monthly" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Cuota orientativa máx. (€/mes)
              </label>
              <input
                id="adv-monthly"
                type="number"
                min="100"
                step="25"
                className="vm-input"
                value={advisorMonthlyEur}
                onChange={(e) => setAdvisorMonthlyEur(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", minHeight: "42px" }}>
              <input
                id="adv-zbe"
                type="checkbox"
                checked={advisorNeedsZbe}
                onChange={(e) => setAdvisorNeedsZbe(e.target.checked)}
              />
              <label htmlFor="adv-zbe" style={{ fontSize: "0.84rem" }}>
                Necesito acceso libre a ZBE
              </label>
            </div>
            <div>
              <button
                type="button"
                disabled={advisorLoading}
                className="vm-btn vm-btn-primary"
                onClick={async () => {
                  setAdvisorLoading(true);
                  try {
                    const res = await apiRequest<{
                      advisor_summary_es: string;
                      results: VehicleListing[];
                    }>("/api/v1/catalog/advisor/", {
                      method: "POST",
                      body: {
                        usage_profile: advisorUsage,
                        payment_mode: "monthly",
                        max_monthly_eur: Number(advisorMonthlyEur) || 550,
                        needs_zbe_access: advisorNeedsZbe,
                      },
                    });
                    setAdvisorResult(res);
                  } catch {
                    setAdvisorResult(null);
                  } finally {
                    setAdvisorLoading(false);
                  }
                }}
              >
                {advisorLoading ? "Calculando..." : "Ver recomendaciones"}
              </button>
            </div>
          </div>

          {advisorResult && (
            <div style={{ display: "grid", gap: "12px", paddingTop: "10px", borderTop: "1px solid var(--vm-border-subtle)" }}>
              <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--vm-text-primary)", fontWeight: 500 }}>
                {advisorResult.advisor_summary_es}
              </p>
              {advisorResult.results.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))", gap: "12px" }}>
                  {advisorResult.results.slice(0, 3).map((rec) => (
                    <div
                      key={rec.public_id}
                      style={{
                        padding: "12px 14px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "grid",
                        gap: "6px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <strong style={{ fontSize: "0.9rem" }}>{rec.title}</strong>
                        {typeof rec.match_score_pct === "number" && (
                          <span className="vm-badge vm-badge-accent">{rec.match_score_pct} % de encaje</span>
                        )}
                      </div>
                      <div className="vm-mono" style={{ fontSize: "0.86rem", color: "var(--vm-brand-accent)" }}>
                        {formatPrice(rec.price_eur)}
                      </div>
                      {(rec.match_reasons_es ?? []).length > 0 && (
                        <div style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                          {rec.match_reasons_es?.join(" · ")}
                        </div>
                      )}
                      <div>
                        <button
                          type="button"
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          onClick={() => navigate(`/vehiculo/${rec.slug}`)}
                        >
                          Ver ficha
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {affordabilityOpen && (
        <section
          aria-label="Calculadora inversa de presupuesto mensual"
          className="vm-card vm-surface-enter"
          style={{
            padding: "18px",
            marginBottom: "18px",
            display: "grid",
            gap: "14px",
            borderColor: "var(--vm-border-emerald)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.08rem" }}>Calculadora de presupuesto real</h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--vm-text-secondary)" }}>
                Calcula el precio máximo orientativo del vehículo descontando mantenimiento, seguro e impuestos autonómicos.
              </p>
            </div>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => setAffordabilityOpen(false)}
            >
              Cerrar
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <div>
              <label htmlFor="aff-monthly" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Presupuesto total (€/mes)
              </label>
              <input
                id="aff-monthly"
                type="number"
                min="120"
                step="20"
                className="vm-input"
                value={affordabilityMonthly}
                onChange={(e) => setAffordabilityMonthly(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="aff-savings" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Entrada disponible (€)
              </label>
              <input
                id="aff-savings"
                type="number"
                min="0"
                step="500"
                className="vm-input"
                value={affordabilitySavings}
                onChange={(e) => setAffordabilitySavings(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="aff-term" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Plazo de financiación
              </label>
              <select
                id="aff-term"
                className="vm-select"
                value={affordabilityTermMonths}
                onChange={(e) => setAffordabilityTermMonths(e.target.value)}
              >
                {[36, 48, 60, 72, 84].map((m) => (
                  <option key={m} value={m}>
                    {m} meses
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="aff-region" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Comunidad autónoma
              </label>
              <select
                id="aff-region"
                className="vm-select"
                value={affordabilityRegion}
                onChange={(e) => setAffordabilityRegion(e.target.value)}
              >
                {Object.keys(config.sections.regional.transfer_tax_rates_by_region ?? { Madrid: 4.0 }).map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                className="vm-btn vm-btn-primary"
                disabled={affordabilityLoading}
                style={{ width: "100%" }}
                onClick={async () => {
                  setAffordabilityLoading(true);
                  try {
                    const res = await apiRequest<NonNullable<typeof affordabilityResult>>(
                      "/api/v1/catalog/affordability/",
                      {
                        method: "POST",
                        body: {
                          max_monthly_eur: Number(affordabilityMonthly) || 480,
                          down_payment_eur: Number(affordabilitySavings) || 0,
                          months: Number(affordabilityTermMonths) || 60,
                          region: affordabilityRegion,
                          category_slug: category,
                        },
                      }
                    );
                    setAffordabilityResult(res);
                  } catch {
                    setAffordabilityResult(null);
                  } finally {
                    setAffordabilityLoading(false);
                  }
                }}
              >
                {affordabilityLoading ? "Calculando..." : "Calcular presupuesto real"}
              </button>
            </div>
          </div>

          {affordabilityResult && (
            <div style={{ display: "grid", gap: "12px", paddingTop: "12px", borderTop: "1px solid var(--vm-border-subtle)" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))",
                  gap: "10px",
                }}
              >
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>Precio máx. vehículo</div>
                  <div className="vm-mono" style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--vm-brand-accent)", marginTop: "2px" }}>
                    {formatPrice(affordabilityResult.max_vehicle_price_eur)}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>Presupuesto total llave en mano</div>
                  <div className="vm-mono" style={{ fontSize: "1.02rem", fontWeight: 700, marginTop: "2px" }}>
                    {formatPrice(affordabilityResult.max_total_budget_eur)}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>Impuestos y cambio nombre</div>
                  <div className="vm-mono" style={{ fontSize: "1.02rem", fontWeight: 700, marginTop: "2px" }}>
                    {formatPrice(affordabilityResult.estimated_transfer_eur)}
                  </div>
                </div>
                <div style={{ padding: "10px 12px", borderRadius: "var(--vm-radius-md)", backgroundColor: "var(--vm-bg-elevated)", border: "1px solid var(--vm-border-subtle)" }}>
                  <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>Vehículos en rango</div>
                  <div className="vm-mono" style={{ fontSize: "1.02rem", fontWeight: 700, marginTop: "2px" }}>
                    {affordabilityResult.matching_vehicles_count ?? 0} disponibles
                  </div>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--vm-text-primary)" }}>
                {affordabilityResult.summary_es}
              </p>

              {(affordabilityResult.recommended_listings ?? []).length > 0 && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 240px), 1fr))",
                    gap: "10px",
                  }}
                >
                  {(affordabilityResult.recommended_listings ?? []).slice(0, 3).map((rec) => (
                    <div
                      key={rec.public_id}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "var(--vm-bg-elevated)",
                        border: "1px solid var(--vm-border-subtle)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: "0.86rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {rec.title}
                        </strong>
                        <span className="vm-mono" style={{ fontSize: "0.82rem", color: "var(--vm-brand-accent)" }}>
                          {formatPrice(rec.price_eur)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="vm-btn vm-btn-secondary vm-btn-sm"
                        onClick={() => navigate(`/vehiculo/${rec.slug}`)}
                      >
                        Ver ficha
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button
                  type="button"
                  className="vm-btn vm-btn-primary vm-btn-sm"
                  onClick={() => {
                    updateFilter("max_price", String(Math.round(affordabilityResult.max_vehicle_price_eur)));
                    setAffordabilityOpen(false);
                  }}
                >
                  Filtrar catálogo hasta este importe
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {smartSearchNote && (
        <div
          role="status"
          className="vm-card"
          style={{
            padding: "10px 14px",
            marginBottom: "14px",
            fontSize: "0.84rem",
            color: "var(--vm-text-primary)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
          }}
        >
          <span>{smartSearchNote}</span>
          <button
            type="button"
            className="vm-btn vm-btn-ghost"
            onClick={() => setSmartSearchNote(null)}
            style={{ minHeight: "30px", padding: "2px 8px", fontSize: "0.78rem" }}
          >
            Cerrar
          </button>
        </div>
      )}

      {hasActiveFilters && (
        <div
          role="region"
          aria-label="Filtros activos"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "8px",
            marginBottom: "16px",
          }}
        >
          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => updateFilter(chip.key, "")}
              aria-label={`Quitar filtro ${chip.label}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                minHeight: "36px",
                padding: "4px 12px",
                borderRadius: "var(--vm-radius-md)",
                border: "1px solid var(--vm-border-emerald)",
                backgroundColor: "var(--vm-bg-elevated)",
                color: "var(--vm-text-primary)",
                fontSize: "0.8rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              <span>{chip.label}</span>
              <X size={13} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
            </button>
          ))}

          <button
            type="button"
            className="vm-btn vm-btn-ghost"
            onClick={resetAllFilters}
            style={{ minHeight: "36px", padding: "4px 10px", fontSize: "0.8rem" }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Restablecer filtros</span>
          </button>

          {isFeatureEnabled("saved_search_alerts") && !alertFormOpen && (
            <button
              type="button"
              className="vm-btn vm-btn-secondary"
              style={{ minHeight: "36px", padding: "4px 12px", fontSize: "0.8rem" }}
              onClick={() => {
                if (!user) {
                  navigate(`/acceso?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
                  return;
                }
                const suggested = activeFilterChips
                  .map((c) => c.label.replace(/^[^:]+:\s*/, ""))
                  .slice(0, 3)
                  .join(" · ");
                setAlertName(suggested || "Mi alerta de catálogo");
                setAlertFeedback(null);
                setAlertFormOpen(true);
              }}
            >
              <BellPlus size={14} aria-hidden="true" />
              <span>Guardar alerta de búsqueda</span>
            </button>
          )}
        </div>
      )}

      {hasActiveFilters && isFeatureEnabled("saved_search_alerts") && alertFormOpen && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const trimmed = alertName.trim();
            if (trimmed.length < 2) return;
            setAlertSaving(true);
            setAlertFeedback(null);
            try {
              const dynamicFiltersPayload: Record<string, string> = {};
              searchParams.forEach((val, key) => {
                if (key.startsWith("attr_") && val) {
                  dynamicFiltersPayload[key.slice(5)] = val;
                }
              });
              await apiRequest("/api/v1/alerts/saved-searches/", {
                method: "POST",
                body: {
                  name: trimmed,
                  category_slug: category,
                  brand_slug: brand,
                  query_text: q,
                  province,
                  fuel_type: fuelType,
                  transmission,
                  min_price: minPrice ? Number(minPrice) : null,
                  max_price: maxPrice ? Number(maxPrice) : null,
                  min_year: minYear ? Number(minYear) : null,
                  max_mileage: maxMileage ? Number(maxMileage) : null,
                  dynamic_filters: dynamicFiltersPayload,
                },
              });
              setAlertFormOpen(false);
              setAlertFeedback({
                ok: true,
                text: "Alerta guardada. Puedes consultarla o pausarla en Mi cuenta → Guardados.",
              });
            } catch (err) {
              setAlertFeedback({
                ok: false,
                text:
                  err instanceof ApiRequestError
                    ? err.message
                    : "No se pudo guardar la alerta de búsqueda.",
              });
            } finally {
              setAlertSaving(false);
            }
          }}
          className="vm-card"
          style={{
            padding: "12px 16px",
            marginBottom: "16px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <label
            htmlFor="vm-alert-name-input"
            style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--vm-text-primary)" }}
          >
            Nombre de la alerta
          </label>
          <input
            id="vm-alert-name-input"
            type="text"
            required
            minLength={2}
            maxLength={120}
            className="vm-input"
            value={alertName}
            onChange={(e) => setAlertName(e.target.value)}
            style={{ flex: "1 1 220px", minHeight: "38px" }}
          />
          <button
            type="submit"
            disabled={alertSaving}
            className="vm-btn vm-btn-primary"
            style={{ minHeight: "38px", padding: "6px 14px", fontSize: "0.84rem" }}
          >
            {alertSaving ? "Guardando..." : "Confirmar alerta"}
          </button>
          <button
            type="button"
            className="vm-btn vm-btn-ghost"
            style={{ minHeight: "38px", padding: "6px 12px", fontSize: "0.84rem" }}
            onClick={() => setAlertFormOpen(false)}
          >
            Cancelar
          </button>
        </form>
      )}

      {alertFeedback && (
        <div
          role="status"
          className={`vm-alert ${alertFeedback.ok ? "vm-alert-success" : "vm-alert-error"}`}
          style={{ marginBottom: "16px" }}
        >
          {alertFeedback.text}
        </div>
      )}

      <div
        style={{
          marginBottom: "16px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
        }}
      >
        <div
          aria-live="polite"
          style={{
            fontSize: "0.86rem",
            color: "var(--vm-text-secondary)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "8px 14px",
          }}
        >
          <span>
            {isInitialLoading
              ? "Cargando inventario..."
              : `${data?.count ?? data?.results?.length ?? 0} vehículos disponibles${loading ? " · actualizando..." : ""}`}
          </span>
          {data?.facets?.price_range && data.facets.price_range.max_eur > 0 && (
            <span
              data-testid="vm-catalog-market-range"
              className="vm-mono"
              style={{
                display: "inline-flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "8px",
                fontSize: "0.78rem",
                padding: "4px 10px",
                borderRadius: "var(--vm-radius-sm)",
                backgroundColor: "var(--vm-bg-elevated)",
                border: "1px solid var(--vm-border-subtle)",
                color: "var(--vm-text-primary)",
              }}
            >
              <span>Desde {formatPrice(data.facets.price_range.min_eur)}</span>
              {typeof data.facets.price_range.avg_eur === "number" && data.facets.price_range.avg_eur > 0 && (
                <span style={{ color: "var(--vm-brand-accent)", fontWeight: 700 }}>
                  · Media {formatPrice(data.facets.price_range.avg_eur)}
                </span>
              )}
              <span>· Hasta {formatPrice(data.facets.price_range.max_eur)}</span>
              {typeof data.facets.avg_mileage_km === "number" && data.facets.avg_mileage_km > 0 && (
                <span>· {formatMileage(data.facets.avg_mileage_km)} media</span>
              )}
              {typeof data.facets.eco_zero_pct === "number" && data.facets.eco_zero_pct > 0 && (
                <span style={{ color: "var(--vm-brand-accent)", fontWeight: 700 }}>
                  · ECO/0 {data.facets.eco_zero_pct} %
                </span>
              )}
            </span>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          {isFeatureEnabled("vehicle_comparison") && (data?.results?.length ?? 0) >= 2 && (
            <button
              type="button"
              data-testid="btn-compare-top-results"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.79rem" }}
              onClick={() => {
                const top = (data?.results ?? []).slice(0, 3);
                clearCompare();
                top.forEach((item) => addToCompare(item));
                openCompareModal();
              }}
            >
              <Scale size={14} aria-hidden="true" />
              <span>Comparar top {Math.min(3, data?.results?.length ?? 2)}</span>
            </button>
          )}
          {queryString.length > 0 && (
            <button
              type="button"
              data-testid="vm-catalog-share-search-btn"
              className="vm-btn vm-btn-secondary vm-btn-sm"
              style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
              onClick={async () => {
                const fullUrl =
                  typeof window !== "undefined"
                    ? `${window.location.origin}/catalogo?${queryString}`
                    : `/catalogo?${queryString}`;
                try {
                  await navigator.clipboard?.writeText(fullUrl);
                } catch {
                  // Silencioso en entornos sin portapapeles
                }
                setSearchLinkCopied(true);
              }}
            >
              {searchLinkCopied ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
              <span>{searchLinkCopied ? "Enlace copiado" : "Compartir búsqueda"}</span>
            </button>
          )}

          <div
            data-testid="vm-catalog-view-toggle"
          role="group"
          aria-label="Modo de visualización del catálogo"
          style={{
            display: "inline-flex",
            gap: "4px",
            padding: "4px",
            borderRadius: "var(--vm-radius-md)",
            backgroundColor: "var(--vm-bg-surface)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <button
            type="button"
            aria-label="Vista galería"
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
            className={`vm-btn vm-btn-sm ${viewMode === "grid" ? "vm-btn-primary" : "vm-btn-ghost"}`}
            style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
          >
            <LayoutGrid size={14} aria-hidden="true" />
            <span>Galería</span>
          </button>
          <button
            type="button"
            aria-label="Vista compacta"
            aria-pressed={viewMode === "compact"}
            onClick={() => setViewMode("compact")}
            className={`vm-btn vm-btn-sm ${viewMode === "compact" ? "vm-btn-primary" : "vm-btn-ghost"}`}
            style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.78rem" }}
          >
            <Rows3 size={14} aria-hidden="true" />
            <span>Compacta</span>
          </button>
          </div>
        </div>
      </div>

      {isInitialLoading ? (
        <div className="vm-catalog-grid">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="vm-skeleton" style={{ height: "370px" }} />
          ))}
        </div>
      ) : !data || data.results.length === 0 ? (
        <div className="vm-card" style={{ padding: "36px 24px", textAlign: "center" }}>
          <h2 style={{ fontSize: "1.2rem", marginBottom: "8px" }}>
            No hay vehículos que coincidan con tu búsqueda
          </h2>
          <p style={{ margin: "0 auto 16px", color: "var(--vm-text-secondary)" }}>
            Prueba a ampliar el presupuesto o restablecer los filtros seleccionados.
          </p>
          {hasActiveFilters && (
            <button type="button" className="vm-btn vm-btn-primary" onClick={resetAllFilters}>
              Ver todo el inventario
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            key={viewMode}
            className={`${viewMode === "compact" ? "vm-catalog-compact-grid" : "vm-catalog-grid"} vm-stagger-grid`}
            style={{
              opacity: loading ? 0.65 : 1,
              transition: "opacity 160ms var(--vm-ease-out)",
            }}
          >
            {data.results.map((vehicle) => (
              <VehicleCard
                key={vehicle.public_id}
                vehicle={vehicle}
                compact={viewMode === "compact"}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </div>

          {(data.total_pages ?? 1) > 1 && (
            <nav
              aria-label="Paginación del catálogo"
              style={{
                marginTop: "28px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "12px",
              }}
            >
              <button
                type="button"
                className="vm-btn vm-btn-secondary"
                disabled={page <= 1}
                onClick={() => updateFilter("page", String(page - 1))}
              >
                Anterior
              </button>
              <span className="vm-mono" style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>
                Página {page} de {data.total_pages}
              </span>
              <button
                type="button"
                className="vm-btn vm-btn-secondary"
                disabled={page >= (data.total_pages ?? 1)}
                onClick={() => updateFilter("page", String(page + 1))}
              >
                Siguiente
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
};
