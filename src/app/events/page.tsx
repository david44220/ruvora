import { EventsPage } from "@/components/public-pages";
import { parseEventCompareSlugs } from "@/lib/pass20";

export const metadata = { title: "Events", alternates: { canonical: "/events" } };

export default async function Events({
  searchParams,
}: {
  searchParams?: Promise<{ compare?: string }>;
}) {
  const sp = searchParams ? await searchParams : undefined;
  const initialCompareSlugs = parseEventCompareSlugs(sp?.compare);
  return <EventsPage initialCompareSlugs={initialCompareSlugs} />;
}
