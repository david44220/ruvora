export const pass20En = {
  // #1 Anti-ATO 60-Min Payout Cooldown
  p20PayoutCooldownTitle: "Anti-ATO payout cooldown active",
  p20PayoutCooldownBody:
    "For account protection, payouts are locked for 60 minutes after a password change, password reset, or MFA recovery. Remaining wait: {minutes} min.",
  p20PayoutCooldownUntil: "Unlocks at",

  // #2 MFA Recovery Codes Regeneration & Key Rotation
  p20RegenRecoveryTitle: "Regenerate recovery codes",
  p20RegenRecoveryIntro:
    "Confirm your password and a fresh 6-digit authenticator code to revoke unused recovery codes and generate 10 new single-use codes.",
  p20RegenRecoveryBtn: "Generate 10 new codes",
  p20RegenRecoveryDone: "10 fresh recovery codes generated. Store them offline immediately.",
  p20RecoveryDownloadTxt: "Download codes (.txt)",
  p20RecoveryCopyAll: "Copy codes",
  p20RecoveryCopied: "Recovery codes copied to clipboard",

  // #3 Public Verifiable Ledger Solvency Proof
  p20SolvencyProofBtn: "Solvency Proof (.JSON)",
  p20SolvencyProofVerified: "Global ledger solvency verified: SUM(entries) = 0 · 0 unbalanced",
  p20SolvencyProofInvalid: "Solvency invariant mismatch detected",
  p20VerifierKindSolvency: "Public Ledger Solvency Proof (ruvora.ledger_solvency_proof.v1)",

  // #5 Native Passkey Login & Admin MFA Countdown
  p20PasskeyLoginBtn: "Sign in with a Passkey",
  p20PasskeyLoginBusy: "Waiting for Passkey…",
  p20PasskeyLoginUnsupported: "This browser does not support WebAuthn Passkeys.",
  p20PasskeyLoginDivider: "or",
  p20AdminMfaCountdown: "MFA window active · {mmss}",
  p20AdminMfaExpiredBadge: "Fresh MFA step-up required",

  // #6 Public Operational Status Page (/status)
  p20StatusNavLabel: "System status",
  p20StatusEyebrow: "ZERO-PII OPERATIONAL TRANSPARENCY",
  p20StatusTitle: "Platform Status & Integrity",
  p20StatusSubtitle:
    "Live public health telemetry with zero personal data: PostgreSQL connectivity, forward-only migrations, zero-sum ledger invariant, and queue status.",
  p20StatusOperational: "All systems operational",
  p20StatusDegraded: "Degraded operational health",
  p20StatusDbLabel: "PostgreSQL Database",
  p20StatusDbConnected: "Connected",
  p20StatusMigrationsLabel: "SQL Migrations",
  p20StatusLedgerLabel: "Zero-Sum Ledger",
  p20StatusLedgerBalanced: "Balanced (SUM = 0)",
  p20StatusLedgerUnbalanced: "Unbalanced",
  p20StatusQueuesTitle: "Background Queues (Zero-PII Aggregates)",
  p20StatusMailQueue: "Encrypted Mail Outbox",
  p20StatusWebhookQueue: "Signed Webhook Inbox",
  p20StatusPending: "Pending",
  p20StatusFailed: "Failed / Retry",
  p20StatusDownloadJson: "Download Status Snapshot (.JSON)",
  p20StatusSolvencyLink: "Download Ledger Solvency Proof (.JSON)",
  p20StatusOpenVerifier: "Verify offline on /economy",

  // #7 Portable Ruvora Link Backup & Diff Restore
  p20BackupEyebrow: "PORTABLE CONFIGURATION BACKUP",
  p20BackupTitle: "Export & Restore Ruvora Link (.JSON)",
  p20BackupIntro:
    "Save your public profile links, socials, Spotlight, Rate Card, and partnership availability as a portable JSON file (zero secrets, zero private PII). Preview differences before applying.",
  p20BackupExportBtn: "Export Backup (.JSON)",
  p20BackupImportBtn: "Import Backup (.JSON)",
  p20BackupApplyBtn: "Apply to editor draft",
  p20BackupAppliedNotice: "Backup loaded into draft. Review and click Save to persist.",
  p20BackupDiffTitle: "Previewed differences before applying",
  p20BackupNoChanges: "Backup matches your current draft.",
  p20BackupInvalid:
    "Invalid profile backup file. Expected ruvora.profile_backup.v1 with HTTPS URLs.",

  // #8 Public /events Comparator
  p20EventCompareAdd: "Compare",
  p20EventCompareSelected: "Selected",
  p20EventCompareTitle: "Sponsored Events Comparator",
  p20EventCompareCopyLink: "Copy compare link",
  p20EventCompareLinkCopied: "Comparison URL copied",
  p20EventCompareExportCsv: "Export CSV",
  p20EventCompareClear: "Clear",
  p20EventCompareColPrize: "Reserved Prize Pool",
  p20EventCompareColParticipants: "Active Participants",
  p20EventCompareColTiers: "Prize Tiers (10,000 bps)",
  p20EventCompareColEnds: "Closes (UTC)",
  p20EventCompareColStatus: "Status",

  // #9 Offline Browser WebCrypto HMAC-SHA256 Webhook Sandbox
  p20HmacEyebrow: "OFFLINE BROWSER WEBCRYPTO SANDBOX",
  p20HmacTitle: "HMAC-SHA256 Webhook Tester & cURL Generator",
  p20HmacIntro:
    "Generate or verify Ruvora webhook signatures locally in your browser using WebCrypto. Your signing secret never leaves your device.",
  p20HmacProviderLabel: "Provider scope",
  p20HmacSecretLabel: "Signing secret (stays in browser)",
  p20HmacTimestampLabel: "Unix timestamp (seconds)",
  p20HmacPayloadLabel: "Raw JSON payload",
  p20HmacSignatureLabel: "x-ruvora-signature header (t=...,v1=...)",
  p20HmacSignBtn: "Sign locally (HMAC-SHA256)",
  p20HmacVerifyBtn: "Verify signature",
  p20HmacCopyCurlBtn: "Copy cURL",
  p20HmacCurlCopied: "Signed cURL command copied",
  p20HmacValidBadge: "Valid HMAC-SHA256 signature",
  p20HmacInvalidBadge: "Signature mismatch",
  p20HmacWindowOk: "Replay window OK (±300s · drift {sec}s)",
  p20HmacWindowExpired: "Outside ±300s anti-replay window (drift {sec}s)",

  // #10 Campaign Burn-Rate Guardrail
  p20BurnHealthy: "Escrow healthy · {pct}% used",
  p20BurnWarn80: "Budget guardrail · {pct}% consumed",
  p20BurnCrit95: "Critical escrow · {pct}% consumed",
  p20BurnDepleted: "Escrow depleted (100%)",
  p20BurnRunway: "Est. runway: {days}d ({date})",
  p20BurnQuickTopUp: "Top up",

  // #11 /app/security 4 URL-Synced Focus Tabs
  p20SecTabAll: "All panels",
  p20SecTabAuth: "Auth & MFA",
  p20SecTabSessions: "Sessions & Devices",
  p20SecTabPasskeys: "Passkeys & GDPR",
  p20SecTabAudit: "Activity & Diagnostics",

  // #12 SecurePasswordInput (Eye, CapsLock, Strength)
  p20PwdShow: "Show password",
  p20PwdHide: "Hide password",
  p20PwdCapsLock: "Caps Lock is on",
  p20PwdStrengthWeak: "Weak",
  p20PwdStrengthFair: "Fair",
  p20PwdStrengthGood: "Good",
  p20PwdStrengthStrong: "Strong",
  p20PwdRule12: "12+ chars",
  p20PwdRuleLower: "a-z",
  p20PwdRuleUpper: "A-Z",
  p20PwdRuleDigit: "0-9",
  p20PwdRuleSymbol: "Symbol",

  // #13 Admin Ops & Audit Focus Sub-Pills + Webhook Filter
  p20AdminOpsFocusAll: "All health panels",
  p20AdminOpsFocusSummary: "Health & Queues",
  p20AdminOpsFocusMail: "Mail Outbox",
  p20AdminOpsFocusWebhooks: "Webhooks",
  p20AdminOpsWebhookAll: "All failures",
  p20AdminOpsWebhookRetry: "Retrying (<5)",
  p20AdminOpsWebhookDead: "Dead-letter (5+)",
  p20AdminAuditFocusAll: "All risk panels",
  p20AdminAuditFocusLogs: "Audit Log",
  p20AdminAuditFocusHolds: "Account Holds",
  p20AdminAuditCatAll: "All categories",
  p20AdminAuditCatSecurity: "Security",
  p20AdminAuditCatFinance: "Finance",
  p20AdminAuditCatModeration: "Moderation",

  // #14 Activity 4-System Chromatic Filters & Print Polish
  p20ActivityFilterAll: "All systems",
  p20ActivityFilterMoney: "Money EUR",
  p20ActivityFilterRu: "Reward Units (RU)",
  p20ActivityFilterXp: "XP",
  p20ActivityFilterEvent: "Events",
  p20PrintReportBtn: "Print / PDF",

  // #15 PWA Offline Banner
  p20OfflineBannerTitle: "You are offline",
  p20OfflineBannerBody:
    "Server mutations and ledger writes are paused until connection resumes. Offline SHA-256 verification on /economy remains available.",
} as const;

