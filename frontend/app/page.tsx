import { Landing } from "@/components/landing/Landing";
import { publicApi } from "@/lib/publicApi";

export default async function LandingPage() {
  // Anonymous counts only. The market stays reachable during an API outage.
  let counts: Record<string, number> = {};
  try {
    const facets = await publicApi.facets({ signal: AbortSignal.timeout(1500) });
    counts = Object.fromEntries(facets.categories.map((c) => [c.value.toLowerCase(), c.count]));
  } catch {
    // A missing count is different from a confirmed zero.
  }
  return <Landing counts={counts} />;
}
