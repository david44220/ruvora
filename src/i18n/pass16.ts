/** Pass 16 bilingual EN/FR interface strings (strict key parity enforced by i18n.test.ts). */

export const pass16En = {
  // 1. Clarity UI: PublicNav Discover Dropdown & Sidebar Collapsible Rail
  p16NavDiscover: "Discover",
  p16NavDiscoverDesc: "Browse offers, creator packs, promo deals & verified creators",
  p16SidebarCollapse: "Compact sidebar",
  p16SidebarExpand: "Expand sidebar",

  // 2. Clarity UI: Overview 3-Tab Focus (/app)
  p16OverviewTabToday: "Today",
  p16OverviewTabGrowth: "Progress & Quests",
  p16OverviewTabActivity: "Activity & Events",

  // 3. Clarity UI: Wallet 3-Tab Focus & Ledger V3 Filters/Pagination (/app/wallet)
  p16WalletTabOverview: "Overview & Ledger",
  p16WalletTabLedger: "Detailed Ledger",
  p16WalletTabPayouts: "Payouts & Statements",
  p16LedgerKindAll: "All entries",
  p16LedgerKindDistribution: "Distributions",
  p16LedgerKindPrize: "Event prizes",
  p16LedgerKindDeposit: "Deposits / adjustments",
  p16LedgerKindPayout: "Payouts",
  p16LedgerKindOther: "Other",
  p16LedgerSortNewest: "Newest first",
  p16LedgerSortOldest: "Oldest first",
  p16LedgerSortAmountDesc: "Highest amount",
  p16LedgerSortAmountAsc: "Lowest amount",
  p16PaginationPrev: "Previous",
  p16PaginationNext: "Next",
  p16PaginationPageOf: "Page",

  // 4. Clarity UI: CampaignForm 3-Step Stepper
  p16CampStep1: "1. Essentials & Budget",
  p16CampStep2: "2. Targeting & Reach",
  p16CampStep3: "3. Brief, A/B & Routing",
  p16CampShowAll: "All fields",
  p16CampNextStep: "Next step",
  p16CampPrevStep: "Previous step",

  // 5. Clarity UI: Promote Studio Focus Pills & CRM V3 Compact Cards
  p16StudioFocusAll: "All tools",
  p16StudioFocusEssential: "Link & Post",
  p16StudioFocusVisuals: "Visuals & Carousel",
  p16StudioFocusKits: "Event Kit & Embed",
  p16CrmManageDetails: "Manage / Details",
  p16CrmCollapseDetails: "Collapse",
  p16CrmExpandAll: "Expand all",
  p16CrmCollapseAll: "Compact list",

  // 6. New Feature: Unified Editorial Calendar
  p16CalendarEyebrow: "UNIFIED EDITORIAL CALENDAR",
  p16CalendarTitle: "Monthly Creator Schedule",
  p16CalendarDesc:
    "View planned social posts, CRM brand follow-ups, and active event deadlines in one monthly grid (0 EUR / 0 RU).",
  p16CalendarPrevMonth: "Previous month",
  p16CalendarNextMonth: "Next month",
  p16CalendarToday: "This month",
  p16CalendarExportIcs: "Export unified .ics",
  p16CalendarFilterAll: "All",
  p16CalendarKindPost: "Social posts",
  p16CalendarKindCrm: "CRM follow-ups",
  p16CalendarKindEvent: "Events",
  p16CalendarEmptyMonth: "No scheduled items this month yet.",

  // 7. New Feature: Legal Disclosure Assistant (#ad / FR Influencer Law / FTC)
  p16DisclosureTitle: "Compliance & Legal Disclosure Assistant",
  p16DisclosureStatusOk: "Disclosure detected",
  p16DisclosureStatusMissing: "Disclosure missing",
  p16DisclosureInsertBtn: "Insert compliant disclosure",
  p16DisclosureCopyBtn: "Copy disclosure",
  p16DisclosureGuideFr:
    "French Influencer Law (n° 2023-451): display 'Publicité' or 'Collaboration commerciale' clearly at the start.",
  p16DisclosureGuideUk: "UK ASA rules: label commercial posts clearly up front using '#ad'.",
  p16DisclosureGuideUs:
    "US FTC guidelines: include a clear, conspicuous '#ad' or 'Sponsored partnership' disclosure.",
  p16DisclosureGuideEu:
    "EU consumer transparency: disclose commercial partnerships clearly before the call-to-action.",
  p16DisclosureDisclaimer: "Informational helper only (0 EUR / 0 RU) — not legal advice.",

  // 8. New Feature: Ruvora Link Health Score (0-100)
  p16HealthEyebrow: "RUVORA LINK DIAGNOSTIC",
  p16HealthTitle: "Public Profile Health Score",
  p16HealthDesc:
    "Real-time check of your public /@handle readiness, HTTPS links, schedules, and showcase completeness (0 EUR / 0 RU).",
  p16HealthTierExcellent: "Excellent readiness",
  p16HealthTierGood: "Solid foundation",
  p16HealthTierNeeds: "Quick wins available",
  p16HealthFixBtn: "Fix",
  p16HealthCheckAvatar: "Profile avatar uploaded (256×256 WebP)",
  p16HealthCheckBio: "Clear bio (20+ characters) for SEO & brands",
  p16HealthCheckSocials: "At least one social channel linked",
  p16HealthCheckLinks: "Custom HTTPS links active with zero expired schedules",
  p16HealthCheckLinksWarn: "Expired or non-HTTPS custom link detected",
  p16HealthCheckSpotlight: "Spotlight banner active (not expired)",
  p16HealthCheckSpotlightExpired: "Spotlight banner expired — refresh or clear it",
  p16HealthCheckRateCard: "Indicative Rate Card format listed",
  p16HealthCheckAudience: "Audience verified via bio code",

  // 9. New Feature: 3-Scenario "What-If" Budget Comparator
  p16WhatIfEyebrow: "WHAT-IF BUDGET SCENARIOS",
  p16WhatIfTitle: "Compare 3 Indicative Budget Scenarios",
  p16WhatIfDesc:
    "Exact integer BigInt funded action capacity across three budget tiers. Indicative simulation only — never a guaranteed outcome.",
  p16WhatIfConservative: "Conservative (0.5×)",
  p16WhatIfBalanced: "Balanced (1×)",
  p16WhatIfAccelerated: "Accelerated (2×)",
  p16WhatIfTotalBudget: "Funded budget",
  p16WhatIfDailyCap: "Daily budget",
  p16WhatIfMaxActions: "Max funded actions",
  p16WhatIfApplyBtn: "Apply to campaign",
  p16WhatIfAppliedToast: "Budget scenario applied to the campaign form.",

  // 10. New Feature: Zero-PII vCard (.vcf) Contact Card
  p16VcardDownloadBtn: "Save contact (.vcf)",
  p16VcardHint: "Zero private email — public Ruvora Link & Media Kit only",

  // 11. Command Palette V3: Recents & Contextual Actions
  p16CmdSectionRecents: "Recent",
  p16CmdSectionContextual: "For this page",
  p16CmdCopyPublicLink: "Copy my public Ruvora Link",
  p16CmdOpenWalletPayouts: "Open Wallet · Payouts & Statements",
  p16CmdOpenEditorialCal: "Open Unified Editorial Calendar",

  // 12. Notifications V3: Chronological Grouping & Mark-Tab-Read
  p16NotifGroupToday: "Today",
  p16NotifGroupWeek: "This week",
  p16NotifGroupEarlier: "Earlier",
  p16NotifMarkTabRead: "Mark tab read",

  // 13. Multi-Creator Comparator V2: Share Link & CSV Export
  p16CompareCopyLink: "Copy share link",
  p16CompareLinkCopied: "Comparison link copied to clipboard.",
  p16CompareExportCsv: "Export CSV",

  // 14. Activity V3 Sort
  p16ActivitySortNewest: "Newest first",
  p16ActivitySortOldest: "Oldest first",

  // 15. Economy Trust Center V2: 4-Step Visual Campaign Lifecycle
  p16LifecycleEyebrow: "HOW VALUE FLOWS — ZERO SHORTCUTS",
  p16LifecycleTitle: "Why a deposit alone never creates Reward Units",
  p16LifecycleSubtitle:
    "Follow the exact four-stage separation between advertiser funding, independent review, and Margin Governor distribution.",
  p16LifecycleStep1Title: "1. Advertiser Deposit & Escrow",
  p16LifecycleStep1Desc:
    "Funds enter a segregated ledger escrow bucket (SUM = 0). Zero RU, zero XP, and zero creator payout are minted here.",
  p16LifecycleStep2Title: "2. Participation & Attribution",
  p16LifecycleStep2Desc:
    "Opaque server-owned /go/ links record first-touch attribution and submit pending activity for independent review.",
  p16LifecycleStep3Title: "3. Independent Billable Validation",
  p16LifecycleStep3Desc:
    "Only approved, billable campaign delivery unlocks revenue recognition and mints separated RU, XP, or Event Points.",
  p16LifecycleStep4Title: "4. Margin Governor & Distribution",
  p16LifecycleStep4Desc:
    "Platform reserve is protected first; distributable revenue is allocated to the exact cent via largest-remainder math.",
  p16LifecyclePrintBtn: "Print Trust Summary",
} as const;

