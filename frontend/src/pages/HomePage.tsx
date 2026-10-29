import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Calculator, Calendar, CheckCircle2, ChevronDown, Search, ShieldCheck } from "lucide-react";
import { apiRequest } from "../api/client";
import { usePlatform } from "../context/PlatformContext";
import { useAuth } from "../context/AuthContext";
import type { CatalogPulseResponse, FaqItem, PaginatedResponse, VehicleListing } from "../types/domain";
import { VehicleCard } from "../components/VehicleCard";

export const HomePage: React.FC = () => {
  const { config, metadata, isFeatureEnabled, formatPrice, uiLabel } = usePlatform();
  const { user } = useAuth();
  const navigate = useNavigate();

  const home = config.sections.homepage;
  const [featured, setFeatured] = useState<VehicleListing[]>([]);
  const [pulse, setPulse] = useState<CatalogPulseResponse | null>(null);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [openFaqId, setOpenFaqId] = useState<number | null>(null);

  const [quickCategory, setQuickCategory] = useState("");
  const [quickBrand, setQuickBrand] = useState("");
  const [quickQuery, setQuickQuery] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<PaginatedResponse<VehicleListing>>(
          "/api/v1/catalog/listings/?featured=1&page_size=6"
        );
        setFeatured(res.results);
      } catch {
        setFeatured([]);
      }
      try {
        const pulseRes = await apiRequest<CatalogPulseResponse>("/api/v1/catalog/pulse/");
        setPulse(pulseRes);
      } catch {
        setPulse(null);
      }
      try {
        const faqRes = await apiRequest<{ results: FaqItem[] }>("/api/v1/cms/faqs/");
        setFaqs(faqRes.results);
      } catch {
        setFaqs([]);
      }
    })();
  }, []);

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
      setFeatured((prev) =>
        prev.map((v) => (v.public_id === publicId ? { ...v, is_favorited: res.favorited } : v))
      );
    } catch {
      // Ignorado si módulo desactivado
    }
  };

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (quickCategory) params.set("category", quickCategory);
    if (quickBrand) params.set("brand", quickBrand);
    if (quickQuery.trim()) params.set("q", quickQuery.trim());
    navigate(`/catalogo?${params.toString()}`);
  };

  const renderSection = (sectionKey: string) => {
    if (home.sections_visibility?.[sectionKey] === false) return null;

    switch (sectionKey) {
      case "hero":
        return (
          <section
            key="hero"
            style={{
              paddingBlock: "var(--vm-space-6)",
              borderBottom: "1px solid var(--vm-border-subtle)",
            }}
          >
            <div className="vm-container vm-hero-grid">
              <div>
                <h1 style={{ marginBottom: "14px" }}>{home.hero_title}</h1>
                <p style={{ fontSize: "1.05rem", color: "var(--vm-text-secondary)", marginBottom: "22px" }}>
                  {home.hero_subtitle}
                </p>

                <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "24px" }}>
                  <Link to={home.hero_primary_cta_href || "/catalogo"} className="vm-btn vm-btn-primary">
                    <span>{home.hero_primary_cta_label}</span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                  <Link to={home.hero_secondary_cta_href || "/mi-cuenta"} className="vm-btn vm-btn-secondary">
                    {home.hero_secondary_cta_label}
                  </Link>
                </div>

                {home.show_quick_search && isFeatureEnabled("catalog_public") && (
                  <form
                    onSubmit={handleQuickSearch}
                    aria-label="Búsqueda rápida de vehículos"
                    className="vm-hero-search-bar"
                    style={{
                      backgroundColor: "var(--vm-bg-surface)",
                      border: "1px solid var(--vm-border-strong)",
                      borderRadius: "var(--vm-radius-lg)",
                      padding: "16px",
                    }}
                  >
                    <div className="vm-field">
                      <label htmlFor="qs-category" className="vm-label">
                        Tipo
                      </label>
                      <select
                        id="qs-category"
                        className="vm-select"
                        value={quickCategory}
                        onChange={(e) => setQuickCategory(e.target.value)}
                      >
                        <option value="">Coches y Motos</option>
                        {metadata.categories.map((cat) => (
                          <option key={cat.slug} value={cat.slug}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="vm-field">
                      <label htmlFor="qs-brand" className="vm-label">
                        Marca
                      </label>
                      <select
                        id="qs-brand"
                        className="vm-select"
                        value={quickBrand}
                        onChange={(e) => setQuickBrand(e.target.value)}
                      >
                        <option value="">Todas</option>
                        {metadata.brands
                          .filter((b) => !quickCategory || b.category_slugs.includes(quickCategory))
                          .map((b) => (
                            <option key={b.slug} value={b.slug}>
                              {b.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="vm-field vm-hero-search-query">
                      <label htmlFor="qs-query" className="vm-label">
                        Modelo o ciudad
                      </label>
                      <input
                        id="qs-query"
                        type="search"
                        className="vm-input"
                        placeholder={uiLabel("search_placeholder", "Ej. 911, Panigale, Madrid")}
                        value={quickQuery}
                        onChange={(e) => setQuickQuery(e.target.value)}
                      />
                    </div>

                    <div className="vm-hero-search-submit" style={{ display: "flex", alignItems: "flex-end" }}>
                      <button type="submit" className="vm-btn vm-btn-primary" style={{ width: "100%" }}>
                        <Search size={17} aria-hidden="true" />
                        <span>Buscar</span>
                      </button>
                    </div>
                  </form>
                )}

                {isFeatureEnabled("catalog_public") && (
                  <div
                    aria-label="Accesos directos populares"
                    style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "14px" }}
                  >
                    <Link to="/catalogo?category=coches" className="vm-quick-chip">
                      Ver coches
                    </Link>
                    <Link to="/catalogo?category=motos" className="vm-quick-chip">
                      Ver motos
                    </Link>
                    <Link to="/catalogo?max_price=40000" className="vm-quick-chip">
                      Hasta 40.000 €
                    </Link>
                    <Link to="/catalogo?transmission=automatico" className="vm-quick-chip">
                      Cambio automático
                    </Link>
                    <Link to="/concesionarios" className="vm-quick-chip">
                      Concesionarios oficiales
                    </Link>
                    <Link to="/ayuda" className="vm-quick-chip">
                      ¿Cómo funciona? Guía fácil
                    </Link>
                  </div>
                )}
              </div>

              <div
                style={{
                  borderRadius: "var(--vm-radius-lg)",
                  overflow: "hidden",
                  border: "1px solid var(--vm-border-strong)",
                  backgroundColor: "var(--vm-bg-surface)",
                }}
              >
                <div style={{ aspectRatio: "16 / 10", backgroundColor: "var(--vm-bg-elevated)" }}>
                  <img
                    src={home.hero_image_url || "/media/vehicles/porsche-911-gt.jpg"}
                    alt="Vehículo destacado en el showroom de VÉRTICE Motors"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>
                <div
                  style={{
                    padding: "14px 18px",
                    borderTop: "1px solid var(--vm-border-subtle)",
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: "0.925rem" }}>
                      Showroom Seleccionado VÉRTICE
                    </div>
                    <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                      Kilometraje contrastado · Impuestos ITP/IVA y cuota calculados al instante
                    </div>
                  </div>
                  <span className="vm-badge vm-badge-accent">
                    {pulse?.published_total ? `${pulse.published_total} unidades activas` : "Verificación activa"}
                  </span>
                </div>
              </div>
            </div>

            <div className="vm-container" style={{ marginTop: "var(--vm-space-6)" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "14px",
                  paddingTop: "var(--vm-space-5)",
                  borderTop: "1px solid var(--vm-border-subtle)",
                }}
              >
                <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <ShieldCheck size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>Anuncios revisados</div>
                    <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
                      Datos claros y fotografías verificadas antes de publicarse.
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <Calculator size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>Precio llave en mano</div>
                    <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
                      Impuestos autonómicos, tasa DGT y cuota mensual calculados al instante.
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <Calendar size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>Visita o videollamada</div>
                    <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
                      Reserva día y hora para ver o probar el vehículo cómodamente.
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <CheckCircle2 size={20} style={{ color: "var(--vm-accent-ink)", flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>Fácil para cualquiera</div>
                    <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)" }}>
                      Sin tecnicismos, con comunicación cifrada y guía paso a paso.
                    </div>
                  </div>
                </div>
              </div>

              {/* Accesos directos intuitivos por necesidad cotidiana */}
              <div style={{ paddingTop: "var(--vm-space-4)" }}>
                <div style={{ fontSize: "0.825rem", color: "var(--vm-text-secondary)", marginBottom: "10px", fontWeight: 600 }}>
                  Encuentra rápido según lo que necesitas hoy:
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <Link to="/catalogo?advisor=1" className="vm-btn vm-btn-primary vm-btn-sm">
                    ¿No sabes cuál elegir? Asesor en 3 pasos
                  </Link>
                  <Link to="/catalogo?environmental_badge=ECO" className="vm-btn vm-btn-secondary vm-btn-sm">
                    Circular libre por ciudad (Etiqueta ECO / CERO)
                  </Link>
                  <Link to="/catalogo?max_monthly_eur=350" className="vm-btn vm-btn-secondary vm-btn-sm">
                    Cuota cómoda hasta 350 €/mes
                  </Link>
                  <Link to="/catalogo?category=motos" className="vm-btn vm-btn-secondary vm-btn-sm">
                    Motos revisadas listas para estrenar
                  </Link>
                  <Link to="/concesionarios" className="vm-btn vm-btn-secondary vm-btn-sm">
                    Exposiciones de concesionarios verificados
                  </Link>
                </div>
              </div>

              {pulse && typeof pulse.published_total === "number" && (
                <div
                  style={{
                    marginTop: "var(--vm-space-4)",
                    padding: "16px",
                    borderRadius: "var(--vm-radius-lg)",
                    backgroundColor: "var(--vm-bg-surface)",
                    border: "1px solid var(--vm-border-subtle)",
                    display: "grid",
                    gap: "14px",
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <div className="vm-mono" style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                        {pulse.published_total}
                      </div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                        Vehículos verificados disponibles
                      </div>
                    </div>
                    <div>
                      <div className="vm-mono" style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                        {pulse.dgt_eco_zero_count ?? 0}
                      </div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                        Unidades con distintivo DGT CERO o ECO
                      </div>
                    </div>
                    {pulse.min_monthly_from_eur ? (
                      <div>
                        <div className="vm-mono" style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                          Desde {formatPrice(pulse.min_monthly_from_eur)}/mes
                        </div>
                        <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                          Financiación orientativa sin compromiso
                        </div>
                      </div>
                    ) : null}
                    <div>
                      <div className="vm-mono" style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--vm-accent-ink)" }}>
                        {pulse.verified_dealers_count ?? 0}
                      </div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--vm-text-secondary)" }}>
                        Concesionarios oficiales y especialistas
                      </div>
                    </div>
                  </div>

                  {(pulse.price_drop_highlights ?? []).length > 0 && (
                    <div style={{ borderTop: "1px solid var(--vm-border-subtle)", paddingTop: "12px" }}>
                      <div style={{ fontWeight: 600, fontSize: "0.9rem", marginBottom: "8px" }}>
                        Oportunidades con rebaja reciente de precio
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "10px" }}>
                        {(pulse.price_drop_highlights ?? []).map((item) => (
                          <Link
                            key={item.slug}
                            to={`/vehiculo/${item.slug}`}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "10px",
                              padding: "10px 12px",
                              borderRadius: "var(--vm-radius-md)",
                              backgroundColor: "var(--vm-bg-elevated)",
                              border: "1px solid var(--vm-border-subtle)",
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{item.title}</div>
                              <div className="vm-mono" style={{ fontSize: "0.8rem", color: "var(--vm-text-secondary)" }}>
                                Antes {formatPrice(item.previous_price_eur)} · Ahora{" "}
                                <strong style={{ color: "var(--vm-accent-ink)" }}>{formatPrice(item.new_price_eur)}</strong>
                              </div>
                            </div>
                            <span className="vm-badge vm-badge-accent">-{formatPrice(item.drop_eur)}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        );

      case "featured_vehicles":
        if (!isFeatureEnabled("featured_vehicles") || featured.length === 0) return null;
        return (
          <section key="featured_vehicles" className="vm-container" style={{ paddingTop: "var(--vm-space-7)" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: "16px",
                marginBottom: "var(--vm-space-5)",
              }}
            >
              <div>
                <h2 style={{ marginTop: 0 }}>Unidades seleccionadas en venta</h2>
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                  Coches y motocicletas con especificaciones contrastadas y disponibilidad inmediata.
                </p>
              </div>
              <Link to="/catalogo" className="vm-btn vm-btn-secondary vm-btn-sm">
                Ver todo el inventario
              </Link>
            </div>

            <div className="vm-vehicle-grid">
              {featured.map((vehicle) => (
                <VehicleCard
                  key={vehicle.public_id}
                  vehicle={vehicle}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          </section>
        );

      case "categories_showcase":
        return (
          <section key="categories_showcase" className="vm-container" style={{ paddingTop: "var(--vm-space-8)" }}>
            <h2 style={{ marginTop: 0, marginBottom: "var(--vm-space-5)" }}>Explore por especialidad</h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                gap: "var(--vm-space-5)",
              }}
            >
              <Link
                to="/catalogo?category=coches"
                style={{
                  display: "grid",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-subtle)",
                  borderRadius: "var(--vm-radius-lg)",
                  overflow: "hidden",
                }}
              >
                <div style={{ aspectRatio: "16 / 9" }}>
                  <img
                    src="/media/vehicles/taycan-performance.jpg"
                    alt="Colección de coches deportivos, berlinas y SUV"
                    loading="lazy"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>
                <div style={{ padding: "var(--vm-space-5)" }}>
                  <h3 style={{ marginBottom: "8px" }}>Coches</h3>
                  <p style={{ color: "var(--vm-text-secondary)", marginBottom: "12px" }}>
                    Coupés deportivos, berlinas ejecutivas, familiares de altas prestaciones y SUV híbridos o eléctricos.
                  </p>
                  <span style={{ fontWeight: 600, color: "var(--vm-accent-ink)" }}>Explorar coches</span>
                </div>
              </Link>

              <Link
                to="/catalogo?category=motos"
                style={{
                  display: "grid",
                  backgroundColor: "var(--vm-bg-surface)",
                  border: "1px solid var(--vm-border-subtle)",
                  borderRadius: "var(--vm-radius-lg)",
                  overflow: "hidden",
                }}
              >
                <div style={{ aspectRatio: "16 / 9" }}>
                  <img
                    src="/media/vehicles/ducati-panigale.jpg"
                    alt="Colección de motocicletas deportivas, trail y clásicas modernas"
                    loading="lazy"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>
                <div style={{ padding: "var(--vm-space-5)" }}>
                  <h3 style={{ marginBottom: "8px" }}>Motos</h3>
                  <p style={{ color: "var(--vm-text-secondary)", marginBottom: "12px" }}>
                    Superbikes, adventure touring, naked de media y alta cilindrada y ediciones café racer.
                  </p>
                  <span style={{ fontWeight: 600, color: "var(--vm-accent-ink)" }}>Explorar motos</span>
                </div>
              </Link>
            </div>
          </section>
        );

      case "value_pillars":
        return (
          <section key="value_pillars" className="vm-container" style={{ paddingTop: "var(--vm-space-8)" }}>
            <h2 style={{ marginTop: 0, marginBottom: "var(--vm-space-5)" }}>
              Criterios operativos de VÉRTICE Motors
            </h2>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: "var(--vm-space-5)",
                borderTop: "1px solid var(--vm-border-subtle)",
                paddingTop: "var(--vm-space-5)",
              }}
            >
              <div>
                <h3 style={{ fontSize: "1.125rem" }}>Ficha técnica estructurada</h3>
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                  Cada coche o motocicleta declara kilometraje, potencia, año, distintivo ambiental o cilindrada bajo validación en servidor.
                </p>
              </div>
              <div>
                <h3 style={{ fontSize: "1.125rem" }}>Moderación y trazabilidad</h3>
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                  Las publicaciones pasan por controles de calidad documental y fotográfica, diferenciando unidades activas, pausadas y vendidas.
                </p>
              </div>
              <div>
                <h3 style={{ fontSize: "1.125rem" }}>Trato directo y transparente</h3>
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
                  Comunicación verificada con concesionarios profesionales y vendedores particulares sin comisiones ocultas al comprador.
                </p>
              </div>
            </div>
          </section>
        );

      case "promo_banner":
        if (!isFeatureEnabled("promotional_banners") || !home.promo_banner_enabled) return null;
        return (
          <section key="promo_banner" className="vm-container" style={{ paddingTop: "var(--vm-space-8)" }}>
            <div
              style={{
                backgroundColor: "var(--vm-brand-forest)",
                border: "1px solid var(--vm-border-strong)",
                borderRadius: "var(--vm-radius-lg)",
                padding: "var(--vm-space-6)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--vm-space-5)",
              }}
            >
              <div>
                <h2 style={{ marginTop: 0, marginBottom: "8px" }}>{home.promo_banner_title}</h2>
                <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>{home.promo_banner_body}</p>
              </div>
              <Link to={home.promo_banner_cta_href || "/catalogo"} className="vm-btn vm-btn-primary">
                {home.promo_banner_cta_label}
              </Link>
            </div>
          </section>
        );

      case "faq_section":
        if (faqs.length === 0) return null;
        return (
          <section key="faq_section" className="vm-container" style={{ paddingTop: "var(--vm-space-8)" }}>
            <h2 style={{ marginTop: 0, marginBottom: "var(--vm-space-5)" }}>Preguntas frecuentes</h2>
            <div style={{ borderTop: "1px solid var(--vm-border-subtle)" }}>
              {faqs.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div
                    key={item.id}
                    style={{
                      borderBottom: "1px solid var(--vm-border-subtle)",
                      paddingBlock: "16px",
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: "1.0625rem" }}>
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                        aria-expanded={isOpen}
                        style={{
                          width: "100%",
                          background: "none",
                          border: 0,
                          padding: "6px 0",
                          color: "var(--vm-text-primary)",
                          fontFamily: "var(--vm-font-display)",
                          fontSize: "1.0625rem",
                          fontWeight: 600,
                          textAlign: "left",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "16px",
                        }}
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          size={18}
                          aria-hidden="true"
                          style={{
                            transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                            transition: "transform 160ms var(--vm-ease-out)",
                            flexShrink: 0,
                          }}
                        />
                      </button>
                    </h3>
                    {isOpen && (
                      <p style={{ color: "var(--vm-text-secondary)", marginTop: "10px", marginBottom: 0 }}>
                        {item.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return <div>{(home.sections_order || []).map((sec) => renderSection(sec))}</div>;
};
