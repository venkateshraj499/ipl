import type { Metadata } from "next";
import { Defend } from "@/components/defend/Defend";

export const metadata: Metadata = { title: "Your defence | Cricket Crown" };

export default function Page() {
  return <Defend />;
}
