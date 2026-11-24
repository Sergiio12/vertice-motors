/// <reference types="node" />
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const NGINX = fs.readFileSync(path.join(ROOT, "nginx.conf"), "utf8");
const HEADERS = fs.readFileSync(path.join(ROOT, "security-headers.conf"), "utf8");
const DOCKERFILE = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8");

/**
 * Tier 75 — Entrega HTTP de producción: compresión y caché de ficheros con hash.
 *
 * Los ficheros de `/assets/` llevan un hash en el nombre, así que pueden cachearse un año; el
 * documento raíz nunca se cachea para que apunte siempre a la versión vigente. Toda respuesta
 * conserva las cabeceras de seguridad.
 */
describe("Tier 75 — Compresión y caché de estáticos en producción", () => {
  it("comprime los recursos textuales sin recomprimir las tipografías", () => {
    expect(NGINX).toMatch(/gzip on;/);
    expect(NGINX).toMatch(/gzip_vary on;/);
    expect(NGINX).toMatch(/gzip_min_length 1024;/);
    const types = NGINX.slice(NGINX.indexOf("gzip_types"), NGINX.indexOf("gzip_types") + 400);
    expect(types).toContain("text/css");
    expect(types).toContain("application/javascript");
    expect(types).toContain("application/json");
    expect(types).toContain("image/svg+xml");
    expect(types).not.toContain("woff2");
  });

  it("cachea un año e inmutable los ficheros con hash y nunca el documento raíz", () => {
    const assets = NGINX.match(/location \/assets\/ \{[\s\S]*?\}/);
    expect(assets).not.toBeNull();
    expect(assets![0]).toContain("expires 1y;");
    expect(assets![0]).toContain("max-age=31536000, immutable");

    const index = NGINX.match(/location = \/index\.html \{[\s\S]*?\}/);
    expect(index).not.toBeNull();
    expect(index![0]).toContain("expires -1;");
    expect(index![0]).toContain("no-cache");
  });

  it("mantiene las cabeceras de seguridad en las ubicaciones que declaran caché", () => {
    // `add_header` no se hereda: cada ubicación con cabeceras propias vuelve a incluirlas.
    const includes = NGINX.match(/include \/etc\/nginx\/snippets\/security-headers\.conf;/g) ?? [];
    expect(includes.length).toBeGreaterThanOrEqual(3);
    for (const header of [
      "X-Content-Type-Options",
      "X-Frame-Options",
      "Referrer-Policy",
      "Permissions-Policy",
      "Content-Security-Policy",
    ]) {
      expect(HEADERS).toContain(header);
    }
    expect(HEADERS).toContain("frame-ancestors 'none'");
    expect(HEADERS).toContain("default-src 'self'");
  });

  it("la imagen de producción copia el fragmento de cabeceras usado por nginx", () => {
    expect(DOCKERFILE).toContain(
      "COPY --chown=nginx:nginx security-headers.conf /etc/nginx/snippets/security-headers.conf"
    );
  });
});
