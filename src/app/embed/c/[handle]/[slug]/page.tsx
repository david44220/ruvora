import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicCollection } from "@/server/collections";
import { messages } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export default async function EmbedCollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; slug: string }>;
  searchParams: Promise<{ theme?: string }>;
}) {
  const [{ handle, slug }, sp] = await Promise.all([params, searchParams]);
  let data: Awaited<ReturnType<typeof getPublicCollection>>;
  try {
    data = await getPublicCollection(handle, slug);
  } catch {
    notFound();
  }
  const locale = (await cookies()).get("ruvora_locale")?.value === "fr" ? "fr" : "en";
  const m = messages[locale];
  const { collection, creator, items } = data;
  const rawTheme = (sp.theme || "").trim().toLowerCase();
  const isCompact = rawTheme === "compact";
  const theme =
    rawTheme === "champagne" || rawTheme === "obsidian" ? rawTheme : collection.theme || "obsidian";

  return (
    <main className={`embed-shell${isCompact ? " embed-compact" : ""}`} data-theme={theme}>
      <article className="embed-card">
        <div className="embed-brand-row">
          <span className="embed-wordmark">ruvora</span>
          <span className="verified-badge">{m.p11EmbedPartnerDisclosure}</span>
        </div>
        <h1 className="embed-name">{collection.title}</h1>
        <p className="embed-meta">
          @{creator.handle} · {creator.displayName}
        </p>
        {collection.description && <p className="embed-bio">{collection.description}</p>}
        <div className="embed-pack-list">
          {items.slice(0, 4).map((item) => (
            <div key={item.campaignId} className="promo-inline-pill">
              <div>
                <strong>{item.name}</strong>
                {item.promoCode && <code>{item.promoCode}</code>}
              </div>
              <Link
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="button button-small"
              >
                {m.p11EmbedOpenOffer} ↗
              </Link>
            </div>
          ))}
        </div>
        <div className="embed-actions">
          <Link
            href={`/c/${creator.handle}/${collection.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="button button-small button-secondary"
          >
            {m.p11EmbedOpenPack} ↗
          </Link>
        </div>
      </article>
    </main>
  );
}
