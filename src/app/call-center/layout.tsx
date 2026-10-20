import { requirePanelSession } from "@/lib/panel-session";
import { Sidebar } from "@/components/layout/sidebar";

export default async function CallCenterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePanelSession("CALL_CENTER");

  return (
    <div className="flex h-screen overflow-hidden bg-[hsl(var(--background))]">
      <Sidebar
        role="CALL_CENTER"
        userName={`${session.firstName} ${session.lastName}`}
        userRole={session.role}
      />
      <main className="flex-1 overflow-y-auto">
        <div className="p-4 lg:p-6 pt-20 lg:pt-6">
          {children}
        </div>
      </main>
    </div>
  );
}
