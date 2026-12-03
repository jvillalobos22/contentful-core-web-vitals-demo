import { preload } from "react-dom";
import type { Asset } from "@/content/types";
import { avifUrl } from "@/lib/image-loader";
import { FIXTURE_WIDTHS } from "@/lib/image-widths";

interface PictureProps {
  asset: Asset;
  /** Defaults to the Asset's description. Pass "" for a decorative image. */
  alt?: string;
  /** The rendered width, as an `<img sizes>` value. */
  sizes: string;
  /** The LCP image: eager, high fetch priority, preloaded from <head>. */
  priority?: boolean;
  className?: string;
}

/**
 * A plain <img> with an AVIF srcset at every pre-generated width. It does not import next/image:
 * that module also exports the client `Image` component, and a page with any client component
 * then ships it (5.2 KB gzip, never rendered). Width and height always come from the Asset, which
 * reserves the space before the bytes arrive.
 */
export function Picture({ asset, alt, sizes, priority = false, className }: PictureProps) {
  const srcSet = FIXTURE_WIDTHS.map((width) => `${avifUrl(asset.url, width)} ${width}w`).join(", ");
  const src = avifUrl(asset.url, FIXTURE_WIDTHS[FIXTURE_WIDTHS.length - 1]!);
  if (priority) {
    preload(src, { as: "image", imageSrcSet: srcSet, imageSizes: sizes, fetchPriority: "high" });
  }
  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={sizes}
      width={asset.width}
      height={asset.height}
      alt={alt ?? asset.description}
      loading={priority ? undefined : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : undefined}
      className={className}
    />
  );
}
