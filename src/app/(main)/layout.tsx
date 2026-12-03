import { AppShell } from "@/components/shell/AppShell";
import { SystemState } from "@/components/shell/SystemState";
import { PreviewPanel } from "@/components/shell/PreviewPanel";
import { ToastProvider } from "@/components/ui/Toast";
import { LIVE } from "@/lib/backend";
import { GameProvider } from "@/lib/api/GameProvider";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <GameProvider>
      <ToastProvider>
        <SystemState />
        <AppShell>{children}</AppShell>
      </ToastProvider>
      {process.env.NODE_ENV === "development" && !LIVE && <PreviewPanel />}
    </GameProvider>
  );
}
