"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Plus,
  ArrowUpRight,
  Layers3,
  Aperture,
  CircleDollarSign,
  Check,
  Sparkles,
  Tag,
  Copy,
  QrCode,
  Users,
  Megaphone,
  Smartphone,
  FileText,
  Search,
  Bookmark,
  Download,
  Eye,
  EyeOff,
} from "lucide-react";
import Link from "next/link";
import { useLocale } from "@/i18n/provider";
import { type MessageKey } from "@/i18n/messages";
import { api, minorMoney, ruNumber } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { type Campaign, type Dashboard } from "@/lib/types";
import { CAMPAIGN_TEMPLATES, type CampaignTemplatePreset } from "@/lib/campaign-templates";
import { filterAndSortOpportunities, type OpportunitySortKey } from "@/lib/pass14";
import { Notice, Status, Empty, Loading, Skeleton } from "./ui";
import { PageTitle, Stat } from "./workspace-ui";
import { StickyContextMiniBar } from "./pass21-security-trust-ux";
import { TrackedShare } from "./growth";
import type { ManagedEvent } from "./event-studio";
import { useDashboard } from "./app-context";
import { PromoQrBox } from "./pass04-creator";
import { CreatorInvitationsAndUgcPanel } from "./pass05-creator";
import { WorkspaceSwitcherBar } from "./pass05-advertiser";
import { CampaignTopUpBox } from "./pass10-advertiser-pro";
import type { AdvertiserTemplateDto } from "./pass13-advertiser";
import { SavedOpportunityFiltersBar } from "./pass15-workspace";
import { CampaignAbCapacityCalculatorCard } from "./pass19-ops-proofs-analytics";
import { CampaignBurnGuardrailBadge } from "./pass20-security-status-ux";
import {
  CampaignPreflightReadinessCard,
  type CampaignPreflightCardInput,
} from "./pass23-security-pol-ux";
import { UrlPreflightCheckerWidget } from "./pass24-security-audit-ux";
import { FilterResetChip, UnsavedChangesPill } from "./pass25-clarity-ux";
import { SavedOfferPrivateNoteEditor } from "./pass26-security-features-ux";
import { CampaignTeamNotesPanel } from "./pass27-alerts-notes-ux";
import {
  FeaturedBoostAction,
  PriorityReviewAction,
  UgcPrecheckWidget,
} from "./pass28-monetization-ops-ux";

const AdvertiserCampaignsTab = dynamic(
  () => import("./advertiser/AdvertiserCampaignsTab").then((m) => m.AdvertiserCampaignsTab),
  { loading: () => <Skeleton rows={3} /> },
);
const AdvertiserCreatorsTab = dynamic(
  () => import("./advertiser/AdvertiserCreatorsTab").then((m) => m.AdvertiserCreatorsTab),
  { loading: () => <Skeleton rows={2} /> },
);
const AdvertiserAnalyticsTab = dynamic(
  () => import("./advertiser/AdvertiserAnalyticsTab").then((m) => m.AdvertiserAnalyticsTab),
  { loading: () => <Skeleton rows={2} /> },
);
const AdvertiserOpsTab = dynamic(
  () => import("./advertiser/AdvertiserOpsTab").then((m) => m.AdvertiserOpsTab),
  { loading: () => <Skeleton rows={3} /> },
);

const TARGET_PLATFORMS = ["Instagram", "TikTok", "YouTube", "Twitch", "X", "Discord"] as const;

interface AudienceEstimate {
  matchingCreators: number;
  verifiedCreators: number;
  matchingParticipants: number;
  totalFollowersReach: number;
  estimatedMaxActions: number | null;
}

