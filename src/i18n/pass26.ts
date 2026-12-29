export const pass26En = {
  // #1 & #2 Admin Threat Radar 12 Tiles (Concurrent IP-Jump & Export Burst)
  p26RadarIpJumps: "IP-Jumps (<15m)",
  p26RadarExportBursts: "Export bursts",
  p26NotifIpJumpTitle: "Unusual session network change detected (<15m)",

  // #3 Ed25519 SHA-256 Key Pinning + RFC 9530 Content-Digest
  p26KeyPinLabel: "Ed25519 key fingerprint (SHA-256)",
  p26KeyPinCopy: "Copy fingerprint",
  p26KeyPinCopied: "Copied",
  p26KeyPinInputLabel: "Pin expected Ed25519 SHA-256 fingerprint (optional)",
  p26KeyPinPlaceholder: "64-hex SPKI SHA-256 fingerprint",
  p26KeyPinMatched: "Pinned key matched",
  p26KeyPinMismatch: "Pinned key mismatch",
  p26KeyPinTip:
    "Compare the 64-hex SHA-256 digest of the Ed25519 SPKI public key against /.well-known/ruvora-signing-key.json to pin trust offline.",

  // #4 Signed Audit Chain Proof (17th schema)
  p26AuditChainTitle: "Signed Audit Chain Proof",
  p26AuditChainTip:
    "Zero-PII forward-chained SHA-256 hash proof over recent audit events, Ed25519-signed and verifiable offline in /verify-receipt.",
  p26AuditChainDownload: "Audit Chain Proof (.json)",
  p26AuditChainVerified: "Audit hash chain verified",
  p26AuditChainInvalid: "Audit hash chain broken",

  // #5 Read-Only Admin Security Policy Dry-Run Simulator (0 DB writes)
  p26PolicyDryRunTitle: "Security Policy Dry-Run",
  p26PolicyDryRunTip:
    "Simulates the blast radius of a security policy change in read-only mode (0 database writes, zero raw PII).",
  p26PolicyDryRunKindLabel: "Policy to simulate",
  p26PolicyKindBlockDomain: "Block a public domain",
  p26PolicyKindStructuring: "Withdrawal structuring cap",
  p26PolicyKindMemberIp: "Member IP allowlist snapshot",
  p26PolicyKindBreaker: "Trip Withdrawals Circuit Breaker",
  p26PolicyDryRunDomainPlaceholder: "suspicious-domain.example",
  p26PolicyDryRunCapLabel: "Max payouts / window",
  p26PolicyDryRunRunBtn: "Run read-only simulation",
  p26PolicyDryRunImpact: "Estimated impact",
  p26PolicyDryRunImpactLow: "Low",
  p26PolicyDryRunImpactMedium: "Medium",
  p26PolicyDryRunImpactHigh: "High",
  p26PolicyDryRunZeroWrites: "0 DB writes",
  p26DryRunFindingCampaigns: "Matching active or pending campaigns",
  p26DryRunFindingProfiles: "Matching creator bio profiles",
  p26DryRunFindingBlocklist: "Already listed in global blocklist",
  p26DryRunFindingExceedingCap: "Accounts exceeding cap in window",
  p26DryRunFindingRecentPayouts: "Recent payout requests in window",
  p26DryRunFindingActiveSessions: "Active authenticated sessions",
  p26DryRunFindingMemberCidr: "Accounts with personal IP allowlist",
  p26DryRunFindingIpJumps24h: "Concurrent IP-jumps detected (24h)",
  p26DryRunFindingOpenPayouts: "Open payout requests paused",
  p26DryRunFindingVerifiedAccounts: "Verified accounts affected",
  p26DryRunFindingBreakerActive: "Circuit breaker already active",

  // #6 Zero-Upload Document Anchor (18th schema)
  p26AnchorTitle: "Zero-Upload Document Anchors",
  p26AnchorTip:
    "Your file is hashed locally in your browser via WebCrypto SHA-256. Zero bytes leave your device; only the fingerprint is timestamped.",
  p26AnchorDropLabel: "Select a local file to hash (0 bytes uploaded)",
  p26AnchorLabelPlaceholder: "Anchor label (e.g. Brand brief v2)",
  p26AnchorCategoryLabel: "Category",
  p26AnchorCatContract: "Contract",
  p26AnchorCatBrief: "Brief",
  p26AnchorCatDeliverable: "Deliverable",
  p26AnchorCatEvidence: "Evidence",
  p26AnchorCatReceipt: "Receipt",
  p26AnchorNotePlaceholder: "Optional private note",
  p26AnchorCreateBtn: "Timestamp SHA-256",
  p26AnchorCertBtn: "Certificate (.json)",
  p26AnchorDeleteBtn: "Delete",
  p26AnchorEmpty: "No local document fingerprints anchored yet.",
  p26AnchorCreatedMsg: "SHA-256 fingerprint anchored (0 bytes uploaded).",
  p26AnchorDeletedMsg: "Document anchor removed.",
  p26AnchorVerifyLocalLabel: "Verify original local file against this certificate (0 upload)",
  p26AnchorFileMatched: "Original file SHA-256 matches certificate byte-for-byte",
  p26AnchorFileMismatch: "File SHA-256 does not match this certificate",

  // #7 Dispute Archival Transcript PDF
  p26DisputeTranscriptPdf: "Transcript (.pdf)",
  p26DisputeTranscriptRedactedHint: "Member copy (internal staff notes redacted)",

  // #8 Saved Offers Private Notes & CSV
  p26SavedNotePlaceholder: "Private note (only visible to you, max 300 chars)...",
  p26SavedNoteSaveBtn: "Save note",
  p26SavedNoteSavedMsg: "Private note saved.",
  p26SavedExportCsvBtn: "Export saved (.csv)",

  // #9 Agency Workspace Executive Digest
  p26DigestTitle: "Agency Executive Digest",
  p26DigestTip:
    "Multi-campaign budget, escrow, validated conversions, exact BigInt CPA and 7d runway summary (zero creator PII).",
  p26DigestPdfBtn: "Executive Digest (.pdf)",
  p26DigestCsvBtn: "Executive Digest (.csv)",

  // #10 Sponsored Event Pre-Flight Readiness (0–100)
  p26EventPreflightTitle: "Pre-Flight & Integrity Check",
  p26EventPreflightTip:
    "Read-only check covering dates, exact 10,000 bps tiers, escrow balance, URL safety/IDN and 2 independent MFA approvers.",
  p26EventPreflightRunBtn: "Run Pre-Flight",
  p26EventPreflightGradeReady: "Ready",
  p26EventPreflightGradeAttention: "Attention",
  p26EventPreflightGradeBlocked: "Blocked",
  p26EventCheckDates: "Event dates coherent (>= 1h, future end)",
  p26EventCheckTiers: "Prize tiers total exactly 10,000 bps",
  p26EventCheckEscrow: "Available EUR balance covers reserve",
  p26EventCheckUrl: "URLs pass Anti-SSRF, IDN & Blocked Domains",
  p26EventCheckApprovers: "At least 2 independent MFA admins active",
  p26EventCheckRules: "Title, summary & rules complete",

  // #12, #13, #14, #15 Calm UI: Security Accordions, Exports Menu, Safety Banner, Signal Glyphs, CmdK V11
  p26SecCollapseAll: "Compact view",
  p26SecExpandAll: "Expand all",
  p26SecBadgeActive: "Active",
  p26SecBadgeOff: "Inactive",
  p26SecBadgeReady: "Ready",
  p26ExportsMenuLabel: "Exports & Tools",
  p26SafetyBannerTravel: "Read-only Travel Vault Lock active",
  p26SafetyBannerBreaker: "Global Withdrawals Circuit Breaker active",
  p26SafetyBannerRatchet: "Withdrawal guard relaxation pending (24h ratchet)",
  p26SafetyBannerManage: "Manage",
  p26CmdDocumentAnchors: "Zero-Upload Document Anchors (SHA-256)",
  p26CmdAuditChainProof: "Signed Audit Chain Proof & Policy Dry-Run",
  p26CmdExecutiveDigest: "Agency Executive Digest (.pdf / .csv)",
  p26CmdKeyPinning: "Ed25519 Key Pinning & /verify-receipt",
} as const;

