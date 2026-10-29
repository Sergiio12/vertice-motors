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
        backgroundColor: "var(--vm-bg-surface)",
        borderTop: "1px solid var(--vm-border-subtle)",
        paddingBlock: "var(--vm-space-7)",
      }}
    >
      <div
        className="vm-container"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "var(--vm-space-6)",
        }}
      >
        <div>
          <div
            style={{
              fontFamily: "var(--vm-font-display)",
              fontSize: "1.125rem",
              fontWeight: 700,
              marginBottom: "8px",
            }}
          >
            {vis.brand_name}
          </div>
          <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
            {vis.brand_tagline}
          </p>
          <p style={{ color: "var(--vm-text-muted)", fontSize: "0.875rem", marginBottom: 0 }}>
            {corp.headquarters_address}
          </p>
        </div>

        <div>
          <h2 style={{ fontSize: "1rem", marginTop: 0, marginBottom: "12px" }}>Explorar</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "10px" }}>
            <li>
              <Link to="/catalogo?category=coches" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Coches verificados
              </Link>
            </li>
            <li>
              <Link to="/catalogo?category=motos" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Motocicletas seleccionadas
              </Link>
            </li>
            <li>
              <Link to="/concesionarios" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Concesionarios verificados
              </Link>
            </li>
            <li>
              <Link to="/mi-cuenta" style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                Área de clientes y vendedores
              </Link>
            </li>
            <li>
              <Link to="/ayuda" style={{ color: "var(--vm-accent-ink)", fontSize: "0.9375rem", fontWeight: 600 }}>
                Guía práctica de uso (paso a paso)
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 style={{ fontSize: "1rem", marginTop: 0, marginBottom: "12px" }}>Información y marco legal</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "10px" }}>
            {content.footer_links.map((item) => (
              <li key={item.href + item.label}>
                <Link to={item.href} style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem" }}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 style={{ fontSize: "1rem", marginTop: 0, marginBottom: "12px" }}>Atención directa</h2>
          <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", marginBottom: "6px" }}>
            {corp.contact_phone}
          </p>
          <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9375rem", marginBottom: "6px" }}>
            {corp.contact_email}
          </p>
          <p style={{ color: "var(--vm-text-muted)", fontSize: "0.875rem", marginBottom: 0 }}>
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
