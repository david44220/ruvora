import type { Activity, Campaign, User } from "@/lib/types";

export interface AdminData {
  campaigns: Campaign[];
  activities: (Activity & { evidence?: string })[];
  validatedActivities?: (Activity & { evidence?: string })[];
  users: User[];
  distributions: { id: string; state: string; startAt: string; endAt: string }[];
  auditLogs: { id: string; action: string; targetId: string; createdAt: string }[];
  rules: { id: string; version: string; config: unknown } | null;
  profitability: {
    retainedRevenueMinor: string;
    grossValidatedRevenueMinor: string;
    eventPrizeLiabilitiesMinor: string;
    advertiserAvailableMinor: string;
    distributionPoolMinor: string;
    userLiabilitiesMinor: string;
    campaignLiabilitiesMinor: string;
    targetOperatingProfitMinor: string;
    isDemo: boolean;
  };
}
