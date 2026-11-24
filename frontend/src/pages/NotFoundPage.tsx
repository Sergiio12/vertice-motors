import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Car, Compass, HelpCircle, Search } from "lucide-react";
import { SpotlightSurface } from "../components/MotionPrimitives";

export const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  useEffect(() => {
    document.title = "Página no encontrada — VÉRTICE Motors";
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    navigate(clean ? `/catalogo?q=${encodeURIComponent(clean)}` : "/catalogo");
  };

  return (
    <div className="vm-container" style={{ paddingTop: "var(--vm-space-7)", paddingBottom: "var(--vm-space-6)" }}>
      <SpotlightSurface
        className="vm-panel vm-surface-enter"
        style={{
          maxWidth: "780px",
          margin: "0 auto",
          padding: "clamp(24px, 4vw, 44px)",
          display: "grid",
          gap: "20px",
          border: "1px solid var(--vm-border-emerald)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span className="vm-badge vm-badge-accent">Enlace no disponible · 404</span>
          <span style={{ fontSize: "0.875rem", color: "var(--vm-text-secondary)" }}>
            Puede que el anuncio haya finalizado o que la dirección esté incompleta
          </span>
        </div>

        <div>
          <h1 style={{ margin: "0 0 10px" }}>No hemos encontrado esta página</h1>
          <p style={{ color: "var(--vm-text-secondary)", marginBottom: 0 }}>
            No te preocupes: puedes buscar directamente la marca, el modelo o la ciudad que te interese o volver en un clic a las secciones principales de VÉRTICE Motors.
          </p>
        </div>

        <form
          onSubmit={handleSearch}
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "10px",
            alignItems: "center",
            padding: "14px",
            borderRadius: "var(--vm-radius-md)",
            backgroundColor: "var(--vm-bg-elevated)",
            border: "1px solid var(--vm-border-subtle)",
          }}
        >
          <label htmlFor="nf-search" className="vm-sr-only" style={{ position: "absolute", left: "-9999px" }}>
            Buscar vehículo por marca, modelo o ciudad
          </label>
          <input
            id="nf-search"
            type="search"
            className="vm-input"
            placeholder="Busca aquí: ej. Porsche Taycan, BMW GS, Madrid, Cáceres..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: "1 1 260px", minWidth: 0 }}
          />
          <button type="submit" className="vm-btn vm-btn-primary">
            <Search size={17} aria-hidden="true" />
            <span>Buscar en el catálogo</span>
          </button>
        </form>

        <div
          data-testid="vm-404-quick-searches"
          aria-label="Búsquedas frecuentes recomendadas"
          className="vm-pill-rail"
          style={{ gap: "8px" }}
        >
          {[
            { label: "Etiqueta ECO y 0 Emisiones", to: "/catalogo?dgt_badge=ECO" },
            { label: "Cambio automático", to: "/catalogo?transmission=automatico" },
            { label: "Hasta 35.000 €", to: "/catalogo?max_price=35000" },
            { label: "Menos de 20.000 km", to: "/catalogo?max_km=20000" },
          ].map((pill) => (
            <Link
              key={pill.to}
              to={pill.to}
              className="vm-segment-pill"
              style={{ textDecoration: "none", fontSize: "0.8rem" }}
            >
              {pill.label}
            </Link>
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", paddingTop: "4px" }}>
          <Link to="/catalogo" className="vm-btn vm-btn-primary">
            <Compass size={17} aria-hidden="true" />
            <span>Ver catálogo de vehículos</span>
          </Link>
          <Link to="/catalogo?category=coches" className="vm-btn vm-btn-secondary">
            <Car size={17} aria-hidden="true" />
            <span>Explorar coches</span>
          </Link>
          <Link to="/catalogo?category=motos" className="vm-btn vm-btn-secondary">
            <span>Explorar motos</span>
          </Link>
          <Link to="/" className="vm-btn vm-btn-secondary">
            <ArrowLeft size={17} aria-hidden="true" />
            <span>Volver a la portada</span>
          </Link>
          <Link to="/ayuda" className="vm-btn vm-btn-secondary">
            <HelpCircle size={17} aria-hidden="true" />
            <span>Abrir guía práctica paso a paso</span>
          </Link>
        </div>
      </SpotlightSurface>
    </div>
  );
};
