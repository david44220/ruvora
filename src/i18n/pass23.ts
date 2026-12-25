export const pass23En = {
  // #1 Canary Honeytokens on Watch-Only View Keys
  p23CanaryToggleLabel: "Create as Canary Honeytoken (intrusion decoy)",
  p23CanaryAutoFreezeLabel: "Auto-Freeze Panic Lock if this decoy key is ever used",
  p23CanaryHelp:
    "Indistinguishable from a real view key (ruv_vk_...). Any access returns a neutral 401 while triggering a silent security alert, AuditLog entry, and optional instant account lock.",
  p23CanaryBadge: "Canary Decoy",
  p23CanaryAutoFreezeBadge: "Auto-Freeze",
  p23CanaryTrippedBadge: "Tripped ({count}×)",
  p23CanaryLastTripped: "Last tripped {date}",
  p23CanaryCreatedNotice:
    "Canary Honeytoken created. Plant it as a decoy — any unauthorized presentation silently alerts you and returns a neutral 401.",
  notifCanaryHoneytokenTripped:
    "ALERT: Canary Honeytoken {prefix}... was presented to the View Key API.",

  // #2 Forensic Export Watermarks & Admin Attribution
  p23WatermarkSectionTitle: "Forensic Export Watermark Attribution",
  p23WatermarkSectionSub:
    "Look up any X-Ruvora-Watermark code (FWM-...) stamped on financial, GDPR, or audit exports to attribute the originating account and SHA-256 digest.",
  p23WatermarkPlaceholder: "FWM-A1B2C3D4E5F6",
  p23WatermarkLookupBtn: "Lookup watermark",
  p23WatermarkNotFound: "No forensic export watermark matched that code.",
  p23WatermarkFoundTitle: "Watermark attributed",
  p23WatermarkActor: "Originating account",
  p23WatermarkKind: "Export kind",
  p23WatermarkCreatedAt: "Issued at (UTC)",
  p23WatermarkSha256: "Artifact SHA-256",
  p23WatermarkHeaderHint: "Every export carries a unique X-Ruvora-Watermark traceability code.",

  // #3 Admin IP/CIDR Allowlist + Anti-Self-Lockout Guard
  p23AdminIpTitle: "Administrator IP/CIDR Allowlist",
  p23AdminIpSub:
    "Restrict privileged /api/admin/* calls for your admin account to explicit IPv4/IPv6 CIDR blocks. Protected by a fail-closed Anti-Self-Lockout guard (HTTP 422).",
  p23AdminIpCurrentLabel: "Detected current IP",
  p23AdminIpTextareaLabel: "Allowed IPv4 / IPv6 CIDRs (one per line, leave empty to disable)",
  p23AdminIpTextareaPlaceholder: "127.0.0.1/32\n10.0.0.0/8",
  p23AdminIpReasonLabel: "Audit reason (min 6 chars)",
  p23AdminIpReasonPlaceholder: "Restrict admin console to office VPN egress",
  p23AdminIpAddCurrentBtn: "Add my current IP",
  p23AdminIpSaveBtn: "Save IP/CIDR allowlist",
  p23AdminIpSaved: "Admin IP/CIDR allowlist saved and enforced.",
  p23AdminIpOpenStatus: "Open (no CIDR filter active)",
  p23AdminIpActiveStatus: "{count} CIDR rule(s) enforced",
  p23ThreatCanaryTile: "Canary Honeytokens",
  p23ThreatAdminIpTile: "Admin IP Blocks",

  // #4 New-Device Step-Up Challenge & Trusted Devices
  p23DeviceStepUpTitle: "New-Device Step-Up & Trusted Devices",
  p23DeviceStepUpSub:
    "Require a 6-digit email OTP or TOTP code whenever your account signs in from an unrecognized browser/network fingerprint. Five failed attempts automatically revoke sessions.",
  p23DeviceStepUpToggle: "Require verification code on unrecognized devices",
  p23DeviceStepUpSaved: "New-Device Step-Up policy updated.",
  p23TrustedDevicesTitle: "Trusted devices",
  p23TrustedDevicesEmpty: "No trusted devices recorded yet.",
  p23TrustedDeviceCurrent: "Current device",
  p23TrustedDeviceLastSeen: "Last seen",
  p23TrustedDeviceRevoke: "Revoke device",
  p23TrustedDeviceRevoked: "Trusted device revoked. Next sign-in will require verification.",
  p23ChallengePageEyebrow: "ZERO-TRUST SIGN-IN VERIFICATION",
  p23ChallengePageTitle: "Confirm this new device",
  p23ChallengePageSub:
    "Your account requires step-up verification before trusting this browser. Enter the 6-digit code sent to your email or your TOTP authenticator code.",
  p23ChallengeDeviceLabel: "Detected device",
  p23ChallengeMethodEmail: "6-digit Email OTP",
  p23ChallengeMethodTotp: "Authenticator (TOTP)",
  p23ChallengeCodeLabel: "6-digit verification code",
  p23ChallengeSubmit: "Verify & trust this device",
  p23ChallengeMissingToken:
    "No active device verification challenge was found. Please sign in again.",
  p23ChallengeBackLogin: "Back to sign in",
  p23ChallengeDevHint:
    "Development tip: open Mail Outbox or run the verification check with your TOTP code.",

  // #5 Safe-GET "Not Me" Emergency Lock Page
  p23NotMeEyebrow: "SAFE-GET EMERGENCY SECURITY LINK",
  p23NotMeTitle: "Did you NOT initiate this security event?",
  p23NotMeReadOnlyNotice:
    "Safe-GET guarantee: opening this page does NOT modify your account (safe against automated email link scanners). Locking occurs only when you press the button below.",
  p23NotMeEventLabel: "Triggering security alert",
  p23NotMeIssuedLabel: "Alert issued (UTC)",
  p23NotMeExpiresLabel: "Link valid until (UTC)",
  p23NotMeLockBtn: "Yes — this was NOT me, lock my account immediately",
  p23NotMeLocking: "Locking account & revoking all sessions…",
  p23NotMeLockedTitle: "Account locked & protected",
  p23NotMeLockedBody:
    "Your account has been placed under emergency lock, {count} active session(s) were revoked, withdrawals are frozen, and any pending 24h guard relaxation was cancelled.",
  p23NotMeInvalidTitle: "Emergency link unavailable",
  p23NotMeInvalidBody:
    "This security alert link is invalid, has expired, or has already been used.",
  p23NotMeBackHome: "Return to Ruvora",
  p23NotMeViewStatus: "View system status",

  // #6 Proof of Liabilities (Merkle-Sum Tree BigInt)
  p23PolCardTitle: "Proof of Liabilities (Merkle-Sum Tree)",
  p23PolCardSub:
    "Privacy-preserving BigInt Merkle-Sum root proving total member balances without revealing any other member's identity or amount.",
  p23PolRootHashLabel: "Public Merkle-Sum Root",
  p23PolTotalLabel: "Total Member Liabilities (EUR)",
  p23PolAccountsLabel: "Included accounts",
  p23PolDownloadBtn: "Download my Proof of Liabilities (.json)",
  p23PolVerifyBtn: "Verify offline (/verify-receipt)",
  p23PolVerifySuccess: "Merkle-Sum Proof of Liabilities valid (non-negative BigInt sums verified)",
  p23PolVerifyFailure: "Merkle-Sum Proof of Liabilities invalid or tampered",
  p23PolVerifyLeafBalance: "Proven account balance",
  p23PolVerifyTotalPool: "Proven global liabilities root sum",
  p23PolVerifyDepth: "Sibling steps verified",
  p23PolStatusLink: "Verify my personal Proof of Liabilities",

  // #7 RFC 5545 Security & Withdrawal Guard Unlock Calendar (.ics)
  p23GuardIcsBtn: "Export unlock calendar (.ics)",
  p23GuardIcsHint:
    "RFC 5545 calendar covering 24h Banking Ratchet, 24h destination quarantine, and 60-min Anti-ATO cooldown (zero IBAN/PII).",

  // #8 Signed Creator Performance Attestation (0 EUR / 0 RU)
  p23CreatorAttTitle: "Signed Creator Performance Attestation",
  p23CreatorAttSub:
    "Shareable Ed25519 + SHA-256 proof of your verified audience, trust score, clicks, qualified sessions, and XP — disclosing 0 EUR balances and 0 private PII.",
  p23CreatorAttDownloadBtn: "Download Signed Attestation (.json)",
  p23CreatorAttVerifyBtn: "Verify in /verify-receipt",
  p23CreatorAttZeroEurBadge: "0 EUR / 0 RU · Zero PII",

  // #9 Public Sponsored Event Prize & Tier Simulator
  p23EventSimTitle: "Sponsored Event Prize & Tier Simulator",
  p23EventSimSub:
    "Pedagogical 10,000 bps (100.00%) BigInt largest-remainder prize split calculator. Illustrative only — generates 0 EUR and 0 RU.",
  p23EventSimPoolLabel: "Simulated Prize Pool (EUR)",
  p23EventSimPresetLabel: "Distribution preset",
  p23EventSimPresetTop1: "Winner Takes All (Top 1)",
  p23EventSimPresetTop3: "Podium (Top 3 · 50/30/20%)",
  p23EventSimPresetTop10: "Top 10 Leaderboard",
  p23EventSimPresetTop25: "Top 25 Community Pool",
  p23EventSimRankCol: "Rank / Tier",
  p23EventSimShareCol: "Share (bps)",
  p23EventSimPerWinnerCol: "Per Winner (EUR)",
  p23EventSimTierTotalCol: "Tier Total",
  p23EventSimExactInvariant: "Exact BigInt invariant: 10,000 bps = 100.00% · Remainder = 0.00 EUR",

  // #10 Advertiser Campaign Pre-Flight Readiness Score (0–100)
  p23PreflightTitle: "Campaign Pre-Flight Readiness",
  p23PreflightReady: "Ready for review",
  p23PreflightNeedsWork: "Recommended improvements",
  p23PreflightCritTitle: "Detailed campaign brief (>= 25 characters)",
  p23PreflightCritObjective: "Signed webhook / conversion tracking configured",
  p23PreflightCritBudget: "Sufficient funded capacity (>= 20 validations)",
  p23PreflightCritLanding: "Valid HTTPS destination URL",
  p23PreflightCritSchedule: "Coherent schedule / active window",
  p23PreflightCritTargeting: "Defined country or platform targeting",

  // #11 Customizable /app Cockpit (Essentiel vs Complet)
  p23CockpitModeLabel: "Cockpit view",
  p23CockpitModeEssential: "Essential",
  p23CockpitModeFull: "Full",
  p23CockpitEssentialBanner:
    "Essential cockpit active — showing your core 4-system KPIs and primary actions. Switch to Full anytime.",
  p23CmdToggleCockpit: "Toggle Cockpit mode (Essential / Full)",

  // #12 Sequential Prev/Next Navigation (.seq-nav)
  p23SeqNavAria: "Sequential navigation",
  p23SeqPrevOffer: "Previous offer",
  p23SeqNextOffer: "Next offer",
  p23SeqPrevEvent: "Previous event",
  p23SeqNextEvent: "Next event",
  p23SeqHint: "Alt+← / Alt+→",

  // #13 Live Merkle Freshness Pill in Footer
  p23FooterMerklePill: "Merkle #{seq} · SUM=0",
  p23FooterMerklePending: "Ledger SUM=0 · Verified",
  p23FooterMerkleAria: "Inspect public RFC-6962 Merkle ledger checkpoint",

  // #14 Smart Cmd+K V8 Entity Jumps & G+M Shortcut
  p23CmdJumpGroup: "Smart Direct Jump",
  p23CmdJumpProfile: "Open public creator profile @{handle}",
  p23CmdJumpWatermark: "Attribute Forensic Watermark {code}",
  p23CmdJumpPol: "Proof of Liabilities (Merkle-Sum) & /verify-receipt",
  p23CmdJumpCanary: "Canary Honeytokens & Watch-Only View Keys",
  p23CmdJumpMonetization: "Creator Monetization & Performance Attestation",
  p23ShortcutGoMonetization: "Go to Creator Monetization",

  // #15 Mobile Collapsible Form Sections & Safe-Area Sticky Bar
  p23MobileSectionToggle: "Toggle section",
  p23MobileStickySaveHint: "Unsaved changes ready",
};

