"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowUpRight, Pin, Trash2 } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { Empty, Notice } from "../ui";
import { VanityLinkCard } from "../pass08-retention";
import { CollectionsManagerPanel } from "../pass09-collections";
import type { PromoteHubData, PromoteShareLink } from "./types";

export interface PromotePacksTabProps {
  hub: PromoteHubData;
  activeShareLinkObj: PromoteShareLink | null;
  onReload: () => void;
}

type PacksFocusMode = "all" | "collections" | "showcase" | "vanity";

export default function PromotePacksTab({
  hub,
  activeShareLinkObj,
  onReload,
}: PromotePacksTabProps) {
  const { t, locale } = useLocale();
  const showcaseAction = useAction();
  const [focus, setFocus] = useState<PacksFocusMode>("all");
  const [pinCampaignId, setPinCampaignId] = useState<string>("");
  const [collectionName, setCollectionName] = useState(
    locale === "fr" ? "Mes Bons Plans" : "My Picks",
  );
  const [creatorNote, setCreatorNote] = useState("");

  async function submitShowcase(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cid = pinCampaignId || hub.campaigns[0]?.id;
    if (!cid) return;
    const res = await showcaseAction.run(
      () =>
        api("/promote/showcase", {
          campaignId: cid,
          collectionName:
            collectionName.trim() || (locale === "fr" ? "Mes Bons Plans" : "My Picks"),
          creatorNote: creatorNote.trim(),
        }),
      t("p6ShowcasePinned"),
    );
    if (res) {
      setCreatorNote("");
      onReload();
    }
  }

  async function handleRemoveShowcase(campaignId: string) {
    const res = await showcaseAction.run(
      () => api("/promote/showcase/remove", { campaignId }),
      t("p6ShowcaseRemoved"),
    );
    if (res) onReload();
  }

  const focusPills: { id: PacksFocusMode; key: MessageKey; badge?: number }[] = [
    { id: "all", key: "p18PromotePacksFocusAll" },
    {
      id: "collections",
      key: "p18PromotePacksFocusCollections",
      badge: (hub.collections ?? []).length || undefined,
    },
    ...(hub.isCreatorEligible
      ? [
          {
            id: "showcase" as const,
            key: "p18PromotePacksFocusShowcase" as const,
            badge: hub.showcase.length || undefined,
          },
        ]
      : []),
    { id: "vanity", key: "p18PromotePacksFocusVanity" },
  ];

  return (
    <div
      id="promote-panel-packs"
      role="tabpanel"
      aria-labelledby="promote-tab-packs"
      className="promote-stack"
    >
      <div
        className="tab-focus-subbar"
        role="tablist"
        aria-label={t("p18PromotePacksFocusAll")}
        data-testid="promote-packs-focus-bar"
      >
        {focusPills.map((pill) => (
          <button
            key={pill.id}
            type="button"
            role="tab"
            aria-selected={focus === pill.id}
            className={`pill-btn ${focus === pill.id ? "is-active" : ""}`}
            onClick={() => setFocus(pill.id)}
            data-testid={`promote-packs-focus-${pill.id}`}
          >
            <span>{t(pill.key)}</span>
            {typeof pill.badge === "number" && <span className="pill-tag">{pill.badge}</span>}
          </button>
        ))}
      </div>

      {/* Shareable Multi-Offer Collections (/c/@handle/slug) + Embed iframe */}
      {(focus === "all" || focus === "collections") && (
        <CollectionsManagerPanel
          handle={hub.user.handle}
          campaigns={hub.campaigns.map((c) => ({
            id: c.id,
            name: c.name,
            objective: c.objective,
            canParticipate: c.canParticipate,
          }))}
          collections={hub.collections ?? []}
          onChanged={onReload}
        />
      )}

      {/* Curated Public Showcase ("Mes Bons Plans" on /@handle) */}
      {hub.isCreatorEligible && (focus === "all" || focus === "showcase") && (
        <section className="panel promote-showcase">
          <div className="panel-header">
            <div>
              <h2>{t("p6ShowcaseTitle")}</h2>
              <p className="panel-description">{t("p6ShowcaseSubtitle")}</p>
            </div>
            {hub.user.handle && (
              <Link href={`/@${hub.user.handle}`} className="text-link">
                /@{hub.user.handle} <ArrowUpRight size={14} />
              </Link>
            )}
          </div>

          {hub.campaigns.length > 0 && (
            <form onSubmit={submitShowcase} className="form-stack">
              <div className="form-grid">
                <label className="field">
                  {t("p6TargetCampaignPrefix")}
                  <select
                    value={pinCampaignId || hub.campaigns[0]?.id || ""}
                    onChange={(e) => setPinCampaignId(e.target.value)}
                  >
                    {hub.campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  {t("p6ShowcaseCollection")}
                  <input
                    value={collectionName}
                    onChange={(e) => setCollectionName(e.target.value)}
                    maxLength={50}
                    required
                  />
                </label>
                <label className="field full-width">
                  {t("p6ShowcaseNote")}
                  <input
                    value={creatorNote}
                    onChange={(e) => setCreatorNote(e.target.value)}
                    maxLength={220}
                    placeholder={
                      locale === "fr"
                        ? "Ex: Je l'utilise au quotidien — super qualité et livraison rapide."
                        : "e.g. I use this daily — great quality and quick setup."
                    }
                  />
                </label>
              </div>
              <div className="form-actions">
                <button
                  type="submit"
                  className="button button-small"
                  disabled={showcaseAction.busy}
                >
                  <Pin size={14} />
                  {t(showcaseAction.busy ? "working" : "p6ShowcasePinBtn")}
                </button>
              </div>
              {showcaseAction.notice && (
                <Notice message={showcaseAction.notice} error={showcaseAction.failed} />
              )}
            </form>
          )}

          {hub.showcase.length ? (
            <div className="promote-showcase-list">
              {hub.showcase.map((item) => (
                <article key={item.id} className="promote-showcase-row">
                  <div>
                    <span className="tag">{item.collectionName}</span>
                    <strong>{item.campaign.name}</strong>
                    {item.creatorNote && <p className="field-hint">{item.creatorNote}</p>}
                    {item.promoCode && (
                      <small>
                        {t("p4PromoCodeLabel")}: <code>{item.promoCode}</code>
                      </small>
                    )}
                  </div>
                  <button
                    type="button"
                    className="button button-small button-secondary"
                    disabled={showcaseAction.busy}
                    onClick={() => void handleRemoveShowcase(item.campaignId)}
                  >
                    <Trash2 size={14} />
                    {t("p6ShowcaseRemoveBtn")}
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <Empty>{t("p6ShowcaseEmpty")}</Empty>
          )}
        </section>
      )}

      {/* Vanity Short Link & Mobile Smart Offer Bridge */}
      {(focus === "all" || focus === "vanity") && (
        <VanityLinkCard
          link={activeShareLinkObj}
          origin={typeof window !== "undefined" ? window.location.origin : ""}
          onSaved={onReload}
        />
      )}
    </div>
  );
}
