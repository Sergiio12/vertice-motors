import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Calculator, Search } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { VehicleCard } from "../components/VehicleCard";
import type { FaqItem, PaginatedResponse, VehicleListing } from "../types/domain";

interface CuratedBrandHighlight {
  slug: string;
  name: string;
  country_origin?: string;
  published_count: number;
  min_price_eur: number;
}

interface HomeCuratedPayload {
  summary?: {
    published_total?: number;
    dgt_eco_zero_count?: number;
    min_monthly_from_eur?: number;
    brands_active_count?: number;
  };
  featured_vehicles?: VehicleListing[];
  latest_arrivals?: VehicleListing[];
  exclusive_opportunities?: VehicleListing[];
  most_searched_brands?: CuratedBrandHighlight[];
  sports_vehicles?: VehicleListing[];
  hybrid_electric_vehicles?: VehicleListing[];
}

type CuratedTabKey = "featured" | "arrivals" | "opportunities" | "sports" | "electrified";

function resolveSectionText(configuredValue: string | undefined, fallback: string): string {
  if (configuredValue !== undefined) {
    return configuredValue;
  }
  return fallback;
}

export const HomePage: React.FC = () => {
  const { config, metadata, formatPrice, isFeatureEnabled, uiLabel } = usePlatform();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [vehicles, setVehicles] = useState<VehicleListing[]>([]);
  const [curated, setCurated] = useState<HomeCuratedPayload | null>(null);
  const [curatedTab, setCuratedTab] = useState<CuratedTabKey>("featured");
  const [recentVehicles, setRecentVehicles] = useState<VehicleListing[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.sessionStorage.getItem("vm_recent_vehicles_v1");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((item) => item && item.public_id && item.status === "published").slice(0, 4)
        : [];
    } catch {
      return [];
    }
  });
  const [totalPublished, setTotalPublished] = useState<number>(0);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  // Tasador interactivo instantáneo 100 % Backend en portada
  const [valCategory, setValCategory] = useState<"coches" | "motos">("coches");
  const [valBrand, setValBrand] = useState<string>("porsche");
  const [valModel, setValModel] = useState<string>("");
  const [valYear, setValYear] = useState<string>("2023");
  const [valKm, setValKm] = useState<string>("24000");
  const [valCv, setValCv] = useState<string>("300");
  const [valLoading, setValLoading] = useState<boolean>(false);
  const [valResult, setValResult] = useState<{
    min_recommended_eur: number;
    ideal_recommended_eur: number;
    max_recommended_eur: number;
    suggested_title?: string;
    explanation_es: string;
  } | null>(null);

  const home = config.sections.homepage;
  const vis = config.sections.visual_identity;
  const visibility = home.sections_visibility ?? {};
  const showHero = visibility.hero !== false;
  const showCategories = visibility.categories !== false;
  const showFeatured = visibility.featured_vehicles !== false && isFeatureEnabled("featured_vehicles");
  const showPromo = Boolean(home.promo_banner_enabled && visibility.promo_banner !== false);
  const showFaq = visibility.faq === true;

  useEffect(() => {
    const titleParts = [vis.brand_name, vis.brand_tagline].filter((p) => Boolean(p && p.trim()));
    document.title = titleParts.length > 0 ? titleParts.join(" — ") : "VÉRTICE Motors";
  }, [vis.brand_name, vis.brand_tagline]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const listingsPromise = showFeatured
          ? apiRequest<PaginatedResponse<VehicleListing>>("/api/v1/catalog/listings/?page_size=6")
          : Promise.resolve(null);
        const curatedPromise = showFeatured
          ? apiRequest<HomeCuratedPayload>("/api/v1/catalog/home-curated/").catch(() => null)
          : Promise.resolve(null);
        const faqsPromise = showFaq
          ? apiRequest<{ results: FaqItem[] }>("/api/v1/cms/faqs/").catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] });

        const [listRes, curatedRes, faqRes] = await Promise.all([
          listingsPromise,
          curatedPromise,
          faqsPromise,
        ]);
        if (!active) return;
        if (listRes && Array.isArray(listRes.results)) {
          setVehicles(listRes.results.slice(0, 6));
          setTotalPublished(typeof listRes.count === "number" ? listRes.count : listRes.results.length);
        }
        if (curatedRes && Array.isArray(curatedRes.featured_vehicles)) {
          setCurated(curatedRes);
          if (typeof curatedRes.summary?.published_total === "number" && curatedRes.summary.published_total > 0) {
            setTotalPublished(curatedRes.summary.published_total);
          }
        }
        setFaqs(faqRes.results || []);
      } catch {
        if (active) setVehicles([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [showFeatured, showFaq]);

  const handleToggleFavorite = async (publicId: string) => {
    if (!user) {
      navigate("/acceso?next=%2F");
      return;
    }
    try {
      const resp = await apiRequest<{ favorited: boolean }>("/api/v1/favorites/", {
        method: "POST",
        body: { listing_public_id: publicId },
      });
      setVehicles((prev) =>
        prev.map((v) => (v.public_id === publicId ? { ...v, is_favorited: resp.favorited } : v))
      );
      setCurated((prev) => {
        if (!prev) return prev;
        const syncList = (arr?: VehicleListing[]) =>
          arr?.map((v) => (v.public_id === publicId ? { ...v, is_favorited: resp.favorited } : v));
        return {
          ...prev,
          featured_vehicles: syncList(prev.featured_vehicles),
          latest_arrivals: syncList(prev.latest_arrivals),
          exclusive_opportunities: syncList(prev.exclusive_opportunities),
          sports_vehicles: syncList(prev.sports_vehicles),
          hybrid_electric_vehicles: syncList(prev.hybrid_electric_vehicles),
        };
      });
      setRecentVehicles((prev) =>
        prev.map((v) => (v.public_id === publicId ? { ...v, is_favorited: resp.favorited } : v))
      );
    } catch {
      // Silencioso si la sesión expiró
    }
  };

  const availableHomeBrands = metadata.brands.filter(
    (b) => !category || !b.category_slugs?.length || b.category_slugs.includes(category)
  );

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    if (brand) params.set("brand", brand);
    if (maxPrice) params.set("max_price", maxPrice);
    const qs = params.toString();
    navigate(qs ? `/catalogo?${qs}` : "/catalogo");
  };

  const heroTitle = resolveSectionText(home.hero_title, "Vehículos seleccionados con criterio técnico");
  const heroSubtitle = resolveSectionText(home.hero_subtitle, "");
  const primaryCtaLabel = resolveSectionText(home.hero_primary_cta_label, "");
  const secondaryCtaLabel = resolveSectionText(home.hero_secondary_cta_label, "");
  const featuredTitle = resolveSectionText(
    home.featured_section_title,
    uiLabel("home_featured_title", "Selección destacada")
  );
  const featuredSubtitle = resolveSectionText(
    home.featured_section_subtitle,
    uiLabel("home_featured_subtitle", "Coches y motocicletas publicados y disponibles para entrega.")
  );
  const viewCatalogLabel = uiLabel("cta_explore", "Explorar catálogo");
  const searchButtonLabel = uiLabel("home_search_btn", "Buscar");
  const categoriesTitle = uiLabel("home_categories_title", "Explorar por segmento");
  const carsCardTitle = uiLabel("home_cars_card_title", "Coches");
  const carsCardDesc = uiLabel(
    "home_cars_card_desc",
    "Deportivos, berlinas ejecutivas, SUV y compactos revisados."
  );
  const motosCardTitle = uiLabel("home_motos_card_title", "Motocicletas");
  const motosCardDesc = uiLabel(
    "home_motos_card_desc",
    "Superbike, naked, adventure y touring listas para rodar."
  );

  const secondaryTarget =
    home.hero_secondary_cta_href === "/mi-cuenta" && !user
      ? "/acceso?next=/mi-cuenta"
      : home.hero_secondary_cta_href || "/mi-cuenta";

  const renderSection = (sectionKey: string) => {
    if (sectionKey === "hero" && showHero) {
      return (
        <section
          key="hero"
          aria-label="Portada principal"
          style={{
            position: "relative",
            borderBottom: "1px solid var(--vm-border-subtle)",
            padding: "clamp(1.6rem, 5.5vw, 4.5rem) 0 clamp(1.75rem, 4.5vw, 3.75rem)",
          }}
        >
          <div className="vm-container">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: home.hero_image_url
                  ? "repeat(auto-fit, minmax(min(100%, 340px), 1fr))"
                  : "1fr",
                gap: "clamp(1.35rem, 3.8vw, 3.25rem)",
                alignItems: "center",
              }}
            >
              <div style={{ display: "grid", gap: "14px" }}>
                {heroTitle && (
                  <h1
                    style={{
                      fontSize: "clamp(1.72rem, 5.2vw, 3.35rem)",
                      margin: 0,
                      letterSpacing: "-0.03em",
                      lineHeight: 1.12,
                    }}
                  >
                    {heroTitle}
                  </h1>
                )}

                {heroSubtitle && (
                  <p
                    style={{
                      fontSize: "1.05rem",
                      color: "var(--vm-text-secondary)",
                      margin: 0,
                    }}
                  >
                    {heroSubtitle}
                  </p>
                )}

                {(primaryCtaLabel || secondaryCtaLabel) && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", paddingTop: "4px" }}>
                    {primaryCtaLabel && (
                      <Link
                        to={home.hero_primary_cta_href || "/catalogo"}
                        className="vm-btn vm-btn-primary"
                      >
                        <span>{primaryCtaLabel}</span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    )}
                    {secondaryCtaLabel &&
                      (home.hero_secondary_cta_href || "/mi-cuenta") !==
                        (home.hero_primary_cta_href || "/catalogo") && (
                        <Link to={secondaryTarget} className="vm-btn vm-btn-secondary">
                          {secondaryCtaLabel}
                        </Link>
                      )}
                  </div>
                )}
              </div>

              {home.hero_image_url && (
                <div
                  style={{
                    borderRadius: "var(--vm-radius-xl)",
                    overflow: "hidden",
                    border: "1px solid var(--vm-border-emerald)",
                    boxShadow: "var(--vm-shadow-elevated)",
                    backgroundColor: "var(--vm-bg-surface)",
                  }}
                >
                  <img
                    src={home.hero_image_url}
                    alt={heroTitle || vis.brand_name || "Vehículo destacado"}
                    style={{
                      width: "100%",
                      height: "clamp(205px, 32vw, 380px)",
                      objectFit: "cover",
                    }}
                  />
                </div>
              )}
            </div>

            {home.show_quick_search && (
              <form
                onSubmit={handleQuickSearch}
                aria-label="Buscador rápido de vehículos"
                className="vm-card vm-home-quick-search"
                style={{
                  marginTop: "clamp(1.35rem, 3.2vw, 2.5rem)",
                  padding: "16px",
                }}
              >
                <div className="vm-qs-full">
                  <label
                    htmlFor="vm-home-q"
                    style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                  >
                    Marca, modelo o versión
                  </label>
                  <input
                    id="vm-home-q"
                    type="search"
                    className="vm-input"
                    placeholder="Ej. 911, Taycan, Panigale..."
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </div>

                <div>
                  <label
                    htmlFor="vm-home-cat"
                    style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                  >
                    Categoría
                  </label>
                  <select
                    id="vm-home-cat"
                    className="vm-select"
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setCategory(nextCat);
                      if (nextCat && brand) {
                        const chosen = metadata.brands.find((b) => b.slug === brand);
                        if (chosen && chosen.category_slugs?.length && !chosen.category_slugs.includes(nextCat)) {
                          setBrand("");
                        }
                      }
                    }}
                  >
                    <option value="">Todas</option>
                    <option value="coches">Coches</option>
                    <option value="motos">Motos</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="vm-home-brand"
                    style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                  >
                    Marca
                  </label>
                  <select
                    id="vm-home-brand"
                    className="vm-select"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                  >
                    <option value="">Todas</option>
                    {availableHomeBrands.map((b) => (
                      <option key={b.slug} value={b.slug}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="vm-home-price"
                    style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                  >
                    Precio máximo (€)
                  </label>
                  <input
                    id="vm-home-price"
                    type="number"
                    min="0"
                    step="1000"
                    className="vm-input"
                    placeholder="Sin límite"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                  />
                </div>

                <button type="submit" className="vm-btn vm-btn-primary" style={{ width: "100%" }}>
                  <Search size={16} aria-hidden="true" />
                  <span>{searchButtonLabel || "Buscar"}</span>
                </button>
              </form>
            )}
          </div>
        </section>
      );
    }

    if (sectionKey === "featured_vehicles" && showFeatured) {
      const curatedCollections: { key: CuratedTabKey; label: string; items: VehicleListing[] }[] = curated
        ? (
            [
              { key: "featured" as const, label: "Destacados", items: curated.featured_vehicles ?? [] },
              { key: "arrivals" as const, label: "Recién llegados", items: curated.latest_arrivals ?? [] },
              { key: "opportunities" as const, label: "Oportunidades", items: curated.exclusive_opportunities ?? [] },
              { key: "sports" as const, label: "Deportivos", items: curated.sports_vehicles ?? [] },
              {
                key: "electrified" as const,
                label: "Híbridos y eléctricos",
                items: curated.hybrid_electric_vehicles ?? [],
              },
            ] as const
          ).filter((col) => col.items.length > 0)
        : [];

      const activeCollection = curatedCollections.find((c) => c.key === curatedTab) ?? curatedCollections[0];
      const displayedVehicles = activeCollection ? activeCollection.items.slice(0, 6) : vehicles;
      const topBrands = curated?.most_searched_brands?.filter((b) => b.published_count > 0) ?? [];

      return (
        <section
          key="featured_vehicles"
          className="vm-container"
          style={{ paddingBlock: "clamp(2rem, 5vw, 4rem)" }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: "14px",
              marginBottom: curatedCollections.length > 1 || topBrands.length > 0 ? "16px" : "24px",
            }}
          >
            <div>
              {featuredTitle && (
                <h2 style={{ margin: 0, fontSize: "clamp(1.45rem, 2.6vw, 2rem)" }}>{featuredTitle}</h2>
              )}
              {featuredSubtitle && (
                <p style={{ margin: "6px 0 0", color: "var(--vm-text-secondary)" }}>
                  {featuredSubtitle}
                  {totalPublished > 0 ? ` (${totalPublished} disponibles)` : ""}
                </p>
              )}
            </div>

            {viewCatalogLabel && (
              <Link to="/catalogo" className="vm-btn vm-btn-secondary">
                <span>{viewCatalogLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>

          {curatedCollections.length > 1 && (
            <div
              role="group"
              aria-label="Colecciones editoriales del escaparate"
              className="vm-pill-rail"
              style={{ marginBottom: "18px" }}
            >
              {curatedCollections.map((col) => {
                const isSelected = (activeCollection?.key ?? "featured") === col.key;
                return (
                  <button
                    key={col.key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setCuratedTab(col.key)}
                    className={`vm-segment-pill${isSelected ? " is-active" : ""}`}
                  >
                    {col.label}
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div className="vm-catalog-grid">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="vm-skeleton" style={{ height: "380px" }} />
              ))}
            </div>
          ) : displayedVehicles.length === 0 ? (
            <div className="vm-card" style={{ padding: "28px", textAlign: "center" }}>
              <p style={{ margin: "0 auto", color: "var(--vm-text-secondary)" }}>
                No hay vehículos publicados en este momento.
              </p>
            </div>
          ) : (
            <div className="vm-catalog-grid">
              {displayedVehicles.map((vehicle) => (
                <VehicleCard
                  key={vehicle.public_id}
                  vehicle={vehicle}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          )}

          {topBrands.length > 0 && (
            <div style={{ marginTop: "22px", display: "grid", gap: "8px" }}>
              <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--vm-text-secondary)" }}>
                Marcas activas en inventario:
              </span>
              <div className="vm-pill-rail" aria-label="Marcas más buscadas">
                {topBrands.map((b) => (
                  <Link
                    key={b.slug}
                    to={`/catalogo?brand=${encodeURIComponent(b.slug)}`}
                    className="vm-segment-pill"
                    style={{ textDecoration: "none", fontSize: "0.78rem" }}
                  >
                    <span>{b.name}</span>
                    <span className="vm-mono" style={{ color: "var(--vm-text-secondary)", marginLeft: "6px" }}>
                      ({b.published_count}) · desde {formatPrice(b.min_price_eur)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      );
    }

    if (sectionKey === "categories" && showCategories && (carsCardTitle || motosCardTitle)) {
      return (
        <section
          key="categories"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          {categoriesTitle && (
            <h2 style={{ fontSize: "clamp(1.35rem, 2.4vw, 1.8rem)", marginBottom: "18px" }}>
              {categoriesTitle}
            </h2>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "18px",
            }}
          >
            {carsCardTitle && (
              <Link
                to="/catalogo?category=coches"
                className="vm-card"
                style={{
                  padding: "24px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "16px",
                }}
              >
                <div>
                  <h3 style={{ margin: "0 0 6px", fontSize: "1.2rem" }}>{carsCardTitle}</h3>
                  {carsCardDesc && (
                    <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                      {carsCardDesc}
                    </p>
                  )}
                </div>
                <ArrowRight size={20} aria-hidden="true" style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }} />
              </Link>
            )}

            {motosCardTitle && (
              <Link
                to="/catalogo?category=motos"
                className="vm-card"
                style={{
                  padding: "24px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "16px",
                }}
              >
                <div>
                  <h3 style={{ margin: "0 0 6px", fontSize: "1.2rem" }}>{motosCardTitle}</h3>
                  {motosCardDesc && (
                    <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                      {motosCardDesc}
                    </p>
                  )}
                </div>
                <ArrowRight size={20} aria-hidden="true" style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }} />
              </Link>
            )}
          </div>
        </section>
      );
    }

    if (sectionKey === "promo_banner" && showPromo && (home.promo_banner_title || home.promo_banner_body)) {
      return (
        <section
          key="promo_banner"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          <div
            className="vm-card"
            style={{
              padding: "28px",
              borderColor: "var(--vm-border-emerald)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "18px",
            }}
          >
            <div>
              {home.promo_banner_title && (
                <h2 style={{ margin: "0 0 6px", fontSize: "1.35rem" }}>{home.promo_banner_title}</h2>
              )}
              {home.promo_banner_body && (
                <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>{home.promo_banner_body}</p>
              )}
            </div>
            {home.promo_banner_cta_label && (
              <Link to={home.promo_banner_cta_href || "/catalogo"} className="vm-btn vm-btn-primary">
                {home.promo_banner_cta_label}
              </Link>
            )}
          </div>
        </section>
      );
    }

    if (sectionKey === "faq" && showFaq && faqs.length > 0) {
      const faqHeading = uiLabel("home_faq_title", "Preguntas frecuentes");
      return (
        <section
          key="faq"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          {faqHeading && (
            <h2 style={{ fontSize: "clamp(1.35rem, 2.4vw, 1.8rem)", marginBottom: "18px" }}>{faqHeading}</h2>
          )}
          <div style={{ display: "grid", gap: "10px" }}>
            {faqs.slice(0, 6).map((item) => (
              <details key={item.id} className="vm-card" style={{ padding: "16px 20px" }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>{item.question}</summary>
                <p style={{ margin: "10px 0 0", color: "var(--vm-text-secondary)" }}>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      );
    }

    return null;
  };

  const orderedKeys =
    Array.isArray(home.sections_order) && home.sections_order.length > 0
      ? home.sections_order
      : ["hero", "featured_vehicles", "categories", "promo_banner", "faq"];

  const handleClearRecentVehicles = () => {
    setRecentVehicles([]);
    try {
      window.sessionStorage.removeItem("vm_recent_vehicles_v1");
    } catch {
      // Silencioso
    }
  };

  const valuationBrands = metadata.brands.filter(
    (b) => !b.category_slugs?.length || b.category_slugs.includes(valCategory)
  );
  const effectiveValBrand =
    valuationBrands.some((b) => b.slug === valBrand)
      ? valBrand
      : valuationBrands[0]?.slug ?? "porsche";

  const handleRunHomeValuation = async (e: React.FormEvent) => {
    e.preventDefault();
    setValLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof valResult>>(
        "/api/v1/catalog/valuation-estimate/",
        {
          method: "POST",
          body: {
            category_slug: valCategory,
            brand_slug: effectiveValBrand,
            model_name: valModel.trim() || "Modelo",
            year: Number(valYear) || 2023,
            mileage_km: Number(valKm) || 24000,
            power_cv: Number(valCv) || 250,
            fuel_type: "gasolina",
          },
        }
      );
      if (res && typeof res.ideal_recommended_eur === "number") {
        setValResult(res);
      }
    } catch {
      setValResult(null);
    } finally {
      setValLoading(false);
    }
  };

  const handlePrefillPublishFromValuation = () => {
    const params = new URLSearchParams();
    params.set("tab", "publish");
    params.set("category", valCategory);
    params.set("brand", effectiveValBrand);
    if (valModel.trim()) params.set("model", valModel.trim());
    params.set("year", valYear);
    params.set("km", valKm);
    params.set("cv", valCv);
    if (valResult?.ideal_recommended_eur) {
      params.set("price", String(valResult.ideal_recommended_eur));
    }
    if (valResult?.suggested_title) {
      params.set("title", valResult.suggested_title);
    }
    const target = `/mi-cuenta?${params.toString()}`;
    if (!user) {
      navigate(`/acceso?next=${encodeURIComponent(target)}`);
      return;
    }
    navigate(target);
  };

  return (
    <div>
      {orderedKeys.map((key) => renderSection(key))}

      {isFeatureEnabled("user_listing_publication") && (
        <section
          aria-label="Tasador orientativo para vender tu vehículo"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          <div
            className="vm-card"
            style={{
              padding: "clamp(18px, 3vw, 28px)",
              borderColor: "var(--vm-border-emerald)",
              display: "grid",
              gap: "16px",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "clamp(1.3rem, 2.4vw, 1.75rem)" }}>
                  ¿Piensas vender tu coche o moto? Tásalo en 10 segundos
                </h2>
                <p style={{ margin: "6px 0 0", color: "var(--vm-text-secondary)", fontSize: "0.92rem" }}>
                  Obtén al instante la horquilla real calculada en servidor y pasa directamente a tu solicitud de publicación con los datos precargados.
                </p>
              </div>
              <span className="vm-badge vm-badge-accent" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Calculator size={13} aria-hidden="true" />
                <span>Cálculo en servidor</span>
              </span>
            </div>

            <form
              onSubmit={handleRunHomeValuation}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 155px), 1fr))",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div>
                <label htmlFor="vm-val-cat" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Tipo a tasar
                </label>
                <select
                  id="vm-val-cat"
                  className="vm-select"
                  value={valCategory}
                  onChange={(e) => {
                    setValCategory(e.target.value as "coches" | "motos");
                    setValResult(null);
                  }}
                >
                  <option value="coches">Coche</option>
                  <option value="motos">Moto</option>
                </select>
              </div>

              <div>
                <label htmlFor="vm-val-brand" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Marca a tasar
                </label>
                <select
                  id="vm-val-brand"
                  className="vm-select"
                  value={effectiveValBrand}
                  onChange={(e) => {
                    setValBrand(e.target.value);
                    setValResult(null);
                  }}
                >
                  {valuationBrands.length > 0 ? (
                    valuationBrands.map((b) => (
                      <option key={b.slug} value={b.slug}>
                        {b.name}
                      </option>
                    ))
                  ) : (
                    <option value="porsche">Porsche</option>
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="vm-val-model" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Modelo a tasar
                </label>
                <input
                  id="vm-val-model"
                  type="text"
                  className="vm-input"
                  placeholder="Ej. Macan S, M3, Panigale..."
                  value={valModel}
                  onChange={(e) => setValModel(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="vm-val-year" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Año
                </label>
                <input
                  id="vm-val-year"
                  type="number"
                  min={1985}
                  max={2027}
                  className="vm-input"
                  value={valYear}
                  onChange={(e) => setValYear(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="vm-val-km" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Kilómetros
                </label>
                <input
                  id="vm-val-km"
                  type="number"
                  min={0}
                  step={1000}
                  className="vm-input"
                  value={valKm}
                  onChange={(e) => setValKm(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="vm-val-cv" style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}>
                  Potencia (CV)
                </label>
                <input
                  id="vm-val-cv"
                  type="number"
                  min={25}
                  max={1800}
                  className="vm-input"
                  value={valCv}
                  onChange={(e) => setValCv(e.target.value)}
                />
              </div>

              <button type="submit" className="vm-btn vm-btn-primary" disabled={valLoading} style={{ width: "100%" }}>
                {valLoading ? "Tasando..." : "Calcular tasación orientativa"}
              </button>
            </form>

            {valResult && (
              <div
                role="status"
                style={{
                  padding: "16px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "var(--vm-bg-elevated)",
                  border: "1px solid var(--vm-border-emerald)",
                  display: "grid",
                  gap: "12px",
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                    gap: "10px",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Venta ágil</div>
                    <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem" }}>
                      {formatPrice(valResult.min_recommended_eur)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Precio recomendado</div>
                    <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.2rem", color: "var(--vm-accent-ink)" }}>
                      {formatPrice(valResult.ideal_recommended_eur)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>Techo de mercado</div>
                    <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem" }}>
                      {formatPrice(valResult.max_recommended_eur)}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                    {valResult.explanation_es}
                  </p>
                  <button
                    type="button"
                    className="vm-btn vm-btn-primary"
                    onClick={handlePrefillPublishFromValuation}
                  >
                    <span>Solicitar publicación con estos datos</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
      {recentVehicles.length > 0 && (
        <section
          aria-label="Vehículos vistos recientemente"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              marginBottom: "18px",
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: "clamp(1.3rem, 2.3vw, 1.7rem)" }}>
                Vistos recientemente
              </h2>
              <p style={{ margin: "4px 0 0", color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                Retoma en un toque las últimas fichas que has consultado en esta sesión.
              </p>
            </div>
            <button
              type="button"
              className="vm-btn vm-btn-ghost vm-btn-sm"
              onClick={handleClearRecentVehicles}
            >
              Borrar historial reciente
            </button>
          </div>
          <div className="vm-catalog-grid">
            {recentVehicles.map((vehicle) => (
              <VehicleCard
                key={`recent-${vehicle.public_id}`}
                vehicle={vehicle}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
