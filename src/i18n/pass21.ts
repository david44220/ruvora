export const pass21En = {
  // #1 Emergency Panic Lock & Controlled Admin Unlock
  p21PanicLockTitle: "Emergency Panic Lock",
  p21PanicLockDesc:
    "Suspect an account takeover? Immediately freeze payouts, suspend sign-ins, revoke 100% of active sessions, and queue an encrypted security alert.",
  p21PanicLockConfirmLabel: "Type LOCK to confirm emergency freeze",
  p21PanicLockPasswordLabel: "Current account password",
  p21PanicLockBtn: "Activate Emergency Panic Lock",
  p21PanicLockDone: "Account frozen and all sessions revoked. Redirecting…",
  p21PanicLockedQueueTitle: "Emergency Panic-Locked Accounts",
  p21PanicLockedQueueEmpty: "No accounts are currently under an emergency Panic Lock.",
  p21PanicUnlockReasonLabel: "Operator verification & unlock reason",
  p21PanicUnlockReasonPlaceholder: "Identity verified via security channel — clearing Panic Lock",
  p21PanicUnlockBtn: "Clear Panic Lock",
  p21PanicUnlockedNotice: "Emergency Panic Lock cleared and user notified.",
  notifAccountPanicUnlocked: "Your account Panic Lock has been reviewed and cleared by security.",

  // #2 Global Withdrawals Circuit Breaker & 1-Click Admin Sudo Lock
  p21CircuitBreakerTitle: "Global Withdrawals Circuit Breaker",
  p21CircuitBreakerDesc:
    "Fail-closed kill switch enforced inside every SERIALIZABLE payout request transaction. Preserves ledger history without modifying balances.",
  p21CircuitBreakerActive: "PAUSED · Withdrawals Frozen",
  p21CircuitBreakerInactive: "ARMED · Withdrawals Open",
  p21CircuitBreakerReasonLabel: "Audit reason (min. 10 characters)",
  p21CircuitBreakerReasonPlaceholder:
    "Scheduled payment provider maintenance or incident containment",
  p21CircuitBreakerTripBtn: "Pause All Withdrawals",
  p21CircuitBreakerResetBtn: "Resume Withdrawals",
  p21CircuitBreakerUpdated: "Global withdrawals circuit breaker state updated.",
  p21WalletBreakerBannerTitle: "Platform Withdrawals Temporarily Paused",
  p21WalletBreakerBannerDesc:
    "A platform-wide security circuit breaker is active. Your balances remain intact and immutable; new payout requests will reopen once cleared.",
  p21StatusWithdrawalsLabel: "Payouts Circuit Breaker",
  p21StatusWithdrawalsOpen: "Open (normal)",
  p21StatusWithdrawalsPaused: "Paused (circuit breaker active)",
  p21AdminSudoLockBtn: "Lock Sudo MFA",
  p21AdminSudoLockedNotice: "Privileged 15-minute MFA Sudo window locked immediately.",

  // #3 Ed25519 Detached Signatures, /.well-known/security.txt & Seal Inspector
  p21Ed25519VerifiedBadge: "Ed25519 signature authentic",
  p21Ed25519InvalidBadge: "Ed25519 signature INVALID",
  p21Ed25519UnsupportedBadge: "Ed25519 WebCrypto unavailable in this browser",
  p21Ed25519KeyIdLabel: "Ed25519 Key ID",
  p21Ed25519PublicKeyLink: "Public Ed25519 Key (.JSON)",
  p21SecurityTxtLink: "security.txt (RFC 9116)",
  p21SealPillLabel: "Verified · SHA-256 + Ed25519",
  p21SealModalTitle: "Cryptographic Verification Seal",
  p21SealModalDesc:
    "Inspect the canonical SHA-256 fingerprint and detached Ed25519 signature key identifier. Verify 100% offline with zero server upload.",
  p21SealSha256Label: "Canonical SHA-256",
  p21SealCheckedAtLabel: "Timestamp",
  p21SealCopyBtn: "Copy proof summary",
  p21SealCopiedNotice: "Cryptographic proof summary copied.",
  p21SealOpenVerifierBtn: "Open offline verifier",

  // #4 Compromised Password Denylist & Brute-Force Burst Alert
  p21PasswordDenylistWarning:
    "This password matches a known weak/compromised pattern or contains your email. Choose a unique passphrase.",
  notifLoginBruteForceBurst:
    "Security alert: {count} failed sign-in attempts detected in 15 minutes.",

  // #5 Passkey Inline Rename + Anti-Clone Telemetry & CSP Reports
  p21PasskeyRenameBtn: "Rename",
  p21PasskeyRenameSave: "Save",
  p21PasskeyRenameCancel: "Cancel",
  p21PasskeyRenamedNotice: "Passkey renamed and audited.",
  p21PasskeySignCount: "Sign counter: {count}",
  p21PasskeyAlgEs256: "ES256 (ECDSA P-256)",
  p21PasskeyAlgRs256: "RS256 (RSA)",

  // #6 Admin Zero-Trust Threat Radar (24h / 7d)
  p21ThreatRadarTitle: "Zero-Trust Threat Radar",
  p21ThreatRadarDesc:
    "Live security telemetry aggregated from append-only AuditLog events. Click any metric to filter the audit trail below.",
  p21ThreatWindow24h: "Last 24h",
  p21ThreatWindow7d: "Last 7 days",
  p21ThreatSeverityCalm: "CALM",
  p21ThreatSeverityElevated: "ELEVATED",
  p21ThreatSeverityCritical: "CRITICAL",
  p21ThreatLoginBursts: "Login bursts (5+/15m)",
  p21ThreatPayoutCooldowns: "Anti-ATO payout blocks",
  p21ThreatSsrfBlocks: "SSRF blocks",
  p21ThreatCspViolations: "CSP violations",
  p21ThreatPanicLocks: "Panic locks",
  p21ThreatBreakerBlocks: "Circuit breaker blocks",

  // #7 Personal Balance Attestation & #8 Batch Receipts Bundle
  p21WalletProofsTitle: "Cryptographic Attestations & Bundles (0 EUR / 0 RU)",
  p21WalletProofsDesc:
    "Export Ed25519 + SHA-256 verifiable proofs of your personal balance standing or up to 100 zero-sum ledger receipts for accounting.",
  p21BalanceAttestationBtn: "Balance Attestation (.JSON)",
  p21ReceiptsBundleBtn: "Receipts Bundle (.JSON)",
  p21ReceiptsBundleFromLabel: "From (optional)",
  p21ReceiptsBundleToLabel: "To (optional)",
  p21VerifierKindBalanceAttestation: "Personal Balance Attestation (v1)",
  p21VerifierKindReceiptsBundle: "Batch Ledger Receipts Bundle (v1)",
  p21VerifierKindGovernanceChangelog: "Public Governance Changelog (v1)",

  // #9 Public Economic Governance Changelog on /economy
  p21GovernanceTitle: "Versioned Economic Governance Changelog",
  p21GovernanceDesc:
    "Public, zero-PII chronological ledger of published economic rules. Finalized rules are versioned forward and never silently rewritten.",
  p21GovernanceExportBtn: "Governance Changelog (.JSON)",
  p21GovernanceActiveBadge: "Active rule",
  p21GovernanceArchivedBadge: "Archived version",
  p21GovernanceEmpty: "No versioned economic rules published yet.",

  // #10 Enriched Institutional Legal & Trust Pages (/privacy & /terms)
  p21LegalTocTitle: "Contents",
  p21LegalPrintBtn: "Print / PDF",
  p21LegalUpdatedBadge: "Zero-Trust Architecture · EN/FR",
  p21LegalTrustLinksTitle: "Live Verification & Rights Shortcuts",
  p21PrivacySec1Title: "1. Data Minimization & Encryption at Rest",
  p21PrivacySec1Body:
    "Ruvora follows strict data minimization. Sensitive fields (TOTP secrets, MailOutbox security payloads, audience subscriber emails, and brand inquiry contacts) are authenticated with AES-256-GCM using zero-downtime key rotation. Sessions are persisted strictly as SHA-256 digests.",
  p21PrivacySec2Title: "2. Retention Matrix & Zero-PII Public Surfaces",
  p21PrivacySec2Body:
    "Public routes (/status, /economy, /creators, /packs, vCard exports, solvency proofs, and settlement proofs) expose zero private emails or internal credentials. Session tokens expire automatically; rate-limit buckets are pruned continuously by the worker.",
  p21PrivacySec3Title: "3. Your GDPR Rights (Art. 17 Erasure & Art. 20 Portability)",
  p21PrivacySec3Body:
    "You can export a complete SHA-256 signed copy of your personal data (GDPR Art. 20 V2) or irreversibly anonymize your account and revoke all sessions (GDPR Art. 17) directly from your Security Center while preserving legally required zero-sum financial ledger immutability.",
  p21PrivacySec4Title: "4. Vulnerability Disclosure & Verification",
  p21PrivacySec4Body:
    "Security researchers can consult our RFC 9116 disclosure file at /.well-known/security.txt and verify detached Ed25519 artifact signatures offline against /.well-known/ruvora-signing-key.json.",
  p21PrivacyTableHeaderData: "Data category",
  p21PrivacyTableHeaderProtection: "Protection",
  p21PrivacyTableHeaderRetention: "Retention / Control",
  p21PrivacyRow1Data: "Account credentials & sessions",
  p21PrivacyRow1Prot: "scrypt2 hash · SHA-256 session digest · Passkey SPKI",
  p21PrivacyRow1Ret: "Revocable 1-click or via Emergency Panic Lock",
  p21PrivacyRow2Data: "MFA secrets & security outbox",
  p21PrivacyRow2Prot: "AES-256-GCM authenticated ciphertext + key rotation",
  p21PrivacyRow2Ret: "Deleted on GDPR Art. 17 anonymization",
  p21PrivacyRow3Data: "Zero-sum EUR ledger postings",
  p21PrivacyRow3Prot: "Immutable double-entry · Ed25519 + SHA-256 receipts",
  p21PrivacyRow3Ret: "Append-only legal accounting integrity",
  p21TermsSec1Title: "1. Four Permanently Separate Value Systems",
  p21TermsSec1Body:
    "Ruvora maintains strict separation between Money (exact EUR cents in an append-only zero-sum ledger), Reward Units (RU micro-units with no fixed cash rate or crypto status), XP (long-term progression), and Event Points (event-scoped rankings only). None auto-convert into another.",
  p21TermsSec2Title: "2. Eligibility, Attribution & Anti-Fraud Integrity",
  p21TermsSec2Body:
    "Creator and participant eligibility is enforced server-side. Funding a campaign or opening an account mints zero RU. Self-attribution, self-referral, and synthetic activity are rejected or reversed via audited compensating ledger entries.",
  p21TermsSec3Title: "3. Sponsored Events & Margin Governor",
  p21TermsSec3Body:
    "Sponsored event prizes are ring-fenced in dedicated reserves before activation and finalized under independent dual-approval MFA. Platform distributions obey the Margin Governor so platform liabilities remain covered.",
  p21TermsSec4Title: "4. Development Isolation & Operator Governance",
  p21TermsSec4Body:
    "Development and preview environments are visibly labelled as simulated and strictly isolated from production funds, live payment rails, and external payouts.",

  // #11 Sticky Context Mini-Bar, #13 Smart Table Toolbar & #14 Shortcuts V6
  p21StickyBackToTop: "Top",
  p21SmartTableSearchPlaceholder: "Filter rows…",
  p21SmartTableCount: "{visible} / {total} rows",
  p21SmartTableClear: "Reset",
  p21ShortcutGoStatus: "Go to System Status (/status)",
  p21ShortcutGoSecurity: "Go to Security Center (/app/security)",
  p21ShortcutGoEconomy: "Go to Economy & Trust (/economy)",
  p21ShortcutGoReferrals: "Go to Referrals (/app/referrals)",
  p21CmdStatusTitle: "Public Operational Status (/status)",
  p21CmdStatusSubtitle: "Zero-PII PostgreSQL, ledger sum & circuit breaker health",
  p21CmdPrivacyTitle: "Privacy Policy & GDPR Matrix",
  p21CmdPrivacySubtitle: "Encryption at rest, Art. 17/20 rights & retention",
  p21CmdTermsTitle: "Terms & 4 Value Systems Charter",
  p21CmdTermsSubtitle: "Money, RU, XP & Event Points separation rules",
  p21CmdSecurityTxtTitle: "security.txt (RFC 9116)",
  p21CmdSecurityTxtSubtitle: "Responsible disclosure & Ed25519 signing key",
  p21CmdLockSudoTitle: "Lock Admin Sudo MFA Immediately",
  p21CmdLockSudoSubtitle: "Clear the 15-minute privileged MFA window now",
} as const;

