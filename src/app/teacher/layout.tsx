import { requirePanelSession, panelBrand } from "@/lib/panel-session";
import { Sidebar } from "@/components/layout/sidebar";
import { LiveStreamProvider } from "@/components/live/live-stream-context";
import { AppGate } from "@/components/shared/app-not-connected";

export default async function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePanelSession("TEACHER");
  const brand = await panelBrand();

  return (
    <LiveStreamProvider>
      <div
      className="flex h-screen overflow-hidden bg-[hsl(var(--background))]"
      style={brand.primary ? ({ "--primary": brand.primary, "--ring": brand.primary, "--brand-accent": brand.primary } as React.CSSProperties) : undefined}
    >
        <Sidebar
          role="TEACHER"
        centerName={brand.name}
        logoUrl={brand.logoUrl}
          userName={`${session.firstName} ${session.lastName}`}
          userRole={session.role}
        />
        <main className="flex-1 overflow-y-auto">
          <div className="p-4 lg:p-6 pt-20 lg:pt-6">
            <AppGate>{children}</AppGate>
          </div>
        </main>
      </div>
    </LiveStreamProvider>
  );
}
