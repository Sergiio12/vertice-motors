import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calculator,
  ChevronDown,
  Compass,
  FileCheck2,
  Search,
  ShieldCheck,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import { VehicleCard } from "../components/VehicleCard";
import {
  AnimatedCounter,
  ScrollReveal,
  SpotlightSurface,
  TiltShowcaseCard,
} from "../components/MotionPrimitives";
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
  premium_suvs?: VehicleListing[];
  executive_sedans?: VehicleListing[];
  hybrid_electric_vehicles?: VehicleListing[];
  editorial_selection?: {
    vehicle: VehicleListing;
    curatorial_headline_es?: string;
    curatorial_note_es?: string;
  } | null;
  price_drop_highlights?: {
    slug: string;
    title: string;
    brand_name: string;
    city?: string;
    previous_price_eur: number;
    new_price_eur: number;
    drop_eur: number;
    drop_pct: number;
    monthly_from_eur?: number;
  }[];
}

type CuratedTabKey =
  | "featured"
  | "arrivals"
  | "opportunities"
  | "sports"
  | "suvs"
  | "sedans"
  | "electrified";

function resolveSectionText(configuredValue: string | undefined, fallback: string): string {
  if (configuredValue !== undefined) {
    return configuredValue;
  }
  return fallback;
}

const DEFAULT_HERO_SLIDES = [
  {
    url: "/media/vehicles/porsche-911-gt.jpg",
    tag: "Gran Turismo & Deportivos",
    caption: "Trazabilidad técnica e impuestos llave en mano",
  },
  {
    url: "/media/vehicles/taycan-performance.jpg",
    tag: "Movilidad ECO y 0 Emisiones",
    caption: "Acceso ZBE verificado por ciudad en servidor",
  },
  {
    url: "/media/vehicles/ducati-panigale.jpg",
    tag: "Motocicletas de Altas Prestaciones",
    caption: "Superbike, naked y adventure listas para rodar",
  },
] as const;

