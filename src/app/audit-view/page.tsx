import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { PublicAuditViewPortalPage } from "@/components/pass22-security-merkle-ux";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    title: m.p22AuditViewTitle,
    description: m.p22AuditViewSubtitle,
    alternates: { canonical: "/audit-view" },
  };
}

export default function AuditViewPage() {
  return <PublicAuditViewPortalPage />;
}
