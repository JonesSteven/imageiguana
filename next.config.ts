import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Self-contained app: no third-party origins. 'unsafe-inline' for scripts is
// required by Next's bootstrap and the inline UI-mode script in layout.tsx;
// a nonce pipeline is disproportionate for a single-user tool. Dev needs
// 'unsafe-eval' and ws: for HMR.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  `connect-src 'self'${isProd ? "" : " ws:"}`,
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // Baked in at build time (the standalone server serializes the config, so
  // the value survives to runtime). Surfaced at /api/version and on the login
  // page so a deployment's freshness can be verified at a glance.
  env: {
    NEXT_PUBLIC_BUILD_STAMP: new Date().toISOString(),
  },
  // The app never renders next/image; disabling the optimizer removes the
  // bundled-sharp attack surface and keeps /_next/image from doing work.
  images: { unoptimized: true },
  experimental: {
    // proxy.ts causes Next to buffer request bodies; the 10MB default SILENTLY
    // TRUNCATES anything larger (no error) before the route sees it. Keep this
    // above MAX_UPLOAD_BYTES (15MB, src/lib/validation.ts) plus multipart
    // overhead so the app's own size check is what rejects oversized uploads.
    proxyClientMaxBodySize: "16mb",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
