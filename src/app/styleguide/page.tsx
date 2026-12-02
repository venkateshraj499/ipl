import type { Metadata } from "next";
import { ToastProvider } from "@/components/ui/Toast";
import { Styleguide } from "./Styleguide";

export const metadata: Metadata = { title: "Styleguide | Cricket Crown" };

export default function Page() {
  return <ToastProvider><Styleguide /></ToastProvider>;
}
