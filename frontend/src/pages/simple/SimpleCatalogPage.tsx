import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { apiRequest } from "../../api/client";
import { Pagination } from "../../components/Pagination";
import { SimpleVehicleCard } from "../../components/SimpleVehicleCard";
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";
import type { VehicleListing } from "../../types/domain";

interface ListingsResponse {
  count?: number;
  total_pages?: number;
  results?: VehicleListing[];
}

const FILTER_KEYS = ["category", "brand", "fuel_type", "min_price", "max_price", "min_year"];

export const SimpleCatalogPage: React.FC = () => {
  const { config } = usePlatform();
  const { user, hasPerm } = useAuth();
  const isStaff = Boolean(user && (user.role_slug === "admin" || hasPerm("moderation.review_listings")));
  const [searchParams, setSearchParams] = useSearchParams();
  const [queryInput, setQueryInput] = useState(searchParams.get("q") ?? "");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [items, setItems] = useState<VehicleListing[]>([]);
  const [count, setCount] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({
    category: searchParams.get("category") ?? "",
    brand: searchParams.get("brand") ?? "",
    fuel_type: searchParams.get("fuel_type") ?? "",
    min_price: searchParams.get("min_price") ?? "",
    max_price: searchParams.get("max_price") ?? "",
    min_year: searchParams.get("min_year") ?? "",
  });

  const activeFilterCount = FILTER_KEYS.filter((key) => Boolean(searchParams.get(key))).length;
  const sort = searchParams.get("sort") ?? "-published_at";
  const paramsKey = searchParams.toString();

  useEffect(() => {
    document.title = "Catálogo — " + (config.sections.visual_identity.brand_name || "VÉRTICE Motors");
  }, [config.sections.visual_identity.brand_name]);

  useEffect(() => {
    const current = new URLSearchParams(paramsKey);
    setQueryInput(current.get("q") ?? "");
    setDraft({
      category: current.get("category") ?? "",
      brand: current.get("brand") ?? "",
      fuel_type: current.get("fuel_type") ?? "",
      min_price: current.get("min_price") ?? "",
      max_price: current.get("max_price") ?? "",
      min_year: current.get("min_year") ?? "",
    });
  }, [paramsKey]);

  useEffect(() => {
    const requestParams = new URLSearchParams(paramsKey);
    requestParams.set("page_size", "24");
    requestParams.set("page", String(page));
    let active = true;
    setLoading(true);
    setError("");
    apiRequest<ListingsResponse>("/api/v1/catalog/listings/?" + requestParams.toString())
      .then((data) => {
        if (!active) return;
        const rows = Array.isArray(data.results) ? data.results : [];
        const total = typeof data.count === "number" ? data.count : rows.length;
        setItems(rows);
        setCount(total);
        setPages(Math.max(1, Number(data.total_pages ?? Math.ceil(total / 24))));
      })
      .catch(() => {
        if (!active) return;
        setError("No se pudo cargar el catálogo. Inténtalo de nuevo.");
        if (page === 1) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [paramsKey, page]);

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    document.querySelector(".vm-simple-catalog")?.scrollIntoView({ block: "start" });
  };

  const updateParams = (changes: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => {
      if (value.trim()) next.set(key, value.trim());
      else next.delete(key);
    });
    next.delete("page");
    setPage(1);
    setSearchParams(next);
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    updateParams({ q: queryInput });
  };

  const applyFilters = (event: React.FormEvent) => {
    event.preventDefault();
    updateParams(draft);
    setFiltersOpen(false);
  };

  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    FILTER_KEYS.forEach((key) => next.delete(key));
    next.delete("page");
    setPage(1);
    setSearchParams(next);
  };

  const sortOptions = useMemo(
    () => [
      { value: "-published_at", label: "Más recientes" },
      { value: "price_asc", label: "Precio: menor a mayor" },
      { value: "price_desc", label: "Precio: mayor a menor" },
      { value: "mileage_asc", label: "Menor kilometraje" },
      { value: "year_desc", label: "Año más reciente" },
    ],
    []
  );

  return (
    <div className="vm-container vm-simple-section vm-simple-catalog">
      <div className="vm-simple-catalog-head">
        <div>
          <h1 className="vm-simple-page-title">Catálogo</h1>
          <p className="vm-simple-section-subtitle">
            {loading && page === 1
              ? "Cargando vehículos..."
              : count === 1
                ? "1 vehículo disponible"
                : count + " vehículos disponibles"}
          </p>
        </div>
        {isStaff && (
          <Link to="/mi-cuenta" className="vm-btn vm-btn-secondary vm-btn-sm">
            Publicar vehículo
          </Link>
        )}
      </div>

      <div className="vm-simple-toolbar">
        <form onSubmit={submitSearch} className="vm-simple-toolbar-search" role="search">
          <label htmlFor="simple-catalog-search" className="sr-only">
            Buscar vehículo
          </label>
          <input
            id="simple-catalog-search"
            className="vm-input"
            type="search"
            placeholder="Marca, modelo o ciudad"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
          />
          <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
            <Search size={16} aria-hidden="true" />
            <span>Buscar</span>
          </button>
        </form>

        <button
          type="button"
          className={"vm-btn vm-btn-secondary vm-btn-sm" + (filtersOpen ? " is-active" : "")}
          aria-expanded={filtersOpen}
          aria-controls="simple-catalog-filters"
          onClick={() => setFiltersOpen((value) => !value)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>Filtros</span>
          {activeFilterCount > 0 && <span className="vm-simple-filter-count">{activeFilterCount}</span>}
        </button>

        <label className="vm-simple-sort">
          <span className="sr-only">Ordenar</span>
          <select
            className="vm-select"
            value={sort}
            onChange={(event) => updateParams({ sort: event.target.value })}
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {filtersOpen && (
        <form id="simple-catalog-filters" className="vm-simple-filter-panel" onSubmit={applyFilters}>
          <div>
            <label htmlFor="simple-filter-category">Categoría</label>
            <input
              id="simple-filter-category"
              className="vm-input"
              placeholder="Ej. Coches, Motos..."
              value={draft.category}
              onChange={(event) => setDraft({ ...draft, category: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="simple-filter-brand">Marca</label>
            <input
              id="simple-filter-brand"
              className="vm-input"
              placeholder="Ej. Porsche, BMW, Yamaha..."
              value={draft.brand}
              onChange={(event) => setDraft({ ...draft, brand: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="simple-filter-fuel">Combustible</label>
            <input
              id="simple-filter-fuel"
              className="vm-input"
              placeholder="Ej. Gasolina, Diésel, Híbrido..."
              value={draft.fuel_type}
              onChange={(event) => setDraft({ ...draft, fuel_type: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="simple-filter-min-price">Precio mínimo (€)</label>
            <input
              id="simple-filter-min-price"
              className="vm-input"
              type="number"
              min="0"
              step="500"
              placeholder="Desde"
              value={draft.min_price}
              onChange={(event) => setDraft({ ...draft, min_price: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="simple-filter-max-price">Precio máximo (€)</label>
            <input
              id="simple-filter-max-price"
              className="vm-input"
              type="number"
              min="0"
              step="500"
              placeholder="Hasta"
              value={draft.max_price}
              onChange={(event) => setDraft({ ...draft, max_price: event.target.value })}
            />
          </div>

          <div>
            <label htmlFor="simple-filter-min-year">Año mínimo</label>
            <input
              id="simple-filter-min-year"
              className="vm-input"
              type="number"
              min="1950"
              max="2028"
              placeholder="Ej. 2020"
              value={draft.min_year}
              onChange={(event) => setDraft({ ...draft, min_year: event.target.value })}
            />
          </div>

          <div className="vm-simple-filter-actions">
            <button type="submit" className="vm-btn vm-btn-primary vm-btn-sm">
              Aplicar filtros
            </button>
            <button type="button" className="vm-btn vm-btn-ghost vm-btn-sm" onClick={clearFilters}>
              <X size={14} aria-hidden="true" />
              <span>Limpiar</span>
            </button>
          </div>
        </form>
      )}

      {error && (
        <div role="alert" className="vm-alert vm-alert-error">
          {error}
        </div>
      )}

      <h2 className="vm-simple-section-title" style={{ marginTop: 4 }}>
        Vehículos disponibles
      </h2>

      {!loading && items.length === 0 ? (
        <div className="vm-simple-empty">
          No hay vehículos que coincidan con los filtros.
          {activeFilterCount > 0 && (
            <button type="button" className="vm-btn vm-btn-secondary vm-btn-sm" onClick={clearFilters}>
              Quitar filtros
            </button>
          )}
        </div>
      ) : (
        <div className={"vm-simple-grid" + (loading ? " is-loading" : "")} aria-busy={loading}>
          {items.map((vehicle) => (
            <SimpleVehicleCard key={vehicle.public_id} vehicle={vehicle} />
          ))}
        </div>
      )}

      <Pagination page={page} pages={pages} count={count} noun="vehículos" onChange={handlePageChange} />
    </div>
  );
};
