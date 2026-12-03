import Landing from "@/components/landing";
import { getLandingShowcase, type LandingShowcaseData } from "@/server/explore";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let showcase: LandingShowcaseData | undefined;
  try {
    showcase = await getLandingShowcase();
  } catch {
    // Build-time or DB-unavailable fallback renders Landing cleanly without live section
  }
  return <Landing showcase={showcase} />;
}
