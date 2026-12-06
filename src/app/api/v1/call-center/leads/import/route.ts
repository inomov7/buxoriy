import { NextRequest, NextResponse } from "next/server";
import type { LeadSource } from "@prisma/client";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { xlsxResponseHeaders } from "@/lib/data-export";
import { importLeads, leadImportTemplate, parseLeadFile } from "@/lib/lead-import";

const SOURCES: LeadSource[] = ["INSTAGRAM", "FACEBOOK", "TIKTOK", "TELEGRAM", "PHONE", "WEBSITE", "ADVERTISEMENT", "REFERRAL", "OTHER"];

/** Namuna Excel fayl. */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  return new NextResponse(new Uint8Array(await leadImportTemplate()), { headers: xlsxResponseHeaders("lidlar-namuna.xlsx") });
}

/** multipart: file, mode=preview|import, source (manba ustuni bo‘sh bo‘lsa), duplicates=skip|note. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Faylni tanlang" }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Fayl 10 MB dan oshmasin" }, { status: 413 });
  const source = SOURCES.find((s) => s === form?.get("source")) ?? "OTHER";
  const parsed = await parseLeadFile(file, source);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const rows = parsed.rows;
  const summary = {
    total: rows.length,
    valid: rows.filter((r) => !r.errors.length).length,
    invalid: rows.filter((r) => r.errors.length).length,
    duplicates: rows.filter((r) => !r.errors.length && r.duplicate).length,
    courseMatched: rows.filter((r) => r.courseId).length,
  };
  if (form?.get("mode") !== "import") return NextResponse.json({ summary, rows: rows.slice(0, 200) });
  const result = await importLeads(rows, form?.get("duplicates") === "note" ? "note" : "skip");
  await audit(session.userId, "LEAD_IMPORT", "Lead", "bulk", { newValue: { ...result, file: file.name.slice(0, 100) } });
  return NextResponse.json(result);
}
