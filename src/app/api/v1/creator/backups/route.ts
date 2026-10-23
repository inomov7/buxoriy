import { NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { BACKUP_DIR, lastBackupError, listBackups, runBackup } from "@/lib/backup";

/** Zaxira nusxalar ro‘yxati. */
export async function GET() {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  return NextResponse.json({ dir: BACKUP_DIR, backups: await listBackups(), lastError: lastBackupError() });
}

/** Hozir zaxira olish. */
export async function POST() {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  try {
    const result = await runBackup();
    await audit(session.userId, "BACKUP_RUN", "Backup", result.file);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: `Zaxira olinmadi: ${e instanceof Error ? e.message : e}` }, { status: 500 });
  }
}
