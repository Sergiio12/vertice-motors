import React from "react";

/**
 * Primitivas de movimiento — criterio Emil Kowalski + tasteskill 2.5.
 *
 * Regla: el scroll no mueve nada y la decoración con puntero no existe.
 * - `ScrollReveal` ya no oculta el contenido hasta que entra en pantalla:
 *   renderiza visible desde el primer fotograma (sin IntersectionObserver,
 *   sin opacidad 0, sin desplazamiento). La API se conserva para no romper
 *   las páginas que lo usan; `delayMs`/`variant` se ignoran a propósito.
 * - `SpotlightSurface` ya no sigue al puntero: es una superficie plana.
 * - `TiltShowcaseCard` ya no inclina: es un contenedor plano (tasteskill
 *   prohíbe tilt; Emil: el mouse-tracking decorativo no pertenece a datos
 *   funcionales).
 * - `AnimatedCounter` ya no cuenta desde 0 al cargar: muestra el valor
 *   final al instante. Contar al montar es decoración; solo se anima un
 *   número cuando cambia por acción del usuario (y eso lo hace el
 *   componente que lo calcula, no este contador).
 *
 * Lo que sí se anima (en `global.css`): la entrada única del héroe, el
 * hover/press de botones y tarjetas (2 px / zoom 1.03), y la entrada
 * breve al cambiar de pestaña/colección. Todo con `prefers-reduced-motion`
 * y solo con puntero fino.
 */

interface ScrollRevealProps {
  children: React.ReactNode;
  delayMs?: number;
  variant?: "up" | "scale" | "fade";
  className?: string;
  style?: React.CSSProperties;
  as?: "div" | "section" | "article";
}

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = "",
  style,
  as: Tag = "div",
}) => {
  return (
    <Tag className={className} style={style}>
      {children}
    </Tag>
  );
};

interface SpotlightSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
}

export const SpotlightSurface: React.FC<SpotlightSurfaceProps> = ({
  children,
  className = "",
  ...rest
}) => {
  return (
    <div className={className} {...rest}>
      {children}
    </div>
  );
};

interface AnimatedCounterProps {
  value: number;
  prefix?: string;
  suffix?: string;
  formatter?: (val: number) => string;
  durationMs?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  prefix = "",
  suffix = "",
  formatter,
  className = "",
  style,
}) => {
  const text = formatter ? formatter(value) : value.toLocaleString("es-ES");
  return (
    <span className={`vm-mono${className ? ` ${className}` : ""}`} style={style}>
      {`${prefix}${text}${suffix}`}
    </span>
  );
};

interface TiltShowcaseCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  maxTiltDeg?: number;
  className?: string;
}

export const TiltShowcaseCard: React.FC<TiltShowcaseCardProps> = ({
  children,
  className = "",
  ...rest
}) => {
  return (
    <div className={className} {...rest}>
      {children}
    </div>
  );
};
