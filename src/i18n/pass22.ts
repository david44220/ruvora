export const pass22En = {
  // Notifications
  p22NotifGuardRelaxationScheduled:
    "Withdrawal Guard relaxation scheduled (24h security cooldown active)",

  // #1 Personal Anti-Phishing Phrase
  p22AntiPhishingTitle: "Personal Anti-Phishing Phrase",
  p22AntiPhishingDesc:
    "Set a secret phrase encrypted with AES-256-GCM (ap1:). Ruvora automatically embeds it inside every security email so you can spot spoofed messages immediately.",
  p22AntiPhishingStatusSet: "Active",
  p22AntiPhishingStatusUnset: "Not configured",
  p22AntiPhishingPreviewLabel: "Masked preview",
  p22AntiPhishingPhraseLabel: "Your secret anti-phishing phrase (4–48 chars)",
  p22AntiPhishingPhrasePlaceholder: "e.g. Obsidian Comet 2026",
  p22AntiPhishingPasswordLabel: "Current password to confirm",
  p22AntiPhishingSave: "Save anti-phishing phrase",
  p22AntiPhishingClear: "Remove phrase",
  p22AntiPhishingSavedMsg: "Anti-phishing phrase saved and encrypted (ap1:).",
  p22AntiPhishingClearedMsg: "Anti-phishing phrase removed.",

  // #3 Session Concurrency Cap & Strict User-Agent Binding
  p22SessionPolicyTitle: "Session Concurrency & Strict Browser Binding",
  p22SessionPolicyDesc:
    "Cap simultaneous active sessions (1–10 with automatic FIFO eviction) and optionally bind sessions to your browser User-Agent fingerprint (fail-closed revocation on mismatch).",
  p22SessionMaxLabel: "Maximum simultaneous sessions",
  p22SessionUnlimited: "Unlimited (default)",
  p22SessionMaxOption: "sessions max (FIFO eviction)",
  p22SessionStrictUaLabel: "Strict User-Agent binding (revoke session immediately on mismatch)",
  p22SessionPolicySave: "Apply session policy",
  p22SessionPolicySavedMsg: "Session policy updated.",
  p22SessionPolicyEvictedMsg: "older session(s) evicted immediately.",
  p22PasswordHistoryNote:
    "5-password HMAC-SHA256 history enforced: your last 5 passwords cannot be reused during password change or reset (zero plaintext stored).",

  // #2 Personal Withdrawal Guard + 24h Banking Ratchet & #5 Saved Destinations
  p22GuardTitle: "Personal Withdrawal Guard & 24h Banking Ratchet",
  p22GuardDesc:
    "Tightening rules apply immediately. Relaxing any restriction (unpausing, raising a daily cap, disabling allowlist-only, or shrinking a UTC block window) enters a mandatory 24-hour security cooldown.",
  p22GuardPausedLabel: "Voluntary withdrawal pause (blocks all new payout requests)",
  p22GuardAllowlistOnlyLabel: "Allowlist-only mode (only saved destinations past 24h quarantine)",
  p22GuardDailyLimitLabel: "Daily payout limit in EUR (leave blank for no personal cap)",
  p22GuardDailyLimitPlaceholder: "e.g. 250.00",
  p22GuardBlockStartLabel: "Blocked UTC start hour (0–23, optional)",
  p22GuardBlockEndLabel: "Blocked UTC end hour (0–23, supports overnight wrap)",
  p22GuardSave: "Save withdrawal guard",
  p22GuardTightenedMsg: "Withdrawal guard tightened immediately.",
  p22GuardRelaxationQueuedMsg:
    "Relaxation queued with a mandatory 24-hour banking ratchet cooldown.",
  p22GuardPendingBannerTitle: "Pending 24h Ratchet Relaxation",
  p22GuardPendingBannerDesc: "Scheduled to take effect automatically on",
  p22GuardCancelRelaxation: "Cancel pending relaxation",
  p22GuardRelaxationCancelledMsg: "Pending guard relaxation cancelled.",
  p22GuardStatusProtected: "Guard active",
  p22GuardStatusPaused: "Withdrawals paused",
  p22GuardStatusStandard: "Standard",

  p22DestTitle: "Saved Payout Destinations (24h Quarantine)",
  p22DestDesc:
    "Pre-register trusted IBAN or payout accounts encrypted with AES-256-GCM. Newly added destinations remain quarantined for 24 hours before they can be used.",
  p22DestLabelInput: "Destination label",
  p22DestLabelPlaceholder: "e.g. Main French IBAN",
  p22DestAccountInput: "IBAN / payout account",
  p22DestAccountPlaceholder: "FR76 3000 6000 0112 3456 7890 189",
  p22DestAddBtn: "Register destination (24h quarantine)",
  p22DestAddedMsg: "Destination encrypted and placed in 24-hour quarantine.",
  p22DestRevokeBtn: "Revoke",
  p22DestRevokedMsg: "Destination revoked.",
  p22DestStatusActive: "Active",
  p22DestStatusQuarantined: "Quarantined until",
  p22DestEmpty: "No saved payout destinations yet.",

  // #6 RFC-6962 Chained Ledger Merkle Checkpoints & O(log N) Proofs
  p22MerkleTitle: "RFC-6962 Chained Ledger Merkle Checkpoint",
  p22MerkleDesc:
    "Every append-only ledger entry is hashed into a tamper-evident RFC-6962 SHA-256 Merkle tree chained to the previous root and signed with Ed25519.",
  p22MerkleSeqLabel: "Checkpoint #",
  p22MerkleEntriesLabel: "Anchored entries",
  p22MerkleRootLabel: "Merkle Root (SHA-256)",
  p22MerklePrevRootLabel: "Previous Chained Root",
  p22MerkleGenesis: "Genesis checkpoint",
  p22MerkleDownloadBtn: "Download signed checkpoint (.json)",
  p22MerkleVerifyLink: "Verify on /verify-receipt",
  p22MerkleProofBtn: "Merkle Proof",
  p22MerkleProofVerifyOk: "RFC-6962 O(log N) Merkle inclusion proof mathematically verified!",
  p22MerkleProofVerifyFail: "Merkle inclusion proof mismatch — leaf or sibling path was tampered.",
  p22MerkleProofStepsLabel: "Inclusion path steps",
  p22MerkleProofLeafIdxLabel: "Leaf index",

  // #7 Watch-Only Cryptographic View Keys & Public /audit-view Portal
  p22ViewKeysTitle: "Watch-Only Cryptographic View Keys (Zero-PII)",
  p22ViewKeysDesc:
    "Issue read-only bearer tokens (ruv_vk_...) stored strictly as SHA-256 hashes. Share them with accountants, brands, or auditors via /audit-view without exposing your email, IBAN, or login.",
  p22ViewKeysLabelInput: "Auditor / key label",
  p22ViewKeysLabelPlaceholder: "e.g. Q4 Accountant Audit",
  p22ViewKeysTtlLabel: "Expiration TTL",
  p22ViewKeysTtl7: "7 days",
  p22ViewKeysTtl30: "30 days",
  p22ViewKeysTtl90: "90 days",
  p22ViewKeysCreateBtn: "Generate watch-only view key",
  p22ViewKeysCreatedBanner:
    "Copy this watch-only view key now — it is shown only once and stored strictly as a SHA-256 digest:",
  p22ViewKeysCopyBtn: "Copy key",
  p22ViewKeysCopied: "Copied!",
  p22ViewKeysRevokeBtn: "Revoke",
  p22ViewKeysEmpty: "No watch-only view keys created yet.",
  p22ViewKeysOpenPortal: "Open public /audit-view portal",
  p22ViewKeysStatusActive: "Active",
  p22ViewKeysStatusRevoked: "Revoked",
  p22ViewKeysStatusExpired: "Expired",

  p22AuditViewEyebrow: "ZERO-PII STATELESS AUDITOR PORTAL",
  p22AuditViewTitle: "Watch-Only Portfolio Audit",
  p22AuditViewSubtitle:
    "Inspect a Ruvora creator or advertiser account's exact EUR ledger balance, Reward Units, XP, Event Points, and Ed25519 signature using a watch-only view key — zero cookies, zero email, zero PII.",
  p22AuditViewInputLabel: "Watch-Only View Key (transmitted via Authorization: Bearer header only)",
  p22AuditViewInputPlaceholder: "ruv_vk_...",
  p22AuditViewSubmitBtn: "Verify & Inspect Portfolio",
  p22AuditViewLoading: "Verifying cryptographic proof...",
  p22AuditViewZeroPiiBadge: "Zero-PII Verified · Stateless Bearer",
  p22AuditViewPseudonym: "Account Pseudonym",
  p22AuditViewBalanceEur: "Ledger-Derived Balance (EUR)",
  p22AuditViewRu: "Validated Reward Units",
  p22AuditViewXp: "XP (Non-Monetary)",
  p22AuditViewEp: "Event Points",
  p22AuditViewRecentEntries: "Recent Ledger Entries (Zero-PII)",
  p22AuditViewDownloadBtn: "Download Signed Snapshot (.json)",
  p22AuditViewVerifyWebCryptoBtn: "Verify Ed25519 + SHA-256 in Browser",
  p22AuditViewVerifiedBanner:
    "Ed25519 signature & canonical SHA-256 verified offline in WebCrypto!",
  p22AuditViewCurlTitle: "CLI / Accountant API Usage",
  p22AuditViewQueryWarning:
    "For security, query-string tokens (?key=...) are rejected fail-closed with HTTP 400.",

  // #8 Interactive Zero-Trust & Transparency Guide (/guide)
  p22GuideEyebrow: "TRANSPARENCY & ZERO-TRUST ARCHITECTURE",
  p22GuideTitle: "How Ruvora Protects Every Cent, Unit & Session",
  p22GuideSubtitle:
    "An interactive visual blueprint of our 4 strictly separated value systems, immutable double-entry ledger, RFC-6962 Merkle proofs, and zero-trust account defenses.",
  p22GuideNavLabel: "Architecture Guide",
  p22GuideSec1Title: "1. Four Strictly Separated Value Systems",
  p22GuideSec1Desc:
    "Money (EUR), Reward Units (RU), Experience (XP), and Event Points never mix implicitly. Every monetary movement is an exact integer-cents zero-sum journal entry.",
  p22GuideSec2Title: "2. Cryptographic Verification Pipeline",
  p22GuideSec2Desc:
    "From immutable PostgreSQL SERIALIZABLE transactions to RFC-6962 Merkle roots and offline Ed25519 WebCrypto verification in your browser — trust is mathematically provable.",
  p22GuideSec3Title: "3. Bank-Grade Anti-ATO & Withdrawal Defenses",
  p22GuideSec3Desc:
    "Passkeys, TOTP MFA, 5-password HMAC history, AES-256-GCM anti-phishing phrases, strict User-Agent session binding, 24h withdrawal guard ratchet, and global emergency circuit breaker.",
  p22GuideSec4Title: "4. Campaign Escrow Lifecycle & 4-Eyes Governance",
  p22GuideSec4Desc:
    "Advertiser funds are locked in segregated campaign escrow before a single Reward Unit is minted. Finalized history is never silently rewritten.",
  p22GuideCtaVerify: "Open /verify-receipt Verifier",
  p22GuideCtaAudit: "Open /audit-view Portal",
  p22GuideCtaEconomy: "Inspect Live /economy Metrics",
  p22GuideCtaStatus: "Check /status Solvency",

  // #9 Dedicated /verify-receipt Page + Drag & Drop + Permalinks
  p22VerifyPageEyebrow: "100% OFFLINE CRYPTOGRAPHIC RECEIPT VERIFIER",
  p22VerifyPageTitle: "Verify Any Ruvora Receipt, Proof or Checkpoint",
  p22VerifyPageSubtitle:
    "Drop any signed JSON export (Ledger Receipt, Merkle Checkpoint, O(log N) Merkle Inclusion Proof, Solvency Proof, Balance Attestation, View Key Portfolio, GDPR Export, Governance Changelog, Event Settlement, or System Status). Verification runs strictly offline in your browser via WebCrypto.",
  p22VerifyDropTitle: "Drag & drop a signed .json file here, or click to select",
  p22VerifyDropHint: "Supports all 16 Ruvora cryptographic schemas · Never uploaded to any server",
  p22VerifyPermalinkBtn: "Copy 1-click verification permalink",
  p22VerifyPermalinkCopied: "Permalink copied (hash-fragment only, zero server logs)!",
  p22VerifyPermalinkHintBanner:
    "Fragment permalink detected — drop or paste the matching JSON artifact below to confirm digest & Ed25519 key match:",
  p22VerifyPermalinkMatch: "Matches permalink SHA-256 digest & Ed25519 key ID!",
  p22VerifyPermalinkMismatch:
    "Warning: this JSON does NOT match the permalink's expected SHA-256 or key ID.",
  p22VerifyNavLabel: "Verify Receipt",

  // #10 High-Res Vector .SVG Chart Export & Indicative Multi-Currency Display
  p22ExportSvgBtn: "Export .SVG Chart",
  p22CurrencyLabel: "Indicative display currency",
  p22CurrencyDisclaimer:
    "Presentation-only indicative conversion (fixed reference rates). Canonical ledger accounting is 100% exact EUR cents.",

  // #11 Top Reading Progress Bar
  p22ReadingProgressLabel: "Page reading progress",

  // #12 Accessibility Controls (WCAG AAA High-Contrast & +12% Large Font)
  p22A11yContrastBtn: "High Contrast AAA",
  p22A11yFontScaleBtn: "Text +12%",
  p22A11yContrastOn: "WCAG AAA high-contrast enabled",
  p22A11yContrastOff: "Standard contrast",
  p22A11yFontLargeOn: "Large +12% typography enabled",
  p22A11yFontLargeOff: "Standard typography",

  // #13 4-Cell Cockpit Account Health Strip
  p22HealthStripTitle: "Account Health Strip",
  p22HealthCellSecurity: "Security Posture",
  p22HealthCellLink: "Ruvora Link Health",
  p22HealthCellGuard: "Withdrawal Guard",
  p22HealthCellLedger: "Ledger Integrity",
  p22HealthLedgerBalanced: "SUM = 0 Verified",
  p22HealthLedgerAlert: "Audit Check Required",

  // #14 Live 3-in-1 Creative Visualizer in Promotion Studio
  p22VisualizerTitle: "Live 3-in-1 Creative Visualizer",
  p22VisualizerSubtitle:
    "Real-time synchronized preview across Story 9:16, Square Post 1:1, and Social OG 16:9 responding to your active offer and script angle.",
  p22VisualizerStoryLabel: "Story · 9:16",
  p22VisualizerPostLabel: "Square Post · 1:1",
  p22VisualizerOgLabel: "Social OG · 16:9",
  p22VisualizerOpenCard: "Open SVG/PNG",

  // #15 Cmd+K V7, Shortcuts G+G / G+A & Archival @media print
  p22CmdGuide: "Architecture & Zero-Trust Guide (/guide)",
  p22CmdAuditView: "Watch-Only Auditor Portal (/audit-view)",
  p22CmdVerifyReceipt: "Cryptographic Receipt Verifier (/verify-receipt)",
  p22CmdToggleContrast: "Toggle WCAG AAA High-Contrast Mode",
  p22CmdToggleFontScale: "Toggle Large Typography (+12%)",
  p22ShortcutGuide: "Open Architecture & Zero-Trust Guide",
  p22ShortcutAuditView: "Open Watch-Only Auditor Portal",
  p22PrintHeaderTitle: "RUVORA ARCHIVAL VERIFICATION RECORD",
  p22PrintGeneratedAt: "Printed UTC",
  p22PrintVerifyAt: "Verify authenticity offline at /verify-receipt",
  p22PrintKeyIdLabel: "Ed25519 Key ID",
  p22PrintDigestLabel: "Canonical SHA-256",
  p22NavAuditView: "Audit View",
} as const;

