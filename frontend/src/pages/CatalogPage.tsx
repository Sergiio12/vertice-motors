import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Calculator, Compass, RotateCcw, SlidersHorizontal } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import type {
  AffordabilityBudgetResponse,
  PaginatedResponse,
  SmartSearchResponse,
  VehicleAdvisorResponse,
  VehicleListing,
} from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";

export const CatalogPage: React.FC = () => {
  const { config, metadata, isFeatureEnabled, formatPrice, uiLabel } = usePlatform();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [data, setData] = useState<PaginatedResponse<VehicleListing> | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 960
  );
  const [alertName, setAlertName] = useState("");
  const [alertSavedMsg, setAlertSavedMsg] = useState("");

  // Asistente inverso de presupuesto mensual (100 % Backend)
  const [showAffordability, setShowAffordability] = useState(false);
  const [affMonthly, setAffMonthly] = useState(350);
  const [affDownPayment, setAffDownPayment] = useState(5000);
  const [affMonths, setAffMonths] = useState(60);
  const [affRegion, setAffRegion] = useState("Extremadura");
  const [affLoading, setAffLoading] = useState(false);
  const [affResult, setAffResult] = useState<AffordabilityBudgetResponse | null>(null);

  // Asesor guiado en 3 pasos para compradores sin conocimientos técnicos (100 % Backend)
  const [showAdvisor, setShowAdvisor] = useState(() => searchParams.get("advisor") === "1");
  const [advProfile, setAdvProfile] = useState<
    "ciudad_diario" | "viajes_familia" | "deportivo_pasion" | "movilidad_agil_moto"
  >("ciudad_diario");
  const [advPayMode, setAdvPayMode] = useState<"monthly" | "cash">("monthly");
  const [advMonthly, setAdvMonthly] = useState(380);
  const [advDownPayment, setAdvDownPayment] = useState(5000);
  const [advMaxCash, setAdvMaxCash] = useState(35000);
  const [advZbe, setAdvZbe] = useState(true);
  const [advLoading, setAdvLoading] = useState(false);
  const [advResult, setAdvResult] = useState<VehicleAdvisorResponse | null>(null);

  // Buscador en lenguaje cotidiano para usuarios sin conocimientos técnicos (100 % Backend)
  const [smartQueryEs, setSmartQueryEs] = useState("");
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartResult, setSmartResult] = useState<SmartSearchResponse | null>(null);

  const category = searchParams.get("category") ?? "";
  const brand = searchParams.get("brand") ?? "";
  const modelFilter = searchParams.get("model") ?? "";
  const q = searchParams.get("q") ?? "";
  const province = searchParams.get("province") ?? "";
  const originCity = searchParams.get("origin_city") ?? "";
  const distanceKm = searchParams.get("distance_km") ?? "";
  const fuelType = searchParams.get("fuel_type") ?? "";
  const transmission = searchParams.get("transmission") ?? "";
  const bodyStyle = searchParams.get("body_style") ?? "";
  const vehicleCondition = searchParams.get("vehicle_condition") ?? "";
  const equipment = searchParams.get("equipment") ?? "";
  const minPrice = searchParams.get("min_price") ?? "";
  const maxPrice = searchParams.get("max_price") ?? "";
  const maxMonthlyEur = searchParams.get("max_monthly_eur") ?? "";
  const environmentalBadge = searchParams.get("environmental_badge") ?? "";
  const minYear = searchParams.get("min_year") ?? "";
  const maxYear = searchParams.get("max_year") ?? "";
  const maxMileage = searchParams.get("max_mileage") ?? "";
  const minPower = searchParams.get("min_power") ?? "";
  const includeSold = searchParams.get("include_sold") === "1";
  const sort = searchParams.get("sort") ?? config.sections.catalog_schema.default_sort;
  const page = Number(searchParams.get("page") ?? "1") || 1;

  const filterableDynamicAttrs = (metadata.dynamicAttributes ?? []).filter(
    (attr) => attr.is_filterable && (!category || attr.category_slug === category)
  );

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("advisor");
      nextParams.set("include_facets", "1");
      const qs = nextParams.toString();
      const res = await apiRequest<PaginatedResponse<VehicleListing>>(
        `/api/v1/catalog/listings/?${qs}`
      );
      setData(res);
    } catch {
      setData({
        count: 0,
        total_pages: 1,
        current_page: 1,
        page_size: 12,
        next: null,
        previous: null,
        results: [],
      });
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    if (key === "category") {
      // Limpia atributos dinámicos específicos de la categoría anterior
      Array.from(next.keys())
        .filter((k) => k.startsWith("attr_"))
        .forEach((k) => next.delete(k));
    }
    if (key !== "page") {
      next.delete("page");
    }
    setSearchParams(next);
  };

  const resetAllFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  const handleToggleFavorite = async (publicId: string) => {
    if (!user) {
      navigate("/acceso");
      return;
    }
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
  };

  const catSchema = config.sections.catalog_schema;

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-6)" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "16px",
          marginBottom: "var(--vm-space-5)",
        }}
      >
        <div>
          <h1 style={{ marginBottom: "6px" }}>Catálogo de vehículos</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
            {loading
              ? "Consultando inventario disponible..."
              : `${data?.count ?? 0} vehículos disponibles según los criterios seleccionados`}
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
          <button
            type="button"
            onClick={() => setShowAdvisor((s) => !s)}
            className="vm-btn vm-btn-primary vm-btn-sm"
            aria-expanded={showAdvisor}
          >
            <Compass size={16} aria-hidden="true" />
            <span>Ayúdame a elegir en 3 pasos</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAffordability((s) => !s)}
            className="vm-btn vm-btn-secondary vm-btn-sm"
            aria-expanded={showAffordability}
          >
            <Calculator size={16} aria-hidden="true" />
            <span>Calcular mi presupuesto mensual</span>
          </button>

          {isFeatureEnabled("advanced_search") && (
            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="vm-btn vm-btn-secondary vm-btn-sm"
              aria-expanded={showAdvanced}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span>{showAdvanced ? "Ocultar filtros" : "Mostrar filtros"}</span>
            </button>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <label htmlFor="catalog-sort" className="vm-label" style={{ whiteSpace: "nowrap" }}>
              Ordenar por
            </label>
            <select
              id="catalog-sort"
              className="vm-select"
              style={{ minWidth: "210px" }}
              value={sort}
              onChange={(e) => updateFilter("sort", e.target.value)}
            >
              {catSchema.sort_options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Buscador fácil con tus propias palabras (100 % Backend) */}
      <section className="vm-panel vm-smart-search-panel" style={{ marginBottom: "var(--vm-space-4)", padding: "14px 18px" }}>
        <h2 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>
          Busca escribiendo con tus propias palabras
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (smartQueryEs.trim().length < 3) return;
            setSmartLoading(true);
            try {
              const res = await apiRequest<SmartSearchResponse>("/api/v1/catalog/smart-search/", {
                method: "POST",
                body: { query_es: smartQueryEs.trim() },
              });
              setSmartResult(res);
            } catch {
              setSmartResult(null);
            } finally {
              setSmartLoading(false);
            }
          }}
          style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}
        >
          <input
            type="search"
            className="vm-input"
            aria-label="Escribe con tus palabras qué vehículo buscas"
            placeholder="Escribe como hablarías: ej. SUV híbrido automático en Madrid hasta 450 euros al mes..."
            value={smartQueryEs}
            onChange={(e) => setSmartQueryEs(e.target.value)}
            style={{ flex: "1 1 200px", minWidth: 0 }}
          />
          <button type="submit" disabled={smartLoading} className="vm-btn vm-btn-primary vm-btn-sm">
            {smartLoading ? "Analizando búsqueda..." : "Buscar con mis palabras"}
          </button>
          {smartResult && (
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={() => {
                setSmartResult(null);
                setSmartQueryEs("");
              }}
            >
              Cerrar resultado guiado
            </button>
          )}
        </form>

        {smartResult && (
          <div style={{ marginTop: "14px", display: "grid", gap: "12px" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <p style={{ margin: 0, fontWeight: 600 }}>{smartResult.interpretation_es}</p>
              {Object.keys(smartResult.catalog_params ?? {}).length > 0 && (
                <button
                  type="button"
                  className="vm-btn vm-btn-secondary vm-btn-sm"
                  onClick={() => {
                    const next = new URLSearchParams();
                    for (const [k, v] of Object.entries(smartResult.catalog_params)) {
                      next.set(k, String(v));
                    }
                    setSearchParams(next);
                    setSmartResult(null);
                  }}
                >
                  Aplicar estos filtros al catálogo
                </button>
              )}
            </div>

            {Array.isArray(smartResult.detected_chips) && smartResult.detected_chips.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {smartResult.detected_chips.map((chip) => (
                  <span key={chip} className="vm-badge vm-badge-accent">
                    {chip}
                  </span>
                ))}
              </div>
            )}

            {Array.isArray(smartResult.results) && smartResult.results.length > 0 && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
                  gap: "var(--vm-space-4)",
                }}
              >
                {smartResult.results.map((item) => (
                  <VehicleCard key={item.public_id} vehicle={item} />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Pestañas rápidas de categoría */}
      <div
        role="group"
        aria-label="Filtrar por categoría de vehículo"
        style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "var(--vm-space-4)" }}
      >
        <button
          type="button"
          className={`vm-btn vm-btn-sm ${category === "" ? "vm-btn-primary" : "vm-btn-secondary"}`}
          onClick={() => updateFilter("category", "")}
        >
          Todos
        </button>
        {(metadata.categories ?? []).map((cat) => (
          <button
            key={cat.slug}
            type="button"
            className={`vm-btn vm-btn-sm ${category === cat.slug ? "vm-btn-primary" : "vm-btn-secondary"}`}
            onClick={() => updateFilter("category", cat.slug)}
          >
            {cat.name}
            {data?.facets?.by_category?.[cat.slug] !== undefined
              ? ` (${data.facets.by_category[cat.slug]})`
              : ""}
          </button>
        ))}

        <span style={{ width: "1px", backgroundColor: "var(--vm-border-subtle)", marginInline: "4px" }} />

        {[
          { code: "0", text: "Etiqueta CERO", aria: "Filtrar por DGT 0" },
          { code: "ECO", text: "Etiqueta ECO", aria: "Filtrar por DGT ECO" },
          { code: "C", text: "Etiqueta C", aria: "Filtrar por DGT C" },
          { code: "B", text: "Etiqueta B", aria: "Filtrar por DGT B" },
        ].map((b) => (
          <button
            key={b.code}
            type="button"
            aria-label={b.aria}
            className={`vm-btn vm-btn-sm ${
              environmentalBadge === b.code ? "vm-btn-primary" : "vm-btn-secondary"
            }`}
            onClick={() =>
              updateFilter("environmental_badge", environmentalBadge === b.code ? "" : b.code)
            }
          >
            {b.text}
          </button>
        ))}
      </div>

      {/* Asesor Guiado en 3 pasos sin tecnicismos (100 % Backend) */}
      {showAdvisor && (
        <section
          aria-label="Asesor guiado para elegir vehículo"
          className="vm-panel"
          style={{ marginBottom: "var(--vm-space-5)", display: "grid", gap: "14px" }}
        >
          <div>
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 4px" }}>
              ¿No sabes por dónde empezar? Te recomendamos el vehículo ideal en 3 pasos
            </h2>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
              Cuéntanos cómo lo vas a usar en tu día a día y nuestro servidor seleccionará las unidades que mejor encajan contigo.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <div className="vm-field">
              <label htmlFor="adv-profile" className="vm-label">
                Uso principal del vehículo
              </label>
              <select
                id="adv-profile"
                className="vm-select"
                value={advProfile}
                onChange={(e) =>
                  setAdvProfile(
                    e.target.value as
                      | "ciudad_diario"
                      | "viajes_familia"
                      | "deportivo_pasion"
                      | "movilidad_agil_moto"
                  )
                }
              >
                <option value="ciudad_diario">Moverme a diario por ciudad y aparcar fácil</option>
                <option value="viajes_familia">Viajar cómodo por carretera con autonomía</option>
                <option value="deportivo_pasion">Disfrutar de conducción y altas prestaciones</option>
                <option value="movilidad_agil_moto">Moverme con agilidad en moto</option>
              </select>
            </div>

            <div className="vm-field">
              <label htmlFor="adv-paymode" className="vm-label">
                ¿Cómo prefieres calcular tu tope?
              </label>
              <select
                id="adv-paymode"
                className="vm-select"
                value={advPayMode}
                onChange={(e) => setAdvPayMode(e.target.value as "monthly" | "cash")}
              >
                <option value="monthly">Por cuota mensual cómoda</option>
                <option value="cash">Por precio total al contado</option>
              </select>
            </div>

            {advPayMode === "monthly" ? (
              <>
                <div className="vm-field">
                  <label htmlFor="adv-monthly" className="vm-label">
                    Cuota mensual deseada (€)
                  </label>
                  <input
                    id="adv-monthly"
                    type="number"
                    min={80}
                    step={20}
                    className="vm-input vm-mono"
                    value={advMonthly}
                    onChange={(e) => setAdvMonthly(Number(e.target.value))}
                  />
                </div>
                <div className="vm-field">
                  <label htmlFor="adv-dp" className="vm-label">
                    Entrada inicial (€)
                  </label>
                  <input
                    id="adv-dp"
                    type="number"
                    min={0}
                    step={500}
                    className="vm-input vm-mono"
                    value={advDownPayment}
                    onChange={(e) => setAdvDownPayment(Number(e.target.value))}
                  />
                </div>
              </>
            ) : (
              <div className="vm-field">
                <label htmlFor="adv-cash" className="vm-label">
                  Presupuesto máximo al contado (€)
                </label>
                <input
                  id="adv-cash"
                  type="number"
                  min={3000}
                  step={1000}
                  className="vm-input vm-mono"
                  value={advMaxCash}
                  onChange={(e) => setAdvMaxCash(Number(e.target.value))}
                />
              </div>
            )}

            <div className="vm-field">
              <label htmlFor="adv-zbe" className="vm-label">
                Acceso al centro de ciudades (ZBE)
              </label>
              <select
                id="adv-zbe"
                className="vm-select"
                value={advZbe ? "yes" : "no"}
                onChange={(e) => setAdvZbe(e.target.value === "yes")}
              >
                <option value="yes">Sí, necesito entrar sin restricciones</option>
                <option value="no">No es imprescindible en mi zona</option>
              </select>
            </div>
          </div>

          <div>
            <button
              type="button"
              disabled={advLoading}
              onClick={async () => {
                setAdvLoading(true);
                try {
                  const res = await apiRequest<VehicleAdvisorResponse>("/api/v1/catalog/advisor/", {
                    method: "POST",
                    body: {
                      usage_profile: advProfile,
                      payment_mode: advPayMode,
                      max_monthly_eur: advMonthly,
                      down_payment_eur: advDownPayment,
                      months: 60,
                      region: affRegion,
                      max_price_eur: advMaxCash,
                      needs_zbe_access: advZbe,
                      limit: 3,
                    },
                  });
                  setAdvResult(res);
                } catch {
                  setAdvResult(null);
                } finally {
                  setAdvLoading(false);
                }
              }}
              className="vm-btn vm-btn-primary vm-btn-sm"
            >
              Ver vehículos recomendados para mí
            </button>
          </div>

          {advResult && (
            <div style={{ borderTop: "1px solid var(--vm-border-subtle)", paddingTop: "14px", display: "grid", gap: "12px" }}>
              <div className="vm-alert vm-alert-success">{advResult.advisor_summary_es}</div>
              {(advResult.results ?? []).length > 0 ? (
                <div className="vm-vehicle-grid">
                  {(advResult.results ?? []).map((cand) => (
                    <div key={cand.public_id} style={{ display: "grid", gap: "8px" }}>
                      {typeof cand.match_score_pct === "number" && (
                        <div>
                          <span className="vm-badge vm-badge-accent">{cand.match_score_pct} % de encaje</span>
                        </div>
                      )}
                      <VehicleCard vehicle={cand} onToggleFavorite={handleToggleFavorite} />
                      {(cand.match_reasons_es ?? []).length > 0 && (
                        <ul
                          style={{
                            margin: 0,
                            padding: "8px 12px 8px 26px",
                            fontSize: "0.8125rem",
                            color: "var(--vm-text-secondary)",
                            backgroundColor: "var(--vm-bg-elevated)",
                            border: "1px solid var(--vm-border-subtle)",
                            borderRadius: "var(--vm-radius-sm)",
                          }}
                        >
                          {(cand.match_reasons_es ?? []).map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
                  No hay unidades exactas con ese tope actualmente; prueba a ampliar ligeramente la cuota o el presupuesto.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Asistente guiado de presupuesto mensual inverso (100 % Backend) */}
      {showAffordability && (
        <section
          aria-label="Calculadora de presupuesto mensual"
          className="vm-panel"
          style={{ marginBottom: "var(--vm-space-5)", display: "grid", gap: "14px" }}
        >
          <div>
            <h2 style={{ fontSize: "1.1rem", margin: "0 0 4px" }}>
              ¿Cuánto quieres pagar cómodamente cada mes?
            </h2>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--vm-text-secondary)" }}>
              Nuestro servidor calcula qué precio de vehículo encaja en tu bolsillo reservando ya el cambio de nombre y los impuestos de tu comunidad autónoma.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <div className="vm-field">
              <label htmlFor="aff-monthly" className="vm-label">
                Cuota mensual cómoda (€)
              </label>
              <input
                id="aff-monthly"
                type="number"
                min={60}
                step={20}
                className="vm-input vm-mono"
                value={affMonthly}
                onChange={(e) => setAffMonthly(Number(e.target.value))}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="aff-dp" className="vm-label">
                Entrada disponible (€)
              </label>
              <input
                id="aff-dp"
                type="number"
                min={0}
                step={500}
                className="vm-input vm-mono"
                value={affDownPayment}
                onChange={(e) => setAffDownPayment(Number(e.target.value))}
              />
            </div>

            <div className="vm-field">
              <label htmlFor="aff-months" className="vm-label">
                Plazo deseado (meses)
              </label>
              <select
                id="aff-months"
                className="vm-select"
                value={affMonths}
                onChange={(e) => setAffMonths(Number(e.target.value))}
              >
                {[36, 48, 60, 72, 84, 96].map((m) => (
                  <option key={m} value={m}>
                    {m} meses
                  </option>
                ))}
              </select>
            </div>

            <div className="vm-field">
              <label htmlFor="aff-region" className="vm-label">
                Tu comunidad autónoma
              </label>
              <select
                id="aff-region"
                className="vm-select"
                value={affRegion}
                onChange={(e) => setAffRegion(e.target.value)}
              >
                {[
                  "Extremadura",
                  "Madrid",
                  "Andalucía",
                  "Cataluña",
                  "Comunidad Valenciana",
                  "Galicia",
                  "País Vasco",
                  "Castilla y León",
                  "Canarias",
                  "Otras comunidades",
                ].map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                disabled={affLoading}
                onClick={async () => {
                  setAffLoading(true);
                  try {
                    const res = await apiRequest<AffordabilityBudgetResponse>(
                      "/api/v1/catalog/affordability/",
                      {
                        method: "POST",
                        body: {
                          max_monthly_eur: affMonthly,
                          down_payment_eur: affDownPayment,
                          months: affMonths,
                          region: affRegion,
                          sale_mode: "private",
                          category_slug: category,
                        },
                      }
                    );
                    setAffResult(res);
                  } catch {
                    // Ignorado si no disponible
                  } finally {
                    setAffLoading(false);
                  }
                }}
                className="vm-btn vm-btn-primary vm-btn-sm"
                style={{ width: "100%" }}
              >
                Calcular qué precio me puedo permitir
              </button>
            </div>
          </div>

          {affResult && (
            <div className="vm-alert vm-alert-success" style={{ display: "grid", gap: "10px" }}>
              <div>{affResult.summary_es}</div>
              <div className="vm-mono" style={{ fontSize: "0.85rem" }}>
                Precio máximo recomendado: <strong>{formatPrice(affResult.max_vehicle_price_eur)}</strong> · Reserva trámites:{" "}
                {formatPrice(affResult.estimated_transfer_eur)} · TIN {affResult.reference_tin_pct}% (TAE {affResult.effective_tae_pct}%)
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => updateFilter("max_price", String(affResult.max_vehicle_price_eur))}
                  className="vm-btn vm-btn-primary vm-btn-sm"
                >
                  Filtrar catálogo hasta este presupuesto
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Chips visuales de filtros activos para compra intuitiva */}
      {(category ||
        brand ||
        modelFilter ||
        q ||
        province ||
        originCity ||
        distanceKm ||
        fuelType ||
        transmission ||
        bodyStyle ||
        vehicleCondition ||
        equipment ||
        minPrice ||
        maxPrice ||
        maxMonthlyEur ||
        environmentalBadge ||
        minYear ||
        maxYear ||
        minPower ||
        maxMileage) && (
        <div
          aria-label="Filtros aplicados actualmente"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "8px",
            marginBottom: "var(--vm-space-4)",
          }}
        >
          <span style={{ fontSize: "0.85rem", color: "var(--vm-text-secondary)" }}>Filtros activos:</span>
          {[
            category
              ? {
                  key: "category",
                  label: `Tipo: ${(metadata.categories ?? []).find((c) => c.slug === category)?.name ?? category}`,
                }
              : null,
            environmentalBadge
              ? { key: "environmental_badge", label: `Etiqueta DGT: ${environmentalBadge}` }
              : null,
            brand
              ? {
                  key: "brand",
                  label: `Marca: ${(metadata.brands ?? []).find((b) => b.slug === brand)?.name ?? brand}`,
                }
              : null,
            modelFilter ? { key: "model", label: `Modelo: ${modelFilter}` } : null,
            bodyStyle ? { key: "body_style", label: `Carrocería: ${bodyStyle}` } : null,
            vehicleCondition ? { key: "vehicle_condition", label: `Estado: ${vehicleCondition}` } : null,
            equipment ? { key: "equipment", label: `Equipamiento: ${equipment}` } : null,
            q ? { key: "q", label: `Búsqueda: ${q}` } : null,
            province ? { key: "province", label: `Provincia: ${province}` } : null,
            originCity && distanceKm
              ? { key: "distance_km", label: `A <= ${distanceKm} km de ${originCity}` }
              : null,
            fuelType ? { key: "fuel_type", label: `Combustible: ${fuelType}` } : null,
            transmission ? { key: "transmission", label: `Cambio: ${transmission}` } : null,
            minPower ? { key: "min_power", label: `Desde ${minPower} CV` } : null,
            maxPrice ? { key: "max_price", label: `Hasta ${maxPrice} €` } : null,
            maxMonthlyEur ? { key: "max_monthly_eur", label: `Hasta ${maxMonthlyEur} €/mes` } : null,
            minYear ? { key: "min_year", label: `Desde ${minYear}` } : null,
            maxYear ? { key: "max_year", label: `Hasta ${maxYear}` } : null,
          ]
            .filter((item): item is { key: string; label: string } => item !== null)
            .map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => updateFilter(chip.key, "")}
                aria-label={`Quitar filtro ${chip.label}`}
                className="vm-quick-chip"
                style={{ cursor: "pointer" }}
              >
                <span>{chip.label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          <button type="button" onClick={resetAllFilters} className="vm-btn vm-btn-ghost vm-btn-sm">
            <RotateCcw size={14} aria-hidden="true" />
            <span>Limpiar todo</span>
          </button>
        </div>
      )}

      <div
        className={`vm-catalog-workspace ${
          isFeatureEnabled("advanced_search") && showAdvanced ? "" : "vm-catalog-workspace--full"
        }`}
      >
        {isFeatureEnabled("advanced_search") && showAdvanced && (
          <section
            aria-label="Filtros combinables del catálogo"
            className="vm-panel vm-catalog-sidebar"
            style={{ padding: "var(--vm-space-4)" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
                marginBottom: "14px",
                paddingBottom: "10px",
                borderBottom: "1px solid var(--vm-border-subtle)",
              }}
            >
              <h2 style={{ fontSize: "1rem", margin: 0 }}>Refinar criterios</h2>
              <button type="button" onClick={resetAllFilters} className="vm-btn vm-btn-ghost vm-btn-sm">
                <RotateCcw size={14} aria-hidden="true" />
                <span>Limpiar filtros</span>
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr",
                gap: "12px",
              }}
            >
              <div className="vm-field">
                <label htmlFor="f-q" className="vm-label">
                  Búsqueda libre
                </label>
                <input
                  id="f-q"
                  type="search"
                  className="vm-input"
                  placeholder="Modelo, versión..."
                  value={q}
                  onChange={(e) => updateFilter("q", e.target.value)}
                />
              </div>

              <div className="vm-field">
                <label htmlFor="f-brand" className="vm-label">
                  Marca
                </label>
                <select
                  id="f-brand"
                  className="vm-select"
                  value={brand}
                  onChange={(e) => {
                    const next = new URLSearchParams(searchParams);
                    if (e.target.value) next.set("brand", e.target.value);
                    else next.delete("brand");
                    next.delete("model");
                    next.delete("page");
                    setSearchParams(next);
                  }}
                >
                  <option value="">Todas</option>
                  {(metadata.brands ?? [])
                    .filter((b) => !category || (b.category_slugs ?? []).includes(category))
                    .map((b) => (
                      <option key={b.slug} value={b.slug}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="vm-field">
                <label htmlFor="f-model" className="vm-label">
                  Modelo
                </label>
                <select
                  id="f-model"
                  className="vm-select"
                  value={modelFilter}
                  onChange={(e) => updateFilter("model", e.target.value)}
                >
                  <option value="">Todos los modelos</option>
                  {(metadata.models ?? [])
                    .filter((m) => (!brand || m.brand_slug === brand) && (!category || m.category_slug === category))
                    .map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div className="vm-field">
                  <label htmlFor="f-body-style" className="vm-label">
                    Carrocería
                  </label>
                  <select
                    id="f-body-style"
                    className="vm-select"
                    value={bodyStyle}
                    onChange={(e) => updateFilter("body_style", e.target.value)}
                  >
                    <option value="">Todas</option>
                    <option value="Coupé">Coupé</option>
                    <option value="Berlina">Berlina</option>
                    <option value="SUV">SUV</option>
                    <option value="Familiar">Familiar</option>
                    <option value="Cabrio">Cabrio</option>
                    <option value="Sport">Superbike / Sport</option>
                    <option value="Adventure">Adventure / Trail</option>
                  </select>
                </div>

                <div className="vm-field">
                  <label htmlFor="f-condition" className="vm-label">
                    Estado del vehículo
                  </label>
                  <select
                    id="f-condition"
                    className="vm-select"
                    value={vehicleCondition}
                    onChange={(e) => updateFilter("vehicle_condition", e.target.value)}
                  >
                    <option value="">Todos</option>
                    <option value="Reestreno">Reestreno</option>
                    <option value="Seminuevo">Seminuevo</option>
                  </select>
                </div>
              </div>

              <div className="vm-field">
                <label htmlFor="f-province" className="vm-label">
                  Ubicación (provincia o ciudad)
                </label>
                <input
                  id="f-province"
                  type="text"
                  className="vm-input"
                  placeholder="Ej. Madrid, Cáceres..."
                  value={province}
                  onChange={(e) => updateFilter("province", e.target.value)}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "10px" }}>
                <div className="vm-field">
                  <label htmlFor="f-origin-city" className="vm-label">
                    Desde ciudad
                  </label>
                  <select
                    id="f-origin-city"
                    className="vm-select"
                    value={originCity}
                    onChange={(e) => updateFilter("origin_city", e.target.value)}
                  >
                    <option value="">Sin origen</option>
                    {[
                      "Madrid",
                      "Barcelona",
                      "Cáceres",
                      "Valencia",
                      "Sevilla",
                      "Málaga",
                      "Bilbao",
                      "Zaragoza",
                    ].map((ct) => (
                      <option key={ct} value={ct}>
                        {`Origen: ${ct}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="vm-field">
                  <label htmlFor="f-distance-km" className="vm-label">
                    Distancia
                  </label>
                  <select
                    id="f-distance-km"
                    className="vm-select"
                    value={distanceKm}
                    onChange={(e) => updateFilter("distance_km", e.target.value)}
                  >
                    <option value="">Toda España</option>
                    <option value="50">50 km</option>
                    <option value="150">150 km</option>
                    <option value="320">320 km</option>
                    <option value="500">500 km</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div className="vm-field">
                  <label htmlFor="f-min-price" className="vm-label">
                    Precio mínimo (€)
                  </label>
                  <input
                    id="f-min-price"
                    type="number"
                    min={0}
                    step={1000}
                    className="vm-input vm-mono"
                    placeholder="0"
                    value={minPrice}
                    onChange={(e) => updateFilter("min_price", e.target.value)}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="f-max-price" className="vm-label">
                    Precio máximo (€)
                  </label>
                  <input
                    id="f-max-price"
                    type="number"
                    min={0}
                    step={1000}
                    className="vm-input vm-mono"
                    placeholder="Sin límite"
                    value={maxPrice}
                    onChange={(e) => updateFilter("max_price", e.target.value)}
                  />
                </div>
              </div>

              <div className="vm-field">
                <label htmlFor="f-max-monthly" className="vm-label">
                  Cuota máx. mensual (€/mes)
                </label>
                <input
                  id="f-max-monthly"
                  type="number"
                  min={0}
                  step={25}
                  className="vm-input vm-mono"
                  placeholder="Ej. 350"
                  value={maxMonthlyEur}
                  onChange={(e) => updateFilter("max_monthly_eur", e.target.value)}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div className="vm-field">
                  <label htmlFor="f-fuel" className="vm-label">
                    Combustible
                  </label>
                  <select
                    id="f-fuel"
                    className="vm-select"
                    value={fuelType}
                    onChange={(e) => updateFilter("fuel_type", e.target.value)}
                  >
                    <option value="">Cualquiera</option>
                    {catSchema.allowed_fuel_types.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="vm-field">
                  <label htmlFor="f-trans" className="vm-label">
                    Transmisión
                  </label>
                  <select
                    id="f-trans"
                    className="vm-select"
                    value={transmission}
                    onChange={(e) => updateFilter("transmission", e.target.value)}
                  >
                    <option value="">Cualquiera</option>
                    {catSchema.allowed_transmissions.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div className="vm-field">
                  <label htmlFor="f-min-year" className="vm-label">
                    Año desde
                  </label>
                  <input
                    id="f-min-year"
                    type="number"
                    min={1970}
                    max={2027}
                    className="vm-input vm-mono"
                    placeholder="Ej. 2022"
                    value={minYear}
                    onChange={(e) => updateFilter("min_year", e.target.value)}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="f-max-year" className="vm-label">
                    Año hasta
                  </label>
                  <input
                    id="f-max-year"
                    type="number"
                    min={1970}
                    max={2027}
                    className="vm-input vm-mono"
                    placeholder="2026"
                    value={maxYear}
                    onChange={(e) => updateFilter("max_year", e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div className="vm-field">
                  <label htmlFor="f-max-km" className="vm-label">
                    Kilometraje máx.
                  </label>
                  <input
                    id="f-max-km"
                    type="number"
                    min={0}
                    step={5000}
                    className="vm-input vm-mono"
                    placeholder="Ej. 50000"
                    value={maxMileage}
                    onChange={(e) => updateFilter("max_mileage", e.target.value)}
                  />
                </div>

                <div className="vm-field">
                  <label htmlFor="f-min-power" className="vm-label">
                    Potencia mín. (CV)
                  </label>
                  <input
                    id="f-min-power"
                    type="number"
                    min={0}
                    step={25}
                    className="vm-input vm-mono"
                    placeholder="Ej. 300"
                    value={minPower}
                    onChange={(e) => updateFilter("min_power", e.target.value)}
                  />
                </div>
              </div>

              <div className="vm-field">
                <label htmlFor="f-dgt-badge" className="vm-label">
                  Etiqueta medioambiental DGT
                </label>
                <select
                  id="f-dgt-badge"
                  className="vm-select"
                  value={environmentalBadge}
                  onChange={(e) => updateFilter("environmental_badge", e.target.value)}
                >
                  <option value="">Todas las etiquetas</option>
                  <option value="0">Distintivo CERO (0)</option>
                  <option value="ECO">Distintivo ECO</option>
                  <option value="C">Distintivo C</option>
                  <option value="B">Distintivo B</option>
                </select>
              </div>

              <div className="vm-field">
                <label htmlFor="f-equipment" className="vm-label">
                  Equipamiento destacado
                </label>
                <input
                  id="f-equipment"
                  type="text"
                  className="vm-input"
                  placeholder="Ej. techo panorámico, frenos cerámicos..."
                  value={equipment}
                  onChange={(e) => updateFilter("equipment", e.target.value)}
                />
              </div>

              {filterableDynamicAttrs.map((attr) =>
                attr.field_type === "select" ? (
                  <div key={attr.id} className="vm-field">
                    <label htmlFor={`f-attr-${attr.key}`} className="vm-label">
                      {attr.label}
                    </label>
                    <select
                      id={`f-attr-${attr.key}`}
                      className="vm-select"
                      value={searchParams.get(`attr_${attr.key}`) ?? ""}
                      onChange={(e) => updateFilter(`attr_${attr.key}`, e.target.value)}
                    >
                      <option value="">Todos</option>
                      {attr.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null
              )}
            </div>

            <div
              style={{
                marginTop: "14px",
                paddingTop: "12px",
                borderTop: "1px solid var(--vm-border-subtle)",
                display: "grid",
                gap: "10px",
              }}
            >
              {catSchema.show_sold_in_catalog && (
                <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={includeSold}
                    onChange={(e) => updateFilter("include_sold", e.target.checked ? "1" : "")}
                  />
                  <span style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                    Mostrar también unidades recientemente vendidas
                  </span>
                </label>
              )}

              {user && isFeatureEnabled("saved_search_alerts") && (
                <div style={{ display: "grid", gap: "8px" }}>
                  <input
                    type="text"
                    aria-label="Nombre para guardar esta alerta de búsqueda"
                    placeholder="Nombre de alerta (ej. Coupé Madrid)..."
                    className="vm-input"
                    style={{ minHeight: "38px" }}
                    value={alertName}
                    onChange={(e) => setAlertName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    onClick={async () => {
                      const dyn: Record<string, string> = {};
                      filterableDynamicAttrs.forEach((a) => {
                        const v = searchParams.get(`attr_${a.key}`);
                        if (v) dyn[a.key] = v;
                      });
                      await apiRequest("/api/v1/alerts/saved-searches/", {
                        method: "POST",
                        body: {
                          name: alertName.trim() || "Alerta personalizada",
                          category_slug: category,
                          brand_slug: brand,
                          query_text: q,
                          fuel_type: fuelType,
                          transmission,
                          province,
                          min_price: minPrice ? Number(minPrice) : null,
                          max_price: maxPrice ? Number(maxPrice) : null,
                          min_year: minYear ? Number(minYear) : null,
                          max_mileage: maxMileage ? Number(maxMileage) : null,
                          dynamic_filters: dyn,
                          frequency: "instant",
                        },
                      });
                      setAlertName("");
                      setAlertSavedMsg("Alerta guardada. Recibirás notificaciones ante nuevas unidades.");
                    }}
                  >
                    Guardar búsqueda
                  </button>
                </div>
              )}
            </div>
            {alertSavedMsg && (
              <div role="status" className="vm-alert vm-alert-success" style={{ marginTop: "12px" }}>
                {alertSavedMsg}
              </div>
            )}
          </section>
        )}

        <div>
          {loading ? (
            <div className="vm-panel" role="status">
              Cargando catálogo verificado...
            </div>
          ) : data && data.results.length > 0 ? (
            <>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "var(--vm-space-4)",
                }}
              >
                <h2 style={{ fontSize: "1.125rem", margin: 0 }}>Vehículos encontrados</h2>
                <span className="vm-mono" style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
                  Mostrando {data.results.length} de {data.count}
                </span>
              </div>
              <div className="vm-vehicle-grid">
                {data.results.map((vehicle) => (
                  <VehicleCard
                    key={vehicle.public_id}
                    vehicle={vehicle}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))}
              </div>

              {data.total_pages > 1 && (
                <nav
                  aria-label="Paginación de resultados"
                  style={{
                    marginTop: "var(--vm-space-6)",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    disabled={page <= 1}
                    onClick={() => updateFilter("page", String(page - 1))}
                  >
                    Anterior
                  </button>
                  <span className="vm-mono" style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
                    Página {data.current_page} de {data.total_pages}
                  </span>
                  <button
                    type="button"
                    className="vm-btn vm-btn-secondary vm-btn-sm"
                    disabled={page >= data.total_pages}
                    onClick={() => updateFilter("page", String(page + 1))}
                  >
                    Siguiente
                  </button>
                </nav>
              )}
            </>
          ) : (
            <div className="vm-panel" style={{ textAlign: "center", paddingBlock: "var(--vm-space-7)" }}>
              <h2 style={{ marginTop: 0 }}>
                {uiLabel("empty_catalog_title", "No hay vehículos que coincidan con estos criterios")}
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginInline: "auto" }}>
                Pruebe a ampliar el rango de precios, seleccionar otra provincia o restablecer los filtros activos.
              </p>
              <button type="button" onClick={resetAllFilters} className="vm-btn vm-btn-primary">
                {uiLabel("empty_catalog_action", "Restablecer filtros")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
