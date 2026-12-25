import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { DeviceChallengePageClient } from "@/components/pass23-security-pol-ux";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    title: `${m.p23ChallengePageTitle} · Ruvora`,
    robots: { index: false, follow: false },
  };
}

export default function DeviceChallengePage() {
  return <DeviceChallengePageClient />;
}
