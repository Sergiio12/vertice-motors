import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { VehicleCard } from "../components/VehicleCard";
import type { FaqItem, PaginatedResponse, VehicleListing } from "../types/domain";

function resolveSectionText(configuredValue: string | undefined, fallback: string): string {
  if (configuredValue !== undefined) {
    return configuredValue;
  }
  return fallback;
}

export const HomePage: React.FC = () => {
  const { config, metadata, isFeatureEnabled, uiLabel } = usePlatform();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [vehicles, setVehicles] = useState<VehicleListing[]>([]);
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
        const faqsPromise = showFaq
          ? apiRequest<{ results: FaqItem[] }>("/api/v1/cms/faqs/").catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] });

        const [listRes, faqRes] = await Promise.all([listingsPromise, faqsPromise]);
        if (!active) return;
        if (listRes && Array.isArray(listRes.results)) {
          setVehicles(listRes.results.slice(0, 6));
          setTotalPublished(typeof listRes.count === "number" ? listRes.count : listRes.results.length);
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
              marginBottom: "24px",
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

          {loading ? (
            <div className="vm-catalog-grid">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="vm-skeleton" style={{ height: "380px" }} />
              ))}
            </div>
          ) : vehicles.length === 0 ? (
            <div className="vm-card" style={{ padding: "28px", textAlign: "center" }}>
              <p style={{ margin: "0 auto", color: "var(--vm-text-secondary)" }}>
                No hay vehículos publicados en este momento.
              </p>
            </div>
          ) : (
            <div className="vm-catalog-grid">
              {vehicles.map((vehicle) => (
                <VehicleCard
                  key={vehicle.public_id}
                  vehicle={vehicle}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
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

  return (
    <div>
      {orderedKeys.map((key) => renderSection(key))}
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
