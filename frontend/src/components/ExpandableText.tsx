import React, { useState } from "react";

export interface ExpandableTextProps {
  text?: string | null;
  maxChars?: number;
  className?: string;
  moreLabel?: string;
  lessLabel?: string;
}

/** Texto largo con corte seguro y expansión manual; conserva saltos de línea. */
export const ExpandableText: React.FC<ExpandableTextProps> = ({
  text,
  maxChars = 280,
  className = "",
  moreLabel = "Ver más",
  lessLabel = "Ver menos",
}) => {
  const [open, setOpen] = useState(false);
  const clean = (text ?? "").trim();
  if (!clean) return null;

  const long = clean.length > maxChars;
  const shown = open || !long ? clean : clean.slice(0, maxChars).trimEnd() + "…";

  return (
    <div className={"vm-expandable-text " + className}>
      <p className="vm-expandable-copy">{shown}</p>
      {long && (
        <button
          type="button"
          className="vm-simple-text-link vm-expandable-toggle"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? lessLabel : moreLabel}
        </button>
      )}
    </div>
  );
};
