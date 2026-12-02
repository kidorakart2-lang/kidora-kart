import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    // Uploaded assets are already optimized and served by the public R2 CDN.
    // Bypass /_next/image so the app does not depend on the optimizer or its
    // remote-pattern allowlist.
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "date-fns",
      "recharts",
      "sonner",
      "cmdk",
    ],
  },
  compiler: {
    removeConsole: { exclude: ["error"] },
  },
  async rewrites() {
    const backendUrl = (
      process.env.NEXT_PUBLIC_BACKEND_URL ||
      (process.env.NODE_ENV === "production"
        ? "https://api.ratnavya.in"
        : "http://localhost:5000")
    ).replace(/\/+$/, "");
    const frontendUrl = (
      process.env.NEXT_PUBLIC_FRONTEND_URL ||
      (process.env.NODE_ENV === "production"
        ? "https://ratnavya.in"
        : "http://localhost:3000")
    ).replace(/\/+$/, "");
    return [
      // Route /api/revalidate to the web frontend (for cache invalidation)
      // so it doesn't get proxied to the backend API server.
      {
        source: "/api/revalidate",
        destination: `${frontendUrl}/api/revalidate`,
      },
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
