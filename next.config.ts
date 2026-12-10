import type { NextConfig } from "next";
import { createHash } from "node:crypto";

// Server action IDs are salted with this key. Without a fixed key every build gets a random one, so a page left open
// across a deploy fails its next button click ("Server Action not found"). Derived from APP_SECRET so it stays the same.
if (!process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY && process.env.APP_SECRET)
  process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY = createHash("sha256").update(`server-actions:${process.env.APP_SECRET}`).digest("base64");

// Frozen into the build (standalone output stores the config), so build and server agree.
const deploymentId = process.env.NEXT_DEPLOYMENT_ID || `b${Date.now().toString(36)}`;

const config: NextConfig = {
  poweredByHeader: false,
  deploymentId,
  serverExternalPackages: ["mysql2", "nodemailer", "sanitize-html", "imapflow"],
  // Shared hosting caps threads per account; a parallel build aborts with EAGAIN.
  experimental: { serverActions: { bodySizeLimit: "4mb" }, cpus: 1, workerThreads: false, staleTimes: { dynamic: 30, static: 120 } },
  async headers() {
    const developmentEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
      // No plugins, no <base> hijack, and only this site may frame the panel.
      // Only this site's own scripts may run (checked live: no page loads anything from another origin). Inline scripts stay allowed because Next.js needs them.
      { key: "Content-Security-Policy", value: `default-src 'self'; script-src 'self' 'unsafe-inline'${developmentEval}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data:; connect-src 'self'; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'` },
    ] }];
  },
};
export default config;
