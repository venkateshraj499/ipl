import type { Metadata } from "next";
import { Setup } from "@/components/setup/Setup";
import { vsFrom, type VsParams } from "@/lib/routes";

export const metadata: Metadata = { title: "Set up your XI | Cricket Crown" };

export default async function Page({ searchParams }: VsParams) {
  const vs = await vsFrom(searchParams);
  return <Setup key={vs} vs={vs} />;
}
