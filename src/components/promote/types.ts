import type { MessageKey } from "@/i18n/messages";
import type { CreativeBrief, User } from "@/lib/types";
import type { CreatorPostPlanItem, CreatorRetentionData } from "../pass08-retention";
import type { AudienceSummaryData, CreatorCollectionSummary } from "../pass09-collections";

export type PromoteTab = "studio" | "packs" | "audience" | "stats";

export interface PromoteCampaignItem {
  id: string;
  name: string;
  description: string;
  objective: string;
  deliveryMode: string;
  creativeBrief: CreativeBrief | null;
  canParticipate: boolean;
  isDemo: boolean;
  relevanceScore?: number;
  matchReasons?: string[];
  budgetRemainingPct?: number;
  promoCode: { code: string; discountLabel: string; usesCount: number } | null;
  showcaseItem: { id: string; collectionName: string; creatorNote: string } | null;
}

export interface PromoteEventItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  state: string;
  startAt: string;
  endAt: string;
  isDemo: boolean;
  localizedContent?: {
    en?: { title?: string; description?: string };
    fr?: { title?: string; description?: string };
  } | null;
  shareUrl: string;
}

export interface PromoteShareLink {
  id: string;
  slug: string;
  customSlug?: string | null;
  subId?: string | null;
  url: string;
  customUrl?: string | null;
  bridgeEnabled?: boolean;
  source: string;
  socialChannel: string;
  campaignId: string | null;
  campaignName: string | null;
  eventsCount: number;
  createdAt: string;
}

export interface ShowcaseEntry {
  id: string;
  campaignId: string;
  collectionName: string;
  creatorNote: string;
  sortOrder: number;
  campaign: {
    id: string;
    name: string;
    description: string;
    objective: string;
    state: string;
  };
  promoCode: string | null;
}

export interface ChannelMetric {
  channel: string;
  visits: number;
  sessions: number;
  registrations: number;
  kitShares: number;
  validatedActions: number;
  conversionRatePct: number;
  creatorRuMicros: string;
}

export interface SubIdMetric {
  id: string;
  subId: string;
  slug: string;
  url: string;
  source: string;
  socialChannel: string;
  campaignId: string | null;
  campaignName: string | null;
  clicks: number;
  sessions: number;
  validatedActions: number;
  conversionRatePct: number;
  creatorRuMicros: string;
  createdAt: string;
}

export interface BroadcastItem {
  id: string;
  campaignId: string | null;
  campaignName: string | null;
  collectionId: string | null;
  collectionTitle: string | null;
  subject: string;
  message: string;
  locale: string;
  status?: string;
  sourceFilter?: string;
  scheduledFor?: string | null;
  sentAt?: string | null;
  recipientCount: number;
  queuedCount: number;
  targetUrl: string;
  promoCode: string | null;
  createdAt: string;
}

export interface AudienceBroadcastSummary {
  nextAllowedAt: string | null;
  broadcasts: BroadcastItem[];
}

export interface ReferralFunnelData {
  invitedCount: number;
  publishedProfiles: number;
  activeReferees: number;
  validatedCreditsCount: number;
  referralRuMicros: string;
  monthlyCapMicros: string;
  maxQualifiedReferees: number;
  byChannel?: {
    channel: string;
    visits: number;
    registrations: number;
    qualifiedReferees: number;
    referralRuMicros: string;
  }[];
}

export interface PromoteHubData {
  user: User;
  isCreatorEligible: boolean;
  canParticipate: boolean;
  followerThreshold: number;
  profileEntry: { slug: string; url: string; socialChannel: string } | null;
  referralEntry: { slug: string; url: string; socialChannel: string } | null;
  campaigns: PromoteCampaignItem[];
  events?: PromoteEventItem[];
  shareLinks: PromoteShareLink[];
  showcase: ShowcaseEntry[];
  channelAnalytics: ChannelMetric[];
  subIdAnalytics?: SubIdMetric[];
  referralFunnel: ReferralFunnelData;
  retention?: CreatorRetentionData;
  postPlans?: CreatorPostPlanItem[];
  collections?: CreatorCollectionSummary[];
  audience?: AudienceSummaryData;
  broadcasts?: AudienceBroadcastSummary;
  goal?: import("@/lib/types").CreatorGoalProgress;
}

export const MATCH_REASON_LABELS: Record<string, MessageKey> = {
  MATCH_CATEGORY: "p11MatchReasonCategory",
  MATCH_COUNTRY: "p11MatchReasonCountry",
  MATCH_CITY: "p11MatchReasonCity",
  MATCH_PLATFORM: "p11MatchReasonPlatform",
  MATCH_LANGUAGE: "p11MatchReasonLanguage",
  MATCH_VERIFIED_AUDIENCE: "p11MatchReasonAudience",
  MATCH_BUDGET_HEALTHY: "p11MatchReasonBudget",
  MATCH_CHANNEL_HISTORY: "p11MatchReasonHistory",
};
