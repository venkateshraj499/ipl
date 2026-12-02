import type { Metadata } from "next";
import { MatchScreen } from "@/components/match/MatchScreen";

export const metadata: Metadata = { title: "Match | Cricket Crown" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MatchScreen id={id} />;
}
