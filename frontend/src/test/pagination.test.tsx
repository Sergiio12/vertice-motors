import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Pagination } from "../components/Pagination";

describe("Pagination", () => {
  it("resume la página, muestra extremos con elipsis y emite el cambio", () => {
    const onChange = vi.fn();
    render(<Pagination page={5} pages={12} count={230} noun="consultas" onChange={onChange} />);

    expect(screen.getByText("Página 5 de 12 · 230 consultas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página 12" })).toBeInTheDocument();
    expect(screen.getAllByText("…")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(onChange).toHaveBeenCalledWith(6);
  });

  it("no ocupa espacio cuando solo hay una página", () => {
    const { container } = render(<Pagination page={1} pages={1} onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
