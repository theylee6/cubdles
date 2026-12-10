import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const payments =
  process.env.NEXT_PUBLIC_MONETISATION_ENABLED?.trim() === "true";
const captcha = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
const rzp = (hosts: string) => (payments ? ` ${hosts}` : "");
const cf = captcha ? " https://challenges.cloudflare.com" : "";

/**
 * Content Security Policy. Next.js inlines small bootstrap scripts, so scripts allow 'unsafe-inline'
 * (no user content is ever rendered as HTML). Third parties are limited to Supabase, GIPHY images, and
 * Razorpay checkout / Cloudflare Turnstile only when those features are switched on.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${rzp("https://checkout.razorpay.com")}${cf}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://*.supabase.co https://*.giphy.com${rzp("https://*.razorpay.com")}`,
  "font-src 'self'",
  "media-src 'self' blob: https://*.supabase.co",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co${rzp("https://api.razorpay.com https://lumberjack.razorpay.com")}${cf}`,
  `frame-src 'none'${rzp("https://api.razorpay.com https://checkout.razorpay.com")}${cf}`.replace(
    "'none' ",
    "",
  ),
  `form-action 'self' https://*.supabase.co https://accounts.google.com https://appleid.apple.com${rzp("https://api.razorpay.com")}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: `camera=(self), microphone=(self), geolocation=(self), payment=${payments ? '(self "https://api.razorpay.com")' : "()"}`,
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  experimental: {
    // Photos are resized in the browser first; 4 MB stays under Vercel's 4.5 MB request cap.
    serverActions: { bodySizeLimit: "4mb" },
  },
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
