import type { Metadata } from "next";
import { Practice } from "@/components/practice/Practice";

export const metadata: Metadata = { title: "Practice | Cricket Crown" };

export default function Page() {
  return <Practice />;
}