export const pass26Fr: Record<keyof typeof pass26En, string> = {
  // #1 & #2 Radar Menaces Admin 12 Tuiles (IP-Jump & Rafales d'exports)
  p26RadarIpJumps: "Sauts IP (<15m)",
  p26RadarExportBursts: "Rafales exports",
  p26NotifIpJumpTitle: "Changement réseau inhabituel détecté (<15m)",

  // #3 Épinglage Clé Ed25519 SHA-256 + RFC 9530 Content-Digest
  p26KeyPinLabel: "Empreinte clé Ed25519 (SHA-256)",
  p26KeyPinCopy: "Copier l’empreinte",
  p26KeyPinCopied: "Copié",
  p26KeyPinInputLabel: "Épingler l’empreinte Ed25519 SHA-256 attendue (optionnel)",
  p26KeyPinPlaceholder: "Empreinte SPKI SHA-256 (64 hex)",
  p26KeyPinMatched: "Clé épinglée conforme",
  p26KeyPinMismatch: "Clé épinglée non conforme",
  p26KeyPinTip:
    "Comparez l’empreinte SHA-256 (64 hex) de la clé publique SPKI Ed25519 avec /.well-known/ruvora-signing-key.json pour ancrer la confiance hors-ligne.",

  // #4 Preuve Signée de Chaîne d'Audit (17e schéma)
  p26AuditChainTitle: "Preuve de Chaîne d’Audit Signée",
  p26AuditChainTip:
    "Chaîne de hachage SHA-256 zéro-PII sur les événements d’audit récents, signée Ed25519 et vérifiable hors-ligne sur /verify-receipt.",
  p26AuditChainDownload: "Chaîne d’audit (.json)",
  p26AuditChainVerified: "Chaîne d’audit vérifiée",
  p26AuditChainInvalid: "Chaîne d’audit rompue",

  // #5 Simulateur Admin Politique Sécurité À Blanc (0 écriture BDD)
  p26PolicyDryRunTitle: "Simulateur Politique Sécurité",
  p26PolicyDryRunTip:
    "Simule l’impact d’une mesure de sécurité en lecture seule (0 écriture BDD, zéro PII brute).",
  p26PolicyDryRunKindLabel: "Politique à simuler",
  p26PolicyKindBlockDomain: "Bloquer un domaine public",
  p26PolicyKindStructuring: "Plafond anti-structuration retraits",
  p26PolicyKindMemberIp: "Instantané listes blanches IP membres",
  p26PolicyKindBreaker: "Déclencher le Disjoncteur Retraits",
  p26PolicyDryRunDomainPlaceholder: "domaine-suspect.example",
  p26PolicyDryRunCapLabel: "Max retraits / fenêtre",
  p26PolicyDryRunRunBtn: "Simuler à blanc",
  p26PolicyDryRunImpact: "Impact estimé",
  p26PolicyDryRunImpactLow: "Faible",
  p26PolicyDryRunImpactMedium: "Modéré",
  p26PolicyDryRunImpactHigh: "Élevé",
  p26PolicyDryRunZeroWrites: "0 écriture BDD",
  p26DryRunFindingCampaigns: "Campagnes actives ou en attente touchées",
  p26DryRunFindingProfiles: "Profils créateurs contenant ce domaine",
  p26DryRunFindingBlocklist: "Déjà inscrit dans la liste bloquée",
  p26DryRunFindingExceedingCap: "Comptes dépassant le plafond sur la fenêtre",
  p26DryRunFindingRecentPayouts: "Demandes de retrait récentes sur la fenêtre",
  p26DryRunFindingActiveSessions: "Sessions authentifiées actives",
  p26DryRunFindingMemberCidr: "Comptes avec liste blanche IP personnelle",
  p26DryRunFindingIpJumps24h: "Sauts IP concurrents détectés (24 h)",
  p26DryRunFindingOpenPayouts: "Demandes de retrait ouvertes mises en pause",
  p26DryRunFindingVerifiedAccounts: "Comptes vérifiés impactés",
  p26DryRunFindingBreakerActive: "Disjoncteur déjà actif",

  // #6 Ancrage Cryptographique Zéro-Upload (18e schéma)
  p26AnchorTitle: "Ancrage de Preuves Zéro-Upload",
  p26AnchorTip:
    "Votre fichier est haché localement dans le navigateur via WebCrypto SHA-256. Zéro octet n’est envoyé au serveur ; seule l’empreinte est horodatée.",
  p26AnchorDropLabel: "Sélectionner un fichier local à hacher (0 octet envoyé)",
  p26AnchorLabelPlaceholder: "Libellé de l’ancrage (ex. Brief marque v2)",
  p26AnchorCategoryLabel: "Catégorie",
  p26AnchorCatContract: "Contrat",
  p26AnchorCatBrief: "Brief",
  p26AnchorCatDeliverable: "Livrable",
  p26AnchorCatEvidence: "Preuve",
  p26AnchorCatReceipt: "Reçu",
  p26AnchorNotePlaceholder: "Note privée optionnelle",
  p26AnchorCreateBtn: "Horodater le SHA-256",
  p26AnchorCertBtn: "Certificat (.json)",
  p26AnchorDeleteBtn: "Supprimer",
  p26AnchorEmpty: "Aucune empreinte de fichier ancrée pour le moment.",
  p26AnchorCreatedMsg: "Empreinte SHA-256 horodatée (0 octet envoyé).",
  p26AnchorDeletedMsg: "Ancrage supprimé.",
  p26AnchorVerifyLocalLabel: "Vérifier le fichier local d’origine face à ce certificat (0 envoi)",
  p26AnchorFileMatched: "Le SHA-256 du fichier d’origine correspond octet pour octet",
  p26AnchorFileMismatch: "Le SHA-256 du fichier ne correspond pas à ce certificat",

  // #7 Transcription Archivistique PDF de Litige
  p26DisputeTranscriptPdf: "Transcription (.pdf)",
  p26DisputeTranscriptRedactedHint: "Copie membre (notes internes staff expurgées)",

  // #8 Notes Privées Offres Enregistrées & CSV
  p26SavedNotePlaceholder: "Note privée (visible uniquement par vous, 300 car. max)…",
  p26SavedNoteSaveBtn: "Enregistrer note",
  p26SavedNoteSavedMsg: "Note privée enregistrée.",
  p26SavedExportCsvBtn: "Exporter favoris (.csv)",

  // #9 Digest Exécutif Agence Multi-Campagnes
  p26DigestTitle: "Digest Exécutif Agence",
  p26DigestTip:
    "Synthèse multi-campagnes : budgets, séquestres, conversions validées, CPA exact BigInt et autonomie 7j (zéro PII créateur).",
  p26DigestPdfBtn: "Digest Exécutif (.pdf)",
  p26DigestCsvBtn: "Digest Exécutif (.csv)",

  // #10 Score Pré-Vol & Intégrité Événement Sponsorisé (0–100)
  p26EventPreflightTitle: "Pré-Vol & Intégrité Événement",
  p26EventPreflightTip:
    "Contrôle en lecture seule : dates, somme exacte 10 000 bps, solde de réserve, URLs/IDN et 2 approbateurs MFA actifs.",
  p26EventPreflightRunBtn: "Lancer le pré-vol",
  p26EventPreflightGradeReady: "Prêt",
  p26EventPreflightGradeAttention: "À vérifier",
  p26EventPreflightGradeBlocked: "Bloqué",
  p26EventCheckDates: "Dates cohérentes (>= 1 h, fin future)",
  p26EventCheckTiers: "Paliers de dotation = exactement 10 000 bps",
  p26EventCheckEscrow: "Solde EUR disponible suffisant pour la réserve",
  p26EventCheckUrl: "Liens conformes Anti-SSRF, IDN & Domaines bloqués",
  p26EventCheckApprovers: "Au moins 2 admins MFA indépendants actifs",
  p26EventCheckRules: "Titre, résumé et règlement complets",

  // #12, #13, #14, #15 UI Calme : Accordéons, Menu Exports, Bandeau Sécurité, Glyphes, CmdK V11
  p26SecCollapseAll: "Vue compacte",
  p26SecExpandAll: "Tout déplier",
  p26SecBadgeActive: "Actif",
  p26SecBadgeOff: "Inactif",
  p26SecBadgeReady: "Prêt",
  p26ExportsMenuLabel: "Exports & Outils",
  p26SafetyBannerTravel: "Verrou Voyage en lecture seule actif",
  p26SafetyBannerBreaker: "Disjoncteur Global des Retraits actif",
  p26SafetyBannerRatchet: "Assouplissement Garde-Fou en attente (cliquet 24 h)",
  p26SafetyBannerManage: "Gérer",
  p26CmdDocumentAnchors: "Ancrage de Preuves Zéro-Upload (SHA-256)",
  p26CmdAuditChainProof: "Chaîne d’Audit Signée & Simulateur Politique",
  p26CmdExecutiveDigest: "Digest Exécutif Agence (.pdf / .csv)",
  p26CmdKeyPinning: "Épinglage Clé Ed25519 & /verify-receipt",
};
