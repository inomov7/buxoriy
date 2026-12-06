import { FinanceDashboard } from "@/components/finance/finance-dashboard";
import { OnlineSettlement } from "@/components/finance/online-settlement";

export default function Page() {
  return (
    <div className="space-y-10">
      <FinanceDashboard />
      <OnlineSettlement />
    </div>
  );
}
