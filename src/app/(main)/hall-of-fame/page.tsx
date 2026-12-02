import type { Metadata } from "next";
import { HallOfFame } from "@/components/fame/Fame";

export const metadata: Metadata = { title: "Hall of Fame | Cricket Crown" };

export default function Page() {
  return <HallOfFame />;
}
