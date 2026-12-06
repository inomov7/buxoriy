import { PageHeader } from "@/components/shared/page-header";
import { AutomationSettings } from "@/components/automation/automation-settings";

export default function AutomationPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Avtomatlashtirish" description="Kunlik hisobot, lidlarga qayta murojaat, tug‘ilgan kun tabriklari, sotuv skripti va qo‘ng‘iroq baholash" />
      <AutomationSettings />
    </div>
  );
}
