-- Pass 26: Concurrent IP-Jump zero-plaintext session fingerprint, SavedCampaign private notes,
-- and Zero-Upload Cryptographic Document Anchors (0 EUR / 0 RU, forward-only).

ALTER TABLE "Session"
  ADD COLUMN "lastIpHash" TEXT,
  ADD COLUMN "lastIpSeenAt" TIMESTAMP(3);

ALTER TABLE "SavedCampaign"
  ADD COLUMN "privateNote" TEXT NOT NULL DEFAULT '';

CREATE TABLE "DocumentAnchor" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'CONTRACT',
  "fileName" TEXT NOT NULL,
  "fileSizeBytes" BIGINT NOT NULL DEFAULT 0,
  "sha256Hex" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DocumentAnchor_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DocumentAnchor_sha256Hex_len_check" CHECK (char_length("sha256Hex") = 64),
  CONSTRAINT "DocumentAnchor_fileSizeBytes_nonneg_check" CHECK ("fileSizeBytes" >= 0)
);

CREATE UNIQUE INDEX "DocumentAnchor_userId_sha256Hex_key" ON "DocumentAnchor"("userId", "sha256Hex");
CREATE INDEX "DocumentAnchor_userId_createdAt_idx" ON "DocumentAnchor"("userId", "createdAt");

ALTER TABLE "DocumentAnchor"
  ADD CONSTRAINT "DocumentAnchor_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
