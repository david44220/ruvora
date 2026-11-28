# Financial ledger

The P0 accounting primitive is an append-only signed transfer ledger. It tracks exact EUR minor units across economic buckets. Each journal contains at least two nonzero entries, with one entry per account key, and the sum of all signed entries must equal zero. A positive amount increases an account bucket; a negative amount decreases it. This is a balanced operational subledger. An external financial-reporting general-ledger mapping and statutory accounting review remain separate work.

`buildBalancedTransaction` validates the immutable transaction ID, idempotency key, origin reference, ISO timestamp, posting uniqueness and balance. It returns a deeply frozen journal with EUR currency and canonical economic payload. JavaScript numbers, floating point amounts, empty postings and unbalanced journals are rejected.

Examples:

| Operation                         | Source bucket                  | Destination bucket                    |
| --------------------------------- | ------------------------------ | ------------------------------------- |
| Explicit development-only funding | development clearing, negative | advertiser funds, positive            |
| Reserve campaign media budget     | advertiser funds, negative     | campaign budget, positive             |
| Bill validated activity           | campaign budget, negative      | platform recognized revenue, positive |
| Fund distribution                 | platform revenue, negative     | global pool, positive                 |
| Finalize distribution             | global pool, negative          | participant payable buckets, positive |

Campaign budgets, advertiser available funds, event prize pools, the global distribution pool and platform retained revenue must remain distinct. A development funding transfer is not evidence of a real payment receipt.

## Integrity and concurrency

Displayed balances are derived views. `deriveAccountBalance` sums entries and rejects duplicate transaction IDs; it is not a mutable wallet balance. `assertSufficientBalances` guards protected account buckets against negative post-operation balances. Call it under the same database transaction and lock as journal insertion. A stale balance check outside that boundary is insufficient.

The database service must persist unique transaction IDs and idempotency keys; compare the incoming canonical business payload with the prior payload on replay; return the stored outcome on exact replay; and reject an altered payload with IDEMPOTENCY_CONFLICT. An idempotency key alone does not authorize changed amounts or recipients. Bind operation keys to the authenticated actor and scope.

Database transactions must cover all associated writes: campaign budget/spend recognition, validated activity state, RU/XP/Event Points and audit events. Distribution finalization atomically includes period state, snapshot, journal and RU consumption. An append-only database policy should prohibit arbitrary journal updates/deletes in production operational roles; schema/model immutability alone is not sufficient.

## Corrections

`reverseTransaction` creates a new balanced journal with exact negated postings and a reference to the original. It requires a reason and refuses repeated reversals or reversal-of-reversal shortcuts. Storage must enforce at most one full reversal per original journal. Partial refunds require explicitly modelled partial-correction operations and cumulative amount constraints; the full-reversal helper is not a partial refund engine.

Never delete financial history to resolve fraud. Corrections after revenue distribution require economic review and compensating entries, with holds where funds are unavailable. Payment and payout provider integrations must be reconciled before any live-money launch. No live financial-provider success is represented by these domain functions.

## Sponsored prize journals (Pass 02)

| Operation                | Debit bucket                                  | Credit bucket                                                                   |
| ------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------- |
| Reserve prize funding    | `advertiser:{sponsorId}` ADVERTISER_AVAILABLE | `event:{eventId}:prize` EVENT_PRIZE                                             |
| Settle the event         | its complete EVENT_PRIZE balance              | exact winner `user:{userId}` USER_PAYABLE allocations and unused sponsor refund |
| Cancel an eligible event | its complete EVENT_PRIZE balance              | original sponsor ADVERTISER_AVAILABLE                                           |

These operations call the existing `postLedger` inside the lifecycle/settlement serializable transaction; no mutable balance field exists. Funding grants no RU, XP or Event Points. Prize funding comes from already available sponsor funds, with development provider receipts isolated from staging and production. The existing USER_PAYABLE account identity is reused for both revenue distributions and event prizes, while the journals retain their distinct origins.

