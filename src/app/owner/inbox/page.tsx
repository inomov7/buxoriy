import { PageHeader } from "@/components/shared/page-header";
import { MetaInbox } from "@/components/inbox/meta-inbox";

export default function OwnerInboxPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Direct xabarlar" description="Instagram Direct va Messenger — mijozlarga CRM’dan javob bering, telefon yozganlar avtomatik lid bo‘ladi" />
      <MetaInbox apiBase="/api/v1/owner/inbox" basePath="/owner" />
    </div>
  );
}
