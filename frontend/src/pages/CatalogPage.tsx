import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import type { PaginatedResponse, VehicleListing } from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";

export const CatalogPage: React.FC = () => {
  const { config, metadata, uiLabel } = usePlatform();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [data, setData] = useState<PaginatedResponse<VehicleListing> | null>(null);
  const [loading, setLoading] = useState(true);
  const [filtersExpanded, setFiltersExpanded] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 900
  );

  const category = searchParams.get("category") ?? "";
  const brand = searchParams.get("brand") ?? "";
  const modelFilter = searchParams.get("model") ?? "";
  const q = searchParams.get("q") ?? "";
  const fuelType = searchParams.get("fuel_type") ?? "";
  const transmission = searchParams.get("transmission") ?? "";
  const maxPrice = searchParams.get("max_price") ?? "";
  const minYear = searchParams.get("min_year") ?? "";
  const maxMileage = searchParams.get("max_mileage") ?? "";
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

  const filterableDynamicAttrs = (metadata.dynamicAttributes ?? []).filter(
    (attr) => attr.is_filterable && (!category || attr.category_slug === category)
  );

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const qs = searchParams.toString();
      const url = qs ? `/api/v1/catalog/listings/?${qs}` : "/api/v1/catalog/listings/";
      const res = await apiRequest<PaginatedResponse<VehicleListing>>(url);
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
      next.delete("brand");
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
  const availableModels = (metadata.models ?? []).filter(
    (m) => (!brand || m.brand_slug === brand) && (!category || m.category_slug === category)
  );
  const hasActiveFilters = Array.from(searchParams.keys()).some((k) => k !== "sort" && k !== "page");

  return (
    <div className="vm-container" style={{ padding: "var(--vm-space-8) 0 var(--vm-space-12)" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "16px",
          marginBottom: "22px",
        }}
      >
        <div>
          {catalogTitle && (
            <h1 style={{ margin: 0, fontSize: "clamp(1.65rem, 3vw, 2.35rem)" }}>{catalogTitle}</h1>
          )}
          {catalogSubtitle && (
            <p style={{ margin: "6px 0 0", color: "var(--vm-text-secondary)" }}>{catalogSubtitle}</p>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
          <button
            type="button"
            className="vm-btn vm-btn-secondary"
            aria-expanded={filtersExpanded}
            onClick={() => setFiltersExpanded((v) => !v)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>{filtersExpanded ? "Ocultar filtros" : "Mostrar filtros"}</span>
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

      {filtersExpanded && (
        <section
          aria-label="Filtros del catálogo"
          className="vm-card"
          style={{
            padding: "18px",
            marginBottom: "24px",
            display: "grid",
            gap: "14px",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
              gap: "12px",
            }}
          >
            <div>
              <label htmlFor="flt-q" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}>
                Búsqueda
              </label>
              <input
                id="flt-q"
                type="search"
                className="vm-input"
                placeholder="Marca, modelo, ciudad..."
                value={q}
                onChange={(e) => updateFilter("q", e.target.value)}
              />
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
                {metadata.brands.map((b) => (
                  <option key={b.slug} value={b.slug}>
                    {b.name}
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
                value={maxPrice}
                onChange={(e) => updateFilter("max_price", e.target.value)}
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
                value={minYear}
                onChange={(e) => updateFilter("min_year", e.target.value)}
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
                value={maxMileage}
                onChange={(e) => updateFilter("max_mileage", e.target.value)}
              />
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

          {hasActiveFilters && (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="vm-btn vm-btn-ghost" onClick={resetAllFilters}>
                <RotateCcw size={15} aria-hidden="true" />
                <span>Restablecer filtros</span>
              </button>
            </div>
          )}
        </section>
      )}

      <div
        style={{
          marginBottom: "16px",
          fontSize: "0.86rem",
          color: "var(--vm-text-secondary)",
        }}
      >
        {loading
          ? "Cargando inventario..."
          : `${data?.count ?? data?.results?.length ?? 0} vehículos disponibles`}
      </div>

      {loading ? (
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
          <div className="vm-catalog-grid">
            {data.results.map((vehicle) => (
              <VehicleCard
                key={vehicle.public_id}
                vehicle={vehicle}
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
