"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { type ProfileTheme, type Role, type User } from "@/lib/types";
import type { CreatorServiceOffer, SpotlightBanner } from "@/lib/pass13";
import { moveArrayItem } from "@/lib/pass14";
import { validateHandleCandidate } from "@/lib/pass15";
import { classifyCustomLinkLifecycle, summarizeCustomLinksLifecycle } from "@/lib/pass17";
import { AvatarBadge, Eyebrow, Notice } from "./ui";
import { SocialOgPreviewCard } from "./pass12-visibility";
import { LiveProfilePreview } from "./pass13-creator";
import { ProfileLinkHealthCard } from "./pass16-clarity";
import { ProfileBackupRestorePanel } from "./pass20-security-status-ux";
import { UrlPreflightCheckerWidget } from "./pass24-security-audit-ux";
import { UnsavedChangesPill } from "./pass25-clarity-ux";
import { useToast } from "./toast";

type SocialRow = { key: number; platform: string; url: string; followers: string };
type LinkRow = {
  key: number;
  id?: string;
  title: string;
  url: string;
  pinned: boolean;
  startsAt: string;
  endsAt: string;
};
type ServiceRow = {
  key: number;
  id?: string;
  title: string;
  platform: string;
  turnaroundDays: string;
  indicativePriceLabel: string;
  description: string;
};
const platforms = ["Instagram", "TikTok", "YouTube", "Twitch", "X", "Discord", "Website"];
const firstName = (name: string, index: number) => (index === 0 ? name : `${name}-${index}`);
const httpsPattern = "https://[^\\s]+";

function toLocalDatetimeInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Keep all persisted rows; removing one is always an explicit user action. */
export function ProfileForm({ user, onSaved }: { user: User; onSaved?: (user: User) => void }) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const action = useAction();
  const [savedBaselineUser, setSavedBaselineUser] = useState<User>(user);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [liveDisplayName, setLiveDisplayName] = useState(user.displayName);
  const [liveHandle, setLiveHandle] = useState(user.handle || "");
  const [remoteHandleCheck, setRemoteHandleCheck] = useState<{
    checkedFor: string;
    available: boolean;
  } | null>(null);
  const localHandleCheck = validateHandleCandidate(liveHandle);

  useEffect(() => {
    const candidate = localHandleCheck.normalized;
    if (!localHandleCheck.valid || !candidate) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void api<{ normalized: string; valid: boolean; available: boolean }>(
        `/public/handle-available?handle=${encodeURIComponent(candidate)}`,
      )
        .then((res) => {
          if (active) setRemoteHandleCheck({ checkedFor: candidate, available: res.available });
        })
        .catch(() => {});
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [localHandleCheck.normalized, localHandleCheck.valid]);
  const [liveBio, setLiveBio] = useState(user.bio || "");
  const [liveCategory, setLiveCategory] = useState(user.category || "");
  const [liveTheme, setLiveTheme] = useState<ProfileTheme>(user.profileTheme || "obsidian");
  const [spotlightTitle, setSpotlightTitle] = useState(user.spotlightBanner?.title ?? "");
  const [spotlightCtaLabel, setSpotlightCtaLabel] = useState(user.spotlightBanner?.ctaLabel ?? "");
  const [spotlightCtaUrl, setSpotlightCtaUrl] = useState(user.spotlightBanner?.ctaUrl ?? "");
  const [spotlightExpiresAt, setSpotlightExpiresAt] = useState(
    toLocalDatetimeInput(user.spotlightBanner?.expiresAt),
  );
  const [availStatus, setAvailStatus] = useState<"OPEN" | "LIMITED" | "BOOKED">(
    user.partnershipAvailability?.status ?? "OPEN",
  );
  const [availNextMonth, setAvailNextMonth] = useState(
    user.partnershipAvailability?.nextAvailableMonth ?? "",
  );
  const [availNote, setAvailNote] = useState(user.partnershipAvailability?.note ?? "");
  const [serviceOffers, setServiceOffers] = useState<ServiceRow[]>(() =>
    user.serviceOffers?.length
      ? user.serviceOffers.map((offer, key) => ({
          key,
          id: offer.id,
          title: offer.title,
          platform: offer.platform,
          turnaroundDays: String(offer.turnaroundDays || 5),
          indicativePriceLabel: offer.indicativePriceLabel,
          description: offer.description ?? "",
        }))
      : [],
  );
  const linkClicks = useResource<{ totalClicks: number; byLinkId: Record<string, number> }>(
    "/profiles/link-clicks",
  );
  const nextKey = useRef(100);
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [socials, setSocials] = useState<SocialRow[]>(() =>
    user.socialLinks?.length
      ? user.socialLinks.map((social, key) => ({
          ...social,
          key,
          followers: String(social.followers),
        }))
      : [{ key: 0, platform: "Instagram", url: "", followers: "0" }],
  );
  const [links, setLinks] = useState<LinkRow[]>(() =>
    user.customLinks?.length
      ? user.customLinks.map((link, key) => ({
          key,
          id: link.id,
          title: link.title,
          url: link.url,
          pinned: Boolean(link.pinned),
          startsAt: toLocalDatetimeInput(link.startsAt),
          endsAt: toLocalDatetimeInput(link.endsAt),
        }))
      : [{ key: 0, title: "", url: "", pinned: false, startsAt: "", endsAt: "" }],
  );

  async function onAvatarFileChange(file: File | undefined) {
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type) || file.size > 2 * 1024 * 1024) {
      setAvatarError(t("p12AvatarInvalidFile"));
      return;
    }
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("READ_FAILED"));
        reader.readAsDataURL(file);
      });
      const res = await api<{ avatarUrl: string | null }>("/profile/avatar", {
        mimeType: file.type,
        dataBase64,
      });
      setAvatarUrl(res.avatarUrl);
      showToast(t("p12AvatarSaved"), "success");
      onSaved?.({ ...user, avatarUrl: res.avatarUrl });
    } catch (ex) {
      setAvatarError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function onRemoveAvatar() {
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      await api("/profile/avatar/delete", {});
      setAvatarUrl(null);
      showToast(t("p12AvatarRemoved"), "info");
      onSaved?.({ ...user, avatarUrl: null });
    } catch (ex) {
      setAvatarError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setAvatarBusy(false);
    }
  }

  function updateSocial(key: number, update: Partial<Omit<SocialRow, "key">>) {
    setSocials((rows) => rows.map((row) => (row.key === key ? { ...row, ...update } : row)));
  }
  function updateLink(key: number, update: Partial<Omit<LinkRow, "key">>) {
    setLinks((rows) => rows.map((row) => (row.key === key ? { ...row, ...update } : row)));
  }
  function updateService(key: number, update: Partial<Omit<ServiceRow, "key">>) {
    setServiceOffers((rows) => rows.map((row) => (row.key === key ? { ...row, ...update } : row)));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const rawLangs = String(fields.get("preferredLanguages") || "")
      .split(",")
      .map((l) => l.trim().toLowerCase())
      .filter((l): l is "fr" | "en" | "es" | "de" | "it" | "pt" =>
        ["fr", "en", "es", "de", "it", "pt"].includes(l),
      );
    const spotlightPayload: SpotlightBanner | null = spotlightTitle.trim()
      ? {
          title: spotlightTitle.trim(),
          ctaLabel: spotlightCtaLabel.trim(),
          ctaUrl: spotlightCtaUrl.trim(),
          expiresAt: spotlightExpiresAt ? new Date(spotlightExpiresAt).toISOString() : null,
        }
      : null;
    const serviceOffersPayload = serviceOffers
      .filter((s) => s.title.trim() && s.indicativePriceLabel.trim())
      .map((s) => ({
        ...(s.id ? { id: s.id } : {}),
        title: s.title.trim(),
        platform: s.platform.trim() || "Instagram",
        turnaroundDays: Math.min(60, Math.max(1, Number(s.turnaroundDays || "5"))),
        indicativePriceLabel: s.indicativePriceLabel.trim(),
        description: s.description.trim(),
      }));
    const result = await action.run(
      () =>
        api<{ user: User }>("/profile", {
          handle: String(fields.get("handle")).trim().toLowerCase(),
          displayName: String(fields.get("displayName")).trim(),
          bio: String(fields.get("bio")).trim(),
          category: String(fields.get("category")).trim(),
          country: String(fields.get("country")).trim().toUpperCase(),
          city: String(fields.get("city") || "").trim(),
          preferredLanguages: rawLangs.length ? rawLangs : ["fr", "en"],
          profileTheme: String(fields.get("profileTheme") || "obsidian"),
          autoMonetize: fields.get("autoMonetize") === "on",
          directoryOptIn: fields.get("directoryOptIn") === "on",
          leaderboardOptIn: fields.get("leaderboardOptIn") === "on",
          audienceCaptureEnabled: fields.get("audienceCaptureEnabled") === "on",
          audienceCapturePrompt: String(fields.get("audienceCapturePrompt") || "").trim(),
          brandInquiriesEnabled: fields.get("brandInquiriesEnabled") === "on",
          spotlightBanner: spotlightPayload,
          serviceOffers: serviceOffersPayload,
          partnershipAvailability: {
            status: availStatus,
            nextAvailableMonth: availNextMonth.trim() || null,
            note: availNote.trim(),
          },
          billingEntityName: String(fields.get("billingEntityName") || "").trim(),
          vatNumber: String(fields.get("vatNumber") || "").trim(),
          locale,
          ageEligible: fields.get("adult") === "on",
          termsAccepted: fields.get("terms") === "on",
          roles: roles.filter((role) => role !== "ADMIN"),
          socials: socials
            .filter((row) => row.url.trim())
            .map((row) => ({
              platform: row.platform,
              url: row.url.trim(),
              followers: Number(row.followers || "0"),
            })),
          links: links
            .filter((row) => row.url.trim())
            .map((row) => ({
              ...(row.id ? { id: row.id } : {}),
              title: row.title.trim(),
              url: row.url.trim(),
              ...(row.pinned ? { pinned: true } : {}),
              ...(row.startsAt ? { startsAt: new Date(row.startsAt).toISOString() } : {}),
              ...(row.endsAt ? { endsAt: new Date(row.endsAt).toISOString() } : {}),
            })),
        }),
      t("saved"),
    );
    if (result) {
      setSavedBaselineUser(result.user);
      setRoles(result.user.roles);
      if (result.user.customLinks?.length) {
        setLinks(
          result.user.customLinks.map((link, key) => ({
            key,
            id: link.id,
            title: link.title,
            url: link.url,
            pinned: Boolean(link.pinned),
            startsAt: toLocalDatetimeInput(link.startsAt),
            endsAt: toLocalDatetimeInput(link.endsAt),
          })),
        );
      }
      if (result.user.serviceOffers) {
        setServiceOffers(
          result.user.serviceOffers.map((offer, key) => ({
            key,
            id: offer.id,
            title: offer.title,
            platform: offer.platform,
            turnaroundDays: String(offer.turnaroundDays || 5),
            indicativePriceLabel: offer.indicativePriceLabel,
            description: offer.description ?? "",
          })),
        );
      }
      showToast(t("saved"), "success");
      onSaved?.(result.user);
    }
  }

  const previewSpotlight: SpotlightBanner | null = spotlightTitle.trim()
    ? {
        title: spotlightTitle.trim(),
        ctaLabel: spotlightCtaLabel.trim(),
        ctaUrl: spotlightCtaUrl.trim(),
        expiresAt: spotlightExpiresAt ? new Date(spotlightExpiresAt).toISOString() : null,
      }
    : null;
  const previewServices: CreatorServiceOffer[] = serviceOffers
    .filter((s) => s.title.trim())
    .map((s, idx) => ({
      id: s.id || `preview_${idx}`,
      title: s.title.trim(),
      platform: s.platform || "Instagram",
      turnaroundDays: Math.min(60, Math.max(1, Number(s.turnaroundDays || "5"))),
      indicativePriceLabel: s.indicativePriceLabel.trim() || "Sur devis",
      description: s.description.trim(),
    }));

  const [activeSection, setActiveSection] = useState<
    "all" | "identity" | "links" | "offers" | "modules"
  >("all");
  const showSec = (sec: "identity" | "links" | "offers" | "modules") =>
    activeSection === "all" || activeSection === sec;

  const [mountNowMs] = useState(() => Date.now());
  const lifecycleInputs = links.map((l) => ({
    title: l.title,
    url: l.url,
    pinned: l.pinned,
    startsAt: l.startsAt ? new Date(l.startsAt).toISOString() : null,
    endsAt: l.endsAt ? new Date(l.endsAt).toISOString() : null,
  }));
  const lifecycleSummary = summarizeCustomLinksLifecycle(lifecycleInputs, mountNowMs);

  function pruneExpiredLinks() {
    setLinks((rows) => {
      const kept = rows.filter((row) => {
        const st = classifyCustomLinkLifecycle(
          {
            title: row.title,
            url: row.url,
            pinned: row.pinned,
            startsAt: row.startsAt ? new Date(row.startsAt).toISOString() : null,
            endsAt: row.endsAt ? new Date(row.endsAt).toISOString() : null,
          },
          mountNowMs,
        );
        return st !== "EXPIRED";
      });
      return kept.length > 0
        ? kept
        : [{ key: nextKey.current++, title: "", url: "", pinned: false, startsAt: "", endsAt: "" }];
    });
    showToast(t("p17LinkPrunedToast"), "info");
  }

  function extendLink30Days(key: number) {
    const plus30 = new Date(mountNowMs + 30 * 86_400_000).toISOString();
    updateLink(key, { endsAt: toLocalDatetimeInput(plus30) });
  }

  const baselineLinksSig = JSON.stringify(
    (savedBaselineUser.customLinks ?? []).map((l) => [
      l.title,
      l.url,
      Boolean(l.pinned),
      toLocalDatetimeInput(l.startsAt),
      toLocalDatetimeInput(l.endsAt),
    ]),
  );
  const currentLinksSig = JSON.stringify(
    links
      .filter((l) => l.url.trim() || l.title.trim())
      .map((l) => [l.title, l.url, l.pinned, l.startsAt, l.endsAt]),
  );
  const baselineServicesSig = JSON.stringify(
    (savedBaselineUser.serviceOffers ?? []).map((s) => [
      s.title,
      s.platform,
      String(s.turnaroundDays || 5),
      s.indicativePriceLabel,
      s.description ?? "",
    ]),
  );
  const currentServicesSig = JSON.stringify(
    serviceOffers
      .filter((s) => s.title.trim() || s.indicativePriceLabel.trim())
      .map((s) => [s.title, s.platform, s.turnaroundDays, s.indicativePriceLabel, s.description]),
  );

  const isDirty =
    savedBaselineUser.onboarded &&
    (liveDisplayName !== savedBaselineUser.displayName ||
      liveHandle !== (savedBaselineUser.handle || "") ||
      liveBio !== (savedBaselineUser.bio || "") ||
      liveCategory !== (savedBaselineUser.category || "") ||
      liveTheme !== (savedBaselineUser.profileTheme || "obsidian") ||
      spotlightTitle !== (savedBaselineUser.spotlightBanner?.title ?? "") ||
      spotlightCtaLabel !== (savedBaselineUser.spotlightBanner?.ctaLabel ?? "") ||
      spotlightCtaUrl !== (savedBaselineUser.spotlightBanner?.ctaUrl ?? "") ||
      availStatus !== (savedBaselineUser.partnershipAvailability?.status ?? "OPEN") ||
      availNextMonth !== (savedBaselineUser.partnershipAvailability?.nextAvailableMonth ?? "") ||
      availNote !== (savedBaselineUser.partnershipAvailability?.note ?? "") ||
      baselineLinksSig !== currentLinksSig ||
      baselineServicesSig !== currentServicesSig);

  function discardChanges() {
    setLiveDisplayName(savedBaselineUser.displayName);
    setLiveHandle(savedBaselineUser.handle || "");
    setLiveBio(savedBaselineUser.bio || "");
    setLiveCategory(savedBaselineUser.category || "");
    setLiveTheme(savedBaselineUser.profileTheme || "obsidian");
    setSpotlightTitle(savedBaselineUser.spotlightBanner?.title ?? "");
    setSpotlightCtaLabel(savedBaselineUser.spotlightBanner?.ctaLabel ?? "");
    setSpotlightCtaUrl(savedBaselineUser.spotlightBanner?.ctaUrl ?? "");
    setSpotlightExpiresAt(toLocalDatetimeInput(savedBaselineUser.spotlightBanner?.expiresAt));
    setAvailStatus(savedBaselineUser.partnershipAvailability?.status ?? "OPEN");
    setAvailNextMonth(savedBaselineUser.partnershipAvailability?.nextAvailableMonth ?? "");
    setAvailNote(savedBaselineUser.partnershipAvailability?.note ?? "");
    setLinks(
      savedBaselineUser.customLinks?.length
        ? savedBaselineUser.customLinks.map((link, key) => ({
            key,
            id: link.id,
            title: link.title,
            url: link.url,
            pinned: Boolean(link.pinned),
            startsAt: toLocalDatetimeInput(link.startsAt),
            endsAt: toLocalDatetimeInput(link.endsAt),
          }))
        : [{ key: 0, title: "", url: "", pinned: false, startsAt: "", endsAt: "" }],
    );
    setServiceOffers(
      savedBaselineUser.serviceOffers?.length
        ? savedBaselineUser.serviceOffers.map((offer, key) => ({
            key,
            id: offer.id,
            title: offer.title,
            platform: offer.platform,
            turnaroundDays: String(offer.turnaroundDays || 5),
            indicativePriceLabel: offer.indicativePriceLabel,
            description: offer.description ?? "",
          }))
        : [],
    );
  }

  return (
    <div className="profile-editor-split">
      <form onSubmit={submit} className="form-stack settings-form">
        <ProfileLinkHealthCard
          input={{
            avatarUrl,
            bio: liveBio,
            socialLinksCount: socials.filter((s) => s.url.trim()).length,
            customLinks: links
              .filter((l) => l.url.trim())
              .map((l) => ({
                title: l.title,
                url: l.url,
                endsAt: l.endsAt ? new Date(l.endsAt).toISOString() : null,
              })),
            spotlightBanner: previewSpotlight,
            serviceOffersCount: previewServices.length,
            audienceStatus: user.audienceStatus,
          }}
          onJumpSection={(sec) => {
            if (sec === "monetization") setActiveSection("offers");
            else if (sec === "identity" || sec === "links") setActiveSection(sec);
          }}
        />
        <nav
          className="pill-row settings-section-tabs"
          role="tablist"
          aria-label={t("settings")}
          data-testid="settings-section-tabs"
        >
          {(
            [
              { id: "all", label: t("p14SettingsSecAll") },
              { id: "identity", label: t("p14SettingsSecIdentity") },
              { id: "links", label: t("p14SettingsSecLinks") },
              { id: "offers", label: t("p14SettingsSecOffers") },
              { id: "modules", label: t("p14SettingsSecModules") },
            ] as const
          ).map((sec) => (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={activeSection === sec.id}
              className={`pill-btn ${activeSection === sec.id ? "is-active" : ""}`}
              onClick={() => setActiveSection(sec.id)}
              data-testid={`settings-sec-${sec.id}`}
            >
              {sec.label}
            </button>
          ))}
        </nav>

        <div className={showSec("identity") ? "settings-sec-block" : "settings-sec-hidden"}>
          <div className="avatar-upload-box" data-testid="profile-avatar-uploader">
            <AvatarBadge
              avatarUrl={avatarUrl}
              name={liveDisplayName || user.displayName}
              size={64}
            />
            <div className="avatar-upload-copy">
              <strong>{t("p12AvatarTitle")}</strong>
              <span className="field-hint">{t("p12AvatarHint")}</span>
              <div className="button-row">
                <label className="button button-small button-secondary avatar-upload-trigger">
                  <Upload size={14} />
                  {avatarBusy ? t("p12AvatarUploading") : t("p12AvatarUploadBtn")}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={avatarBusy}
                    onChange={(e) => void onAvatarFileChange(e.target.files?.[0])}
                  />
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={avatarBusy}
                    onClick={() => void onRemoveAvatar()}
                  >
                    <Trash2 size={14} />
                    {t("p12AvatarRemoveBtn")}
                  </button>
                )}
              </div>
              {avatarError && <Notice message={avatarError} error />}
            </div>
          </div>
          <div className="form-grid" style={{ marginTop: 16 }}>
            <label className="field">
              {t("name")}
              <input
                name="displayName"
                defaultValue={user.displayName}
                onChange={(e) => setLiveDisplayName(e.target.value)}
                minLength={2}
                maxLength={60}
                autoComplete="name"
                required
              />
            </label>
            <label className="field">
              {t("handle")}
              <input
                name="handle"
                defaultValue={user.handle || ""}
                onChange={(e) => setLiveHandle(e.target.value)}
                pattern="[a-z0-9_]{3,24}"
                minLength={3}
                maxLength={24}
                required
                autoCapitalize="none"
                autoCorrect="off"
              />
              {liveHandle.trim().length > 0 && (
                <div className="handle-live-status" data-testid="handle-live-status">
                  <span className="handle-preview-chip">
                    {t("p15HandlePreviewLabel")}:{" "}
                    <strong>/@{localHandleCheck.normalized || "…"}</strong>
                  </span>
                  {!localHandleCheck.valid ? (
                    <span className="handle-status-bad">
                      <XCircle size={13} /> {t("p15HandleInvalid")}
                    </span>
                  ) : remoteHandleCheck?.checkedFor === localHandleCheck.normalized ? (
                    remoteHandleCheck.available ? (
                      <span className="handle-status-ok" data-testid="handle-status-available">
                        <CheckCircle2 size={13} /> {t("p15HandleAvailable")}
                      </span>
                    ) : (
                      <span className="handle-status-bad" data-testid="handle-status-taken">
                        <XCircle size={13} /> {t("p15HandleTaken")}
                      </span>
                    )
                  ) : (
                    <span className="handle-status-checking">
                      <Loader2 size={13} className="spin" /> {t("p15HandleChecking")}
                    </span>
                  )}
                </div>
              )}
            </label>
            <label className="field full-width">
              {t("bio")}
              <textarea
                name="bio"
                value={liveBio}
                onChange={(e) => setLiveBio(e.target.value)}
                maxLength={300}
              />
            </label>
            <label className="field">
              {t("category")}
              <input
                name="category"
                value={liveCategory}
                onChange={(e) => setLiveCategory(e.target.value)}
                maxLength={40}
              />
            </label>
            <label className="field">
              {t("country")}
              <input
                name="country"
                defaultValue={user.country || "FR"}
                pattern="[A-Za-z]{2}"
                minLength={2}
                maxLength={2}
                required
                autoCapitalize="characters"
                autoComplete="country"
              />
            </label>
            <label className="field">
              {t("p4CityLabel")}
              <input
                name="city"
                defaultValue={user.city || ""}
                maxLength={60}
                placeholder="Paris"
              />
            </label>
            <label className="field">
              {t("p4LanguagesLabel")}
              <input
                name="preferredLanguages"
                defaultValue={(user.preferredLanguages ?? ["fr", "en"]).join(", ")}
                maxLength={40}
              />
            </label>
            <label className="field">
              {t("p4ProfileThemeLabel")}
              <select
                name="profileTheme"
                value={liveTheme}
                onChange={(e) => setLiveTheme(e.target.value as ProfileTheme)}
              >
                <option value="obsidian">{t("p4ThemeObsidian")}</option>
                <option value="champagne">{t("p4ThemeChampagne")}</option>
                <option value="emerald-dusk">{t("p4ThemeEmeraldDusk")}</option>
                <option value="amber-glow">{t("p4ThemeAmberGlow")}</option>
              </select>
            </label>
          </div>
        </div>

        <div
          className={showSec("modules") ? "settings-sec-block form-grid" : "settings-sec-hidden"}
        >
          <div className="field" style={{ justifyContent: "center" }}>
            <label className="checkbox-field">
              <input
                name="autoMonetize"
                type="checkbox"
                defaultChecked={user.autoMonetize !== false}
              />
              {t("p4AutoMonetizeLabel")}
            </label>
            <span className="field-hint">{t("p4AutoMonetizeHint")}</span>
          </div>
          <div className="field full-width">
            <label className="checkbox-field">
              <input
                name="directoryOptIn"
                type="checkbox"
                defaultChecked={user.directoryOptIn !== false}
              />
              {t("p5DirectoryOptIn")}
            </label>
            <span className="field-hint">{t("p5DirectoryOptInHelp")}</span>
          </div>
          <div className="field full-width">
            <label className="checkbox-field">
              <input
                name="leaderboardOptIn"
                type="checkbox"
                defaultChecked={Boolean(user.leaderboardOptIn)}
              />
              {t("p8LeaderboardOptInLabel")}
            </label>
            <span className="field-hint">{t("p8LeaderboardOptInHint")}</span>
          </div>
          <div className="field full-width">
            <label className="checkbox-field">
              <input
                name="audienceCaptureEnabled"
                type="checkbox"
                defaultChecked={user.audienceCaptureEnabled !== false}
              />
              {t("p9AudienceEnableLabel")}
            </label>
            <input
              name="audienceCapturePrompt"
              defaultValue={user.audienceCapturePrompt || ""}
              placeholder={t("p9AudiencePromptPlaceholder")}
              maxLength={120}
              aria-label={t("p9AudiencePromptLabel")}
            />
          </div>
          <div className="field full-width">
            <label className="checkbox-field">
              <input
                name="brandInquiriesEnabled"
                type="checkbox"
                defaultChecked={user.brandInquiriesEnabled !== false}
              />
              {t("p12InquiryToggleLabel")}
            </label>
          </div>
          <label className="field">
            {t("p5BillingEntity")}
            <input
              name="billingEntityName"
              defaultValue={user.billingEntityName || ""}
              maxLength={120}
            />
          </label>
          <label className="field">
            {t("p5VatNumber")}
            <input name="vatNumber" defaultValue={user.vatNumber || ""} maxLength={40} />
          </label>
        </div>

        <div className={showSec("links") ? "settings-sec-block form-stack" : "settings-sec-hidden"}>
          {socials.map((social, index) => (
            <fieldset
              className="form-stack"
              key={social.key}
              style={{ border: 0, padding: 0, minWidth: 0 }}
            >
              <legend className="field-hint" style={{ marginBottom: 12 }}>
                {t("socialPlatform")} {index + 1}
              </legend>
              <div className="form-grid">
                <label className="field">
                  {t("socialPlatform")}
                  <select
                    name={firstName("platform", index)}
                    value={social.platform}
                    onChange={(event) => updateSocial(social.key, { platform: event.target.value })}
                  >
                    {!platforms.includes(social.platform) && (
                      <option value={social.platform}>{social.platform}</option>
                    )}
                    {platforms.map((platform) => (
                      <option key={platform} value={platform}>
                        {platform}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t("followers")}
                  <input
                    name={firstName("followers", index)}
                    type="number"
                    min="0"
                    step="1"
                    max="1000000000"
                    value={social.followers}
                    onChange={(event) =>
                      updateSocial(social.key, { followers: event.target.value })
                    }
                  />
                </label>
                <label className="field full-width">
                  {t("socialUrl")}
                  <input
                    name={firstName("socialUrl", index)}
                    type="url"
                    maxLength={2048}
                    pattern={httpsPattern}
                    required={Number(social.followers) > 0}
                    value={social.url}
                    onChange={(event) => updateSocial(social.key, { url: event.target.value })}
                  />
                  <span className="field-hint">{t("selfDeclared")}</span>
                </label>
              </div>
              <div>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={action.busy}
                  onClick={() => setSocials((rows) => rows.filter((row) => row.key !== social.key))}
                  aria-label={`${t("remove")} ${t("socialPlatform")} ${index + 1}`}
                >
                  <Trash2 size={15} />
                  {t("remove")}
                </button>
              </div>
            </fieldset>
          ))}
          <div>
            <button
              type="button"
              className="button button-secondary button-small"
              disabled={action.busy || socials.length >= 10}
              onClick={() =>
                setSocials((rows) => [
                  ...rows,
                  { key: nextKey.current++, platform: "Instagram", url: "", followers: "0" },
                ])
              }
            >
              <Plus size={15} />
              {t("addSocial")}
            </button>
          </div>

          <div className="link-lifecycle-bar" data-testid="link-lifecycle-manager">
            <span>
              {t("p17LinkLifecycleSummary")
                .replace("{active}", String(lifecycleSummary.active))
                .replace("{scheduled}", String(lifecycleSummary.scheduled))
                .replace("{expired}", String(lifecycleSummary.expired))}
            </span>
            {lifecycleSummary.expired > 0 && (
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={pruneExpiredLinks}
                data-testid="prune-expired-links-btn"
              >
                <Trash2 size={13} />
                {t("p17LinkPruneExpiredBtn").replace("{count}", String(lifecycleSummary.expired))}
              </button>
            )}
          </div>

          {links.map((link, index) => {
            const clickCount = link.id ? (linkClicks.data?.byLinkId[link.id] ?? 0) : 0;
            const lifecycleState = classifyCustomLinkLifecycle({
              title: link.title,
              url: link.url,
              pinned: link.pinned,
              startsAt: link.startsAt ? new Date(link.startsAt).toISOString() : null,
              endsAt: link.endsAt ? new Date(link.endsAt).toISOString() : null,
            });
            const statusText =
              lifecycleState === "PINNED_ACTIVE"
                ? t("p17LinkStatusPinned")
                : lifecycleState === "ACTIVE"
                  ? t("p17LinkStatusActive")
                  : lifecycleState === "SCHEDULED"
                    ? t("p17LinkStatusScheduled")
                    : lifecycleState === "EXPIRED"
                      ? t("p17LinkStatusExpired")
                      : lifecycleState === "INSECURE_HTTP"
                        ? t("p17LinkStatusInsecure")
                        : null;
            return (
              <fieldset
                className="form-stack"
                key={link.key}
                style={{ border: 0, padding: 0, minWidth: 0 }}
                data-testid={`custom-link-row-${index}`}
              >
                <legend className="field-hint" style={{ marginBottom: 12 }}>
                  {t("linkTitleLabel")} {index + 1}
                  {link.id && (
                    <>
                      {" "}
                      · <strong>{clickCount}</strong> {t("p7LinkClicksLabel")}
                    </>
                  )}
                  {statusText && (
                    <>
                      {" "}
                      <span
                        className={`link-status-pill link-status-${lifecycleState.toLowerCase()}`}
                        data-testid={`link-status-pill-${index}`}
                      >
                        {statusText}
                      </span>
                    </>
                  )}
                  {lifecycleState === "EXPIRED" && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="pill-btn"
                        onClick={() => extendLink30Days(link.key)}
                        data-testid={`link-extend-30d-${index}`}
                      >
                        {t("p17LinkExtend30dBtn")}
                      </button>
                    </>
                  )}
                </legend>
                <div className="form-grid">
                  <label className="field">
                    {t("linkTitleLabel")}
                    <input
                      name={firstName("linkTitle", index)}
                      maxLength={50}
                      required={Boolean(link.url.trim())}
                      value={link.title}
                      onChange={(event) => updateLink(link.key, { title: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    {t("linkUrl")}
                    <input
                      name={firstName("linkUrl", index)}
                      type="url"
                      maxLength={2048}
                      pattern={httpsPattern}
                      required={Boolean(link.title.trim())}
                      value={link.url}
                      onChange={(event) => updateLink(link.key, { url: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    {t("p7LinkStartsAt")}
                    <input
                      name={firstName("linkStartsAt", index)}
                      type="datetime-local"
                      value={link.startsAt}
                      onChange={(event) => updateLink(link.key, { startsAt: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    {t("p7LinkEndsAt")}
                    <input
                      name={firstName("linkEndsAt", index)}
                      type="datetime-local"
                      value={link.endsAt}
                      onChange={(event) => updateLink(link.key, { endsAt: event.target.value })}
                    />
                  </label>
                </div>
                <div
                  className="form-actions"
                  style={{ justifyContent: "space-between", alignItems: "center" }}
                >
                  <label className="checkbox-field">
                    <input
                      type="checkbox"
                      checked={link.pinned}
                      onChange={(event) => updateLink(link.key, { pinned: event.target.checked })}
                    />
                    {t("p7LinkPinned")}
                  </label>
                  <div className="button-row">
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={action.busy || index === 0}
                      onClick={() => setLinks((rows) => moveArrayItem(rows, index, "up"))}
                      aria-label={`${t("p14MoveUp")} ${t("linkTitleLabel")} ${index + 1}`}
                      data-testid={`link-move-up-${index}`}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={action.busy || index === links.length - 1}
                      onClick={() => setLinks((rows) => moveArrayItem(rows, index, "down"))}
                      aria-label={`${t("p14MoveDown")} ${t("linkTitleLabel")} ${index + 1}`}
                      data-testid={`link-move-down-${index}`}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      disabled={action.busy}
                      onClick={() => setLinks((rows) => rows.filter((row) => row.key !== link.key))}
                      aria-label={`${t("remove")} ${t("linkTitleLabel")} ${index + 1}`}
                    >
                      <Trash2 size={15} />
                      {t("remove")}
                    </button>
                  </div>
                </div>
              </fieldset>
            );
          })}
          <p className="field-hint">{t("p7LinkScheduleHint")}</p>
          <div>
            <button
              type="button"
              className="button button-secondary button-small"
              disabled={action.busy || links.length >= 12}
              onClick={() =>
                setLinks((rows) => [
                  ...rows,
                  {
                    key: nextKey.current++,
                    title: "",
                    url: "",
                    pinned: false,
                    startsAt: "",
                    endsAt: "",
                  },
                ])
              }
            >
              <Plus size={15} />
              {t("addLink")}
            </button>
          </div>
          <UrlPreflightCheckerWidget initialUrl={links[0]?.url || ""} compact />
        </div>

        <div
          className={showSec("offers") ? "settings-sec-block form-stack" : "settings-sec-hidden"}
        >
          <fieldset
            className="link-fieldset availability-fieldset"
            data-testid="profile-availability-editor"
          >
            <legend>{t("p18AvailSectionEyebrow")}</legend>
            <div>
              <strong>{t("p18AvailSectionTitle")}</strong>
              <p className="field-hint">{t("p18AvailSectionSubtitle")}</p>
            </div>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <label className="field">
                {t("p18AvailStatusLabel")}
                <select
                  value={availStatus}
                  onChange={(e) => setAvailStatus(e.target.value as "OPEN" | "LIMITED" | "BOOKED")}
                  data-testid="availability-status-select"
                >
                  <option value="OPEN">{t("p18AvailStatusOPEN")}</option>
                  <option value="LIMITED">{t("p18AvailStatusLIMITED")}</option>
                  <option value="BOOKED">{t("p18AvailStatusBOOKED")}</option>
                </select>
              </label>
              <label className="field">
                {t("p18AvailNextMonthLabel")}
                <input
                  type="month"
                  value={availNextMonth}
                  onChange={(e) => setAvailNextMonth(e.target.value)}
                  data-testid="availability-next-month-input"
                />
              </label>
              <label className="field full-width">
                {t("p18AvailNoteLabel")}
                <input
                  type="text"
                  maxLength={80}
                  value={availNote}
                  onChange={(e) => setAvailNote(e.target.value)}
                  placeholder={t("p18AvailNotePlaceholder")}
                  data-testid="availability-note-input"
                />
              </label>
            </div>
          </fieldset>

          <fieldset
            className="link-fieldset spotlight-fieldset"
            data-testid="profile-spotlight-editor"
          >
            <legend>{t("p13SpotlightEyebrow")}</legend>
            <div className="section-head-inline">
              <div>
                <strong>{t("p13SpotlightTitle")}</strong>
                <p className="field-hint">{t("p13SpotlightDesc")}</p>
              </div>
              {spotlightTitle && (
                <button
                  type="button"
                  className="button button-small button-secondary"
                  onClick={() => {
                    setSpotlightTitle("");
                    setSpotlightCtaLabel("");
                    setSpotlightCtaUrl("");
                    setSpotlightExpiresAt("");
                  }}
                >
                  {t("p13SpotlightClear")}
                </button>
              )}
            </div>
            <div className="form-grid">
              <label className="field full-width">
                {t("p13SpotlightMessageLabel")}
                <input
                  type="text"
                  maxLength={90}
                  value={spotlightTitle}
                  onChange={(e) => setSpotlightTitle(e.target.value)}
                  placeholder={t("p13SpotlightMessagePlaceholder")}
                  data-testid="spotlight-title-input"
                />
              </label>
              <label className="field">
                {t("p13SpotlightCtaLabel")}
                <input
                  type="text"
                  maxLength={40}
                  value={spotlightCtaLabel}
                  onChange={(e) => setSpotlightCtaLabel(e.target.value)}
                  placeholder={t("p13SpotlightCtaPlaceholder")}
                />
              </label>
              <label className="field">
                {t("p13SpotlightCtaUrlLabel")}
                <input
                  type="url"
                  maxLength={300}
                  value={spotlightCtaUrl}
                  onChange={(e) => setSpotlightCtaUrl(e.target.value)}
                  placeholder="https://..."
                />
              </label>
              <label className="field full-width">
                {t("p13SpotlightExpiresLabel")}
                <input
                  type="datetime-local"
                  value={spotlightExpiresAt}
                  onChange={(e) => setSpotlightExpiresAt(e.target.value)}
                />
              </label>
            </div>
          </fieldset>

          <fieldset
            className="link-fieldset ratecard-fieldset"
            data-testid="profile-ratecard-editor"
          >
            <legend>{t("p13RateCardEyebrow")}</legend>
            <div className="section-head-inline">
              <div>
                <Eyebrow>{t("p13RateCardEyebrow")}</Eyebrow>
                <strong>{t("p13RateCardTitle")}</strong>
                <p className="field-hint">{t("p13RateCardDesc")}</p>
              </div>
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={action.busy || serviceOffers.length >= 6}
                onClick={() =>
                  setServiceOffers((rows) => [
                    ...rows,
                    {
                      key: nextKey.current++,
                      title: "",
                      platform: "Instagram",
                      turnaroundDays: "5",
                      indicativePriceLabel: "",
                      description: "",
                    },
                  ])
                }
                data-testid="add-rate-card-format-btn"
              >
                <Plus size={14} />
                {t("p13RateCardAdd")}
              </button>
            </div>

            {serviceOffers.map((offer, idx) => (
              <div
                key={offer.key}
                className="ratecard-edit-row"
                data-testid={`ratecard-row-${idx}`}
              >
                <div className="form-grid">
                  <label className="field">
                    {t("p13RateCardFormatTitle")}
                    <input
                      type="text"
                      maxLength={70}
                      value={offer.title}
                      onChange={(e) => updateService(offer.key, { title: e.target.value })}
                      placeholder={t("p13RateCardFormatPlaceholder")}
                    />
                  </label>
                  <label className="field">
                    {t("p13RateCardPlatform")}
                    <select
                      value={offer.platform}
                      onChange={(e) => updateService(offer.key, { platform: e.target.value })}
                    >
                      {platforms.map((pl) => (
                        <option key={pl} value={pl}>
                          {pl}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    {t("p13RateCardPrice")}
                    <input
                      type="text"
                      maxLength={40}
                      value={offer.indicativePriceLabel}
                      onChange={(e) =>
                        updateService(offer.key, { indicativePriceLabel: e.target.value })
                      }
                      placeholder={t("p13RateCardPricePlaceholder")}
                    />
                  </label>
                  <label className="field">
                    {t("p13RateCardTurnaround")}
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={offer.turnaroundDays}
                      onChange={(e) => updateService(offer.key, { turnaroundDays: e.target.value })}
                    />
                  </label>
                  <label className="field full-width">
                    {t("p13RateCardDetails")}
                    <input
                      type="text"
                      maxLength={200}
                      value={offer.description}
                      onChange={(e) => updateService(offer.key, { description: e.target.value })}
                    />
                  </label>
                </div>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={action.busy || idx === 0}
                    onClick={() => setServiceOffers((rows) => moveArrayItem(rows, idx, "up"))}
                    aria-label={`${t("p14MoveUp")} ${idx + 1}`}
                    data-testid={`ratecard-move-up-${idx}`}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={action.busy || idx === serviceOffers.length - 1}
                    onClick={() => setServiceOffers((rows) => moveArrayItem(rows, idx, "down"))}
                    aria-label={`${t("p14MoveDown")} ${idx + 1}`}
                    data-testid={`ratecard-move-down-${idx}`}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    onClick={() =>
                      setServiceOffers((rows) => rows.filter((row) => row.key !== offer.key))
                    }
                  >
                    <Trash2 size={14} />
                    {t("remove")}
                  </button>
                </div>
              </div>
            ))}
          </fieldset>
        </div>

        <fieldset className="role-options">
          <legend>{t("roleQuestion")}</legend>
          {(["USER", "CREATOR", "ADVERTISER"] as const).map((role) => (
            <label className="checkbox-field" key={role}>
              <input
                type="checkbox"
                checked={roles.includes(role)}
                disabled={role === "USER" || user.roles.includes(role)}
                onChange={(event) =>
                  setRoles((current) =>
                    event.target.checked
                      ? [...new Set([...current, role])]
                      : current.filter((item) => item !== role),
                  )
                }
              />
              {t(`role${role}`)}
            </label>
          ))}
        </fieldset>
        <label className="checkbox-field">
          <input name="adult" type="checkbox" required defaultChecked={user.onboarded} />
          {t("adult")}
        </label>
        <label className="checkbox-field">
          <input name="terms" type="checkbox" required defaultChecked={user.onboarded} />
          <span>
            <Link href="/terms">{t("terms")}</Link> · <Link href="/privacy">{t("privacy")}</Link>
          </span>
        </label>
        {action.notice && <Notice message={action.notice} error={action.failed} />}
        <div>
          <button
            type="submit"
            className="button"
            disabled={action.busy}
            data-testid="profile-save-btn"
          >
            {t(action.busy ? "working" : "saveProfile")}
            <ArrowRight size={17} />
          </button>
        </div>
        {isDirty && (
          <div
            className="unsaved-changes-bar p23-sticky-save-bar"
            role="region"
            aria-label={t("p17UnsavedBarMessage")}
            data-testid="unsaved-profile-changes-bar"
          >
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <UnsavedChangesPill dirty={isDirty} testId="profile-unsaved-pill" />
              <span style={{ fontSize: "0.86rem", color: "#edbd89", fontWeight: 600 }}>
                {t("p17UnsavedBarMessage")}
              </span>
            </div>
            <div className="button-row">
              <button
                type="button"
                className="button button-small button-secondary"
                disabled={action.busy}
                onClick={discardChanges}
                data-testid="unsaved-discard-btn"
              >
                {t("p17UnsavedDiscard")}
              </button>
              <button
                type="submit"
                className="button button-small"
                disabled={action.busy}
                data-testid="unsaved-save-btn"
              >
                {t("p17UnsavedSaveNow")}
              </button>
            </div>
          </div>
        )}
        {user.handle && (
          <SocialOgPreviewCard
            url={`https://ruvora.app/@${user.handle}`}
            title={`${liveDisplayName || user.displayName} (@${liveHandle || user.handle}) · Ruvora`}
            description={liveBio || user.bio || t("p2SiteDescription")}
            imageUrl={`/share-card/profile/${encodeURIComponent(user.handle)}?format=banner&lang=${locale}`}
            storyImageUrl={`/share-card/profile/${encodeURIComponent(user.handle)}?format=story&lang=${locale}`}
          />
        )}
        {user.onboarded && (
          <ProfileBackupRestorePanel
            currentDraft={{
              bio: liveBio,
              category: liveCategory,
              profileTheme: liveTheme,
              socialLinks: socials
                .filter((s) => s.url.trim())
                .map((s) => ({
                  platform: s.platform,
                  url: s.url.trim(),
                  followers: Number(s.followers) || 0,
                })),
              customLinks: links
                .filter((l) => l.title.trim() && l.url.trim())
                .map((l) => ({
                  title: l.title.trim(),
                  url: l.url.trim(),
                  pinned: l.pinned,
                  startsAt: l.startsAt ? new Date(l.startsAt).toISOString() : null,
                  endsAt: l.endsAt ? new Date(l.endsAt).toISOString() : null,
                })),
              spotlightBanner: previewSpotlight,
              serviceOffers: previewServices,
              partnershipAvailability: {
                status: availStatus,
                nextAvailableMonth: availNextMonth.trim() || null,
                note: availNote.trim(),
              },
            }}
            onApplyBackup={(backup) => {
              const inc = backup.profile;
              setLiveBio(inc.bio);
              setLiveCategory(inc.category);
              setLiveTheme(inc.profileTheme);
              setSocials(
                inc.socialLinks.length > 0
                  ? inc.socialLinks.map((s) => ({
                      key: nextKey.current++,
                      platform: s.platform,
                      url: s.url,
                      followers: String(s.followers),
                    }))
                  : [{ key: nextKey.current++, platform: "Instagram", url: "", followers: "0" }],
              );
              setLinks(
                inc.customLinks.length > 0
                  ? inc.customLinks.map((l) => ({
                      key: nextKey.current++,
                      title: l.title,
                      url: l.url,
                      pinned: Boolean(l.pinned),
                      startsAt: toLocalDatetimeInput(l.startsAt),
                      endsAt: toLocalDatetimeInput(l.endsAt),
                    }))
                  : [
                      {
                        key: nextKey.current++,
                        title: "",
                        url: "",
                        pinned: false,
                        startsAt: "",
                        endsAt: "",
                      },
                    ],
              );
              setSpotlightTitle(inc.spotlightBanner?.title ?? "");
              setSpotlightCtaLabel(inc.spotlightBanner?.ctaLabel ?? "");
              setSpotlightCtaUrl(inc.spotlightBanner?.ctaUrl ?? "");
              setSpotlightExpiresAt(toLocalDatetimeInput(inc.spotlightBanner?.expiresAt));
              setServiceOffers(
                inc.serviceOffers.map((o) => ({
                  key: nextKey.current++,
                  title: o.title,
                  platform: o.platform,
                  turnaroundDays: String(o.turnaroundDays),
                  indicativePriceLabel: o.indicativePriceLabel,
                  description: o.description,
                })),
              );
              if (inc.partnershipAvailability) {
                setAvailStatus(inc.partnershipAvailability.status);
                setAvailNextMonth(inc.partnershipAvailability.nextAvailableMonth ?? "");
                setAvailNote(inc.partnershipAvailability.note ?? "");
              }
            }}
          />
        )}
      </form>
      <LiveProfilePreview
        displayName={liveDisplayName}
        handle={liveHandle}
        bio={liveBio}
        category={liveCategory}
        theme={liveTheme}
        avatarUrl={avatarUrl}
        spotlightBanner={previewSpotlight}
        serviceOffers={previewServices}
        socials={socials}
        links={links}
      />
    </div>
  );
}
