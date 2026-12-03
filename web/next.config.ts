import type { NextConfig } from "next";
import { FIXTURE_WIDTHS } from "./src/lib/image-widths";

const nextConfig: NextConfig = {
  output: "export",
  distDir: "dist",
  // `/lab/` is written as `lab/index.html`, which S3, CloudFront and every static server resolve.
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    // srcset widths match the pre-generated fixture widths exactly.
    imageSizes: FIXTURE_WIDTHS.slice(0, 1),
    deviceSizes: FIXTURE_WIDTHS.slice(1),
  },
};

export default nextConfig;
