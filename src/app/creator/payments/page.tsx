import { PageHeader } from "@/components/shared/page-header";
import { PaymentSettings } from "@/components/creator/payment-settings";
import { Settlements } from "@/components/creator/settlements";

export default function CreatorPaymentsPage() {
  return (
    <div className="space-y-10">
      <div>
        <PageHeader
          title="Onlayn to‘lovlar"
          description="Platformaning yagona Click / Payme merchant hisobi: barcha markazlar o‘quvchilari shu hisobga to‘laydi"
        />
        <PaymentSettings />
      </div>
      <Settlements />
    </div>
  );
}
