import React, { useEffect, useRef, useState } from "react";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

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
  delayMs = 0,
  variant = "up",
  className = "",
  style,
  as: Tag = "div",
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      return true;
    }
    return prefersReducedMotion();
  });

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -24px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  const mergedStyle: React.CSSProperties = {
    ...style,
    ...(delayMs > 0 ? ({ "--vm-reveal-delay": `${delayMs}ms` } as React.CSSProperties) : {}),
  };

  return (
    <Tag
      ref={ref as React.RefObject<never>}
      className={`vm-reveal vm-reveal--${variant}${visible ? " is-visible" : ""}${className ? ` ${className}` : ""}`}
      style={mergedStyle}
    >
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
  onPointerMove,
  ...rest
}) => {
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && surfaceRef.current) {
      const rect = surfaceRef.current.getBoundingClientRect();
      surfaceRef.current.style.setProperty("--vm-spot-x", `${Math.round(e.clientX - rect.left)}px`);
      surfaceRef.current.style.setProperty("--vm-spot-y", `${Math.round(e.clientY - rect.top)}px`);
    }
    onPointerMove?.(e);
  };

  return (
    <div
      ref={surfaceRef}
      onPointerMove={handlePointerMove}
      className={`vm-spotlight-surface${className ? ` ${className}` : ""}`}
      {...rest}
    >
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
  durationMs = 420,
  className = "",
  style,
}) => {
  const canAnimate =
    typeof window !== "undefined" &&
    typeof IntersectionObserver !== "undefined" &&
    typeof window.requestAnimationFrame === "function" &&
    !prefersReducedMotion();

  const [displayValue, setDisplayValue] = useState<number>(() =>
    canAnimate && value > 1 ? Math.max(1, Math.floor(value * 0.65)) : value
  );

  useEffect(() => {
    if (!canAnimate || value <= 1) {
      setDisplayValue(value);
      return;
    }
    const startVal = Math.max(1, Math.floor(value * 0.65));
    const startTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      setDisplayValue(Math.round(startVal + (value - startVal) * eased));
      if (elapsed < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs, canAnimate]);

  const text = formatter ? formatter(displayValue) : displayValue.toLocaleString("es-ES");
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
  maxTiltDeg = 3,
  className = "",
  onPointerMove,
  onPointerLeave,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && cardRef.current && !prefersReducedMotion()) {
      const rect = cardRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        const rotY = (nx * maxTiltDeg * 2).toFixed(2);
        const rotX = (-ny * maxTiltDeg * 2).toFixed(2);
        cardRef.current.style.transform = `perspective(1100px) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
      }
    }
    onPointerMove?.(e);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cardRef.current) {
      cardRef.current.style.transform = "";
    }
    onPointerLeave?.(e);
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`vm-tilt-showcase${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {children}
    </div>
  );
};
