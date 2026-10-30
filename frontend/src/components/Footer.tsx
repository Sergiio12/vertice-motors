import React from "react";
import { Link } from "react-router-dom";
import { usePlatform } from "../context/PlatformContext";

export const Footer: React.FC = () => {
  const { config, uiLabel } = usePlatform();
  const vis = config.sections.visual_identity;
  const contentPages = config.sections.content_pages;
  const corp = contentPages.corporate_info;

  const navHeading = uiLabel("footer_nav_heading", "Navegación");
  const legalHeading = uiLabel("footer_legal_heading", "Información legal");
  const contactHeading = uiLabel("footer_contact_heading", "Contacto");
  const copyrightNote = uiLabel("footer_copyright", "Todos los derechos reservados.");

  const navLinks = (contentPages.header_links ?? []).filter(
    (item) => item.label?.trim() && item.href?.trim() && !/favorit/i.test(item.label)
  );
  const legalLinks = (contentPages.footer_links ?? []).filter(
    (item) => item.label?.trim() && item.href?.trim()
  );

  return (
    <footer
      style={{
        marginTop: "var(--vm-space-16)",
        borderTop: "1px solid var(--vm-border-subtle)",
        background: "var(--vm-bg-surface)",
        padding: "var(--vm-space-12) 0 var(--vm-space-8)",
      }}
    >
      <div className="vm-container">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "var(--vm-space-8)",
            paddingBottom: "var(--vm-space-8)",
            borderBottom: "1px solid var(--vm-border-subtle)",
          }}
        >
          {(vis.brand_name || vis.brand_tagline || corp.legal_entity_placeholder) && (
            <div>
              {vis.brand_name && (
                <div
                  style={{
                    fontFamily: "var(--vm-font-display)",
                    fontWeight: 700,
                    fontSize: "1.08rem",
                    marginBottom: "8px",
                  }}
                >
                  {vis.brand_name}
                </div>
              )}
              {vis.brand_tagline && (
                <p style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem", marginBottom: "10px" }}>
                  {vis.brand_tagline}
                </p>
              )}
              {corp.legal_entity_placeholder && (
                <p style={{ color: "var(--vm-text-muted)", fontSize: "0.8rem", margin: 0 }}>
                  {corp.legal_entity_placeholder}
                </p>
              )}
            </div>
          )}

          {navLinks.length > 0 && (
            <div>
              {navHeading && (
                <h2
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--vm-text-primary)",
                    marginBottom: "12px",
                  }}
                >
                  {navHeading}
                </h2>
              )}
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "8px" }}>
                {navLinks.map((item) => (
                  <li key={item.href}>
                    <Link to={item.href} style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {legalLinks.length > 0 && (
            <div>
              {legalHeading && (
                <h2
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--vm-text-primary)",
                    marginBottom: "12px",
                  }}
                >
                  {legalHeading}
                </h2>
              )}
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "8px" }}>
                {legalLinks.map((link) => (
                  <li key={link.href}>
                    <Link to={link.href} style={{ color: "var(--vm-text-secondary)", fontSize: "0.9rem" }}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(corp.headquarters_address || corp.contact_phone || corp.contact_email || corp.business_hours) && (
            <div>
              {contactHeading && (
                <h2
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--vm-text-primary)",
                    marginBottom: "12px",
                  }}
                >
                  {contactHeading}
                </h2>
              )}
              <div style={{ display: "grid", gap: "6px", color: "var(--vm-text-secondary)", fontSize: "0.88rem" }}>
                {corp.headquarters_address && <span>{corp.headquarters_address}</span>}
                {corp.contact_phone && <span className="vm-mono">{corp.contact_phone}</span>}
                {corp.contact_email && <span>{corp.contact_email}</span>}
                {corp.business_hours && <span style={{ color: "var(--vm-text-muted)" }}>{corp.business_hours}</span>}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            paddingTop: "var(--vm-space-6)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            fontSize: "0.8125rem",
            color: "var(--vm-text-muted)",
          }}
        >
          <span>
            © {new Date().getFullYear()} {vis.brand_name}
            {copyrightNote ? `. ${copyrightNote}` : ""}
          </span>
        </div>
      </div>
    </footer>
  );
};
