/// <reference types="node" />
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { ResponsiveImage, webpSourcesFor } from "../components/ResponsiveImage";

const PUBLIC_MEDIA = path.resolve(__dirname, "../../public/media/vehicles");

function fileSizeOf(name: string): number {
  return fs.statSync(path.join(PUBLIC_MEDIA, name)).size;
}

describe("Tier 70 — Entrega adaptativa de fotografías (WebP + srcset)", () => {
  const optimized = [
    "bmw-adventure-moto",
    "ducati-panigale",
    "porsche-911-gt",
    "suv-executive",
    "taycan-performance",
    "triumph-cafe-racer",
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("existen las tres variantes WebP de cada fotografía y son mucho más ligeras que el JPEG", () => {
    for (const base of optimized) {
      const jpg = fileSizeOf(`${base}.jpg`);
      const small = fileSizeOf(`${base}-160.webp`);
      const medium = fileSizeOf(`${base}-560.webp`);
      const mediumLarge = fileSizeOf(`${base}-760.webp`);
      const large = fileSizeOf(`${base}-1100.webp`);

      // La miniatura real que usa la interfaz ocupa menos del 5 % del original.
      expect(small).toBeLessThan(jpg * 0.05);
      // El héroe de móvil, menos del 25 %; el de escritorio, menos del 60 %.
      expect(medium).toBeLessThan(jpg * 0.25);
      // El héroe de móvil de alta densidad cabe en un tercio del original…
      expect(mediumLarge).toBeLessThan(jpg * 0.35);
      // …y el de escritorio, en menos del 60 %.
      expect(large).toBeLessThan(jpg * 0.6);
    }
  });

  it("genera candados srcset solo para las fotografías optimizadas y respeta el JPEG de respaldo", () => {
    const sources = webpSourcesFor("/media/vehicles/porsche-911-gt.jpg");
    expect(sources).not.toBeNull();
    expect(sources?.srcSet).toBe(
      "/media/vehicles/porsche-911-gt-160.webp 160w, " +
        "/media/vehicles/porsche-911-gt-560.webp 560w, " +
        "/media/vehicles/porsche-911-gt-760.webp 760w, " +
        "/media/vehicles/porsche-911-gt-1100.webp 1100w"
    );
    // Subconjunto de anchos (miniaturas): solo el fichero pequeño.
    expect(webpSourcesFor("/media/vehicles/porsche-911-gt.jpg", [160])?.srcSet).toBe(
      "/media/vehicles/porsche-911-gt-160.webp 160w"
    );

    // Las fotografías de anuncio reciben las mismas cuatro variantes en el servidor.
    expect(webpSourcesFor("/media/uploads/listings/abc/def123.jpg", [160, 560])?.srcSet).toBe(
      "/media/uploads/listings/abc/def123-160.webp 160w, " +
        "/media/uploads/listings/abc/def123-560.webp 560w"
    );
    // Otros ficheros (CMS, imágenes externas) no tienen variantes y se sirven intactos.
    expect(webpSourcesFor("/media/uploads/2026/foto-cliente.png")).toBeNull();
    expect(webpSourcesFor("https://cdn.example.com/coche.jpg")).toBeNull();
  });

  it("renderiza <picture> con la fuente WebP y la imagen JPEG de respaldo accesible", () => {
    const { container } = render(
      <ResponsiveImage
        src="/media/vehicles/taycan-performance.jpg"
        alt="Porsche Taycan"
        sizes="(max-width: 720px) 96vw, 640px"
        widths={[160, 560]}
        loading="lazy"
      />
    );

    const picture = container.querySelector("picture");
    expect(picture).toBeTruthy();
    const source = picture?.querySelector("source");
    expect(source?.getAttribute("type")).toBe("image/webp");
    expect(source?.getAttribute("sizes")).toBe("(max-width: 720px) 96vw, 640px");
    expect(source?.getAttribute("srcset")).toContain("taycan-performance-560.webp 560w");

    const img = screen.getByAltText("Porsche Taycan") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("/media/vehicles/taycan-performance.jpg");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");
    // Dimensiones explícitas: la tarjeta reserva su espacio y no provoca saltos de diseño.
    expect(img.getAttribute("width")).toBe("1408");
    expect(img.getAttribute("height")).toBe("768");
  });

  it("no envuelve en <picture> las imágenes que no tienen variantes generadas", () => {
    const { container } = render(
      <ResponsiveImage src="/media/uploads/mi-foto.png" alt="Foto del vendedor" sizes="100vw" />
    );
    expect(container.querySelector("picture")).toBeNull();
    expect(screen.getByAltText("Foto del vendedor")).toBeTruthy();
  });
});
