-- Pass 18: Creator Partnership Availability Status (OPEN / LIMITED / BOOKED + optional YYYY-MM next slot)
-- Forward-only, non-destructive nullable JSONB column on User (zero economic or ledger mutation).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "partnershipAvailability" JSONB;
