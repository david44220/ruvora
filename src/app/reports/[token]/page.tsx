import type { Metadata } from "next";
import { getPublicCampaignShareReport } from "@/server/campaign-reports";
import { AppError } from "@/server/errors";
import { PublicCampaignShareReportView } from "@/components/pass14-public";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Campaign Share Report · Ruvora",
  robots: { index: false, follow: false },
};

export default async function PublicCampaignReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let report: Awaited<ReturnType<typeof getPublicCampaignShareReport>> | null = null;
  try {
    report = await getPublicCampaignShareReport(token);
  } catch (error) {
    if (!(error instanceof AppError && error.status === 404)) {
      throw error;
    }
  }
  return <PublicCampaignShareReportView report={report} />;
}