export const pass16Fr: Record<keyof typeof pass16En, string> = {
  // 1. Clarity UI: PublicNav Discover Dropdown & Sidebar Collapsible Rail
  p16NavDiscover: "Découvrir",
  p16NavDiscoverDesc: "Explorer offres, packs créateurs, bons plans et créateurs vérifiés",
  p16SidebarCollapse: "Barre latérale compacte",
  p16SidebarExpand: "Déplier la barre latérale",

  // 2. Clarity UI: Overview 3-Tab Focus (/app)
  p16OverviewTabToday: "Aujourd'hui",
  p16OverviewTabGrowth: "Progression & Quêtes",
  p16OverviewTabActivity: "Activité & Événements",

  // 3. Clarity UI: Wallet 3-Tab Focus & Ledger V3 Filters/Pagination (/app/wallet)
  p16WalletTabOverview: "Synthèse & Grand Livre",
  p16WalletTabLedger: "Grand Livre détaillé",
  p16WalletTabPayouts: "Retraits & Relevés PDF",
  p16LedgerKindAll: "Toutes écritures",
  p16LedgerKindDistribution: "Distributions",
  p16LedgerKindPrize: "Prix d'événements",
  p16LedgerKindDeposit: "Dépôts / ajustements",
  p16LedgerKindPayout: "Retraits",
  p16LedgerKindOther: "Autres",
  p16LedgerSortNewest: "Plus récentes",
  p16LedgerSortOldest: "Plus anciennes",
  p16LedgerSortAmountDesc: "Montant décroissant",
  p16LedgerSortAmountAsc: "Montant croissant",
  p16PaginationPrev: "Précédent",
  p16PaginationNext: "Suivant",
  p16PaginationPageOf: "Page",

  // 4. Clarity UI: CampaignForm 3-Step Stepper
  p16CampStep1: "1. Essentiel & Budget",
  p16CampStep2: "2. Ciblage & Portée",
  p16CampStep3: "3. Brief, A/B & Routing",
  p16CampShowAll: "Tout afficher",
  p16CampNextStep: "Étape suivante",
  p16CampPrevStep: "Étape précédente",

  // 5. Clarity UI: Promote Studio Focus Pills & CRM V3 Compact Cards
  p16StudioFocusAll: "Tous les outils",
  p16StudioFocusEssential: "Lien & Post",
  p16StudioFocusVisuals: "Visuels & Carrousel",
  p16StudioFocusKits: "Kit Événement & Embed",
  p16CrmManageDetails: "Gérer / Détails",
  p16CrmCollapseDetails: "Réduire",
  p16CrmExpandAll: "Tout déplier",
  p16CrmCollapseAll: "Liste compacte",

  // 6. New Feature: Unified Editorial Calendar
  p16CalendarEyebrow: "CALENDRIER ÉDITORIAL UNIFIÉ",
  p16CalendarTitle: "Planning mensuel créateur",
  p16CalendarDesc:
    "Visualise au même endroit tes posts planifiés, relances CRM marques et échéances d'événements (0 € / 0 RU).",
  p16CalendarPrevMonth: "Mois précédent",
  p16CalendarNextMonth: "Mois suivant",
  p16CalendarToday: "Ce mois-ci",
  p16CalendarExportIcs: "Exporter .ics unifié",
  p16CalendarFilterAll: "Tout",
  p16CalendarKindPost: "Posts sociaux",
  p16CalendarKindCrm: "Relances CRM",
  p16CalendarKindEvent: "Événements",
  p16CalendarEmptyMonth: "Aucun élément planifié ce mois-ci.",

  // 7. New Feature: Legal Disclosure Assistant (#ad / FR Influencer Law / FTC)
  p16DisclosureTitle: "Assistant Conformité & Mention Légale",
  p16DisclosureStatusOk: "Mention détectée",
  p16DisclosureStatusMissing: "Mention manquante",
  p16DisclosureInsertBtn: "Insérer la mention conforme",
  p16DisclosureCopyBtn: "Copier la mention",
  p16DisclosureGuideFr:
    "Loi Influenceurs FR (n° 2023-451) : afficher clairement « Publicité » ou « Collaboration commerciale » dès le début.",
  p16DisclosureGuideUk:
    "Règles ASA (UK) : indiquer clairement « #ad » en tête de publication commerciale.",
  p16DisclosureGuideUs:
    "Directives FTC (US) : inclure une mention explicite « #ad » ou « Sponsored partnership ».",
  p16DisclosureGuideEu:
    "Transparence UE : mentionner clairement tout partenariat commercial avant l'appel à l'action.",
  p16DisclosureDisclaimer:
    "Aide informative uniquement (0 € / 0 RU) — ne constitue pas un conseil juridique.",

  // 8. New Feature: Ruvora Link Health Score (0-100)
  p16HealthEyebrow: "DIAGNOSTIC RUVORA LINK",
  p16HealthTitle: "Score de santé du profil public",
  p16HealthDesc:
    "Contrôle en temps réel de ton /@handle, tes liens HTTPS, programmations et éléments vitrines (0 € / 0 RU).",
  p16HealthTierExcellent: "Profil prêt à convertir",
  p16HealthTierGood: "Bonne base",
  p16HealthTierNeeds: "Gains rapides disponibles",
  p16HealthFixBtn: "Corriger",
  p16HealthCheckAvatar: "Avatar importé (WebP 256×256)",
  p16HealthCheckBio: "Bio claire (20+ caractères) pour SEO et marques",
  p16HealthCheckSocials: "Au moins un réseau social connecté",
  p16HealthCheckLinks: "Liens personnalisés HTTPS actifs sans programmation expirée",
  p16HealthCheckLinksWarn: "Lien expiré ou non-HTTPS détecté",
  p16HealthCheckSpotlight: "Bannière Spotlight active (non expirée)",
  p16HealthCheckSpotlightExpired: "Bannière Spotlight expirée — à actualiser ou retirer",
  p16HealthCheckRateCard: "Grille tarifaire indicative renseignée",
  p16HealthCheckAudience: "Audience vérifiée via code bio",

  // 9. New Feature: 3-Scenario "What-If" Budget Comparator
  p16WhatIfEyebrow: "SCÉNARIOS BUDGÉTAIRES WHAT-IF",
  p16WhatIfTitle: "Comparer 3 scénarios budgétaires indicatifs",
  p16WhatIfDesc:
    "Capacité d'actions finançables calculée en BigInt exact sur 3 paliers. Simulation indicative sans promesse de résultat.",
  p16WhatIfConservative: "Prudent (0,5×)",
  p16WhatIfBalanced: "Équilibré (1×)",
  p16WhatIfAccelerated: "Accélération (2×)",
  p16WhatIfTotalBudget: "Budget financé",
  p16WhatIfDailyCap: "Budget journalier",
  p16WhatIfMaxActions: "Actions finançables max",
  p16WhatIfApplyBtn: "Appliquer à la campagne",
  p16WhatIfAppliedToast: "Scénario budgétaire appliqué au formulaire de campagne.",

  // 10. New Feature: Zero-PII vCard (.vcf) Contact Card
  p16VcardDownloadBtn: "Enregistrer contact (.vcf)",
  p16VcardHint: "Zéro e-mail privé — Ruvora Link & Media Kit publics uniquement",

  // 11. Command Palette V3: Recents & Contextual Actions
  p16CmdSectionRecents: "Récents",
  p16CmdSectionContextual: "Pour cette page",
  p16CmdCopyPublicLink: "Copier mon lien Ruvora Link",
  p16CmdOpenWalletPayouts: "Ouvrir Portefeuille · Retraits & Relevés",
  p16CmdOpenEditorialCal: "Ouvrir le Calendrier Éditorial Unifié",

  // 12. Notifications V3: Chronological Grouping & Mark-Tab-Read
  p16NotifGroupToday: "Aujourd'hui",
  p16NotifGroupWeek: "Cette semaine",
  p16NotifGroupEarlier: "Plus tôt",
  p16NotifMarkTabRead: "Lire cet onglet",

  // 13. Multi-Creator Comparator V2: Share Link & CSV Export
  p16CompareCopyLink: "Copier lien partagé",
  p16CompareLinkCopied: "Lien de comparaison copié dans le presse-papiers.",
  p16CompareExportCsv: "Exporter CSV",

  // 14. Activity V3 Sort
  p16ActivitySortNewest: "Plus récentes",
  p16ActivitySortOldest: "Plus anciennes",

  // 15. Economy Trust Center V2: 4-Step Visual Campaign Lifecycle
  p16LifecycleEyebrow: "CIRCULATION DE LA VALEUR — ZÉRO RACCOURCI",
  p16LifecycleTitle: "Pourquoi un dépôt seul ne crée jamais de Reward Units",
  p16LifecycleSubtitle:
    "Découvre la séparation exacte en 4 étapes entre financement annonceur, examen indépendant et distribution Margin Governor.",
  p16LifecycleStep1Title: "1. Dépôt annonceur & Escrow",
  p16LifecycleStep1Desc:
    "Les fonds entrent en compte séquestre isolé (SOMME = 0). Zéro RU, zéro XP et zéro gain créateur ne sont créés ici.",
  p16LifecycleStep2Title: "2. Participation & Attribution",
  p16LifecycleStep2Desc:
    "Les liens opaques /go/ gérés par le serveur enregistrent l'attribution 1st-touch et soumettent l'activité à examen.",
  p16LifecycleStep3Title: "3. Validation facturable indépendante",
  p16LifecycleStep3Desc:
    "Seule la livraison de campagne approuvée et facturable reconnaît le revenu et attribue RU, XP ou Points d'Événement.",
  p16LifecycleStep4Title: "4. Margin Governor & Distribution",
  p16LifecycleStep4Desc:
    "La réserve de durabilité est protégée d'abord ; l'enveloppe distribuable est partagée au centime près au plus fort reste.",
  p16LifecyclePrintBtn: "Imprimer le résumé",
};