export const pass21Fr: Record<keyof typeof pass21En, string> = {
  // #1 Verrouillage d'Urgence Panic Lock & Déverrouillage Admin
  p21PanicLockTitle: "Verrouillage d'urgence (« Panic Lock »)",
  p21PanicLockDesc:
    "Un doute sur une compromission de compte ? Gelez immédiatement les retraits, suspendez les connexions, révoquez 100 % des sessions actives et déclenchez une alerte chiffrée.",
  p21PanicLockConfirmLabel: "Saisissez LOCK pour confirmer le gel d'urgence",
  p21PanicLockPasswordLabel: "Mot de passe actuel du compte",
  p21PanicLockBtn: "Activer le verrouillage d'urgence",
  p21PanicLockDone: "Compte gelé et toutes les sessions révoquées. Redirection…",
  p21PanicLockedQueueTitle: "Comptes sous verrouillage d'urgence (Panic Lock)",
  p21PanicLockedQueueEmpty: "Aucun compte n'est actuellement sous verrouillage d'urgence.",
  p21PanicUnlockReasonLabel: "Motif de vérification et de déverrouillage opérateur",
  p21PanicUnlockReasonPlaceholder: "Identité confirmée via le canal sécurité — levée du Panic Lock",
  p21PanicUnlockBtn: "Lever le Panic Lock",
  p21PanicUnlockedNotice: "Verrouillage d'urgence levé et utilisateur notifié.",
  notifAccountPanicUnlocked:
    "Le verrouillage d'urgence de votre compte a été vérifié et levé par la sécurité.",

  // #2 Disjoncteur Global Retraits & Verrouillage Sudo MFA Admin
  p21CircuitBreakerTitle: "Disjoncteur global des retraits",
  p21CircuitBreakerDesc:
    "Coupe-circuit fail-closed vérifié dans chaque transaction SERIALIZABLE de demande de retrait. Préserve intact l'historique du registre sans muter les soldes.",
  p21CircuitBreakerActive: "EN PAUSE · Retraits gelés",
  p21CircuitBreakerInactive: "ARMÉ · Retraits ouverts",
  p21CircuitBreakerReasonLabel: "Motif d'audit (min. 10 caractères)",
  p21CircuitBreakerReasonPlaceholder:
    "Maintenance prestataire de paiement ou confinement d'incident",
  p21CircuitBreakerTripBtn: "Suspendre tous les retraits",
  p21CircuitBreakerResetBtn: "Rouvrir les retraits",
  p21CircuitBreakerUpdated: "État du disjoncteur global des retraits mis à jour.",
  p21WalletBreakerBannerTitle: "Retraits temporairement suspendus sur la plateforme",
  p21WalletBreakerBannerDesc:
    "Un disjoncteur de sécurité global est activé. Vos soldes restent intacts et immuables ; les nouvelles demandes rouvriront dès sa levée.",
  p21StatusWithdrawalsLabel: "Disjoncteur des retraits",
  p21StatusWithdrawalsOpen: "Ouvert (normal)",
  p21StatusWithdrawalsPaused: "En pause (disjoncteur actif)",
  p21AdminSudoLockBtn: "Verrouiller Sudo MFA",
  p21AdminSudoLockedNotice: "Fenêtre privilégiée MFA Sudo de 15 minutes verrouillée immédiatement.",

  // #3 Signatures Ed25519, /.well-known/security.txt & Modale Sceau
  p21Ed25519VerifiedBadge: "Signature Ed25519 authentique",
  p21Ed25519InvalidBadge: "Signature Ed25519 INVALIDE",
  p21Ed25519UnsupportedBadge: "WebCrypto Ed25519 indisponible sur ce navigateur",
  p21Ed25519KeyIdLabel: "Identifiant de clé Ed25519",
  p21Ed25519PublicKeyLink: "Clé publique Ed25519 (.JSON)",
  p21SecurityTxtLink: "security.txt (RFC 9116)",
  p21SealPillLabel: "Vérifié · SHA-256 + Ed25519",
  p21SealModalTitle: "Sceau de vérification cryptographique",
  p21SealModalDesc:
    "Inspectez l'empreinte canonique SHA-256 et l'identifiant de clé Ed25519 détachée. Vérification 100 % hors-ligne sans envoi serveur.",
  p21SealSha256Label: "Empreinte SHA-256 canonique",
  p21SealCheckedAtLabel: "Horodatage",
  p21SealCopyBtn: "Copier le résumé de preuve",
  p21SealCopiedNotice: "Résumé cryptographique copié.",
  p21SealOpenVerifierBtn: "Ouvrir le vérificateur hors-ligne",

  // #4 Liste noire mots de passe compromis & Rafale Brute-Force
  p21PasswordDenylistWarning:
    "Ce mot de passe correspond à un motif compromis/faible connu ou contient votre e-mail. Choisissez une phrase secrète unique.",
  notifLoginBruteForceBurst:
    "Alerte sécurité : {count} échecs de connexion détectés en 15 minutes.",

  // #5 Renommage Passkey + Télémétrie Anti-Clone & Rapports CSP
  p21PasskeyRenameBtn: "Renommer",
  p21PasskeyRenameSave: "Enregistrer",
  p21PasskeyRenameCancel: "Annuler",
  p21PasskeyRenamedNotice: "Passkey renommée et journalisée.",
  p21PasskeySignCount: "Compteur anti-clone : {count}",
  p21PasskeyAlgEs256: "ES256 (ECDSA P-256)",
  p21PasskeyAlgRs256: "RS256 (RSA)",

  // #6 Radar Menaces Zero-Trust Admin (24h / 7j)
  p21ThreatRadarTitle: "Radar Menaces Zero-Trust",
  p21ThreatRadarDesc:
    "Télémétrie sécurité en temps réel agrégée depuis le journal d'audit append-only. Cliquez sur un indicateur pour filtrer l'audit ci-dessous.",
  p21ThreatWindow24h: "24 h",
  p21ThreatWindow7d: "7 jours",
  p21ThreatSeverityCalm: "CALME",
  p21ThreatSeverityElevated: "ÉLEVÉ",
  p21ThreatSeverityCritical: "CRITIQUE",
  p21ThreatLoginBursts: "Rafales connexions (5+/15m)",
  p21ThreatPayoutCooldowns: "Blocages retraits Anti-ATO",
  p21ThreatSsrfBlocks: "Blocages SSRF",
  p21ThreatCspViolations: "Violations CSP",
  p21ThreatPanicLocks: "Verrouillages Panic Lock",
  p21ThreatBreakerBlocks: "Blocages disjoncteur",

  // #7 Attestation de Solde & #8 Lot de Reçus Comptables
  p21WalletProofsTitle: "Attestations cryptographiques & Lots comptables (0 € / 0 RU)",
  p21WalletProofsDesc:
    "Exportez une attestation signée Ed25519 + SHA-256 de votre solde ou un lot jusqu'à 100 reçus à somme nulle pour votre comptabilité.",
  p21BalanceAttestationBtn: "Attestation de solde (.JSON)",
  p21ReceiptsBundleBtn: "Lot de reçus (.JSON)",
  p21ReceiptsBundleFromLabel: "Du (optionnel)",
  p21ReceiptsBundleToLabel: "Au (optionnel)",
  p21VerifierKindBalanceAttestation: "Attestation personnelle de solde (v1)",
  p21VerifierKindReceiptsBundle: "Lot de reçus du Grand Livre (v1)",
  p21VerifierKindGovernanceChangelog: "Historique public de gouvernance (v1)",

  // #9 Historique Public Versionné des Règles Économiques sur /economy
  p21GovernanceTitle: "Historique versionné des règles économiques",
  p21GovernanceDesc:
    "Journal public zéro-PII des versions de règles économiques publiées. Les règles finalisées progressent par version sans jamais être réécrites silencieusement.",
  p21GovernanceExportBtn: "Historique gouvernance (.JSON)",
  p21GovernanceActiveBadge: "Règle active",
  p21GovernanceArchivedBadge: "Version archivée",
  p21GovernanceEmpty: "Aucune règle économique versionnée publiée pour le moment.",

  // #10 Pages Légales & Confiance Enrichies (/privacy & /terms)
  p21LegalTocTitle: "Sommaire",
  p21LegalPrintBtn: "Imprimer / PDF",
  p21LegalUpdatedBadge: "Architecture Zero-Trust · FR/EN",
  p21LegalTrustLinksTitle: "Vérification en direct & Raccourcis droits",
  p21PrivacySec1Title: "1. Minimisation des données & Chiffrement au repos",
  p21PrivacySec1Body:
    "Ruvora applique une minimisation stricte des données. Les champs sensibles (secrets TOTP, e-mails chiffrés MailOutbox, abonnés audience et contacts marques) sont chiffrés en AES-256-GCM authentifié avec rotation de clés zéro-interruption. Les sessions sont stockées exclusivement en empreintes SHA-256.",
  p21PrivacySec2Title: "2. Matrice de rétention & Surfaces publiques zéro-PII",
  p21PrivacySec2Body:
    "Les surfaces publiques (/status, /economy, /creators, /packs, vCard, preuves de solvabilité et de règlement) n'exposent aucun e-mail privé ni identifiant interne. Les jetons de session expirent automatiquement et les compteurs de débit sont purgés en continu par le worker.",
  p21PrivacySec3Title: "3. Vos droits RGPD (Effacement Art. 17 & Portabilité Art. 20)",
  p21PrivacySec3Body:
    "Vous pouvez exporter une copie complète signée SHA-256 de vos données (RGPD Art. 20 V2) ou anonymiser irréversiblement votre compte en révoquant toutes les sessions (RGPD Art. 17) depuis le Centre Sécurité, tout en préservant l'immuabilité légale du registre comptable à somme nulle.",
  p21PrivacySec4Title: "4. Divulgation de vulnérabilités & Vérification hors-ligne",
  p21PrivacySec4Body:
    "Les chercheurs en sécurité peuvent consulter notre politique RFC 9116 sur /.well-known/security.txt et vérifier hors-ligne les signatures Ed25519 via /.well-known/ruvora-signing-key.json.",
  p21PrivacyTableHeaderData: "Catégorie de données",
  p21PrivacyTableHeaderProtection: "Protection",
  p21PrivacyTableHeaderRetention: "Rétention / Contrôle",
  p21PrivacyRow1Data: "Identifiants & sessions",
  p21PrivacyRow1Prot: "Hachage scrypt2 · Empreinte SHA-256 · Passkey SPKI",
  p21PrivacyRow1Ret: "Révocable en 1 clic ou via Panic Lock d'urgence",
  p21PrivacyRow2Data: "Secrets MFA & boîte d'envoi sécurité",
  p21PrivacyRow2Prot: "Chiffrement authentifié AES-256-GCM + rotation",
  p21PrivacyRow2Ret: "Supprimés lors de l'anonymisation RGPD Art. 17",
  p21PrivacyRow3Data: "Écritures du Grand Livre EUR",
  p21PrivacyRow3Prot: "Double-entrée immuable · Reçus Ed25519 + SHA-256",
  p21PrivacyRow3Ret: "Intégrité comptable légale append-only",
  p21TermsSec1Title: "1. Séparation permanente des 4 systèmes de valeur",
  p21TermsSec1Body:
    "Ruvora sépare définitivement l'Argent (centimes EUR exacts dans un registre immuable à somme nulle), les Unités de Récompense (micro-RU sans taux fixe ni statut crypto), les XP (progression long terme) et les Points Événement (classement dédié). Aucune conversion automatique n'existe entre ces systèmes.",
  p21TermsSec2Title: "2. Admissibilité, Attribution & Intégrité Anti-Fraude",
  p21TermsSec2Body:
    "L'admissibilité des créateurs et participants est vérifiée côté serveur. Financer une campagne ou créer un compte ne génère 0 RU. L'auto-attribution, l'auto-parrainage et les activités synthétiques sont rejetés ou compensés par écritures comptables auditées.",
  p21TermsSec3Title: "3. Événements sponsorisés & Margin Governor",
  p21TermsSec3Body:
    "Les cagnottes d'événements sponsorisés sont cantonnées en réserve dédiée avant activation et réglées sous double approbation MFA indépendante. Les distributions obéissent au Margin Governor afin que les engagements restent couverts.",
  p21TermsSec4Title: "4. Isolation développement & Gouvernance opérateur",
  p21TermsSec4Body:
    "Les environnements de développement et d'aperçu sont visiblement libellés comme simulés et strictement isolés des fonds réels, prestataires de paiement live et retraits externes.",

  // #11 Barre Contextuelle Collante, #13 Smart Table Toolbar & #14 Raccourcis V6
  p21StickyBackToTop: "Haut",
  p21SmartTableSearchPlaceholder: "Filtrer les lignes…",
  p21SmartTableCount: "{visible} / {total} lignes",
  p21SmartTableClear: "Réinitialiser",
  p21ShortcutGoStatus: "Ouvrir Statut Système (/status)",
  p21ShortcutGoSecurity: "Ouvrir Centre Sécurité (/app/security)",
  p21ShortcutGoEconomy: "Ouvrir Économie & Confiance (/economy)",
  p21ShortcutGoReferrals: "Ouvrir Parrainages (/app/referrals)",
  p21CmdStatusTitle: "Statut Opérationnel Public (/status)",
  p21CmdStatusSubtitle: "Santé PostgreSQL, somme nulle et disjoncteur zéro-PII",
  p21CmdPrivacyTitle: "Confidentialité & Matrice RGPD",
  p21CmdPrivacySubtitle: "Chiffrement au repos, droits Art. 17/20 et rétention",
  p21CmdTermsTitle: "Conditions & Charte des 4 systèmes",
  p21CmdTermsSubtitle: "Séparation Argent, RU, XP et Points Événement",
  p21CmdSecurityTxtTitle: "security.txt (RFC 9116)",
  p21CmdSecurityTxtSubtitle: "Politique de divulgation et clé publique Ed25519",
  p21CmdLockSudoTitle: "Verrouiller immédiatement le Sudo MFA Admin",
  p21CmdLockSudoSubtitle: "Fermer sur-le-champ la fenêtre privilégiée de 15 min",
};
