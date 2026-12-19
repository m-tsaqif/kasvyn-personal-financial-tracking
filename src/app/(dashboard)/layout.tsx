import type { ReactNode } from "react";
import { KasvynProvider } from "@/components/KasvynProvider";
import { AppShell } from "@/components/AppShell";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <KasvynProvider>
      <AppShell>{children}</AppShell>
    </KasvynProvider>
  );
}
