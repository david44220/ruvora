export const pass18En = {
  // 1. Decluttering 3 Multi-Panel Tabs (Advertiser Creators, Campaigns, Promote Packs)
  p18AdvCreatorsFocusAll: "All panels",
  p18AdvCreatorsFocusShortlists: "Shortlists",
  p18AdvCreatorsFocusDirectory: "Directory & Invites",
  p18AdvCreatorsFocusUgc: "UGC Inbox",
  p18AdvCampaignsFocusAll: "All",
  p18AdvCampaignsFocusList: "Campaigns only",
  p18AdvCampaignsFocusTools: "Templates & Simulators",
  p18AdvCampaignsSearchPlaceholder: "Search campaigns by name or objective…",
  p18AdvCampaignsFilterAll: "All states",
  p18PromotePacksFocusAll: "All",
  p18PromotePacksFocusCollections: "Multi-offer Packs",
  p18PromotePacksFocusShowcase: "Public Picks",
  p18PromotePacksFocusVanity: "Vanity Link",

  // 2. Visual /embed/[handle] Configurator & Social Card Mini-Preview Strip
  p18EmbedConfigTitle: "Interactive Profile Widget Configurator",
  p18EmbedConfigSubtitle:
    "Customize theme, featured offers count and packs visibility, preview live and copy the isolated iframe.",
  p18EmbedThemeObsidian: "Obsidian Dark",
  p18EmbedThemeChampagne: "Champagne Gold",
  p18EmbedThemeLight: "Editorial Light",
  p18EmbedMaxOffersLabel: "Featured offers",
  p18EmbedShowPacksLabel: "Show curated packs link",
  p18EmbedAutoHeightLabel: "Adaptive height",
  p18EmbedLiveToggleShow: "Show live preview",
  p18EmbedLiveToggleHide: "Hide live preview",
  p18VisualStripTitle: "All 3 Social Formats at a Glance",
  p18VisualStripHint: "Click any format thumbnail to inspect or download its high-definition PNG.",

  // 3. Visual XP Level Progress Bar, Filter & Badges Gallery (/app?tab=growth)
  p18XpBannerEyebrow: "ACCOUNT PROGRESSION · NON-MONETARY XP",
  p18XpBannerLevel: "Level {level}",
  p18XpBannerNext: "{remaining} XP until Level {next}",
  p18QuestFilterAll: "All quests",
  p18QuestFilterTodo: "To unlock",
  p18QuestFilterClaimed: "Completed",
  p18BadgesEarnedTitle: "Unlocked milestone badges",
  p18BadgesEarnedEmpty: "Complete quests above to unlock permanent profile milestones.",

  // 4. Print / PDF Mode on Public Offer Sheets & Client Share Reports
  p18OfferPrintBtn: "Print / Save PDF",
  p18ReportPrintBtn: "Print Client Report / PDF",

  // 5. Creator Partnership Availability Status
  p18AvailSectionEyebrow: "PARTNERSHIP AVAILABILITY",
  p18AvailSectionTitle: "Brand collaboration status",
  p18AvailSectionSubtitle:
    "Display your editorial availability on your public profile, Web Media Kit and creator directories (zero private email exposed).",
  p18AvailStatusLabel: "Current status",
  p18AvailStatusOPEN: "Open to briefs",
  p18AvailStatusLIMITED: "Limited slots",
  p18AvailStatusBOOKED: "Booked this month",
  p18AvailNextMonthLabel: "Next available month (optional)",
  p18AvailNoteLabel: "Short editorial note (no email)",
  p18AvailNotePlaceholder: "e.g. Tech & lifestyle Q1 slots open",
  p18AvailFilterAll: "Any availability",
  p18AvailNextSlotBadge: "Next: {month}",

  // 6 & 15. Verifiable Ledger Receipt & WebCrypto Offline SHA-256 Verifier & Wallet Search/Direction
  p18LedgerZeroSumBadge: "SUM = 0",
  p18LedgerReceiptBtn: "Receipt .JSON",
  p18LedgerDirectionAll: "All flows",
  p18LedgerDirectionCredit: "Credits (+)",
  p18LedgerDirectionDebit: "Debits (−)",
  p18VerifierEyebrow: "CRYPTOGRAPHIC INTEGRITY · CLIENT-SIDE WEBCRYPTO",
  p18VerifierTitle: "Offline SHA-256 Receipt & Archive Verifier",
  p18VerifierSubtitle:
    "Drop a Ruvora Ledger Receipt (.json), Campaign Kit Manifest (.json) or Monthly Archive (.zip) to verify its SHA-256 fingerprint locally in your browser. Zero bytes leave your device.",
  p18VerifierFileLabel: "Select a receipt, manifest or archive file",
  p18VerifierExpectedLabel: "Expected SHA-256 (auto-filled for JSON receipts/manifests)",
  p18VerifierExpectedPlaceholder: "64-character hexadecimal SHA-256 digest…",
  p18VerifierComputedLabel: "Computed SHA-256 (WebCrypto)",
  p18VerifierMatchValid: "Authentic SHA-256 match verified locally",
  p18VerifierMatchInvalid: "Digest mismatch — file contents differ from expected SHA-256",
  p18VerifierZeroSumOk: "Balanced double-entry transaction verified (SUM = 0 EUR)",
  p18VerifierClearBtn: "Reset verifier",

  // 7. 1-Click Ready-to-Post Campaign Kit (.ZIP)
  p18CampaignKitZipBtn: "Campaign Kit (.ZIP)",
  p18CampaignKitZipHint:
    "Includes Brief PDF, 3 Video Scripts, FR/EU Disclosure, QR SVG & SHA-256 Manifest",

  // 8. Admin Economic Rules Visual Diff & Safety Check
  p18RulesDiffTitle: "Visual Diff: Active Rules vs Draft",
  p18RulesDiffNoChanges: "No parameter differences vs active rule version.",
  p18RulesDiffChangedCount: "{count} modified parameter(s)",
  p18RulesDiffColPath: "Parameter path",
  p18RulesDiffColActive: "Active value",
  p18RulesDiffColDraft: "Draft value",
  p18RulesSafetyValid: "Safety checks passed · Category weights = 10,000 bps",
  p18RulesSafetyInvalidJson: "Invalid JSON syntax in draft configuration",
  p18RulesSafetyWeightsError: "Category weights must total exactly 10,000 bps (current: {sum})",
  p18RulesSafetySchemaError: "Configuration missing required distribution or margin sections",
  p18RulesSafetyGovernorWarn:
    "Note: poolBps + minimumRetainedBps exceeds 10,000 bps; Margin Governor will cap payouts.",
  p18RulesResetDraftBtn: "Reset to active config",

  // 9. Pack 1-Click Duplication & Offer Reordering
  p18PackDuplicateBtn: "Duplicate as draft",
  p18PackDuplicatedToast: "Pack loaded into editor as a draft copy.",
  p18PackOrderUp: "Move offer up",
  p18PackOrderDown: "Move offer down",

  // 10. Public 4-System Separation Pedagogical Simulator (/economy)
  p18FourSysEyebrow: "ARCHITECTURAL INVARIANT · 4 SEPARATE VALUE SYSTEMS",
  p18FourSysTitle: "Interactive 4-System Separation Explorer (Non-Contractual)",
  p18FourSysSubtitle:
    "Simulate how validated campaign activities independently record accounting entries, cycle RU weights, permanent XP and event points without ever cross-converting.",
  p18FourSysActivitiesLabel: "Simulated validated activities",
  p18FourSysEventToggle: "Participant enrolled in an active sponsored event",
  p18FourSysCardMoneyNote: "Escrow billed to platform revenue (0 € instant fixed creator cash)",
  p18FourSysCardRuNote: "Cycle weight only — no fixed EUR exchange rate",
  p18FourSysCardXpNote: "Permanent level progression — never convertible to EUR",
  p18FourSysCardEventNote: "Leaderboard ranking only — settled from dedicated prize escrow",
  p18FourSysDisclaimer:
    "100% pedagogical & non-contractual illustration. Actual allocations depend on versioned rules and the Margin Governor.",

  // 11. Advertiser UGC Deliverables Inbox V2
  p18UgcSearchPlaceholder: "Filter by @handle, creator, campaign or pitch…",
  p18UgcFilterStateAll: "All statuses",
  p18UgcFilterCampaignAll: "All campaigns",
  p18UgcExportCsvBtn: "Export UGC CSV",
  p18UgcBadgeHttpsOk: "HTTPS URL",
  p18UgcBadgeHttpsMissing: "No URL yet",
  p18UgcBadgeDisclosureOk: "Disclosure OK",
  p18UgcBadgeDisclosureHint: "Check #ad on post",

  // 12. Advertiser Creator Directory V2
  p18DirCategoryLabel: "Category",
  p18DirCountryLabel: "Country (ISO)",
  p18DirSortLabel: "Sort by",
  p18DirSortFollowers: "Audience size",
  p18DirSortReliability: "Reliability score",
  p18DirAlreadyInvitedBadge: "Invited",
  p18DirInShortlistBadge: "Shortlisted",
  p18DirOpenMediaKit: "Media Kit",

  // 13. Admin Distribution V2 (UTC Period Presets, @handle & Preview CSV)
  p18DistPresetPrevMonth: "Previous UTC month",
  p18DistPresetLast7d: "Last 7 days (UTC)",
  p18DistPresetMtdClosed: "Month-to-date (closed)",
  p18DistExportCsvBtn: "Export allocations CSV",
  p18DistColHandle: "Handle",

  // 14. Command Palette ⌘K V4 Direct Keyboard Actions
  p18CmdTogglePrivacy: "Toggle Privacy Eye (mask / show balances)",
  p18CmdToggleDensity: "Switch table density (Comfort / Compact)",
  p18CmdToggleSidebar: "Collapse / expand desktop sidebar rail",
  p18CmdSwitchLocale: "Switch interface language (FR / EN)",
  p18CmdCopyPublicProfile: "Copy my public Ruvora Link (/@handle)",
  p18CmdDownloadMonthlyZip: "Download current month accounting archive (.ZIP)",
  p18CmdExecutedToast: "Action applied.",
} as const;

