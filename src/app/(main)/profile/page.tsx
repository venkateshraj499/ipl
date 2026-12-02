import type { Metadata } from "next";
import { Profile } from "@/components/profile/Profile";

export const metadata: Metadata = { title: "Profile | Cricket Crown" };

export default function Page() {
  return <Profile />;
}