export const pass23Fr: Record<keyof typeof pass23En, string> = {
  // #1 Canary Honeytokens on Watch-Only View Keys
  p23CanaryToggleLabel: "Créer en tant que Canary Honeytoken (leurre anti-intrusion)",
  p23CanaryAutoFreezeLabel: "Verrouillage Panic Lock automatique dès qu'un leurre est utilisé",
  p23CanaryHelp:
    "Indiscernable d'une vraie clé d'audit (ruv_vk_...). Tout appel renvoie un HTTP 401 neutre tout en déclenchant une alerte silencieuse, un AuditLog et un verrouillage optionnel immédiat.",
  p23CanaryBadge: "Leurre Canary",
  p23CanaryAutoFreezeBadge: "Auto-Gel",
  p23CanaryTrippedBadge: "Déclenché ({count}×)",
  p23CanaryLastTripped: "Dernier déclenchement le {date}",
  p23CanaryCreatedNotice:
    "Canary Honeytoken créé. Placez-le comme leurre : toute présentation non autorisée vous alerte silencieusement en renvoyant un 401 neutre.",
  notifCanaryHoneytokenTripped:
    "ALERTE : Le Canary Honeytoken {prefix}... a été présenté à l'API View Key.",

  // #2 Forensic Export Watermarks & Admin Attribution
  p23WatermarkSectionTitle: "Attribution des Filigranes Forensiques (FWM)",
  p23WatermarkSectionSub:
    "Recherchez n'importe quel code X-Ruvora-Watermark (FWM-...) apposé sur un export financier, RGPD ou d'audit pour identifier le compte émetteur et son empreinte SHA-256.",
  p23WatermarkPlaceholder: "FWM-A1B2C3D4E5F6",
  p23WatermarkLookupBtn: "Attribuer le filigrane",
  p23WatermarkNotFound: "Aucun filigrane forensique ne correspond à ce code.",
  p23WatermarkFoundTitle: "Filigrane attribué",
  p23WatermarkActor: "Compte émetteur",
  p23WatermarkKind: "Type d'export",
  p23WatermarkCreatedAt: "Émis le (UTC)",
  p23WatermarkSha256: "SHA-256 de l'artefact",
  p23WatermarkHeaderHint: "Chaque export intègre un code de traçabilité unique X-Ruvora-Watermark.",

  // #3 Admin IP/CIDR Allowlist + Anti-Self-Lockout Guard
  p23AdminIpTitle: "Liste blanche IP/CIDR Administrateur",
  p23AdminIpSub:
    "Restreignez les appels privilégiés /api/admin/* de votre compte administrateur à des plages IPv4/IPv6 CIDR explicites. Protégé par un garde-fou anti-auto-blocage (HTTP 422).",
  p23AdminIpCurrentLabel: "IP actuelle détectée",
  p23AdminIpTextareaLabel:
    "Plages IPv4 / IPv6 CIDR autorisées (une par ligne, vide pour désactiver)",
  p23AdminIpTextareaPlaceholder: "127.0.0.1/32\n10.0.0.0/8",
  p23AdminIpReasonLabel: "Motif d'audit (min. 6 caractères)",
  p23AdminIpReasonPlaceholder: "Restreindre la console admin au VPN du bureau",
  p23AdminIpAddCurrentBtn: "Ajouter mon IP actuelle",
  p23AdminIpSaveBtn: "Enregistrer la liste blanche IP/CIDR",
  p23AdminIpSaved: "Liste blanche IP/CIDR administrateur enregistrée et active.",
  p23AdminIpOpenStatus: "Ouverte (aucun filtre CIDR actif)",
  p23AdminIpActiveStatus: "{count} règle(s) CIDR appliquée(s)",
  p23ThreatCanaryTile: "Canary Honeytokens",
  p23ThreatAdminIpTile: "Blocages IP Admin",

  // #4 New-Device Step-Up Challenge & Trusted Devices
  p23DeviceStepUpTitle: "Vérification Nouvel Appareil & Appareils de Confiance",
  p23DeviceStepUpSub:
    "Exigez un code OTP e-mail à 6 chiffres ou un code TOTP à chaque connexion depuis une empreinte navigateur/réseau inconnue. Cinq échecs révoquent automatiquement vos sessions.",
  p23DeviceStepUpToggle: "Exiger un code de vérification sur tout nouvel appareil",
  p23DeviceStepUpSaved: "Politique de vérification nouvel appareil mise à jour.",
  p23TrustedDevicesTitle: "Appareils de confiance",
  p23TrustedDevicesEmpty: "Aucun appareil de confiance enregistré.",
  p23TrustedDeviceCurrent: "Appareil actuel",
  p23TrustedDeviceLastSeen: "Dernière activité",
  p23TrustedDeviceRevoke: "Révoquer l'appareil",
  p23TrustedDeviceRevoked: "Appareil révoqué. La prochaine connexion demandera une vérification.",
  p23ChallengePageEyebrow: "VÉRIFICATION CONNEXION ZERO-TRUST",
  p23ChallengePageTitle: "Confirmez ce nouvel appareil",
  p23ChallengePageSub:
    "Votre compte exige une vérification renforcée avant d'approuver ce navigateur. Saisissez le code à 6 chiffres envoyé par e-mail ou votre code TOTP.",
  p23ChallengeDeviceLabel: "Appareil détecté",
  p23ChallengeMethodEmail: "Code OTP e-mail (6 chiffres)",
  p23ChallengeMethodTotp: "Authentificateur (TOTP)",
  p23ChallengeCodeLabel: "Code de vérification à 6 chiffres",
  p23ChallengeSubmit: "Vérifier et approuver cet appareil",
  p23ChallengeMissingToken: "Aucun défi de vérification actif trouvé. Veuillez vous reconnecter.",
  p23ChallengeBackLogin: "Retour à la connexion",
  p23ChallengeDevHint:
    "Astuce développement : consultez la boîte de sortie e-mail ou utilisez votre code TOTP.",

  // #5 Safe-GET "Not Me" Emergency Lock Page
  p23NotMeEyebrow: "LIEN D'URGENCE SAFE-GET",
  p23NotMeTitle: "N'êtes-vous PAS à l'origine de cette alerte ?",
  p23NotMeReadOnlyNotice:
    "Garantie Safe-GET : l'ouverture de cette page ne modifie PAS votre compte (protégé contre les scanners automatiques d'e-mails). Le verrouillage ne s'exécute qu'après confirmation ci-dessous.",
  p23NotMeEventLabel: "Événement de sécurité déclencheur",
  p23NotMeIssuedLabel: "Alerte émise le (UTC)",
  p23NotMeExpiresLabel: "Lien valide jusqu'au (UTC)",
  p23NotMeLockBtn: "Oui — ce n'était PAS moi, verrouiller mon compte immédiatement",
  p23NotMeLocking: "Verrouillage du compte et révocation des sessions…",
  p23NotMeLockedTitle: "Compte verrouillé et protégé",
  p23NotMeLockedBody:
    "Votre compte est placé en verrouillage d'urgence, {count} session(s) active(s) ont été révoquées, les retraits sont gelés et tout assouplissement 24 h en attente a été annulé.",
  p23NotMeInvalidTitle: "Lien d'urgence indisponible",
  p23NotMeInvalidBody: "Ce lien d'alerte de sécurité est invalide, expiré ou a déjà été utilisé.",
  p23NotMeBackHome: "Retour sur Ruvora",
  p23NotMeViewStatus: "Voir le statut système",

  // #6 Proof of Liabilities (Merkle-Sum Tree BigInt)
  p23PolCardTitle: "Preuve de Passif (Arbre Merkle-Sum)",
  p23PolCardSub:
    "Racine Merkle-Sum BigInt préservant la confidentialité : prouve la somme exacte des soldes membres sans jamais exposer l'identité ni le solde d'autrui.",
  p23PolRootHashLabel: "Racine Merkle-Sum publique",
  p23PolTotalLabel: "Passif total des membres (EUR)",
  p23PolAccountsLabel: "Comptes inclus",
  p23PolDownloadBtn: "Télécharger ma Preuve de Passif (.json)",
  p23PolVerifyBtn: "Vérifier hors-ligne (/verify-receipt)",
  p23PolVerifySuccess: "Preuve de Passif Merkle-Sum valide (sommes BigInt non négatives vérifiées)",
  p23PolVerifyFailure: "Preuve de Passif Merkle-Sum invalide ou altérée",
  p23PolVerifyLeafBalance: "Solde personnel prouvé",
  p23PolVerifyTotalPool: "Somme racine globale prouvée",
  p23PolVerifyDepth: "Niveaux vérifiés",
  p23PolStatusLink: "Vérifier ma Preuve de Passif personnelle",

  // #7 RFC 5545 Security & Withdrawal Guard Unlock Calendar (.ics)
  p23GuardIcsBtn: "Exporter le calendrier des verrous (.ics)",
  p23GuardIcsHint:
    "Calendrier RFC 5545 couvrant le cliquet bancaire 24 h, la quarantaine 24 h des destinations et le verrou Anti-ATO 60 min (zéro IBAN/PII).",

  // #8 Signed Creator Performance Attestation (0 EUR / 0 RU)
  p23CreatorAttTitle: "Attestation Signée de Performance Créateur",
  p23CreatorAttSub:
    "Preuve Ed25519 + SHA-256 partageable aux marques (audience vérifiée, score de fiabilité, clics, sessions qualifiées, XP) sans exposer 1 centime ni donnée personnelle.",
  p23CreatorAttDownloadBtn: "Télécharger l'Attestation Signée (.json)",
  p23CreatorAttVerifyBtn: "Vérifier sur /verify-receipt",
  p23CreatorAttZeroEurBadge: "0 EUR / 0 RU · Zéro PII",

  // #9 Public Sponsored Event Prize & Tier Simulator
  p23EventSimTitle: "Simulateur de Dotation & Paliers d'Événement Sponsorisé",
  p23EventSimSub:
    "Calculateur pédagogique exact en 10 000 bps (100,00 %) avec méthode du plus fort reste BigInt. Illustratif uniquement — génère 0 EUR et 0 RU.",
  p23EventSimPoolLabel: "Dotation simulée (EUR)",
  p23EventSimPresetLabel: "Modèle de répartition",
  p23EventSimPresetTop1: "Vainqueur unique (Top 1)",
  p23EventSimPresetTop3: "Podium (Top 3 · 50/30/20 %)",
  p23EventSimPresetTop10: "Classement Top 10",
  p23EventSimPresetTop25: "Communauté Top 25",
  p23EventSimRankCol: "Rang / Palier",
  p23EventSimShareCol: "Part (bps)",
  p23EventSimPerWinnerCol: "Par gagnant (EUR)",
  p23EventSimTierTotalCol: "Total palier",
  p23EventSimExactInvariant: "Invariant BigInt exact : 10 000 bps = 100,00 % · Reste = 0,00 EUR",

  // #10 Advertiser Campaign Pre-Flight Readiness Score (0–100)
  p23PreflightTitle: "Score de Pré-Validation Campagne",
  p23PreflightReady: "Prête pour soumission",
  p23PreflightNeedsWork: "Points à compléter",
  p23PreflightCritTitle: "Brief de campagne détaillé (>= 25 caractères)",
  p23PreflightCritObjective: "Webhook signé / suivi de conversion configuré",
  p23PreflightCritBudget: "Capacité financée suffisante (>= 20 validations)",
  p23PreflightCritLanding: "URL de destination HTTPS valide",
  p23PreflightCritSchedule: "Calendrier cohérent",
  p23PreflightCritTargeting: "Pays ou plateformes ciblés précisés",

  // #11 Customizable /app Cockpit (Essentiel vs Complet)
  p23CockpitModeLabel: "Mode Cockpit",
  p23CockpitModeEssential: "Essentiel",
  p23CockpitModeFull: "Complet",
  p23CockpitEssentialBanner:
    "Mode Essentiel actif — affiche vos 4 indicateurs clés et actions principales. Basculez en mode Complet à tout moment.",
  p23CmdToggleCockpit: "Basculer le mode Cockpit (Essentiel / Complet)",

  // #12 Sequential Prev/Next Navigation (.seq-nav)
  p23SeqNavAria: "Navigation séquentielle",
  p23SeqPrevOffer: "Offre précédente",
  p23SeqNextOffer: "Offre suivante",
  p23SeqPrevEvent: "Événement précédent",
  p23SeqNextEvent: "Événement suivant",
  p23SeqHint: "Alt+← / Alt+→",

  // #13 Live Merkle Freshness Pill in Footer
  p23FooterMerklePill: "Merkle #{seq} · SUM=0",
  p23FooterMerklePending: "Grand livre SUM=0 · Vérifié",
  p23FooterMerkleAria: "Inspecter le checkpoint Merkle RFC-6962 public",

  // #14 Smart Cmd+K V8 Entity Jumps & G+M Shortcut
  p23CmdJumpGroup: "Saut direct intelligent",
  p23CmdJumpProfile: "Ouvrir le profil créateur @{handle}",
  p23CmdJumpWatermark: "Attribuer le filigrane forensique {code}",
  p23CmdJumpPol: "Preuve de Passif (Merkle-Sum) & /verify-receipt",
  p23CmdJumpCanary: "Canary Honeytokens & Clés d'Audit",
  p23CmdJumpMonetization: "Monétisation Créateur & Attestation Performance",
  p23ShortcutGoMonetization: "Aller à Monétisation Créateur",

  // #15 Mobile Collapsible Form Sections & Safe-Area Sticky Bar
  p23MobileSectionToggle: "Replier / déplier la section",
  p23MobileStickySaveHint: "Modifications prêtes à enregistrer",
};