export const pass22Fr: Record<keyof typeof pass22En, string> = {
  // Notifications
  p22NotifGuardRelaxationScheduled:
    "Assouplissement du Garde-Fou de Retrait programmé (délai de sécurité de 24h actif)",

  // #1 Personal Anti-Phishing Phrase
  p22AntiPhishingTitle: "Phrase Anti-Phishing personnelle",
  p22AntiPhishingDesc:
    "Définissez une phrase secrète chiffrée en AES-256-GCM (ap1:). Ruvora l’insère automatiquement dans chaque e-mail de sécurité afin d’identifier instantanément toute usurpation.",
  p22AntiPhishingStatusSet: "Active",
  p22AntiPhishingStatusUnset: "Non configurée",
  p22AntiPhishingPreviewLabel: "Aperçu masqué",
  p22AntiPhishingPhraseLabel: "Votre phrase secrète anti-phishing (4 à 48 caractères)",
  p22AntiPhishingPhrasePlaceholder: "ex. Comète Obsidienne 2026",
  p22AntiPhishingPasswordLabel: "Mot de passe actuel pour confirmer",
  p22AntiPhishingSave: "Enregistrer la phrase anti-phishing",
  p22AntiPhishingClear: "Supprimer la phrase",
  p22AntiPhishingSavedMsg: "Phrase anti-phishing enregistrée et chiffrée (ap1:).",
  p22AntiPhishingClearedMsg: "Phrase anti-phishing supprimée.",

  // #3 Session Concurrency Cap & Strict User-Agent Binding
  p22SessionPolicyTitle: "Sessions simultanées & Liaison stricte navigateur",
  p22SessionPolicyDesc:
    "Limitez le nombre de sessions simultanées (1 à 10 avec éviction FIFO automatique) et liez vos sessions à l’empreinte User-Agent de votre navigateur (révocation fail-closed en cas d’écart).",
  p22SessionMaxLabel: "Maximum de sessions simultanées",
  p22SessionUnlimited: "Illimité (par défaut)",
  p22SessionMaxOption: "sessions max (éviction FIFO)",
  p22SessionStrictUaLabel:
    "Liaison stricte User-Agent (révoque immédiatement la session en cas de changement)",
  p22SessionPolicySave: "Appliquer la politique de sessions",
  p22SessionPolicySavedMsg: "Politique de sessions mise à jour.",
  p22SessionPolicyEvictedMsg: "ancienne(s) session(s) révoquée(s) immédiatement.",
  p22PasswordHistoryNote:
    "Historique HMAC-SHA256 sur 5 mots de passe actif : vos 5 derniers mots de passe ne peuvent pas être réutilisés lors d’un changement ou d’une réinitialisation (zéro mot de passe en clair stocké).",

  // #2 Personal Withdrawal Guard + 24h Banking Ratchet & #5 Saved Destinations
  p22GuardTitle: "Garde-Fou de Retrait & Verrou Bancaire 24h",
  p22GuardDesc:
    "Tout durcissement s’applique immédiatement. Tout assouplissement (levée de pause, hausse de plafond, retrait de la liste blanche ou réduction de fenêtre UTC) déclenche un délai obligatoire de 24 heures.",
  p22GuardPausedLabel: "Pause volontaire des retraits (bloque toute nouvelle demande)",
  p22GuardAllowlistOnlyLabel:
    "Mode liste blanche uniquement (destinations enregistrées hors quarantaine 24h)",
  p22GuardDailyLimitLabel: "Plafond journalier en EUR (laisser vide pour aucun plafond personnel)",
  p22GuardDailyLimitPlaceholder: "ex. 250,00",
  p22GuardBlockStartLabel: "Heure UTC de début de blocage (0–23, optionnel)",
  p22GuardBlockEndLabel: "Heure UTC de fin de blocage (0–23, passage minuit géré)",
  p22GuardSave: "Enregistrer le garde-fou",
  p22GuardTightenedMsg: "Garde-fou de retrait durci immédiatement.",
  p22GuardRelaxationQueuedMsg:
    "Assouplissement mis en attente avec délai de sécurité obligatoire de 24 heures.",
  p22GuardPendingBannerTitle: "Assouplissement en attente (Verrou 24h)",
  p22GuardPendingBannerDesc: "Activation automatique prévue le",
  p22GuardCancelRelaxation: "Annuler l’assouplissement en attente",
  p22GuardRelaxationCancelledMsg: "Assouplissement en attente annulé.",
  p22GuardStatusProtected: "Garde-fou actif",
  p22GuardStatusPaused: "Retraits en pause",
  p22GuardStatusStandard: "Standard",

  p22DestTitle: "Destinations de retrait enregistrées (Quarantaine 24h)",
  p22DestDesc:
    "Enregistrez vos IBAN ou comptes de retrait chiffrés en AES-256-GCM. Chaque nouvelle destination reste en quarantaine de sécurité 24 heures avant utilisation.",
  p22DestLabelInput: "Libellé de la destination",
  p22DestLabelPlaceholder: "ex. IBAN Principal France",
  p22DestAccountInput: "IBAN / compte de retrait",
  p22DestAccountPlaceholder: "FR76 3000 6000 0112 3456 7890 189",
  p22DestAddBtn: "Enregistrer la destination (quarantaine 24h)",
  p22DestAddedMsg: "Destination chiffrée et placée en quarantaine de 24 heures.",
  p22DestRevokeBtn: "Révoquer",
  p22DestRevokedMsg: "Destination révoquée.",
  p22DestStatusActive: "Active",
  p22DestStatusQuarantined: "En quarantaine jusqu’au",
  p22DestEmpty: "Aucune destination enregistrée pour le moment.",

  // #6 RFC-6962 Chained Ledger Merkle Checkpoints & O(log N) Proofs
  p22MerkleTitle: "Checkpoint Merkle RFC-6962 Chaîné du Ledger",
  p22MerkleDesc:
    "Chaque écriture immuable du ledger est ancrée dans un arbre de Merkle RFC-6962 SHA-256 chaîné à la racine précédente et signé en Ed25519.",
  p22MerkleSeqLabel: "Checkpoint n°",
  p22MerkleEntriesLabel: "Écritures ancrées",
  p22MerkleRootLabel: "Racine Merkle (SHA-256)",
  p22MerklePrevRootLabel: "Racine précédente chaînée",
  p22MerkleGenesis: "Checkpoint initial (Genèse)",
  p22MerkleDownloadBtn: "Télécharger le checkpoint signé (.json)",
  p22MerkleVerifyLink: "Vérifier sur /verify-receipt",
  p22MerkleProofBtn: "Preuve Merkle",
  p22MerkleProofVerifyOk: "Preuve d’inclusion Merkle RFC-6962 O(log N) vérifiée mathématiquement !",
  p22MerkleProofVerifyFail:
    "Échec de la preuve Merkle — la feuille ou le chemin de hachage a été altéré.",
  p22MerkleProofStepsLabel: "Étapes du chemin d’inclusion",
  p22MerkleProofLeafIdxLabel: "Index de feuille",

  // #7 Watch-Only Cryptographic View Keys & Public /audit-view Portal
  p22ViewKeysTitle: "Clés d’Audit en Lecture Seule (View Keys Zéro-PII)",
  p22ViewKeysDesc:
    "Émettez des jetons en lecture seule (ruv_vk_...) stockés uniquement en empreinte SHA-256. Partagez-les à un comptable, une marque ou un auditeur via /audit-view sans exposer votre e-mail, IBAN ou connexion.",
  p22ViewKeysLabelInput: "Libellé auditeur / clé",
  p22ViewKeysLabelPlaceholder: "ex. Audit Comptable T4",
  p22ViewKeysTtlLabel: "Durée de validité (TTL)",
  p22ViewKeysTtl7: "7 jours",
  p22ViewKeysTtl30: "30 jours",
  p22ViewKeysTtl90: "90 jours",
  p22ViewKeysCreateBtn: "Générer une clé lecture seule",
  p22ViewKeysCreatedBanner:
    "Copiez cette clé lecture seule maintenant — elle n’est affichée qu’une seule fois et n’est conservée qu’en empreinte SHA-256 :",
  p22ViewKeysCopyBtn: "Copier la clé",
  p22ViewKeysCopied: "Copiée !",
  p22ViewKeysRevokeBtn: "Révoquer",
  p22ViewKeysEmpty: "Aucune clé de lecture seule générée.",
  p22ViewKeysOpenPortal: "Ouvrir le portail public /audit-view",
  p22ViewKeysStatusActive: "Active",
  p22ViewKeysStatusRevoked: "Révoquée",
  p22ViewKeysStatusExpired: "Expirée",

  p22AuditViewEyebrow: "PORTAIL D’AUDIT SANS ÉTAT ZÉRO-PII",
  p22AuditViewTitle: "Audit de Portefeuille en Lecture Seule",
  p22AuditViewSubtitle:
    "Consultez le solde EUR dérivé du ledger, les Reward Units, l’XP, les Points d’Événement et la signature Ed25519 d’un compte Ruvora via une clé de lecture seule — sans cookie, sans e-mail, zéro PII.",
  p22AuditViewInputLabel:
    "Clé de lecture seule (transmise uniquement par en-tête Authorization: Bearer)",
  p22AuditViewInputPlaceholder: "ruv_vk_...",
  p22AuditViewSubmitBtn: "Vérifier et inspecter le portefeuille",
  p22AuditViewLoading: "Vérification cryptographique en cours...",
  p22AuditViewZeroPiiBadge: "Zéro-PII Vérifié · Bearer Sans État",
  p22AuditViewPseudonym: "Pseudonyme du compte",
  p22AuditViewBalanceEur: "Solde dérivé du Ledger (EUR)",
  p22AuditViewRu: "Reward Units validées",
  p22AuditViewXp: "XP (Non monétaire)",
  p22AuditViewEp: "Points d’Événement",
  p22AuditViewRecentEntries: "Écritures récentes du Ledger (Zéro-PII)",
  p22AuditViewDownloadBtn: "Télécharger l’instantané signé (.json)",
  p22AuditViewVerifyWebCryptoBtn: "Vérifier Ed25519 + SHA-256 dans le navigateur",
  p22AuditViewVerifiedBanner:
    "Signature Ed25519 et empreinte SHA-256 canonique vérifiées hors-ligne en WebCrypto !",
  p22AuditViewCurlTitle: "Utilisation CLI / API Comptable",
  p22AuditViewQueryWarning:
    "Par sécurité, les jetons en paramètre d’URL (?key=...) sont rejetés fail-closed avec HTTP 400.",

  // #8 Interactive Zero-Trust & Transparency Guide (/guide)
  p22GuideEyebrow: "TRANSPARENCE & ARCHITECTURE ZERO-TRUST",
  p22GuideTitle: "Comment Ruvora protège chaque centime, unité et session",
  p22GuideSubtitle:
    "Schéma interactif de nos 4 systèmes de valeur strictement séparés, du grand livre immuable en partie double, des preuves Merkle RFC-6962 et de nos défenses Zero-Trust.",
  p22GuideNavLabel: "Guide Architecture",
  p22GuideSec1Title: "1. Quatre systèmes de valeur strictement séparés",
  p22GuideSec1Desc:
    "Monnaie (EUR), Reward Units (RU), Expérience (XP) et Points d’Événement ne se mélangent jamais implicitement. Chaque mouvement financier est une écriture entière en centimes à somme nulle.",
  p22GuideSec2Title: "2. Chaîne de vérification cryptographique",
  p22GuideSec2Desc:
    "Des transactions PostgreSQL SERIALIZABLE immuables jusqu’aux racines Merkle RFC-6962 et la vérification Ed25519 WebCrypto 100 % hors-ligne — la confiance est mathématiquement prouvable.",
  p22GuideSec3Title: "3. Défenses bancaires Anti-ATO & Retraits",
  p22GuideSec3Desc:
    "Passkeys, MFA TOTP, historique HMAC 5 mots de passe, phrase anti-phishing AES-256-GCM, liaison stricte User-Agent, garde-fou de retrait à verrou 24h et disjoncteur global d’urgence.",
  p22GuideSec4Title: "4. Cycle séquestre des campagnes & Gouvernance 4-Yeux",
  p22GuideSec4Desc:
    "Les fonds annonceurs sont verrouillés en séquestre avant l’émission de la moindre Reward Unit. L’historique économique finalisé n’est jamais réécrit silencieusement.",
  p22GuideCtaVerify: "Ouvrir le vérificateur /verify-receipt",
  p22GuideCtaAudit: "Ouvrir le portail /audit-view",
  p22GuideCtaEconomy: "Explorer /economy en direct",
  p22GuideCtaStatus: "Vérifier /status & Solvabilité",

  // #9 Dedicated /verify-receipt Page + Drag & Drop + Permalinks
  p22VerifyPageEyebrow: "VÉRIFICATEUR CRYPTOGRAPHIQUE 100 % HORS-LIGNE",
  p22VerifyPageTitle: "Vérifier tout reçu, preuve ou checkpoint Ruvora",
  p22VerifyPageSubtitle:
    "Glissez-déposez n’importe quel export JSON signé (Reçu Ledger, Checkpoint Merkle, Preuve d’inclusion Merkle O(log N), Preuve de Solvabilité, Attestation de Solde, Portefeuille View Key, Export RGPD, Changelog Gouvernance, Règlement d’Événement ou Statut Système). Vérification locale en WebCrypto.",
  p22VerifyDropTitle: "Glissez-déposez un fichier .json signé ici, ou cliquez pour sélectionner",
  p22VerifyDropHint: "Compatible avec les 16 schémas cryptographiques Ruvora · Zéro envoi serveur",
  p22VerifyPermalinkBtn: "Copier le permalien de vérification (1 clic)",
  p22VerifyPermalinkCopied: "Permalien copié (fragment # local uniquement, zéro trace serveur) !",
  p22VerifyPermalinkHintBanner:
    "Permalien de vérification détecté — déposez ou collez le fichier JSON correspondant ci-dessous pour confirmer l’empreinte et la clé Ed25519 :",
  p22VerifyPermalinkMatch:
    "Correspond exactement à l’empreinte SHA-256 et à la clé Ed25519 du permalien !",
  p22VerifyPermalinkMismatch:
    "Attention : ce JSON ne correspond PAS à l’empreinte SHA-256 ou à la clé Ed25519 attendue par le permalien.",
  p22VerifyNavLabel: "Vérifier un reçu",

  // #10 High-Res Vector .SVG Chart Export & Indicative Multi-Currency Display
  p22ExportSvgBtn: "Exporter le graphique .SVG",
  p22CurrencyLabel: "Devise d’affichage indicative",
  p22CurrencyDisclaimer:
    "Conversion indicative de présentation uniquement (taux de référence fixes). La comptabilité canonique du grand livre reste 100 % en centimes EUR exacts.",

  // #11 Top Reading Progress Bar
  p22ReadingProgressLabel: "Progression de lecture de la page",

  // #12 Accessibility Controls (WCAG AAA High-Contrast & +12% Large Font)
  p22A11yContrastBtn: "Contraste AAA",
  p22A11yFontScaleBtn: "Texte +12 %",
  p22A11yContrastOn: "Contraste élevé WCAG AAA activé",
  p22A11yContrastOff: "Contraste standard",
  p22A11yFontLargeOn: "Typographie agrandie +12 % activée",
  p22A11yFontLargeOff: "Typographie standard",

  // #13 4-Cell Cockpit Account Health Strip
  p22HealthStripTitle: "Bandeau Santé du Compte",
  p22HealthCellSecurity: "Posture Sécurité",
  p22HealthCellLink: "Santé Ruvora Link",
  p22HealthCellGuard: "Garde-Fou Retraits",
  p22HealthCellLedger: "Intégrité Ledger",
  p22HealthLedgerBalanced: "SUM = 0 Vérifié",
  p22HealthLedgerAlert: "Vérification requise",

  // #14 Live 3-in-1 Creative Visualizer in Promotion Studio
  p22VisualizerTitle: "Visualiseur Créatif 3-en-1 en Direct",
  p22VisualizerSubtitle:
    "Aperçu synchronisé temps réel Story 9:16, Post Carré 1:1 et Carte Sociale OG 16:9 selon l’offre et l’angle éditorial sélectionnés.",
  p22VisualizerStoryLabel: "Story · 9:16",
  p22VisualizerPostLabel: "Post Carré · 1:1",
  p22VisualizerOgLabel: "Social OG · 16:9",
  p22VisualizerOpenCard: "Ouvrir SVG/PNG",

  // #15 Cmd+K V7, Shortcuts G+G / G+A & Archival @media print
  p22CmdGuide: "Guide Architecture & Zero-Trust (/guide)",
  p22CmdAuditView: "Portail d’Audit Lecture Seule (/audit-view)",
  p22CmdVerifyReceipt: "Vérificateur Cryptographique (/verify-receipt)",
  p22CmdToggleContrast: "Basculer le mode Contraste Élevé WCAG AAA",
  p22CmdToggleFontScale: "Basculer la typographie agrandie (+12 %)",
  p22ShortcutGuide: "Ouvrir le Guide Architecture & Zero-Trust",
  p22ShortcutAuditView: "Ouvrir le Portail d’Audit Lecture Seule",
  p22PrintHeaderTitle: "ARCHIVE D’INTÉGRITÉ RUVORA",
  p22PrintGeneratedAt: "Imprimé UTC",
  p22PrintVerifyAt: "Vérifier l’authenticité hors-ligne sur /verify-receipt",
  p22PrintKeyIdLabel: "Identifiant Clé Ed25519",
  p22PrintDigestLabel: "Empreinte SHA-256 Canonique",
  p22NavAuditView: "Audit Lecture Seule",
};
