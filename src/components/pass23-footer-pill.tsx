"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/i18n/provider";

/**
 * Leaf component for the Footer live Merkle freshness pill (#footer-merkle-pill).
 * Kept separate from pass23-security-pol-ux.tsx to prevent any circular import with ui.tsx.
 */
export function FooterMerkleFreshnessPill() {
  const { t } = useLocale();
  const [seq, setSeq] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/public/economy/merkle-checkpoint", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { payload?: { sequence?: number } } | null) => {
        if (active && typeof data?.payload?.sequence === "number") {
          setSeq(data.payload.sequence);
        }
      })
      .catch(() => {
        // Keep graceful fallback label if offline
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Link
      id="footer-merkle-pill"
      href="/economy#merkle-checkpoint"
      aria-label={t("p23FooterMerkleAria")}
      data-testid="footer-merkle-pill"
    >
      <span className="p23-merkle-dot" aria-hidden="true" />
      <span>
        {seq !== null
          ? t("p23FooterMerklePill").replace("{seq}", String(seq))
          : t("p23FooterMerklePending")}
      </span>
    </Link>
  );
}
