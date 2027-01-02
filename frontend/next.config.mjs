/** @type {import('next').NextConfig} */

// Where /api/* calls get proxied. In prod (Railway) set API_PROXY_TARGET to
// the backend service URL; locally it falls back to the uvicorn default.
// Proxying through the frontend's own origin keeps the backend's cookies
// first-party (SameSite=lax works), so the OTP → signup cookie bridge holds.
const API_PROXY_TARGET = process.env.API_PROXY_TARGET || "http://localhost:8000";

// The component interactor (/interactor) is a design tool. Any Railway branch
// except main gets it, so the live site never does. Fixed when the app is built.
const branch = process.env.RAILWAY_GIT_BRANCH;
const interactor = process.env.NODE_ENV === "development" || process.env.COMPONENT_INTERACTOR === "1" || (!!branch && branch !== "main");
console.log(`component_interactor enabled=${interactor}`);

const nextConfig = {
  reactStrictMode: true,
  env: { COMPONENT_INTERACTOR: interactor ? "1" : "" },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${API_PROXY_TARGET}/:path*`,
      },
    ];
  },
};

export default nextConfig;
