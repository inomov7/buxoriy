import { DebtorsList } from "@/components/finance/debtors-list";

export default function OwnerDebtorsPage() {
  return <DebtorsList paymentsHref="/owner/payments" />;
}
