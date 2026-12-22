export const pass19En = {
  // 1. Admin Moderation Focus Sub-Pills & Audit Reason Presets
  p19AdminModFocusAll: "All queues",
  p19AdminModFocusCampaigns: "Campaigns",
  p19AdminModFocusActivities: "Activities & Reversals",
  p19AdminModFocusPayoutsDisputes: "Payouts & 4-Eyes Disputes",
  p19AdminModFocusBio: "Bio Verification Audit",
  p19AdminReasonPresetsLabel: "Quick audit templates",

  // 2. Event Creation 3-Step Stepper
  p19EventStep1: "1. Identity & Rules (EN/FR)",
  p19EventStep2: "2. Dates, Countries & Caps",
  p19EventStep3: "3. Prize Pool & 10,000 bps Tiers",
  p19EventStepAll: "Show all",
  p19EventTierExactOk: "Tier split balanced · 10,000 bps (100%)",
  p19EventTierExactWarn: "Prize tiers must sum to 10,000 bps when prize budget > €0",

  // 3. Public Profile Search & Quick Collaborate Button
  p19ProfileSearchPlaceholder: "Filter links, offers, promo codes or packs…",
  p19ProfileSearchClear: "Clear",
  p19ProfileQuickCollabBtn: "Collaborate",

  // 4. Print / PDF Mode on Public Events & Packs
  p19EventPrintBtn: "Print / PDF",
  p19PackPrintBtn: "Print Pack / PDF",

  // 5. Verifiable Event Settlement Proof & Extended SHA-256 Verifier
  p19EventSettlementProofBtn: "Settlement Proof (.JSON)",
  p19EventSettlementProofHint:
    "Cryptographic zero-PII proof verifying awarded prizes + returned remainder = 100% of funded reserve",
  p19VerifierReserveConservedOk: "Event prize reserve 100% conserved (Prizes + Refund = Funded)",
  p19VerifierGdprExportOk: "Signed GDPR Art. 20 v2 Data Portability manifest recognized",

  // 6. GDPR Art. 20 V2 Signed Export
  p19GdprSignedHint:
    "Includes a canonical SHA-256 integrity manifest verifiable offline on /economy (zero server upload).",
  p19GdprVerifyLink: "Verify offline (SHA-256)",

  // 7. 1-Click Sponsored Event Press & Promoter Kit (.ZIP)
  p19EventKitZipBtn: "Event Kit (.ZIP)",
  p19EventKitZipHint:
    "Includes EN/FR Rules & Tiers, Calendar .ics, 3 Promo Scripts, Branded QR .SVG & SHA-256 Manifest",

  // 8. Public Offer Eligibility Checker & Pedagogical RU/XP Estimator
  p19OfferSimEyebrow: "ELIGIBILITY & PEDAGOGICAL ESTIMATOR",
  p19OfferSimTitle: "Check your eligibility & estimate RU / XP",
  p19OfferSimSubtitle:
    "Verify campaign targeting requirements and preview non-contractual Reward Units & XP for N validated activities (zero cash conversion).",
  p19OfferSimFollowersLabel: "Your followers",
  p19OfferSimCountryLabel: "Country (ISO-2)",
  p19OfferSimPlatformLabel: "Main platform",
  p19OfferSimVerifiedLabel: "Verified Ruvora bio audience",
  p19OfferSimActivitiesLabel: "Simulated validated activities",
  p19OfferSimEligibleOk: "Eligible to promote this offer",
  p19OfferSimEligibleNo: "Requirements not met yet",
  p19OfferSimReasonFollowersLow: "Minimum followers not reached",
  p19OfferSimReasonFollowersHigh: "Exceeds maximum followers tier",
  p19OfferSimReasonCountry: "Country outside campaign targeting",
  p19OfferSimReasonPlatform: "Platform outside allowed channels",
  p19OfferSimReasonVerified: "Verified audience required",
  p19OfferSimRuLabel: "Projected Creator RU (cycle weight)",
  p19OfferSimXpLabel: "Projected Permanent XP",
  p19OfferSimDisclaimer:
    "Strictly pedagogical and non-contractual (0 € / 0 RU). RU have no fixed euro rate and XP never converts to money.",

  // 9. Advertiser Pre-Launch A/B Capacity & Budget Runway Calculator
  p19AbCalcEyebrow: "PRE-LAUNCH CAPACITY & A/B SPLIT",
  p19AbCalcTitle: "Exact Budget Capacity & Runway (BigInt)",
  p19AbCalcTotalMax: "Max billable activities",
  p19AbCalcDailyMax: "Daily cap capacity",
  p19AbCalcRunwayDays: "Estimated runway",
  p19AbCalcDaysUnit: "days",
  p19AbCalcSplitLabel: "A/B split capacity",
  p19AbCalcLowSampleWarn:
    "Warning: at least one A/B variant has fewer than 20 max billable activities — increase budget or lower unit cost for meaningful comparison.",

  // 10. Bio Link Clicks V2
  p19BioClicksWindow7d: "7 days",
  p19BioClicksWindow30d: "30 days",
  p19BioClicksWindowAll: "All time",
  p19BioClicksExportCsv: "Export CSV",
  p19BioClicksShareLabel: "share",

  // 11. Explore Offer Comparator V2 (?compare= + CSV)
  p19ExploreCopyCompareBtn: "Copy comparison link",
  p19ExploreCompareCopiedToast: "Offer comparison link copied!",
  p19ExploreCompareExportCsv: "Export CSV",

  // 12. Creator Promo Codes Manager V2
  p19PromoSearchPlaceholder: "Filter by code or campaign…",
  p19PromoFilterAll: "All codes",
  p19PromoFilterActive: "Active",
  p19PromoFilterInactive: "Expired / Capped",
  p19PromoStatusActive: "Active",
  p19PromoStatusExpired: "Expired",
  p19PromoStatusCapped: "Capped",
  p19PromoCopyCodeAndLink: "Copy Code + Link",
  p19PromoCodeAndLinkCopied: "Promo code + tracked link copied!",
  p19PromoExportCsv: "Export CSV",

  // 13. Disputes & Contestations Tracker V2
  p19DisputeFilterAll: "All",
  p19DisputeFilterOpen: "Pending 4-Eyes",
  p19DisputeFilterOverturned: "Overturned",
  p19DisputeFilterUpheld: "Upheld",
  p19DisputeSearchPlaceholder: "Filter disputes by campaign, reason or ID…",
  p19DisputeStep1: "1. Submitted",
  p19DisputeStep2: "2. Independent 2nd Admin",
  p19DisputeStep3: "3. Resolved",

  // 14. Agency Workspace Audit V2 + Signed CSV Export
  p19WsAuditMemberFilterPlaceholder: "Filter by member name or @handle…",
  p19WsAuditActionFilterPlaceholder: "Filter by action or campaign…",
  p19WsAuditExportCsvBtn: "Export Audit CSV (SHA-256)",

  // 15. Command Palette V5 & Shortcuts Help
  p19CmdSectionEvents: "Active Sponsored Events",
  p19CmdActionVerifier: "Open Offline SHA-256 Verifier (Receipts & Proofs)",
  p19CmdEventStudioCreate: "Event Studio · Create Sponsored Event",
  p19CmdEventStudioSim: "Event Studio · Prize Pool Simulator",
  p19CmdAdminModeration: "Admin · Moderation & 4-Eyes Queues",
  p19CmdAdminEconomy: "Admin · Distributions & Economic Rules",
  p19ShortcutGoVerifier: "Go to Offline SHA-256 Verifier (/economy)",
  p19ShortcutGoEventStudio: "Go to Event Studio",
} as const;

