import { getImageProps } from "next/image";
import { preload } from "react-dom";
import type { Asset } from "@/content/types";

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
 * next/image's srcset and custom loader without its client component: getImageProps runs on the
 * server and returns plain <img> props, so an image costs no JavaScript. Width and height always
 * come from the Asset, which reserves the space before the bytes arrive.
 */
export function Picture({ asset, alt, sizes, priority = false, className }: PictureProps) {
  const { props } = getImageProps({
    src: asset.url,
    width: asset.width,
    height: asset.height,
    alt: alt ?? asset.description,
    sizes,
    priority,
    className,
  });
  if (priority) {
    preload(props.src, { as: "image", imageSrcSet: props.srcSet, imageSizes: props.sizes, fetchPriority: "high" });
  }
  return <img {...props} fetchPriority={priority ? "high" : undefined} />;
}
