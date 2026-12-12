import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search } from "lucide-react";
import { apiRequest } from "../../api/client";
import { ResponsiveImage } from "../../components/ResponsiveImage";
import { SimpleVehicleCard } from "../../components/SimpleVehicleCard";
import { usePlatform } from "../../context/PlatformContext";
import type { VehicleListing } from "../../types/domain";

export const SimpleHomePage: React.FC = () => {
  const { config } = usePlatform();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [listings, setListings] = useState<VehicleListing[]>([]);
  const [loading, setLoading] = useState(true);
  const vis = config.sections.visual_identity;

  useEffect(() => {
    document.title = (vis.brand_name || "VÉRTICE Motors") + " — Compraventa de coches y motos";
  }, [vis.brand_name]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ results?: VehicleListing[] }>("/api/v1/catalog/listings/?page_size=6&sort=-published_at")
      .then((data) => {
        if (active) setListings(Array.isArray(data.results) ? data.results : []);
      })
      .catch(() => {
        if (active) setListings([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = query.trim();
    navigate(clean ? "/catalogo?q=" + encodeURIComponent(clean) : "/catalogo");
  };

  return (
    <div className="vm-simple-main">
      <section className="vm-simple-hero">
        <div className="vm-container vm-simple-hero-grid">
          <div className="vm-simple-hero-copy">
            <h1 className="vm-simple-title">
              {config.sections.homepage.simple_hero_title || "Encuentra tu próximo vehículo."}
            </h1>
            <p className="vm-simple-subtitle">
              {config.sections.homepage.simple_hero_subtitle ||
                "Consulta el catálogo y solicita información del coche o la moto que te interese. Te contactamos directamente."}
            </p>

            <form className="vm-simple-search" onSubmit={submitSearch} role="search">
              <label htmlFor="simple-home-search" className="sr-only">
                Buscar vehículo
              </label>
              <input
                id="simple-home-search"
                className="vm-input"
                type="search"
                placeholder="Marca, modelo o ciudad"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button type="submit" className="vm-btn vm-btn-primary">
                <Search size={17} aria-hidden="true" />
                <span>Buscar</span>
              </button>
            </form>

            <div className="vm-simple-quicklinks">
              <Link to="/catalogo?category=coches" className="vm-btn vm-btn-ghost vm-btn-sm">
                Coches
              </Link>
              <Link to="/catalogo?category=motos" className="vm-btn vm-btn-ghost vm-btn-sm">
                Motos
              </Link>
              <Link to="/catalogo" className="vm-btn vm-btn-ghost vm-btn-sm">
                Ver todo el catálogo
              </Link>
            </div>
          </div>

          <div className="vm-simple-hero-visual" aria-hidden="true">
            <ResponsiveImage
              src="/media/vehicles/porsche-911-gt.jpg"
              alt=""
              sizes="(max-width: 900px) 100vw, 44vw"
              widths={[760, 1100]}
              loading="eager"
              fetchPriority="high"
            />
            <div className="vm-simple-hero-visual-caption">
              <span>Selección VÉRTICE</span>
              <strong>Coches y motos revisados</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="vm-container vm-simple-section" aria-labelledby="simple-latest-title">
        <div className="vm-simple-section-head">
          <div>
            <h2 id="simple-latest-title" className="vm-simple-section-title">
              Últimos vehículos
            </h2>
            <p className="vm-simple-section-subtitle">Selección reciente del catálogo.</p>
          </div>
          <Link to="/catalogo" className="vm-simple-text-link">
            Ver catálogo <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        {loading ? (
          <div className="vm-simple-grid" aria-hidden="true">
            {[1, 2, 3].map((item) => (
              <div key={item} className="vm-skeleton vm-simple-card-skeleton" />
            ))}
          </div>
        ) : listings.length > 0 ? (
          <div className="vm-simple-grid">
            {listings.map((vehicle) => (
              <SimpleVehicleCard key={vehicle.public_id} vehicle={vehicle} />
            ))}
          </div>
        ) : (
          <div className="vm-simple-empty">Todavía no hay vehículos publicados.</div>
        )}
      </section>
    </div>
  );
};