export const pass19Fr: Record<keyof typeof pass19En, string> = {
  // 1. Admin Moderation Focus Sub-Pills & Audit Reason Presets
  p19AdminModFocusAll: "Toutes les files",
  p19AdminModFocusCampaigns: "Campagnes",
  p19AdminModFocusActivities: "Activités & Annulations",
  p19AdminModFocusPayoutsDisputes: "Retraits & Litiges 4-Eyes",
  p19AdminModFocusBio: "Audit Vérifications Bio",
  p19AdminReasonPresetsLabel: "Motifs d’audit rapides",

  // 2. Event Creation 3-Step Stepper
  p19EventStep1: "1. Identité & Règlement (EN/FR)",
  p19EventStep2: "2. Dates, Pays & Plafonds",
  p19EventStep3: "3. Cagnotte & Paliers 10 000 bps",
  p19EventStepAll: "Tout afficher",
  p19EventTierExactOk: "Paliers équilibrés · 10 000 bps (100 %)",
  p19EventTierExactWarn: "Les paliers doivent totaliser 10 000 bps dès que la cagnotte > 0 €",

  // 3. Public Profile Search & Quick Collaborate Button
  p19ProfileSearchPlaceholder: "Filtrer liens, offres, codes promo ou packs…",
  p19ProfileSearchClear: "Effacer",
  p19ProfileQuickCollabBtn: "Collaborer",

  // 4. Print / PDF Mode on Public Events & Packs
  p19EventPrintBtn: "Imprimer / PDF",
  p19PackPrintBtn: "Imprimer le Pack / PDF",

  // 5. Verifiable Event Settlement Proof & Extended SHA-256 Verifier
  p19EventSettlementProofBtn: "Preuve Règlement (.JSON)",
  p19EventSettlementProofHint:
    "Certificat cryptographique zéro-PII prouvant que Prix versés + Reliquat = 100 % de la réserve financée",
  p19VerifierReserveConservedOk: "Réserve d’événement 100 % conservée (Prix + Reliquat = Financé)",
  p19VerifierGdprExportOk: "Manifeste de portabilité RGPD Art. 20 v2 reconnu",

  // 6. GDPR Art. 20 V2 Signed Export
  p19GdprSignedHint:
    "Inclut un manifeste d’intégrité SHA-256 canonique vérifiable hors-ligne sur /economy (zéro envoi serveur).",
  p19GdprVerifyLink: "Vérifier hors-ligne (SHA-256)",

  // 7. 1-Click Sponsored Event Press & Promoter Kit (.ZIP)
  p19EventKitZipBtn: "Kit Événement (.ZIP)",
  p19EventKitZipHint:
    "Inclut Règlement EN/FR & Paliers, Calendrier .ics, 3 Scripts promo, QR brandé .SVG & Manifeste SHA-256",

  // 8. Public Offer Eligibility Checker & Pedagogical RU/XP Estimator
  p19OfferSimEyebrow: "ÉLIGIBILITÉ & SIMULATEUR PÉDAGOGIQUE",
  p19OfferSimTitle: "Vérifier mon éligibilité & estimer RU / XP",
  p19OfferSimSubtitle:
    "Contrôlez les critères de ciblage et simulez à titre non contractuel les RU et XP pour N activités validées (aucune conversion EUR).",
  p19OfferSimFollowersLabel: "Vos abonnés",
  p19OfferSimCountryLabel: "Pays (ISO-2)",
  p19OfferSimPlatformLabel: "Plateforme principale",
  p19OfferSimVerifiedLabel: "Audience vérifiée via code bio Ruvora",
  p19OfferSimActivitiesLabel: "Activités validées simulées",
  p19OfferSimEligibleOk: "Profil éligible pour promouvoir cette offre",
  p19OfferSimEligibleNo: "Critères non encore réunis",
  p19OfferSimReasonFollowersLow: "Seuil minimum d’abonnés non atteint",
  p19OfferSimReasonFollowersHigh: "Dépasse le plafond d’abonnés ciblé",
  p19OfferSimReasonCountry: "Pays hors ciblage géographique",
  p19OfferSimReasonPlatform: "Plateforme hors réseaux autorisés",
  p19OfferSimReasonVerified: "Audience vérifiée requise",
  p19OfferSimRuLabel: "RU Créateur indicatives (poids de cycle)",
  p19OfferSimXpLabel: "XP Permanente indicative",
  p19OfferSimDisclaimer:
    "Illustration strictement pédagogique et non contractuelle (0 € / 0 RU). Les RU n’ont aucun taux fixe en euros et l’XP ne se convertit jamais en argent.",

  // 9. Advertiser Pre-Launch A/B Capacity & Budget Runway Calculator
  p19AbCalcEyebrow: "CAPACITÉ PRÉ-LANCEMENT & SPLIT A/B",
  p19AbCalcTitle: "Capacité Budget Exacte & Autonomie (BigInt)",
  p19AbCalcTotalMax: "Activités facturables max",
  p19AbCalcDailyMax: "Capacité journalière",
  p19AbCalcRunwayDays: "Autonomie estimée",
  p19AbCalcDaysUnit: "jours",
  p19AbCalcSplitLabel: "Capacité par variante A/B",
  p19AbCalcLowSampleWarn:
    "Alerte : au moins une variante A/B dispose de moins de 20 activités max — augmentez le budget ou ajustez le coût unitaire pour un test significatif.",

  // 10. Bio Link Clicks V2
  p19BioClicksWindow7d: "7 jours",
  p19BioClicksWindow30d: "30 jours",
  p19BioClicksWindowAll: "Total",
  p19BioClicksExportCsv: "Exporter CSV",
  p19BioClicksShareLabel: "part",

  // 11. Explore Offer Comparator V2 (?compare= + CSV)
  p19ExploreCopyCompareBtn: "Copier cette comparaison",
  p19ExploreCompareCopiedToast: "Lien de comparaison d’offres copié !",
  p19ExploreCompareExportCsv: "Exporter CSV",

  // 12. Creator Promo Codes Manager V2
  p19PromoSearchPlaceholder: "Filtrer par code ou campagne…",
  p19PromoFilterAll: "Tous les codes",
  p19PromoFilterActive: "Actifs",
  p19PromoFilterInactive: "Expirés / Plafonnés",
  p19PromoStatusActive: "Actif",
  p19PromoStatusExpired: "Expiré",
  p19PromoStatusCapped: "Plafonné",
  p19PromoCopyCodeAndLink: "Copier Code + Lien",
  p19PromoCodeAndLinkCopied: "Code promo + lien tracké copiés !",
  p19PromoExportCsv: "Exporter CSV",

  // 13. Disputes & Contestations Tracker V2
  p19DisputeFilterAll: "Tous",
  p19DisputeFilterOpen: "En attente 4-Eyes",
  p19DisputeFilterOverturned: "Approuvés (réouverts)",
  p19DisputeFilterUpheld: "Rejet confirmé",
  p19DisputeSearchPlaceholder: "Filtrer litiges par campagne, motif ou ID…",
  p19DisputeStep1: "1. Soumis",
  p19DisputeStep2: "2. 2e Admin Indépendant",
  p19DisputeStep3: "3. Clôturé",

  // 14. Agency Workspace Audit V2 + Signed CSV Export
  p19WsAuditMemberFilterPlaceholder: "Filtrer par membre ou @pseudo…",
  p19WsAuditActionFilterPlaceholder: "Filtrer par action ou campagne…",
  p19WsAuditExportCsvBtn: "Exporter Audit CSV (SHA-256)",

  // 15. Command Palette V5 & Shortcuts Help
  p19CmdSectionEvents: "Événements Sponsorisés Actifs",
  p19CmdActionVerifier: "Ouvrir le Vérificateur Hors-Ligne SHA-256 (Reçus & Preuves)",
  p19CmdEventStudioCreate: "Studio Événements · Créer un événement sponsorisé",
  p19CmdEventStudioSim: "Studio Événements · Simulateur de cagnotte",
  p19CmdAdminModeration: "Admin · Modération & Files 4-Eyes",
  p19CmdAdminEconomy: "Admin · Distributions & Règles Économiques",
  p19ShortcutGoVerifier: "Aller au Vérificateur SHA-256 (/economy)",
  p19ShortcutGoEventStudio: "Aller au Studio Événements",
};
