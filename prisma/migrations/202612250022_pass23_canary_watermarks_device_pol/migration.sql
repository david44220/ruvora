-- Pass 23: Indistinguishable Canary Honeytokens, Forensic Export Watermarks (FWM-...),
-- Admin IP/CIDR Allowlist, New-Device Step-Up Challenges (TrustedDevice + OTP),
-- and Safe-GET "Not Me" Emergency Action Tokens.

-- AlterTable: User
ALTER TABLE "User"
  ADD COLUMN "requireNewDeviceStepUp" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "adminAllowedCidrs" JSONB;

-- AlterTable: WatchOnlyViewKey (Canary Honeytoken columns)
ALTER TABLE "WatchOnlyViewKey"
  ADD COLUMN "isCanary" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "canaryAutoFreeze" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "canaryTrippedCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastTrippedAt" TIMESTAMP(3),
  ADD CONSTRAINT "WatchOnlyViewKey_canaryTrippedCount_check"
    CHECK ("canaryTrippedCount" >= 0);

-- CreateTable: ForensicExportWatermark
CREATE TABLE "ForensicExportWatermark" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "exportKind" TEXT NOT NULL,
  "artifactSha256" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ForensicExportWatermark_pkey" PRIMARY KEY ("id")
);

-- CreateTable: TrustedDevice
CREATE TABLE "TrustedDevice" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "deviceFingerprint" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TrustedDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable: DeviceStepUpChallenge
CREATE TABLE "DeviceStepUpChallenge" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "deviceFingerprint" TEXT NOT NULL,
  "deviceLabel" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DeviceStepUpChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DeviceStepUpChallenge_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "DeviceStepUpChallenge_maxAttempts_check" CHECK ("maxAttempts" >= 1 AND "maxAttempts" <= 10)
);

-- CreateTable: EmergencyActionToken
CREATE TABLE "EmergencyActionToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "triggerEvent" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EmergencyActionToken_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "ForensicExportWatermark_code_key" ON "ForensicExportWatermark"("code");
CREATE INDEX "ForensicExportWatermark_userId_createdAt_idx" ON "ForensicExportWatermark"("userId", "createdAt");
CREATE INDEX "ForensicExportWatermark_exportKind_createdAt_idx" ON "ForensicExportWatermark"("exportKind", "createdAt");

CREATE UNIQUE INDEX "TrustedDevice_userId_deviceFingerprint_key" ON "TrustedDevice"("userId", "deviceFingerprint");
CREATE INDEX "TrustedDevice_userId_revokedAt_idx" ON "TrustedDevice"("userId", "revokedAt");

CREATE UNIQUE INDEX "DeviceStepUpChallenge_tokenHash_key" ON "DeviceStepUpChallenge"("tokenHash");
CREATE INDEX "DeviceStepUpChallenge_userId_createdAt_idx" ON "DeviceStepUpChallenge"("userId", "createdAt");
CREATE INDEX "DeviceStepUpChallenge_expiresAt_idx" ON "DeviceStepUpChallenge"("expiresAt");

CREATE UNIQUE INDEX "EmergencyActionToken_tokenHash_key" ON "EmergencyActionToken"("tokenHash");
CREATE INDEX "EmergencyActionToken_userId_createdAt_idx" ON "EmergencyActionToken"("userId", "createdAt");
CREATE INDEX "EmergencyActionToken_expiresAt_idx" ON "EmergencyActionToken"("expiresAt");

-- Foreign Keys
ALTER TABLE "ForensicExportWatermark"
  ADD CONSTRAINT "ForensicExportWatermark_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrustedDevice"
  ADD CONSTRAINT "TrustedDevice_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DeviceStepUpChallenge"
  ADD CONSTRAINT "DeviceStepUpChallenge_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmergencyActionToken"
  ADD CONSTRAINT "EmergencyActionToken_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