export const pass20Fr: Record<keyof typeof pass20En, string> = {
  // #1 Anti-ATO 60-Min Payout Cooldown
  p20PayoutCooldownTitle: "Verrou anti-ATO actif sur les retraits",
  p20PayoutCooldownBody:
    "Par sécurité, les retraits sont verrouillés pendant 60 minutes après un changement ou une réinitialisation de mot de passe ou une récupération MFA. Temps restant : {minutes} min.",
  p20PayoutCooldownUntil: "Déblocage à",

  // #2 MFA Recovery Codes Regeneration & Key Rotation
  p20RegenRecoveryTitle: "Régénérer les codes de secours",
  p20RegenRecoveryIntro:
    "Confirmez votre mot de passe et un code TOTP à 6 chiffres non utilisé pour révoquer les anciens codes et en générer 10 nouveaux à usage unique.",
  p20RegenRecoveryBtn: "Générer 10 nouveaux codes",
  p20RegenRecoveryDone:
    "10 nouveaux codes de secours générés. Conservez-les hors-ligne immédiatement.",
  p20RecoveryDownloadTxt: "Télécharger (.txt)",
  p20RecoveryCopyAll: "Copier les codes",
  p20RecoveryCopied: "Codes de secours copiés dans le presse-papiers",

  // #3 Public Verifiable Ledger Solvency Proof
  p20SolvencyProofBtn: "Preuve de Solvabilité (.JSON)",
  p20SolvencyProofVerified: "Solvabilité globale vérifiée : SUM(écritures) = 0 · 0 déséquilibre",
  p20SolvencyProofInvalid: "Anomalie d'invariant de solvabilité détectée",
  p20VerifierKindSolvency: "Preuve Publique de Solvabilité (ruvora.ledger_solvency_proof.v1)",

  // #5 Native Passkey Login & Admin MFA Countdown
  p20PasskeyLoginBtn: "Se connecter avec une Passkey",
  p20PasskeyLoginBusy: "En attente de la Passkey…",
  p20PasskeyLoginUnsupported: "Ce navigateur ne prend pas en charge les Passkeys WebAuthn.",
  p20PasskeyLoginDivider: "ou",
  p20AdminMfaCountdown: "Fenêtre MFA active · {mmss}",
  p20AdminMfaExpiredBadge: "Re-vérification MFA requise",

  // #6 Public Operational Status Page (/status)
  p20StatusNavLabel: "Statut système",
  p20StatusEyebrow: "TRANSPARENCE OPÉRATIONNELLE ZÉRO-PII",
  p20StatusTitle: "Statut & Intégrité de la Plateforme",
  p20StatusSubtitle:
    "Télémétrie publique en direct sans aucune donnée personnelle : connectivité PostgreSQL, migrations forward-only, équilibre somme nulle du registre et état des files.",
  p20StatusOperational: "Tous les systèmes sont opérationnels",
  p20StatusDegraded: "Santé opérationnelle dégradée",
  p20StatusDbLabel: "Base PostgreSQL",
  p20StatusDbConnected: "Connectée",
  p20StatusMigrationsLabel: "Migrations SQL",
  p20StatusLedgerLabel: "Registre Somme Nulle",
  p20StatusLedgerBalanced: "Équilibré (SUM = 0)",
  p20StatusLedgerUnbalanced: "Déséquilibré",
  p20StatusQueuesTitle: "Files d'arrière-plan (Agrégats Zéro-PII)",
  p20StatusMailQueue: "Boîte d'envoi chiffrée",
  p20StatusWebhookQueue: "Inbox Webhooks signés",
  p20StatusPending: "En attente",
  p20StatusFailed: "Échecs / Retry",
  p20StatusDownloadJson: "Télécharger l'instantané (.JSON)",
  p20StatusSolvencyLink: "Télécharger la Preuve de Solvabilité (.JSON)",
  p20StatusOpenVerifier: "Vérifier hors-ligne sur /economy",

  // #7 Portable Ruvora Link Backup & Diff Restore
  p20BackupEyebrow: "SAUVEGARDE PORTABLE DE CONFIGURATION",
  p20BackupTitle: "Exporter & Restaurer mon Ruvora Link (.JSON)",
  p20BackupIntro:
    "Sauvegardez vos liens publics, réseaux, Spotlight, grille tarifaire et disponibilité en JSON portable (zéro secret, zéro PII). Prévisualisez les écarts avant d'appliquer.",
  p20BackupExportBtn: "Exporter la sauvegarde (.JSON)",
  p20BackupImportBtn: "Importer une sauvegarde (.JSON)",
  p20BackupApplyBtn: "Appliquer dans le brouillon",
  p20BackupAppliedNotice: "Sauvegarde chargée dans le brouillon. Vérifiez puis enregistrez.",
  p20BackupDiffTitle: "Aperçu des différences avant application",
  p20BackupNoChanges: "La sauvegarde est identique à votre brouillon actuel.",
  p20BackupInvalid: "Fichier invalide. Format ruvora.profile_backup.v1 avec URLs HTTPS requis.",

  // #8 Public /events Comparator
  p20EventCompareAdd: "Comparer",
  p20EventCompareSelected: "Sélectionné",
  p20EventCompareTitle: "Comparateur d'Événements Sponsorisés",
  p20EventCompareCopyLink: "Copier le lien",
  p20EventCompareLinkCopied: "Lien de comparaison copié",
  p20EventCompareExportCsv: "Exporter CSV",
  p20EventCompareClear: "Effacer",
  p20EventCompareColPrize: "Cagnotte réservée",
  p20EventCompareColParticipants: "Participants actifs",
  p20EventCompareColTiers: "Paliers (10 000 bps)",
  p20EventCompareColEnds: "Clôture (UTC)",
  p20EventCompareColStatus: "Statut",

  // #9 Offline Browser WebCrypto HMAC-SHA256 Webhook Sandbox
  p20HmacEyebrow: "BAC À SABLE WEBCRYPTO HORS-LIGNE",
  p20HmacTitle: "Testeur Webhook HMAC-SHA256 & Générateur cURL",
  p20HmacIntro:
    "Générez ou vérifiez des signatures webhook Ruvora localement via WebCrypto. Votre clé secrète ne quitte jamais votre navigateur.",
  p20HmacProviderLabel: "Portée fournisseur",
  p20HmacSecretLabel: "Clé secrète (reste dans le navigateur)",
  p20HmacTimestampLabel: "Timestamp Unix (secondes)",
  p20HmacPayloadLabel: "Payload JSON brut",
  p20HmacSignatureLabel: "En-tête x-ruvora-signature (t=...,v1=...)",
  p20HmacSignBtn: "Signer localement (HMAC-SHA256)",
  p20HmacVerifyBtn: "Vérifier la signature",
  p20HmacCopyCurlBtn: "Copier cURL",
  p20HmacCurlCopied: "Commande cURL signée copiée",
  p20HmacValidBadge: "Signature HMAC-SHA256 valide",
  p20HmacInvalidBadge: "Signature non conforme",
  p20HmacWindowOk: "Fenêtre anti-replay OK (±300 s · écart {sec} s)",
  p20HmacWindowExpired: "Hors fenêtre anti-replay ±300 s (écart {sec} s)",

  // #10 Campaign Burn-Rate Guardrail
  p20BurnHealthy: "Séquestre sain · {pct} % consommé",
  p20BurnWarn80: "Alerte budget · {pct} % consommé",
  p20BurnCrit95: "Séquestre critique · {pct} % consommé",
  p20BurnDepleted: "Séquestre épuisé (100 %)",
  p20BurnRunway: "Autonomie est. : {days} j ({date})",
  p20BurnQuickTopUp: "Recharger",

  // #11 /app/security 4 URL-Synced Focus Tabs
  p20SecTabAll: "Tous les panneaux",
  p20SecTabAuth: "Authentification & MFA",
  p20SecTabSessions: "Sessions & Appareils",
  p20SecTabPasskeys: "Passkeys & RGPD",
  p20SecTabAudit: "Journal & Diagnostics",

  // #12 SecurePasswordInput (Eye, CapsLock, Strength)
  p20PwdShow: "Afficher le mot de passe",
  p20PwdHide: "Masquer le mot de passe",
  p20PwdCapsLock: "Verr Maj activée",
  p20PwdStrengthWeak: "Faible",
  p20PwdStrengthFair: "Moyen",
  p20PwdStrengthGood: "Bon",
  p20PwdStrengthStrong: "Fort",
  p20PwdRule12: "12+ car.",
  p20PwdRuleLower: "a-z",
  p20PwdRuleUpper: "A-Z",
  p20PwdRuleDigit: "0-9",
  p20PwdRuleSymbol: "Symbole",

  // #13 Admin Ops & Audit Focus Sub-Pills + Webhook Filter
  p20AdminOpsFocusAll: "Toute la santé",
  p20AdminOpsFocusSummary: "Santé & Files",
  p20AdminOpsFocusMail: "Boîte d'envoi",
  p20AdminOpsFocusWebhooks: "Webhooks",
  p20AdminOpsWebhookAll: "Tous les échecs",
  p20AdminOpsWebhookRetry: "En reprise (<5)",
  p20AdminOpsWebhookDead: "Dead-letter (5+)",
  p20AdminAuditFocusAll: "Tout le risque",
  p20AdminAuditFocusLogs: "Journal d'audit",
  p20AdminAuditFocusHolds: "Suspensions & Holds",
  p20AdminAuditCatAll: "Toutes catégories",
  p20AdminAuditCatSecurity: "Sécurité",
  p20AdminAuditCatFinance: "Finance",
  p20AdminAuditCatModeration: "Modération",

  // #14 Activity 4-System Chromatic Filters & Print Polish
  p20ActivityFilterAll: "Tous les systèmes",
  p20ActivityFilterMoney: "Argent EUR",
  p20ActivityFilterRu: "Reward Units (RU)",
  p20ActivityFilterXp: "XP",
  p20ActivityFilterEvent: "Événements",
  p20PrintReportBtn: "Imprimer / PDF",

  // #15 PWA Offline Banner
  p20OfflineBannerTitle: "Vous êtes hors-ligne",
  p20OfflineBannerBody:
    "Les écritures serveur et registre sont suspendues jusqu'au retour du réseau. Le vérificateur SHA-256 sur /economy reste utilisable hors-ligne.",
};
