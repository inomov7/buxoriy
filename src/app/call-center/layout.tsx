import { requirePanelSession, panelBrand } from "@/lib/panel-session";
import { staffAccess } from "@/lib/permissions";
import { Sidebar } from "@/components/layout/sidebar";
import { TelephonyBridge } from "@/components/telephony/telephony-bridge";
import { Softphone } from "@/components/telephony/softphone";
import { AppGate } from "@/components/shared/app-not-connected";

export default async function CallCenterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePanelSession("CALL_CENTER");
  const brand = await panelBrand();
  const access = await staffAccess(session.userId);

  return (
    <div
      className="flex h-screen overflow-hidden bg-[hsl(var(--background))]"
      style={brand.primary ? ({ "--primary": brand.primary, "--ring": brand.primary, "--brand-accent": brand.primary } as React.CSSProperties) : undefined}
    >
      <Sidebar
        role="CALL_CENTER"
        centerName={brand.name}
        logoUrl={brand.logoUrl}
        permissions={access.perms ? [...access.perms] : null}
        roleName={access.roleName}
        userName={`${session.firstName} ${session.lastName}`}
        userRole={session.role}
      />
      <main className="flex-1 overflow-y-auto">
        <div className="p-4 lg:p-6 pt-20 lg:pt-6">
          <AppGate>{children}</AppGate>
        </div>
      </main>
      <Softphone />
      <TelephonyBridge basePath="/call-center" />
    </div>
  );
}
