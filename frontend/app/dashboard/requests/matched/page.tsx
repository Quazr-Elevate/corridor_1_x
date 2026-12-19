"use client";

import { Matches } from "@/components/matches/Matches";
import { useMe } from "@/lib/useMe";
import "@/components/seller/seller.css";
import "@/components/matches/matches.css";

export default function MatchesPage() {
  const { me } = useMe();
  return me ? <Matches key={me.userId + ":" + me.businessId} me={me} /> : null;
}
