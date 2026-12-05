"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Mail, QrCode, Send, Share2, Sparkles, X } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError } from "@/lib/api";
import { encodeQr } from "@/lib/qr";
import { buildSocialOgPreview, type SocialPreviewNetwork } from "@/lib/social-preview";
import { useToast } from "./toast";
import { Eyebrow, Notice } from "./ui";

export function ShareQrModalButton({
  path,
  title,
  compact = false,
}: {
  path: string;
  title: string;
  compact?: boolean;
}) {
  const { t } = useLocale();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return path;
    if (/^https?:\/\//i.test(path)) return path;
    return `${window.location.origin}${path.startsWith("/") ? path : `/${path}`}`;
  }, [path]);

  const qr = useMemo(() => {
    if (!open) return null;
    try {
      return encodeQr(shareUrl);
    } catch {
      return null;
    }
  }, [open, shareUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast(t("p12ToastCopied"), "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(shareUrl, "info");
    }
  }

  async function handleNativeShare() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url: shareUrl });
      } catch {
        // User cancelled native share sheet
      }
    } else {
      await handleCopy();
    }
  }

  return (
    <>
      <button
        type="button"
        className={`button button-secondary ${compact ? "button-small" : ""}`}
        onClick={() => setOpen(true)}
        data-testid="open-share-qr-modal"
      >
        <QrCode size={15} />
        {t("p12ShareQrBtn")}
      </button>

      {open && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-qr-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="modal-card share-qr-modal">
            <div className="modal-head">
              <div>
                <Eyebrow>RUVORA</Eyebrow>
                <h2 id="share-qr-modal-title">{t("p12ShareModalTitle")}</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setOpen(false)}
                aria-label={t("close")}
              >
                <X size={18} />
              </button>
            </div>
            <p className="muted-copy">{t("p12ShareModalDesc")}</p>
            {qr && (
              <div className="share-qr-frame">
                <svg width={184} height={184} viewBox={qr.viewBox} role="img" aria-label={title}>
                  <rect width="100%" height="100%" fill="#f4f0e8" />
                  <path d={qr.svgPath} fill="#0b0a09" />
                </svg>
              </div>
            )}
            <code className="share-qr-url">{shareUrl}</code>
            <div className="button-row">
              <button type="button" className="button button-small" onClick={handleCopy}>
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? t("copied") : t("p12ShareCopyLink")}
              </button>
              <button
                type="button"
                className="button button-small button-secondary"
                onClick={handleNativeShare}
              >
                <Share2 size={15} />
                {t("p12ShareNativeBtn")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const OG_NETWORKS: {
  id: SocialPreviewNetwork;
  key: "p12OgNetX" | "p12OgNetWhatsapp" | "p12OgNetLinkedin" | "p12OgNetInstagram";
}[] = [
  { id: "X", key: "p12OgNetX" },
  { id: "WHATSAPP", key: "p12OgNetWhatsapp" },
  { id: "LINKEDIN", key: "p12OgNetLinkedin" },
  { id: "INSTAGRAM", key: "p12OgNetInstagram" },
];

export function SocialOgPreviewCard({
  url,
  title,
  description,
  imageUrl,
  storyImageUrl,
}: {
  url: string;
  title: string;
  description: string;
  imageUrl: string;
  storyImageUrl?: string;
}) {
  const { t } = useLocale();
  const [network, setNetwork] = useState<SocialPreviewNetwork>("X");
  const model = useMemo(
    () =>
      buildSocialOgPreview({
        url,
        title,
        description,
        imageUrl: network === "INSTAGRAM" && storyImageUrl ? storyImageUrl : imageUrl,
        network,
        siteName: "Ruvora",
      }),
    [url, title, description, imageUrl, storyImageUrl, network],
  );

  return (
    <section className="panel og-preview-panel" data-testid="social-og-preview">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p12OgPreviewEyebrow")}</Eyebrow>
          <h3>{t("p12OgPreviewTitle")}</h3>
          <p className="muted-copy">{t("p12OgPreviewSubtitle")}</p>
        </div>
        <span className="verified-badge">
          <Sparkles size={13} />
          {t("p12OgMetaReady")}
        </span>
      </div>

      <div className="pill-row" role="tablist" aria-label={t("p12OgPreviewTitle")}>
        {OG_NETWORKS.map((net) => (
          <button
            key={net.id}
            type="button"
            role="tab"
            aria-selected={network === net.id}
            className={`pill-btn ${network === net.id ? "is-active" : ""}`}
            onClick={() => setNetwork(net.id)}
          >
            {t(net.key)}
          </button>
        ))}
      </div>

      <article className={`og-sim-card og-sim-${model.network.toLowerCase()}`}>
        <div className={`og-sim-media og-aspect-${model.aspect.replace(":", "x")}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic /share-card PNG preview */}
          <img src={model.imageUrl} alt={model.title} loading="lazy" />
        </div>
        <div className="og-sim-body">
          <span className="og-sim-domain">{model.domain}</span>
          <strong className="og-sim-title">{model.title}</strong>
          <p className="og-sim-desc">{model.description}</p>
          <span className="og-sim-url">{model.urlDisplay}</span>
        </div>
      </article>
    </section>
  );
}

export function PublicBrandInquiryBox({
  handle,
  displayName,
  prefill,
}: {
  handle: string;
  displayName: string;
  prefill?: { network: string; message: string; nonce: number } | null;
}) {
  const { t, locale } = useLocale();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [brandName, setBrandName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [network, setNetwork] = useState("Instagram");
  const [budgetRange, setBudgetRange] = useState("500_2000");
  const [message, setMessage] = useState("");
  const [appliedNonce, setAppliedNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (prefill && prefill.nonce !== appliedNonce) {
    setAppliedNonce(prefill.nonce);
    setOpen(true);
    setNetwork(prefill.network || "Instagram");
    setMessage(prefill.message);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await api(`/profiles/${encodeURIComponent(handle)}/inquiries`, {
        brandName,
        contactEmail,
        network,
        budgetRange,
        message,
      });
      setBrandName("");
      setContactEmail("");
      setMessage("");
      setNotice(t("p12InquirySent"));
      showToast(t("p12InquirySent"), "success");
    } catch (ex) {
      setError(errorMessage(ex instanceof ApiError ? ex.code : "REQUEST_FAILED", locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel brand-inquiry-public" data-testid="public-brand-inquiry">
      <div className="section-head-inline">
        <div>
          <Eyebrow>{t("p12InquiryInboxEyebrow")}</Eyebrow>
          <h3>
            {t("p12InquiryPublicTitle")} {displayName}
          </h3>
          <p className="muted-copy">{t("p12InquiryPublicDesc")}</p>
        </div>
        <button
          type="button"
          className="button button-small button-secondary"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          data-testid="toggle-brand-inquiry-form"
        >
          <Mail size={15} />
          {open ? t("close") : t("p12InquiryPublicBtn")}
        </button>
      </div>

      {notice && <Notice message={notice} />}
      {error && <Notice message={error} error />}

      {open && (
        <form className="stack-form inquiry-form-grid" onSubmit={handleSubmit}>
          <div className="two-col">
            <label>
              {t("p12InquiryBrandLabel")}
              <input
                required
                minLength={2}
                maxLength={80}
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Atelier Lumière"
              />
            </label>
            <label>
              {t("p12InquiryEmailLabel")}
              <input
                type="email"
                required
                maxLength={160}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="partnerships@brand.com"
              />
            </label>
          </div>
          <div className="two-col">
            <label>
              {t("p12InquiryNetworkLabel")}
              <select value={network} onChange={(e) => setNetwork(e.target.value)}>
                <option value="Instagram">Instagram</option>
                <option value="TikTok">TikTok</option>
                <option value="YouTube">YouTube</option>
                <option value="X">X / Twitter</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="Multi-network">Multi-network</option>
              </select>
            </label>
            <label>
              {t("p12InquiryBudgetLabel")}
              <select value={budgetRange} onChange={(e) => setBudgetRange(e.target.value)}>
                <option value="UNDER_500">{t("p12InquiryBudgetUnder500")}</option>
                <option value="500_2000">{t("p12InquiryBudget500_2000")}</option>
                <option value="2000_5000">{t("p12InquiryBudget2000_5000")}</option>
                <option value="OVER_5000">{t("p12InquiryBudgetOver5000")}</option>
                <option value="CUSTOM">{t("p12InquiryBudgetCustom")}</option>
              </select>
            </label>
          </div>
          <label>
            {t("p12InquiryMessageLabel")}
            <textarea
              required
              minLength={15}
              maxLength={1000}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <div className="button-row">
            <button type="submit" className="button button-small" disabled={busy}>
              <Send size={15} />
              {t("p12InquirySubmitBtn")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
