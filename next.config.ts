import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep long-running coding jobs on the home server when hosted on Vercel.
  async rewrites() {
    if (process.env.VERCEL !== "1") return [];
    const origin = "https://desktop-kskqesf.tailfb65c6.ts.net/nextoris";
    return {
      beforeFiles: [
        { source: "/api/:path*", destination: `${origin}/api/:path*/` },
        { source: "/nextoris/api/:path*", destination: `${origin}/api/:path*/` },
      ],
    };
  },
  skipTrailingSlashRedirect: process.env.VERCEL === "1",
  basePath: process.env.NEXT_PUBLIC_NEXTORIS_BASE_PATH || "",
  trailingSlash: Boolean(process.env.NEXT_PUBLIC_NEXTORIS_BASE_PATH),
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
