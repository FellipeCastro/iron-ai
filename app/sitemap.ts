import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/env";
import { PRIVACY_URL, TERMS_URL } from "@/lib/routes";

// Bump these when the page content changes; search engines use them to decide when to recrawl.
const HOME_UPDATED = "2026-12-17";
// Match the "updatedAt" shown on each legal page.
const PRIVACY_UPDATED = "2026-12-08";
const TERMS_UPDATED = "2026-10-28";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return [
    { url: base, lastModified: HOME_UPDATED, changeFrequency: "weekly", priority: 1 },
    { url: `${base}${PRIVACY_URL}`, lastModified: PRIVACY_UPDATED, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}${TERMS_URL}`, lastModified: TERMS_UPDATED, changeFrequency: "yearly", priority: 0.3 },
  ];
}
