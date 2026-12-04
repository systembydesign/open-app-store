import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.CONTAINER_DEV === "true" ? { watchOptions: { pollIntervalMs: 1000 } } : {}),
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
      },
      {
        protocol: "http",
        hostname: "localhost",
      },
    ],
  },
};

export default nextConfig;
