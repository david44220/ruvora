-- Pass 15: Saved Opportunity Filters & In-App Alerts (0 EUR / 0 RU, GDPR Art. 17/20 covered)

CREATE TABLE "SavedOpportunityFilter" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "query" TEXT NOT NULL DEFAULT '',
  "objective" TEXT NOT NULL DEFAULT '',
  "deliveryMode" TEXT NOT NULL DEFAULT '',
  "category" TEXT NOT NULL DEFAULT '',
  "notifyInApp" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SavedOpportunityFilter_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SavedOpportunityFilter_name_len" CHECK (char_length(trim("name")) BETWEEN 1 AND 60),
  CONSTRAINT "SavedOpportunityFilter_objective_valid" CHECK (
    "objective" IN ('', 'CLICK', 'QUALIFIED_VIEW', 'CONVERSION', 'SPONSORED_MISSION')
  ),
  CONSTRAINT "SavedOpportunityFilter_deliveryMode_valid" CHECK (
    "deliveryMode" IN ('', 'OPEN', 'INVITE_ONLY', 'UGC_BRIEF')
  ),
  CONSTRAINT "SavedOpportunityFilter_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SavedOpportunityFilter_userId_createdAt_idx"
  ON "SavedOpportunityFilter"("userId", "createdAt");

CREATE INDEX "SavedOpportunityFilter_notifyInApp_idx"
  ON "SavedOpportunityFilter"("notifyInApp");
