import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
import { SimplePublicationRequestForm } from "../components/SimplePublicationRequestForm";
import { PlatformProvider } from "../context/PlatformContext";
import { PUBLIC_CONFIG_DEFAULTS } from "../utils/publicConfigCache";

const metadata = {
  categories: [{ slug: "coches", name: "Coches" }],
  brands: [{ slug: "porsche", name: "Porsche" }],
  models: [],
  dynamicAttributes: [
    {
      id: 1,
      category_slug: "coches",
      key: "carroceria",
      label: "Carrocería",
      field_type: "text",
      unit: "",
      options: [],
      is_required: true,
      is_filterable: true,
      min_value: null,
      max_value: null,
      display_order: 1,
      is_active: true,
    },
    {
      id: 2,
      category_slug: "coches",
      key: "etiqueta_dgt",
      label: "Distintivo ambiental DGT",
      field_type: "select",
      unit: "",
      options: ["Cero", "ECO", "B", "C"],
      is_required: true,
      is_filterable: true,
      min_value: null,
      max_value: null,
      display_order: 2,
      is_active: true,
    },
  ],
};

const config = {
  ...PUBLIC_CONFIG_DEFAULTS,
  sections: {
    ...PUBLIC_CONFIG_DEFAULTS.sections,
    modules_features: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.modules_features,
      simple_mode: true,
      require_login: true,
    },
    catalog_schema: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.catalog_schema,
      allowed_fuel_types: [
        { value: "Gasolina", label: "Gasolina" },
        { value: "Diésel", label: "Diésel" },
      ],
      allowed_transmissions: [
        { value: "Automático", label: "Automático" },
        { value: "Manual", label: "Manual" },
      ],
    },
  },
};

describe("Tier 88 — solicitud de publicación desde la cuenta", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("envía los datos al administrador y confirma que serán revisados", async () => {
    const spy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path, options) => {
      if (path.startsWith("/api/v1/config/public/")) {
        return { ...config, catalog_metadata: metadata } as never;
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) return metadata as never;
      if (path === "/api/v1/seller/listings/" && options?.method === "POST") {
        return { public_id: "new-listing-1", title: "Porsche 911" } as never;
      }
      throw new Error("Ruta no mockeada: " + path);
    });

    render(
      <PlatformProvider>
        <SimplePublicationRequestForm />
      </PlatformProvider>
    );

    fireEvent.change(await screen.findByLabelText("Marca"), { target: { value: "Porsche" } });
    fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: "911" } });
    fireEvent.change(screen.getByLabelText("Año"), { target: { value: "2022" } });
    fireEvent.change(screen.getByLabelText("Precio (€)"), { target: { value: "125000" } });
    fireEvent.change(screen.getByLabelText("Kilómetros"), { target: { value: "18000" } });
    fireEvent.change(screen.getByLabelText("Potencia (CV)"), { target: { value: "385" } });
    fireEvent.change(screen.getByLabelText("Combustible"), { target: { value: "Gasolina" } });
    fireEvent.change(screen.getByLabelText("Transmisión"), { target: { value: "Automático" } });
    fireEvent.change(screen.getByLabelText("Provincia"), { target: { value: "Madrid" } });
    fireEvent.change(screen.getByLabelText("Ciudad"), { target: { value: "Madrid" } });
    fireEvent.change(screen.getByLabelText("Descripción"), {
      target: { value: "Unidad en perfecto estado con mantenimiento oficial." },
    });
    fireEvent.change(await screen.findByLabelText("Carrocería"), { target: { value: "Coupé" } });
    fireEvent.change(screen.getByLabelText("Distintivo ambiental DGT"), { target: { value: "Cero" } });

    fireEvent.click(screen.getByRole("button", { name: /Enviar solicitud al administrador/i }));

    expect(
      await screen.findByText(/Solicitud enviada para «Porsche 911»/)
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        "/api/v1/seller/listings/",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            category_name: "Coches",
            brand_name: "Porsche",
            model_name: "911",
            title: "Porsche 911",
            year: 2022,
            price_eur: 125000,
            dynamic_attributes: { carroceria: "Coupé", etiqueta_dgt: "Cero" },
          }),
        })
      )
    );
  });
});
