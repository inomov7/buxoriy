import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { LeadIntegrations } from "@/components/integrations/lead-integrations";

export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Integratsiyalar" description="Instagram va Facebook reklama lidlari, Zapier/Make va sayt formalari — lidlar avtomatik «Leadlar» ga tushadi" />
      <Suspense>
        <LeadIntegrations />
      </Suspense>
    </div>
  );
}
