export const pass10En = {
  // 4-tab Studio /app/promote
  p10TabStudio: "Studio & Scripts",
  p10TabPacks: "Packs & Showcase",
  p10TabAudience: "Audience & Planner",
  p10TabStats: "Links & Analytics",
  p10TabsAriaLabel: "Promotion studio sections",
  p10StatsLinksTitle: "Tracked Promotion Links",
  p10StatsLinksSubtitle:
    "All server-issued /go/ attribution links, vanity slugs, and channel activity.",
  p10StatsLinksEmpty: "Generate your first link in Studio & Scripts to start tracking visits.",
  p10StatsColTarget: "Target",
  p10StatsColUrl: "Link",
  p10StatsColEvents: "Events",
  p10StatsColBridge: "Bridge",

  // Command Palette (⌘K / Ctrl+K)
  p10CmdTrigger: "Quick jump",
  p10CmdTitle: "Quick Navigation",
  p10CmdPlaceholder: "Search pages, studio tabs, active campaigns…",
  p10CmdEmpty: "No matching destinations found.",
  p10CmdSectionNav: "Workspace",
  p10CmdSectionStudio: "Promotion Studio",
  p10CmdSectionCampaigns: "Active Campaigns",
  p10CmdHintNav: "↑↓ navigate",
  p10CmdHintEnter: "↵ open",
  p10CmdHintEsc: "Esc close",
  p10CmdExplore: "Public Discovery Marketplace (/explore)",
  p10CmdPromoteCampaign: "Promote in Studio",

  // Active Campaign 1-Click Escrow Top-Up
  p10TopUpBtn: "Top up budget",
  p10TopUpTitle: "1-Click Escrow Top-Up",
  p10TopUpAmountLabel: "Additional media budget (EUR)",
  p10TopUpSourceLabel: "Funding source",
  p10TopUpSourceAvailable: "Advertiser available balance",
  p10TopUpSourceDev: "Development simulated deposit",
  p10TopUpSubmit: "Reserve additional budget",
  p10TopUpSuccess: "Campaign escrow topped up cleanly.",
  p10TopUpZeroRuNote:
    "Append-only ledger reservation. Topping up creates 0 RU; RU follow validated delivery only.",
  p10BudgetUsedLabel: "Budget used",

  // Automated Budget Threshold Notification
  p10NotifBudgetThreshold: "Budget alert: {campaign} reached {pct}% consumed.",

  // Client-Ready Executive Campaign Report PDF 1.4
  p10ExecReportBtn: "Executive Report PDF",
  p10ExecReportTitle: "Download Executive Campaign Report PDF",

  // Structured UGC Discussion Threads
  p10UgcThreadBtn: "Discussion",
  p10UgcThreadClose: "Hide thread",
  p10UgcThreadEmpty: "No messages yet. Coordinate creative adjustments or launch timing here.",
  p10UgcThreadPlaceholder: "Write a message to coordinate this deliverable…",
  p10UgcThreadSend: "Send message",
  p10UgcThreadSent: "Message posted.",
  p10UgcThreadRoleCreator: "Creator",
  p10UgcThreadRoleAdvertiser: "Advertiser",
  p10UgcThreadZeroNote: "Coordination thread only (0 EUR / 0 RU).",
  p10NotifUgcMessage: "New UGC message from {author} on {campaign}.",

  // Advanced Promo Code Rules (maxUses & expiresAt)
  p10PromoRulesToggle: "Rules & limits",
  p10PromoRulesTitle: "Promo code rules",
  p10PromoMaxUsesLabel: "Max uses (optional)",
  p10PromoExpiresAtLabel: "Expiration date (optional)",
  p10PromoActiveLabel: "Code active",
  p10PromoRulesSave: "Save rules",
  p10PromoRulesSaved: "Promo code rules updated.",
  p10PromoUnlimited: "Unlimited",
  p10PromoNoExpiry: "No expiry",
  p10PromoExpiredBadge: "Expired",
  p10PromoCapReachedBadge: "Limit reached",
  p10PromoCapLabel: "Cap",
  p10PromoExpiresPrefix: "Until",

  // Agency Workspace Audit Log
  p10AuditTitle: "Agency Workspace Audit Log",
  p10AuditSubtitle:
    "Workspace-scoped history of campaign lifecycle, escrow funding, UGC reviews, team access, and webhook rotations.",
  p10AuditFilterAll: "All",
  p10AuditFilterCampaigns: "Campaigns",
  p10AuditFilterBilling: "Billing",
  p10AuditFilterUgc: "UGC",
  p10AuditFilterTeam: "Team & Webhooks",
  p10AuditEmpty: "No recorded audit events match this filter yet.",
  p10AuditColDate: "Date",
  p10AuditColActor: "Actor",
  p10AuditColAction: "Action",
  p10AuditColTarget: "Reference",
} as const;

export type Pass10Key = keyof typeof pass10En;

