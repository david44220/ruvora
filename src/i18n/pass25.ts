export const pass25En = {
  // #1 Travel / Vacation Vault Lock
  p25TravelLockTitle: "Travel Vault Lock",
  p25TravelLockTip:
    "Temporarily puts sensitive account mutations in read-only mode (24h–14d): payouts, destinations, view keys, campaign funding, and erasure. Early lift requires a 12h ratchet or Passkey + fresh MFA.",
  p25TravelLockStatusActive: "Active",
  p25TravelLockStatusScheduled: "12h lift scheduled",
  p25TravelLockStatusOff: "Inactive",
  p25TravelLockDurationLabel: "Lock duration",
  p25TravelLockDuration24: "24 hours",
  p25TravelLockDuration72: "3 days (72h)",
  p25TravelLockDuration168: "7 days (168h)",
  p25TravelLockDuration336: "14 days (336h)",
  p25TravelLockReasonLabel: "Reason (optional)",
  p25TravelLockReasonPlaceholder: "e.g. Vacation / international travel",
  p25TravelLockActivateBtn: "Activate Travel Lock",
  p25TravelLockScheduleLiftBtn: "Schedule 12h lift",
  p25TravelLockCancelLiftBtn: "Cancel scheduled lift",
  p25TravelLockImmediateLiftBtn: "Lift now (Passkey + MFA)",
  p25TravelLockUntilLabel: "Protected until",
  p25TravelLockLiftAtLabel: "Scheduled lift",
  p25TravelLockActivatedMsg: "Travel Vault Lock activated.",
  p25TravelLockLiftScheduledMsg: "12-hour early lift scheduled.",
  p25TravelLockLiftCancelledMsg: "Scheduled lift cancelled.",
  p25TravelLockLiftedMsg: "Travel Vault Lock lifted.",
  p25NotifTravelLockActivated: "Travel Vault Lock activated until {until} UTC",
  p25NotifTravelLockLifted: "Travel Vault Lock lifted",

  // #2 Member Personal IP/CIDR Allowlist
  p25MemberIpTitle: "Personal IP / CIDR Allowlist",
  p25MemberIpTip:
    "Restricts sign-in and authenticated API calls to your trusted IPv4/IPv6 addresses or CIDR blocks. Anti-self-lockout prevents omitting your current IP, and a verified password reset auto-clears the list.",
  p25MemberIpCurrentLabel: "Current IP",
  p25MemberIpAddCurrentBtn: "+ Add current IP",
  p25MemberIpEntriesPlaceholder: "One IPv4, IPv6, or CIDR per line (leave empty to disable)",
  p25MemberIpSaveBtn: "Save IP allowlist",
  p25MemberIpSavedMsg: "Personal IP allowlist updated.",
  p25MemberIpActiveBadge: "IP allowlist active",
  p25MemberIpOpenBadge: "Any network allowed",

  // #3 Withdrawal Guard V2 (maxSingleMinor + Lookalike + Structuring)
  p25GuardMaxSingleLabel: "Per-withdrawal cap (EUR)",
  p25GuardMaxSinglePlaceholder: "e.g. 250.00 (optional)",
  p25LookalikeConfirmLabel: "Lookalike confirmation (last 4 characters)",
  p25LookalikeConfirmPlaceholder: "e.g. 1239",
  p25RadarStructuringLabel: "Structuring blocks",
  p25RadarMemberIpLabel: "Member IP blocks",

  // #4 Selective Session Revocation & High-Risk Filter
  p25SessionRevokeSelectedBtn: "Revoke selected",
  p25SessionRevokedSelectedMsg: "Selected sessions revoked.",
  p25ActivityFilterAll: "All events",
  p25ActivityFilterHigh: "High risk",
  p25SessionSelectAria: "Select session",

  // #5 Global Blocked Domains & IDN Homoglyph
  p25BlockedDomainsTitle: "Global Blocked Domains",
  p25BlockedDomainsTip:
    "Domains listed here are rejected fail-closed across campaign URLs, creator bio links, and URL pre-flight checks alongside automatic mixed-script IDN homoglyph detection.",
  p25BlockedDomainsInputLabel: "Domain to block",
  p25BlockedDomainsPlaceholder: "e.g. phishing-domain.example",
  p25BlockedDomainsReasonLabel: "Security reason",
  p25BlockedDomainsReasonPlaceholder: "e.g. Confirmed phishing or malware host",
  p25BlockedDomainsAddBtn: "Block domain",
  p25BlockedDomainsRemoveBtn: "Remove",
  p25BlockedDomainsEmpty: "No blocked domains configured.",
  p25BlockedDomainsAddedMsg: "Domain added to global blocklist.",
  p25BlockedDomainsRemovedMsg: "Domain removed from blocklist.",

  // #6 Read-Only Account Closure Pre-Flight
  p25ClosureTitle: "Closure Pre-Flight (Read-Only)",
  p25ClosureTip:
    "Runs a zero-write check before GDPR Article 17 erasure to surface open payouts, Travel Lock, active campaigns, or remaining balances.",
  p25ClosureCheckBtn: "Run pre-flight check",
  p25ClosureEligibleBadge: "Ready for erasure",
  p25ClosureBlockedBadge: "Action required first",
  p25ClosureCheckNotAdmin: "Non-admin account",
  p25ClosureCheckNoPayouts: "No pending payouts",
  p25ClosureCheckNoTravelLock: "Travel Lock inactive",
  p25ClosureCheckNoCampaigns: "No active campaigns",
  p25ClosureCheckNoEvents: "No live events",
  p25ClosureCheckZeroBalance: "Balance settled (0.00 € recommended)",

  // #7 Cold Recovery Kit PDF
  p25RecoveryKitBtn: "Cold Recovery Kit (.pdf)",
  p25RecoveryKitTip:
    "Printable zero-secret archival PDF listing your account ID, active guards, Ed25519 key fingerprint, and emergency recovery playbook. Contains zero passwords, TOTP secrets, or recovery codes.",

  // #8 Read-Only Withdrawal Guard Dry-Run Simulator
  p25SimTitle: "Withdrawal Guard Simulator (Read-Only)",
  p25SimTip:
    "Tests a hypothetical EUR amount and destination against all 8 real server security guards with strictly 0 database writes.",
  p25SimAmountLabel: "Amount (EUR)",
  p25SimDestLabel: "Destination account / IBAN",
  p25SimRunBtn: "Simulate withdrawal",
  p25SimWouldAllow: "Would pass all guards",
  p25SimWouldBlock: "Would be blocked",
  p25SimZeroWritesBadge: "0 DB writes",

  // #9 Staff User 360 Dossier & Signed Backup Attestation
  p25BackupAttTitle: "Signed Backup & Schema Attestation",
  p25BackupAttTip:
    "Exports a zero-PII Ed25519-signed attestation (ruvora.backup_attestation.v1) proving applied SQL migrations, schema fingerprint, zero-sum ledger balance, and Merkle checkpoint.",
  p25BackupAttDownloadBtn: "Download Backup Attestation (.json)",
  p25DossierTitle: "Staff User 360° Dossier (Zero-Secret)",
  p25DossierTip:
    "Watermarked, Ed25519-signed account overview for support/risk audits. Excludes all password hashes, TOTP secrets, recovery codes, and ciphertexts.",
  p25DossierInputPlaceholder: "User ID or @handle (e.g. @mira)",
  p25DossierJsonBtn: "Dossier .json",
  p25DossierPdfBtn: "Dossier .pdf",

  // #10 Offline Batch Multi-Artifact Verifier & Anti-Rollback Comparator (A -> B)
  p25BatchVerifyTitle: "Batch Multi-Artifact Verifier (2–20 JSON)",
  p25BatchVerifyTip:
    "Verifies up to 20 exported Ruvora JSON artifacts simultaneously 100% offline in WebCrypto with zero network calls.",
  p25BatchVerifySelectBtn: "Select 2–20 JSON files",
  p25BatchVerifySummary: "Verified offline",
  p25RollbackTitle: "Checkpoint Anti-Rollback Comparator (A → B)",
  p25RollbackTip:
    "Compares an older Merkle checkpoint (A) against a newer checkpoint (B) 100% offline to prove monotonic progression and hash-chain continuity with zero rollback.",
  p25RollbackLabelA: "Checkpoint A (older JSON)",
  p25RollbackLabelB: "Checkpoint B (newer JSON)",
  p25RollbackCompareBtn: "Verify progression A → B",
  p25RollbackPassBadge: "Monotonic progression verified",
  p25RollbackFailBadge: "Rollback or chain break detected",

  // #11 Wallet Period-over-Period N vs N-1 & Advertiser Multi-Horizon Runway
  p25PeriodDeltaTitle: "30-Day Period Delta (N vs N-1)",
  p25PeriodDeltaMoney: "EUR Net (30d)",
  p25PeriodDeltaRu: "RU Validated (30d)",
  p25PeriodDeltaXp: "XP Earned (30d)",
  p25PeriodDeltaPrev: "Prev 30d",
  p25Horizon7d: "7d",
  p25Horizon30d: "30d",
  p25Horizon90d: "90d",
  p25HorizonBurnRate: "Daily burn rate",
  p25HorizonEscrow: "Remaining escrow",
  p25HorizonRunway: "Est. runway",
  p25HorizonRunwayDays: "days",
  p25HorizonRunwayIdle: "No burn",

  // #12, #13, #14, #15 Clarity & Pro Ergonomics
  p25TableCompactLabel: "Compact",
  p25TableFullLabel: "Full",
  p25FilterResetLabel: "Reset filters",
  p25UnsavedPillLabel: "Unsaved changes",
  p25SlaFresh: "< 6h",
  p25SlaAging: "6–24h",
  p25SlaOverdue: "> 24h",
  p25QueueJkHint: "Keys J / K to step queue",
  p25CmdkRecentSection: "Recent pages",
  p25CmdkPrefixHint: "Prefixes: @sec · @wallet · @admin · @verify",
  p25CmdkTravelLock: "Travel Vault Lock & Member IP Allowlist",
  p25CmdkRecoveryKit: "Download Cold Recovery Kit (.pdf)",
  p25CmdkClosureCheck: "Run Closure Pre-Flight Check",
  p25CmdkGuardSim: "Simulate Withdrawal Guard (Dry-Run)",
  p25CmdkBatchVerify: "Batch Verifier & Checkpoint Anti-Rollback",
  p25CmdkBlockedDomains: "Admin Blocked Domains & Backup Attestation",
  p25CmdkToggleCompact: "Toggle Compact / Full Table Columns",
} as const;

