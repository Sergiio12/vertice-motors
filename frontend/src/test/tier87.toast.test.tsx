import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "../context/ToastContext";

const Trigger: React.FC = () => {
  const { notify } = useToast();
  return (
    <button type="button" onClick={() => notify("Vehículo publicado correctamente.", "success")}>
      Ejecutar acción
    </button>
  );
};

function renderToast() {
  return render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>
  );
}

describe("Tier 87 — avisos globales de acción", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("muestra el aviso fijo y lo retira automáticamente a los 4 segundos", () => {
    vi.useFakeTimers();
    renderToast();

    fireEvent.click(screen.getByRole("button", { name: "Ejecutar acción" }));

    expect(screen.getByText("Vehículo publicado correctamente.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Notificaciones" })).toHaveClass("vm-toast-stack");

    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(screen.getByText("Vehículo publicado correctamente.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText("Vehículo publicado correctamente.")).not.toBeInTheDocument();
  });

  it("permite cerrar el aviso con la cruz", () => {
    renderToast();

    fireEvent.click(screen.getByRole("button", { name: "Ejecutar acción" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar notificación" }));

    expect(screen.queryByText("Vehículo publicado correctamente.")).not.toBeInTheDocument();
  });
});
