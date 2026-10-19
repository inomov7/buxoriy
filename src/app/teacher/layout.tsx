import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Sidebar } from "@/components/layout/sidebar";
import { LiveStreamProvider } from "@/components/live/live-stream-context";

export default async function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (session.role !== "TEACHER") {
    redirect("/login");
  }

  return (
    <LiveStreamProvider>
      <div className="flex h-screen overflow-hidden bg-[hsl(var(--background))]">
        <Sidebar
          role="TEACHER"
          userName={`${session.firstName} ${session.lastName}`}
          userRole={session.role}
        />
        <main className="flex-1 overflow-y-auto">
          <div className="p-4 lg:p-6 pt-20 lg:pt-6">
            {children}
          </div>
        </main>
      </div>
    </LiveStreamProvider>
  );
}
