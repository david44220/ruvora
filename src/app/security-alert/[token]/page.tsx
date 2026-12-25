import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { inspectEmergencyActionToken } from "@/server/pass23";
import { SafeGetNotMeAlertPageClient } from "@/components/pass23-security-pol-ux";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    title: `${m.p23NotMeTitle} · Ruvora`,
    robots: { index: false, follow: false },
  };
}

export default async function SecurityAlertPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // Safe-GET: strictly read-only inspection (never modifies DB or account state on GET!)
  const initialInspection = await inspectEmergencyActionToken(token);
  return <SafeGetNotMeAlertPageClient token={token} initialInspection={initialInspection} />;
}
