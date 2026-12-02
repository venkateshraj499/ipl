import type { Metadata } from "next";
import { Builder } from "@/components/build/Builder";
import { vsFrom, type VsParams } from "@/lib/routes";

export const metadata: Metadata = { title: "Build your XI | Cricket Crown" };

export default async function Page({ searchParams }: VsParams) {
  const vs = await vsFrom(searchParams);
  return <Builder key={vs} vs={vs} />;
}
