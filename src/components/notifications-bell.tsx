"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCheck } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import { api } from "@/lib/api";
import { notificationCategory, notificationTargetHref } from "@/lib/pass13";
import { groupNotificationsByDate, type NotificationDateBucket } from "@/lib/pass16";

interface NotificationRow {
  id: string;
  kind: string;
  titleKey: string;
  bodyParams: Record<string, string | number> | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

type NotifTab = "ALL" | "UNREAD" | "PARTNERSHIPS" | "ECONOMY";

export function NotificationsBell({
  initialUnread = 0,
  onChanged,
}: {
  initialUnread?: number;
  onChanged?: () => void;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [unreadOverride, setUnreadOverride] = useState<number | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<NotifTab>("ALL");
  const [nowMs] = useState(() => Date.now());
  const boxRef = useRef<HTMLDivElement | null>(null);
  const unread = unreadOverride ?? initialUnread;

  // Lightweight SSE subscription for real-time unread count updates with clean teardown.
  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;
    let closed = false;
    const es = new EventSource("/api/notifications/stream");
    es.addEventListener("notifications", (event) => {
      if (closed) return;
      try {
        const parsed = JSON.parse((event as MessageEvent).data) as { unreadCount?: number };
        if (typeof parsed.unreadCount === "number") {
          setUnreadOverride(parsed.unreadCount);
          setLiveConnected(true);
        }
      } catch {
        // ignore malformed event
      }
    });
    es.onerror = () => {
      if (!closed) setLiveConnected(false);
    };
    return () => {
      closed = true;
      es.close();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      try {
        const res = await api<{
          notifications: NotificationRow[];
          unreadCount: number;
          nextCursor?: string | null;
        }>("/notifications?limit=25");
        setItems(res.notifications);
        setNextCursor(res.nextCursor ?? null);
        setUnreadOverride(res.unreadCount);
      } catch {
        // Keep current state silently if offline
      } finally {
        setLoading(false);
      }
    }
  }

  async function loadMore() {
    if (!nextCursor) return;
    try {
      const res = await api<{
        notifications: NotificationRow[];
        unreadCount: number;
        nextCursor?: string | null;
      }>(`/notifications?limit=25&cursor=${encodeURIComponent(nextCursor)}`);
      setItems((prev) => [...prev, ...res.notifications]);
      setNextCursor(res.nextCursor ?? null);
      setUnreadOverride(res.unreadCount);
    } catch {
      // ignore
    }
  }

  async function markAllRead() {
    try {
      const res = await api<{ unreadCount: number }>("/notifications/read", {});
      setUnreadOverride(res.unreadCount);
      setItems((prev) =>
        prev.map((row) => ({ ...row, readAt: row.readAt ?? new Date().toISOString() })),
      );
      onChanged?.();
    } catch {
      // ignore
    }
  }

  async function markSingleRead(id: string) {
    try {
      const res = await api<{ unreadCount: number }>("/notifications/read", { ids: [id] });
      setUnreadOverride(res.unreadCount);
      setItems((prev) =>
        prev.map((row) =>
          row.id === id ? { ...row, readAt: row.readAt ?? new Date().toISOString() } : row,
        ),
      );
      onChanged?.();
    } catch {
      // ignore
    }
  }

  async function markTabRead(ids: string[]) {
    if (!ids.length) return;
    try {
      const res = await api<{ unreadCount: number }>("/notifications/read", { ids });
      setUnreadOverride(res.unreadCount);
      const idSet = new Set(ids);
      setItems((prev) =>
        prev.map((row) =>
          idSet.has(row.id) ? { ...row, readAt: row.readAt ?? new Date().toISOString() } : row,
        ),
      );
      onChanged?.();
    } catch {
      // ignore
    }
  }

  function renderSubtitle(params: Record<string, string | number> | null) {
    if (!params) return null;
    const parts = Object.entries(params)
      .filter(([, val]) => val !== "" && val !== undefined && val !== null)
      .map(([, val]) => String(val));
    return parts.length ? parts.join(" · ") : null;
  }

  const visibleItems = items.filter((item) => {
    if (tab === "UNREAD") return !item.readAt;
    if (tab === "PARTNERSHIPS") return notificationCategory(item.kind) === "PARTNERSHIPS";
    if (tab === "ECONOMY") return notificationCategory(item.kind) === "ECONOMY";
    return true;
  });

  const visibleUnreadIds = visibleItems.filter((it) => !it.readAt).map((it) => it.id);
  const dateGroups = groupNotificationsByDate(visibleItems, nowMs);

  const bucketLabel = (bucket: NotificationDateBucket) =>
    bucket === "TODAY"
      ? t("p16NotifGroupToday")
      : bucket === "THIS_WEEK"
        ? t("p16NotifGroupWeek")
        : t("p16NotifGroupEarlier");

  const tabs: { key: NotifTab; label: string }[] = [
    { key: "ALL", label: t("p13NotifTabAll") },
    { key: "UNREAD", label: t("p13NotifTabUnread") },
    { key: "PARTNERSHIPS", label: t("p13NotifTabPartnerships") },
    { key: "ECONOMY", label: t("p13NotifTabEconomy") },
  ];

  return (
    <div className="notif-wrapper" ref={boxRef}>
      <button
        type="button"
        className="icon-button notif-trigger"
        aria-label={t("p4NotificationsTitle")}
        title={liveConnected ? t("p15SseLive") : t("p15SseReconnecting")}
        aria-expanded={open}
        data-testid="notif-bell-btn"
        onClick={() => void toggle()}
      >
        <Bell size={17} />
        <span
          className={`sse-topbar-dot ${liveConnected ? "is-live" : "is-reconnecting"}`}
          aria-hidden="true"
          data-testid="sse-status-dot"
        />
        {unread > 0 && <span className="notif-badge">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div
          className="notif-drawer"
          role="region"
          aria-label={t("p4NotificationsTitle")}
          data-testid="notif-drawer"
        >
          <div className="notif-header">
            <div>
              <strong>{t("p4NotificationsTitle")}</strong>
              {liveConnected && (
                <span className="sse-pill" style={{ marginLeft: 8 }}>
                  <span className="sse-dot" aria-hidden="true" />
                  {t("p5NotificationsLive")}
                </span>
              )}
            </div>
            <div className="button-row">
              {tab !== "ALL" && visibleUnreadIds.length > 0 && (
                <button
                  type="button"
                  className="text-link notif-mark-all"
                  onClick={() => void markTabRead(visibleUnreadIds)}
                  data-testid="notif-mark-tab-read-btn"
                >
                  <Check size={14} />
                  {t("p16NotifMarkTabRead")}
                </button>
              )}
              {unread > 0 && (
                <button
                  type="button"
                  className="text-link notif-mark-all"
                  onClick={() => void markAllRead()}
                >
                  <CheckCheck size={14} />
                  {t("p4NotificationsMarkAll")}
                </button>
              )}
            </div>
          </div>
          <div className="notif-tabs" role="tablist" data-testid="notif-category-tabs">
            {tabs.map((entry) => (
              <button
                key={entry.key}
                type="button"
                role="tab"
                aria-selected={tab === entry.key}
                className={`notif-tab-pill ${tab === entry.key ? "is-active" : ""}`}
                onClick={() => setTab(entry.key)}
                data-testid={`notif-tab-${entry.key.toLowerCase()}`}
              >
                {entry.label}
              </button>
            ))}
          </div>
          {loading ? (
            <p className="notif-empty">{t("loading")}</p>
          ) : !visibleItems.length ? (
            <p className="notif-empty">{t("p4NotificationsEmpty")}</p>
          ) : (
            <>
              <div className="notif-list-grouped">
                {dateGroups.map((group) => (
                  <div key={group.bucket} data-testid={`notif-group-${group.bucket.toLowerCase()}`}>
                    <div className="notif-date-group-heading">{bucketLabel(group.bucket)}</div>
                    <ul className="notif-list">
                      {group.items.map((item) => {
                        const rawLabel = t(item.titleKey as MessageKey) || item.kind;
                        const usedKeys = new Set<string>();
                        const label = rawLabel.replace(
                          /\{([a-zA-Z0-9_]+)\}/g,
                          (match, key: string) => {
                            const val = item.bodyParams?.[key];
                            if (val !== undefined && val !== null && val !== "") {
                              usedKeys.add(key);
                              return String(val);
                            }
                            return match;
                          },
                        );
                        const remainingParams = item.bodyParams
                          ? Object.fromEntries(
                              Object.entries(item.bodyParams).filter(([k]) => !usedKeys.has(k)),
                            )
                          : null;
                        const subtitle = renderSubtitle(remainingParams);
                        const targetHref = notificationTargetHref({
                          kind: item.kind,
                          href: item.href,
                        });
                        const inner = (
                          <>
                            <div className="notif-item-top">
                              <strong>{label}</strong>
                              {!item.readAt && <span className="notif-dot" aria-hidden="true" />}
                            </div>
                            {subtitle && <small className="notif-sub">{subtitle}</small>}
                            <small className="notif-time">
                              {new Date(item.createdAt).toLocaleDateString(locale)}
                            </small>
                          </>
                        );
                        return (
                          <li
                            key={item.id}
                            className={item.readAt ? "notif-item" : "notif-item unread"}
                          >
                            <div className="notif-item-row">
                              {targetHref ? (
                                <Link
                                  href={targetHref}
                                  className="notif-item-link"
                                  onClick={() => {
                                    if (!item.readAt) void markSingleRead(item.id);
                                    setOpen(false);
                                  }}
                                >
                                  {inner}
                                </Link>
                              ) : (
                                <div className="notif-item-link">{inner}</div>
                              )}
                              {!item.readAt && (
                                <button
                                  type="button"
                                  className="icon-button notif-single-read"
                                  title={t("p13NotifMarkSingle")}
                                  aria-label={t("p13NotifMarkSingle")}
                                  data-testid={`notif-mark-read-${item.id}`}
                                  onClick={() => void markSingleRead(item.id)}
                                >
                                  <Check size={14} />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
              {nextCursor && (
                <div style={{ padding: "8px 12px" }}>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={() => void loadMore()}
                  >
                    {t("p5LoadMore")}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
