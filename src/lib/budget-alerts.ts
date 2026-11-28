export const BUDGET_ALERT_THRESHOLDS = [50, 80, 95] as const;
export type BudgetAlertThreshold = (typeof BUDGET_ALERT_THRESHOLDS)[number];

/**
 * Computes exact integer percentage of campaign media budget consumed using bigint arithmetic.
 * Returns a clamped integer in [0, 100].
 */
export function computeConsumedBudgetPct(budgetMinor: bigint, remainingMinor: bigint): number {
  if (budgetMinor <= 0n) return 100;
  const clampedRemaining =
    remainingMinor < 0n ? 0n : remainingMinor > budgetMinor ? budgetMinor : remainingMinor;
  const consumed = budgetMinor - clampedRemaining;
  const pct = Number((consumed * 100n) / budgetMinor);
  return Math.max(0, Math.min(100, pct));
}

/**
 * Returns newly crossed budget thresholds (among 50%, 80%, 95%) that have not been notified yet.
 */
export function computeNewlyCrossedThresholds(
  budgetMinor: bigint,
  remainingMinor: bigint,
  alreadyNotified: readonly number[],
): BudgetAlertThreshold[] {
  const consumedPct = computeConsumedBudgetPct(budgetMinor, remainingMinor);
  const seen = new Set(alreadyNotified);
  return BUDGET_ALERT_THRESHOLDS.filter(
    (threshold) => consumedPct >= threshold && !seen.has(threshold),
  );
}

/**
 * After an active/paused campaign receives an additive escrow top-up, retains only threshold
 * markers that are still met under the expanded budget so future consumption can alert again.
 */
export function recomputeNotifiedThresholdsAfterTopUp(
  newBudgetMinor: bigint,
  newRemainingMinor: bigint,
  alreadyNotified: readonly number[],
): number[] {
  const consumedPct = computeConsumedBudgetPct(newBudgetMinor, newRemainingMinor);
  const unique = new Set<number>();
  for (const t of alreadyNotified) {
    if ((BUDGET_ALERT_THRESHOLDS as readonly number[]).includes(t) && consumedPct >= t) {
      unique.add(t);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export type PromoEligibilityResult =
  | { ok: true }
  | { ok: false; code: "PROMO_CODE_INVALID" | "PROMO_CODE_EXPIRED" | "PROMO_CODE_LIMIT_REACHED" };

/**
 * Pure deterministic eligibility check for creator promo codes (active flag, expiration date, usage cap).
 */
export function isPromoCodeRedeemable(
  promo: {
    active: boolean;
    usesCount: number;
    maxUses?: number | null;
    expiresAt?: Date | string | null;
  },
  now: Date = new Date(),
): PromoEligibilityResult {
  if (!promo.active) {
    return { ok: false, code: "PROMO_CODE_INVALID" };
  }
  if (promo.expiresAt) {
    const exp = promo.expiresAt instanceof Date ? promo.expiresAt : new Date(promo.expiresAt);
    if (!Number.isNaN(exp.getTime()) && exp.getTime() <= now.getTime()) {
      return { ok: false, code: "PROMO_CODE_EXPIRED" };
    }
  }
  if (typeof promo.maxUses === "number" && promo.maxUses > 0 && promo.usesCount >= promo.maxUses) {
    return { ok: false, code: "PROMO_CODE_LIMIT_REACHED" };
  }
  return { ok: true };
}
