import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Gauge,
  Lock,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Zap,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { VehicleCard } from "../components/VehicleCard";
import type {
  CatalogPulseResponse,
  FaqItem,
  HomeCuratedResponse,
  PaginatedResponse,
  VehicleListing,
} from "../types/domain";

export const HomePage: React.FC = () => {
  const { config, metadata, isFeatureEnabled, formatPrice, uiLabel } = usePlatform();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [curated, setCurated] = useState<HomeCuratedResponse | null>(null);
  const [fallbackFeatured, setFallbackFeatured] = useState<VehicleListing[]>([]);
  const [pulse, setPulse] = useState<CatalogPulseResponse | null>(null);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Buscador rápido integrado en el Hero Cinematográfico
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [bodyStyle, setBodyStyle] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  const home = config.sections.homepage;
  const vis = config.sections.visual_identity;

  useEffect(() => {
    document.title = vis.brand_name
      ? `${vis.brand_name} — ${vis.brand_tagline}`
      : "VÉRTICE Motors — Ingeniería Automovilística de Alta Gama";
  }, [vis.brand_name, vis.brand_tagline]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [curatedRes, featRes, faqRes, pulseRes] = await Promise.all([
          apiRequest<HomeCuratedResponse>("/api/v1/catalog/home-curated/").catch(() => null),
          apiRequest<PaginatedResponse<VehicleListing>>("/api/v1/catalog/listings/?featured=1").catch(
            () => ({
              results: [],
              count: 0,
              total_pages: 1,
              current_page: 1,
              page_size: 12,
              next: null,
              previous: null,
            })
          ),
          apiRequest<{ results: FaqItem[] }>("/api/v1/cms/faqs/").catch(() => ({ results: [] })),
          apiRequest<CatalogPulseResponse>("/api/v1/catalog/pulse/").catch(() => null),
        ]);
        if (!active) return;
        if (curatedRes && Array.isArray(curatedRes.featured_vehicles)) {
          setCurated(curatedRes);
        }
        setFallbackFeatured((featRes.results || []).slice(0, 6));
        setFaqs(faqRes.results || []);
        setPulse(pulseRes);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleFavorite = async (publicId: string) => {
    if (!user) {
      navigate("/acceso");
      return;
    }
    try {
      const resp = await apiRequest<{ favorited: boolean }>("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: publicId },
      });
      setFallbackFeatured((prev) =>
        prev.map((v) => (v.public_id === publicId ? { ...v, is_favorited: resp.favorited } : v))
      );
      setCurated((prev) => {
        if (!prev) return prev;
        const patchList = (arr: VehicleListing[]) =>
          arr.map((v) => (v.public_id === publicId ? { ...v, is_favorited: resp.favorited } : v));
        return {
          ...prev,
          featured_vehicles: patchList(prev.featured_vehicles),
          latest_arrivals: patchList(prev.latest_arrivals),
          exclusive_opportunities: patchList(prev.exclusive_opportunities),
          sports_vehicles: patchList(prev.sports_vehicles),
          premium_suvs: patchList(prev.premium_suvs),
          executive_sedans: patchList(prev.executive_sedans),
          hybrid_electric_vehicles: patchList(prev.hybrid_electric_vehicles),
          editorial_selection: prev.editorial_selection
            ? {
                ...prev.editorial_selection,
                vehicle:
                  prev.editorial_selection.vehicle.public_id === publicId
                    ? { ...prev.editorial_selection.vehicle, is_favorited: resp.favorited }
                    : prev.editorial_selection.vehicle,
              }
            : null,
        };
      });
    } catch {
      // Silenciado si sesión caducó
    }
  };

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    if (brand) params.set("brand", brand);
    if (bodyStyle) params.set("body_style", bodyStyle);
    if (maxPrice) params.set("max_price", maxPrice);
    navigate(`/catalogo?${params.toString()}`);
  };

  const featuredVehicles =
    curated?.featured_vehicles && curated.featured_vehicles.length > 0
      ? curated.featured_vehicles
      : fallbackFeatured;
  const latestArrivals = curated?.latest_arrivals ?? [];
  const exclusiveOpps = curated?.exclusive_opportunities ?? [];
  const sportsVehicles = curated?.sports_vehicles ?? [];
  const premiumSuvs = curated?.premium_suvs ?? [];
  const executiveSedans = curated?.executive_sedans ?? [];
  const hybridEvVehicles = curated?.hybrid_electric_vehicles ?? [];
  const topBrands =
    curated?.most_searched_brands && curated.most_searched_brands.length > 0
      ? curated.most_searched_brands
      : metadata.brands.slice(0, 6).map((b) => ({
          slug: b.slug,
          name: b.name,
          country_origin: b.country_origin,
          published_count: 1,
          min_price_eur: 0,
        }));
  const editorialSpotlight = curated?.editorial_selection ?? null;

  const totalPublished = curated?.summary.published_total ?? pulse?.published_total ?? featuredVehicles.length;
  const totalEcoZero = curated?.summary.dgt_eco_zero_count ?? pulse?.dgt_eco_zero_count ?? 0;
  const minMonthly = curated?.summary.min_monthly_from_eur ?? pulse?.min_monthly_from_eur ?? 0;
  const publishTarget = user ? "/mi-cuenta?tab=publicar" : "/acceso";

  return (
    <div>
      {/* HERO CINEMATOGRÁFICO BLACK EMERALD LUXURY */}
      <section
        aria-label="Presentación principal VÉRTICE Motors"
        style={{
          position: "relative",
          overflow: "hidden",
          background:
            "radial-gradient(ellipse 75% 60% at 72% 32%, rgba(23, 97, 62, 0.24), transparent 65%), linear-gradient(180deg, #050706 0%, #071C15 58%, #050706 100%)",
          borderBottom: "1px solid var(--vm-border-subtle)",
          paddingBlock: "clamp(2.75rem, 6vw, 5.25rem)",
        }}
      >
        <div className="vm-container">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "var(--vm-space-7)",
              alignItems: "center",
            }}
          >
            <div>
              <h1
                style={{
                  fontSize: "clamp(2.2rem, 4.4vw, 3.65rem)",
                  marginBottom: "var(--vm-space-4)",
                  maxWidth: "17ch",
                  letterSpacing: "-0.03em",
                }}
              >
                {home.hero_title}
              </h1>
              <p
                style={{
                  fontSize: "1.075rem",
                  color: "var(--vm-text-secondary)",
                  maxWidth: "56ch",
                  marginBottom: "var(--vm-space-5)",
                }}
              >
                {home.hero_subtitle}
              </p>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  marginBottom: "var(--vm-space-6)",
                }}
              >
                <Link to={home.hero_primary_cta_href || "/catalogo"} className="vm-btn vm-btn-primary">
                  {home.hero_primary_cta_label || uiLabel("cta_explore", "Explorar catálogo")}
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                {isFeatureEnabled("user_listing_publication") && (
                  <Link to={publishTarget} className="vm-btn vm-btn-secondary">
                    {home.hero_secondary_cta_label || "Publicar vehículo"}
                  </Link>
                )}
              </div>

              {/* Indicadores reales verificados en servidor */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: "16px",
                  paddingTop: "18px",
                  borderTop: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div>
                  <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--vm-text-primary)" }}>
                    {`${totalPublished} unidades activas`}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-muted)" }}>
                    Inventario verificado
                  </div>
                </div>
                <div>
                  <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}>
                    {totalEcoZero}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-muted)" }}>
                    Distintivo DGT 0 / ECO
                  </div>
                </div>
                <div>
                  <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--vm-text-primary)" }}>
                    {minMonthly ? `${formatPrice(minMonthly)}/mes` : "A medida"}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--vm-text-muted)" }}>
                    Cuota desde referencia
                  </div>
                </div>
              </div>
            </div>

            {/* Escena fotográfica protagonista con iluminación esmeralda sutil */}
            <div style={{ position: "relative" }}>
              <div
                style={{
                  borderRadius: "var(--vm-radius-xl)",
                  overflow: "hidden",
                  border: "1px solid rgba(53, 200, 121, 0.3)",
                  boxShadow: "var(--vm-shadow-elevated)",
                  aspectRatio: "16 / 10",
                  backgroundColor: "#050706",
                  position: "relative",
                }}
              >
                <img
                  src={home.hero_image_url || "/media/vehicles/porsche-911-gt.jpg"}
                  alt="Automóvil gran turismo seleccionado en estudio oscuro VÉRTICE Motors"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "linear-gradient(180deg, rgba(5,7,6,0.12) 0%, rgba(5,7,6,0.15) 55%, rgba(5,7,6,0.86) 100%)",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: "20px",
                    right: "20px",
                    bottom: "18px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-end",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.72rem", letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--vm-brand-accent)", fontWeight: 700 }}>
                      Trazabilidad documental y fiscal
                    </div>
                    <div style={{ fontSize: "0.95rem", fontWeight: 600, color: "#EDF3EF" }}>
                      Precio llave en mano calculado según su Comunidad Autónoma
                    </div>
                  </div>
                  <Link
                    to="/comparar"
                    className="vm-badge vm-badge-accent"
                    style={{ padding: "6px 12px" }}
                  >
                    Comparador multicriterio
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* BUSCADOR INTEGRADO EN EL HERO */}
          {home.show_quick_search && isFeatureEnabled("advanced_search") && (
            <form
              onSubmit={handleQuickSearch}
              aria-label="Buscador rápido de vehículos"
              style={{
                marginTop: "var(--vm-space-6)",
                background:
                  "linear-gradient(165deg, rgba(16, 61, 43, 0.34) 0%, rgba(9, 13, 10, 0.96) 60%, #050706 100%)",
                border: "1px solid rgba(53, 200, 121, 0.28)",
                borderRadius: "var(--vm-radius-xl)",
                padding: "var(--vm-space-5)",
                boxShadow: "var(--vm-shadow-card)",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                gap: "var(--vm-space-3)",
                alignItems: "end",
              }}
            >
              <div>
                <label htmlFor="qs-category" className="vm-label">
                  Categoría
                </label>
                <select
                  id="qs-category"
                  className="vm-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">Coches y motos</option>
                  {metadata.categories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="qs-brand" className="vm-label">
                  Marca
                </label>
                <select
                  id="qs-brand"
                  className="vm-select"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                >
                  <option value="">Todas las marcas</option>
                  {metadata.brands.map((b) => (
                    <option key={b.slug} value={b.slug}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="qs-body" className="vm-label">
                  Carrocería
                </label>
                <select
                  id="qs-body"
                  className="vm-select"
                  value={bodyStyle}
                  onChange={(e) => setBodyStyle(e.target.value)}
                >
                  <option value="">Todas las carrocerías</option>
                  <option value="Coupé">Coupé / Deportivo</option>
                  <option value="Berlina">Berlina ejecutiva</option>
                  <option value="SUV">SUV</option>
                  <option value="Familiar">Familiar / Shooting Brake</option>
                  <option value="Cabrio">Cabrio</option>
                </select>
              </div>

              <div>
                <label htmlFor="qs-price" className="vm-label">
                  Precio máximo
                </label>
                <select
                  id="qs-price"
                  className="vm-select"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                >
                  <option value="">Sin límite</option>
                  <option value="35000">Hasta 35.000 €</option>
                  <option value="75000">Hasta 75.000 €</option>
                  <option value="125000">Hasta 125.000 €</option>
                  <option value="180000">Hasta 180.000 €</option>
                </select>
              </div>

              <div>
                <label htmlFor="qs-query" className="vm-label">
                  Modelo, versión o ciudad
                </label>
                <input
                  id="qs-query"
                  type="search"
                  className="vm-input"
                  placeholder={uiLabel("search_placeholder", "Ej. 911 GTS, Taycan, Madrid")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>

              <button type="submit" className="vm-btn vm-btn-primary" style={{ width: "100%" }}>
                <Search size={17} aria-hidden="true" />
                Buscar vehículos
              </button>
            </form>
          )}
        </div>
      </section>

      {/* SECCIÓN 1: VEHÍCULOS DESTACADOS */}
      <section className="vm-section-obsidian" aria-labelledby="sec-featured">
        <div className="vm-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "var(--vm-space-5)" }}>
            <div>
              <h2 id="sec-featured" style={{ fontSize: "clamp(1.6rem, 2.8vw, 2.2rem)", marginBottom: "6px" }}>
                Vehículos destacados
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Unidades seleccionadas por estado mecánico, configuración de fábrica y documentación al día.
              </p>
            </div>
            <Link to="/catalogo?featured=1" className="vm-btn vm-btn-secondary">
              Ver selección completa
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="vm-grid-cards">
              {[1, 2, 3].map((n) => (
                <div key={n} className="vm-skeleton" style={{ height: "410px" }} />
              ))}
            </div>
          ) : featuredVehicles.length > 0 ? (
            <div className="vm-grid-cards">
              {featuredVehicles.slice(0, 6).map((v) => (
                <VehicleCard key={v.public_id} vehicle={v} onToggleFavorite={handleToggleFavorite} />
              ))}
            </div>
          ) : (
            <p style={{ color: "var(--vm-text-secondary)" }}>Catálogo actualizándose en tiempo real.</p>
          )}
        </div>
      </section>

      {/* SECCIÓN 2: ÚLTIMAS INCORPORACIONES */}
      <section className="vm-section-forest" aria-labelledby="sec-latest">
        <div className="vm-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "var(--vm-space-5)" }}>
            <div>
              <h2 id="sec-latest" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
                Últimas incorporaciones
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Entradas recientes aprobadas por moderación con ficha técnica completa.
              </p>
            </div>
            <Link to="/catalogo?sort=-published_at" className="vm-btn vm-btn-secondary">
              Explorar novedades
            </Link>
          </div>
          <div className="vm-grid-cards">
            {latestArrivals.slice(0, 3).map((v) => (
              <VehicleCard key={`lat-${v.public_id}`} vehicle={v} onToggleFavorite={handleToggleFavorite} />
            ))}
          </div>
        </div>
      </section>

      {/* SECCIÓN 3: OPORTUNIDADES EXCLUSIVAS */}
      <section className="vm-section-obsidian" aria-labelledby="sec-opportunities">
        <div className="vm-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "var(--vm-space-5)" }}>
            <div>
              <h2 id="sec-opportunities" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
                Oportunidades exclusivas
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Oportunidades con rebaja reciente auditada en servidor y kilometraje extraordinariamente contenido.
              </p>
            </div>
            <Link to="/catalogo?sort=price_asc" className="vm-btn vm-btn-secondary">
              <TrendingDown size={16} aria-hidden="true" />
              Ordenar por precio
            </Link>
          </div>
          {pulse?.price_drop_highlights && pulse.price_drop_highlights.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: "12px",
                marginBottom: exclusiveOpps.length > 0 ? "var(--vm-space-4)" : 0,
              }}
            >
              {pulse.price_drop_highlights.map((drop) => (
                <Link
                  key={drop.slug}
                  to={`/vehiculo/${drop.slug}`}
                  className="vm-subsurface"
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>{drop.title}</div>
                    <div className="vm-mono" style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                      {formatPrice(drop.new_price_eur)}
                    </div>
                  </div>
                  <span className="vm-badge vm-badge-accent">-{formatPrice(drop.drop_eur)}</span>
                </Link>
              ))}
            </div>
          )}
          {exclusiveOpps.length > 0 && (
            <div className="vm-grid-cards">
              {exclusiveOpps.slice(0, 3).map((v) => (
                <VehicleCard key={`opp-${v.public_id}`} vehicle={v} onToggleFavorite={handleToggleFavorite} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECCIÓN 4: MARCAS MÁS BUSCADAS */}
      <section className="vm-section-forest" aria-labelledby="sec-brands">
        <div className="vm-container">
          <div style={{ marginBottom: "var(--vm-space-5)" }}>
            <h2 id="sec-brands" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
              Marcas más buscadas
            </h2>
            <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
              Acceso directo a fabricantes con unidades activas y especificaciones auditadas en España.
            </p>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
              gap: "var(--vm-space-4)",
            }}
          >
            {topBrands.map((b) => (
              <Link
                key={b.slug}
                to={`/catalogo?brand=${b.slug}`}
                style={{
                  background: "linear-gradient(160deg, #090D0A 0%, #050706 100%)",
                  border: "1px solid var(--vm-border-strong)",
                  borderRadius: "var(--vm-radius-lg)",
                  padding: "20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontFamily: "var(--vm-font-display)", fontSize: "1.125rem", fontWeight: 700, color: "var(--vm-text-primary)" }}>
                    {b.name}
                  </span>
                  <span className="vm-badge vm-badge-accent">{b.published_count} disp.</span>
                </div>
                <span style={{ fontSize: "0.8rem", color: "var(--vm-text-muted)" }}>{b.country_origin}</span>
                {b.min_price_eur > 0 && (
                  <span className="vm-mono" style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)", marginTop: "4px" }}>
                    Desde {formatPrice(b.min_price_eur)}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECCIÓN 5: VEHÍCULOS DEPORTIVOS */}
      <section className="vm-section-obsidian" aria-labelledby="sec-sports">
        <div className="vm-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "var(--vm-space-5)" }}>
            <div>
              <h2 id="sec-sports" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
                Vehículos deportivos
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Coupés gran turismo y superbikes con relación peso-potencia de referencia.
              </p>
            </div>
            <Link to="/catalogo?body_style=Coup%C3%A9" className="vm-btn vm-btn-secondary">
              <Gauge size={16} aria-hidden="true" />
              Ver deportivos
            </Link>
          </div>
          <div className="vm-grid-cards">
            {sportsVehicles.slice(0, 3).map((v) => (
              <VehicleCard key={`sport-${v.public_id}`} vehicle={v} onToggleFavorite={handleToggleFavorite} />
            ))}
          </div>
        </div>
      </section>

      {/* SECCIÓN 6: SUV PREMIUM */}
      <section className="vm-section-forest" aria-labelledby="sec-suvs">
        <div className="vm-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "var(--vm-space-5)" }}>
            <div>
              <h2 id="sec-suvs" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
                SUV premium
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Capacidad familiar y representación ejecutiva con chasis neumático y etiqueta ambiental favorable.
              </p>
            </div>
            <Link to="/catalogo?body_style=SUV" className="vm-btn vm-btn-secondary">
              Explorar SUV
            </Link>
          </div>
          {premiumSuvs.length > 0 && (
            <div className="vm-grid-cards">
              {premiumSuvs.slice(0, 3).map((v) => (
                <VehicleCard key={`suv-${v.public_id}`} vehicle={v} onToggleFavorite={handleToggleFavorite} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECCIÓN 7: BERLINAS */}
      <section className="vm-section-obsidian" aria-labelledby="sec-sedans">
        <div className="vm-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "var(--vm-space-5)" }}>
            <div>
              <h2 id="sec-sedans" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
                Berlinas
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Siluetas aerodinámicas de representación concebidas para largos desplazamientos en absoluto silencio.
              </p>
            </div>
            <Link to="/catalogo?body_style=Berlina" className="vm-btn vm-btn-secondary">
              Explorar berlinas
            </Link>
          </div>
          {executiveSedans.length > 0 && (
            <div className="vm-grid-cards">
              {executiveSedans.slice(0, 3).map((v) => (
                <VehicleCard key={`sed-${v.public_id}`} vehicle={v} onToggleFavorite={handleToggleFavorite} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECCIÓN 8: VEHÍCULOS HÍBRIDOS Y ELÉCTRICOS */}
      <section className="vm-section-forest" aria-labelledby="sec-electrified">
        <div className="vm-container">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "var(--vm-space-5)" }}>
            <div>
              <h2 id="sec-electrified" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
                Vehículos híbridos y eléctricos
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Arquitecturas de 800V e híbridos enchufables pensados para circular libre por ciudad con etiqueta DGT CERO y ECO.
              </p>
            </div>
            <Link to="/catalogo?environmental_badge=0" className="vm-btn vm-btn-secondary">
              <Zap size={16} aria-hidden="true" />
              Ver etiqueta CERO y ECO
            </Link>
          </div>
          {hybridEvVehicles.length > 0 && (
            <div className="vm-grid-cards">
              {hybridEvVehicles.slice(0, 3).map((v) => (
                <VehicleCard key={`ev-${v.public_id}`} vehicle={v} onToggleFavorite={handleToggleFavorite} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECCIÓN 9: SELECCIÓN EDITORIAL DE AUTOMÓVILES */}
      <section className="vm-section-obsidian" aria-labelledby="sec-editorial">
        <div className="vm-container">
          <div style={{ marginBottom: "var(--vm-space-5)" }}>
            <h2 id="sec-editorial" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
              Selección editorial de automóviles
            </h2>
          </div>

          {editorialSpotlight ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
                gap: "var(--vm-space-6)",
                alignItems: "center",
                background:
                  "linear-gradient(155deg, rgba(16, 61, 43, 0.28) 0%, rgba(9, 13, 10, 0.96) 65%, #050706 100%)",
                border: "1px solid rgba(53, 200, 121, 0.28)",
                borderRadius: "var(--vm-radius-xl)",
                padding: "var(--vm-space-6)",
              }}
            >
              <div style={{ borderRadius: "var(--vm-radius-lg)", overflow: "hidden", aspectRatio: "16 / 10" }}>
                <img
                  src={editorialSpotlight.vehicle.primary_image}
                  alt={editorialSpotlight.vehicle.title}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>
              <div>
                <span className="vm-badge vm-badge-accent" style={{ marginBottom: "12px" }}>
                  <Sparkles size={12} aria-hidden="true" />
                  Pieza destacada de la semana
                </span>
                <h3 style={{ fontSize: "clamp(1.4rem, 2.4vw, 1.9rem)", marginBottom: "12px" }}>
                  {editorialSpotlight.curatorial_headline_es}
                </h3>
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: "18px" }}>
                  {editorialSpotlight.curatorial_note_es}
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "18px", marginBottom: "22px" }}>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-muted)" }}>Precio al contado</div>
                    <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}>
                      {formatPrice(editorialSpotlight.vehicle.price_eur)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-muted)" }}>Potencia</div>
                    <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700 }}>
                      {editorialSpotlight.vehicle.power_cv} CV
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.75rem", color: "var(--vm-text-muted)" }}>Kilometraje</div>
                    <div className="vm-mono" style={{ fontSize: "1.35rem", fontWeight: 700 }}>
                      {editorialSpotlight.vehicle.mileage_km.toLocaleString("es-ES")} km
                    </div>
                  </div>
                </div>
                <Link to={`/vehiculo/${editorialSpotlight.vehicle.slug}`} className="vm-btn vm-btn-primary">
                  Examinar unidad en detalle
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <p style={{ color: "var(--vm-text-secondary)" }}>Selección editorial disponible en el catálogo general.</p>
          )}
        </div>
      </section>

      {/* SECCIÓN 10: VENTAJAS DE NUESTRA PLATAFORMA */}
      <section className="vm-section-forest" aria-labelledby="sec-advantages">
        <div className="vm-container">
          <div style={{ marginBottom: "var(--vm-space-5)" }}>
            <h2 id="sec-advantages" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
              Ventajas de nuestra plataforma
            </h2>
            <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
              Cada cálculo fiscal, comparativa y recomendación se procesa íntegramente en servidor con datos reales.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))",
              gap: "var(--vm-space-5)",
            }}
          >
            {[
              {
                icon: <Eye size={20} aria-hidden="true" />,
                title: "Precio llave en mano real",
                body: "Calculamos al instante ITP autonómico o IVA, tasa oficial DGT y desembolso total según su Comunidad Autónoma.",
              },
              {
                icon: <Scale size={20} aria-hidden="true" />,
                title: "Comparador técnico multicriterio",
                body: "Contraste simultáneamente potencia, consumo WLTP, etiqueta DGT, equipamiento diferencial y coste de propiedad a 5 años.",
              },
              {
                icon: <CheckCircle2 size={20} aria-hidden="true" />,
                title: "Publicación guiada en 8 pasos",
                body: "Asistente estructurado para vendedores con valoración orientativa en servidor, autoguardado y vista previa.",
              },
            ].map((adv) => (
              <div
                key={adv.title}
                style={{
                  background: "linear-gradient(180deg, #090D0A 0%, #050706 100%)",
                  border: "1px solid var(--vm-border-strong)",
                  borderRadius: "var(--vm-radius-lg)",
                  padding: "24px",
                }}
              >
                <div style={{ color: "var(--vm-brand-accent)", marginBottom: "12px" }}>{adv.icon}</div>
                <h3 style={{ fontSize: "1.1rem", marginBottom: "8px" }}>{adv.title}</h3>
                <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9125rem", marginBottom: 0 }}>
                  {adv.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECCIÓN 11: CONFIANZA Y SEGURIDAD + PREGUNTAS FRECUENTES */}
      <section className="vm-section-obsidian" aria-labelledby="sec-trust">
        <div className="vm-container">
          <div style={{ marginBottom: "var(--vm-space-5)" }}>
            <h2 id="sec-trust" style={{ fontSize: "clamp(1.5rem, 2.6vw, 2.05rem)", marginBottom: "6px" }}>
              Confianza y seguridad
            </h2>
            <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
              Moderación previa a la publicación, comunicaciones cifradas y control total de privacidad RGPD.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "var(--vm-space-5)",
              marginBottom: faqs.length > 0 ? "var(--vm-space-6)" : 0,
            }}
          >
            <div className="vm-subsurface">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px", color: "var(--vm-brand-accent)" }}>
                <ShieldCheck size={19} aria-hidden="true" />
                <strong style={{ color: "var(--vm-text-primary)" }}>Moderación documental previa</strong>
              </div>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginBottom: 0 }}>
                Cada anuncio es revisado por el equipo de moderación antes de hacerse visible en el catálogo público, verificando coherencia de kilometraje, precio y fotografías reales.
              </p>
            </div>

            <div className="vm-subsurface">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px", color: "var(--vm-brand-accent)" }}>
                <Lock size={19} aria-hidden="true" />
                <strong style={{ color: "var(--vm-text-primary)" }}>Comunicaciones y citas protegidas</strong>
              </div>
              <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginBottom: 0 }}>
                Solicite información o reserve prueba presencial o por videollamada con registro íntegro en su centro de control privado y protección activa de datos personales.
              </p>
            </div>
          </div>

          {faqs.length > 0 && (
            <div style={{ display: "grid", gap: "10px", maxWidth: "880px" }}>
              {faqs.map((f) => (
                <details
                  key={f.id}
                  style={{
                    backgroundColor: "#090D0A",
                    border: "1px solid var(--vm-border-subtle)",
                    borderRadius: "var(--vm-radius-md)",
                    padding: "14px 18px",
                  }}
                >
                  <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                    {f.question}
                  </summary>
                  <p style={{ marginTop: "10px", marginBottom: 0, color: "var(--vm-text-secondary)", fontSize: "0.9125rem" }}>
                    {f.answer}
                  </p>
                </details>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECCIÓN 12: LLAMADA FINAL A COMPRAR O VENDER */}
      <section className="vm-section-forest" aria-labelledby="sec-final-cta">
        <div className="vm-container">
          <div
            style={{
              background:
                "linear-gradient(135deg, #103D2B 0%, #071C15 52%, #050706 100%)",
              border: "1px solid rgba(53, 200, 121, 0.36)",
              borderRadius: "var(--vm-radius-xl)",
              padding: "clamp(1.75rem, 4vw, 3rem)",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "var(--vm-space-5)",
            }}
          >
            <div style={{ maxWidth: "600px" }}>
              <h2 id="sec-final-cta" style={{ fontSize: "clamp(1.55rem, 2.8vw, 2.25rem)", marginBottom: "10px" }}>
                Compre con claridad técnica o publique su vehículo ante compradores cualificados
              </h2>
              <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                Explore el inventario completo con filtros inteligentes o inicie el proceso guiado de publicación en menos de cinco minutos.
              </p>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
              <Link to="/catalogo" className="vm-btn vm-btn-primary">
                Explorar catálogo completo
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to={publishTarget} className="vm-btn vm-btn-secondary">
                Publicar mi vehículo
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
