"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/i18n/provider";
import { api } from "@/lib/api";
import { encodeQr } from "@/lib/qr";
import { useAction, useResource } from "@/lib/hooks";
import { PageTitle } from "./workspace-ui";
import { Notice, Loading, Empty, PublicNav, Footer } from "./ui";
import { PasskeysAndGdprPanel } from "./pass05-security-admin";
import { SecurityActivityLogPanel, SecurityPostureCard } from "./pass14-workspace";
import { computeSessionRemaining } from "@/lib/pass17";
import { filterTableRows } from "@/lib/pass21";
import { MfaRecoveryRegenPanel, SecurePasswordInput } from "./pass20-security-status-ux";
import {
  EmergencyPanicLockPanel,
  SmartTableToolbar,
  StickyContextMiniBar,
} from "./pass21-security-trust-ux";
import { Pass22SecurityZeroTrustPanels } from "./pass22-security-merkle-ux";
import { NewDeviceStepUpAndTrustedDevicesPanel } from "./pass23-security-pol-ux";
import { PasskeyOnlyLockAndDrillPanel } from "./pass24-security-audit-ux";
import {
  AccountClosurePreflightCard,
  MemberIpAllowlistPanel,
  TravelVaultLockPanel,
} from "./pass25-security-audit-ux";
import type { MemberIpAllowlistView, TravelLockStateView } from "@/lib/pass25";
import type { DocumentAnchorView } from "@/lib/pass26";
import { ExportsToolsMenu, SecurityAccordion } from "./pass26-calm-ux";
import { ZeroUploadDocumentAnchorCard } from "./pass26-security-features-ux";
import {
  AntiHijackEmailChangePanel,
  TermsConsentLedgerPanel,
} from "./pass30-monetization-security-tax-ux";
interface SecurityData {
  development: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  currentSessionId: string;
  recoveryCodesRemaining: number;
  passkeysCount?: number;
  travelLock?: TravelLockStateView;
  memberIpAllowlist?: MemberIpAllowlistView;
  documentAnchors?: DocumentAnchorView[];
  activityEvents?: { id: string; action: string; severity?: string; createdAt: string }[];
  pendingEmailChange?: { newEmail: string; expiresAt: string } | null;
  termsConsents?: {
    id: string;
    contextKind: string;
    termsVersion: string;
    termsHashSha256: string;
    acceptedAt: string;
  }[];
  sessions: { id: string; createdAt: string; expiresAt: string; mfaVerifiedAt: string | null }[];
}
type SecurityTabKey = "all" | "auth" | "sessions" | "passkeys" | "audit";
const SECURITY_TABS: readonly SecurityTabKey[] = ["all", "auth", "sessions", "passkeys", "audit"];
function parseSecurityTab(raw: string | null): SecurityTabKey {
  return raw && (SECURITY_TABS as readonly string[]).includes(raw)
    ? (raw as SecurityTabKey)
    : "all";
}
function PasswordField({
  name = "password",
  labelKey = "password",
  autoComplete = "current-password",
  showStrength = false,
}: {
  name?: string;
  labelKey?: "password" | "p2CurrentPassword" | "p2NewPassword";
  autoComplete?: string;
  showStrength?: boolean;
}) {
  const { t } = useLocale();
  return (
    <SecurePasswordInput
      name={name}
      label={t(labelKey)}
      autoComplete={autoComplete}
      showStrength={showStrength}
      testId={`security-pwd-${name}`}
    />
  );
}
function CodeField() {
  const { t } = useLocale();
  return (
    <label className="field">
      {t("p2MfaCode")}
      <input
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        required
      />
    </label>
  );
}
export function SecurityScreen() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const state = useResource<SecurityData>("/security");
  const action = useAction();
  const [activeTab, setActiveTab] = useState<SecurityTabKey>(() => {
    if (typeof window === "undefined") return "all";
    return parseSecurityTab(new URLSearchParams(window.location.search).get("tab"));
  });
  function switchTab(next: SecurityTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "all") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }
  const showSec = (section: Exclude<SecurityTabKey, "all">) =>
    activeTab === "all" || activeTab === section;
  const [enrollment, setEnrollment] = useState<{
    enrollmentId: string;
    secret: string;
    otpauthUrl: string;
  } | null>(null);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [revokeTarget, setRevokeTarget] = useState("");
  const [sessionsQuery, setSessionsQuery] = useState("");
  const [mail, setMail] = useState<
    | {
        id: string;
        purpose: string;
        createdAt: string;
        message: { template: string; variables: Record<string, string> };
      }[]
    | null
  >(null);
  const qr = enrollment ? encodeQr(enrollment.otpauthUrl) : null;
  async function form(e: FormEvent<HTMLFormElement>, path: string) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const raw = Object.fromEntries(new FormData(formEl));
    const payload: Record<string, unknown> = { ...raw };
    if (path.endsWith("revoke") && !payload.sessionId) delete payload.sessionId;
    if (path.endsWith("confirm")) payload.enrollmentId = enrollment!.enrollmentId;
    const revokingSelfOrAll =
      path.endsWith("recover") ||
      (path.endsWith("revoke") &&
        (!payload.sessionId || payload.sessionId === state.data?.currentSessionId));
    const successKey = path.endsWith("step-up")
      ? "p2StepUpSuccess"
      : path.endsWith("confirm")
        ? "p2MfaConfirmed"
        : path.endsWith("password/change")
          ? "p2PasswordChanged"
          : path.endsWith("revoke") && !revokingSelfOrAll
            ? "p2OtherSessionRevoked"
            : "saved";
    const result = await action.run(
      () =>
        api<{
          enrollmentId?: string;
          secret?: string;
          otpauthUrl?: string;
          recoveryCodes?: string[];
        }>(path, payload),
      t(successKey),
    );
    if (result) {
      if (result.enrollmentId)
        setEnrollment(result as { enrollmentId: string; secret: string; otpauthUrl: string });
      if (result.recoveryCodes) {
        setRecovery(result.recoveryCodes);
        setEnrollment(null);
      }
      if (path.endsWith("password/change")) formEl.reset();
      if (revokingSelfOrAll) {
        router.push("/login");
        router.refresh();
      } else {
        setRevokeTarget("");
        await state.reload();
      }
    }
  }
  const [activityRefresh, setActivityRefresh] = useState(0);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [compactAccordions, setCompactAccordions] = useState(false);
  const [travelAccOpen, setTravelAccOpen] = useState(true);
  const [memberIpAccOpen, setMemberIpAccOpen] = useState(true);
  const otherSessionsCount = state.data
    ? state.data.sessions.filter((s) => s.id !== state.data!.currentSessionId).length
    : 0;

  function toggleAllAccordions() {
    const nextCompact = !compactAccordions;
    setCompactAccordions(nextCompact);
    setTravelAccOpen(!nextCompact);
    setMemberIpAccOpen(!nextCompact);
  }

  async function revokeOthersQuick() {
    const res = await action.run(
      () => api<{ ok: boolean; revoked: number }>("/security/sessions/revoke-others", {}),
      otherSessionsCount > 0 ? t("p14SecRevokeOthersDone") : t("p14SecRevokeOthersNone"),
    );
    if (res) {
      setSelectedSessionIds([]);
      setActivityRefresh((n) => n + 1);
      await state.reload();
    }
  }

  function toggleSessionSelection(id: string) {
    setSelectedSessionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function revokeSelectedQuick() {
    if (selectedSessionIds.length === 0) return;
    const res = await action.run(
      () =>
        api<{ revokedCount: number }>("/security/sessions/revoke-selected", {
          sessionIds: selectedSessionIds,
        }),
      t("p25SessionRevokedSelectedMsg"),
    );
    if (res) {
      setSelectedSessionIds([]);
      setActivityRefresh((n) => n + 1);
      await state.reload();
    }
  }

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <Notice error message={t("unavailable")} />;
  const filteredSessions = filterTableRows(state.data.sessions, sessionsQuery, (s) => {
    const isCur = s.id === state.data!.currentSessionId;
    return `${isCur ? t("p17SecThisDeviceBadge") : t("p2OtherSession")} ${s.id} ${new Date(s.createdAt).toLocaleString(locale)}`;
  });
  return (
    <>
      <StickyContextMiniBar
        title={t("p2AccountSecurity")}
        subtitle={`${state.data.sessions.length} · ${state.data.mfaEnabled ? "MFA" : "TOTP"}`}
      />
      <PageTitle title={t("p2AccountSecurity")} description={t("p2SecurityIntro")}>
        <div className="p26-calm-actions no-print">
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={toggleAllAccordions}
            data-testid="security-compact-toggle"
          >
            {compactAccordions ? t("p26SecExpandAll") : t("p26SecCollapseAll")}
          </button>
          <ExportsToolsMenu
            testId="security-exports-menu"
            actions={[
              {
                id: "recovery-kit",
                label: t("p25RecoveryKitBtn"),
                href: "/api/security/recovery-kit.pdf",
                download: true,
                badge: "PDF",
              },
              {
                id: "gdpr-export",
                label: t("p5GdprExportBtn"),
                href: "/api/account/gdpr/export?download=1",
                download: true,
                badge: "JSON",
              },
              {
                id: "signing-key",
                label: t("p21Ed25519PublicKeyLink"),
                href: "/.well-known/ruvora-signing-key.json",
              },
              {
                id: "verify-receipt",
                label: t("p22VerifyPageTitle"),
                href: "/verify-receipt",
              },
            ]}
          />
        </div>
      </PageTitle>
      {action.notice && <Notice message={action.notice} error={action.failed} />}
      <SecurityPostureCard
        input={{
          emailVerified: state.data.emailVerified,
          mfaEnabled: state.data.mfaEnabled,
          passkeyCount: state.data.passkeysCount ?? 0,
          recoveryCodesRemaining: state.data.recoveryCodesRemaining,
          activeSessionsCount: state.data.sessions.length,
        }}
      />
      {compactAccordions && (
        <p
          className="field-hint"
          style={{ marginBottom: 12 }}
          data-testid="security-smart-compact-hint"
        >
          {t("p27SecuritySmartCompactHint")}
        </p>
      )}
      <nav
        className="promote-tabs security-tabs"
        role="tablist"
        aria-label={t("p2AccountSecurity")}
        data-testid="security-focus-tabs"
      >
        {(
          [
            { key: "all", label: t("p20SecTabAll") },
            { key: "auth", label: t("p20SecTabAuth") },
            { key: "sessions", label: t("p20SecTabSessions") },
            { key: "passkeys", label: t("p20SecTabPasskeys") },
            { key: "audit", label: t("p20SecTabAudit") },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`promote-tab ${activeTab === tab.key ? "is-active" : ""}`}
            onClick={() => switchTab(tab.key)}
            data-testid={`security-tab-${tab.key}`}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <div className="security-grid">
        {showSec("auth") && (
          <>
            <section className="panel">
              <h3>{t("p2EmailVerification")}</h3>
              <p className="panel-description">
                {t(state.data.emailVerified ? "p2EmailVerified" : "p2EmailUnverified")}
              </p>
              <button
                className="button button-small"
                disabled={state.data.emailVerified || action.busy}
                onClick={() =>
                  action.run(() => api("/security/email/request", {}), t("p2EmailQueued"))
                }
              >
                {t("p2SendVerification")}
              </button>
            </section>
            <section className="panel">
              <h3>{t("p2Authenticator")}</h3>
              <p className="panel-description">
                {t(state.data.mfaEnabled ? "p2MfaEnabled" : "p2MfaDisabled")}
              </p>
              {!state.data.mfaEnabled && !enrollment && (
                <form className="form-stack" onSubmit={(e) => form(e, "/security/mfa/begin")}>
                  <PasswordField />
                  <button className="button button-small" disabled={action.busy}>
                    {t("p2BeginMfa")}
                  </button>
                </form>
              )}
              {enrollment && (
                <form className="form-stack" onSubmit={(e) => form(e, "/security/mfa/confirm")}>
                  <p className="panel-description">{t("p2MfaSetup")}</p>
                  {qr && (
                    <div className="mfa-qr">
                      <p className="field-hint">{t("p2ScanQr")}</p>
                      <svg
                        viewBox={qr.viewBox}
                        role="img"
                        aria-label={t("p2QrAlt")}
                        width={196}
                        height={196}
                        shapeRendering="crispEdges"
                      >
                        <rect width="100%" height="100%" fill="#ffffff" />
                        <path d={qr.svgPath} fill="#11100e" />
                      </svg>
                    </div>
                  )}
                  <label className="field">
                    {t("p2MfaSecret")}
                    <input readOnly value={enrollment.secret} autoComplete="off" />
                  </label>
                  <CodeField />
                  <button className="button button-small" disabled={action.busy}>
                    {t("p2ConfirmMfa")}
                  </button>
                </form>
              )}
              {recovery.length > 0 && (
                <div className="recovery-codes">
                  <p>{t("p2RecoveryNote")}</p>
                  <pre>{recovery.join("\n")}</pre>
                </div>
              )}
            </section>
            <section className="panel">
              <h3>{t("p2StepUp")}</h3>
              <p className="panel-description">{t("p2StepUpIntro")}</p>
              <form className="form-stack" onSubmit={(e) => form(e, "/security/mfa/step-up")}>
                <PasswordField />
                <CodeField />
                <button
                  className="button button-small"
                  disabled={action.busy || !state.data.mfaEnabled}
                >
                  {t("p2StepUp")}
                </button>
              </form>
            </section>
            <MfaRecoveryRegenPanel
              mfaEnabled={state.data.mfaEnabled}
              recoveryCodesRemaining={state.data.recoveryCodesRemaining}
              onRegenerated={async () => {
                setActivityRefresh((n) => n + 1);
                await state.reload();
              }}
            />
            <section className="panel">
              <h3>{t("p2ChangePassword")}</h3>
              <p className="panel-description">{t("p2ChangePasswordIntro")}</p>
              <form className="form-stack" onSubmit={(e) => form(e, "/security/password/change")}>
                <PasswordField
                  name="currentPassword"
                  labelKey="p2CurrentPassword"
                  autoComplete="current-password"
                />
                <PasswordField
                  name="newPassword"
                  labelKey="p2NewPassword"
                  autoComplete="new-password"
                  showStrength
                />
                <button className="button button-small" disabled={action.busy}>
                  {t("p2ChangePassword")}
                </button>
              </form>
            </section>
            <Pass22SecurityZeroTrustPanels section="auth" />
            <PasskeyOnlyLockAndDrillPanel
              mode="auth"
              onChanged={() => {
                setActivityRefresh((n) => n + 1);
                void state.reload();
              }}
            />
          </>
        )}
        {showSec("sessions") && (
          <>
            <section className="panel" data-testid="security-sessions-panel">
              <div className="panel-header" style={{ marginBottom: 10 }}>
                <h3>{t("p2Sessions")}</h3>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={action.busy || selectedSessionIds.length === 0}
                    onClick={() => void revokeSelectedQuick()}
                    data-testid="revoke-selected-sessions-btn"
                  >
                    {t("p25SessionRevokeSelectedBtn")}
                    {selectedSessionIds.length > 0 ? ` (${selectedSessionIds.length})` : ""}
                  </button>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    disabled={action.busy || otherSessionsCount === 0}
                    onClick={() => void revokeOthersQuick()}
                    data-testid="revoke-other-sessions-btn"
                  >
                    {t("p14SecRevokeOthersBtn")}
                  </button>
                </div>
              </div>
              {state.data.sessions.length > 0 && (
                <SmartTableToolbar
                  query={sessionsQuery}
                  onQueryChange={setSessionsQuery}
                  visibleCount={filteredSessions.visible}
                  totalCount={filteredSessions.total}
                  testId="security-sessions-toolbar"
                />
              )}
              <div className="compact-list security-sessions-scroll">
                {filteredSessions.items.map((session) => {
                  const isCurrent = session.id === state.data!.currentSessionId;
                  const rem = computeSessionRemaining(session.expiresAt);
                  const remLabel =
                    rem.daysLeft >= 1
                      ? t("p17SecExpiresDays").replace("{days}", String(rem.daysLeft))
                      : t("p17SecExpiresHours").replace("{hours}", String(rem.hoursLeft));
                  return (
                    <div
                      key={session.id}
                      data-testid={isCurrent ? "security-session-current" : undefined}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        {!isCurrent && (
                          <input
                            type="checkbox"
                            aria-label={t("p25SessionSelectAria")}
                            checked={selectedSessionIds.includes(session.id)}
                            onChange={() => toggleSessionSelection(session.id)}
                            data-testid={`select-session-${session.id}`}
                          />
                        )}
                        {isCurrent ? (
                          <span
                            className="sec-device-current-pill"
                            data-testid="security-this-device-badge"
                          >
                            {t("p17SecThisDeviceBadge")}
                          </span>
                        ) : (
                          t("p2OtherSession")
                        )}
                        {!rem.expired && (
                          <small className="muted-copy" style={{ fontSize: "0.75rem" }}>
                            · {remLabel}
                          </small>
                        )}
                      </span>
                      <time>{new Date(session.createdAt).toLocaleString(locale)}</time>
                    </div>
                  );
                })}
              </div>
              <form className="form-stack" onSubmit={(e) => form(e, "/security/sessions/revoke")}>
                {state.data.sessions.length > 1 && (
                  <label className="field">
                    {t("p2RevokeTarget")}
                    <select
                      name="sessionId"
                      value={revokeTarget}
                      onChange={(e) => setRevokeTarget(e.target.value)}
                    >
                      <option value="">{t("p2AllSessions")}</option>
                      {state.data.sessions.map((session) => (
                        <option key={session.id} value={session.id}>
                          {session.id === state.data!.currentSessionId
                            ? t("p2CurrentSession")
                            : t("p2OtherSession")}{" "}
                          · {new Date(session.createdAt).toLocaleString(locale)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <PasswordField />
                <button className="button button-secondary button-small" disabled={action.busy}>
                  {t(revokeTarget ? "p2RevokeSelected" : "p2RevokeSessions")}
                </button>
              </form>
            </section>
            <SecurityAccordion
              id="travel-lock"
              title={t("p25TravelLockTitle")}
              badgeLabel={
                state.data.travelLock?.active ? t("p26SecBadgeActive") : t("p26SecBadgeOff")
              }
              badgeSeverity={state.data.travelLock?.active ? "warn" : "info"}
              open={travelAccOpen}
              onToggle={setTravelAccOpen}
            >
              <TravelVaultLockPanel initialState={state.data.travelLock} />
            </SecurityAccordion>
            <SecurityAccordion
              id="member-ip"
              title={t("p25MemberIpTitle")}
              badgeLabel={
                state.data.memberIpAllowlist?.enabled ? t("p26SecBadgeActive") : t("p26SecBadgeOff")
              }
              badgeSeverity={state.data.memberIpAllowlist?.enabled ? "ok" : "info"}
              open={memberIpAccOpen}
              onToggle={setMemberIpAccOpen}
            >
              <MemberIpAllowlistPanel initialInfo={state.data.memberIpAllowlist} />
            </SecurityAccordion>
            <Pass22SecurityZeroTrustPanels
              section="sessions"
              onSessionsChanged={() => void state.reload()}
            />
            <PasskeyOnlyLockAndDrillPanel
              mode="sessions"
              onChanged={() => {
                setActivityRefresh((n) => n + 1);
                void state.reload();
              }}
            />
            <NewDeviceStepUpAndTrustedDevicesPanel />
          </>
        )}
      </div>
      {showSec("auth") && (
        <>
          <AntiHijackEmailChangePanel initialPending={state.data.pendingEmailChange ?? null} />
          <details className="panel admin-section">
            <summary>{t("p2MfaRecovery")}</summary>
            <p className="panel-description">{t("p2RecoveryIntro")}</p>
            <form className="form-stack" onSubmit={(e) => form(e, "/security/mfa/recover")}>
              <PasswordField />
              <label className="field">
                {t("p2RecoveryCode")}
                <input name="recoveryCode" autoComplete="off" required />
              </label>
              <button className="button button-secondary" disabled={action.busy}>
                {t("p2MfaRecovery")}
              </button>
            </form>
          </details>
          <EmergencyPanicLockPanel />
        </>
      )}
      {showSec("passkeys") && (
        <>
          <PasskeysAndGdprPanel />
          <ZeroUploadDocumentAnchorCard initialAnchors={state.data.documentAnchors} />
          <AccountClosurePreflightCard />
        </>
      )}
      {showSec("audit") && (
        <>
          <TermsConsentLedgerPanel initialRecords={state.data.termsConsents ?? []} />
          <Pass22SecurityZeroTrustPanels section="audit" />
          <SecurityActivityLogPanel
            refreshKey={activityRefresh}
            initialEvents={state.data.activityEvents}
          />
        </>
      )}
      {showSec("audit") && state.data.development && (
        <DevMailbox
          messages={mail}
          busy={action.busy}
          onLoad={async () => {
            const result = await action.run(() =>
              api<{ messages: NonNullable<typeof mail> }>("/security/mailbox"),
            );
            if (result) setMail(result.messages);
          }}
        />
      )}
    </>
  );
}
function DevMailbox({
  messages,
  busy,
  onLoad,
}: {
  messages:
    | {
        id: string;
        purpose: string;
        createdAt: string;
        message: { template: string; variables: Record<string, string> };
      }[]
    | null;
  busy: boolean;
  onLoad: () => void;
}) {
  const { t } = useLocale();
  return (
    <details className="panel admin-section">
      <summary>{t("p2DevInbox")}</summary>
      <p className="panel-description">{t("p2DevInboxNote")}</p>
      <button className="button button-secondary button-small" onClick={onLoad} disabled={busy}>
        {t("p2OpenMail")}
      </button>
      {messages?.map((item) => {
        const mailUrl = item.message.variables.url;
        return (
          <article className="mail-item" key={item.id}>
            <h4>
              {t(
                item.message.template === "VERIFY_EMAIL"
                  ? "p2EmailVerification"
                  : item.message.template === "RESET_PASSWORD"
                    ? "p2ResetPassword"
                    : item.message.template === "ACCOUNT_SECURITY_CHANGED"
                      ? "p2AccountSecurity"
                      : "p2ResetComplete",
              )}
            </h4>
            {mailUrl && (
              <Link href={mailUrl} className="text-link">
                {t("p2OpenMail")}
              </Link>
            )}
          </article>
        );
      })}
      {messages?.length === 0 && <Empty />}
    </details>
  );
}
export function SecurityLinkPage({ mode }: { mode: "request" | "reset" | "verify" }) {
  const { t } = useLocale();
  const action = useAction();
  const [token, setToken] = useState("");
  const tokenRead = useRef(false);
  useEffect(() => {
    if (tokenRead.current) return;
    tokenRead.current = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    queueMicrotask(() => setToken(value));
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    await action.run(
      () =>
        api(
          mode === "request"
            ? "/security/password/request"
            : mode === "reset"
              ? "/security/password/reset"
              : "/security/email/redeem",
          mode === "request" ? values : { ...values, token },
        ),
      t(
        mode === "request"
          ? "p2EmailQueued"
          : mode === "reset"
            ? "p2ResetComplete"
            : "p2VerificationComplete",
      ),
    );
  }
  return (
    <>
      <PublicNav />
      <main className="wrap security-link-page" id="main">
        <PageTitle
          title={t(
            mode === "request"
              ? "p2ForgotPassword"
              : mode === "reset"
                ? "p2ResetPassword"
                : "p2EmailVerification",
          )}
        />
        <form className="panel form-stack" onSubmit={submit}>
          {mode === "request" && (
            <label className="field">
              {t("email")}
              <input name="email" type="email" autoComplete="email" required />
            </label>
          )}
          {mode === "reset" && (
            <SecurePasswordInput
              name="password"
              label={t("p2NewPassword")}
              autoComplete="new-password"
              showStrength
              testId="reset-password-input"
            />
          )}
          {action.notice && <Notice message={action.notice} error={action.failed} />}
          <button className="button" disabled={action.busy || (mode !== "request" && !token)}>
            {t(
              mode === "request"
                ? "p2RequestReset"
                : mode === "reset"
                  ? "p2ResetPassword"
                  : "p2EmailVerification",
            )}
          </button>
          <Link className="text-link" href="/login">
            {t("login")}
          </Link>
        </form>
      </main>
      <Footer />
    </>
  );
}
