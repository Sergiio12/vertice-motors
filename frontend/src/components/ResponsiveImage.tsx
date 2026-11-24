import React from "react";

/**
 * Entrega adaptativa de las fotografías de la plataforma.
 *
 * Los JPEG originales del escaparate pesan entre 135 kB y 286 kB; las variantes WebP
 * generadas con `scripts/optimize_media_images.py` pesan entre el 1 % (miniaturas) y el
 * 44 % (héroe de escritorio) del original. Las fotografías que suben los vendedores reciben
 * las mismas cuatro variantes en el propio backend al procesar la imagen. El navegador elige
 * el tamaño adecuado con `srcset`/`sizes`, y los navegadores sin soporte WebP siguen
 * recibiendo el JPEG.
 */
const OPTIMIZED_DIR = "/media/vehicles/";

/**
 * Fotografías de anuncios subidas por los vendedores: el backend genera siempre las cuatro
 * variantes al re-codificar la imagen, así que cualquier JPEG de este prefijo las tiene.
 */
const UPLOAD_DIR = "/media/uploads/listings/";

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
  if (!url) return null;
  const clean = url.split("?")[0];

  if (clean.startsWith(UPLOAD_DIR)) {
    // Solo los JPEG de anuncio re-codificados por el servidor tienen variantes.
    if (!/\.jpe?g$/i.test(clean)) return null;
    const base = clean.slice(0, clean.lastIndexOf("."));
    const srcSet = widths.map((w) => `${base}-${w}.webp ${w}w`).join(", ");
    return { srcSet, smallSrc: `${base}-160.webp` };
  }

  if (!clean.startsWith(OPTIMIZED_DIR)) return null;
  const file = clean.slice(OPTIMIZED_DIR.length);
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
  /** Se dispara cuando la variante elegida termina de descargarse. */
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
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
  onLoad,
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
      onLoad={onLoad}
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
