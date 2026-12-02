import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Never expose GITHUB_TOKEN or server secrets via `env` or `NEXT_PUBLIC_*`.
};

export default nextConfig;
