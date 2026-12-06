import { requirePanelSession, panelBrand } from "@/lib/panel-session";
import { staffAccess } from "@/lib/permissions";
import { Sidebar } from "@/components/layout/sidebar";
import { TelephonyBridge } from "@/components/telephony/telephony-bridge";
import { Softphone } from "@/components/telephony/softphone";
import { AppGate } from "@/components/shared/app-not-connected";
import { RealtimePulse } from "@/components/realtime/realtime-pulse";
import { MobileNav } from "@/components/layout/mobile-nav";
import { ScrollKeeper } from "@/components/layout/scroll-keeper";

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
      className="flex h-screen h-[100dvh] overflow-hidden bg-[hsl(var(--background))]"
      style={brand.primary ? ({ "--primary": brand.primary, "--ring": brand.primary, "--brand-accent": brand.primary } as React.CSSProperties) : undefined}
    >
      <Sidebar
        role="CALL_CENTER"
        hasMobileNav
        centerName={brand.name}
        logoUrl={brand.logoUrl}
        permissions={access.perms ? [...access.perms] : null}
        roleName={access.roleName}
        userName={`${session.firstName} ${session.lastName}`}
        userRole={session.role}
      />
      <main id="app-main" className="flex-1 overflow-y-auto">
        {/* Telefonda pastda menyu — kontent uning ostida qolmasin */}
        <div className="p-3 sm:p-4 lg:p-6 pb-24 lg:pb-6">
          <AppGate>{children}</AppGate>
        </div>
      </main>
      <Softphone />
      <TelephonyBridge basePath="/call-center" />
      <RealtimePulse basePath="/call-center" />
      <ScrollKeeper />
      <MobileNav basePath="/call-center" permissions={access.perms ? [...access.perms] : null} />
    </div>
  );
}
