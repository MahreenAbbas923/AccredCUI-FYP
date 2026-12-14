const backendUrl = process.env.BACKEND_URL ?? "http://localhost:4000";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // AI generation through /api can take up to about two minutes; the default proxy timeout is 30 seconds.
  experimental: { proxyTimeout: 200000 },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
};

export default nextConfig;