export const pass25Fr: Record<keyof typeof pass25En, string> = {
  // #1 Travel / Vacation Vault Lock
  p25TravelLockTitle: "Verrou Voyage (Lecture seule)",
  p25TravelLockTip:
    "Protège temporairement le compte en lecture seule (24 h à 14 j) : bloque retraits, destinations bancaires, clés watch-only, financement campagnes et clôture. Levée anticipée sous cliquet 12 h ou immédiate via Passkey + MFA frais.",
  p25TravelLockStatusActive: "Actif",
  p25TravelLockStatusScheduled: "Levée 12 h planifiée",
  p25TravelLockStatusOff: "Inactif",
  p25TravelLockDurationLabel: "Durée du verrou",
  p25TravelLockDuration24: "24 heures",
  p25TravelLockDuration72: "3 jours (72 h)",
  p25TravelLockDuration168: "7 jours (168 h)",
  p25TravelLockDuration336: "14 jours (336 h)",
  p25TravelLockReasonLabel: "Motif (optionnel)",
  p25TravelLockReasonPlaceholder: "ex. Vacances / déplacement à l'étranger",
  p25TravelLockActivateBtn: "Activer le Verrou Voyage",
  p25TravelLockScheduleLiftBtn: "Planifier la levée (12 h)",
  p25TravelLockCancelLiftBtn: "Annuler la levée",
  p25TravelLockImmediateLiftBtn: "Lever maintenant (Passkey + MFA)",
  p25TravelLockUntilLabel: "Protégé jusqu'au",
  p25TravelLockLiftAtLabel: "Levée prévue le",
  p25TravelLockActivatedMsg: "Verrou Voyage activé.",
  p25TravelLockLiftScheduledMsg: "Levée anticipée planifiée (délai 12 h).",
  p25TravelLockLiftCancelledMsg: "Levée planifiée annulée.",
  p25TravelLockLiftedMsg: "Verrou Voyage levé.",
  p25NotifTravelLockActivated: "Verrou Voyage activé jusqu'au {until} UTC",
  p25NotifTravelLockLifted: "Verrou Voyage levé",

  // #2 Member Personal IP/CIDR Allowlist
  p25MemberIpTitle: "Liste blanche IP / CIDR personnelle",
  p25MemberIpTip:
    "Limite la connexion et les appels authentifiés à vos IPv4/IPv6 ou blocs CIDR de confiance. Garde-fou anti-auto-blocage sur votre IP actuelle et effacement automatique en cas de réinitialisation de mot de passe vérifiée.",
  p25MemberIpCurrentLabel: "IP actuelle",
  p25MemberIpAddCurrentBtn: "+ Ajouter mon IP",
  p25MemberIpEntriesPlaceholder: "Une IPv4, IPv6 ou CIDR par ligne (vide = désactivé)",
  p25MemberIpSaveBtn: "Enregistrer la liste IP",
  p25MemberIpSavedMsg: "Liste blanche IP personnelle enregistrée.",
  p25MemberIpActiveBadge: "Liste IP active",
  p25MemberIpOpenBadge: "Tout réseau autorisé",

  // #3 Withdrawal Guard V2 (maxSingleMinor + Lookalike + Structuring)
  p25GuardMaxSingleLabel: "Plafond par retrait (EUR)",
  p25GuardMaxSinglePlaceholder: "ex. 250.00 (optionnel)",
  p25LookalikeConfirmLabel: "Confirmation sosie (4 derniers caractères)",
  p25LookalikeConfirmPlaceholder: "ex. 1239",
  p25RadarStructuringLabel: "Blocages structuration",
  p25RadarMemberIpLabel: "Blocages IP membre",

  // #4 Selective Session Revocation & High-Risk Filter
  p25SessionRevokeSelectedBtn: "Révoquer la sélection",
  p25SessionRevokedSelectedMsg: "Sessions sélectionnées révoquées.",
  p25ActivityFilterAll: "Tous",
  p25ActivityFilterHigh: "Risque élevé",
  p25SessionSelectAria: "Sélectionner la session",

  // #5 Global Blocked Domains & IDN Homoglyph
  p25BlockedDomainsTitle: "Domaines bloqués globalement",
  p25BlockedDomainsTip:
    "Les domaines listés ici sont rejetés fail-closed sur les campagnes, liens bio et pré-vols URL, en complément du bouclier homoglyphe IDN mixte.",
  p25BlockedDomainsInputLabel: "Domaine à bloquer",
  p25BlockedDomainsPlaceholder: "ex. phishing-domaine.example",
  p25BlockedDomainsReasonLabel: "Motif sécurité",
  p25BlockedDomainsReasonPlaceholder: "ex. Phishing confirmé ou domaine malveillant",
  p25BlockedDomainsAddBtn: "Bloquer le domaine",
  p25BlockedDomainsRemoveBtn: "Retirer",
  p25BlockedDomainsEmpty: "Aucun domaine bloqué configuré.",
  p25BlockedDomainsAddedMsg: "Domaine ajouté à la liste de blocage globale.",
  p25BlockedDomainsRemovedMsg: "Domaine retiré de la liste de blocage.",

  // #6 Read-Only Account Closure Pre-Flight
  p25ClosureTitle: "Pré-vol Clôture (Lecture seule)",
  p25ClosureTip:
    "Contrôle sans aucune écriture avant effacement RGPD Art. 17 : vérifie retraits en cours, Verrou Voyage, campagnes actives et solde restant.",
  p25ClosureCheckBtn: "Lancer le pré-vol",
  p25ClosureEligibleBadge: "Éligible à la clôture",
  p25ClosureBlockedBadge: "Prérequis à régler",
  p25ClosureCheckNotAdmin: "Compte non-administrateur",
  p25ClosureCheckNoPayouts: "Aucun retrait en attente",
  p25ClosureCheckNoTravelLock: "Verrou Voyage inactif",
  p25ClosureCheckNoCampaigns: "Aucune campagne active",
  p25ClosureCheckNoEvents: "Aucun événement en cours",
  p25ClosureCheckZeroBalance: "Solde à 0,00 € recommandé",

  // #7 Cold Recovery Kit PDF
  p25RecoveryKitBtn: "Kit de récupération à froid (.pdf)",
  p25RecoveryKitTip:
    "Fiche PDF archivistique imprimable strictement zéro-secret : ID compte, verrous actifs, empreinte Ed25519 et procédure d'urgence. Aucun mot de passe, secret TOTP ni code de secours.",

  // #8 Read-Only Withdrawal Guard Dry-Run Simulator
  p25SimTitle: "Simulateur Garde-Fou Retrait (À blanc)",
  p25SimTip:
    "Teste un montant EUR et une destination contre les 8 garde-fous serveur réels avec strictement 0 écriture en base.",
  p25SimAmountLabel: "Montant (EUR)",
  p25SimDestLabel: "Compte / IBAN de destination",
  p25SimRunBtn: "Simuler le retrait",
  p25SimWouldAllow: "Passerait tous les garde-fous",
  p25SimWouldBlock: "Serait bloqué",
  p25SimZeroWritesBadge: "0 écriture BDD",

  // #9 Staff User 360 Dossier & Signed Backup Attestation
  p25BackupAttTitle: "Attestation Signée Sauvegarde & Schéma",
  p25BackupAttTip:
    "Exporte une attestation zéro-PII signée Ed25519 (ruvora.backup_attestation.v1) prouvant les migrations SQL appliquées, l'empreinte schéma, la somme nulle du registre et le checkpoint Merkle.",
  p25BackupAttDownloadBtn: "Télécharger Attestation Sauvegarde (.json)",
  p25DossierTitle: "Dossier 360° Utilisateur Staff (Zéro-Secret)",
  p25DossierTip:
    "Synthèse filigranée et signée Ed25519 pour audit support/risque. Exclut tous les hash de mots de passe, secrets TOTP, codes de secours et textes chiffrés.",
  p25DossierInputPlaceholder: "ID utilisateur ou @handle (ex. @mira)",
  p25DossierJsonBtn: "Dossier .json",
  p25DossierPdfBtn: "Dossier .pdf",

  // #10 Offline Batch Multi-Artifact Verifier & Anti-Rollback Comparator (A -> B)
  p25BatchVerifyTitle: "Vérificateur Multi-Artefacts par Lot (2–20 JSON)",
  p25BatchVerifyTip:
    "Vérifie jusqu'à 20 artefacts JSON Ruvora simultanément 100 % hors-ligne via WebCrypto, sans aucun appel réseau.",
  p25BatchVerifySelectBtn: "Sélectionner 2 à 20 fichiers JSON",
  p25BatchVerifySummary: "Vérifiés hors-ligne",
  p25RollbackTitle: "Comparateur Anti-Rollback Checkpoints (A → B)",
  p25RollbackTip:
    "Compare un checkpoint Merkle ancien (A) et un plus récent (B) 100 % hors-ligne pour prouver la progression monotone et la continuité de la chaîne sans retour arrière.",
  p25RollbackLabelA: "Checkpoint A (JSON ancien)",
  p25RollbackLabelB: "Checkpoint B (JSON récent)",
  p25RollbackCompareBtn: "Vérifier la progression A → B",
  p25RollbackPassBadge: "Progression monotone vérifiée",
  p25RollbackFailBadge: "Rollback ou rupture de chaîne détecté",

  // #11 Wallet Period-over-Period N vs N-1 & Advertiser Multi-Horizon Runway
  p25PeriodDeltaTitle: "Comparatif 30 jours (N vs N-1)",
  p25PeriodDeltaMoney: "EUR Net (30 j)",
  p25PeriodDeltaRu: "RU Validées (30 j)",
  p25PeriodDeltaXp: "XP Gagnés (30 j)",
  p25PeriodDeltaPrev: "30 j préc.",
  p25Horizon7d: "7 j",
  p25Horizon30d: "30 j",
  p25Horizon90d: "90 j",
  p25HorizonBurnRate: "Rythme / jour",
  p25HorizonEscrow: "Séquestre restant",
  p25HorizonRunway: "Autonomie est.",
  p25HorizonRunwayDays: "jours",
  p25HorizonRunwayIdle: "Hors conso.",

  // #12, #13, #14, #15 Clarity & Pro Ergonomics
  p25TableCompactLabel: "Condensé",
  p25TableFullLabel: "Complet",
  p25FilterResetLabel: "Réinitialiser",
  p25UnsavedPillLabel: "Modifications non enregistrées",
  p25SlaFresh: "< 6 h",
  p25SlaAging: "6–24 h",
  p25SlaOverdue: "> 24 h",
  p25QueueJkHint: "Touches J / K pour parcourir la file",
  p25CmdkRecentSection: "Pages récentes",
  p25CmdkPrefixHint: "Préfixes : @sec · @wallet · @admin · @verify",
  p25CmdkTravelLock: "Verrou Voyage & Liste Blanche IP Membre",
  p25CmdkRecoveryKit: "Télécharger Kit de Récupération à Froid (.pdf)",
  p25CmdkClosureCheck: "Lancer le Pré-Vol Clôture de Compte",
  p25CmdkGuardSim: "Simuler le Garde-Fou Retrait (À blanc)",
  p25CmdkBatchVerify: "Vérificateur par Lot & Anti-Rollback A→B",
  p25CmdkBlockedDomains: "Domaines Bloqués Admin & Attestation Sauvegarde",
  p25CmdkToggleCompact: "Basculer Colonnes Tableaux Condensé / Complet",
};
