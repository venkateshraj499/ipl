import type { Metadata } from "next";
import { Preview } from "@/components/match/Preview";
import { vsFrom, type VsParams } from "@/lib/routes";

export const metadata: Metadata = { title: "Match preview | Cricket Crown" };

export default async function Page({ searchParams }: VsParams) {
  const vs = await vsFrom(searchParams);
  return <Preview key={vs} vs={vs} />;
}
