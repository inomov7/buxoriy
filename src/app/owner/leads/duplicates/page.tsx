import { LeadDuplicates } from "@/components/leads/lead-duplicates";

export default function OwnerLeadDuplicatesPage() {
  return <LeadDuplicates apiBase="/api/v1/owner/leads" backHref="/owner/leads" />;
}