export function CampaignForm({
  onCreated,
  workspaceId,
  initialPersonalTemplate = null,
  whatIfPreset = null,
}: {
  onCreated: () => void;
  workspaceId?: string;
  initialPersonalTemplate?: AdvertiserTemplateDto | null;
  whatIfPreset?: {
    budgetMinor: string;
    dailyBudgetMinor: string;
    unitCostMinor: string;
    nonce: number;
  } | null;
}) {
  const { t, locale } = useLocale();
  const action = useAction();
  const estimateAction = useAction();
  const events = useResource<{ events: ManagedEvent[] }>("/events/manage");
  const formRef = useRef<HTMLFormElement | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | "all">(1);
  const [budgetVal, setBudgetVal] = useState(
    () => whatIfPreset?.budgetMinor || initialPersonalTemplate?.suggestedBudgetMinor || "",
  );
  const [dailyVal, setDailyVal] = useState(
    () => whatIfPreset?.dailyBudgetMinor || initialPersonalTemplate?.dailyCapMinor || "",
  );
  const [unitVal, setUnitVal] = useState(
    () => whatIfPreset?.unitCostMinor || initialPersonalTemplate?.unitPriceMinor || "",
  );
  const [abVarAUrl, setAbVarAUrl] = useState("");
  const [abVarBUrl, setAbVarBUrl] = useState("");
  const [abWeightA, setAbWeightA] = useState("50");
  const [abWeightB, setAbWeightB] = useState("50");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(
    () => initialPersonalTemplate?.targetPlatforms ?? [],
  );
  const [estimate, setEstimate] = useState<AudienceEstimate | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [preflightInput, setPreflightInput] = useState<CampaignPreflightCardInput>(() => {
    const bMinor = Number(
      whatIfPreset?.budgetMinor || initialPersonalTemplate?.suggestedBudgetMinor || 0,
    );
    const uMinor = Number(
      whatIfPreset?.unitCostMinor || initialPersonalTemplate?.unitPriceMinor || 0,
    );
    return {
      budgetEur: Number.isFinite(bMinor) ? bMinor / 100 : 0,
      unitPriceEur: Number.isFinite(uMinor) ? uMinor / 100 : 0,
      hasAbVariant: false,
      targetCountriesCount: initialPersonalTemplate?.targetCountries?.length ?? 0,
      targetPlatformsCount: initialPersonalTemplate?.targetPlatforms?.length ?? 0,
      briefLength: (initialPersonalTemplate?.description ?? "").trim().length,
      destinationUrl: "",
      startsAt: undefined,
      endsAt: undefined,
      hasWebhookConfigured: false,
    };
  });
  const [templateNotice, setTemplateNotice] = useState<string | null>(() =>
    whatIfPreset
      ? t("p16WhatIfAppliedToast")
      : initialPersonalTemplate
        ? t("p13PersonalTplApplied")
        : null,
  );
  const wsQuery = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";

  function syncPreflightFromForm() {
    setFormDirty(true);
    const form = formRef.current;
    if (!form) return;
    const f = new FormData(form);
    const bMinor = Number(f.get("budgetMinor") || 0);
    const uMinor = Number(f.get("unitCostMinor") || 0);
    const countries = String(f.get("allowedCountries") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const briefCombined = [
      String(f.get("description") || ""),
      String(f.get("briefHeadline") || ""),
      String(f.get("briefTalkingPoints") || ""),
    ]
      .join(" ")
      .trim();
    const varA = String(f.get("abVariantAUrl") || "").trim();
    const varB = String(f.get("abVariantBUrl") || "").trim();
    setPreflightInput({
      budgetEur: Number.isFinite(bMinor) ? bMinor / 100 : 0,
      unitPriceEur: Number.isFinite(uMinor) ? uMinor / 100 : 0,
      hasAbVariant: Boolean(varA || varB),
      targetCountriesCount: countries.length,
      targetPlatformsCount: selectedPlatforms.length,
      briefLength: briefCombined.length,
      destinationUrl: String(f.get("destinationUrl") || ""),
      startsAt: String(f.get("startAt") || "") || undefined,
      endsAt: String(f.get("endAt") || "") || undefined,
      hasWebhookConfigured: String(f.get("objective") || "") !== "CONVERSION",
    });
  }

  useEffect(() => {
    if (!formRef.current) return;
    const form = formRef.current;
    const setField = (name: string, val: string) => {
      const el = form.elements.namedItem(name) as
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
      if (el) el.value = val;
    };

    if (whatIfPreset) {
      setField("budgetMinor", whatIfPreset.budgetMinor);
      setField("dailyBudgetMinor", whatIfPreset.dailyBudgetMinor);
      setField("unitCostMinor", whatIfPreset.unitCostMinor);
    }

    if (!initialPersonalTemplate) return;
    const now = new Date();
    const end = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    setField("name", initialPersonalTemplate.name);
    setField("objective", initialPersonalTemplate.objective);
    setField("deliveryMode", initialPersonalTemplate.deliveryMode);
    if (initialPersonalTemplate.description) {
      setField("description", initialPersonalTemplate.description);
    }
    setField("budgetMinor", initialPersonalTemplate.suggestedBudgetMinor);
    setField("dailyBudgetMinor", initialPersonalTemplate.dailyCapMinor);
    setField("unitCostMinor", initialPersonalTemplate.unitPriceMinor);
    setField("allowedCountries", initialPersonalTemplate.targetCountries.join(", "));
    setField("creatorCategories", initialPersonalTemplate.category);
    if (initialPersonalTemplate.minFollowers > 0) {
      setField("minimumCreatorFollowers", String(initialPersonalTemplate.minFollowers));
    }
    if (initialPersonalTemplate.creativeBrief) {
      setField("briefHeadline", initialPersonalTemplate.creativeBrief.slice(0, 140));
    }
    setField("startAt", fmt(now));
    setField("endAt", fmt(end));
  }, [initialPersonalTemplate, whatIfPreset]);

  const previewEur = (raw: string) => {
    if (!/^\d+$/.test(raw.trim())) return null;
    try {
      return `${t("p2FormattedAmount")}: ${minorMoney(raw.trim(), locale)}`;
    } catch {
      return null;
    }
  };

  function togglePlatform(p: string) {
    setSelectedPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  }

  function applyTemplate(tpl: CampaignTemplatePreset) {
    const form = formRef.current;
    if (!form) return;
    const setField = (name: string, val: string) => {
      const el = form.elements.namedItem(name) as
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
      if (el) el.value = val;
    };
    const lang = locale === "fr" ? "fr" : "en";
    const now = new Date();
    const end = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    setField("name", tpl.name[lang]);
    setField("objective", tpl.objective);
    setField("deliveryMode", tpl.deliveryMode);
    setField("destinationUrl", tpl.destinationUrl);
    setField("budgetMinor", tpl.budgetMinor);
    setField("dailyBudgetMinor", tpl.dailyBudgetMinor);
    setField("unitCostMinor", tpl.unitCostMinor);
    setBudgetVal(tpl.budgetMinor);
    setDailyVal(tpl.dailyBudgetMinor);
    setUnitVal(tpl.unitCostMinor);
    setField("allowedCountries", tpl.allowedCountries);
    setField("allowedCities", tpl.allowedCities);
    setField("allowedLanguages", tpl.allowedLanguages);
    setField("creatorCategories", tpl.creatorCategories);
    setField("minimumCreatorFollowers", tpl.minimumCreatorFollowers);
    setField("maximumCreatorFollowers", tpl.maximumCreatorFollowers);
    setField("startAt", fmt(now));
    setField("endAt", fmt(end));
    setField("briefHeadline", tpl.briefHeadline[lang]);
    setField("briefFormat", tpl.briefFormat[lang]);
    setField("briefTalkingPoints", tpl.briefTalkingPoints[lang]);
    setField("briefHashtags", tpl.briefHashtags);
    setField("briefCta", tpl.briefCta[lang]);
    setField("briefDisclosure", tpl.briefDisclosure[lang]);
    setField("briefHooks", tpl.briefHooks[lang]);
    setField(
      "briefBrandTone",
      lang === "fr" ? "Authentique, chaleureux et concis" : "Authentic, warm, and concise",
    );
    setField("briefColorPalette", "#0B0A09, #EDBD89, #F4F0E8");
    setField(
      "briefDos",
      lang === "fr"
        ? "Montrer l'usage réel du produit\nAfficher clairement la mention partenaire"
        : "Show real everyday product usage\nInclude the mandatory partner disclosure clearly",
    );
    setField(
      "briefDonts",
      lang === "fr"
        ? "Aucune promesse de gain garanti\nÉviter les captures génériques sans contexte"
        : "No guaranteed earnings claims\nAvoid generic stock overlays without context",
    );
    setField("smartIosUrl", tpl.smartIosUrl ?? "");
    setField("smartAndroidUrl", tpl.smartAndroidUrl ?? "");
    setSelectedPlatforms(tpl.platforms);
    setTemplateNotice(t("p7TemplateApplied"));
    syncPreflightFromForm();
  }

  function parseTargeting(f: FormData) {
    const maxRaw = String(f.get("maximumCreatorFollowers") || "").trim();
    return {
      allowedCountries: String(f.get("allowedCountries") || "")
        .split(",")
        .map((v) => v.trim().toUpperCase())
        .filter((v) => /^[A-Z]{2}$/.test(v)),
      allowedCities: String(f.get("allowedCities") || "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
      allowedLanguages: String(f.get("allowedLanguages") || "")
        .split(",")
        .map((v) => v.trim().toLowerCase())
        .filter((v): v is "fr" | "en" | "es" | "de" | "it" | "pt" =>
          ["fr", "en", "es", "de", "it", "pt"].includes(v),
        ),
      allowedPlatforms: selectedPlatforms,
      creatorCategories: String(f.get("creatorCategories") || "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
      minimumCreatorFollowers: Number(f.get("minimumCreatorFollowers") || 0),
      maximumCreatorFollowers: maxRaw ? Number(maxRaw) : null,
      requireVerifiedAudience: f.get("requireVerifiedAudience") === "on",
      minimumReliabilityScore: Number(f.get("minimumReliabilityScore") || 0),
    };
  }

  async function runEstimate() {
    if (!formRef.current) return;
    const f = new FormData(formRef.current);
    const targeting = parseTargeting(f);
    const out = await estimateAction.run(() =>
      api<AudienceEstimate>(`/campaigns/estimate${wsQuery}`, {
        ...targeting,
        ...(/^\d+$/.test(budgetVal.trim()) && Number(budgetVal) > 0
          ? { budgetMinor: budgetVal.trim() }
          : {}),
        ...(/^\d+$/.test(unitVal.trim()) && Number(unitVal) > 0
          ? { unitCostMinor: unitVal.trim() }
          : {}),
      }),
    );
    if (out) setEstimate(out);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const targeting = parseTargeting(f);

    const headline = String(f.get("briefHeadline") || "").trim();
    const talkingPoints = String(f.get("briefTalkingPoints") || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const hashtags = String(f.get("briefHashtags") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const cta = String(f.get("briefCta") || "").trim();
    const formatHint = String(f.get("briefFormat") || "").trim();
    const disclosureNote = String(f.get("briefDisclosure") || "").trim();
    const suggestedHooks = String(f.get("briefHooks") || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const brandTone = String(f.get("briefBrandTone") || "").trim();
    const colorPalette = String(f.get("briefColorPalette") || "")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter((c) => /^#[0-9A-F]{6}$/.test(c))
      .slice(0, 5);
    const dos = String(f.get("briefDos") || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    const donts = String(f.get("briefDonts") || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    const assetUrls = String(f.get("briefAssetUrls") || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    const hasBrief = Boolean(
      headline ||
      talkingPoints.length ||
      hashtags.length ||
      cta ||
      formatHint ||
      disclosureNote ||
      suggestedHooks.length ||
      brandTone ||
      colorPalette.length ||
      dos.length ||
      donts.length ||
      assetUrls.length,
    );

    const abVariants: { id: string; label: string; destinationUrl: string; weight: number }[] = [];
    const varALabel = String(f.get("abVariantALabel") || "").trim();
    const varAUrl = String(f.get("abVariantAUrl") || "").trim();
    const varAWeight = Number(f.get("abVariantAWeight") || 50) || 50;
    const varBLabel = String(f.get("abVariantBLabel") || "").trim();
    const varBUrl = String(f.get("abVariantBUrl") || "").trim();
    const varBWeight = Number(f.get("abVariantBWeight") || 50) || 50;
    if (varALabel && varAUrl)
      abVariants.push({ id: "A", label: varALabel, destinationUrl: varAUrl, weight: varAWeight });
    if (varBLabel && varBUrl)
      abVariants.push({ id: "B", label: varBLabel, destinationUrl: varBUrl, weight: varBWeight });

    const smartIosUrl = String(f.get("smartIosUrl") || "").trim();
    const smartAndroidUrl = String(f.get("smartAndroidUrl") || "").trim();
    const smartLocaleFr = String(f.get("smartLocaleFr") || "").trim();
    const smartLocaleEn = String(f.get("smartLocaleEn") || "").trim();
    const localeUrls: Record<string, string> = {};
    if (smartLocaleFr) localeUrls.fr = smartLocaleFr;
    if (smartLocaleEn) localeUrls.en = smartLocaleEn;
    const hasSmartRouting = Boolean(
      smartIosUrl || smartAndroidUrl || Object.keys(localeUrls).length > 0,
    );

    const maxPerCreatorRaw = String(f.get("maxActivitiesPerCreator") || "").trim();
    const result = await action.run(
      () =>
        api(`/campaigns${wsQuery}`, {
          name: f.get("name"),
          description: String(f.get("description") || "").trim(),
          ...(f.get("eventId") ? { eventId: f.get("eventId") } : {}),
          ...targeting,
          ...(maxPerCreatorRaw ? { maxActivitiesPerCreator: Number(maxPerCreatorRaw) } : {}),
          deliveryMode: String(f.get("deliveryMode") || "OPEN"),
          ...(hasBrief
            ? {
                creativeBrief: {
                  headline,
                  talkingPoints,
                  hashtags,
                  cta,
                  formatHint,
                  disclosureNote,
                  suggestedHooks,
                  assetUrls,
                  dos,
                  donts,
                  brandTone,
                  colorPalette,
                },
              }
            : {}),
          ...(abVariants.length ? { abVariants } : {}),
          ...(hasSmartRouting
            ? {
                smartRouting: {
                  ...(smartIosUrl ? { iosUrl: smartIosUrl } : {}),
                  ...(smartAndroidUrl ? { androidUrl: smartAndroidUrl } : {}),
                  ...(Object.keys(localeUrls).length > 0 ? { localeUrls } : {}),
                },
              }
            : {}),
          objective: f.get("objective"),
          destinationUrl: f.get("destinationUrl"),
          budgetMinor: f.get("budgetMinor"),
          dailyBudgetMinor: f.get("dailyBudgetMinor"),
          unitCostMinor: f.get("unitCostMinor"),
          startAt: new Date(String(f.get("startAt"))).toISOString(),
          endAt: new Date(String(f.get("endAt"))).toISOString(),
        }),
      t("campaignCreated"),
    );
    if (result) {
      setFormDirty(false);
      onCreated();
    }
  }

  return (
    <section className="panel" style={{ marginBottom: 25 }}>
      <div className="panel-header">
        <h3>{t("createCampaign")}</h3>
      </div>
      <div className="p7-templates-strip">
        <div className="p7-templates-head">
          <small className="eyebrow" style={{ margin: 0 }}>
            {t("p7TemplatesEyebrow")}
          </small>
          <p className="field-hint" style={{ margin: "4px 0 10px" }}>
            {t("p7TemplatesDesc")}
          </p>
        </div>
        <div className="platform-chip-row">
          {CAMPAIGN_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="tab-chip"
              title={tpl.summary[locale === "fr" ? "fr" : "en"]}
              onClick={() => applyTemplate(tpl)}
            >
              <Sparkles size={13} />
              {tpl.label[locale === "fr" ? "fr" : "en"]}
            </button>
          ))}
        </div>
        {templateNotice && <Notice message={templateNotice} />}
      </div>
      <form
        ref={formRef}
        onSubmit={submit}
        onInput={syncPreflightFromForm}
        onChange={syncPreflightFromForm}
        className="form-stack"
      >
        <div
          className="campaign-stepper-bar"
          role="tablist"
          aria-label={t("createCampaign")}
          data-testid="campaign-stepper-bar"
        >
          {(
            [
              { id: 1 as const, label: t("p16CampStep1") },
              { id: 2 as const, label: t("p16CampStep2") },
              { id: 3 as const, label: t("p16CampStep3") },
              { id: "all" as const, label: t("p16CampShowAll") },
            ] as const
          ).map((item) => (
            <button
              key={String(item.id)}
              type="button"
              role="tab"
              aria-selected={step === item.id}
              className={`pill-btn ${step === item.id ? "is-active" : ""}`}
              onClick={() => setStep(item.id)}
              data-testid={`campaign-step-btn-${item.id}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Step 1: Essentials, Budget & Dates */}
        <div
          className={`campaign-step-pane ${step === "all" || step === 1 ? "" : "is-hidden-step"}`}
          data-testid="campaign-step-pane-1"
        >
          <div className="form-grid">
            <label className="field">
              {t("campaignName")}
              <input name="name" minLength={3} maxLength={80} required />
            </label>
            <label className="field">
              {t("objective")}
              <select name="objective">
                {(["CLICK", "QUALIFIED_VIEW", "CONVERSION", "SPONSORED_MISSION"] as const).map(
                  (type) => (
                    <option value={type} key={type}>
                      {t(`objective${type}`)}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="field full-width">
              {t("destination")}
              <input name="destinationUrl" type="url" required pattern="https://.*" />
            </label>
            <div className="full-width">
              <UrlPreflightCheckerWidget initialUrl={preflightInput.destinationUrl} compact />
            </div>
            <label className="field">
              {t("budget")}
              <input
                name="budgetMinor"
                type="number"
                min="1"
                step="1"
                required
                onChange={(e) => setBudgetVal(e.target.value)}
              />
              {previewEur(budgetVal) && (
                <span className="money-preview">{previewEur(budgetVal)}</span>
              )}
            </label>
            <label className="field">
              {t("dailyBudget")}
              <input
                name="dailyBudgetMinor"
                type="number"
                min="1"
                step="1"
                required
                onChange={(e) => setDailyVal(e.target.value)}
              />
              {previewEur(dailyVal) && (
                <span className="money-preview">{previewEur(dailyVal)}</span>
              )}
            </label>
            <label className="field">
              {t("unitCost")}
              <input
                name="unitCostMinor"
                type="number"
                min="1"
                step="1"
                required
                onChange={(e) => setUnitVal(e.target.value)}
              />
              {previewEur(unitVal) && <span className="money-preview">{previewEur(unitVal)}</span>}
            </label>
            <label className="field">
              {t("startDate")}
              <input name="startAt" type="datetime-local" required />
            </label>
            <label className="field">
              {t("endDate")}
              <input name="endAt" type="datetime-local" required />
            </label>
            <label className="field">
              {t("p4DeliveryMode")}
              <select name="deliveryMode" defaultValue="OPEN">
                <option value="OPEN">{t("p4ModeOPEN")}</option>
                <option value="UGC_BRIEF">{t("p4ModeUGC_BRIEF")}</option>
              </select>
            </label>
            <label className="field">
              {t("p2LinkedCampaign")}
              <select name="eventId">
                <option value="">{t("p2NoLinkedCampaign")}</option>
                {events.data?.events
                  .filter((e) =>
                    ["DRAFT", "PENDING_REVIEW", "ACTIVE", "SCHEDULED"].includes(e.state),
                  )
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </div>

        {/* Step 2: Targeting & Live Audience Reach Estimator */}
        <div
          className={`campaign-step-pane ${step === "all" || step === 2 ? "" : "is-hidden-step"}`}
          data-testid="campaign-step-pane-2"
        >
          <div className="form-grid">
            <label className="field">
              {t("p2AllowedCountries")}
              <input name="allowedCountries" placeholder="FR, DE" maxLength={200} />
            </label>
            <label className="field">
              {t("p4AllowedCities")}
              <input name="allowedCities" placeholder="Paris, Lyon" maxLength={200} />
            </label>
            <label className="field">
              {t("p4AllowedLanguages")}
              <input name="allowedLanguages" placeholder="fr, en" maxLength={40} />
            </label>
            <label className="field">
              {t("p2Categories")}
              <input name="creatorCategories" maxLength={300} />
            </label>
            <label className="field">
              {t("p2MinimumFollowers")}
              <input
                name="minimumCreatorFollowers"
                type="number"
                min="0"
                step="1"
                defaultValue="0"
              />
            </label>
            <label className="field">
              {t("p4MaxFollowers")}
              <input
                name="maximumCreatorFollowers"
                type="number"
                min="0"
                step="1"
                placeholder="5000"
              />
            </label>
            <label className="field">
              {t("p4MinReliability")}
              <input
                name="minimumReliabilityScore"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue="0"
              />
            </label>
            <div className="field full-width">
              <span>{t("p4AllowedPlatforms")}</span>
              <div className="platform-chip-row">
                {TARGET_PLATFORMS.map((p) => (
                  <button
                    type="button"
                    key={p}
                    className={`tab-chip ${selectedPlatforms.includes(p) ? "active" : ""}`}
                    onClick={() => togglePlatform(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div className="field full-width">
              <label className="checkbox-field">
                <input name="requireVerifiedAudience" type="checkbox" />
                {t("p4RequireVerified")}
              </label>
            </div>
          </div>

          <div className="estimator-box" style={{ marginTop: 14 }}>
            <div className="panel-header" style={{ marginBottom: 12 }}>
              <div>
                <strong>{t("p4EstimatorTitle")}</strong>
              </div>
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={estimateAction.busy}
                onClick={() => void runEstimate()}
              >
                <Users size={15} />
                {t("p4EstimatorRefresh")}
              </button>
            </div>
            {estimate && (
              <dl className="dist-summary-grid" style={{ margin: 0 }}>
                <div>
                  <dt>{t("p4EstimatorCreators")}</dt>
                  <dd>{estimate.matchingCreators}</dd>
                </div>
                <div>
                  <dt>{t("p4EstimatorVerified")}</dt>
                  <dd>{estimate.verifiedCreators}</dd>
                </div>
                <div>
                  <dt>{t("p4EstimatorReach")}</dt>
                  <dd>{estimate.totalFollowersReach.toLocaleString(locale)}</dd>
                </div>
                <div>
                  <dt>{t("p4EstimatorMaxActions")}</dt>
                  <dd>{estimate.estimatedMaxActions ?? "—"}</dd>
                </div>
              </dl>
            )}
          </div>
        </div>

        {/* Step 3: Creative Brief, A/B Testing & Smart Routing */}
        <div
          className={`campaign-step-pane ${step === "all" || step === 3 ? "" : "is-hidden-step"}`}
          data-testid="campaign-step-pane-3"
        >
          <details className="optional-section" open={step === 3}>
            <summary>{t("p4CreativeBriefSection")}</summary>
            <div className="form-grid" style={{ marginTop: 14 }}>
              <label className="field full-width">
                {t("p4BriefHeadline")}
                <input name="briefHeadline" maxLength={120} />
              </label>
              <label className="field full-width">
                {t("p4BriefTalkingPoints")}
                <textarea name="briefTalkingPoints" rows={3} />
              </label>
              <label className="field">
                {t("p4BriefHashtags")}
                <input name="briefHashtags" placeholder="#Ruvora, #Design" maxLength={160} />
              </label>
              <label className="field">
                {t("p4BriefCta")}
                <input name="briefCta" maxLength={80} />
              </label>
              <label className="field full-width">
                {t("p4BriefFormat")}
                <input name="briefFormat" maxLength={80} placeholder="Reel 20s / Story / Short" />
              </label>
              <label className="field full-width">
                {t("p6AdvDisclosureLabel")}
                <input
                  name="briefDisclosure"
                  maxLength={160}
                  placeholder="#collaboration #lienpartenaire"
                />
              </label>
              <label className="field full-width">
                {t("p6AdvHooksLabel")}
                <textarea name="briefHooks" rows={3} />
              </label>
              <label className="field">
                {t("p8BriefBrandToneLabel")}
                <input
                  name="briefBrandTone"
                  maxLength={120}
                  placeholder={t("p8BriefBrandTonePlaceholder")}
                />
              </label>
              <label className="field">
                {t("p8BriefPaletteLabel")}
                <input name="briefColorPalette" maxLength={80} placeholder="#0B0A09, #EDBD89" />
              </label>
              <label className="field">
                {t("p8BriefDosLabel")}
                <textarea name="briefDos" rows={3} placeholder={t("p8BriefDosPlaceholder")} />
              </label>
              <label className="field">
                {t("p8BriefDontsLabel")}
                <textarea name="briefDonts" rows={3} placeholder={t("p8BriefDontsPlaceholder")} />
              </label>
              <label className="field full-width">
                {t("p8BriefAssetsLabel")}
                <textarea
                  name="briefAssetUrls"
                  rows={2}
                  placeholder="https://example.com/press-kit"
                />
              </label>
            </div>
          </details>

          <details className="optional-section" style={{ marginTop: 10 }}>
            <summary data-testid="campaign-ab-summary">{t("p4AbSection")}</summary>
            <div className="form-grid" style={{ marginTop: 14 }}>
              <label className="field">
                {t("p5MaxPerCreatorLabel")}
                <input
                  name="maxActivitiesPerCreator"
                  type="number"
                  min="1"
                  max="500"
                  placeholder="5"
                />
              </label>
              <div />
              <label className="field">
                {t("p4AbVariantALabel")}
                <input name="abVariantALabel" maxLength={60} placeholder="Landing A" />
              </label>
              <label className="field">
                {t("p4AbVariantAUrl")}
                <input
                  name="abVariantAUrl"
                  type="url"
                  pattern="https://.*"
                  onChange={(e) => setAbVarAUrl(e.target.value)}
                />
              </label>
              <label className="field">
                {t("p5AbVariantWeight")} (A)
                <input
                  name="abVariantAWeight"
                  type="number"
                  min="1"
                  max="100"
                  defaultValue={50}
                  onChange={(e) => setAbWeightA(e.target.value)}
                />
              </label>
              <label className="field">
                {t("p4AbVariantBLabel")}
                <input name="abVariantBLabel" maxLength={60} placeholder="Landing B" />
              </label>
              <label className="field">
                {t("p4AbVariantBUrl")}
                <input
                  name="abVariantBUrl"
                  type="url"
                  pattern="https://.*"
                  onChange={(e) => setAbVarBUrl(e.target.value)}
                />
              </label>
              <label className="field">
                {t("p5AbVariantWeight")} (B)
                <input
                  name="abVariantBWeight"
                  type="number"
                  min="1"
                  max="100"
                  defaultValue={50}
                  onChange={(e) => setAbWeightB(e.target.value)}
                />
              </label>
            </div>
          </details>

          <details className="optional-section" style={{ marginTop: 10 }}>
            <summary>{t("p7SmartRoutingTitle")}</summary>
            <p className="field-hint" style={{ marginTop: 10 }}>
              {t("p7SmartRoutingDesc")}
            </p>
            <div className="form-grid" style={{ marginTop: 12 }}>
              <label className="field">
                {t("p7SmartIosUrl")}
                <input
                  name="smartIosUrl"
                  type="url"
                  pattern="https://.*"
                  placeholder="https://apps.apple.com/app/..."
                />
              </label>
              <label className="field">
                {t("p7SmartAndroidUrl")}
                <input
                  name="smartAndroidUrl"
                  type="url"
                  pattern="https://.*"
                  placeholder="https://play.google.com/store/apps/..."
                />
              </label>
              <label className="field">
                {t("p7SmartLocaleFrUrl")}
                <input
                  name="smartLocaleFr"
                  type="url"
                  pattern="https://.*"
                  placeholder="https://example.com/fr"
                />
              </label>
              <label className="field">
                {t("p7SmartLocaleEnUrl")}
                <input
                  name="smartLocaleEn"
                  type="url"
                  pattern="https://.*"
                  placeholder="https://example.com/en"
                />
              </label>
            </div>
          </details>
        </div>

        <CampaignAbCapacityCalculatorCard
          budgetMinorRaw={budgetVal}
          dailyBudgetMinorRaw={dailyVal}
          unitCostMinorRaw={unitVal}
          hasVariantA={Boolean(abVarAUrl.trim())}
          hasVariantB={Boolean(abVarBUrl.trim())}
          weightA={abWeightA}
          weightB={abWeightB}
        />

        <CampaignPreflightReadinessCard input={preflightInput} />

        {action.notice && <Notice message={action.notice} error={action.failed} />}
        <div className="campaign-step-footer p23-sticky-save-bar">
          <div className="button-row">
            {step !== "all" && step > 1 && (
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              >
                {t("p16CampPrevStep")}
              </button>
            )}
            {step !== "all" && step < 3 && (
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                data-testid="campaign-next-step-btn"
              >
                {t("p16CampNextStep")}
              </button>
            )}
            <UnsavedChangesPill dirty={formDirty} testId="campaign-form-unsaved-pill" />
          </div>
          <button className="button" disabled={action.busy}>
            {t(action.busy ? "working" : "submitDraft")}
            <Plus size={17} />
          </button>
        </div>
      </form>
    </section>
  );
}
export function CampaignCard({
  campaign,
  fundingEnabled,
  workspaceId,
  reload,
}: {
  campaign: Campaign;
  fundingEnabled: boolean;
  workspaceId?: string;
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const action = useAction();
  const key = useRef<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const budgetBig = BigInt(campaign.budgetMinor || 0);
  const remainingBig = BigInt(campaign.remainingMinor || 0);
  const funded = remainingBig > 0n;
  const canTopUp =
    (campaign.state === "ACTIVE" || campaign.state === "PAUSED") &&
    new Date(campaign.endAt).getTime() > nowMs;
  const budgetUsedPct =
    typeof campaign.budgetRemainingPct === "number"
      ? Math.min(100, Math.max(0, 100 - campaign.budgetRemainingPct))
      : budgetBig > 0n && campaign.remainingMinor !== undefined
        ? Math.min(100, Math.max(0, Number(((budgetBig - remainingBig) * 100n) / budgetBig)))
        : null;
  const wsQuery = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";

  async function fund(source: "DEVELOPMENT" | "AVAILABLE" = "DEVELOPMENT") {
    key.current ??= crypto.randomUUID();
    const result = await action.run(
      () =>
        api(`/campaigns/${campaign.id}/fund${wsQuery}`, {
          source,
          amountMinor: campaign.budgetMinor,
          idempotencyKey: key.current,
        }),
      t("campaignFunded"),
    );
    if (result) await reload();
  }
  async function review() {
    const result = await action.run(
      () => api(`/campaigns/${campaign.id}/submit${wsQuery}`, {}),
      t("campaignSubmitted"),
    );
    if (result) await reload();
  }
  async function transition(next: "PAUSE" | "RESUME") {
    const result = await action.run(
      () => api(`/campaigns/${campaign.id}/transition${wsQuery}`, { action: next }),
      t(next === "PAUSE" ? "p2CampaignPaused" : "p2CampaignResumed"),
    );
    if (result) await reload();
  }
  async function duplicate() {
    const result = await action.run(
      () => api(`/campaigns/${campaign.id}/duplicate${wsQuery}`, {}),
      t("p5DuplicatedOk"),
    );
    if (result) await reload();
  }
  return (
    <article className="campaign-card">
      <div className="panel-header">
        <div className="profile-badge-row" style={{ margin: 0 }}>
          <span className="tag">
            {t(`objective${campaign.objective}` as MessageKey) || campaign.objective}
          </span>
          {campaign.deliveryMode === "UGC_BRIEF" && <span className="tag">UGC</span>}
        </div>
        <Status value={campaign.state} />
      </div>
      <h3>{campaign.name}</h3>
      <a
        className="text-link"
        href={campaign.destinationUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("visitDestination")}
        <ArrowUpRight size={15} />
      </a>
      <div className="campaign-facts">
        <div>
          <small>{t("totalBudget")}</small>
          <strong>{minorMoney(campaign.budgetMinor, locale)}</strong>
        </div>
        <div>
          <small>{t("validatedCount")}</small>
          <strong>{campaign.validatedCount || 0}</strong>
        </div>
      </div>
      {budgetUsedPct !== null && ["ACTIVE", "PAUSED", "COMPLETED"].includes(campaign.state) && (
        <>
          <div className="budget-meter" style={{ marginTop: 12 }}>
            <div className="budget-meter-label">
              <small>{t("p10BudgetUsedLabel")}</small>
              <small>{budgetUsedPct}%</small>
            </div>
            <div className="progress-track">
              <span style={{ width: `${budgetUsedPct}%` }} />
            </div>
          </div>
          <CampaignBurnGuardrailBadge
            budgetMinor={campaign.budgetMinor}
            spentMinor={(budgetBig > remainingBig ? budgetBig - remainingBig : 0n).toString()}
            dailyBudgetMinor={campaign.dailyBudgetMinor}
            createdAt={campaign.startAt}
          />
        </>
      )}
      {campaign.isDemo && (
        <p className="field-hint" style={{ marginTop: 17 }}>
          {t("demoFundsNote")}
        </p>
      )}
      {["DRAFT", "REJECTED"].includes(campaign.state) && (
        <div className="form-actions">
          {!funded && (
            <button
              className="button button-secondary"
              onClick={() => fund("AVAILABLE")}
              disabled={action.busy}
            >
              {t("p2FundMedia")}
            </button>
          )}
          {!funded && fundingEnabled && (
            <button
              className="button button-secondary"
              onClick={() => fund()}
              disabled={action.busy}
            >
              {t(action.busy ? "working" : "fundDemo")}
            </button>
          )}
          {funded && (
            <button className="button" onClick={review} disabled={action.busy}>
              {t(action.busy ? "working" : "submitReview")}
            </button>
          )}
          {!funded && !fundingEnabled && (
            <p className="field-hint">{t("campaignFundingUnavailable")}</p>
          )}
        </div>
      )}
      <div className="form-actions">
        {campaign.state === "ACTIVE" && (
          <button
            className="button button-small button-secondary"
            onClick={() => transition("PAUSE")}
            disabled={action.busy}
          >
            {t(action.busy ? "working" : "p2PauseCampaign")}
          </button>
        )}
        {campaign.state === "PAUSED" && (
          <button
            className="button button-small"
            onClick={() => transition("RESUME")}
            disabled={action.busy}
          >
            {t(action.busy ? "working" : "p2ResumeCampaign")}
          </button>
        )}
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={duplicate}
          disabled={action.busy}
        >
          <Copy size={14} aria-hidden="true" /> {t("p5DuplicateBtn")}
        </button>
        <a
          className="button button-small button-secondary"
          href={`/api/campaigns/${encodeURIComponent(campaign.id)}/report-pdf?lang=${locale}${workspaceId ? `&workspaceId=${encodeURIComponent(workspaceId)}` : ""}`}
          title={t("p10ExecReportTitle")}
          download
        >
          <FileText size={14} aria-hidden="true" /> {t("p10ExecReportBtn")}
        </a>
      </div>
      {canTopUp && (
        <CampaignTopUpBox
          campaignId={campaign.id}
          workspaceId={workspaceId}
          fundingEnabled={fundingEnabled}
          onToppedUp={reload}
        />
      )}
      {campaign.state === "ACTIVE" && (
        <FeaturedBoostAction
          campaignId={campaign.id}
          workspaceId={workspaceId}
          onSuccess={() => void reload()}
        />
      )}
      {campaign.state === "PENDING_REVIEW" && (
        <div style={{ marginTop: 8 }}>
          <PriorityReviewAction
            targetKind="CAMPAIGN"
            targetId={campaign.id}
            workspaceId={workspaceId}
            alreadyPrioritized={Boolean(
              (campaign as Campaign & { priorityReviewAt?: string | null }).priorityReviewAt,
            )}
            onSuccess={() => void reload()}
          />
        </div>
      )}
      <CampaignTeamNotesPanel campaignId={campaign.id} />
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </article>
  );
}
type AdvertiserTabKey = "campaigns" | "creators" | "analytics" | "ops";
const ADVERTISER_TABS: readonly AdvertiserTabKey[] = ["campaigns", "creators", "analytics", "ops"];

function parseAdvertiserTab(raw: string | null): AdvertiserTabKey {
  return raw && (ADVERTISER_TABS as readonly string[]).includes(raw)
    ? (raw as AdvertiserTabKey)
    : "campaigns";
}

export function AdvertiserScreen({
  data,
  reload,
}: {
  data: Dashboard;
  reload: () => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const [creating, setCreating] = useState(false);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>(data.user.id);
  const [activeTab, setActiveTab] = useState<AdvertiserTabKey>(() => {
    if (typeof window === "undefined") return "campaigns";
    return parseAdvertiserTab(new URLSearchParams(window.location.search).get("tab"));
  });

  useEffect(() => {
    function onCustomTab(e: Event) {
      const detail = (e as CustomEvent<{ tab?: string }>).detail;
      if (detail?.tab) setActiveTab(parseAdvertiserTab(detail.tab));
    }
    window.addEventListener("ruvora:advertiser-tab", onCustomTab);
    return () => window.removeEventListener("ruvora:advertiser-tab", onCustomTab);
  }, []);

  function switchTab(next: AdvertiserTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  const isDelegated = selectedWorkspaceId !== data.user.id;
  const delegatedCampaigns = useResource<{ campaigns: Campaign[] }>(
    `/campaigns?workspaceId=${encodeURIComponent(selectedWorkspaceId)}`,
  );
  const displayedCampaigns = isDelegated
    ? (delegatedCampaigns.data?.campaigns ?? [])
    : data.campaigns;

  const refreshAll = async () => {
    await Promise.all([reload(), delegatedCampaigns.reload()]);
  };

  const ru = data.rewardUnits
    .filter((r) => r.category === "ADVERTISER" && r.state === "VALIDATED")
    .reduce((sum, r) => sum + BigInt(r._sum.amountMicros), 0n);

  const tabMeta: { key: AdvertiserTabKey; labelKey: MessageKey }[] = [
    { key: "campaigns", labelKey: "p12AdvTabCampaigns" },
    { key: "creators", labelKey: "p12AdvTabCreators" },
    { key: "analytics", labelKey: "p12AdvTabAnalytics" },
    { key: "ops", labelKey: "p12AdvTabOps" },
  ];

  return (
    <>
      <StickyContextMiniBar title={t("campaignManager")} subtitle={activeTab} />
      <PageTitle title={t("campaignManager")} description={t("advertiserIntro")}>
        <button
          className="button button-small"
          data-testid="toggle-create-campaign-btn"
          onClick={() => {
            if (activeTab !== "campaigns") switchTab("campaigns");
            setCreating((v) => !v);
          }}
        >
          {t(creating ? "close" : "createCampaign")}
          <Plus size={16} />
        </button>
      </PageTitle>
      <WorkspaceSwitcherBar
        selectedWorkspaceId={selectedWorkspaceId}
        onSelect={setSelectedWorkspaceId}
      />
      <div className="stats-grid advertiser-stats">
        <Stat label={t("campaigns")} value={displayedCampaigns.length} icon={<Aperture />} />
        <Stat
          label={t("advertiserRU")}
          value={ruNumber(ru, locale)}
          hint={t("noCashValue")}
          icon={<Layers3 />}
        />
        <Stat
          label={t("balance")}
          value={minorMoney(data.summary.moneyMinor, locale)}
          hint="EUR"
          icon={<CircleDollarSign />}
        />
        <Stat
          label={t("activity")}
          value={displayedCampaigns.reduce((sum, c) => sum + (c.validatedCount || 0), 0)}
          hint={t("statusVALIDATED")}
          icon={<Check />}
        />
      </div>

      <nav
        className="promote-tabs advertiser-tabs"
        role="tablist"
        aria-label={t("campaignManager")}
        data-testid="advertiser-tabs"
      >
        {tabMeta.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`promote-tab ${activeTab === tab.key ? "is-active" : ""}`}
            onClick={() => switchTab(tab.key)}
            data-testid={`adv-tab-${tab.key}`}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </nav>

      {activeTab === "campaigns" && (
        <AdvertiserCampaignsTab
          campaigns={displayedCampaigns}
          creating={creating}
          fundingEnabled={data.fundingEnabled}
          workspaceId={selectedWorkspaceId}
          onStartCreate={() => setCreating(true)}
          onCreated={() => {
            setCreating(false);
            void refreshAll();
          }}
          reload={refreshAll}
        />
      )}
      {activeTab === "creators" && (
        <AdvertiserCreatorsTab campaigns={displayedCampaigns} workspaceId={selectedWorkspaceId} />
      )}
      {activeTab === "analytics" && (
        <AdvertiserAnalyticsTab
          workspaceId={selectedWorkspaceId}
          onJumpToCampaigns={() => switchTab("campaigns")}
        />
      )}
      {activeTab === "ops" && (
        <AdvertiserOpsTab campaigns={displayedCampaigns} workspaceId={selectedWorkspaceId} />
      )}
    </>
  );
}
function Opportunity({
  campaign,
  isMuted = false,
  onToggleMute,
  isSaved = false,
  savedNote = "",
  onToggleSave,
  onSavedNoteChange,
}: {
  campaign: Campaign;
  isMuted?: boolean;
  onToggleMute?: () => void;
  isSaved?: boolean;
  savedNote?: string;
  onToggleSave?: () => void;
  onSavedNoteChange?: (nextNote: string) => void;
}) {
  const { t, locale } = useLocale();
  const { data, reload } = useDashboard();
  const action = useAction();
  const promoAction = useAction();
  const [submitted, setSubmitted] = useState(false);
  const [variantId, setVariantId] = useState<string>(campaign.abVariants?.[0]?.id || "");
  const [promoCode, setPromoCode] = useState<string>(campaign.creatorPromoCode?.code || "");
  const [showQr, setShowQr] = useState(false);
  const key = useRef<string | null>(null);
  const joined = campaign.eventId && data?.events.some((e) => e.id === campaign.eventId);

  const activeVariant = campaign.abVariants?.find((v) => v.id === variantId);
  const targetUrl =
    activeVariant?.destinationUrl || campaign.resolvedDestinationUrl || campaign.destinationUrl;
  const smartTarget =
    !activeVariant &&
    campaign.resolvedRouteTarget &&
    campaign.resolvedRouteTarget !== "default" &&
    campaign.resolvedRouteTarget !== "ab-variant"
      ? campaign.resolvedRouteTarget
      : null;
  const brief = campaign.creativeBrief;
  const hasBrief = Boolean(
    brief &&
    (brief.headline ||
      brief.talkingPoints?.length ||
      brief.hashtags?.length ||
      brief.cta ||
      brief.formatHint),
  );

  async function generatePromo() {
    const out = await promoAction.run(
      () => api<{ promoCode: { code: string } }>("/promo-codes", { campaignId: campaign.id }),
      t("p4PromoCodeLabel"),
    );
    if (out) setPromoCode(out.promoCode.code);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    key.current ??= crypto.randomUUID();
    const f = new FormData(e.currentTarget);
    const evidence = String(f.get("evidence") || "").trim();
    const enteredPromo = String(f.get("promoCode") || "")
      .trim()
      .toUpperCase();
    const result = await action.run(
      () =>
        api("/activities", {
          campaignId: campaign.id,
          type: campaign.objective,
          idempotencyKey: key.current,
          ...(joined ? { eventId: campaign.eventId } : {}),
          ...(evidence ? { evidence } : {}),
          ...(variantId ? { abVariantId: variantId } : {}),
          ...(enteredPromo ? { promoCode: enteredPromo } : {}),
        }),
      t("submitted"),
    );
    if (result) {
      setSubmitted(true);
      await reload();
    }
  }
  const qrShareUrl =
    typeof window !== "undefined" && data?.user.handle
      ? `${window.location.origin}/@${data.user.handle}?promo=${encodeURIComponent(promoCode)}`
      : targetUrl;

  return (
    <article className="campaign-card" data-testid={`opp-card-${campaign.id}`}>
      <div className="panel-header">
        <div className="profile-badge-row" style={{ margin: 0 }}>
          <span className="tag">
            <Check size={12} />
            {t("verified")}
          </span>
          {campaign.deliveryMode === "UGC_BRIEF" && (
            <span className="tag">
              <Sparkles size={12} />
              UGC
            </span>
          )}
          {typeof campaign.relevanceScore === "number" && (
            <span className="tag">
              {t("p4MatchScore")}: {campaign.relevanceScore}%
            </span>
          )}
        </div>
        <div className="p24-inline-row">
          {onToggleSave ? (
            <button
              type="button"
              className={`button button-small ${isSaved ? "button-primary" : "button-secondary"}`}
              aria-pressed={isSaved}
              onClick={onToggleSave}
              data-testid={`opp-save-btn-${campaign.id}`}
            >
              <Bookmark size={13} />
            </button>
          ) : null}
          {onToggleMute ? (
            <button
              type="button"
              className="button button-small button-secondary"
              onClick={onToggleMute}
              data-testid={`opp-mute-btn-${campaign.id}`}
            >
              {isMuted ? <Eye size={13} /> : <EyeOff size={13} />}
              {t(isMuted ? "p24UnmuteOfferBtn" : "p24MuteOfferBtn")}
            </button>
          ) : null}
          <Status value={campaign.state} />
        </div>
      </div>
      {isSaved && (
        <SavedOfferPrivateNoteEditor
          campaignId={campaign.id}
          initialNote={savedNote}
          onSaved={onSavedNoteChange}
        />
      )}
      <h3>{campaign.name}</h3>
      <p className="panel-description">
        {t(`objective${campaign.objective}` as MessageKey) || campaign.objective}
      </p>
      {typeof campaign.relevanceScore === "number" && (
        <div className="smart-match-strip" style={{ marginBottom: 10 }}>
          <span className="tag tag-verified">
            {t("p11SmartMatchLabel")} {campaign.relevanceScore}%
          </span>
          {(campaign.matchReasons ?? []).map((reason) => {
            const labelMap: Record<string, MessageKey> = {
              MATCH_CATEGORY: "p11MatchReasonCategory",
              MATCH_COUNTRY: "p11MatchReasonCountry",
              MATCH_CITY: "p11MatchReasonCity",
              MATCH_PLATFORM: "p11MatchReasonPlatform",
              MATCH_LANGUAGE: "p11MatchReasonLanguage",
              MATCH_VERIFIED_AUDIENCE: "p11MatchReasonAudience",
              MATCH_BUDGET_HEALTHY: "p11MatchReasonBudget",
              MATCH_CHANNEL_HISTORY: "p11MatchReasonHistory",
            };
            const key = labelMap[reason];
            return key ? (
              <span key={reason} className="tag">
                {t(key)}
              </span>
            ) : null;
          })}
        </div>
      )}
      {typeof campaign.budgetRemainingPct === "number" && (
        <div className="budget-meter">
          <div className="budget-meter-label">
            <small>{t("p4BudgetRemaining")}</small>
            <small>{campaign.budgetRemainingPct}%</small>
          </div>
          <div className="progress-track">
            <span style={{ width: `${campaign.budgetRemainingPct}%` }} />
          </div>
        </div>
      )}
      {campaign.abVariants && campaign.abVariants.length > 0 && (
        <label className="field" style={{ marginTop: 12 }}>
          {t("p4AbSelectVariant")}
          <select value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            {campaign.abVariants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.id}: {v.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {smartTarget && (
        <div className="profile-badge-row" style={{ justifyContent: "flex-start", marginTop: 10 }}>
          <span className="tag tag-verified">
            <Smartphone size={12} />
            {t("p7SmartRouteBadgePrefix")}:{" "}
            {smartTarget === "ios"
              ? t("p7SmartRouteIos")
              : smartTarget === "android"
                ? t("p7SmartRouteAndroid")
                : `${t("p7SmartRouteLocale")} (${smartTarget.replace("locale:", "").toUpperCase()})`}
          </span>
        </div>
      )}
      <div className="form-actions" style={{ marginTop: 10, alignItems: "center" }}>
        <a className="text-link" href={targetUrl} target="_blank" rel="noopener noreferrer">
          {t("visitDestination")}
          <ArrowUpRight size={16} />
        </a>
        <Link
          href={`/app/promote?campaign=${encodeURIComponent(campaign.id)}`}
          className="button button-small button-secondary"
        >
          <Megaphone size={14} />
          {t("p7OpenInPromoteStudio")}
        </Link>
        <Link
          href={`/offers/${encodeURIComponent(campaign.id)}`}
          className="button button-small button-secondary"
        >
          {t("p8OfferViewDetails")}
        </Link>
        <a
          href={`/api/campaigns/${encodeURIComponent(campaign.id)}/brief-pdf?lang=${locale}`}
          className="button button-small button-secondary"
          download
        >
          {t("p8OfferDownloadBriefPdf")}
        </a>
        <a
          href={`/api/campaigns/${encodeURIComponent(campaign.id)}/campaign-kit-zip?lang=${locale}`}
          className="button button-small button-secondary"
          title={t("p18CampaignKitZipHint")}
          download
          data-testid={`opp-campaign-kit-zip-${campaign.id}`}
        >
          {t("p18CampaignKitZipBtn")}
        </a>
      </div>
      {hasBrief && brief && (
        <details className="creative-brief-box">
          <summary>{t("p4BriefViewTitle")}</summary>
          <div className="creative-brief-body">
            {brief.headline && <strong>{brief.headline}</strong>}
            {brief.formatHint && <p className="field-hint">{brief.formatHint}</p>}
            {brief.talkingPoints && brief.talkingPoints.length > 0 && (
              <ul>
                {brief.talkingPoints.map((pt, idx) => (
                  <li key={idx}>• {pt}</li>
                ))}
              </ul>
            )}
            {brief.hashtags && brief.hashtags.length > 0 && (
              <div className="profile-badge-row" style={{ justifyContent: "flex-start" }}>
                {brief.hashtags.map((tag) => (
                  <span className="tag" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {brief.cta && <p className="field-hint">CTA: {brief.cta}</p>}
          </div>
        </details>
      )}
      <form onSubmit={submit} className="form-stack" style={{ marginTop: 20 }}>
        <label className="field">
          {t("evidence")}
          <textarea
            name="evidence"
            minLength={10}
            maxLength={1000}
            required={campaign.objective === "CONVERSION" || campaign.deliveryMode === "UGC_BRIEF"}
            disabled={submitted}
          />
        </label>
        <label className="field">
          {t("p4PromoOptionalInput")}
          <input name="promoCode" maxLength={24} placeholder="MIRA-7A3B" disabled={submitted} />
          <span className="field-hint">{t("p4PromoHint")}</span>
        </label>
        <p className="field-hint">{t("activityDisclaimer")}</p>
        <button
          className="button button-small button-secondary"
          disabled={action.busy || submitted}
        >
          {t(action.busy ? "working" : submitted ? "statusPENDING_VALIDATION" : "participate")}
        </button>
      </form>
      {data?.user.roles.includes("CREATOR") && (
        <div className="creator-kit-actions">
          <TrackedShare surface="CAMPAIGN" targetId={campaign.id} />
          {!promoCode ? (
            <button
              type="button"
              className="button button-small button-secondary"
              disabled={promoAction.busy}
              onClick={() => void generatePromo()}
            >
              <Tag size={15} />
              {t("p4PromoGenerate")}
            </button>
          ) : (
            <div className="promo-mini-box">
              <div className="share-copy">
                <code>{promoCode}</code>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t("p2CopyLink")}
                  onClick={() =>
                    void promoAction.run(
                      () => navigator.clipboard.writeText(promoCode),
                      t("p4PromoCopied"),
                    )
                  }
                >
                  <Copy size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t(showQr ? "p4HideQr" : "p4ShowQr")}
                  onClick={() => setShowQr(!showQr)}
                >
                  <QrCode size={14} />
                </button>
              </div>
              {showQr && <PromoQrBox url={qrShareUrl} label={promoCode} />}
            </div>
          )}
          {promoAction.notice && <Notice message={promoAction.notice} error={promoAction.failed} />}
        </div>
      )}
      {campaign.deliveryMode === "UGC_BRIEF" && <UgcBriefApplyBox campaignId={campaign.id} />}
      {action.notice && <Notice message={action.notice} error={action.failed} />}
    </article>
  );
}
function UgcBriefApplyBox({ campaignId }: { campaignId: string }) {
  const { t } = useLocale();
  const ugcAction = useAction();
  const [pitch, setPitch] = useState("");
  const [applied, setApplied] = useState(false);

  async function apply(e: FormEvent) {
    e.preventDefault();
    const ok = await ugcAction.run(
      () => api(`/campaigns/${campaignId}/ugc/apply`, { pitch: pitch.trim() }),
      t("p5UgcAppliedOk"),
    );
    if (ok) {
      setApplied(true);
      setPitch("");
    }
  }

  return (
    <details className="optional-section" style={{ marginTop: 12 }}>
      <summary>{t("p5UgcApplyTitle")}</summary>
      <form className="form-stack" onSubmit={apply} style={{ marginTop: 10 }}>
        <label className="field">
          {t("p5UgcPitchLabel")}
          <textarea
            rows={2}
            minLength={8}
            maxLength={800}
            required
            value={pitch}
            onChange={(e) => setPitch(e.target.value)}
          />
        </label>
        <button type="submit" className="button button-small" disabled={ugcAction.busy || applied}>
          {t("p5UgcApplyBtn")}
        </button>
        {ugcAction.notice && <Notice message={ugcAction.notice} error={ugcAction.failed} />}
      </form>
    </details>
  );
}
type OpportunityTabKey = "offers" | "invitations" | "ugc";
const OPP_TABS: readonly OpportunityTabKey[] = ["offers", "invitations", "ugc"];

function parseOppTab(raw: string | null): OpportunityTabKey {
  return raw && (OPP_TABS as readonly string[]).includes(raw)
    ? (raw as OpportunityTabKey)
    : "offers";
}

export function OpportunitiesScreen({ preferredCampaignId }: { preferredCampaignId?: string }) {
  const { t } = useLocale();
  const [activeTab, setActiveTab] = useState<OpportunityTabKey>(() => {
    if (typeof window === "undefined") return "offers";
    return parseOppTab(new URLSearchParams(window.location.search).get("tab"));
  });
  const [objective, setObjective] = useState("");
  const [category, setCategory] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [deliveryMode, setDeliveryMode] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [quickFilter, setQuickFilter] = useState<"all" | "ab" | "new" | "muted">("all");
  const [sortBy, setSortBy] = useState<OpportunitySortKey>("SMART_MATCH");
  const [mutedOverride, setMutedOverride] = useState<string[] | null>(null);
  const [savedIdsOverride, setSavedIdsOverride] = useState<string[] | null>(null);
  const [savedNotesOverride, setSavedNotesOverride] = useState<Record<string, string>>({});
  const [mountNowMs] = useState(() => Date.now());

  const result = useResource<{ campaigns: Campaign[] }>(
    `/campaigns?objective=${encodeURIComponent(objective)}&category=${encodeURIComponent(category)}`,
  );
  const savedRes = useResource<{
    savedIds: string[];
    items?: { campaignId: string; privateNote: string }[];
  }>("/saved-campaigns");
  const mutedRes = useResource<{ mutedIds: string[] }>("/opportunities/muted");
  const invCountRes = useResource<{ items: { id: string; state: string }[] }>("/invitations");
  const ugcCountRes = useResource<{ items: { id: string }[] }>("/ugc?scope=creator");

  function switchTab(next: OpportunityTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }

  const savedIds = savedIdsOverride ?? savedRes.data?.savedIds ?? [];
  const savedSet = new Set(savedIds);
  const savedNotesMap = new Map<string, string>(
    (savedRes.data?.items ?? []).map((item) => [item.campaignId, item.privateNote ?? ""]),
  );
  for (const [k, v] of Object.entries(savedNotesOverride)) {
    savedNotesMap.set(k, v);
  }
  const mutedIds = mutedOverride ?? mutedRes.data?.mutedIds ?? [];
  const mutedSet = new Set(mutedIds);
  const pendingInvCount = (invCountRes.data?.items ?? []).filter(
    (i) => i.state === "PENDING",
  ).length;
  const ugcCount = (ugcCountRes.data?.items ?? []).length;

  async function toggleMuteOffer(campaignId: string) {
    const currentlyMuted = mutedSet.has(campaignId);
    const res = await api<{ mutedIds: string[] }>(
      `/opportunities/mute/${encodeURIComponent(campaignId)}`,
      currentlyMuted ? undefined : {},
      currentlyMuted ? "DELETE" : "POST",
    );
    setMutedOverride(res.mutedIds);
  }

  async function toggleSaveOffer(campaignId: string) {
    const res = await api<{ saved: boolean; campaignId: string }>("/saved-campaigns/toggle", {
      campaignId,
    });
    setSavedIdsOverride((prev) => {
      const base = new Set(prev ?? savedRes.data?.savedIds ?? []);
      if (res.saved) base.add(campaignId);
      else base.delete(campaignId);
      return [...base];
    });
  }

  const eligibleBase = (result.data?.campaigns ?? []).filter((c) => c.canParticipate === true);
  const sortedBase = filterAndSortOpportunities(eligibleBase, {
    query: searchQuery,
    deliveryMode,
    savedOnly,
    savedIds: savedSet,
    sortBy,
    preferredCampaignId,
  });

  const sevenDaysAgo = mountNowMs - 7 * 86_400_000;
  const eligible = sortedBase.filter((c) => {
    const isMuted = mutedSet.has(c.id);
    if (quickFilter === "muted") return isMuted;
    if (isMuted) return false;
    if (quickFilter === "ab") return Boolean(c.abVariants && c.abVariants.length >= 2);
    if (quickFilter === "new") {
      const created = (c as { createdAt?: string }).createdAt;
      return created ? new Date(created).getTime() >= sevenDaysAgo : true;
    }
    return true;
  });

  const oppActiveFiltersCount =
    (searchQuery.trim() ? 1 : 0) +
    (objective ? 1 : 0) +
    (deliveryMode ? 1 : 0) +
    (category.trim() ? 1 : 0) +
    (savedOnly ? 1 : 0) +
    (quickFilter !== "all" ? 1 : 0) +
    (sortBy !== "SMART_MATCH" ? 1 : 0);

  function resetOppFilters() {
    setSearchQuery("");
    setObjective("");
    setDeliveryMode("");
    setCategory("");
    setSavedOnly(false);
    setQuickFilter("all");
    setSortBy("SMART_MATCH");
  }

  return (
    <>
      <PageTitle title={t("opportunities")} description={t("activityDisclaimer")} />

      <nav
        className="promote-tabs opportunities-tabs"
        role="tablist"
        aria-label={t("opportunities")}
        data-testid="opportunities-tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "offers"}
          className={`promote-tab ${activeTab === "offers" ? "is-active" : ""}`}
          onClick={() => switchTab("offers")}
          data-testid="opp-tab-offers"
        >
          <span>{t("p14OppTabOffers")}</span>
          <span className="pill-tag">{eligibleBase.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "invitations"}
          className={`promote-tab ${activeTab === "invitations" ? "is-active" : ""}`}
          onClick={() => switchTab("invitations")}
          data-testid="opp-tab-invitations"
        >
          <span>{t("p14OppTabInvitations")}</span>
          {pendingInvCount > 0 && <span className="side-nav-badge">{pendingInvCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ugc"}
          className={`promote-tab ${activeTab === "ugc" ? "is-active" : ""}`}
          onClick={() => switchTab("ugc")}
          data-testid="opp-tab-ugc"
        >
          <span>{t("p14OppTabUgc")}</span>
          {ugcCount > 0 && <span className="pill-tag">{ugcCount}</span>}
        </button>
      </nav>

      {activeTab === "offers" && (
        <div data-testid="opp-panel-offers">
          <div
            className="p24-quick-pills"
            style={{ marginBottom: 12 }}
            data-testid="opp-quick-filter-pills"
          >
            <button
              type="button"
              className="p24-pill-btn"
              aria-pressed={quickFilter === "all"}
              onClick={() => setQuickFilter("all")}
              data-testid="opp-pill-all"
            >
              {t("p24QuickFilterAll")}
            </button>
            <button
              type="button"
              className="p24-pill-btn"
              aria-pressed={quickFilter === "ab"}
              onClick={() => setQuickFilter("ab")}
              data-testid="opp-pill-ab"
            >
              {t("p24QuickFilterAb")}
            </button>
            <button
              type="button"
              className="p24-pill-btn"
              aria-pressed={quickFilter === "new"}
              onClick={() => setQuickFilter("new")}
              data-testid="opp-pill-new"
            >
              {t("p24QuickFilterNew")}
            </button>
            <button
              type="button"
              className="p24-pill-btn"
              aria-pressed={quickFilter === "muted"}
              onClick={() => setQuickFilter("muted")}
              data-testid="opp-pill-muted"
            >
              <EyeOff size={12} /> {t("p24MutedTabPill")} ({mutedSet.size})
            </button>
            <span className="p24-count-chip" data-testid="opp-visible-count">
              {eligible.length} {t("p24OfferCountSuffix")}
            </span>
            <FilterResetChip
              count={oppActiveFiltersCount}
              onReset={resetOppFilters}
              testId="opp-filter-reset-chip"
            />
          </div>

          <div className="panel discovery-filters opportunities-filter-grid">
            <label className="field">
              <span className="sr-only">{t("p14OppSearchPlaceholder")}</span>
              <div className="input-with-icon">
                <Search size={15} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("p14OppSearchPlaceholder")}
                  maxLength={80}
                  data-testid="opp-search-input"
                />
              </div>
            </label>
            <label className="field">
              {t("p2FilterObjective")}
              <select value={objective} onChange={(e) => setObjective(e.target.value)}>
                <option value="">{t("p2All")}</option>
                {(["CLICK", "QUALIFIED_VIEW", "CONVERSION", "SPONSORED_MISSION"] as const).map(
                  (type) => (
                    <option value={type} key={type}>
                      {t(`objective${type}`)}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="field">
              {t("p4DeliveryMode")}
              <select value={deliveryMode} onChange={(e) => setDeliveryMode(e.target.value)}>
                <option value="">{t("p14OppFilterAllModes")}</option>
                <option value="OPEN">{t("p4ModeOPEN")}</option>
                <option value="UGC_BRIEF">{t("p4ModeUGC_BRIEF")}</option>
              </select>
            </label>
            <label className="field">
              {t("p2FilterCategory")}
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                maxLength={40}
              />
            </label>
            <label className="field">
              {t("p14OppSortLabel")}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as OpportunitySortKey)}
                data-testid="opp-sort-select"
              >
                <option value="SMART_MATCH">{t("p14OppSortSmart")}</option>
                <option value="UNIT_PAYOUT">{t("p14OppSortPayout")}</option>
                <option value="RECENT">{t("p14OppSortRecent")}</option>
              </select>
            </label>
            <div
              className="field"
              style={{
                gridColumn: "1 / -1",
                justifyContent: "flex-start",
                gap: 8,
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className={`pill-btn ${savedOnly ? "is-active" : ""}`}
                onClick={() => setSavedOnly((v) => !v)}
                data-testid="opp-saved-only-toggle"
              >
                <Bookmark size={14} />
                {t("p14OppFilterSavedOnly")} ({savedSet.size})
              </button>
              <a
                href="/api/saved-campaigns/export.csv"
                className="button button-secondary button-small"
                style={{ whiteSpace: "nowrap" }}
                download
                data-testid="opp-export-saved-csv"
              >
                <Download size={13} />
                {t("p26SavedExportCsvBtn")}
              </a>
            </div>
          </div>

          <SavedOpportunityFiltersBar
            currentCriteria={{ query: searchQuery, objective, deliveryMode, category }}
            onApply={(criteria) => {
              setSearchQuery(criteria.query);
              setObjective(criteria.objective);
              setDeliveryMode(criteria.deliveryMode);
              setCategory(criteria.category);
            }}
          />

          {result.loading ? (
            <Loading />
          ) : result.error ? (
            <Notice error message={t("unavailable")} />
          ) : !eligible.length ? (
            <Empty>{t("noOpportunities")}</Empty>
          ) : (
            <div className="campaign-grid">
              {eligible.map((c) => (
                <Opportunity
                  key={c.id}
                  campaign={c}
                  isMuted={mutedSet.has(c.id)}
                  onToggleMute={() => void toggleMuteOffer(c.id)}
                  isSaved={savedSet.has(c.id)}
                  savedNote={savedNotesMap.get(c.id) ?? ""}
                  onToggleSave={() => void toggleSaveOffer(c.id)}
                  onSavedNoteChange={(nextNote) =>
                    setSavedNotesOverride((prev) => ({ ...prev, [c.id]: nextNote }))
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "invitations" && <CreatorInvitationsAndUgcPanel mode="invitations" />}
      {activeTab === "ugc" && (
        <>
          <CreatorInvitationsAndUgcPanel mode="ugc" />
          <UgcPrecheckWidget />
        </>
      )}

      <div className="form-actions">
        <Link className="text-link" href="/app/events">
          {t("eventLink")}
          <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
}
