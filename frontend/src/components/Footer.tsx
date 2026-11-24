import React from "react";
import { Link } from "react-router-dom";
import { ArrowUp, Mail, Phone } from "lucide-react";
import { usePlatform } from "../context/PlatformContext";

export const Footer: React.FC = () => {
  const { config, uiLabel } = usePlatform();

  const vis = config.sections.visual_identity;
  const contentPages = config.sections.content_pages;
  const corp = contentPages.corporate_info;

  const helpFooterLabel = uiLabel("footer_help_link", "Ayuda");
  const backToTopLabel = uiLabel("footer_back_top", "Volver arriba");
  const copyrightNote = uiLabel("footer_copyright", "Todos los derechos reservados.");

  const seenLegalHrefs = new Set<string>();
  const legalLinks = (contentPages.footer_links ?? [])
    .filter((item) => (item.label ?? "").trim() && (item.href ?? "").trim())
    .filter((item) => {
      const hrefClean = item.href.trim();
      if (seenLegalHrefs.has(hrefClean)) return false;
      seenLegalHrefs.add(hrefClean);
      return true;
    });

  if (helpFooterLabel && !seenLegalHrefs.has("/ayuda")) {
    legalLinks.push({ label: helpFooterLabel, href: "/ayuda" });
  }

  const hasContactInfo = Boolean(
    corp.contact_phone || corp.contact_email || corp.headquarters_address || corp.business_hours
  );
  const cleanPhoneHref = corp.contact_phone
    ? `tel:${corp.contact_phone.replace(/[^\d+]/g, "")}`
    : "";

  const handleBackToTop = () => {
    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  };

  return (
    <footer className="vm-minimal-footer">
      <div className="vm-container">
        {/* Línea 1: Contacto directo minimalista */}
        {hasContactInfo && (
          <div className="vm-footer-contact-row">
            {corp.contact_phone && (
              <a href={cleanPhoneHref} className="vm-footer-contact-item vm-mono">
                <Phone size={13} aria-hidden="true" />
                <span>{corp.contact_phone}</span>
              </a>
            )}

            {corp.contact_email && (
              <a href={`mailto:${corp.contact_email}`} className="vm-footer-contact-item">
                <Mail size={13} aria-hidden="true" />
                <span>{corp.contact_email}</span>
              </a>
            )}

            {corp.headquarters_address && (
              <span className="vm-footer-contact-text">{corp.headquarters_address}</span>
            )}

            {corp.business_hours && (
              <span className="vm-footer-contact-text">{corp.business_hours}</span>
            )}
          </div>
        )}

        {/* Línea 2: Barra legal simétrica estilo Apple / Porsche / Stripe */}
        <div className="vm-footer-legal-bar">
          <div className="vm-footer-legal-left">
            <span>
              © {new Date().getFullYear()} {vis.brand_name}
              {copyrightNote ? `. ${copyrightNote}` : ""}
            </span>
          </div>

          {legalLinks.length > 0 && (
            <nav aria-label="Información legal" className="vm-footer-legal-nav">
              {legalLinks.map((link) => (
                <Link key={link.href} to={link.href} className="vm-footer-legal-link">
                  {link.label}
                </Link>
              ))}
            </nav>
          )}

          <div className="vm-footer-legal-right">
            {backToTopLabel && (
              <button
                type="button"
                onClick={handleBackToTop}
                className="vm-footer-top-link"
                aria-label={backToTopLabel}
              >
                <ArrowUp size={13} aria-hidden="true" />
                <span>{backToTopLabel}</span>
              </button>
            )}
          </div>
        </div>

        {corp.legal_entity_placeholder && (
          <p className="vm-footer-entity-note">{corp.legal_entity_placeholder}</p>
        )}
      </div>
    </footer>
  );
};
