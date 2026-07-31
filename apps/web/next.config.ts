import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@expone/core", "@expone/ai"],
  distDir: process.env.NEXT_DIST_DIR ?? ".next"
};

export default nextConfig;
