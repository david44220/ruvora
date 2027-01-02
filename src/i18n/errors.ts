import type { Locale } from "./messages";
const errors: Record<string, [string, string]> = {
  PASSWORD_RECENTLY_USED: [
    "This password matches one of your last 5 passwords. Choose a brand-new unique passphrase.",
    "Ce mot de passe correspond à l’un de vos 5 derniers mots de passe. Choisissez une nouvelle phrase secrète unique.",
  ],
  PAYOUT_PERSONAL_GUARD_BLOCKED: [
    "This withdrawal was blocked by your Personal Withdrawal Guard (voluntary pause, daily cap, UTC block window, or allowlist-only mode).",
    "Ce retrait a été bloqué par votre Garde-Fou de Retrait personnel (pause volontaire, plafond journalier, fenêtre horaire UTC ou mode liste blanche).",
  ],
  PAYOUT_DESTINATION_QUARANTINED: [
    "This saved payout destination is still inside its mandatory 24-hour security quarantine.",
    "Cette destination de retrait enregistrée est encore en quarantaine de sécurité obligatoire de 24 heures.",
  ],
  INVALID_VIEW_KEY: [
    "This watch-only view key is invalid, revoked, or expired.",
    "Cette clé de lecture seule (view key) est invalide, révoquée ou expirée.",
  ],
  BEARER_HEADER_REQUIRED: [
    "Pass the watch-only view key exclusively via the Authorization: Bearer header (query-string tokens are rejected for security).",
    "Transmettez la clé de lecture seule uniquement via l’en-tête Authorization: Bearer (les jetons en URL sont rejetés par sécurité).",
  ],
  WEAK_OR_COMPROMISED_PASSWORD: [
    "This password appears on the local compromised or weak password denylist. Choose a stronger unique passphrase.",
    "Ce mot de passe figure dans la liste noire locale des mots de passe faibles ou compromis. Choisissez une phrase secrète unique et robuste.",
  ],
  PAYOUT_CIRCUIT_BREAKER_ACTIVE: [
    "Withdrawals are temporarily paused by a platform security circuit breaker. Your balances remain safe and intact.",
    "Les retraits sont temporairement suspendus par un disjoncteur de sécurité global. Vos soldes restent intacts et protégés.",
  ],
  ACCOUNT_NOT_LOCKED: [
    "This account is not currently under an active security lock.",
    "Ce compte n'est pas actuellement verrouillé.",
  ],
  SELF_MODERATION_FORBIDDEN: [
    "Administrators cannot unlock or moderate their own account.",
    "Un administrateur ne peut pas déverrouiller ou modérer son propre compte.",
  ],
  SECURITY_SIGNING_KEY_INVALID: [
    "The configured Ed25519 signing key is invalid. Contact the operator.",
    "La clé de signature Ed25519 configurée est invalide. Contactez l'opérateur.",
  ],
  PAYOUT_SECURITY_COOLDOWN: [
    "Payouts are temporarily locked for 60 minutes following a recent password change, password reset, or MFA recovery.",
    "Les retraits sont temporairement verrouillés pendant 60 minutes suite à un changement/réinitialisation de mot de passe ou une récupération MFA récente.",
  ],
  PASSKEY_PURPOSE_MISMATCH: [
    "This passkey challenge cannot be used for this authentication flow. Start again.",
    "Ce défi Passkey ne correspond pas à ce flux d'authentification. Veuillez réessayer.",
  ],
  REPORT_NOT_FOUND: [
    "This client campaign report is unavailable, expired, or has been revoked.",
    "Ce rapport de campagne client est indisponible, expiré ou a été révoqué.",
  ],
  REPORT_LIMIT_REACHED: [
    "Maximum 50 active client share reports per workspace.",
    "Maximum 50 rapports clients actifs par espace annonceur.",
  ],
  PROMO_CODE_EXPIRED: [
    "This promo code has expired and can no longer be redeemed.",
    "Ce code promo a expiré et ne peut plus être utilisé.",
  ],
  PROMO_CODE_LIMIT_REACHED: [
    "This promo code has reached its maximum number of uses.",
    "Ce code promo a atteint son plafond maximal d’utilisations.",
  ],
  CAMPAIGN_TOP_UP_INVALID_STATE: [
    "Only active or paused campaigns before their end date can receive an escrow top-up.",
    "Seules les campagnes actives ou en pause avant leur date de fin peuvent recevoir une recharge de séquestre.",
  ],
  UGC_MESSAGE_FORBIDDEN: [
    "You do not have permission to access or post in this UGC discussion thread.",
    "Vous n’avez pas l’autorisation d’accéder ou d’écrire dans ce fil de discussion UGC.",
  ],
  VANITY_SLUG_INVALID: [
    "Custom short slugs must use 5–40 lowercase letters or digits with at least one hyphen (for example: mira-summer).",
    "Un slug personnalisé doit contenir 5 à 40 lettres minuscules ou chiffres avec au moins un tiret (ex. mira-ete).",
  ],
  VANITY_SLUG_TAKEN: [
    "This custom short slug is already taken. Choose another memorable name.",
    "Ce slug personnalisé est déjà pris. Choisissez un autre nom mémorable.",
  ],
  BRIDGE_CAMPAIGN_ONLY: [
    "The Mobile Offer Bridge Card can only be enabled on campaign share links.",
    "La Carte Pont Mobile ne peut être activée que sur un lien de campagne.",
  ],
  POST_PLAN_LIMIT: [
    "You have reached the maximum of 100 scheduled posts. Mark or remove older entries first.",
    "Vous avez atteint la limite de 100 posts planifiés. Archivez ou supprimez d'anciens créneaux.",
  ],
  DIGEST_COOLDOWN: [
    "A weekly digest was already queued recently. Wait before queuing another one.",
    "Un résumé hebdomadaire a déjà été généré récemment. Patientez avant d'en relancer un.",
  ],
  SHARE_LINK_INVALID: [
    "This share link is incomplete or invalid. Ask its owner for the original link.",
    "Ce lien de partage est incomplet ou invalide. Demandez le lien original à son propriétaire.",
  ],
  ATTRIBUTION_TOKEN_INVALID: [
    "This attribution link is invalid. Open the creator’s original link again.",
    "Ce lien d’attribution est invalide. Rouvrez le lien original du créateur.",
  ],
  ATTRIBUTION_ACCOUNT_MISMATCH: [
    "This attribution context belongs to another account. Sign in to that account to continue.",
    "Cette attribution appartient à un autre compte. Connectez-vous à ce compte pour continuer.",
  ],
  ATTRIBUTION_EXPIRED: [
    "This attribution has expired. Open the creator’s link again before participating.",
    "Cette attribution a expiré. Rouvrez le lien du créateur avant de participer.",
  ],
  ATTRIBUTION_INACTIVE: [
    "This attribution is no longer active. Open an eligible creator link before participating.",
    "Cette attribution n’est plus active. Ouvrez un lien de créateur admissible avant de participer.",
  ],
  ATTRIBUTION_CAMPAIGN_MISMATCH: [
    "This attribution link belongs to another campaign. Return to the campaign linked by the creator.",
    "Ce lien d’attribution appartient à une autre campagne. Revenez à la campagne partagée par le créateur.",
  ],
  ATTRIBUTION_EVENT_MISMATCH: [
    "This attribution link belongs to another event. Return to the linked event before participating.",
    "Ce lien d’attribution appartient à un autre événement. Revenez à l’événement associé avant de participer.",
  ],
  ATTRIBUTION_USAGE_LIMIT: [
    "This attribution context has reached its activity limit. Additional attributed submissions are unavailable.",
    "Cette attribution a atteint sa limite d’activités. Aucune activité attribuée supplémentaire ne peut être soumise.",
  ],
  ATTRIBUTION_SNAPSHOT_MISMATCH: [
    "This activity’s attribution needs an operator review before rewards can be validated.",
    "L’attribution de cette activité doit être examinée par un opérateur avant la validation des contributions.",
  ],
  SELF_ATTRIBUTION: [
    "Your own activity or advertising campaign cannot generate creator credit for you.",
    "Votre propre activité ou campagne publicitaire ne peut pas vous attribuer de contribution créateur.",
  ],
  SELF_REFERRAL: [
    "You cannot receive referral rewards for your own account or advertising campaigns.",
    "Vous ne pouvez pas recevoir de contributions de parrainage pour votre propre compte ou vos campagnes publicitaires.",
  ],
  CREATOR_INELIGIBLE: [
    "Creator attribution is unavailable for this profile. The creator must meet the current eligibility requirements.",
    "L’attribution créateur est indisponible pour ce profil. Le créateur doit respecter les conditions d’admissibilité en vigueur.",
  ],
  CREATOR_CAMPAIGN_INELIGIBLE: [
    "This profile does not meet the campaign’s country, category or audience criteria.",
    "Ce profil ne respecte pas les critères de pays, de catégorie ou d’audience de la campagne.",
  ],
  CAMPAIGN_REGION_INELIGIBLE: [
    "This campaign is unavailable in your declared country. Choose an eligible opportunity.",
    "Cette campagne est indisponible dans votre pays déclaré. Choisissez une opportunité admissible.",
  ],
  SHARE_LINK_INACTIVE: [
    "This share link is unavailable. Ask its owner for a current link.",
    "Ce lien de partage est indisponible. Demandez un lien actuel à son propriétaire.",
  ],
  REFERRAL_CONTEXT_REQUIRED: [
    "A valid explicit referral link is required before a new account can attach a referrer.",
    "Un lien de parrainage explicite et valide est requis pour rattacher un parrain à un nouveau compte.",
  ],
  REFERRAL_ACCOUNT_EXISTS: [
    "Referral links apply only before account creation. An existing account cannot attach a new referrer.",
    "Les liens de parrainage s’appliquent avant la création du compte. Un compte existant ne peut pas ajouter de nouveau parrain.",
  ],
  REFERRAL_ALREADY_BOUND: [
    "This account already has a direct referrer. Its originating referrer cannot be changed.",
    "Ce compte possède déjà un parrain direct. Son parrain d’origine ne peut pas être modifié.",
  ],
  REFERRAL_LOOP: [
    "This referral would create a cycle and cannot be accepted.",
    "Ce parrainage créerait une boucle et ne peut pas être accepté.",
  ],
  REFERRER_INELIGIBLE: [
    "This referrer is currently ineligible. No referral reward can be created.",
    "Ce parrain n’est actuellement pas admissible. Aucune contribution de parrainage ne peut être créée.",
  ],
  CONVERSION_PROVIDER_REJECTED: [
    "The provider rejected or reversed this conversion. It cannot be validated.",
    "Le prestataire a rejeté ou annulé cette conversion. Elle ne peut pas être validée.",
  ],
  UNTRUSTED_CREATOR_ATTRIBUTION: [
    "This older creator claim has no trusted origin. Request an operator review; it cannot create new creator rewards.",
    "Cette ancienne attribution créateur ne possède pas d’origine fiable. Demandez un examen opérateur ; elle ne peut pas créer de nouvelles contributions créateur.",
  ],
  MFA_REQUIRED: [
    "Enroll an authenticator before this action.",
    "Configurez une application d’authentification avant cette action.",
  ],
  FRESH_AUTH_REQUIRED: [
    "Confirm your password and a new authenticator code before continuing.",
    "Confirmez votre mot de passe et un nouveau code d’authentification pour continuer.",
  ],
  INVALID_MFA_CODE: [
    "This authenticator code is invalid, expired or already used. Wait for the next code.",
    "Ce code est incorrect, expiré ou déjà utilisé. Attendez le prochain code.",
  ],
  MFA_ALREADY_ENABLED: [
    "An authenticator is already enrolled for this account.",
    "Une application d’authentification est déjà configurée pour ce compte.",
  ],
  MFA_ENROLLMENT_EXPIRED: [
    "Start a new authenticator enrollment in this session.",
    "Recommencez la configuration de l’authentification dans cette session.",
  ],
  INVALID_RECOVERY_CODE: [
    "This recovery code is invalid or already used.",
    "Ce code de récupération est incorrect ou déjà utilisé.",
  ],
  INVALID_SECURITY_TOKEN: [
    "This link is invalid, expired or already used. Request a new link.",
    "Ce lien est incorrect, expiré ou déjà utilisé. Demandez un nouveau lien.",
  ],
  SECURITY_KEY_REQUIRED: [
    "Security services are unavailable. Contact the operator.",
    "Les services de sécurité sont indisponibles. Contactez l’opérateur.",
  ],
  INVALID_SECRET_BOX: [
    "Protected security data could not be read. Contact the operator.",
    "Les données de sécurité protégées sont illisibles. Contactez l’opérateur.",
  ],
  INVALID_TOTP_INPUT: [
    "Check the authenticator code and try again.",
    "Vérifiez le code d’authentification et réessayez.",
  ],
  INVALID_TOTP_SECRET: [
    "Authenticator setup is invalid. Start a new enrollment.",
    "La configuration est incorrecte. Recommencez l’inscription de l’authentificateur.",
  ],
  MFA_SEED_CONFLICT: [
    "The existing authenticator cannot be overwritten by development setup.",
    "La configuration de développement ne peut pas remplacer l’authentificateur existant.",
  ],
  DEV_SEED_DISABLED: [
    "Development account setup is disabled in this environment.",
    "La création de comptes de développement est désactivée dans cet environnement.",
  ],
  DEVELOPMENT_ONLY: [
    "This simulated feature is available only in development.",
    "Cette fonctionnalité simulée est disponible uniquement en développement.",
  ],
  INVALID_ENVIRONMENT: [
    "The application environment is not configured correctly.",
    "L’environnement de l’application est mal configuré.",
  ],
  UNSAFE_ENVIRONMENT: [
    "The environment configuration does not meet security requirements.",
    "La configuration de l’environnement ne respecte pas les exigences de sécurité.",
  ],
  EMAIL_PROVIDER_UNAVAILABLE: [
    "Email delivery is unavailable. Contact the operator.",
    "L’envoi d’e-mails est indisponible. Contactez l’opérateur.",
  ],
  APPROVAL_ACTOR_INELIGIBLE: [
    "An active independent administrator must authorize this action.",
    "Un administrateur actif et indépendant doit autoriser cette action.",
  ],
  SELF_APPROVAL: [
    "A requester or beneficiary cannot provide the independent approval.",
    "Le demandeur ou un bénéficiaire ne peut pas fournir l’approbation indépendante.",
  ],
  APPROVAL_EXPIRED: [
    "This approval request is expired or already reviewed. Create a new request.",
    "Cette demande est expirée ou déjà examinée. Créez une nouvelle demande.",
  ],
  APPROVAL_REQUIRED: [
    "A current independent approval is required before execution.",
    "Une approbation indépendante en cours de validité est requise avant l’exécution.",
  ],
  APPROVAL_PAYLOAD_MISMATCH: [
    "The operation changed after approval. Request a new approval.",
    "L’opération a changé depuis l’approbation. Demandez une nouvelle approbation.",
  ],
  PAYMENT_PROVIDER_UNAVAILABLE: [
    "Live payments are unavailable. No delivery adapter is connected.",
    "Les paiements réels sont indisponibles. Aucun prestataire n’est connecté.",
  ],
  PAYOUT_UNAVAILABLE: [
    "Payout delivery is not connected.",
    "Aucun prestataire de versement n’est connecté.",
  ],
  PAYMENT_AMOUNT_EXCEEDED: [
    "Refunds and chargebacks cannot exceed the original deposit.",
    "Les remboursements et contestations ne peuvent pas dépasser le dépôt initial.",
  ],
  PAYMENT_CORRELATION_FAILED: [
    "The provider record does not match the original payment.",
    "L’enregistrement du prestataire ne correspond pas au paiement initial.",
  ],
  DEMO_PROVENANCE_MISMATCH: [
    "Development evidence cannot be used for live activity.",
    "Une preuve de développement ne peut pas être utilisée pour une activité réelle.",
  ],
  CONVERSION_CORRELATION_FAILED: [
    "The conversion does not match this campaign and activity.",
    "La conversion ne correspond pas à cette campagne et à cette activité.",
  ],
  CONVERSION_TIME_INVALID: [
    "The conversion occurred outside the eligible time window.",
    "La conversion a eu lieu en dehors de la période admissible.",
  ],
  CONVERSION_IDEMPOTENCY_CONFLICT: [
    "This conversion identity was already used with different evidence.",
    "Cet identifiant de conversion a déjà été utilisé avec d’autres preuves.",
  ],
  CONVERSION_TERMINAL: [
    "A rejected or reversed conversion cannot become valid again.",
    "Une conversion rejetée ou annulée ne peut pas redevenir valide.",
  ],
  CONVERSION_NOT_FOUND: [
    "The original conversion must be received before its reversal.",
    "La conversion initiale doit être reçue avant son annulation.",
  ],
  WEBHOOK_PROVIDER_UNKNOWN: [
    "This callback provider is not configured.",
    "Ce prestataire de notification n’est pas configuré.",
  ],
  WEBHOOK_SECRET_REQUIRED: [
    "Callback authentication is not configured. Contact the operator.",
    "L’authentification des notifications n’est pas configurée. Contactez l’opérateur.",
  ],
  INVALID_WEBHOOK_SIGNATURE: [
    "The callback signature could not be authenticated.",
    "La signature de la notification n’a pas pu être authentifiée.",
  ],
  WEBHOOK_TIMESTAMP_EXPIRED: [
    "The callback signature timestamp is outside the permitted window.",
    "L’horodatage de la signature est en dehors du délai autorisé.",
  ],
  INVALID_WEBHOOK_BODY: [
    "The callback body is not valid JSON.",
    "Le contenu de la notification n’est pas un JSON valide.",
  ],
  WEBHOOK_TYPE_UNSUPPORTED: [
    "This provider cannot submit that callback type.",
    "Ce prestataire ne peut pas envoyer ce type de notification.",
  ],
  WEBHOOK_IDEMPOTENCY_CONFLICT: [
    "This callback identifier was already used with different content.",
    "Cet identifiant de notification a déjà été utilisé avec un contenu différent.",
  ],
  WEBHOOK_EVENT_EXPIRED: [
    "The callback event is outside the supported reconciliation window.",
    "La notification est en dehors de la période de rapprochement prise en charge.",
  ],
  WEBHOOK_LEASE_LOST: [
    "Another worker is processing this callback.",
    "Un autre processus traite cette notification.",
  ],
  WEBHOOK_NOT_RETRYABLE: [
    "Only failed callbacks can be retried.",
    "Seules les notifications en échec peuvent être relancées.",
  ],
  WEBHOOK_PROCESSING_FAILED: [
    "Callback processing failed. Review the operator queue.",
    "Le traitement de la notification a échoué. Consultez la file opérateur.",
  ],
  INVALID_WEBHOOK_PAYLOAD: [
    "The callback data does not match the required format.",
    "Les données de la notification ne respectent pas le format requis.",
  ],
  EMAIL_DELIVERY_FAILED: [
    "Email delivery failed and will follow the configured retry policy.",
    "L’envoi de l’e-mail a échoué et suivra la politique de relance configurée.",
  ],
  INVALID_CREDENTIALS: [
    "The email address or password is incorrect.",
    "L’adresse e-mail ou le mot de passe est incorrect.",
  ],
  EMAIL_EXISTS: [
    "An account already uses this email address. Log in instead.",
    "Un compte utilise déjà cette adresse e-mail. Connectez-vous.",
  ],
  HANDLE_UNAVAILABLE: [
    "This handle is already taken. Choose another.",
    "Cet identifiant est déjà utilisé. Choisissez-en un autre.",
  ],
  VALIDATION_ERROR: [
    "Check the form fields. Use complete HTTPS links and the required limits.",
    "Vérifiez les champs. Utilisez des liens HTTPS complets et respectez les limites.",
  ],
  RATE_LIMITED: [
    "Too many attempts. Please try again later.",
    "Trop de tentatives. Réessayez plus tard.",
  ],
  FREQUENCY_CAP: [
    "You have reached this campaign’s daily participation limit.",
    "Vous avez atteint la limite quotidienne de cette campagne.",
  ],
  FORBIDDEN: [
    "Your account does not have access to this action.",
    "Votre compte ne permet pas cette action.",
  ],
  UNAUTHENTICATED: ["Log in to continue.", "Connectez-vous pour continuer."],
  ECONOMIC_HOLD: [
    "Your account is on an economic hold and needs operator review.",
    "Votre compte fait l’objet d’un gel économique et doit être examiné.",
  ],
  POLICY_INELIGIBLE: [
    "Complete onboarding and check regional eligibility before participating.",
    "Terminez votre profil et vérifiez votre éligibilité régionale avant de participer.",
  ],
  POLICY_NOT_CONFIGURED: [
    "Participation is not open yet. The operator must configure eligibility.",
    "La participation n’est pas encore ouverte. L’opérateur doit configurer l’éligibilité.",
  ],
  INVALID_BUDGET: [
    "Unit cost must fit the daily budget, and the daily budget must fit the total.",
    "Le coût unitaire doit respecter le budget quotidien, lui-même inférieur au budget total.",
  ],
  INVALID_WINDOW: [
    "The end must be after the start and in the future.",
    "La fin doit suivre le début et se situer dans le futur.",
  ],
  INVALID_PERIOD: [
    "Choose a finished period: its end must be before now and after its start.",
    "Choisissez une période terminée : la fin doit être passée et postérieure au début.",
  ],
  INSUFFICIENT_FUNDS: [
    "There is not enough funded campaign budget for this activity.",
    "Le budget financé de la campagne est insuffisant pour cette activité.",
  ],
  BUDGET_EXCEEDED: [
    "This funding would exceed the campaign’s total budget.",
    "Ce financement dépasserait le budget total de la campagne.",
  ],
  CAMPAIGN_INACTIVE: [
    "This campaign is no longer accepting participation.",
    "Cette campagne n’accepte plus de participation.",
  ],
  REVIEW_CONFLICT: [
    "An independent administrator must review activity that benefits your account.",
    "Un autre administrateur doit examiner une activité dont votre compte bénéficie.",
  ],
  EVENT_NOT_JOINED: [
    "Join the linked event before submitting this activity.",
    "Rejoignez l’événement associé avant de soumettre cette activité.",
  ],
  STALE_PREVIEW: [
    "The underlying records changed. Create a new distribution preview.",
    "Les données ont changé. Créez un nouvel aperçu de distribution.",
  ],
  STALE_RULES: [
    "The active policy changed. Create a new distribution preview.",
    "La politique active a changé. Créez un nouvel aperçu de distribution.",
  ],
  PERIOD_OVERLAP: [
    "This period overlaps a distribution already finalized.",
    "Cette période chevauche une distribution déjà finalisée.",
  ],
  PAYMENTS_UNAVAILABLE: [
    "Campaign funding is unavailable. No live payment provider is connected.",
    "Le financement est indisponible. Aucun prestataire de paiement réel n’est connecté.",
  ],
  ACTIVITY_INELIGIBLE: [
    "The activity does not meet the validation requirements. Review its evidence and budget.",
    "L’activité ne remplit pas les critères de validation. Vérifiez les preuves et le budget.",
  ],
  IDEMPOTENCY_CONFLICT: [
    "This operation key was already used with different details. Reload before continuing.",
    "Cette clé d’opération a déjà servi avec d’autres données. Rechargez la page.",
  ],
  SELF_PARTICIPATION: [
    "You cannot participate in your own advertising campaign.",
    "Vous ne pouvez pas participer à votre propre campagne publicitaire.",
  ],
  INVALID_CAMPAIGN_STATE: [
    "This campaign cannot change to that status from its current state.",
    "Cette campagne ne peut pas changer vers cet état depuis son statut actuel.",
  ],
  FINALIZED_HISTORY: [
    "Activity included in a finalized distribution is immutable and requires a separately reviewed recovery operation.",
    "Une activité incluse dans une distribution finalisée est immuable et requiert une opération de récupération distincte.",
  ],
  QUEST_NOT_FOUND: [
    "This progression quest does not exist.",
    "Cette quête de progression n’existe pas.",
  ],
  QUEST_NOT_COMPLETED: [
    "Complete the quest requirements before claiming its XP.",
    "Terminez les conditions de la quête avant de réclamer ses XP.",
  ],
  PLATFORM_URL_MISMATCH: [
    "The profile link must match the selected social platform.",
    "Le lien de profil doit correspondre au réseau social sélectionné.",
  ],
  AUDIENCE_CHALLENGE_REQUIRED: [
    "Generate a bio verification code before confirming ownership.",
    "Générez d’abord un code de vérification avant de confirmer votre profil.",
  ],
  PROMO_CODE_INVALID: [
    "This promo code is invalid or inactive for this campaign.",
    "Ce code promo est invalide ou inactif pour cette campagne.",
  ],
  USER_NOT_FOUND: [
    "No active Ruvora account matches this email address.",
    "Aucun compte Ruvora actif ne correspond à cette adresse e-mail.",
  ],
  SELF_INVITE: [
    "You are already the owner of this workspace.",
    "Vous êtes déjà propriétaire de cet espace.",
  ],
  KYC_REQUIRED: [
    "Complete KYC identity verification before requesting production payouts.",
    "Complétez votre vérification d’identité (KYC) avant un retrait en production.",
  ],
  PAYOUT_NOT_FOUND: ["Payout request not found.", "Demande de retrait introuvable."],
  PAYOUT_ALREADY_FINALIZED: [
    "This payout request has already been finalized.",
    "Cette demande de retrait est déjà finalisée.",
  ],
  ACTIVITY_NOT_DISPUTABLE: [
    "Only rejected activities can be appealed.",
    "Seules les activités rejetées peuvent faire l’objet d’une contestation.",
  ],
  DISPUTE_ALREADY_EXISTS: [
    "An appeal has already been filed for this activity.",
    "Une contestation a déjà été déposée pour cette activité.",
  ],
  FOUR_EYES_REQUIRED: [
    "A different independent administrator must review this appeal.",
    "Un second administrateur indépendant différent doit examiner cette contestation.",
  ],
  EVIDENCE_TOO_LARGE: [
    "Evidence image must not exceed 2 MB.",
    "L’image justificative ne doit pas dépasser 2 Mo.",
  ],
  INVALID_EVIDENCE_FORMAT: [
    "Only verified PNG, JPEG, or WebP images are accepted.",
    "Seules les images PNG, JPEG ou WebP vérifiées sont acceptées.",
  ],
  WORKSPACE_PERMISSION_DENIED: [
    "Your workspace role does not allow this action.",
    "Votre rôle dans cet espace annonceur n’autorise pas cette action.",
  ],
  CREATOR_CAP_REACHED: [
    "You have reached the maximum total participations allowed for this campaign.",
    "Vous avez atteint le nombre maximal de participations autorisées sur cette campagne.",
  ],
  BIO_CODE_NOT_FOUND: [
    "The verification code was not detected on the public profile page.",
    "Le code de vérification n’a pas été détecté sur la page de profil publique.",
  ],
  PENDING_PAYOUT_EXISTS: [
    "Resolve pending payout requests before anonymizing your account.",
    "Régularisez vos demandes de retrait en cours avant d’anonymiser votre compte.",
  ],
  PASSKEY_REPLAY_DETECTED: [
    "Passkey counter anomaly detected. Verification rejected.",
    "Anomalie de compteur détectée sur la passkey. Vérification refusée.",
  ],
  SHOWCASE_LIMIT: [
    "You can pin up to 6 active campaigns in your public showcase.",
    "Vous pouvez épingler jusqu’à 6 campagnes actives dans votre vitrine publique.",
  ],
  COLLECTION_NOT_FOUND: [
    "This offer collection is not available.",
    "Cette collection d’offres n’est pas disponible.",
  ],
  COLLECTION_LIMIT: [
    "You can maintain up to 12 offer collections.",
    "Vous pouvez gérer jusqu’à 12 collections d’offres.",
  ],
  INVALID_COLLECTION_SLUG: [
    "Use 3 to 40 lowercase letters, digits or hyphens for a collection slug.",
    "Utilisez 3 à 40 lettres minuscules, chiffres ou tirets pour le slug de collection.",
  ],
  AUDIENCE_CAPTURE_DISABLED: [
    "This creator has disabled newsletter subscriptions.",
    "Ce créateur a désactivé les inscriptions à sa liste.",
  ],
  INVALID_AUDIENCE_TOKEN: [
    "This subscription confirmation or unsubscribe link is invalid or already used.",
    "Ce lien de confirmation ou de désinscription est invalide ou déjà utilisé.",
  ],
  SUBSCRIBER_NOT_FOUND: [
    "This subscriber record could not be found.",
    "Cet abonné est introuvable.",
  ],
  SAVED_CAMPAIGN_LIMIT: [
    "You can save up to 30 offers in your watchlist.",
    "Vous pouvez sauvegarder jusqu’à 30 offres dans vos favoris.",
  ],
  AUDIENCE_BROADCAST_COOLDOWN: [
    "You can send one audience drop every 24 hours to protect subscriber trust.",
    "Vous pouvez envoyer un Drop d’audience toutes les 24 heures pour préserver la confiance de vos abonnés.",
  ],
  NO_CONFIRMED_SUBSCRIBERS: [
    "At least one confirmed double opt-in subscriber is required before sending a drop.",
    "Au moins un abonné confirmé en double opt-in est requis avant d’envoyer un Drop.",
  ],
  INVALID_SUB_ID: [
    "Use 2 to 40 lowercase letters, digits, hyphens, or underscores for a post tag (subId).",
    "Utilisez 2 à 40 lettres minuscules, chiffres, tirets ou underscores pour un tag de post (subId).",
  ],
  MAIL_OUTBOX_NOT_FOUND: [
    "This outbox email record could not be found.",
    "Cet e-mail de la file d’envoi est introuvable.",
  ],
  MAIL_OUTBOX_NOT_RETRYABLE: [
    "Only failed outbox deliveries can be manually re-queued.",
    "Seuls les e-mails en échec peuvent être remis en file manuellement.",
  ],
  AVATAR_TOO_LARGE: [
    "Profile avatar must be at most 2 MB.",
    "L’avatar du profil ne doit pas dépasser 2 Mo.",
  ],
  INVALID_AVATAR_FORMAT: [
    "Only verified PNG, JPEG, or WebP images are accepted for avatars.",
    "Seules les images PNG, JPEG ou WebP vérifiées sont acceptées pour l’avatar.",
  ],
  BRAND_INQUIRIES_DISABLED: [
    "This creator is not currently accepting public collaboration inquiries.",
    "Ce créateur n’accepte pas actuellement de demandes de collaboration publiques.",
  ],
  INQUIRY_NOT_FOUND: [
    "This collaboration inquiry could not be found.",
    "Cette demande de collaboration est introuvable.",
  ],
  BROADCAST_NOT_FOUND: [
    "This audience drop could not be found.",
    "Ce Drop d’audience est introuvable.",
  ],
  BROADCAST_NOT_CANCELLABLE: [
    "Only scheduled audience drops that have not been sent yet can be cancelled.",
    "Seuls les Drops planifiés non encore envoyés peuvent être annulés.",
  ],
  INVALID_SCHEDULE_TIME: [
    "Choose a future time within the next 30 days to schedule an audience drop.",
    "Choisissez une date future dans les 30 prochains jours pour planifier un Drop.",
  ],
  SHARE_LINK_NOT_FOUND: [
    "This tracked promotion link could not be found.",
    "Ce lien de promotion tracké est introuvable.",
  ],
  GOAL_NOT_READY: [
    "Complete at least one monthly goal target before claiming the XP milestone.",
    "Atteignez au moins un objectif mensuel avant de réclamer le jalon XP.",
  ],
  SHORTLIST_NOT_FOUND: [
    "This creator shortlist could not be found in your workspace.",
    "Cette shortlist de créateurs est introuvable dans votre espace.",
  ],
  SHORTLIST_LIMIT_REACHED: [
    "You have reached the maximum number of saved shortlists for this workspace.",
    "Vous avez atteint le nombre maximal de shortlists pour cet espace.",
  ],
  TEMPLATE_NOT_FOUND: [
    "This personal campaign template could not be found.",
    "Ce modèle de campagne personnel est introuvable.",
  ],
  TEMPLATE_LIMIT_REACHED: [
    "You have reached the maximum number of personal templates for this workspace.",
    "Vous avez atteint le nombre maximal de modèles personnels pour cet espace.",
  ],
  FILTER_NOT_FOUND: [
    "This saved opportunity filter could not be found.",
    "Ce filtre d'opportunités sauvegardé est introuvable.",
  ],
  FILTER_LIMIT_REACHED: [
    "You have reached the maximum of 5 saved opportunity filters.",
    "Vous avez atteint la limite de 5 filtres d'opportunités sauvegardés.",
  ],
  ADMIN_CIDR_SELF_LOCKOUT: [
    "Your new IP/CIDR allowlist must include your current IP address to prevent self-lockout.",
    "Votre nouvelle liste blanche IP/CIDR doit inclure votre adresse IP actuelle pour éviter tout auto-blocage.",
  ],
  ADMIN_IP_NOT_ALLOWED: [
    "Your current IP address is not authorized by your administrator CIDR allowlist.",
    "Votre adresse IP actuelle n'est pas autorisée par votre liste blanche CIDR administrateur.",
  ],
  INVALID_CIDR: [
    "One or more IPv4/IPv6 CIDR entries are invalid. Example: 203.0.113.0/24 or 127.0.0.1/32.",
    "Une ou plusieurs entrées IPv4/IPv6 CIDR sont invalides. Exemple : 203.0.113.0/24 ou 127.0.0.1/32.",
  ],
  DEVICE_CHALLENGE_INVALID: [
    "This device verification challenge is invalid, expired, or already used. Sign in again.",
    "Ce défi de vérification d'appareil est invalide, expiré ou déjà utilisé. Reconnectez-vous.",
  ],
  DEVICE_CHALLENGE_CODE_INVALID: [
    "The 6-digit verification code is incorrect. Please check and try again.",
    "Le code de vérification à 6 chiffres est incorrect. Vérifiez et réessayez.",
  ],
  DEVICE_CHALLENGE_LOCKED: [
    "Too many failed attempts. The verification challenge was revoked and active sessions terminated.",
    "Trop de tentatives échouées. Le défi a été révoqué et vos sessions actives ont été fermées.",
  ],
  EMERGENCY_TOKEN_INVALID: [
    "This emergency security link is invalid, expired, or has already been used.",
    "Ce lien d'urgence de sécurité est invalide, expiré ou a déjà été utilisé.",
  ],
  LAST_PASSKEY_LOCKED: [
    "Disable Passkey-Only Sign-In Lock or register another Passkey before deleting your last Passkey.",
    "Désactivez le verrouillage Passkey uniquement ou ajoutez une autre Passkey avant de supprimer votre dernière Passkey.",
  ],
  PASSKEY_REQUIRED_FOR_LOCK: [
    "Register at least one FIDO2 Passkey before enabling Passkey-Only Sign-In Lock.",
    "Enregistrez au moins une Passkey FIDO2 avant d’activer le mode Passkey uniquement.",
  ],
  SELF_SESSION_REVOKE_FORBIDDEN: [
    "Administrators cannot revoke their own session via the staff monitor (Four-Eyes separation). Use your Security Center.",
    "Un administrateur ne peut pas révoquer sa propre session depuis le moniteur staff (séparation 4-Yeux). Utilisez votre Centre Sécurité.",
  ],
  SESSION_NOT_FOUND: [
    "This active session could not be found or has already expired.",
    "Cette session active est introuvable ou a déjà expiré.",
  ],
  STEP_UP_REQUIRED: [
    "Confirm with your current password or an active 15-minute MFA verification.",
    "Confirmez avec votre mot de passe actuel ou une vérification MFA active (< 15 min).",
  ],
  INVALID_DATE_RANGE: [
    "The end date must be on or after the start date.",
    "La date de fin doit être postérieure ou égale à la date de début.",
  ],
  ACCOUNT_TRAVEL_LOCKED: [
    "Travel Vault Lock is active. Sensitive mutations are paused in read-only mode until the lock expires or is lifted.",
    "Le Verrou Voyage est actif. Les actions sensibles sont gelées en lecture seule jusqu'à son expiration ou sa levée.",
  ],
  TRAVEL_LOCK_NOT_ACTIVE: [
    "Travel Vault Lock is not currently active.",
    "Le Verrou Voyage n’est pas actif actuellement.",
  ],
  TRAVEL_LOCK_STRONG_LIFT_REQUIRED: [
    "Immediate lift requires both fresh TOTP MFA and a verified FIDO2 Passkey within 15 minutes, or use the 12-hour lift.",
    "La levée immédiate exige MFA TOTP récent ET Passkey FIDO2 vérifiée (< 15 min), ou utilisez la levée planifiée sous 12 h.",
  ],
  MEMBER_CIDR_SELF_LOCKOUT: [
    "Your current IP address must be included in your allowlist to avoid locking yourself out.",
    "Votre adresse IP actuelle doit figurer dans la liste pour éviter tout auto-blocage.",
  ],
  MEMBER_IP_NOT_ALLOWED: [
    "This network address is not permitted by your personal IP/CIDR allowlist.",
    "Cette adresse réseau n’est pas autorisée par votre liste blanche IP/CIDR personnelle.",
  ],
  WITHDRAWAL_STRUCTURING_BLOCKED: [
    "Hourly withdrawal velocity limit reached (max 3 requests per 60 minutes). Please wait before retrying.",
    "Limite de fréquence des retraits atteinte (3 demandes max par 60 min). Patientez avant de réessayer.",
  ],
  PAYOUT_LOOKALIKE_CONFIRM_REQUIRED: [
    "This destination closely resembles one of your saved accounts. Enter its last 4 characters to confirm safely.",
    "Cette destination ressemble fortement à un compte enregistré. Saisissez ses 4 derniers caractères pour confirmer.",
  ],
  SUSPICIOUS_IDN_HOMOGLYPH: [
    "This URL contains mixed-script IDN homoglyph characters and was rejected for security.",
    "Cette URL contient des caractères homoglyphes IDN à scripts mélangés et a été bloquée par sécurité.",
  ],
  DOMAIN_BLOCKED_BY_POLICY: [
    "This domain is blocked by platform security policy.",
    "Ce domaine est bloqué par la politique de sécurité de la plateforme.",
  ],
  INVALID_DOMAIN: [
    "Enter a valid public domain name (for example: domain.example).",
    "Saisissez un nom de domaine public valide (ex. domaine.example).",
  ],
  EXPORT_BURST_BLOCKED: [
    "Export rate limit reached (max 10 sensitive exports per 10 minutes). Wait briefly before retrying.",
    "Limite de rafale d’exports atteinte (10 exports sensibles max par 10 min). Patientez avant de réessayer.",
  ],
  ANCHOR_ALREADY_EXISTS: [
    "This exact SHA-256 file fingerprint is already anchored on your account.",
    "Cette empreinte SHA-256 exacte est déjà ancrée sur votre compte.",
  ],
  ANCHOR_NOT_FOUND: ["Document anchor not found.", "Ancrage documentaire introuvable."],
  ANCHOR_LIMIT_REACHED: [
    "You have reached the maximum of 50 anchored document fingerprints.",
    "Vous avez atteint la limite de 50 empreintes documentaires ancrées.",
  ],
  SAVED_CAMPAIGN_NOT_FOUND: [
    "Save this offer to your watchlist before adding a private note.",
    "Enregistrez cette offre dans vos favoris avant d’ajouter une note privée.",
  ],
  ALERT_RULE_LIMIT_REACHED: [
    "You have reached the maximum of 15 custom alert rules.",
    "Vous avez atteint la limite de 15 règles d’alerte personnalisées.",
  ],
  TEAM_NOTE_LIMIT_REACHED: [
    "This campaign has reached the maximum of 50 internal team notes.",
    "Cette campagne a atteint la limite de 50 notes d’équipe internes.",
  ],
  SELF_PURCHASE_FORBIDDEN: [
    "Creators cannot purchase their own storefront items or send tips to themselves.",
    "Un créateur ne peut pas acheter ses propres produits ni s’envoyer de soutien direct.",
  ],
  FEATURED_SLOTS_FULL: [
    "All 3 featured placement slots are currently occupied. Try again once a slot expires.",
    "Les 3 emplacements mis en avant sont déjà occupés. Réessayez dès qu’un créneau se libère.",
  ],
  CAMPAIGN_ALREADY_FEATURED: [
    "This campaign already has an active Featured Placement Boost.",
    "Cette campagne bénéficie déjà d’une mise en avant active.",
  ],
  CAMPAIGN_NOT_ACTIVE: [
    "Only active, already-approved campaigns can receive a Featured Placement Boost.",
    "Seules les campagnes actives et déjà validées peuvent être mises en avant.",
  ],
  STORE_PRODUCT_LIMIT_REACHED: [
    "You have reached the maximum of 12 active storefront products.",
    "Vous avez atteint la limite de 12 produits actifs dans votre boutique créateur.",
  ],
  PRIORITY_REVIEW_ALREADY_ACTIVE: [
    "A Priority Review Pass is already active on this item.",
    "Un Passage Prioritaire est déjà actif sur cet élément.",
  ],
  CAMPAIGN_NOT_PENDING_REVIEW: [
    "Priority Review Pass is only available while the campaign is pending review.",
    "Le Passage Prioritaire est réservé aux campagnes en attente de modération.",
  ],
  EVENT_NOT_PENDING_REVIEW: [
    "Priority Review Pass is only available while the event is pending review.",
    "Le Passage Prioritaire est réservé aux événements en attente de modération.",
  ],
  AGREEMENT_ALREADY_EXECUTED: [
    "This collaboration agreement has already been counter-signed and is immutable.",
    "Cet accord de collaboration a déjà été contre-signé et ne peut plus être modifié.",
  ],
  INVALID_OR_EXPIRED_TOKEN: [
    "This counter-signature token is invalid, expired, or has already been used.",
    "Ce jeton de contre-signature est invalide, expiré ou déjà utilisé.",
  ],
  WORKSPACE_SEAT_LIMIT_REACHED: [
    "Your current workspace plan has reached its team seat limit. Upgrade your SaaS plan to add more seats.",
    "Votre forfait workspace a atteint sa limite de sièges équipe. Passez au forfait supérieur pour en ajouter.",
  ],
  COMMERCE_PAUSED: [
    "Monetary commerce transfers are temporarily paused by platform security.",
    "Les transferts commerciaux EUR sont temporairement suspendus par sécurité.",
  ],
  CREATOR_UNAVAILABLE: [
    "This creator storefront is currently unavailable.",
    "Cette boutique créateur est actuellement indisponible.",
  ],
  COMMERCE_VELOCITY_BLOCKED: [
    "Commerce velocity safety ceiling reached (max €2,000/24h or 15 transactions/hour). Try again later.",
    "Plafond de sécurité vélocité commerce atteint (max 2 000 €/24 h ou 15 transactions/heure). Réessayez plus tard.",
  ],
  SELF_ESCROW_FORBIDDEN: [
    "A creator cannot fund a Deal Room escrow for their own agreement.",
    "Un créateur ne peut pas financer le séquestre Deal Room de son propre accord.",
  ],
  AGREEMENT_NOT_EXECUTED: [
    "Both creator and brand must sign the agreement before funding escrow.",
    "Le créateur et la marque doivent signer l’accord avant de financer le séquestre.",
  ],
  ESCROW_ALREADY_FUNDED: [
    "An escrow already exists for this agreement.",
    "Un séquestre existe déjà pour cet accord.",
  ],
  ESCROW_ALREADY_SETTLED: [
    "This Deal Room escrow has already been finalized.",
    "Ce séquestre Deal Room a déjà été finalisé.",
  ],
  ACTIVE_ESCROW_EXISTS: [
    "Account erasure is blocked while an active Deal Room escrow is still open.",
    "L’effacement du compte est bloqué tant qu’un séquestre Deal Room reste ouvert.",
  ],
  SPOTLIGHT_ALREADY_ACTIVE: [
    "Your creator profile already has an active Spotlight Boost on /creators.",
    "Votre profil créateur dispose déjà d’une mise en avant active sur /creators.",
  ],
  SPOTLIGHT_SLOTS_FULL: [
    "All Creator Spotlight slots are currently occupied. Please try again later.",
    "Tous les emplacements Profil Sponsorisé sont actuellement occupés. Réessayez plus tard.",
  ],
  PROFILE_NOT_PUBLISHED: [
    "Publish your Ruvora Link handle before activating a Creator Spotlight Boost.",
    "Publiez votre identifiant Ruvora Link avant d’activer un Profil Sponsorisé.",
  ],
  KYB_ALREADY_ACTIVE_OR_PENDING: [
    "A KYB verification request is already pending or active for this workspace.",
    "Une vérification KYB est déjà en cours ou active pour cet espace de travail.",
  ],
  KYB_SELF_APPROVAL_FORBIDDEN: [
    "An administrator cannot approve their own workspace's KYB seal or approve twice (4-Eyes rule).",
    "Un administrateur ne peut pas approuver son propre sceau KYB ni valider deux fois (règle 4-Yeux).",
  ],
  STORE_PROMO_INVALID: [
    "This storefront promo code is invalid, inactive, expired, or exhausted.",
    "Ce code promo boutique est invalide, inactif, expiré ou épuisé.",
  ],
  STORE_PROMO_LIMIT_REACHED: [
    "You have reached the maximum of 20 storefront promo codes.",
    "Vous avez atteint la limite de 20 codes promo boutique.",
  ],
  COHOST_LIMIT_REACHED: [
    "This event has reached the maximum of 5 co-hosts.",
    "Cet événement a atteint la limite de 5 co-hôtes.",
  ],
  COHOST_ALREADY_INVITED: [
    "This creator is already invited or active as a co-host on this event.",
    "Ce créateur est déjà invité ou actif comme co-hôte sur cet événement.",
  ],
  CLUB_TIER_LIMIT_REACHED: [
    "You have reached the maximum of 3 active Private Club tiers.",
    "Vous avez atteint la limite de 3 paliers actifs de Club Privé.",
  ],
  CLUB_ALREADY_SUBSCRIBED: [
    "You already have an active subscription to this Private Club tier.",
    "Vous disposez déjà d’un abonnement actif sur ce palier Club Privé.",
  ],
  SELF_SUBSCRIBE_FORBIDDEN: [
    "Creators cannot subscribe to their own Private Club tier.",
    "Un créateur ne peut pas s’abonner à son propre palier Club Privé.",
  ],
  BUNDLE_LIMIT_REACHED: [
    "You have reached the maximum of 8 storefront bundles.",
    "Vous avez atteint la limite de 8 packs boutique.",
  ],
  BUNDLE_PRODUCTS_INVALID: [
    "Select between 2 and 5 distinct active products belonging to your storefront.",
    "Sélectionnez entre 2 et 5 produits actifs distincts de votre boutique.",
  ],
  MILESTONES_ALREADY_CONFIGURED: [
    "Milestones are already configured for this escrow.",
    "Des jalons sont déjà configurés pour ce séquestre.",
  ],
  MILESTONE_SUM_MISMATCH: [
    "The sum of all milestone amounts must match the exact funded escrow amount.",
    "La somme des jalons doit correspondre exactement au montant financé du séquestre.",
  ],
  ESCROW_HAS_MILESTONES: [
    "This escrow uses milestones. Settle each milestone individually.",
    "Ce séquestre utilise des jalons. Réglez chaque jalon individuellement.",
  ],
  ESCROW_UNDER_DISPUTE: [
    "Settlement is frozen while an active escrow dispute is under 4-Eyes review.",
    "Le règlement est gelé tant qu’un litige séquestre est en arbitrage 4-Yeux.",
  ],
  ESCROW_DISPUTE_ALREADY_OPEN: [
    "A dispute is already open for this Deal Room escrow.",
    "Un litige est déjà ouvert pour ce séquestre Deal Room.",
  ],
  ACTIVE_ESCROW_DISPUTE_EXISTS: [
    "Account erasure is blocked while a Deal Room escrow dispute is still open.",
    "L’effacement du compte est bloqué tant qu’un litige séquestre Deal Room reste ouvert.",
  ],
  SELF_LICENSE_FORBIDDEN: [
    "A creator cannot purchase a UGC usage rights license from themselves.",
    "Un créateur ne peut pas acheter une licence d’exploitation UGC à lui-même.",
  ],
  BOOKING_SLOT_LIMIT_REACHED: [
    "You have reached the maximum of 20 open booking calendar slots.",
    "Vous avez atteint la limite de 20 créneaux ouverts dans votre calendrier.",
  ],
  BOOKING_SLOT_UNAVAILABLE: [
    "This booking slot is no longer open for requests.",
    "Ce créneau de réservation n’est plus ouvert aux demandes.",
  ],
  MEDIA_KIT_LINK_LIMIT_REACHED: [
    "You have reached the maximum of 10 active confidential Media Kit links.",
    "Vous avez atteint la limite de 10 liens Media Kit confidentiels actifs.",
  ],
  MEDIA_KIT_PIN_INVALID: [
    "Invalid 6-digit PIN for this confidential Media Kit link.",
    "Code PIN à 6 chiffres incorrect pour ce lien Media Kit confidentiel.",
  ],
  EMAIL_CHANGE_SAME_EMAIL: [
    "Choose a different email address from your current account email.",
    "Choisissez une adresse e-mail différente de votre adresse actuelle.",
  ],
  API_KEY_QUERY_FORBIDDEN: [
    "Passing API keys in URL query parameters is forbidden. Use the Authorization: Bearer header.",
    "Le passage d’une clé API en paramètre d’URL est interdit. Utilisez l’en-tête Authorization: Bearer.",
  ],
  API_KEY_INVALID: [
    "Invalid, expired, or revoked workspace API key.",
    "Clé API workspace invalide, expirée ou révoquée.",
  ],
  API_KEY_SCOPE_FORBIDDEN: [
    "This workspace API key does not have the required read scope.",
    "Cette clé API workspace ne dispose pas du scope lecture requis.",
  ],
  API_KEY_CIDR_FORBIDDEN: [
    "Request IP address is outside this API key’s configured CIDR allowlist.",
    "L’adresse IP appelante est hors de la liste blanche CIDR de cette clé API.",
  ],
  API_KEY_LIMIT_REACHED: [
    "You have reached the maximum of 8 active workspace API keys.",
    "Vous avez atteint la limite de 8 clés API workspace actives.",
  ],
};
export function errorMessage(code: string, locale: Locale) {
  return (
    errors[code]?.[locale === "fr" ? 1 : 0] ||
    (locale === "fr"
      ? "Impossible de terminer cette demande. Vérifiez les données et réessayez."
      : "We could not complete this request. Check the details and try again.")
  );
}
