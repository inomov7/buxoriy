"use client";

import { useRef, useState } from "react";
import { X, Upload, Download, Loader2, CheckCircle2, AlertTriangle, FileSpreadsheet } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStableToast, errText, Pill, btnPrimary, btnGhost } from "@/components/growth/common";
import { MOBILE_APP_CONNECTED } from "@/lib/app-status";

interface Row {
  line: number;
  firstName: string;
  lastName: string;
  phone: string | null;
  parentName: string;
  parentPhone: string | null;
  groupName: string;
  errors: string[];
  exists?: boolean;
  groupFound?: boolean;
}

interface Result {
  created: number;
  updated: number;
  skipped: number;
  pending?: number;
  credentials: { name: string; phone: string; password: string; parentPhone?: string; parentPassword?: string }[];
  errors: { line: number; error: string }[];
}

/** Excel/CSV'dan o‘quvchilarni import qilish: fayl → tekshiruv → tasdiqlash → parollar ro‘yxati. */
export function StudentImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useStableToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (mode: "preview" | "import", f = file) => {
    if (!f) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", f);
      form.set("mode", mode);
      const res = await fetch("/api/v1/owner/students/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Xatolik");
      if (mode === "preview") setRows(data.rows);
      else {
        setResult(data);
        onDone();
      }
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const downloadCredentials = () => {
    if (!result) return;
    const lines = [
      ["O‘quvchi", "Login (telefon)", "Parol", "Ota-ona login", "Ota-ona parol"],
      ...result.credentials.map((c) => [c.name, c.phone, c.password, c.parentPhone ?? "", c.parentPassword ?? ""]),
    ];
    const csv = "﻿" + lines.map((l) => l.map((v) => `"${v.replace(/"/g, '""')}"`).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "import-parollar.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const valid = rows?.filter((r) => r.errors.length === 0) ?? [];
  const fresh = valid.filter((r) => !r.exists).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            Excel’dan o‘quvchilarni import qilish
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] cursor-pointer" aria-label="Yopish">
            <X className="w-5 h-5" />
          </button>
        </div>

        {result ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-6 h-6" />
              <div className="text-sm">
                <b>{result.created}</b> ta yangi o‘quvchi, <b>{result.updated}</b> ta yangilandi, <b>{result.skipped}</b> ta o‘tkazib yuborildi
                {result.pending ? <>, <b>{result.pending}</b> tasi guruhga qo‘shish uchun ustoz tasdig‘ini kutmoqda</> : null}
              </div>
            </div>
            {/* Parollar faqat mobil ilovaga kirish uchun — ilova ulanmaguncha ko‘rsatilmaydi */}
            {MOBILE_APP_CONNECTED && result.credentials.length > 0 && (
              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-900 text-sm space-y-3">
                <p>
                  <b>Parollar faqat hozir ko‘rinadi.</b> Faylni yuklab oling va o‘quvchilarga tarqating — keyin ular ilovada parolni o‘zgartirishi mumkin.
                </p>
                <button onClick={downloadCredentials} className={btnPrimary}>
                  <Download className="w-4 h-4" />
                  Parollar ro‘yxati ({result.credentials.length})
                </button>
              </div>
            )}
            {result.errors.length > 0 && (
              <ul className="text-sm text-red-600 space-y-1">
                {result.errors.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    {e.line}-qator: {e.error}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end">
              <button onClick={onClose} className={btnGhost}>
                Yopish
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setRows(null);
                  if (f) send("preview", f);
                  e.target.value = "";
                }}
              />
              <button onClick={() => inputRef.current?.click()} disabled={busy} className={btnPrimary}>
                {busy && !rows ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {file ? "Boshqa fayl" : "Fayl tanlash (.xlsx, .csv)"}
              </button>
              {/* API'dan fayl yuklab olinadi — sahifaga o'tish emas */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/api/v1/owner/students/import" download className={btnGhost}>
                <Download className="w-4 h-4" />
                Namuna fayl
              </a>
              {file && <span className="text-sm text-[hsl(var(--muted-foreground))]">{file.name}</span>}
            </div>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              Ustunlar: Ism, Familiya (yoki F.I.Sh), Telefon, Ota-ona, Ota-ona telefoni, Guruh. Mavjud raqamlar takrorlanmaydi — faqat guruh va ota-ona
              yangilanadi.
            </p>

            {rows && (
              <>
                <div className="flex flex-wrap gap-2">
                  <Pill tone="green">{fresh} ta yangi</Pill>
                  <Pill tone="sky">{valid.length - fresh} ta mavjud</Pill>
                  {rows.length - valid.length > 0 && <Pill tone="red">{rows.length - valid.length} ta xato</Pill>}
                </div>
                <div className="max-h-80 overflow-auto rounded-xl border border-[hsl(var(--border))]">
                  <table className="w-full text-xs">
                    <thead className="bg-[hsl(var(--muted))]/60 text-left sticky top-0">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">O‘quvchi</th>
                        <th className="px-3 py-2">Telefon</th>
                        <th className="px-3 py-2">Ota-ona</th>
                        <th className="px-3 py-2">Guruh</th>
                        <th className="px-3 py-2">Holat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border))]">
                      {rows.map((r) => (
                        <tr key={r.line} className={cn(r.errors.length && "bg-red-50/60 dark:bg-red-950/20")}>
                          <td className="px-3 py-1.5 text-[hsl(var(--muted-foreground))]">{r.line}</td>
                          <td className="px-3 py-1.5 font-medium">
                            {r.firstName} {r.lastName}
                          </td>
                          <td className="px-3 py-1.5 font-mono">{r.phone ?? "—"}</td>
                          <td className="px-3 py-1.5">
                            {r.parentName} {r.parentPhone && <span className="font-mono">{r.parentPhone}</span>}
                          </td>
                          <td className="px-3 py-1.5">
                            {r.groupName}
                            {r.groupName && !r.groupFound && <span className="text-amber-600"> (topilmadi)</span>}
                          </td>
                          <td className="px-3 py-1.5">
                            {r.errors.length ? (
                              <span className="inline-flex items-center gap-1 text-red-600">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {r.errors.join(", ")}
                              </span>
                            ) : r.exists ? (
                              <span className="text-sky-600">Mavjud</span>
                            ) : (
                              <span className="text-emerald-600">Yangi</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end gap-2">
                  <button onClick={onClose} className={btnGhost}>
                    Bekor qilish
                  </button>
                  <button onClick={() => send("import")} disabled={busy || valid.length === 0} className={btnPrimary}>
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    {valid.length} ta qatorni import qilish
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
