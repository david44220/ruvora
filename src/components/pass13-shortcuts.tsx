"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Keyboard, X } from "lucide-react";
import { useLocale } from "@/i18n/provider";
import { togglePrivacyEyeStore, toggleSidebarCollapsedStore } from "@/lib/pass17";
import { toggleGalleryFocusStore } from "@/lib/pass27";
import { Eyebrow } from "./ui";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

/**
 * Global keyboard navigation controller (g+o/p/w/c/a/s/e, `[` sidebar rail, `Alt+P` Privacy Eye, `Alt+B` Gallery Focus)
 * and accessible `?` Shortcuts Help modal. Strictly inert while focus is inside form controls.
 */
export function KeyboardShortcutsController({
  openExternal,
  onOpenExternalChange,
}: {
  openExternal?: boolean;
  onOpenExternalChange?: (next: boolean) => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [openLocal, setOpenLocal] = useState(false);
  const open = openExternal ?? openLocal;
  const setOpen = (next: boolean) => {
    setOpenLocal(next);
    onOpenExternalChange?.(next);
  };
  const chordRef = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;

      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        togglePrivacyEyeStore();
        return;
      }

      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleGalleryFocusStore();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpenLocal(false);
        onOpenExternalChange?.(false);
        return;
      }

      if (e.key === "[") {
        e.preventDefault();
        toggleSidebarCollapsedStore();
        return;
      }

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        const next = !open;
        setOpenLocal(next);
        onOpenExternalChange?.(next);
        return;
      }

      const lower = e.key.toLowerCase();
      const now = Date.now();
      if (chordRef.current && chordRef.current.key === "g" && now - chordRef.current.at < 900) {
        chordRef.current = null;
        const map: Record<string, string> = {
          o: "/app",
          p: "/app/promote",
          w: "/app/wallet",
          c: "/app/creator",
          a: "/app/advertiser",
          s: "/app/settings",
          e: "/events",
          v: "/economy#sha256-verifier",
          k: "/app/event-studio",
          t: "/status",
          l: "/app/security",
          y: "/economy",
          r: "/app/referrals",
          g: "/guide",
          u: "/audit-view",
          m: "/app/creator?tab=monetization",
        };
        const dest = map[lower];
        if (dest) {
          e.preventDefault();
          router.push(dest);
          return;
        }
      }

      if (lower === "g") {
        chordRef.current = { key: "g", at: now };
      } else {
        chordRef.current = null;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, router, onOpenExternalChange]);

  if (!open) return null;

  const rows: { keys: string[]; label: string }[] = [
    { keys: ["⌘ / Ctrl", "K"], label: t("p13ShortcutPalette") },
    { keys: ["?"], label: t("p13ShortcutHelp") },
    { keys: ["["], label: t("p17ShortcutSidebarRail") },
    { keys: ["Alt", "P"], label: t("p17ShortcutPrivacyEye") },
    { keys: ["Alt", "B"], label: t("p27ShortcutGalleryFocus") },
    { keys: ["G", "O"], label: t("p13ShortcutGoOverview") },
    { keys: ["G", "P"], label: t("p13ShortcutGoPromote") },
    { keys: ["G", "W"], label: t("p13ShortcutGoWallet") },
    { keys: ["G", "C"], label: t("p13ShortcutGoCreator") },
    { keys: ["G", "M"], label: t("p23ShortcutGoMonetization") },
    { keys: ["G", "A"], label: t("p13ShortcutGoAdvertiser") },
    { keys: ["G", "S"], label: t("p13ShortcutGoSettings") },
    { keys: ["G", "E"], label: t("p13ShortcutGoEvents") },
    { keys: ["G", "V"], label: t("p19ShortcutGoVerifier") },
    { keys: ["G", "K"], label: t("p19ShortcutGoEventStudio") },
    { keys: ["G", "T"], label: t("p21ShortcutGoStatus") },
    { keys: ["G", "L"], label: t("p21ShortcutGoSecurity") },
    { keys: ["G", "Y"], label: t("p21ShortcutGoEconomy") },
    { keys: ["G", "R"], label: t("p21ShortcutGoReferrals") },
    { keys: ["G", "G"], label: t("p22ShortcutGuide") },
    { keys: ["G", "U"], label: t("p22ShortcutAuditView") },
  ];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      data-testid="keyboard-shortcuts-modal"
      onClick={() => setOpen(false)}
    >
      <div className="modal-card shortcuts-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <Eyebrow>{t("p13ShortcutsEyebrow")}</Eyebrow>
            <h2 id="shortcuts-modal-title">
              <Keyboard size={18} /> {t("p13ShortcutsTitle")}
            </h2>
          </div>
          <button
            type="button"
            className="toast-close"
            onClick={() => setOpen(false)}
            aria-label={t("close")}
          >
            <X size={18} />
          </button>
        </div>
        <p className="muted-copy">{t("p13ShortcutsDesc")}</p>
        <ul className="shortcuts-list">
          {rows.map((row) => (
            <li key={row.label}>
              <span>{row.label}</span>
              <span className="shortcuts-keys">
                {row.keys.map((k, idx) => (
                  <kbd key={`${k}-${idx}`}>{k}</kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
