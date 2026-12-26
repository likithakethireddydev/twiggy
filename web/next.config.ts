import type { NextConfig } from "next";
import path from "node:path";

// Read at build time. The browser only ever talks to this origin, so cookies stay first-party and /mcp works on the public URL.
const api = process.env.API_URL ?? "http://localhost:4000";
const csp = ["default-src 'self'", `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`, "style-src 'self' 'unsafe-inline'", "object-src 'none'", "script-src-attr 'none'", "img-src 'self' data: blob:", "connect-src 'self' blob: data:", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"].join("; ");

export default {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, ".."),
  poweredByHeader: false,
  images: { unoptimized: true }, // photos are already the right size, so the resizing address isn't needed and stays shut
  experimental: { proxyTimeout: 120_000 },
  rewrites: async () => [{ source: "/api/:path*", destination: `${api}/api/:path*` }, { source: "/mcp", destination: `${api}/mcp` }],
  headers: async () => [
    { source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: csp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "same-origin" }, { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), serial=(), bluetooth=(), display-capture=()" }, { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }, { key: "X-Frame-Options", value: "DENY" }, { key: "Cross-Origin-Opener-Policy", value: "same-origin" }] },
    { source: "/photos/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }, // safe: every address carries the picture's own fingerprint,
  ],
} satisfies NextConfig;
