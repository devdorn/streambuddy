import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["@electric-sql/pglite"],
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default nextConfig;