export const pass18Fr: Record<keyof typeof pass18En, string> = {
  // 1. Decluttering 3 Multi-Panel Tabs
  p18AdvCreatorsFocusAll: "Tout afficher",
  p18AdvCreatorsFocusShortlists: "Shortlists",
  p18AdvCreatorsFocusDirectory: "Annuaire & Invitations",
  p18AdvCreatorsFocusUgc: "Livrables UGC",
  p18AdvCampaignsFocusAll: "Tout",
  p18AdvCampaignsFocusList: "Campagnes seules",
  p18AdvCampaignsFocusTools: "Modèles & Simulateurs",
  p18AdvCampaignsSearchPlaceholder: "Rechercher une campagne par nom ou objectif…",
  p18AdvCampaignsFilterAll: "Tous les statuts",
  p18PromotePacksFocusAll: "Tout",
  p18PromotePacksFocusCollections: "Packs multi-offres",
  p18PromotePacksFocusShowcase: "Vitrine Bons Plans",
  p18PromotePacksFocusVanity: "Lien court Vanity",

  // 2. Visual /embed/[handle] Configurator & Social Card Mini-Preview Strip
  p18EmbedConfigTitle: "Configurateur Visuel du Widget Profil",
  p18EmbedConfigSubtitle:
    "Personnalisez le thème, le nombre d’offres et l’affichage des packs, prévisualisez en direct et copiez l’iframe isolée.",
  p18EmbedThemeObsidian: "Obsidienne Sombre",
  p18EmbedThemeChampagne: "Champagne Doré",
  p18EmbedThemeLight: "Clair Éditorial",
  p18EmbedMaxOffersLabel: "Offres affichées",
  p18EmbedShowPacksLabel: "Afficher le lien vers les packs",
  p18EmbedAutoHeightLabel: "Hauteur adaptative",
  p18EmbedLiveToggleShow: "Aperçu en direct",
  p18EmbedLiveToggleHide: "Masquer l’aperçu",
  p18VisualStripTitle: "Aperçu simultané des 3 formats sociaux",
  p18VisualStripHint:
    "Cliquez sur une miniature pour inspecter ou télécharger la carte PNG haute définition.",

  // 3. Visual XP Level Progress Bar, Filter & Badges Gallery
  p18XpBannerEyebrow: "PROGRESSION DU COMPTE · XP NON MONÉTAIRE",
  p18XpBannerLevel: "Niveau {level}",
  p18XpBannerNext: "Encore {remaining} XP avant le Niveau {next}",
  p18QuestFilterAll: "Toutes",
  p18QuestFilterTodo: "À débloquer",
  p18QuestFilterClaimed: "Complétées",
  p18BadgesEarnedTitle: "Badges de jalons débloqués",
  p18BadgesEarnedEmpty: "Complétez les quêtes ci-dessus pour débloquer vos jalons permanents.",

  // 4. Print / PDF Mode on Public Offer Sheets & Client Share Reports
  p18OfferPrintBtn: "Imprimer / PDF",
  p18ReportPrintBtn: "Imprimer le rapport / PDF",

  // 5. Creator Partnership Availability Status
  p18AvailSectionEyebrow: "DISPONIBILITÉ PARTENARIATS",
  p18AvailSectionTitle: "Statut de collaboration avec les marques",
  p18AvailSectionSubtitle:
    "Affichez votre disponibilité éditoriale sur votre profil public, votre Web Media Kit et l’annuaire créateurs (zéro e-mail privé exposé).",
  p18AvailStatusLabel: "Statut actuel",
  p18AvailStatusOPEN: "Ouvert aux briefs",
  p18AvailStatusLIMITED: "Créneaux limités",
  p18AvailStatusBOOKED: "Complet ce mois-ci",
  p18AvailNextMonthLabel: "Prochain mois disponible (optionnel)",
  p18AvailNoteLabel: "Note éditoriale courte (sans e-mail)",
  p18AvailNotePlaceholder: "ex. Créneaux Tech & Lifestyle ouverts",
  p18AvailFilterAll: "Toute disponibilité",
  p18AvailNextSlotBadge: "Dispo : {month}",

  // 6 & 15. Verifiable Ledger Receipt & WebCrypto Offline SHA-256 Verifier
  p18LedgerZeroSumBadge: "SOMME = 0",
  p18LedgerReceiptBtn: "Reçu .JSON",
  p18LedgerDirectionAll: "Tous les flux",
  p18LedgerDirectionCredit: "Crédits (+)",
  p18LedgerDirectionDebit: "Débits (−)",
  p18VerifierEyebrow: "INTÉGRITÉ CRYPTOGRAPHIQUE · WEBCRYPTO NAVIGATEUR",
  p18VerifierTitle: "Vérificateur Hors-Ligne SHA-256 (Reçus & Archives)",
  p18VerifierSubtitle:
    "Déposez un Reçu du Grand Livre (.json), un Manifeste Kit Campagne (.json) ou une Archive Mensuelle (.zip) pour vérifier son empreinte SHA-256 localement dans votre navigateur. Aucune donnée n’est envoyée au serveur.",
  p18VerifierFileLabel: "Sélectionner un reçu, manifeste ou fichier d’archive",
  p18VerifierExpectedLabel: "Empreinte SHA-256 attendue (pré-remplie pour les reçus JSON)",
  p18VerifierExpectedPlaceholder: "Empreinte hexadécimale SHA-256 à 64 caractères…",
  p18VerifierComputedLabel: "Empreinte SHA-256 calculée (WebCrypto)",
  p18VerifierMatchValid: "Empreinte SHA-256 authentique vérifiée localement",
  p18VerifierMatchInvalid: "Empreinte non conforme — le contenu diffère du SHA-256 attendu",
  p18VerifierZeroSumOk: "Écriture double-entrée équilibrée vérifiée (SOMME = 0 EUR)",
  p18VerifierClearBtn: "Réinitialiser",

  // 7. 1-Click Ready-to-Post Campaign Kit (.ZIP)
  p18CampaignKitZipBtn: "Kit Campagne (.ZIP)",
  p18CampaignKitZipHint:
    "Inclut Brief PDF, 3 Scripts vidéo, Mention légale FR/UE, QR SVG & Manifeste SHA-256",

  // 8. Admin Economic Rules Visual Diff & Safety Check
  p18RulesDiffTitle: "Comparateur Visuel : Version active vs Brouillon",
  p18RulesDiffNoChanges: "Aucune différence par rapport à la version active.",
  p18RulesDiffChangedCount: "{count} paramètre(s) modifié(s)",
  p18RulesDiffColPath: "Chemin du paramètre",
  p18RulesDiffColActive: "Valeur active",
  p18RulesDiffColDraft: "Valeur brouillon",
  p18RulesSafetyValid: "Contrôles de sécurité validés · Poids catégories = 10 000 bps",
  p18RulesSafetyInvalidJson: "Syntaxe JSON invalide dans le brouillon",
  p18RulesSafetyWeightsError:
    "Les poids des catégories doivent totaliser 10 000 bps (actuel : {sum})",
  p18RulesSafetySchemaError: "Sections requises distribution ou margin manquantes",
  p18RulesSafetyGovernorWarn:
    "Note : poolBps + minimumRetainedBps dépasse 10 000 bps ; le Margin Governor plafonnera la distribution.",
  p18RulesResetDraftBtn: "Rétablir la configuration active",

  // 9. Pack 1-Click Duplication & Offer Reordering
  p18PackDuplicateBtn: "Dupliquer en brouillon",
  p18PackDuplicatedToast: "Pack copié dans l’éditeur en mode brouillon.",
  p18PackOrderUp: "Monter l’offre",
  p18PackOrderDown: "Descendre l’offre",

  // 10. Public 4-System Separation Pedagogical Simulator (/economy)
  p18FourSysEyebrow: "INVARIANT D’ARCHITECTURE · 4 SYSTÈMES SÉPARÉS",
  p18FourSysTitle: "Simulateur Pédagogique des 4 Systèmes Séparés (Non Contractuel)",
  p18FourSysSubtitle:
    "Visualisez comment des activités validées alimentent séparément le registre comptable EUR, les poids RU du cycle, l’XP permanente et les points d’événement sans aucune conversion croisée.",
  p18FourSysActivitiesLabel: "Activités validées simulées",
  p18FourSysEventToggle: "Participant inscrit à un événement sponsorisé actif",
  p18FourSysCardMoneyNote:
    "Séquestre facturé vers le revenu plateforme (0 € de gain fixe instantané)",
  p18FourSysCardRuNote: "Poids de cycle uniquement — aucun taux de change EUR fixe",
  p18FourSysCardXpNote: "Progression permanente du compte — jamais convertible en EUR",
  p18FourSysCardEventNote: "Classement concours uniquement — réglé sur sa réserve dédiée",
  p18FourSysDisclaimer:
    "Illustration 100 % pédagogique et non contractuelle. Les allocations réelles dépendent des règles versionnées et du Margin Governor.",

  // 11. Advertiser UGC Deliverables Inbox V2
  p18UgcSearchPlaceholder: "Filtrer par @handle, créateur, campagne ou pitch…",
  p18UgcFilterStateAll: "Tous les statuts",
  p18UgcFilterCampaignAll: "Toutes les campagnes",
  p18UgcExportCsvBtn: "Exporter CSV UGC",
  p18UgcBadgeHttpsOk: "URL HTTPS",
  p18UgcBadgeHttpsMissing: "Sans URL",
  p18UgcBadgeDisclosureOk: "Mention OK",
  p18UgcBadgeDisclosureHint: "Vérifier #pub sur post",

  // 12. Advertiser Creator Directory V2
  p18DirCategoryLabel: "Catégorie",
  p18DirCountryLabel: "Pays (ISO)",
  p18DirSortLabel: "Trier par",
  p18DirSortFollowers: "Taille d’audience",
  p18DirSortReliability: "Score de fiabilité",
  p18DirAlreadyInvitedBadge: "Déjà invité",
  p18DirInShortlistBadge: "En shortlist",
  p18DirOpenMediaKit: "Media Kit",

  // 13. Admin Distribution V2
  p18DistPresetPrevMonth: "Mois précédent UTC",
  p18DistPresetLast7d: "7 derniers jours (UTC)",
  p18DistPresetMtdClosed: "Mois en cours (clos)",
  p18DistExportCsvBtn: "Exporter CSV allocations",
  p18DistColHandle: "Handle",

  // 14. Command Palette ⌘K V4 Direct Keyboard Actions
  p18CmdTogglePrivacy: "Basculer le Mode discret (masquer / afficher les montants)",
  p18CmdToggleDensity: "Basculer la densité des tables (Confort / Compact)",
  p18CmdToggleSidebar: "Replier / déplier la barre latérale bureau",
  p18CmdSwitchLocale: "Changer la langue de l’interface (FR / EN)",
  p18CmdCopyPublicProfile: "Copier mon lien public Ruvora (/@handle)",
  p18CmdDownloadMonthlyZip: "Télécharger l’archive comptable du mois (.ZIP)",
  p18CmdExecutedToast: "Action exécutée.",
};
