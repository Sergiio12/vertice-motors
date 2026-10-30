import React from "react";
import { Link } from "react-router-dom";
import { ArrowUp, Mail, Phone, Scale } from "lucide-react";
import { usePlatform } from "../context/PlatformContext";
import { useCompare } from "../context/CompareContext";

export const Footer: React.FC = () => {
  const { config, isFeatureEnabled, uiLabel } = usePlatform();
  const { compared, openCompareModal } = useCompare();

  const vis = config.sections.visual_identity;
  const contentPages = config.sections.content_pages;
  const corp = contentPages.corporate_info;

  const navHeading = uiLabel("footer_nav_heading", "Explorar catálogo");
  const contactHeading = uiLabel("footer_contact_heading", "Contacto directo");
  const legalHeading = uiLabel("footer_legal_heading", "Información y ayuda");
  const helpFooterLabel = uiLabel("footer_help_link", "Centro de ayuda");
  const compareFooterLabel = uiLabel("cta_compare", "Comparador");
  const backToTopLabel = uiLabel("footer_back_top", "Volver arriba");
  const copyrightNote = uiLabel("footer_copyright", "Todos los derechos reservados.");

  const rawLegalLinks = (contentPages.footer_links ?? []).filter(
    (item) => (item.label ?? "").trim() && (item.href ?? "").trim()
  );
  const seenLegalHrefs = new Set<string>();
  const legalLinks = rawLegalLinks.filter((item) => {
    const hrefClean = item.href.trim();
    if (seenLegalHrefs.has(hrefClean)) return false;
    seenLegalHrefs.add(hrefClean);
    return true;
  });

  // Evitamos duplicar en la bahía izquierda enlaces que ya figuren en la bahía derecha institucional
  const seenNavHrefs = new Set<string>();
  const navLinks = (contentPages.header_links ?? []).filter((item) => {
    const labelClean = (item.label ?? "").trim();
    const hrefClean = (item.href ?? "").trim();
    if (!labelClean || !hrefClean || /favorit/i.test(labelClean)) return false;
    if (seenLegalHrefs.has(hrefClean) || seenNavHrefs.has(hrefClean)) return false;
    seenNavHrefs.add(hrefClean);
    return true;
  });

  const includeHelpInLegal =
    Boolean(helpFooterLabel) && !seenNavHrefs.has("/ayuda") && !seenLegalHrefs.has("/ayuda");

  const hasContactInfo = Boolean(
    corp.headquarters_address || corp.contact_phone || corp.contact_email || corp.business_hours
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
    <footer className="vm-luxury-footer">
      <div className="vm-container">
        {/* Corona central simétrica de marca */}
        {(vis.brand_name || vis.brand_tagline || vis.logo_primary_url || vis.brand_monogram) && (
          <div className="vm-footer-crown">
            <div className="vm-footer-crest-row">
              <span aria-hidden="true" className="vm-footer-crest-rule vm-footer-crest-rule--left" />
              <Link to="/" aria-label={vis.brand_name || "Inicio"}>
                {vis.logo_primary_url ? (
                  <img
                    src={vis.logo_primary_url}
                    alt={vis.brand_name || "Logo"}
                    style={{ height: "44px", width: "auto", objectFit: "contain" }}
                  />
                ) : (
                  <span aria-hidden="true" className="vm-brand-emblem vm-brand-emblem--lg">
                    {vis.brand_monogram || "VM"}
                  </span>
                )}
              </Link>
              <span aria-hidden="true" className="vm-footer-crest-rule vm-footer-crest-rule--right" />
            </div>

            {vis.brand_name && <div className="vm-footer-brand-title">{vis.brand_name}</div>}
            {vis.brand_tagline && <p className="vm-footer-brand-tagline">{vis.brand_tagline}</p>}
          </div>
        )}

        {/* Tríptico arquitectónico simétrico (3 bahías iguales: Explorar | Contacto | Información y ayuda) */}
        {(navLinks.length > 0 || hasContactInfo || legalLinks.length > 0) && (
          <div className="vm-footer-deck">
            {/* Bahía izquierda: Exploración de vehículos */}
            <div className="vm-footer-bay">
              {navHeading && (
                <h2 className="vm-footer-heading">
                  <span aria-hidden="true" className="vm-footer-heading-dot" />
                  <span>{navHeading}</span>
                </h2>
              )}
              <ul className="vm-footer-list">
                {navLinks.map((item) => (
                  <li key={item.href}>
                    <Link to={item.href} className="vm-footer-link">
                      {item.label}
                    </Link>
                  </li>
                ))}
                {isFeatureEnabled("vehicle_comparison") && compareFooterLabel && (
                  <li>
                    <button
                      type="button"
                      onClick={openCompareModal}
                      className="vm-footer-link"
                    >
                      <Scale size={14} aria-hidden="true" />
                      <span>
                        {compareFooterLabel}
                        {compared.length > 0 ? ` (${compared.length})` : ""}
                      </span>
                    </button>
                  </li>
                )}
              </ul>
            </div>

            {/* Bahía central focal: Contacto directo y horario */}
            <div className="vm-footer-bay vm-footer-bay--center">
              {contactHeading && (
                <h2 className="vm-footer-heading">
                  <span aria-hidden="true" className="vm-footer-heading-dot" />
                  <span>{contactHeading}</span>
                </h2>
              )}
              {hasContactInfo && (
                <div className="vm-footer-contact-stack">
                  {corp.contact_phone && (
                    <a href={cleanPhoneHref} className="vm-footer-contact-pill vm-mono">
                      <Phone size={14} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
                      <span>{corp.contact_phone}</span>
                    </a>
                  )}
                  {corp.contact_email && (
                    <a href={`mailto:${corp.contact_email}`} className="vm-footer-contact-pill">
                      <Mail size={14} aria-hidden="true" style={{ color: "var(--vm-brand-accent)" }} />
                      <span>{corp.contact_email}</span>
                    </a>
                  )}

                  {corp.headquarters_address && (
                    <p className="vm-footer-contact-meta">{corp.headquarters_address}</p>
                  )}

                  {corp.business_hours && (
                    <p className="vm-footer-contact-meta">{corp.business_hours}</p>
                  )}
                </div>
              )}
            </div>

            {/* Bahía derecha (espejo simétrico): Información institucional, legal y ayuda */}
            <div className="vm-footer-bay">
              {legalHeading && (
                <h2 className="vm-footer-heading">
                  <span aria-hidden="true" className="vm-footer-heading-dot" />
                  <span>{legalHeading}</span>
                </h2>
              )}
              <ul className="vm-footer-list">
                {legalLinks.map((link) => (
                  <li key={link.href}>
                    <Link to={link.href} className="vm-footer-link">
                      {link.label}
                    </Link>
                  </li>
                ))}
                {includeHelpInLegal && (
                  <li>
                    <Link to="/ayuda" className="vm-footer-link">
                      {helpFooterLabel}
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}

        {/* Base inferior simétrica en 3 ejes (Copyright | Operador | Volver arriba) */}
        <div className="vm-footer-bottom">
          <span className="vm-footer-bottom-left">
            © {new Date().getFullYear()} {vis.brand_name}
            {copyrightNote ? `. ${copyrightNote}` : ""}
          </span>

          <span className="vm-footer-bottom-center">
            {corp.legal_entity_placeholder || ""}
          </span>

          <div className="vm-footer-bottom-right">
            {backToTopLabel && (
              <button
                type="button"
                onClick={handleBackToTop}
                className="vm-footer-top-btn"
                aria-label={backToTopLabel}
              >
                <ArrowUp size={15} aria-hidden="true" />
                <span>{backToTopLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