export const pass10Fr: Record<Pass10Key, string> = {
  // 4-tab Studio /app/promote
  p10TabStudio: "Studio & Scripts",
  p10TabPacks: "Packs & Vitrine",
  p10TabAudience: "Audience & Planning",
  p10TabStats: "Liens & Stats",
  p10TabsAriaLabel: "Sections du studio de promotion",
  p10StatsLinksTitle: "Liens de promotion suivis",
  p10StatsLinksSubtitle:
    "Tous vos liens d’attribution /go/, slugs personnalisés et volumes par canal.",
  p10StatsLinksEmpty: "Générez votre premier lien dans Studio & Scripts pour suivre vos visites.",
  p10StatsColTarget: "Cible",
  p10StatsColUrl: "Lien",
  p10StatsColEvents: "Événements",
  p10StatsColBridge: "Pont mobile",

  // Command Palette (⌘K / Ctrl+K)
  p10CmdTrigger: "Accès rapide",
  p10CmdTitle: "Navigation rapide",
  p10CmdPlaceholder: "Rechercher une page, un onglet du studio, une campagne…",
  p10CmdEmpty: "Aucune destination correspondante.",
  p10CmdSectionNav: "Espace de travail",
  p10CmdSectionStudio: "Studio de promotion",
  p10CmdSectionCampaigns: "Campagnes actives",
  p10CmdHintNav: "↑↓ naviguer",
  p10CmdHintEnter: "↵ ouvrir",
  p10CmdHintEsc: "Échap fermer",
  p10CmdExplore: "Place de découverte publique (/explore)",
  p10CmdPromoteCampaign: "Promouvoir dans le Studio",

  // Active Campaign 1-Click Escrow Top-Up
  p10TopUpBtn: "Recharger budget",
  p10TopUpTitle: "Recharge séquestre en 1 clic",
  p10TopUpAmountLabel: "Budget média additionnel (EUR)",
  p10TopUpSourceLabel: "Source de financement",
  p10TopUpSourceAvailable: "Solde annonceur disponible",
  p10TopUpSourceDev: "Dépôt simulé (développement)",
  p10TopUpSubmit: "Réserver le complément",
  p10TopUpSuccess: "Séquestre de campagne rechargé avec succès.",
  p10TopUpZeroRuNote:
    "Réservation au grand livre en ajout seul. Aucune RU créée au dépôt ; les RU suivent uniquement la livraison validée.",
  p10BudgetUsedLabel: "Budget consommé",

  // Automated Budget Threshold Notification
  p10NotifBudgetThreshold: "Alerte budget : {campaign} a atteint {pct} % de consommation.",

  // Client-Ready Executive Campaign Report PDF 1.4
  p10ExecReportBtn: "Rapport Exécutif PDF",
  p10ExecReportTitle: "Télécharger le rapport exécutif PDF de la campagne",

  // Structured UGC Discussion Threads
  p10UgcThreadBtn: "Discussion",
  p10UgcThreadClose: "Masquer le fil",
  p10UgcThreadEmpty:
    "Aucun message pour le moment. Coordonnez ici vos ajustements créatifs ou la date de publication.",
  p10UgcThreadPlaceholder: "Écrire un message pour ce livrable…",
  p10UgcThreadSend: "Envoyer",
  p10UgcThreadSent: "Message envoyé.",
  p10UgcThreadRoleCreator: "Créateur",
  p10UgcThreadRoleAdvertiser: "Annonceur",
  p10UgcThreadZeroNote: "Fil de coordination uniquement (0 EUR / 0 RU).",
  p10NotifUgcMessage: "Nouveau message UGC de {author} sur {campaign}.",

  // Advanced Promo Code Rules (maxUses & expiresAt)
  p10PromoRulesToggle: "Règles & plafonds",
  p10PromoRulesTitle: "Règles du code promo",
  p10PromoMaxUsesLabel: "Utilisations max (optionnel)",
  p10PromoExpiresAtLabel: "Date d’expiration (optionnel)",
  p10PromoActiveLabel: "Code actif",
  p10PromoRulesSave: "Enregistrer les règles",
  p10PromoRulesSaved: "Règles du code promo mises à jour.",
  p10PromoUnlimited: "Illimité",
  p10PromoNoExpiry: "Sans expiration",
  p10PromoExpiredBadge: "Expiré",
  p10PromoCapReachedBadge: "Plafond atteint",
  p10PromoCapLabel: "Plafond",
  p10PromoExpiresPrefix: "Jusqu’au",

  // Agency Workspace Audit Log
  p10AuditTitle: "Journal d’audit de l’espace agence",
  p10AuditSubtitle:
    "Historique isolé par espace : cycle de vie des campagnes, séquestre, revues UGC, accès équipe et rotations de clés webhook.",
  p10AuditFilterAll: "Tout",
  p10AuditFilterCampaigns: "Campagnes",
  p10AuditFilterBilling: "Budget & Séquestre",
  p10AuditFilterUgc: "UGC",
  p10AuditFilterTeam: "Équipe & Webhooks",
  p10AuditEmpty: "Aucun événement d’audit ne correspond à ce filtre.",
  p10AuditColDate: "Date",
  p10AuditColActor: "Acteur",
  p10AuditColAction: "Action",
  p10AuditColTarget: "Référence",
};