export const HomePage: React.FC = () => {
  const { config, metadata, formatPrice, isFeatureEnabled, uiLabel } = usePlatform();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [vehicles, setVehicles] = useState<VehicleListing[]>([]);
  const [curated, setCurated] = useState<HomeCuratedPayload | null>(null);
  const [curatedTab, setCuratedTab] = useState<CuratedTabKey>("featured");
  const [heroSlideIdx, setHeroSlideIdx] = useState<number>(0);
  const [heroPaused, setHeroPaused] = useState<boolean>(false);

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

  // Selector de modo del panel de mando en portada: Búsqueda clásica vs. Presupuesto mensual 100 % Backend
  const [quickSearchMode, setQuickSearchMode] = useState<"model" | "budget">("model");
  const [bpMonthly, setBpMonthly] = useState<string>("380");
  const [bpDownPayment, setBpDownPayment] = useState<string>("5000");
  const [bpMonths, setBpMonths] = useState<string>("60");
  const [bpRegion, setBpRegion] = useState<string>("Madrid");
  const [bpLoading, setBpLoading] = useState<boolean>(false);
  const [bpResult, setBpResult] = useState<{
    max_vehicle_price_eur: number;
    estimated_transfer_eur: number;
    matching_vehicles_count: number;
    summary_es: string;
  } | null>(null);
  const [journeyTrack, setJourneyTrack] = useState<"buy" | "sell">("buy");

  // Tasador interactivo instantáneo 100 % Backend en portada
  const [valCategory, setValCategory] = useState<"coches" | "motos">("coches");
  const [valBrand, setValBrand] = useState<string>("porsche");
  const [valModel, setValModel] = useState<string>("");
  const [valYear, setValYear] = useState<string>("2023");
  const [valKm, setValKm] = useState<string>("24000");
  const [valCv, setValCv] = useState<string>("300");
  const [valFuel, setValFuel] = useState<string>("gasolina");
  const [valLoading, setValLoading] = useState<boolean>(false);
  const [valResult, setValResult] = useState<{
    min_recommended_eur: number;
    ideal_recommended_eur: number;
    max_recommended_eur: number;
    estimated_buyer_monthly_eur?: number;
    suggested_title?: string;
    explanation_es: string;
  } | null>(null);

  const home = config.sections.homepage;
  const vis = config.sections.visual_identity;
  const visibility = home.sections_visibility ?? {};
  const showHero = visibility.hero !== false;
  const showCategories =
    visibility.categories !== false && visibility.categories_showcase !== false;
  const showValuePillars = visibility.value_pillars !== false;
  const showFeatured =
    visibility.featured_vehicles !== false && isFeatureEnabled("featured_vehicles");
  const showPromo = Boolean(home.promo_banner_enabled && visibility.promo_banner !== false);
  const showFaq = visibility.faq === true || visibility.faq_section === true;

  const isDefaultHeroGallery =
    home.hero_image_url === "/media/vehicles/porsche-911-gt.jpg";
  const heroSlides = isDefaultHeroGallery
    ? DEFAULT_HERO_SLIDES
    : home.hero_image_url
      ? [
          {
            url: home.hero_image_url,
            tag: vis.brand_name || "Escaparate VÉRTICE",
            caption: vis.brand_tagline || "",
          },
        ]
      : [];

  useEffect(() => {
    const titleParts = [vis.brand_name, vis.brand_tagline].filter((p) => Boolean(p && p.trim()));
    document.title = titleParts.length > 0 ? titleParts.join(" — ") : "VÉRTICE Motors";
  }, [vis.brand_name, vis.brand_tagline]);

  useEffect(() => {
    if (heroSlides.length <= 1 || heroPaused) return;
    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined" ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setHeroSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, 5400);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, heroPaused]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const curatedPromise = showFeatured
          ? apiRequest<HomeCuratedPayload>("/api/v1/catalog/home-curated/").catch(() => null)
          : Promise.resolve(null);
        const faqsPromise = showFaq
          ? apiRequest<{ results: FaqItem[] }>("/api/v1/cms/faqs/").catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] });

        const [curatedRes, faqRes] = await Promise.all([curatedPromise, faqsPromise]);
        if (!active) return;

        if (curatedRes && Array.isArray(curatedRes.featured_vehicles)) {
          setCurated(curatedRes);
          setVehicles(curatedRes.featured_vehicles.slice(0, 6));
          setTotalPublished(
            typeof curatedRes.summary?.published_total === "number" &&
              curatedRes.summary.published_total > 0
              ? curatedRes.summary.published_total
              : curatedRes.featured_vehicles.length
          );
        } else if (showFeatured) {
          const listRes = await apiRequest<PaginatedResponse<VehicleListing>>(
            "/api/v1/catalog/listings/?page_size=6"
          );
          if (!active) return;
          if (listRes && Array.isArray(listRes.results)) {
            setVehicles(listRes.results.slice(0, 6));
            setTotalPublished(
              typeof listRes.count === "number" ? listRes.count : listRes.results.length
            );
          }
        }
        setFaqs(faqRes?.results || []);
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

  const heroTitle = resolveSectionText(
    home.hero_title,
    "Vehículos seleccionados con criterio técnico"
  );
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

  const activeSlide = heroSlides[heroSlideIdx % Math.max(1, heroSlides.length)];
  const ecoZeroCount = curated?.summary?.dgt_eco_zero_count ?? 0;
  const minMonthlySummary = curated?.summary?.min_monthly_from_eur ?? 0;

  const renderedCanonicalKeys = new Set<string>();

  const renderSection = (rawKey: string) => {
    const canonicalKey =
      rawKey === "categories_showcase"
        ? "categories"
        : rawKey === "faq_section"
          ? "faq"
          : rawKey;

    if (renderedCanonicalKeys.has(canonicalKey)) {
      return null;
    }
    renderedCanonicalKeys.add(canonicalKey);

    if (canonicalKey === "hero" && showHero) {
      return (
        <section
          key="hero"
          data-testid="vm-hero-stage"
          aria-label="Portada principal"
          className="vm-hero-stage"
        >
          <div aria-hidden="true" className="vm-hero-ambient-grid" />
          <div aria-hidden="true" className="vm-hero-horizon-beam" />

          <div className="vm-container" style={{ position: "relative", zIndex: 1 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  heroSlides.length > 0
                    ? "repeat(auto-fit, minmax(min(100%, 340px), 1fr))"
                    : "1fr",
                gap: "clamp(1.5rem, 4vw, 3.4rem)",
                alignItems: "center",
              }}
            >
              <div style={{ display: "grid", gap: "16px" }}>
                {(totalPublished > 0 || Boolean(vis.brand_tagline?.trim())) && (
                  <div
                    className="vm-hero-stagger-1"
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "8px 14px",
                    }}
                  >
                    {totalPublished > 0 && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "5px 12px",
                          borderRadius: "999px",
                          backgroundColor: "rgba(16, 61, 43, 0.46)",
                          border: "1px solid var(--vm-border-emerald)",
                          fontSize: "0.79rem",
                          fontWeight: 600,
                          color: "var(--vm-text-primary)",
                        }}
                      >
                        <span className="vm-live-dot" aria-hidden="true" />
                        <AnimatedCounter
                          value={totalPublished}
                          suffix={totalPublished === 1 ? " unidad verificada" : " unidades verificadas"}
                        />
                      </span>
                    )}

                    {ecoZeroCount > 0 && (
                      <span
                        style={{
                          fontSize: "0.79rem",
                          color: "var(--vm-text-secondary)",
                          fontWeight: 600,
                        }}
                      >
                        <AnimatedCounter value={ecoZeroCount} suffix=" ECO / 0 Emisiones" />
                      </span>
                    )}

                    {minMonthlySummary > 0 && isFeatureEnabled("financing_simulator") && (
                      <span
                        className="vm-mono"
                        style={{
                          fontSize: "0.79rem",
                          color: "var(--vm-brand-accent)",
                          fontWeight: 700,
                        }}
                      >
                        Desde {formatPrice(minMonthlySummary)}/mes
                      </span>
                    )}
                  </div>
                )}

                {heroTitle && (
                  <h1
                    className="vm-hero-stagger-2"
                    style={{
                      fontSize: "clamp(1.78rem, 5.2vw, 3.45rem)",
                      margin: 0,
                      letterSpacing: "-0.032em",
                      lineHeight: 1.1,
                    }}
                  >
                    {heroTitle}
                  </h1>
                )}

                {heroSubtitle && (
                  <p
                    className="vm-hero-stagger-3"
                    style={{
                      fontSize: "1.05rem",
                      color: "var(--vm-text-secondary)",
                      margin: 0,
                      lineHeight: 1.62,
                    }}
                  >
                    {heroSubtitle}
                  </p>
                )}

                {(primaryCtaLabel || secondaryCtaLabel) && (
                  <div
                    className="vm-hero-stagger-4"
                    style={{ display: "flex", flexWrap: "wrap", gap: "12px", paddingTop: "4px" }}
                  >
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

              {activeSlide && (
                <TiltShowcaseCard
                  data-testid="vm-hero-tilt-frame"
                  className="vm-hero-frame-wrap"
                  onMouseEnter={() => setHeroPaused(true)}
                  onMouseLeave={() => setHeroPaused(false)}
                  onFocus={() => setHeroPaused(true)}
                  onBlur={() => setHeroPaused(false)}
                >
                  <img
                    key={activeSlide.url}
                    src={activeSlide.url}
                    alt={heroTitle || vis.brand_name || "Vehículo destacado"}
                    className="vm-surface-enter"
                    style={{
                      width: "100%",
                      height: "clamp(250px, 33vw, 392px)",
                      objectFit: "cover",
                    }}
                  />

                  <div
                    data-testid="vm-hero-slide-progress"
                    aria-hidden="true"
                    className="vm-hero-slide-progress-track"
                  >
                    <div
                      key={`${heroSlideIdx}-${heroSlides.length}`}
                      className={`vm-hero-slide-progress-bar${heroPaused || heroSlides.length <= 1 ? " is-paused" : ""}`}
                    />
                  </div>

                  {(activeSlide.caption || heroSlides.length > 1) && (
                    <div className="vm-hero-floating-tag">
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: "0.76rem",
                            fontWeight: 700,
                            color: "var(--vm-brand-accent)",
                          }}
                        >
                          {activeSlide.tag}
                        </div>
                        {activeSlide.caption && (
                          <div
                            style={{
                              fontSize: "0.79rem",
                              color: "var(--vm-text-primary)",
                              marginTop: "1px",
                            }}
                          >
                            {activeSlide.caption}
                          </div>
                        )}
                      </div>

                      {heroSlides.length > 1 && (
                        <div
                          role="group"
                          aria-label="Seleccionar ambiente del escaparate"
                          style={{ display: "inline-flex", alignItems: "center", gap: "2px", flexShrink: 0 }}
                        >
                          {heroSlides.map((slide, idx) => {
                            const selected = idx === heroSlideIdx;
                            return (
                              <button
                                key={slide.url}
                                type="button"
                                aria-label={`Ver ${slide.tag}`}
                                aria-pressed={selected}
                                onClick={() => setHeroSlideIdx(idx)}
                                style={{
                                  minWidth: "28px",
                                  minHeight: "28px",
                                  padding: 0,
                                  border: "none",
                                  background: "transparent",
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <span
                                  aria-hidden="true"
                                  style={{
                                    width: selected ? "20px" : "8px",
                                    height: "8px",
                                    borderRadius: "999px",
                                    backgroundColor: selected
                                      ? "var(--vm-brand-accent)"
                                      : "rgba(237, 243, 239, 0.34)",
                                    transition:
                                      "background-color 200ms var(--vm-ease-out), transform 200ms var(--vm-ease-out)",
                                  }}
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </TiltShowcaseCard>
              )}
            </div>

            {home.show_quick_search && (
              <div
                style={{
                  marginTop: "clamp(1.45rem, 3.2vw, 2.5rem)",
                  display: "grid",
                  gap: "10px",
                  minWidth: 0,
                }}
              >
                {isFeatureEnabled("financing_simulator") && (
                  <div
                    role="group"
                    aria-label="Modo de búsqueda en portada"
                    className="vm-pill-rail"
                    style={{ gap: "8px" }}
                  >
                    <button
                      type="button"
                      aria-pressed={quickSearchMode === "model"}
                      onClick={() => setQuickSearchMode("model")}
                      className={`vm-segment-pill${quickSearchMode === "model" ? " is-active" : ""}`}
                    >
                      <Search size={14} aria-hidden="true" style={{ marginRight: "6px" }} />
                      <span>Buscar por modelo</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={quickSearchMode === "budget"}
                      onClick={() => setQuickSearchMode("budget")}
                      className={`vm-segment-pill${quickSearchMode === "budget" ? " is-active" : ""}`}
                    >
                      <Calculator size={14} aria-hidden="true" style={{ marginRight: "6px" }} />
                      <span>Por cuota mensual</span>
                    </button>
                  </div>
                )}

                {quickSearchMode === "model" ? (
                  <form
                    onSubmit={handleQuickSearch}
                    aria-label="Buscador rápido de vehículos"
                    className="vm-card vm-home-quick-search vm-command-search-dock vm-surface-enter"
                    style={{ padding: "18px" }}
                  >
                    <div className="vm-qs-full">
                      <label
                        htmlFor="vm-home-q"
                        style={{
                          display: "block",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          color: "var(--vm-text-secondary)",
                          marginBottom: "6px",
                        }}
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
                        style={{
                          display: "block",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          color: "var(--vm-text-secondary)",
                          marginBottom: "6px",
                        }}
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
                            if (
                              chosen &&
                              chosen.category_slugs?.length &&
                              !chosen.category_slugs.includes(nextCat)
                            ) {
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
                        style={{
                          display: "block",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          color: "var(--vm-text-secondary)",
                          marginBottom: "6px",
                        }}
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
                        style={{
                          display: "block",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          color: "var(--vm-text-secondary)",
                          marginBottom: "6px",
                        }}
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
                ) : (
                  <div
                    data-testid="vm-home-buying-power-studio"
                    className="vm-card vm-command-search-dock vm-surface-enter"
                    style={{ padding: "18px", display: "grid", gap: "14px", minWidth: 0 }}
                  >
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setBpLoading(true);
                        try {
                          const res = await apiRequest<{
                            max_vehicle_price_eur: number;
                            estimated_transfer_eur: number;
                            matching_vehicles_count: number;
                            summary_es: string;
                          }>("/api/v1/catalog/affordability/", {
                            method: "POST",
                            body: {
                              max_monthly_eur: Number(bpMonthly) || 350,
                              down_payment_eur: Number(bpDownPayment) || 4000,
                              months: Number(bpMonths) || 60,
                              region: bpRegion,
                              category_slug: category,
                            },
                          });
                          setBpResult(res);
                        } catch {
                          setBpResult(null);
                        } finally {
                          setBpLoading(false);
                        }
                      }}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 155px), 1fr))",
                        gap: "12px",
                        alignItems: "end",
                      }}
                    >
                      <div>
                        <label
                          htmlFor="vm-bp-monthly"
                          style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                        >
                          Cuota mensual cómoda (€/mes)
                        </label>
                        <input
                          id="vm-bp-monthly"
                          type="number"
                          min={80}
                          max={9000}
                          step={10}
                          className="vm-input"
                          value={bpMonthly}
                          onChange={(e) => setBpMonthly(e.target.value)}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="vm-bp-down"
                          style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                        >
                          Entrada inicial (€)
                        </label>
                        <input
                          id="vm-bp-down"
                          type="number"
                          min={0}
                          step={500}
                          className="vm-input"
                          value={bpDownPayment}
                          onChange={(e) => setBpDownPayment(e.target.value)}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="vm-bp-months"
                          style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                        >
                          Plazo (meses)
                        </label>
                        <select
                          id="vm-bp-months"
                          className="vm-select"
                          value={bpMonths}
                          onChange={(e) => setBpMonths(e.target.value)}
                        >
                          <option value="36">36 meses</option>
                          <option value="60">60 meses</option>
                          <option value="84">84 meses</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="vm-bp-region"
                          style={{ display: "block", fontSize: "0.78rem", fontWeight: 600, color: "var(--vm-text-secondary)", marginBottom: "6px" }}
                        >
                          Comunidad Autónoma
                        </label>
                        <select
                          id="vm-bp-region"
                          className="vm-select"
                          value={bpRegion}
                          onChange={(e) => setBpRegion(e.target.value)}
                        >
                          {[
                            "Madrid",
                            "Andalucía",
                            "Cataluña",
                            "Comunidad Valenciana",
                            "Extremadura",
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

                      <button
                        type="submit"
                        className="vm-btn vm-btn-primary"
                        disabled={bpLoading}
                        style={{
                          width: "100%",
                          minWidth: 0,
                          whiteSpace: "normal",
                          textAlign: "center",
                        }}
                      >
                        <Calculator size={16} aria-hidden="true" />
                        <span>{bpLoading ? "Calculando..." : "Calcular qué vehículo puedo comprar"}</span>
                      </button>
                    </form>

                    {bpResult && (
                      <div
                        role="status"
                        className="vm-surface-enter"
                        style={{
                          padding: "14px 16px",
                          borderRadius: "var(--vm-radius-md)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-emerald)",
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "12px",
                        }}
                      >
                        <div style={{ display: "grid", gap: "4px" }}>
                          <div style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                            Precio máximo recomendado del vehículo (impuestos ya descontados):
                          </div>
                          <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "var(--vm-brand-accent)" }}>
                            <AnimatedCounter
                              value={bpResult.max_vehicle_price_eur}
                              formatter={(n) => formatPrice(n)}
                            />
                          </div>
                          <div style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)" }}>
                            {bpResult.summary_es}
                          </div>
                        </div>

                        <Link
                          to={`/catalogo?max_price=${bpResult.max_vehicle_price_eur}`}
                          className="vm-btn vm-btn-primary vm-btn-sm"
                          style={{ maxWidth: "100%", whiteSpace: "normal", textAlign: "center" }}
                        >
                          <span>Ver catálogo hasta este precio</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                <div
                  data-testid="vm-home-trust-strip"
                  className="vm-hero-stagger-4"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 215px), 1fr))",
                    gap: "10px",
                    marginTop: "4px",
                  }}
                >
                  {[
                    {
                      icon: <Calculator size={15} aria-hidden="true" />,
                      title: "ITP, TAE y TCO en servidor",
                      sub: "Cifras exactas según tu comunidad autónoma",
                    },
                    {
                      icon: <ShieldCheck size={15} aria-hidden="true" />,
                      title: "Canal cifrado extremo a extremo",
                      sub: "Protección criptográfica AES-256-GCM activa",
                    },
                    {
                      icon: <FileCheck2 size={15} aria-hidden="true" />,
                      title: "Operación guiada bilateral",
                      sub: "Hoja de ruta y borrador de contrato privado",
                    },
                  ].map((item) => (
                    <div
                      key={item.title}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "10px 12px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "rgba(9, 13, 10, 0.72)",
                        border: "1px solid var(--vm-border-subtle)",
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          width: "30px",
                          height: "30px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "rgba(16, 61, 43, 0.48)",
                          border: "1px solid var(--vm-border-emerald)",
                          color: "var(--vm-brand-accent)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {item.icon}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--vm-text-primary)" }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)" }}>
                          {item.sub}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      );
    }

    if (canonicalKey === "featured_vehicles" && showFeatured) {
      const curatedCollections: { key: CuratedTabKey; label: string; items: VehicleListing[] }[] =
        curated
          ? (
              [
                {
                  key: "featured" as const,
                  label: "Destacados",
                  items: curated.featured_vehicles ?? [],
                },
                {
                  key: "arrivals" as const,
                  label: "Recién llegados",
                  items: curated.latest_arrivals ?? [],
                },
                {
                  key: "opportunities" as const,
                  label: "Oportunidades",
                  items: curated.exclusive_opportunities ?? [],
                },
                {
                  key: "sports" as const,
                  label: "Deportivos",
                  items: curated.sports_vehicles ?? [],
                },
                {
                  key: "suvs" as const,
                  label: "SUV de referencia",
                  items: curated.premium_suvs ?? [],
                },
                {
                  key: "sedans" as const,
                  label: "Berlinas ejecutivas",
                  items: curated.executive_sedans ?? [],
                },
                {
                  key: "electrified" as const,
                  label: "Híbridos y eléctricos",
                  items: curated.hybrid_electric_vehicles ?? [],
                },
              ] as const
            ).filter((col) => col.items.length > 0)
          : [];

      const activeCollection =
        curatedCollections.find((c) => c.key === curatedTab) ?? curatedCollections[0];
      const displayedVehicles = activeCollection ? activeCollection.items.slice(0, 6) : vehicles;
      const topBrands =
        curated?.most_searched_brands?.filter((b) => b.published_count > 0) ?? [];

      return (
        <ScrollReveal
          key="featured_vehicles"
          as="section"
          className="vm-container"
          style={{ paddingBlock: "clamp(2.2rem, 5vw, 4rem)" }}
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
                <h2 style={{ margin: 0, fontSize: "clamp(1.45rem, 2.6vw, 2.05rem)" }}>
                  {featuredTitle}
                </h2>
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

          {curated?.editorial_selection?.vehicle && (
            <div
              data-testid="vm-home-editorial-spotlight"
              style={{ marginBottom: "22px", minWidth: 0 }}
            >
              <TiltShowcaseCard maxTiltDeg={2.4} style={{ minWidth: 0 }}>
                <SpotlightSurface
                  className="vm-card vm-surface-enter"
                  style={{
                    padding: "clamp(16px, 2.8vw, 24px)",
                    borderColor: "var(--vm-border-emerald)",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
                    gap: "18px",
                    alignItems: "center",
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      position: "relative",
                      borderRadius: "var(--vm-radius-md)",
                      overflow: "hidden",
                      aspectRatio: "16 / 10",
                      backgroundColor: "var(--vm-bg-elevated)",
                      border: "1px solid var(--vm-border-subtle)",
                      minWidth: 0,
                    }}
                  >
                    <img
                      src={
                        curated.editorial_selection.vehicle.primary_image ||
                        curated.editorial_selection.vehicle.gallery_preview_urls?.[0] ||
                        "/media/vehicles/porsche-911-gt.jpg"
                      }
                      alt={curated.editorial_selection.vehicle.title}
                      loading="lazy"
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        display: "block",
                      }}
                    />
                  </div>

                  <div style={{ display: "grid", gap: "10px", minWidth: 0 }}>
                    <div>
                      <span className="vm-badge vm-badge-accent" style={{ fontSize: "0.75rem" }}>
                        Pieza editorial destacada
                      </span>
                    </div>

                    <h3
                      style={{
                        margin: 0,
                        fontSize: "clamp(1.08rem, 2vw, 1.36rem)",
                        lineHeight: 1.25,
                      }}
                    >
                      {curated.editorial_selection.curatorial_headline_es ||
                        curated.editorial_selection.vehicle.title}
                    </h3>

                    {curated.editorial_selection.curatorial_note_es && (
                      <p
                        style={{
                          margin: 0,
                          fontSize: "0.86rem",
                          color: "var(--vm-text-secondary)",
                          lineHeight: 1.55,
                        }}
                      >
                        {curated.editorial_selection.curatorial_note_es}
                      </p>
                    )}

                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: "12px",
                        paddingTop: "4px",
                      }}
                    >
                      <div
                        style={{
                          padding: "6px 12px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                        }}
                      >
                        <span
                          style={{
                            display: "block",
                            fontSize: "0.75rem",
                            color: "var(--vm-text-secondary)",
                          }}
                        >
                          Precio al contado
                        </span>
                        <AnimatedCounter
                          value={curated.editorial_selection.vehicle.price_eur}
                          formatter={(n) => formatPrice(n)}
                          className="vm-mono"
                          style={{
                            fontSize: "1.02rem",
                            fontWeight: 700,
                            color: "var(--vm-brand-accent)",
                          }}
                        />
                      </div>

                      <div
                        style={{
                          padding: "6px 12px",
                          borderRadius: "var(--vm-radius-sm)",
                          backgroundColor: "var(--vm-bg-elevated)",
                          border: "1px solid var(--vm-border-subtle)",
                        }}
                      >
                        <span
                          style={{
                            display: "block",
                            fontSize: "0.75rem",
                            color: "var(--vm-text-secondary)",
                          }}
                        >
                          Arquitectura
                        </span>
                        <span
                          className="vm-mono"
                          style={{
                            fontSize: "0.92rem",
                            fontWeight: 700,
                            color: "var(--vm-text-primary)",
                          }}
                        >
                          {curated.editorial_selection.vehicle.power_cv} CV ·{" "}
                          {curated.editorial_selection.vehicle.year}
                        </span>
                      </div>

                      <Link
                        to={`/vehiculo/${curated.editorial_selection.vehicle.slug}`}
                        className="vm-btn vm-btn-primary vm-btn-sm"
                      >
                        <span>Explorar unidad destacada</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </SpotlightSurface>
              </TiltShowcaseCard>
            </div>
          )}

          {Array.isArray(curated?.price_drop_highlights) &&
            curated.price_drop_highlights.length > 0 && (
              <div
                data-testid="home-price-drop-spotlight"
                style={{
                  marginBottom: "22px",
                  display: "grid",
                  gap: "12px",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                    <span className="vm-live-dot" aria-hidden="true" />
                    <span
                      style={{
                        fontSize: "0.88rem",
                        fontWeight: 700,
                        color: "var(--vm-text-primary)",
                      }}
                    >
                      Rebajas verificadas en escaparate
                    </span>
                  </div>
                  <span style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                    Variaciones auditadas 100 % en servidor
                  </span>
                </div>

                <div
                  className="vm-stagger-grid"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
                    gap: "12px",
                    minWidth: 0,
                  }}
                >
                  {curated.price_drop_highlights.map((drop) => (
                    <SpotlightSurface
                      key={drop.slug}
                      className="vm-card"
                      style={{
                        padding: "14px 16px",
                        borderColor: "var(--vm-border-emerald)",
                        display: "grid",
                        gap: "8px",
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                        }}
                      >
                        <span
                          className="vm-badge vm-badge-accent vm-mono"
                          style={{ fontSize: "0.75rem", fontWeight: 700 }}
                        >
                          -{formatPrice(drop.drop_eur)} · -
                          {String(drop.drop_pct).replace(".", ",")} %
                        </span>
                        {drop.city && (
                          <span style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
                            {drop.city}
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: "0.96rem",
                          color: "var(--vm-text-primary)",
                        }}
                      >
                        {drop.title}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "baseline",
                          justifyContent: "space-between",
                          gap: "8px",
                        }}
                      >
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "8px" }}>
                          <span
                            className="vm-mono"
                            style={{
                              fontSize: "1.02rem",
                              fontWeight: 700,
                              color: "var(--vm-brand-accent)",
                            }}
                          >
                            {formatPrice(drop.new_price_eur)}
                          </span>
                          <span
                            className="vm-mono"
                            style={{
                              fontSize: "0.78rem",
                              color: "var(--vm-text-secondary)",
                              textDecoration: "line-through",
                            }}
                          >
                            {formatPrice(drop.previous_price_eur)}
                          </span>
                        </div>

                        {typeof drop.monthly_from_eur === "number" && drop.monthly_from_eur > 0 && (
                          <span className="vm-mono" style={{ fontSize: "0.76rem", color: "var(--vm-text-primary)" }}>
                            desde {formatPrice(drop.monthly_from_eur)}/mes
                          </span>
                        )}
                      </div>

                      <div style={{ paddingTop: "4px" }}>
                        <Link
                          to={`/vehiculo/${drop.slug}`}
                          className="vm-btn vm-btn-secondary vm-btn-sm"
                          style={{ width: "100%", justifyContent: "space-between" }}
                        >
                          <span>Ver ficha con rebaja</span>{" "}
                          <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </div>
                    </SpotlightSurface>
                  ))}
                </div>
              </div>
            )}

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
                    <span>{col.label}</span>{" "}
                    <span className="vm-mono" style={{ fontSize: "0.75rem", opacity: 0.84 }}>
                      ({col.items.length})
                    </span>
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
            <div
              key={activeCollection?.key ?? "all"}
              className="vm-catalog-grid vm-stagger-grid"
            >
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
            <div
              data-testid="vm-home-brand-atelier"
              style={{ marginTop: "24px", display: "grid", gap: "10px", minWidth: 0 }}
            >
              <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--vm-text-secondary)" }}>
                Marcas activas en escaparate:
              </span>
              <div
                aria-label="Marcas más buscadas"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
                  gap: "10px",
                  minWidth: 0,
                }}
              >
                {topBrands.map((b) => (
                  <TiltShowcaseCard key={b.slug} maxTiltDeg={2.2} style={{ minWidth: 0 }}>
                    <SpotlightSurface
                      className="vm-card"
                      style={{ padding: 0, minWidth: 0, borderColor: "var(--vm-border-subtle)" }}
                    >
                      <Link
                        to={`/catalogo?brand=${encodeURIComponent(b.slug)}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          padding: "12px 14px",
                          textDecoration: "none",
                          color: "inherit",
                          minWidth: 0,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <strong style={{ fontSize: "0.92rem", color: "var(--vm-text-primary)" }}>
                              {b.name}
                            </strong>
                            {b.country_origin && (
                              <span
                                className="vm-mono"
                                style={{
                                  fontSize: "0.75rem",
                                  padding: "1px 6px",
                                  borderRadius: "var(--vm-radius-sm)",
                                  backgroundColor: "var(--vm-bg-elevated)",
                                  border: "1px solid var(--vm-border-subtle)",
                                  color: "var(--vm-text-secondary)",
                                }}
                              >
                                {b.country_origin}
                              </span>
                            )}
                          </div>
                          <div
                            className="vm-mono"
                            style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)", marginTop: "3px" }}
                          >
                            {b.published_count} disp. · desde {formatPrice(b.min_price_eur)}
                          </div>
                        </div>
                        <ArrowRight
                          size={15}
                          aria-hidden="true"
                          style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }}
                        />
                      </Link>
                    </SpotlightSurface>
                  </TiltShowcaseCard>
                ))}
              </div>
            </div>
          )}
        </ScrollReveal>
      );
    }

    if (canonicalKey === "categories" && showCategories && (carsCardTitle || motosCardTitle)) {
      return (
        <ScrollReveal
          key="categories"
          as="section"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          {categoriesTitle && (
            <h2 style={{ fontSize: "clamp(1.35rem, 2.4vw, 1.85rem)", marginBottom: "18px" }}>
              {categoriesTitle}
            </h2>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))",
              gap: "18px",
            }}
          >
            {carsCardTitle && (
              <TiltShowcaseCard maxTiltDeg={3.5} style={{ minWidth: 0 }}>
                <Link to="/catalogo?category=coches" className="vm-segment-portal">
                  <div style={{ display: "flex", alignItems: "center", gap: "16px", minWidth: 0 }}>
                    <img
                      src="/media/vehicles/taycan-performance.jpg"
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      style={{
                        width: "76px",
                        height: "58px",
                        objectFit: "cover",
                        borderRadius: "var(--vm-radius-md)",
                        border: "1px solid var(--vm-border-emerald)",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ margin: "0 0 5px", fontSize: "1.22rem" }}>{carsCardTitle}</h3>
                      {carsCardDesc && (
                        <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                          {carsCardDesc}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="vm-segment-portal-arrow" aria-hidden="true">
                    <ArrowRight size={19} />
                  </span>
                </Link>
              </TiltShowcaseCard>
            )}

            {motosCardTitle && (
              <TiltShowcaseCard maxTiltDeg={3.5} style={{ minWidth: 0 }}>
                <Link to="/catalogo?category=motos" className="vm-segment-portal">
                  <div style={{ display: "flex", alignItems: "center", gap: "16px", minWidth: 0 }}>
                    <img
                      src="/media/vehicles/ducati-panigale.jpg"
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      style={{
                        width: "76px",
                        height: "58px",
                        objectFit: "cover",
                        borderRadius: "var(--vm-radius-md)",
                        border: "1px solid var(--vm-border-emerald)",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ margin: "0 0 5px", fontSize: "1.22rem" }}>{motosCardTitle}</h3>
                      {motosCardDesc && (
                        <p style={{ margin: 0, color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                          {motosCardDesc}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="vm-segment-portal-arrow" aria-hidden="true">
                    <ArrowRight size={19} />
                  </span>
                </Link>
              </TiltShowcaseCard>
            )}
          </div>

          <div
            data-testid="vm-home-lifestyle-curators"
            aria-label="Selecciones por estilo de conducción"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 235px), 1fr))",
              gap: "12px",
              marginTop: "16px",
              minWidth: 0,
            }}
          >
            {[
              {
                badge: "260+ CV",
                title: "Gran Turismo y Deportivos",
                subtitle: "Respuesta dinámica, chasis afinado y emoción pura",
                to: "/catalogo?min_power=260&sort=power_desc",
              },
              {
                badge: "ZBE CERO · ECO",
                title: "Movilidad Urbana sin Restricciones",
                subtitle: "Híbridos y eléctricos con libre acceso al centro",
                to: "/catalogo?environmental_badge=ECO",
              },
              {
                badge: "Confort",
                title: "Gran Viaje Automático",
                subtitle: "Transmisión automática y kilometraje contenido",
                to: "/catalogo?transmission=automatico&max_mileage=45000",
              },
            ].map((curator) => (
              <TiltShowcaseCard key={curator.title} maxTiltDeg={2.4} style={{ minWidth: 0 }}>
                <SpotlightSurface
                  className="vm-card"
                  style={{ padding: 0, minWidth: 0, height: "100%", borderColor: "var(--vm-border-subtle)" }}
                >
                  <Link
                    to={curator.to}
                    style={{
                      display: "grid",
                      gap: "6px",
                      padding: "14px 16px",
                      textDecoration: "none",
                      color: "inherit",
                      height: "100%",
                      minWidth: 0,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <span
                        className="vm-mono"
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          color: "var(--vm-brand-accent)",
                          letterSpacing: "0.04em",
                        }}
                      >
                        {curator.badge}
                      </span>
                      <ArrowRight size={15} aria-hidden="true" style={{ color: "var(--vm-brand-accent)", flexShrink: 0 }} />
                    </div>
                    <strong style={{ fontSize: "0.96rem", color: "var(--vm-text-primary)" }}>
                      {curator.title}
                    </strong>
                    <span style={{ fontSize: "0.82rem", color: "var(--vm-text-secondary)", lineHeight: 1.45 }}>
                      {curator.subtitle}
                    </span>
                  </Link>
                </SpotlightSurface>
              </TiltShowcaseCard>
            ))}
          </div>

          <div
            className="vm-pill-rail"
            aria-label="Accesos directos de exploración rápida"
            style={{ marginTop: "16px" }}
          >
            {[
              { label: "Hasta 35.000 €", to: "/catalogo?max_price=35000" },
              { label: "Menos de 15.000 km", to: "/catalogo?max_mileage=15000" },
              { label: "Híbridos y Eléctricos", to: "/catalogo?fuel_type=electrico" },
              { label: "Cambio automático", to: "/catalogo?transmission=automatico" },
              { label: "Mayor potencia", to: "/catalogo?sort=power_desc" },
            ].map((shortcut) => (
              <Link
                key={shortcut.to}
                to={shortcut.to}
                className="vm-segment-pill"
                style={{ textDecoration: "none", fontSize: "0.8rem" }}
              >
                <span>{shortcut.label}</span>
                <ArrowRight size={13} aria-hidden="true" style={{ marginLeft: "6px", color: "var(--vm-brand-accent)" }} />
              </Link>
            ))}
          </div>
        </ScrollReveal>
      );
    }

    if (canonicalKey === "value_pillars" && showValuePillars) {
      const pillars = [
        {
          step: "01",
          icon: <Calculator size={20} aria-hidden="true" />,
          title: "Precio llave en mano sin sorpresas",
          desc: "Impuesto autonómico ITP o IVA, tasa oficial DGT, cuota financiera y coste anual calculados al instante en servidor.",
        },
        {
          step: "02",
          icon: <Compass size={20} aria-hidden="true" />,
          title: "Cercanía real y entrega en toda España",
          desc: "Filtra por distancia desde tu ciudad y consulta estimación inmediata de recogida personal o envío en portavehículos.",
        },
        {
          step: "03",
          icon: <FileCheck2 size={20} aria-hidden="true" />,
          title: "Operación guiada y borrador de contrato",
          desc: "Guía de revisión por motorización, hoja de compra segura paso a paso y borrador bilateral de compraventa o reserva.",
        },
      ];

      return (
        <section
          key="value_pillars"
          aria-label="Ventajas diferenciales de compra y venta"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
              gap: "16px",
            }}
          >
            {pillars.map((pillar, idx) => (
              <ScrollReveal key={pillar.title} delayMs={idx * 70}>
                <SpotlightSurface
                  className="vm-card"
                  style={{
                    height: "100%",
                    padding: "22px",
                    display: "grid",
                    alignContent: "start",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <span
                      style={{
                        width: "40px",
                        height: "40px",
                        borderRadius: "var(--vm-radius-md)",
                        backgroundColor: "rgba(16, 61, 43, 0.48)",
                        border: "1px solid var(--vm-border-emerald)",
                        color: "var(--vm-brand-accent)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {pillar.icon}
                    </span>
                    <span
                      className="vm-mono"
                      aria-hidden="true"
                      style={{
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        letterSpacing: "0.08em",
                        color: "var(--vm-text-muted)",
                      }}
                    >
                      {pillar.step}
                    </span>
                  </div>
                  <h2 style={{ margin: 0, fontSize: "1.08rem" }}>{pillar.title}</h2>
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--vm-text-secondary)" }}>
                    {pillar.desc}
                  </p>
                </SpotlightSurface>
              </ScrollReveal>
            ))}
          </div>

          <ScrollReveal delayMs={140} style={{ marginTop: "22px" }}>
            <div
              className="vm-card"
              style={{
                padding: "clamp(18px, 3vw, 24px)",
                display: "grid",
                gap: "16px",
                minWidth: 0,
                borderColor: "var(--vm-border-subtle)",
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
                <div>
                  <span
                    className="vm-mono"
                    style={{
                      fontSize: "0.75rem",
                      textTransform: "uppercase",
                      letterSpacing: "0.08em",
                      color: "var(--vm-brand-accent)",
                    }}
                  >
                    Recorrido guiado
                  </span>
                  <h2 style={{ margin: "2px 0 0", fontSize: "1.15rem" }}>
                    Cómo funciona la operación paso a paso
                  </h2>
                </div>

                <div
                  role="group"
                  aria-label="Seleccionar recorrido de compra o venta"
                  style={{ display: "flex", flexWrap: "wrap", gap: "6px", maxWidth: "100%" }}
                >
                  <button
                    type="button"
                    aria-pressed={journeyTrack === "buy"}
                    onClick={() => setJourneyTrack("buy")}
                    className={`vm-segment-pill${journeyTrack === "buy" ? " is-active" : ""}`}
                    style={{ maxWidth: "100%", whiteSpace: "normal", textAlign: "left" }}
                  >
                    Quiero comprar con seguridad
                  </button>
                  <button
                    type="button"
                    aria-pressed={journeyTrack === "sell"}
                    onClick={() => setJourneyTrack("sell")}
                    className={`vm-segment-pill${journeyTrack === "sell" ? " is-active" : ""}`}
                    style={{ maxWidth: "100%", whiteSpace: "normal", textAlign: "left" }}
                  >
                    Quiero vender mi vehículo
                  </button>
                </div>
              </div>

              <div
                key={journeyTrack}
                className="vm-surface-enter"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))",
                  gap: "12px",
                }}
              >
                {(journeyTrack === "buy"
                  ? [
                      {
                        num: "Paso 1",
                        title: "Compara con cifras reales",
                        desc: "Explora coches y motocicletas con cuota mensual, ITP autonómico y etiqueta DGT calculados en servidor.",
                      },
                      {
                        num: "Paso 2",
                        title: "Agenda visita o traslada propuesta",
                        desc: "Reserva horario disponible, revisa la guía mecánica por motorización o prepara una propuesta formal en 1 clic.",
                      },
                      {
                        num: "Paso 3",
                        title: "Cierra con borrador bilateral",
                        desc: "Descarga la hoja de compra segura y el contrato privado o acuerdo de señal adaptado a tu operación.",
                      },
                    ]
                  : [
                      {
                        num: "Paso 1",
                        title: "Tasación orientativa al instante",
                        desc: "Consulta la horquilla de venta ágil, recomendada y óptima antes de fijar el precio de tu anuncio.",
                      },
                      {
                        num: "Paso 2",
                        title: "Revisión editorial y publicación segura",
                        desc: "Completa la ficha viendo la tarjeta en tiempo real; nuestras subidas limpian metadatos EXIF de ubicación automáticamente.",
                      },
                      {
                        num: "Paso 3",
                        title: "Gestión ágil de visitas y ofertas",
                        desc: "Confirma citas con archivo de calendario (.ics) y responde consultas en un toque desde tu área privada.",
                      },
                    ]
                ).map((item) => (
                  <div key={item.num} className="vm-journey-step-card">
                    <span
                      className="vm-mono"
                      style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--vm-brand-accent)" }}
                    >
                      {item.num}
                    </span>
                    <strong style={{ fontSize: "0.96rem" }}>{item.title}</strong>
                    <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </ScrollReveal>
        </section>
      );
    }

    if (
      canonicalKey === "promo_banner" &&
      showPromo &&
      (home.promo_banner_title || home.promo_banner_body)
    ) {
      return (
        <ScrollReveal
          key="promo_banner"
          as="section"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          <SpotlightSurface
            className="vm-card"
            style={{
              padding: "clamp(22px, 3vw, 30px)",
              borderColor: "var(--vm-border-emerald)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "18px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: "14px", minWidth: 0 }}>
              <span
                aria-hidden="true"
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "var(--vm-radius-md)",
                  backgroundColor: "rgba(16, 61, 43, 0.52)",
                  border: "1px solid var(--vm-border-emerald)",
                  color: "var(--vm-brand-accent)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <ShieldCheck size={20} />
              </span>
              <div style={{ minWidth: 0 }}>
                {home.promo_banner_title && (
                  <h2 style={{ margin: "0 0 6px", fontSize: "1.35rem" }}>
                    {home.promo_banner_title}
                  </h2>
                )}
                {home.promo_banner_body && (
                  <p style={{ margin: 0, color: "var(--vm-text-secondary)" }}>
                    {home.promo_banner_body}
                  </p>
                )}
              </div>
            </div>
            {home.promo_banner_cta_label && (
              <Link to={home.promo_banner_cta_href || "/catalogo"} className="vm-btn vm-btn-primary">
                <span>{home.promo_banner_cta_label}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </SpotlightSurface>
        </ScrollReveal>
      );
    }

    if (canonicalKey === "faq" && showFaq && faqs.length > 0) {
      const faqHeading = uiLabel("home_faq_title", "Preguntas frecuentes");
      return (
        <ScrollReveal
          key="faq"
          as="section"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          {faqHeading && (
            <h2 style={{ fontSize: "clamp(1.35rem, 2.4vw, 1.8rem)", marginBottom: "18px" }}>
              {faqHeading}
            </h2>
          )}
          <div style={{ display: "grid", gap: "10px" }}>
            {faqs.slice(0, 6).map((item) => (
              <details key={item.id} className="vm-faq-details">
                <summary>
                  <span>{item.question}</span>
                  <ChevronDown size={18} aria-hidden="true" className="vm-faq-chevron" />
                </summary>
                <p style={{ margin: "10px 0 0", color: "var(--vm-text-secondary)" }}>
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </ScrollReveal>
      );
    }

    return null;
  };

  const orderedKeys =
    Array.isArray(home.sections_order) && home.sections_order.length > 0
      ? home.sections_order
      : ["hero", "featured_vehicles", "categories_showcase", "value_pillars", "promo_banner", "faq_section"];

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
  const effectiveValBrand = valuationBrands.some((b) => b.slug === valBrand)
    ? valBrand
    : valuationBrands[0]?.slug ?? "porsche";

  const [valRequestOpen, setValRequestOpen] = useState(false);
  const [valReqName, setValReqName] = useState("");
  const [valReqEmail, setValReqEmail] = useState("");
  const [valReqPhone, setValReqPhone] = useState("");
  const [valReqNotes, setValReqNotes] = useState("");
  const [valReqSending, setValReqSending] = useState(false);
  const [valReqFeedback, setValReqFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleRunHomeValuation = async (e: React.FormEvent) => {
    e.preventDefault();
    setValLoading(true);
    setValReqFeedback(null);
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
            fuel_type: valFuel || "gasolina",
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

  const handleSubmitValuationReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (valReqName || user?.full_name || "").trim();
    const cleanEmail = (valReqEmail || user?.email || "").trim();
    if (!cleanName || !cleanEmail) {
      setValReqFeedback({ ok: false, text: "Indica tu nombre y correo electrónico de contacto." });
      return;
    }
    setValReqSending(true);
    setValReqFeedback(null);
    try {
      const res = await apiRequest<{ reference_code: string }>("/api/v1/catalog/valuation-requests/", {
        method: "POST",
        body: {
          category_slug: valCategory,
          brand_slug: effectiveValBrand,
          model_name: valModel.trim() || "Modelo",
          year: Number(valYear) || 2023,
          mileage_km: Number(valKm) || 24000,
          power_cv: Number(valCv) || 250,
          fuel_type: valFuel || "gasolina",
          requester_name: cleanName,
          requester_email: cleanEmail,
          requester_phone: valReqPhone.trim(),
          notes: valReqNotes.trim(),
        },
      });
      setValReqFeedback({
        ok: true,
        text: `Solicitud registrada (${res.reference_code}). Administración revisará tu tasación.`,
      });
      setValRequestOpen(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vm:admin-ribbon-refresh"));
      }
    } catch {
      setValReqFeedback({ ok: false, text: "No se pudo registrar la solicitud de tasación." });
    } finally {
      setValReqSending(false);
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
    params.set("fuel", valFuel || "gasolina");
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
        <ScrollReveal
          as="section"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          <SpotlightSurface
            aria-label="Tasador orientativo para vender tu vehículo"
            className="vm-card"
            style={{
              padding: "clamp(18px, 3vw, 28px)",
              borderColor: "var(--vm-border-emerald)",
              display: "grid",
              gap: "16px",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "clamp(1.3rem, 2.4vw, 1.75rem)" }}>
                  ¿Piensas vender tu coche o moto? Tásalo en 10 segundos
                </h2>
                <p style={{ margin: "6px 0 0", color: "var(--vm-text-secondary)", fontSize: "0.92rem" }}>
                  Obtén al instante la horquilla real calculada en servidor y pasa directamente a tu solicitud de publicación con los datos precargados.
                </p>
              </div>
              <span
                className="vm-badge vm-badge-accent"
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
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
                <label
                  htmlFor="vm-val-cat"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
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
                <label
                  htmlFor="vm-val-brand"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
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
                <label
                  htmlFor="vm-val-model"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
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
                <label
                  htmlFor="vm-val-year"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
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
                <label
                  htmlFor="vm-val-km"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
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
                <label
                  htmlFor="vm-val-cv"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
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

              <div>
                <label
                  htmlFor="vm-val-fuel"
                  style={{ display: "block", fontSize: "0.78rem", color: "var(--vm-text-secondary)", marginBottom: "4px" }}
                >
                  Combustible a tasar
                </label>
                <select
                  id="vm-val-fuel"
                  className="vm-select"
                  value={valFuel}
                  onChange={(e) => {
                    setValFuel(e.target.value);
                    setValResult(null);
                  }}
                >
                  {(config.sections.catalog_schema.allowed_fuel_types?.length
                    ? config.sections.catalog_schema.allowed_fuel_types
                    : [
                        { value: "gasolina", label: "Gasolina" },
                        { value: "diesel", label: "Diésel" },
                        { value: "hibrido", label: "Híbrido" },
                        { value: "electrico", label: "Eléctrico" },
                      ]
                  ).map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="vm-btn vm-btn-primary"
                disabled={valLoading}
                style={{ width: "100%" }}
              >
                {valLoading ? "Tasando..." : "Calcular tasación orientativa"}
              </button>
            </form>

            {valResult && (
              <div
                role="status"
                className="vm-surface-enter"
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
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
                      Venta ágil
                    </div>
                    <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem", marginTop: "2px" }}>
                      {formatPrice(valResult.min_recommended_eur)}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "rgba(16, 61, 43, 0.42)",
                      border: "1px solid var(--vm-border-emerald)",
                    }}
                  >
                    <div style={{ fontSize: "0.76rem", color: "var(--vm-text-primary)", fontWeight: 600 }}>
                      Precio recomendado
                    </div>
                    <div
                      className="vm-mono"
                      style={{ fontWeight: 700, fontSize: "1.2rem", color: "var(--vm-accent-ink)", marginTop: "2px" }}
                    >
                      {formatPrice(valResult.ideal_recommended_eur)}
                    </div>
                    {typeof valResult.estimated_buyer_monthly_eur === "number" &&
                      valResult.estimated_buyer_monthly_eur > 0 && (
                        <div style={{ fontSize: "0.75rem", color: "var(--vm-text-secondary)", marginTop: "3px" }}>
                          Cuota comprador: desde {formatPrice(valResult.estimated_buyer_monthly_eur)}/mes
                        </div>
                      )}
                  </div>
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: "var(--vm-radius-sm)",
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <div style={{ fontSize: "0.76rem", color: "var(--vm-text-secondary)" }}>
                      Techo de mercado
                    </div>
                    <div className="vm-mono" style={{ fontWeight: 700, fontSize: "1.02rem", marginTop: "2px" }}>
                      {formatPrice(valResult.max_recommended_eur)}
                    </div>
                  </div>
                </div>

                <div
                  data-testid="vm-home-valuation-gauge"
                  style={{ display: "grid", gap: "6px" }}
                >
                  <div data-testid="vm-valuation-range-gauge" className="vm-valuation-gauge" aria-hidden="true">
                    <div className="vm-valuation-gauge-fill" />
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.75rem",
                      color: "var(--vm-text-secondary)",
                    }}
                  >
                    <span>Liquidez rápida</span>
                    <span style={{ color: "var(--vm-brand-accent)", fontWeight: 700 }}>Punto óptimo</span>
                    <span>Máximo mercado</span>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                  }}
                >
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--vm-text-secondary)" }}>
                    {valResult.explanation_es}
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <button
                      type="button"
                      className="vm-btn vm-btn-secondary"
                      aria-expanded={valRequestOpen}
                      onClick={() => setValRequestOpen((prev) => !prev)}
                    >
                      Solicitar revisión de tasación
                    </button>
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

                {valReqFeedback && (
                  <div
                    role="status"
                    style={{
                      padding: "10px 14px",
                      borderRadius: "var(--vm-radius-sm)",
                      border: `1px solid ${valReqFeedback.ok ? "var(--vm-border-emerald)" : "rgba(232, 106, 106, 0.45)"}`,
                      backgroundColor: valReqFeedback.ok ? "rgba(16, 61, 43, 0.28)" : "rgba(127, 29, 29, 0.24)",
                      fontSize: "0.84rem",
                      color: "var(--vm-text-primary)",
                    }}
                  >
                    {valReqFeedback.text}
                  </div>
                )}

                {valRequestOpen && (
                  <form
                    onSubmit={handleSubmitValuationReview}
                    style={{
                      display: "grid",
                      gap: "10px",
                      padding: "14px",
                      borderRadius: "var(--vm-radius-md)",
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-subtle)",
                    }}
                  >
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                        <label htmlFor="val-req-name" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                          Tu nombre
                        </label>
                        <input
                          id="val-req-name"
                          type="text"
                          className="vm-input"
                          value={valReqName}
                          onChange={(e) => setValReqName(e.target.value)}
                          placeholder={user?.full_name || "Nombre y apellidos"}
                          required={!user?.full_name}
                        />
                      </div>
                      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                        <label htmlFor="val-req-email" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                          Correo de contacto
                        </label>
                        <input
                          id="val-req-email"
                          type="email"
                          className="vm-input"
                          value={valReqEmail}
                          onChange={(e) => setValReqEmail(e.target.value)}
                          placeholder={user?.email || "tu@correo.es"}
                          required={!user?.email}
                        />
                      </div>
                      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                        <label htmlFor="val-req-phone" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                          Teléfono (opcional)
                        </label>
                        <input
                          id="val-req-phone"
                          type="tel"
                          className="vm-input"
                          value={valReqPhone}
                          onChange={(e) => setValReqPhone(e.target.value)}
                          placeholder="+34 600 000 000"
                        />
                      </div>
                    </div>
                    <div style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                      <label htmlFor="val-req-notes" style={{ fontSize: "0.78rem", color: "var(--vm-text-secondary)" }}>
                        Estado o equipamiento relevante (opcional)
                      </label>
                      <input
                        id="val-req-notes"
                        type="text"
                        className="vm-input"
                        value={valReqNotes}
                        onChange={(e) => setValReqNotes(e.target.value)}
                        placeholder="Ej.: libro oficial al día, único propietario, neumáticos nuevos..."
                      />
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                      <button
                        type="submit"
                        className="vm-btn vm-btn-primary"
                        disabled={valReqSending}
                      >
                        {valReqSending ? "Enviando..." : "Enviar tasación a revisión"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </SpotlightSurface>
        </ScrollReveal>
      )}

      {recentVehicles.length > 0 && (
        <ScrollReveal
          as="section"
          className="vm-container"
          style={{ paddingBottom: "clamp(2rem, 5vw, 4rem)" }}
        >
          <div
            aria-label="Vehículos vistos recientemente"
            style={{ display: "grid", gap: "18px" }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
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
            <div className="vm-catalog-grid vm-stagger-grid">
              {recentVehicles.map((vehicle) => (
                <VehicleCard
                  key={`recent-${vehicle.public_id}`}
                  vehicle={vehicle}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          </div>
        </ScrollReveal>
      )}
    </div>
  );
};
