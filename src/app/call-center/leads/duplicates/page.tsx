import { LeadDuplicates } from "@/components/leads/lead-duplicates";

export default function CallCenterLeadDuplicatesPage() {
  return <LeadDuplicates apiBase="/api/v1/call-center/leads" backHref="/call-center/leads" />;
}
