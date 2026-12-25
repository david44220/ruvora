import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { PublicVerifyReceiptPage } from "@/components/pass22-security-merkle-ux";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    title: m.p22VerifyNavLabel,
    description: m.p22VerifyPageSubtitle,
    alternates: { canonical: "/verify-receipt" },
  };
}

export default function VerifyReceiptPage() {
  return <PublicVerifyReceiptPage />;
}
