import type { MetadataRoute } from "next";
import { publicSiteOrigin } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const origin = publicSiteOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/explore",
          "/deals",
          "/creators",
          "/packs",
          "/economy",
          "/media-kit",
          "/events",
          "/offers",
          "/c",
          "/@",
        ],
        disallow: [
          "/app",
          "/admin",
          "/api",
          "/go",
          "/go-card",
          "/embed",
          "/reports",
          "/login",
          "/register",
          "/onboarding",
          "/verify-email",
          "/reset-password",
          "/forgot-password",
          "/share-unavailable",
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
