import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";

const SAMPLE_LISTING = {
  public_id: "pub-911-hero-t79",
  slug: "porsche-911-carrera-t79",
  title: "Porsche 911 Carrera",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "911 Carrera",
  year: 2024,
  price_eur: 129900,
  mileage_km: 9000,
  fuel_type: "gasolina",
  transmission: "automatico",
  power_cv: 394,
  province: "Madrid",
  city: "Madrid",
  is_featured: true,
  status: "published" as const,
  published_at: "2026-10-28T10:00:00Z",
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  image_count: 3,
  monthly_from_eur: 1490,
  is_favorited: false,
  images: [],
  price_history: [],
};

function mockApi() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    if (url.includes("/api/v1/auth/me/")) return json({ authenticated: false, user: null });
    if (url.includes("/api/v1/config/public/"))
      return json({ version: 1, isPreview: false, sections: {} });
    if (url.includes("/api/v1/catalog/metadata/"))
      return json({
        categories: [{ slug: "coches", name: "Coches" }],
        brands: [{ slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
        dynamic_attributes: [],
      });
    if (url.includes("/api/v1/catalog/home-curated/"))
      return json({
        summary: {
          published_total: 12,
          dgt_eco_zero_count: 6,
          min_monthly_from_eur: 210,
          brands_active_count: 3,
        },
        featured_vehicles: [SAMPLE_LISTING],
        latest_arrivals: [SAMPLE_LISTING],
        exclusive_opportunities: [],
        sports_vehicles: [],
        premium_suvs: [],
        executive_sedans: [],
        hybrid_electric_vehicles: [],
        most_searched_brands: [],
        editorial_selection: null,
        price_drop_highlights: [],
        faqs: [],
      });
    if (url.includes("/api/v1/catalog/listings/"))
      return json({ count: 12, next: null, previous: null, results: [SAMPLE_LISTING] });
    return json({ results: [] });
  });
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <HomePage />
          </CompareProvider>
        </AuthProvider>
      </PlatformProvider>
    </MemoryRouter>
  );
}

function heroImages(container: HTMLElement): HTMLImageElement[] {
  const frame = container.querySelector(".vm-hero-frame-wrap");
  if (!frame) return [];
  return Array.from(frame.querySelectorAll("img:not(.vm-hero-next-slide img)"));
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Tier 79 — Prioridad de carga de las fotografías del héroe", () => {
  it("la primera diapositiva es la única candidata a LCP: eager + fetchpriority high", async () => {
    mockApi();
    const { container } = renderHome();
    await screen.findByTestId("vm-hero-stage");

    const images = heroImages(container);
    expect(images.length).toBe(1);
    expect(images[0]).toHaveAttribute("loading", "eager");
    expect(images[0]).toHaveAttribute("fetchpriority", "high");
    // Nunca se combinan prioridad alta y carga diferida en el mismo elemento.
    expect(
      images[0].getAttribute("loading") === "lazy" && images[0].getAttribute("fetchpriority") === "high"
    ).toBe(false);
    // Tampoco se usa el atributo obsoleto `importance`.
    expect(images[0].hasAttribute("importance")).toBe(false);
  });

  it("las diapositivas siguientes bajan a prioridad baja y carga diferida", async () => {
    mockApi();
    const { container } = renderHome();
    await screen.findByTestId("vm-hero-stage");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Ver Movilidad ECO/i }));

    await waitFor(() => {
      const images = heroImages(container);
      expect(images.length).toBe(1);
      expect(images[0]).toHaveAttribute("fetchpriority", "low");
      expect(images[0]).toHaveAttribute("loading", "lazy");
    });

    // Y al volver a la primera, recupera la prioridad alta.
    await user.click(screen.getByRole("button", { name: /Ver Gran Turismo/i }));
    await waitFor(() => {
      expect(heroImages(container)[0]).toHaveAttribute("fetchpriority", "high");
    });
  });

  it("calienta la diapositiva siguiente con prioridad baja tras cargar la primera", async () => {
    mockApi();
    const { container } = renderHome();
    await screen.findByTestId("vm-hero-stage");

    // Antes de cargar la primera imagen no hay ninguna descarga extra compitiendo.
    expect(screen.queryByTestId("vm-hero-next-slide")).toBeNull();

    const firstImage = heroImages(container)[0];
    await act(async () => {
      fireEvent.load(firstImage);
    });

    const prefetch = await screen.findByTestId("vm-hero-next-slide");
    expect(prefetch).toHaveAttribute("aria-hidden", "true");
    const prefetchImg = prefetch.querySelector("img") as HTMLImageElement;
    expect(prefetchImg).toHaveAttribute("fetchpriority", "low");
    // La precarga pide la variante WebP de la segunda diapositiva, no un JPEG completo.
    expect(prefetchImg.getAttribute("src")).toContain("taycan-performance");
    const source = prefetch.querySelector("source") as HTMLSourceElement;
    expect(source.getAttribute("srcset")).toContain("taycan-performance-560.webp");

    // No ocupa espacio ni recibe foco: cero desplazamiento y fuera del árbol accesible.
    expect(prefetch.tagName.toLowerCase()).toBe("span");
    expect(prefetch.querySelector("img")).not.toHaveAttribute("tabindex");
    expect(within(prefetch).queryByRole("button")).toBeNull();
  });

  it("no adelanta descargas cuando el visitante pide movimiento reducido", async () => {
    mockApi();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    try {
      const { container } = renderHome();
      await screen.findByTestId("vm-hero-stage");
      await act(async () => {
        fireEvent.load(heroImages(container)[0]);
      });
      expect(screen.queryByTestId("vm-hero-next-slide")).toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });

  it("la hoja de estilos recorta la precarga sin usar display:none", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const text = fs.readFileSync(path.resolve(__dirname, "../styles/global.css"), "utf8");
    const block = text.slice(text.indexOf(".vm-hero-next-slide {"));
    const rule = block.slice(0, block.indexOf("}") + 1);
    expect(rule).toContain("position: absolute");
    expect(rule).toContain("width: 1px");
    expect(rule).toContain("height: 1px");
    expect(rule).toContain("pointer-events: none");
    expect(rule).not.toContain("display: none");
    expect(rule).not.toContain("visibility: hidden");
  });
});
