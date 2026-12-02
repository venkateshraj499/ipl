import type { Metadata } from "next";
import { ReignDetail } from "@/components/fame/Fame";

export const metadata: Metadata = { title: "Hall of Fame | Cricket Crown" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReignDetail id={id} />;
}
