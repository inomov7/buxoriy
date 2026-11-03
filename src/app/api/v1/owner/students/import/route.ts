import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { importStudents, importTemplate, parseStudentFile } from "@/lib/student-import";
import { xlsxResponseHeaders } from "@/lib/data-export";
import { needsTeacherApproval } from "@/lib/join-requests";

/** Namuna Excel fayl. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  return new NextResponse(new Uint8Array(await importTemplate()), { headers: xlsxResponseHeaders("oquvchilar-namuna.xlsx") });
}

/** multipart: file + mode=preview|import. Preview — tekshiruv natijasi; import — bazaga yozish va parollar. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Faylni tanlang" }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Fayl 5 MB dan oshmasin" }, { status: 413 });
  const parsed = await parseStudentFile(file);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (form?.get("mode") !== "import") return NextResponse.json({ rows: parsed.rows });
  const result = await importStudents(parsed.rows, (await needsTeacherApproval(session)) ? session : undefined);
  await audit(session.userId, "STUDENT_IMPORT", "Student", "bulk", {
    newValue: { created: result.created, updated: result.updated, skipped: result.skipped, pending: result.pending },
  });
  return NextResponse.json(result);
}
