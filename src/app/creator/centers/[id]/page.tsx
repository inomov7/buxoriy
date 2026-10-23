import { CenterDetail } from "@/components/creator/center-detail";

export default async function CreatorCenterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CenterDetail id={id} />;
}
