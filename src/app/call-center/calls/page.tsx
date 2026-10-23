import { CallsJournal } from "@/components/telephony/calls-journal";

export default function CallCenterCallsPage() {
  return <CallsJournal basePath="/call-center" isOwner={false} />;
}
