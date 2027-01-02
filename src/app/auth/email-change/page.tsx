"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MailCheck, ShieldAlert } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { errorMessage } from "@/i18n/errors";
import { api, ApiError } from "@/lib/api";
import { Footer, Notice, PublicNav } from "@/components/ui";
import { PublicAmbientStage } from "@/components/pass28-public-bento-ux";

function EmailChangeActionInner() {
  const { t, locale } = useLocale();
  const params = useSearchParams();
  const confirmToken = params.get("token") ?? "";
  const cancelToken = params.get("cancel") ?? "";
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function executeConfirm() {
    setBusy(true);
    setNotice(null);
    try {
      await api("/auth/email-change/confirm", { token: confirmToken });
      setNotice({ text: t("emailChangeConfirmed") });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "INVALID_OR_EXPIRED_TOKEN", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  async function executeCancel() {
    setBusy(true);
    setNotice(null);
    try {
      await api("/auth/email-change/cancel", { token: cancelToken });
      setNotice({ text: t("emailChangeCanceled") });
    } catch (err) {
      setNotice({
        error: true,
        text: errorMessage(err instanceof ApiError ? err.code : "INVALID_OR_EXPIRED_TOKEN", locale),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" data-testid="email-change-safe-get-panel">
      <h1 style={{ fontSize: "1.35rem", display: "inline-flex", alignItems: "center", gap: 8 }}>
        {cancelToken ? (
          <ShieldAlert size={20} aria-hidden="true" />
        ) : (
          <MailCheck size={20} aria-hidden="true" />
        )}
        <span>{t("emailChangeConfirmTitle")}</span>
      </h1>
      <p className="field-hint" style={{ marginTop: 6 }}>
        {t("emailChangeSub")}
      </p>

      {notice && <Notice message={notice.text} error={notice.error} />}

      <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
        {confirmToken && (
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => void executeConfirm()}
            data-testid="email-change-confirm-btn"
          >
            {t("emailChangeConfirmBtn")}
          </button>
        )}
        {cancelToken && (
          <button
            type="button"
            className="button button-danger"
            disabled={busy}
            onClick={() => void executeCancel()}
            data-testid="email-change-emergency-cancel-btn"
          >
            {t("emailChangeCancelBtn")}
          </button>
        )}
      </div>
    </section>
  );
}

export default function EmailChangeActionPage() {
  return (
    <div className="public-page">
      <PublicAmbientStage variant="heroBg" />
      <PublicNav />
      <main id="main" className="page-shell" style={{ maxWidth: 560, paddingBlock: 56 }}>
        <Suspense fallback={<section className="panel">…</section>}>
          <EmailChangeActionInner />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