Migration `202609140005_events` adds exact account-owner identities, event-specific allowed journal kinds, counterparty checks and deferred reconciliation against the immutable settlement snapshot. A renamed operation cannot route prize funds into platform revenue or another event. Active obligations stay fully funded; settled/cancelled pools must be empty. The existing deferred balanced-journal and protected nonnegative-account constraints apply to advertiser available and prize accounts as well.

Event command keys retain actor, scope, kind and canonical payload hash in append-only EventOperation records. Finalization stores and compares the complete request payload. Serializable retries include the Prisma pg adapter's raw-query SQLSTATE serialization/deadlock path. See [EVENT_SETTLEMENT.md](EVENT_SETTLEMENT.md) for the independent approval and immutable final snapshot contract. Tests verify internal payable credits; no live external payout is claimed.

## Creator payout journals (Pass 05)

Migration `202611220009_pass05_platform_completeness` adds `PAYOUT_PENDING` and `PAYOUT_SETTLED` to `AccountKind` alongside the `PayoutRequest` workflow (`src/server/payouts.ts`). Every payout transition moves EUR minor units exclusively via balanced append-only journals inside serializable transactions:

| Operation              | Debit bucket                                 | Credit bucket                                    |
| ---------------------- | -------------------------------------------- | ------------------------------------------------ |
| Request payout (≥ €5)  | `user:{userId}` `USER_PAYABLE`               | `payout:{payoutId}:pending` `PAYOUT_PENDING`     |
| Settle approved payout | `payout:{payoutId}:pending` `PAYOUT_PENDING` | `payout:settled` `PAYOUT_SETTLED`                |
| Reject / refund payout | `payout:{payoutId}:pending` `PAYOUT_PENDING` | `user:{userId}` `USER_PAYABLE` (`PAYOUT_REFUND`) |

- `USER_PAYABLE`, `PAYOUT_PENDING`, and `PAYOUT_SETTLED` are guarded by `assertSufficientBalances` and the deferred PostgreSQL `ledger_nonnegative_at_commit` trigger.
- Requests enforce a minimum of €5.00 (`500n` minor units), verified email, no account hold/suspension, encrypted destination reference (`AES-256-GCM`), and dual independent `FinancialApproval` (`PAYOUT_OVERRIDE`) for payouts ≥ €100.00 or any payout outside development.
- Development mode settles payouts in the local ledger only (`isDemo: true`) and never initiates real bank transfers. Connecting live Stripe Connect / SEPA payout rails remains a production launch gate.

## Active campaign escrow top-ups (Pass 10)

`topUpCampaign` (`POST /api/campaigns/[id]/top-up`, `src/server/campaigns.ts`) lets authorized advertiser workspaces (`BILLING` permission) add media budget to `ACTIVE` or `PAUSED` campaigns before `endAt` without pausing or recreating the campaign:

| Operation              | Debit bucket                                  | Credit bucket                                                 |
| ---------------------- | --------------------------------------------- | ------------------------------------------------------------- |
| Active campaign top-up | `advertiser:{ownerId}` `ADVERTISER_AVAILABLE` | `campaign:{campaignId}` `CAMPAIGN_ESCROW` (`CAMPAIGN_TOP_UP`) |

- Uses balanced append-only `LedgerTransaction` / `LedgerEntry` rows inside a serializable transaction with strict actor-scoped idempotency (`campaign-topup:{ownerId}:{idempotencyKey}`).
- Expands `Campaign.budgetMinor` additively, recomputes `budgetThresholdsNotified` (`50% / 80% / 95%`), and writes an audited `CAMPAIGN_TOPPED_UP` entry.
- Mints strictly **0 RU** on top-up (consistent with the zero-RU-on-funding invariant). Development simulated funding (`source: "DEVELOPMENT"`) is strictly blocked outside development mode.
