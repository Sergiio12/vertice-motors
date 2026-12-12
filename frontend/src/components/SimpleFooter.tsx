import React from "react";
import { Link } from "react-router-dom";
import { usePlatform } from "../context/PlatformContext";

export const SimpleFooter: React.FC = () => {
  const { config } = usePlatform();
  const vis = config.sections.visual_identity;
  const info = config.sections.content_pages.corporate_info;
  const legalLinks = config.sections.content_pages.footer_links ?? [];

  return (
    <footer id="contacto" className="vm-simple-footer">
      <div className="vm-container vm-simple-footer-grid">
        <div>
          <strong className="vm-simple-footer-brand">{vis.brand_name || "VÉRTICE Motors"}</strong>
          <p className="vm-simple-footer-text">
            {vis.brand_tagline ||
              "Compraventa de coches y motos. Solicita información de cualquier vehículo y te contactamos."}
          </p>
        </div>

        <div>
          <h2>Contacto</h2>
          {info.contact_phone && (
            <a href={"tel:" + info.contact_phone.replace(/\s+/g, "")}>{info.contact_phone}</a>
          )}
          {info.contact_email && <a href={"mailto:" + info.contact_email}>{info.contact_email}</a>}
          {info.headquarters_address && <p className="vm-simple-footer-text">{info.headquarters_address}</p>}
        </div>

        <div>
          <h2>Legal</h2>
          {legalLinks.slice(0, 4).map((link) =>
            /^https?:\/\//i.test(link.href) ? (
              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                {link.label}
              </a>
            ) : (
              <Link key={link.href} to={link.href}>
                {link.label}
              </Link>
            )
          )}
        </div>
      </div>
      <div className="vm-container vm-simple-footer-bottom">
        © {new Date().getFullYear()} {vis.brand_name || "VÉRTICE Motors"}
      </div>
    </footer>
  );
};
