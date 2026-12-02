import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  const base = publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/app", "/onboarding", "/auth", "/reset-password", "/admin"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
