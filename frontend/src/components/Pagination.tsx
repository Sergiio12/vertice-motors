import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  page: number;
  pages: number;
  count?: number;
  noun?: string;
  onChange: (page: number) => void;
}

function pageTokens(page: number, pages: number): Array<number | "gap"> {
  const nearby = Array.from(new Set([1, pages, page - 1, page, page + 1]))
    .filter((value) => value >= 1 && value <= pages)
    .sort((a, b) => a - b);
  const tokens: Array<number | "gap"> = [];
  nearby.forEach((value, index) => {
    if (index > 0 && value - nearby[index - 1] > 1) tokens.push("gap");
    tokens.push(value);
  });
  return tokens;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  pages,
  count,
  noun = "resultados",
  onChange,
}) => {
  if (pages <= 1) return null;

  return (
    <nav className="vm-pagination" aria-label={"Paginación de " + noun}>
      <span className="vm-pagination-summary">
        Página {page} de {pages}
        {typeof count === "number" ? " · " + count + " " + noun : ""}
      </span>
      <div className="vm-pagination-controls">
        <button
          type="button"
          className="vm-pagination-btn"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        {pageTokens(page, pages).map((token, index) =>
          token === "gap" ? (
            <span key={"gap-" + index} className="vm-pagination-gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              className="vm-pagination-btn"
              aria-label={"Página " + token}
              aria-current={token === page ? "page" : undefined}
              onClick={() => onChange(token)}
            >
              {token}
            </button>
          )
        )}
        <button
          type="button"
          className="vm-pagination-btn"
          aria-label="Página siguiente"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
};
