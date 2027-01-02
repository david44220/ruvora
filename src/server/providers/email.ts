import { assertDevelopment } from "../environment";
import { AppError } from "../errors";
import { sendEmailViaResend } from "./adapters";

export interface EmailMessage {
  to: string;
  locale: string;
  template: string;
  variables: Record<string, string>;
}
export interface EmailProvider {
  name: string;
  environment: "development" | "production";
  deliver(
    message: EmailMessage,
    idempotencyKey: string,
  ): Promise<{ reference: string; simulated: boolean }>;
}
export class DevelopmentEmailProvider implements EmailProvider {
  readonly name = "development";
  readonly environment = "development";
  async deliver(_message: EmailMessage, idempotencyKey: string) {
    assertDevelopment("Development email");
    // Durable content stays encrypted in the outbox. Never send or log tokens.
    return { reference: "development:" + idempotencyKey, simulated: true };
  }
}

export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";
  readonly environment = "production";
  async deliver(message: EmailMessage, idempotencyKey: string) {
    const isFr = message.locale === "fr";
    let subject: string;
    let text: string;
    if (message.template === "WEEKLY_DIGEST") {
      subject = isFr
        ? "Votre résumé hebdomadaire Ruvora (XP, série & activité)"
        : "Your weekly Ruvora recap (XP, streak & activity)";
      const name = message.variables.displayName ?? "";
      const level = message.variables.level ?? "1";
      const totalXp = message.variables.totalXp ?? "0";
      const streak = message.variables.streakWeeks ?? "0";
      const weeklyEvents = message.variables.weeklyEvents ?? "0";
      const publishedPlans = message.variables.publishedPlans ?? "0";
      const activeCampaigns = message.variables.activeCampaigns ?? "0";
      const studioUrl = message.variables.studioUrl ?? "";
      text = isFr
        ? `Bonjour ${name},\n\nVoici votre récapitulatif hebdomadaire Ruvora :\n- Niveau ${level} (${totalXp} XP)\n- Série hebdomadaire : ${streak} sem.\n- Interactions observées (7j) : ${weeklyEvents}\n- Posts planifiés publiés : ${publishedPlans}\n- Campagnes actives à découvrir : ${activeCampaigns}\n\nOuvrir votre studio : ${studioUrl}\n\nNote : Les XP et séries mesurent uniquement votre régularité et ne garantissent aucun revenu.`
        : `Hello ${name},\n\nHere is your weekly Ruvora recap:\n- Level ${level} (${totalXp} XP)\n- Weekly streak: ${streak} wk\n- Observed activity events (7d): ${weeklyEvents}\n- Published post plans: ${publishedPlans}\n- Active campaigns to explore: ${activeCampaigns}\n\nOpen your studio: ${studioUrl}\n\nNote: XP and streaks track consistency only and never guarantee income.`;
    } else if (message.template === "AUDIENCE_CONFIRM") {
      const creatorName = message.variables.creatorName ?? "Ruvora";
      const creatorHandle = message.variables.creatorHandle ?? "";
      const confirmUrl = message.variables.confirmUrl ?? "";
      const unsubscribeUrl = message.variables.unsubscribeUrl ?? "";
      subject = isFr
        ? `Confirmez votre inscription aux bons plans de ${creatorName} (@${creatorHandle})`
        : `Confirm your subscription to ${creatorName} (@${creatorHandle})`;
      text = isFr
        ? `Bonjour,\n\nConfirmez votre inscription en double opt-in pour recevoir les sélections partenaires de ${creatorName} (@${creatorHandle}) sur Ruvora :\n${confirmUrl}\n\nVous pourrez vous désinscrire en 1 clic à tout moment :\n${unsubscribeUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.`
        : `Hello,\n\nConfirm your double opt-in subscription to receive partner picks from ${creatorName} (@${creatorHandle}) on Ruvora:\n${confirmUrl}\n\nYou can unsubscribe in 1 click anytime:\n${unsubscribeUrl}\n\nIf you did not request this subscription, you can safely ignore this email.`;
    } else if (message.template === "AUDIENCE_BROADCAST") {
      const creatorName = message.variables.creatorName ?? "Ruvora";
      const creatorHandle = message.variables.creatorHandle ?? "";
      const customSubject = message.variables.subject?.trim();
      const customMessage = message.variables.message ?? "";
      const targetUrl = message.variables.targetUrl ?? "";
      const promoCode = message.variables.promoCode ?? "";
      const unsubscribeUrl = message.variables.unsubscribeUrl ?? "";
      const disclosure =
        message.variables.disclosure ||
        (isFr
          ? "#collaboration #lienpartenaire — Offre partenaire partagée via Ruvora."
          : "#ad #partnerlink — Partner offer shared via Ruvora.");
      subject =
        customSubject ||
        (isFr
          ? `Nouvelle sélection partenaire de ${creatorName} (@${creatorHandle})`
          : `New partner pick from ${creatorName} (@${creatorHandle})`);
      const promoLine = promoCode
        ? isFr
          ? `\nCode promo personnel : ${promoCode}`
          : `\nPersonal promo code: ${promoCode}`
        : "";
      text = isFr
        ? `${creatorName} (@${creatorHandle}) partage une nouvelle sélection :\n\n${customMessage}${promoLine}\n\nDécouvrir l'offre : ${targetUrl}\n\n${disclosure}\nSe désinscrire en 1 clic : ${unsubscribeUrl}`
        : `${creatorName} (@${creatorHandle}) shared a new pick with you:\n\n${customMessage}${promoLine}\n\nExplore the offer: ${targetUrl}\n\n${disclosure}\nUnsubscribe in 1 click: ${unsubscribeUrl}`;
    } else if (message.template === "ACCOUNT_PANIC_LOCKED") {
      subject = isFr
        ? "ALERTE SÉCURITÉ : Verrouillage d'urgence activé sur votre compte Ruvora"
        : "SECURITY ALERT: Emergency panic lock activated on your Ruvora account";
      const statusUrl = message.variables.url ?? "";
      const lockedAt = message.variables.lockedAt ?? "";
      text = isFr
        ? `Bonjour,\n\nUn verrouillage d'urgence (Panic Lock) vient d'être déclenché sur votre compte Ruvora (${lockedAt}).\nToutes vos sessions ont été révoquées et les retraits sont immédiatement gelés.\n\nPour lever ce verrouillage après vérification, contactez l'équipe sécurité ou consultez l'état du service : ${statusUrl}`
        : `Hello,\n\nAn emergency panic lock was triggered on your Ruvora account (${lockedAt}).\nAll active sessions have been revoked and payouts are immediately frozen.\n\nTo clear this lock after identity verification, contact the security team or view service status: ${statusUrl}`;
    } else if (message.template === "WITHDRAWAL_GUARD_RELAXATION_SCHEDULED") {
      subject = isFr
        ? "ALERTE SÉCURITÉ : Assouplissement du Garde-Fou Retraits planifié (délai 24 h)"
        : "SECURITY ALERT: Withdrawal Guard relaxation scheduled (24h ratchet cooldown)";
      const effectiveAt = message.variables.effectiveAt ?? "";
      const walletUrl = message.variables.url ?? "";
      text = isFr
        ? `Bonjour,\n\nUn assouplissement de votre Garde-Fou Personnel de Retrait a été demandé et prendra effet après le délai de sécurité bancaire de 24 h (${effectiveAt}).\nSi vous n'êtes pas à l'origine de cette demande, annulez-la immédiatement ou déclenchez le Panic Lock : ${walletUrl}`
        : `Hello,\n\nA relaxation of your Personal Withdrawal Guard was requested and will take effect after the 24h banking ratchet cooldown (${effectiveAt}).\nIf you did not request this change, cancel it immediately or trigger Panic Lock: ${walletUrl}`;
    } else if (message.template === "NEW_DEVICE_OTP") {
      subject = isFr
        ? "Code de vérification Ruvora — Connexion depuis un nouvel appareil"
        : "Ruvora verification code — Sign-in from a new device";
      const code = message.variables.code ?? "";
      const deviceLabel = message.variables.deviceLabel ?? "";
      text = isFr
        ? `Bonjour,\n\nUne connexion à votre compte Ruvora a été initiée depuis un nouvel appareil (${deviceLabel}).\nVotre code de vérification à usage unique (valide 10 min) : ${code}\n\nNe partagez jamais ce code.`
        : `Hello,\n\nA sign-in to your Ruvora account was initiated from an unrecognized device (${deviceLabel}).\nYour single-use verification code (valid 10 min): ${code}\n\nNever share this code with anyone.`;
    } else if (message.template === "CANARY_HONEYTOKEN_TRIPPED") {
      subject = isFr
        ? "ALERTE CRITIQUE : Clé Canary Honeytoken déclenchée sur Ruvora"
        : "CRITICAL ALERT: Canary Honeytoken tripped on your Ruvora account";
      const prefix = message.variables.keyPrefix ?? "";
      const label = message.variables.label ?? "";
      const autoFreeze = message.variables.autoFreeze === "true";
      text = isFr
        ? `Bonjour,\n\nVotre clé piège Canary Honeytoken (${label} · ${prefix}...) vient d'être utilisée.\n${autoFreeze ? "Le gel d'urgence automatique (Auto-Freeze Panic Lock) a immédiatement verrouillé le compte et révoqué toutes les sessions." : "Une alerte silencieuse a été enregistrée sans divulguer aucune donnée (réponse 401 neutre)."}`
        : `Hello,\n\nYour Canary Honeytoken (${label} · ${prefix}...) was just accessed.\n${autoFreeze ? "Automatic Panic Lock (Auto-Freeze) immediately locked your account and revoked all active sessions." : "A silent alert was logged while returning an indistinguishable neutral 401 response."}`;
    } else if (message.template === "LOGIN_BRUTE_FORCE_ALERT") {
      subject = isFr
        ? "ALERTE SÉCURITÉ : Plusieurs tentatives de connexion échouées sur Ruvora"
        : "SECURITY ALERT: Multiple failed sign-in attempts on your Ruvora account";
      const count = message.variables.count ?? "5";
      text = isFr
        ? `Bonjour,\n\nNous avons détecté ${count} tentatives de connexion échouées en moins de 15 minutes sur votre compte Ruvora.`
        : `Hello,\n\nWe detected ${count} failed sign-in attempts within 15 minutes on your Ruvora account.`;
    } else if (message.template === "TRAVEL_LOCK_CHANGED") {
      subject = isFr
        ? "SÉCURITÉ RUVORA : Statut du Verrou Voyage mis à jour"
        : "RUVORA SECURITY: Travel Vault Lock status updated";
      const state = message.variables.state ?? "UPDATED";
      const until = message.variables.until ?? "";
      text = isFr
        ? `Bonjour,\n\nLe Verrou Voyage de votre compte Ruvora a changé d'état (${state}${until ? ` · échéance ${until}` : ""}). Les actions sensibles sont protégées en lecture seule.`
        : `Hello,\n\nYour Ruvora Travel Vault Lock status changed (${state}${until ? ` · until ${until}` : ""}). Sensitive mutations are protected in read-only mode.`;
    } else if (message.template === "USER_ALERT_RULE_TRIGGERED") {
      const ruleName = message.variables.ruleName ?? "Alert";
      const metric = message.variables.metric ?? "";
      const currentValue = message.variables.currentValue ?? "0";
      const thresholdValue = message.variables.thresholdValue ?? "0";
      subject = isFr
        ? `Ruvora — Alerte seuil déclenchée : ${ruleName}`
        : `Ruvora — Threshold alert triggered: ${ruleName}`;
      text = isFr
        ? `Bonjour,\n\nVotre règle d'alerte personnalisée « ${ruleName} » (${metric}) vient de se déclencher.\nValeur mesurée : ${currentValue} · Seuil configuré : ${thresholdValue}.\n\nAucune action automatique n'a été exécutée (0 € / 0 RU).`
        : `Hello,\n\nYour custom threshold alert rule "${ruleName}" (${metric}) was just triggered.\nMeasured value: ${currentValue} · Configured threshold: ${thresholdValue}.\n\nNo automated financial mutation was executed (0 EUR / 0 RU).`;
    } else if (message.template === "WEEKLY_DIGEST_READY") {
      const scope = message.variables.scope === "WORKSPACE" ? "WORKSPACE" : "PERSONAL";
      const name = message.variables.displayName ?? "";
      const url = message.variables.url ?? "";
      subject =
        scope === "WORKSPACE"
          ? isFr
            ? "Ruvora — Votre digest exécutif agence hebdomadaire est prêt"
            : "Ruvora — Your weekly agency executive digest is ready"
          : isFr
            ? "Ruvora — Votre brief hebdomadaire signé Ed25519 est prêt"
            : "Ruvora — Your signed Ed25519 weekly brief is ready";
      text = isFr
        ? `Bonjour ${name},\n\nVotre synthèse hebdomadaire programmée est prête à être consultée et téléchargée (JSON signé Ed25519 + PDF) sur Ruvora :\n${url}\n\nNote : Les métriques d'activité ne constituent aucune garantie de revenu.`
        : `Hello ${name},\n\nYour scheduled weekly summary is ready to view and download (Ed25519-signed JSON + PDF) on Ruvora:\n${url}\n\nNote: Activity metrics never guarantee income.`;
    } else if (message.template === "CREATOR_STORE_ORDER") {
      const title = message.variables.productTitle ?? "Storefront item";
      const grossEur = message.variables.grossEur ?? "";
      const netEur = message.variables.netEur ?? "";
      const url = message.variables.url ?? "";
      subject = isFr
        ? `Ruvora — Nouvelle vente boutique : ${title}`
        : `Ruvora — New storefront order: ${title}`;
      text = isFr
        ? `Bonjour,\n\nUne nouvelle commande a été enregistrée sur votre boutique créateur Ruvora :\n- Produit : ${title}\n- Montant brut : ${grossEur}\n- Net crédité sur votre solde EUR : ${netEur} (frais plateforme 5 %, 0 RU généré)\n\nConsulter votre studio créateur : ${url}`
        : `Hello,\n\nA new order was completed on your Ruvora creator storefront:\n- Item: ${title}\n- Gross amount: ${grossEur}\n- Net credited to your EUR balance: ${netEur} (5% platform fee, 0 RU minted)\n\nOpen your Creator Studio: ${url}`;
    } else if (message.template === "CREATOR_SUPPORT_RECEIVED") {
      const supporter = message.variables.supporterName ?? "Member";
      const grossEur = message.variables.grossEur ?? "";
      const netEur = message.variables.netEur ?? "";
      const url = message.variables.url ?? "";
      subject = isFr
        ? `Ruvora — Nouveau soutien direct reçu de ${supporter}`
        : `Ruvora — New direct support received from ${supporter}`;
      text = isFr
        ? `Bonjour,\n\n${supporter} vient de vous envoyer un soutien direct sur Ruvora :\n- Montant brut : ${grossEur}\n- Net crédité sur votre solde EUR : ${netEur} (frais plateforme, 0 RU généré)\n\nGérer vos soutiens dans votre studio : ${url}`
        : `Hello,\n\n${supporter} just sent you direct support on Ruvora:\n- Gross amount: ${grossEur}\n- Net credited to your EUR balance: ${netEur} (platform fee applied, 0 RU minted)\n\nManage your support messages in your studio: ${url}`;
    } else if (message.template === "DEAL_ESCROW_EVENT") {
      const eventType = message.variables.eventType ?? "UPDATED";
      const title = message.variables.title ?? "Deal Room partnership";
      const amountEur = message.variables.amountEur ?? "";
      const url = message.variables.url ?? "";
      subject = isFr
        ? `Ruvora Deal Room — Mise à jour séquestre (${eventType}) : ${title}`
        : `Ruvora Deal Room — Escrow update (${eventType}): ${title}`;
      text = isFr
        ? `Bonjour,\n\nLe séquestre Deal Room pour « ${title} » vient d'évoluer (${eventType}${amountEur ? ` · ${amountEur}` : ""}).\nAucun RU, XP ou point d'événement n'est généré par ce flux commercial.\n\nOuvrir votre espace : ${url}`
        : `Hello,\n\nThe Deal Room escrow for "${title}" was updated (${eventType}${amountEur ? ` · ${amountEur}` : ""}).\nNo RU, XP, or Event Points are minted by this commercial flow.\n\nOpen your workspace: ${url}`;
    } else if (message.template === "KYB_BADGE_STATUS") {
      const status = message.variables.status ?? "UPDATED";
      const legalName = message.variables.legalName ?? "Workspace";
      const url = message.variables.url ?? "";
      subject = isFr
        ? `Ruvora KYB — Statut du sceau Marque Vérifiée (${status})`
        : `Ruvora KYB — Verified Brand seal status (${status})`;
      text = isFr
        ? `Bonjour,\n\nVotre dossier KYB Marque Vérifiée pour « ${legalName} » a été mis à jour : ${status}.\nEn cas de refus, les frais de 99 € ont été remboursés intégralement sur votre solde annonceur.\n\nConsulter votre espace : ${url}`
        : `Hello,\n\nYour Verified Brand KYB review for "${legalName}" has been updated: ${status}.\nIf rejected, the €99 fee was automatically refunded 100% to your advertiser balance.\n\nOpen your workspace: ${url}`;
    } else if (message.template === "EVENT_COHOST_INVITE") {
      const eventTitle = message.variables.eventTitle ?? "Sponsored Event";
      const role = message.variables.role ?? "CO_HOST";
      const url = message.variables.url ?? "";
      subject = isFr
        ? `Ruvora — Invitation co-hôte événement : ${eventTitle}`
        : `Ruvora — Event co-host invitation: ${eventTitle}`;
      text = isFr
        ? `Bonjour,\n\nVous avez été invité en tant que ${role} pour co-animer l'événement « ${eventTitle} » sur Ruvora.\nConnectez-vous pour accepter ou décliner explicitement cette invitation : ${url}`
        : `Hello,\n\nYou have been invited as ${role} to co-host the event "${eventTitle}" on Ruvora.\nSign in to explicitly accept or decline this invitation: ${url}`;
    } else if (message.template === "EMAIL_CHANGE_CONFIRM") {
      const newEmail = message.variables.newEmail ?? "";
      const url = message.variables.url ?? "";
      subject = isFr
        ? "Ruvora — Confirmez votre nouvelle adresse e-mail"
        : "Ruvora — Confirm your new email address";
      text = isFr
        ? `Bonjour,\n\nConfirmez le changement d'adresse e-mail de votre compte Ruvora vers ${newEmail} (valide 60 min) :\n${url}\n\nLa confirmation révoquera vos autres sessions et activera le délai anti-détournement sur les retraits.`
        : `Hello,\n\nConfirm changing your Ruvora account email address to ${newEmail} (valid 60 min):\n${url}\n\nConfirming will revoke your other active sessions and arm the anti-hijack payout cooldown.`;
    } else if (message.template === "EMAIL_CHANGE_ALERT") {
      const newEmail = message.variables.newEmail ?? "";
      const cancelUrl = message.variables.cancelUrl ?? "";
      subject = isFr
        ? "ALERTE SÉCURITÉ RUVORA — Demande de changement d'adresse e-mail"
        : "RUVORA SECURITY ALERT — Email address change requested";
      text = isFr
        ? `Bonjour,\n\nUne demande de changement d'e-mail vers ${newEmail} vient d'être initiée sur votre compte Ruvora.\nSi ce n'était pas vous, annulez immédiatement cette demande via ce lien sécurisé :\n${cancelUrl}`
        : `Hello,\n\nA request to change your Ruvora account email to ${newEmail} was just initiated.\nIf this was not you, cancel it immediately via this safe link:\n${cancelUrl}`;
    } else {
      subject =
        message.template === "password_reset" || message.template === "RESET_PASSWORD"
          ? isFr
            ? "Réinitialisation de votre mot de passe Ruvora"
            : "Reset your Ruvora password"
          : isFr
            ? "Vérifiez votre adresse e-mail Ruvora"
            : "Verify your Ruvora email address";
      const actionUrl = message.variables.url ?? "";
      text = isFr
        ? `Bonjour,\n\nUtilisez ce lien sécurisé à usage unique pour poursuivre :\n${actionUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`
        : `Hello,\n\nUse this single-use security link to continue:\n${actionUrl}\n\nIf you did not request this action, you can safely ignore this email.`;
    }
    const notMeUrl = message.variables.notMeUrl?.trim();
    if (notMeUrl) {
      text += isFr
        ? `\n\nCe n'était pas vous ? Verrouillez immédiatement votre compte via ce lien sécurisé (confirmation requise) :\n${notMeUrl}`
        : `\n\nWasn't you? Immediately lock your account via this safe emergency link (explicit confirmation required):\n${notMeUrl}`;
    }
    const antiPhish = message.variables.antiPhishingPhrase?.trim();
    if (antiPhish) {
      text += isFr
        ? `\n\n---\nPhrase anti-phishing personnelle : ${antiPhish}`
        : `\n\n---\nPersonal anti-phishing phrase: ${antiPhish}`;
    }
    const result = await sendEmailViaResend({
      to: message.to,
      subject,
      text,
      idempotencyKey,
    });
    return { reference: `resend:${result.providerReference}`, simulated: false };
  }
}

export function configuredEmailProvider(): EmailProvider {
  if (process.env.EMAIL_PROVIDER === "development") {
    assertDevelopment("Development email");
    return new DevelopmentEmailProvider();
  }
  if (process.env.EMAIL_PROVIDER === "resend") {
    return new ResendEmailProvider();
  }
  throw new AppError(
    "EMAIL_PROVIDER_UNAVAILABLE",
    "No external email delivery adapter is configured.",
    503,
  );
}
