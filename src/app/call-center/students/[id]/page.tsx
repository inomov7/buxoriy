import { StudentOverview } from "@/components/growth/student-overview";

export default async function StudentProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentOverview studentId={id} backHref="/call-center/students" />;
}
