import React from "react";

/**
 * Entrega adaptativa de las fotografías locales de portada.
 *
 * Los JPEG originales del escaparate pesan entre 135 kB y 286 kB; las variantes WebP
 * generadas con `scripts/optimize_media_images.py` pesan entre el 1 % (miniaturas) y el
 * 44 % (héroe de escritorio) del original. El navegador elige el tamaño adecuado con
 * `srcset`/`sizes`, y los navegadores sin soporte WebP siguen recibiendo el JPEG.
 */
const OPTIMIZED_DIR = "/media/vehicles/";

/** Fotografías con variantes generadas (`-160`, `-560`, `-760` y `-1100` en WebP). */
const OPTIMIZED_PHOTOS: ReadonlySet<string> = new Set([
  "bmw-adventure-moto",
  "ducati-panigale",
  "porsche-911-gt",
  "suv-executive",
  "taycan-performance",
  "triumph-cafe-racer",
]);

export const HERO_PHOTO_WIDTH = 1408;
export const HERO_PHOTO_HEIGHT = 768;

export interface WebpSources {
  srcSet: string;
  smallSrc: string;
}

export function webpSourcesFor(url: string, widths: readonly number[] = [160, 560, 760, 1100]): WebpSources | null {
  if (!url || !url.startsWith(OPTIMIZED_DIR)) return null;
  const file = url.slice(OPTIMIZED_DIR.length).split("?")[0];
  const base = file.replace(/\.(jpe?g|png|webp)$/i, "");
  if (!OPTIMIZED_PHOTOS.has(base)) return null;
  const srcSet = widths.map((w) => `${OPTIMIZED_DIR}${base}-${w}.webp ${w}w`).join(", ");
  return { srcSet, smallSrc: `${OPTIMIZED_DIR}${base}-160.webp` };
}

export interface ResponsiveImageProps {
  src: string;
  alt: string;
  /** Atributo `sizes` para que el navegador elija la variante correcta. */
  sizes: string;
  width?: number;
  height?: number;
  className?: string;
  style?: React.CSSProperties;
  loading?: "eager" | "lazy";
  decoding?: "async" | "sync" | "auto";
  fetchPriority?: "high" | "low" | "auto";
  /** Solo se descargan las variantes indicadas (por ejemplo, 160 para miniaturas). */
  widths?: readonly number[];
  onClick?: React.MouseEventHandler<HTMLImageElement>;
}

export const ResponsiveImage: React.FC<ResponsiveImageProps> = ({
  src,
  alt,
  sizes,
  width = HERO_PHOTO_WIDTH,
  height = HERO_PHOTO_HEIGHT,
  className,
  style,
  loading,
  decoding = "async",
  fetchPriority,
  widths,
  onClick,
}) => {
  const sources = webpSourcesFor(src, widths);

  const img = (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      style={style}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      onClick={onClick}
    />
  );

  if (!sources) return img;

  return (
    <picture>
      <source type="image/webp" srcSet={sources.srcSet} sizes={sizes} />
      {img}
    </picture>
  );
};
