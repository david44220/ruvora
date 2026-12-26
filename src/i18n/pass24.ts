export const pass24En = {
  // Notifications
  p24NotifStaffSessionRevoked:
    "An administrator revoked one of your staff sessions (Reason: {reason}).",

  // #1 Passkey-Only Sign-In Lock & #2 Custom Idle Timeout & #4 2FA Readiness Drill
  p24PasskeyLockTitle: "Passkey-Only Sign-In Lock",
  p24PasskeyLockShort: "Disable password login once a FIDO2 Passkey is enrolled.",
  p24PasskeyLockOn: "Passkey-Only Active",
  p24PasskeyLockOff: "Password + Passkey",
  p24PasskeyLockNeedKey: "Register at least 1 FIDO2 Passkey to enable.",
  p24PasskeyLockPasswordLabel: "Current password (or active 15m MFA session)",
  p24PasskeyLockEnableBtn: "Enable Passkey-Only Lock",
  p24PasskeyLockDisableBtn: "Re-enable password sign-in",
  p24PasskeyLockSavedOn:
    "Passkey-Only Sign-In Lock enabled. Password login now returns uniform 401.",
  p24PasskeyLockSavedOff: "Password sign-in restored.",

  p24IdleTimeoutTitle: "Session Idle Timeout",
  p24IdleTimeoutShort: "Auto-expire inactive sessions (Admin accounts capped at 2h).",
  p24IdleOpt15m: "15 minutes",
  p24IdleOpt1h: "1 hour",
  p24IdleOpt24h: "24 hours",
  p24IdleOpt7d: "7 days (default)",
  p24IdleEffectiveBadge: "Effective",
  p24IdleAdminCapNote: "Admin 2h cap enforced server-side",
  p24IdleSaveBtn: "Save idle timeout",
  p24IdleSavedMsg: "Idle timeout updated.",

  p24MfaDrillTitle: "2FA Readiness Drill (Read-Only)",
  p24MfaDrillShort: "Test a TOTP or recovery code without consuming it.",
  p24MfaDrillMethodTotp: "6-digit TOTP",
  p24MfaDrillMethodRecovery: "Recovery code",
  p24MfaDrillCodePlaceholderTotp: "123456",
  p24MfaDrillCodePlaceholderRecovery: "Paste unused recovery code",
  p24MfaDrillRunBtn: "Run non-destructive drill",
  p24MfaDrillPassed: "Readiness drill passed — 0 codes consumed.",
  p24MfaDrillLastLabel: "Last verified drill",
  p24MfaDrillNever: "Never tested",
  p24MfaDrillNeedMfa: "Enroll TOTP MFA first to run drills.",

  // #3 Admin SIEM Exporters & #5 Live Staff Sessions Monitor
  p24SiemTitle: "SIEM Audit Stream Exporters",
  p24SiemShort: "Zero-PII pull streams signed with Ed25519 + forensic watermark.",
  p24SiemDownloadJsonl: "Download NDJSON (.jsonl)",
  p24SiemDownloadCef: "Download ArcSight CEF (.cef)",
  p24SiemLimitLabel: "Max events",
  p24SiemMfaRequired:
    "Complete 15m Admin Sudo MFA step-up to export SIEM feeds or inspect staff sessions.",

  p24StaffSessionsTitle: "Live Active Staff Sessions",
  p24StaffSessionsShort: "Monitor active administrator sessions and revoke peers (4-Eyes).",
  p24StaffRefreshBtn: "Refresh",
  p24StaffColAdmin: "Administrator",
  p24StaffColLastActive: "Last active",
  p24StaffColIdleCap: "Idle cap",
  p24StaffColSudo: "Sudo MFA",
  p24StaffColAction: "Action",
  p24StaffCurrentPill: "Current",
  p24StaffSudoOn: "Elevated",
  p24StaffSudoOff: "Standard",
  p24StaffSelfLockHint: "Use Security Center",
  p24StaffRevokeBtn: "Revoke",
  p24StaffRevokeReasonPlaceholder: "Incident / reason (min 6 chars)",
  p24StaffRevokeConfirm: "Confirm revocation",
  p24StaffRevokedMsg: "Staff session terminated and operator notified.",
  p24StaffEmpty: "No active staff sessions returned.",

  // #6 Member Consolidated Period Audit Pack (.json + .pdf)
  p24AuditPackTitle: "Consolidated Period Audit Pack",
  p24AuditPackShort: "Exact opening/delta/closing EUR ledger + RFC-6962 + PoL Merkle-Sum.",
  p24AuditPackFromLabel: "From",
  p24AuditPackToLabel: "To",
  p24AuditPackJsonBtn: "Download Signed Pack (.json)",
  p24AuditPackPdfBtn: "Download Archival PDF (.pdf)",
  p24AuditPackVerifyLink: "Verify offline",

  // #7 Unified Public Transparency Bundle
  p24TransparencyBtn: "Download Transparency Bundle (.json)",
  p24TransparencyShort: "Status + Solvency + Merkle Checkpoint + PoL Root in 1 Ed25519 bundle.",
  p24TransparencyDownloading: "Signing bundle...",

  // #8 A/B Statistical Significance Z-Test
  p24AbZTestTitle: "A/B Statistical Significance (Two-Proportion Z-Test)",
  p24AbZTestShort: "Deterministic 95% / 99% confidence test across campaign variants.",
  p24AbZTestNeedTwo: "Create a campaign with 2 A/B variants to evaluate significance.",
  p24AbZTestWinner99: "99% Significant",
  p24AbZTestWinner95: "95% Significant",
  p24AbZTestInconclusive: "Inconclusive",
  p24AbZTestInsufficient: "Needs >= 20 clicks/variant",
  p24AbZTestLiftLabel: "Relative lift",
  p24AbZTestPValueLabel: "p-value",
  p24AbZTestZScoreLabel: "Z-score",

  // #9 Personal Muted Offers & #15 Quick-Filter Pills
  p24MuteOfferBtn: "Hide",
  p24UnmuteOfferBtn: "Unhide",
  p24MutedTabPill: "Hidden",
  p24QuickFilterAll: "All",
  p24QuickFilterEligible: "Eligible",
  p24QuickFilterAb: "A/B Test",
  p24QuickFilterNew: "New (7d)",
  p24OfferCountSuffix: "offers",

  // #10 /verify-receipt V2 (Paste JSON + 14 Schemas + CLI Command)
  p24VerifyTabDrop: "Drop .json file",
  p24VerifyTabPaste: "Paste Raw JSON",
  p24VerifyPastePlaceholder: "Paste any signed Ruvora JSON envelope here...",
  p24VerifyPasteBtn: "Verify pasted JSON",
  p24SchemaAuditPack: "Consolidated Period Audit Pack (v1)",
  p24SchemaTransparencyBundle: "Unified Public Transparency Bundle (v1)",
  p24SealCliLabel: "Offline Node/OpenSSL CLI Check",
  p24SealCliCopy: "Copy CLI",
  p24SealCliCopied: "Copied",

  // #11 Stateless Zero-SSRF URL Pre-Flight Diagnostic
  p24UrlPreflightTitle: "Zero-SSRF URL Pre-Flight",
  p24UrlPreflightShort:
    "Validate HTTPS syntax and private-IP blocklist with zero outbound traffic.",
  p24UrlPreflightPlaceholder: "https://example.com/offer",
  p24UrlPreflightCheckBtn: "Check URL",
  p24UrlPreflightSafe: "Safe public URL",
  p24UrlPreflightBlocked: "Blocked (SSRF / Invalid)",

  // #12 Admin MailOutbox Breakdown by Template + Selective Retry
  p24MailBreakdownTitle: "Failed deliveries by template",
  p24MailRetryTemplateBtn: "Retry all",
  p24MailTemplateRetriedMsg: "Re-queued failed deliveries for template",
  p24MailBreakdownEmpty: "Zero failed templates.",

  // #13 Accessible ? Glossary HelpTip Definitions
  p24HelpBtnAria: "Learn more",
  p24HelpRuVsEur:
    "EUR is exact double-entry integer-cents money. Reward Units (RU) are non-monetary shares converted only during finalized distributions.",
  p24HelpMerkleSum:
    "A privacy-preserving Merkle-Sum tree proves your exact EUR balance is included in total liabilities without revealing any other user's balance.",
  p24HelpRatchet:
    "Tightening withdrawal rules applies instantly. Relaxing any limit triggers a mandatory 24-hour anti-ATO cooldown.",
  p24HelpCanary:
    "A Canary view key looks identical to a normal key, returns neutral 401 on use, and silently triggers an intrusion alert (with optional panic lock).",
  p24HelpPasskeyLock:
    "Disables password sign-in entirely while keeping uniform 401 errors. Requires >= 1 FIDO2 Passkey and blocks deleting your last key.",
  p24HelpWatermark:
    "Each export is stamped with an attributable FWM-XXXXXXXX code stored with its SHA-256 hash so leaked files can be traced in Admin.",
  p24HelpZTest:
    "Two-proportion two-tailed Z-test comparing variant conversion rates. Needs >= 20 clicks per variant; p < 0.05 = 95%, p < 0.01 = 99%.",

  // #14 Zen Reading Mode & Back-to-Top + #15 Cmd+K V9
  p24ZenEnterBtn: "Zen reading",
  p24ZenExitBtn: "Exit Zen",
  p24BackToTopAria: "Back to top",
  p24CmdToggleZen: "Toggle Zen reading mode",
  p24CmdAuditPack: "Download Period Audit Pack (.json)",
  p24CmdSiemNdjson: "Export Admin SIEM Audit Stream (.jsonl)",
  p24CmdAbZTest: "Jump to A/B Significance Z-Test",

  // Personal Security Activity Labels for Pass 24 actions
  p24ActPasskeyLock: "Passkey-Only Sign-In Lock updated",
  p24ActPasskeyLoginBlocked: "Password login blocked (Passkey-Only Lock)",
  p24ActIdleUpdated: "Session idle timeout updated",
  p24ActIdleExpired: "Session expired due to inactivity",
  p24ActMfaDrill: "Non-destructive 2FA readiness drill passed",
  p24ActStaffSessionRevoked: "Staff session revoked by peer admin",
} as const;

