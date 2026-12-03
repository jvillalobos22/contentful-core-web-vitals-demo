import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  distDir: "dist",
  // `/lab/` is written as `lab/index.html`, which S3, CloudFront and every static server resolve.
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // The whole stylesheet (4.4 KB gzip) as a <style> in each page instead of a render-blocking <link>.
    inlineCss: true,
  },
};

export default nextConfig;
