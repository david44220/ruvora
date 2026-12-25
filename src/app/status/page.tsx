import type { Metadata } from "next";
import { cookies } from "next/headers";
import { messages } from "@/i18n/messages";
import { getPublicOperationalStatus, type PublicOperationalStatus } from "@/server/pass20";
import { PublicOperationalStatusPage } from "@/components/pass20-security-status-ux";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  return {
    title: `${m.p20StatusNavLabel} · Ruvora`,
    description: m.p20StatusSubtitle,
    alternates: { canonical: "/status" },
    openGraph: {
      title: `${m.p20StatusTitle} · Ruvora`,
      description: m.p20StatusSubtitle,
      url: "/status",
      images: [{ url: "/assets/share/ruvora-home.webp", width: 1200, height: 630 }],
    },
  };
}

export default async function StatusPage() {
  let initial: PublicOperationalStatus;
  try {
    initial = await getPublicOperationalStatus();
  } catch {
    initial = {
      schema: "ruvora.system_status.v1",
      status: "DEGRADED",
      environment: process.env.RUVORA_ENV || process.env.NODE_ENV || "development",
      isDevelopment: process.env.NODE_ENV !== "production",
      checkedAt: new Date().toISOString(),
      withdrawalsPaused: false,
      database: { connected: false, migrationsApplied: 0 },
      ledger: {
        balanced: false,
        netSumMinor: "0",
        transactionCount: 0,
        unbalancedTransactions: 0,
      },
      merkleCheckpoint: null,
      proofOfLiabilities: {
        rootHash: "",
        totalLiabilitiesMinor: "0",
        includedAccountsCount: 0,
      },
      queues: { mailPending: 0, mailFailed: 0, webhooksPending: 0, webhooksFailed: 0 },
      integrity: { algorithm: "SHA-256", canonicalPayloadSha256: "", ed25519KeyId: "" },
    };
  }
  return <PublicOperationalStatusPage initial={initial} />;
}
