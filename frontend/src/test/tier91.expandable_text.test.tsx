import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExpandableText } from "../components/ExpandableText";

describe("Texto expandible para mensajes largos", () => {
  it("corta el texto y permite verlo completo", () => {
    const longText = "Mensaje muy largo con datos del vehículo. ".repeat(12);
    const { container } = render(<ExpandableText text={longText} maxChars={80} />);
    const copy = () => container.querySelector(".vm-expandable-copy")?.textContent ?? "";

    expect(copy().length).toBeLessThan(longText.length);
    expect(copy().endsWith("…")).toBe(true);
    expect(screen.getByRole("button", { name: "Ver más" })).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(screen.getByRole("button", { name: "Ver más" }));

    expect(copy()).toBe(longText.trim());
    expect(screen.getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
  });

  it("no muestra botón cuando el texto cabe", () => {
    render(<ExpandableText text="Texto corto" maxChars={80} />);
    expect(screen.getByText("Texto corto")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
