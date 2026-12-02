import type { Metadata } from "next";
import { Result } from "@/components/result/Result";

export const metadata: Metadata = { title: "Result | Cricket Crown" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Result id={id} />;
}