export const pass24Fr: Record<keyof typeof pass24En, string> = {
  // Notifications
  p24NotifStaffSessionRevoked:
    "Un administrateur a révoqué l’une de vos sessions staff (Motif : {reason}).",

  // #1 Passkey-Only Sign-In Lock & #2 Custom Idle Timeout & #4 2FA Readiness Drill
  p24PasskeyLockTitle: "Verrouillage Passkey Uniquement",
  p24PasskeyLockShort:
    "Désactive la connexion par mot de passe dès qu’une Passkey FIDO2 est active.",
  p24PasskeyLockOn: "Passkey uniquement actif",
  p24PasskeyLockOff: "Mot de passe + Passkey",
  p24PasskeyLockNeedKey: "Enregistrez au moins 1 Passkey FIDO2 pour activer.",
  p24PasskeyLockPasswordLabel: "Mot de passe actuel (ou session MFA 15 min active)",
  p24PasskeyLockEnableBtn: "Activer le mode Passkey uniquement",
  p24PasskeyLockDisableBtn: "Réactiver la connexion par mot de passe",
  p24PasskeyLockSavedOn:
    "Mode Passkey uniquement activé. La connexion par mot de passe renvoie désormais un 401 uniforme.",
  p24PasskeyLockSavedOff: "Connexion par mot de passe réactivée.",

  p24IdleTimeoutTitle: "Expiration d’inactivité de session",
  p24IdleTimeoutShort: "Expire automatiquement les sessions inactives (Admin plafonné à 2h).",
  p24IdleOpt15m: "15 minutes",
  p24IdleOpt1h: "1 heure",
  p24IdleOpt24h: "24 heures",
  p24IdleOpt7d: "7 jours (défaut)",
  p24IdleEffectiveBadge: "Effectif",
  p24IdleAdminCapNote: "Plafond Admin 2h imposé côté serveur",
  p24IdleSaveBtn: "Enregistrer le délai",
  p24IdleSavedMsg: "Délai d’inactivité mis à jour.",

  p24MfaDrillTitle: "Exercice 2FA non destructif (lecture seule)",
  p24MfaDrillShort: "Testez un code TOTP ou de récupération sans jamais le consommer.",
  p24MfaDrillMethodTotp: "TOTP 6 chiffres",
  p24MfaDrillMethodRecovery: "Code de récupération",
  p24MfaDrillCodePlaceholderTotp: "123456",
  p24MfaDrillCodePlaceholderRecovery: "Collez un code de récupération inutilisé",
  p24MfaDrillRunBtn: "Lancer l’exercice sans consommation",
  p24MfaDrillPassed: "Exercice validé — 0 code consommé.",
  p24MfaDrillLastLabel: "Dernier exercice validé",
  p24MfaDrillNever: "Jamais testé",
  p24MfaDrillNeedMfa: "Activez d’abord la MFA TOTP pour lancer un exercice.",

  // #3 Admin SIEM Exporters & #5 Live Staff Sessions Monitor
  p24SiemTitle: "Exports SIEM d’audit (Pull)",
  p24SiemShort: "Flux zéro-PII signés Ed25519 + filigrane forensique.",
  p24SiemDownloadJsonl: "Télécharger NDJSON (.jsonl)",
  p24SiemDownloadCef: "Télécharger ArcSight CEF (.cef)",
  p24SiemLimitLabel: "Max événements",
  p24SiemMfaRequired:
    "Validez votre Sudo MFA Admin (15 min) pour exporter les flux SIEM ou inspecter les sessions staff.",

  p24StaffSessionsTitle: "Sessions Staff actives en direct",
  p24StaffSessionsShort: "Surveillez les sessions administrateur et révoquez un pair (4-Yeux).",
  p24StaffRefreshBtn: "Actualiser",
  p24StaffColAdmin: "Administrateur",
  p24StaffColLastActive: "Dernière activité",
  p24StaffColIdleCap: "Plafond inactivité",
  p24StaffColSudo: "Sudo MFA",
  p24StaffColAction: "Action",
  p24StaffCurrentPill: "Actuelle",
  p24StaffSudoOn: "Élevée",
  p24StaffSudoOff: "Standard",
  p24StaffSelfLockHint: "Via Centre Sécurité",
  p24StaffRevokeBtn: "Révoquer",
  p24StaffRevokeReasonPlaceholder: "Incident / motif (min 6 car.)",
  p24StaffRevokeConfirm: "Confirmer la révocation",
  p24StaffRevokedMsg: "Session staff révoquée et opérateur notifié.",
  p24StaffEmpty: "Aucune session staff active retournée.",

  // #6 Member Consolidated Period Audit Pack (.json + .pdf)
  p24AuditPackTitle: "Pack d’Audit Consolidé de Période",
  p24AuditPackShort: "Solde ouverture/mouvement/clôture EUR + RFC-6962 + PoL Merkle-Sum.",
  p24AuditPackFromLabel: "Du",
  p24AuditPackToLabel: "Au",
  p24AuditPackJsonBtn: "Télécharger le Pack signé (.json)",
  p24AuditPackPdfBtn: "Télécharger le PDF d’archive (.pdf)",
  p24AuditPackVerifyLink: "Vérifier hors-ligne",

  // #7 Unified Public Transparency Bundle
  p24TransparencyBtn: "Télécharger le Bundle Transparence (.json)",
  p24TransparencyShort: "Statut + Solvabilité + Merkle + Racine PoL en 1 bundle Ed25519.",
  p24TransparencyDownloading: "Signature du bundle...",

  // #8 A/B Statistical Significance Z-Test
  p24AbZTestTitle: "Significativité statistique A/B (Test Z bilatéral)",
  p24AbZTestShort: "Test déterministe à 95 % / 99 % entre les variantes de campagne.",
  p24AbZTestNeedTwo: "Créez une campagne avec 2 variantes A/B pour calculer la significativité.",
  p24AbZTestWinner99: "Significatif 99 %",
  p24AbZTestWinner95: "Significatif 95 %",
  p24AbZTestInconclusive: "Non concluant",
  p24AbZTestInsufficient: "Min 20 clics / variante",
  p24AbZTestLiftLabel: "Hausse relative",
  p24AbZTestPValueLabel: "Valeur p",
  p24AbZTestZScoreLabel: "Score Z",

  // #9 Personal Muted Offers & #15 Quick-Filter Pills
  p24MuteOfferBtn: "Masquer",
  p24UnmuteOfferBtn: "Afficher",
  p24MutedTabPill: "Masquées",
  p24QuickFilterAll: "Toutes",
  p24QuickFilterEligible: "Éligibles",
  p24QuickFilterAb: "Test A/B",
  p24QuickFilterNew: "Nouveau (7j)",
  p24OfferCountSuffix: "offres",

  // #10 /verify-receipt V2 (Paste JSON + 14 Schemas + CLI Command)
  p24VerifyTabDrop: "Déposer un .json",
  p24VerifyTabPaste: "Coller du JSON brut",
  p24VerifyPastePlaceholder: "Collez ici n’importe quelle enveloppe JSON signée Ruvora...",
  p24VerifyPasteBtn: "Vérifier le JSON collé",
  p24SchemaAuditPack: "Pack d’Audit Consolidé de Période (v1)",
  p24SchemaTransparencyBundle: "Bundle Public de Transparence Unifié (v1)",
  p24SealCliLabel: "Vérification CLI hors-ligne (Node/OpenSSL)",
  p24SealCliCopy: "Copier CLI",
  p24SealCliCopied: "Copié",

  // #11 Stateless Zero-SSRF URL Pre-Flight Diagnostic
  p24UrlPreflightTitle: "Pré-vol URL Zéro-SSRF",
  p24UrlPreflightShort:
    "Vérifie la syntaxe HTTPS et la liste noire IP privées sans requête sortante.",
  p24UrlPreflightPlaceholder: "https://exemple.fr/offre",
  p24UrlPreflightCheckBtn: "Vérifier l’URL",
  p24UrlPreflightSafe: "URL publique valide",
  p24UrlPreflightBlocked: "Bloquée (SSRF / Invalide)",

  // #12 Admin MailOutbox Breakdown by Template + Selective Retry
  p24MailBreakdownTitle: "Échecs par modèle d’e-mail",
  p24MailRetryTemplateBtn: "Relancer tout",
  p24MailTemplateRetriedMsg: "E-mails en échec remis en file pour le modèle",
  p24MailBreakdownEmpty: "Aucun modèle en échec.",

  // #13 Accessible ? Glossary HelpTip Definitions
  p24HelpBtnAria: "En savoir plus",
  p24HelpRuVsEur:
    "L’EUR est une comptabilité exacte en centimes entiers. Les Reward Units (RU) ne sont pas de l’argent et ne sont converties que lors des distributions finalisées.",
  p24HelpMerkleSum:
    "Un arbre Merkle-Sum prouve l’inclusion exacte de votre solde EUR dans le total des passifs sans jamais divulguer le solde d’un autre membre.",
  p24HelpRatchet:
    "Tout durcissement des règles de retrait est immédiat. Tout assouplissement impose un délai anti-ATO obligatoire de 24 heures.",
  p24HelpCanary:
    "Une clé Canari est indiscernable d’une clé normale, répond un 401 neutre si utilisée et déclenche une alerte d’intrusion silencieuse (verrouillage panique optionnel).",
  p24HelpPasskeyLock:
    "Désactive totalement la connexion par mot de passe avec erreur 401 uniforme. Requiert >= 1 Passkey FIDO2 et empêche de supprimer la dernière.",
  p24HelpWatermark:
    "Chaque export reçoit un filigrane attribuable FWM-XXXXXXXX lié à son empreinte SHA-256 pour tracer toute fuite depuis la console Admin.",
  p24HelpZTest:
    "Test Z bilatéral comparant les taux de conversion des variantes A/B. Requiert >= 20 clics par variante ; p < 0,05 = 95 %, p < 0,01 = 99 %.",

  // #14 Zen Reading Mode & Back-to-Top + #15 Cmd+K V9
  p24ZenEnterBtn: "Lecture Zen",
  p24ZenExitBtn: "Quitter Zen",
  p24BackToTopAria: "Retour en haut",
  p24CmdToggleZen: "Basculer le mode Lecture Zen",
  p24CmdAuditPack: "Télécharger le Pack d’Audit de Période (.json)",
  p24CmdSiemNdjson: "Exporter le flux SIEM Admin (.jsonl)",
  p24CmdAbZTest: "Aller au Test Z de significativité A/B",

  // Personal Security Activity Labels for Pass 24 actions
  p24ActPasskeyLock: "Verrouillage Passkey uniquement modifié",
  p24ActPasskeyLoginBlocked: "Connexion mot de passe bloquée (Verrou Passkey)",
  p24ActIdleUpdated: "Expiration d’inactivité de session modifiée",
  p24ActIdleExpired: "Session expirée pour inactivité",
  p24ActMfaDrill: "Exercice 2FA non destructif validé",
  p24ActStaffSessionRevoked: "Session staff révoquée par un pair admin",
};
