import type { NextConfig } from "next";

// Frozen into the build (standalone output stores the config), so build and server agree.
const deploymentId = process.env.NEXT_DEPLOYMENT_ID || `b${Date.now().toString(36)}`;

const config: NextConfig = {
  poweredByHeader: false,
  deploymentId,
  serverExternalPackages: ["mysql2", "nodemailer", "sanitize-html"],
  // Shared hosting caps threads per account; a parallel build aborts with EAGAIN.
  experimental: { serverActions: { bodySizeLimit: "4mb" }, cpus: 1, workerThreads: false, staleTimes: { dynamic: 30, static: 300 }, inlineCss: true /* CSS in the HTML: no render-blocking stylesheet request */ },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
      // No plugins, no <base> hijack, and only this site may frame the panel.
      { key: "Content-Security-Policy", value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'" },
    ] }];
  },
};
export default config;
