import React from "react";
import { Link } from "react-router-dom";
import { usePlatform } from "../context/PlatformContext";

export const Footer: React.FC = () => {
  const { config } = usePlatform();
  const vis = config.sections.visual_identity;
  const content = config.sections.content_pages;
  const corp = content.corporate_info;

  return (
    <footer
      style={{
        marginTop: "var(--vm-space-8)",
        background: "linear-gradient(180deg, #071C15 0%, #050706 100%)",
        borderTop: "1px solid var(--vm-border-subtle)",
        paddingBlock: "var(--vm-space-7)",
      }}
    >
      <div
        className="vm-container"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
          gap: "var(--vm-space-6)",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
            <span
              aria-hidden="true"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "34px",
                height: "34px",
                borderRadius: "var(--vm-radius-sm)",
                background: "#103D2B",
                border: "1px solid rgba(53, 200, 121, 0.4)",
                color: "var(--vm-brand-accent)",
                fontFamily: "var(--vm-font-display)",
                fontWeight: 800,
                fontSize: "0.85rem",
              }}
            >
              {vis.brand_monogram}
            </span>
            <span
              style={{
                fontFamily: "var(--vm-font-display)",
                fontSize: "1.125rem",
                fontWeight: 700,
                color: "var(--vm-text-primary)",
              }}
            >
              {vis.brand_name}
            </span>
          </div>
          <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginBottom: "10px" }}>
            {vis.brand_tagline}
          </p>
          <p style={{ color: "var(--vm-text-muted)", fontSize: "0.84rem", marginBottom: 0 }}>
            {corp.headquarters_address}
          </p>
        </div>

        <div>
          <h2 style={{ fontSize: "0.95rem", marginTop: 0, marginBottom: "14px", color: "var(--vm-text-primary)" }}>
            Colecciones y compraventa
          </h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "10px" }}>
            <li>
              <Link to="/catalogo" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                Catálogo general de vehículos
              </Link>
            </li>
            <li>
              <Link to="/catalogo?category=coches" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                Automóviles seleccionados
              </Link>
            </li>
            <li>
              <Link to="/catalogo?category=motos" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                Motocicletas de ingeniería
              </Link>
            </li>
            <li>
              <Link to="/comparar" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                Comparador técnico multicriterio
              </Link>
            </li>
            <li>
              <Link to="/mi-cuenta" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                Centro de control y venta guiada
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 style={{ fontSize: "0.95rem", marginTop: 0, marginBottom: "14px", color: "var(--vm-text-primary)" }}>
            Transparencia y marco legal
          </h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "10px" }}>
            {content.footer_links.map((item) => (
              <li key={item.href + item.label}>
                <Link to={item.href} style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/ayuda" style={{ color: "var(--vm-brand-accent)", fontSize: "0.9rem", fontWeight: 600 }}>
                Guía práctica de uso paso a paso
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 style={{ fontSize: "0.95rem", marginTop: 0, marginBottom: "14px", color: "var(--vm-text-primary)" }}>
            Atención personalizada
          </h2>
          <p className="vm-mono" style={{ color: "var(--vm-text-primary)", fontSize: "0.92rem", marginBottom: "6px" }}>
            {corp.contact_phone}
          </p>
          <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginBottom: "6px" }}>
            {corp.contact_email}
          </p>
          <p style={{ color: "var(--vm-text-muted)", fontSize: "0.84rem", marginBottom: 0 }}>
            {corp.business_hours}
          </p>
        </div>
      </div>

      <div
        className="vm-container"
        style={{
          marginTop: "var(--vm-space-6)",
          paddingTop: "var(--vm-space-4)",
          borderTop: "1px solid var(--vm-border-subtle)",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: "12px",
          fontSize: "0.8125rem",
          color: "var(--vm-text-muted)",
        }}
      >
        <span>© {new Date().getFullYear()} {vis.brand_name}. Todos los derechos reservados.</span>
        <span>{corp.legal_entity_placeholder}</span>
      </div>
    </footer>
  );
};
