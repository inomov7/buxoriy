"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import { btnGhost, btnPrimary, errText, inputCls, Pill, useStableToast } from "@/components/growth/common";

interface Row {
  line: number;
  name: string;
  phone: string | null;
  source: string;
  status: string;
  course: string;
  courseId: string | null;
  errors: string[];
  duplicate: "db" | "file" | null;
}
interface Preview {
  summary: { total: number; valid: number; invalid: number; duplicates: number; courseMatched: number };
  rows: Row[];
}

const SOURCES = [
  ["OTHER", "Boshqa"],
  ["INSTAGRAM", "Instagram"],
  ["FACEBOOK", "Facebook"],
  ["TIKTOK", "TikTok"],
  ["TELEGRAM", "Telegram"],
  ["PHONE", "Telefon"],
  ["WEBSITE", "Sayt"],
  ["ADVERTISEMENT", "Reklama"],
  ["REFERRAL", "Tavsiya"],
] as const;

/** Leadlar sahifasidagi "Excel’dan import" tugmasi va oynasi (avval tekshiruv, keyin yozish). */
export function LeadImportButton({ apiBase, onImported }: { apiBase: string; onImported: () => void }) {
  const toast = useStableToast();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState("OTHER");
  const [duplicates, setDuplicates] = useState<"skip" | "note">("skip");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `${apiBase}/leads/import`;

  const send = async (mode: "preview" | "import") => {
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    form.set("mode", mode);
    form.set("source", source);
    form.set("duplicates", duplicates);
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Xatolik yuz berdi");
      if (mode === "preview") setPreview(data as Preview);
      else {
        const r = data as { created: number; duplicates: number; noted: number; invalid: number };
        toast.success(`${r.created} ta lid qo‘shildi${r.duplicates ? `, ${r.duplicates} ta takroriy${r.noted ? ` (${r.noted} tasiga izoh qo‘shildi)` : " o‘tkazib yuborildi"}` : ""}`);
        close();
        onImported();
      }
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setOpen(false);
    setFile(null);
    setPreview(null);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnGhost} title="Eski bazani Excel yoki CSV fayldan yuklash">
        <FileSpreadsheet className="w-4 h-4" /> Import
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={close}>
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Lidlarni Excel / CSV’dan import</h3>
              <button type="button" onClick={close} className="p-1 cursor-pointer" aria-label="Yopish">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">
              Ustunlar sarlavha bo‘yicha topiladi: <b>Telefon</b> (majburiy), Ism, Manba, Holat, Kurs, Izoh, Sana, Instagram. AmoCRM / Bitrix / Google Sheets eksporti ham bo‘ladi.
              Import qilingan lidlarga SMS yuborilmaydi.{" "}
              <a href={url} className="underline font-semibold inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> Namuna fayl
              </a>
            </p>
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <span className="text-xs font-semibold">Fayl (.xlsx, .csv)</span>
                <input
                  ref={input}
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setPreview(null);
                  }}
                />
                <button type="button" className={`${btnGhost} w-full`} onClick={() => input.current?.click()}>
                  <Upload className="w-4 h-4" /> {file ? file.name.slice(0, 24) : "Tanlash"}
                </button>
              </div>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Manba (ustun bo‘sh bo‘lsa)</span>
                <select value={source} onChange={(e) => { setSource(e.target.value); setPreview(null); }} className={inputCls}>
                  {SOURCES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">Takroriy raqamlar</span>
                <select value={duplicates} onChange={(e) => setDuplicates(e.target.value as "skip" | "note")} className={inputCls}>
                  <option value="skip">O‘tkazib yuborish</option>
                  <option value="note">Mavjud lidga izoh qo‘shish</option>
                </select>
              </label>
            </div>

            {preview && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Pill>Jami {preview.summary.total}</Pill>
                  <Pill tone="green">Yangi {preview.summary.valid - preview.summary.duplicates}</Pill>
                  <Pill tone="amber">Takroriy {preview.summary.duplicates}</Pill>
                  <Pill tone="red">Xato {preview.summary.invalid}</Pill>
                  <Pill tone="sky">Kurs topildi {preview.summary.courseMatched}</Pill>
                </div>
                <div className="max-h-72 overflow-auto rounded-xl border border-[hsl(var(--border))]">
                  <table className="w-full text-xs">
                    <thead className="bg-[hsl(var(--muted))] sticky top-0">
                      <tr>
                        {["#", "Ism", "Telefon", "Manba", "Holat", "Kurs", ""].map((h) => (
                          <th key={h} className="px-2 py-1.5 text-left font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((r) => (
                        <tr key={r.line} className="border-t border-[hsl(var(--border))]">
                          <td className="px-2 py-1 text-[hsl(var(--muted-foreground))]">{r.line}</td>
                          <td className="px-2 py-1">{r.name}</td>
                          <td className="px-2 py-1 font-mono">{r.phone ?? "—"}</td>
                          <td className="px-2 py-1">{r.source}</td>
                          <td className="px-2 py-1">{r.status}</td>
                          <td className="px-2 py-1">{r.course ? (r.courseId ? r.course : <span className="text-amber-600">{r.course} ?</span>) : ""}</td>
                          <td className="px-2 py-1">
                            {r.errors.length ? (
                              <span className="text-rose-600">{r.errors.join(", ")}</span>
                            ) : r.duplicate ? (
                              <span className="text-amber-600">{r.duplicate === "db" ? "CRM’da bor" : "Faylda takror"}</span>
                            ) : (
                              <span className="text-emerald-600">✓</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {preview.summary.total > preview.rows.length && <p className="text-[11px] text-[hsl(var(--muted-foreground))]">Birinchi {preview.rows.length} qator ko‘rsatildi.</p>}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={close}>
                Bekor
              </button>
              {!preview ? (
                <button type="button" className={btnPrimary} disabled={!file || busy} onClick={() => void send("preview")}>
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />} Tekshirish
                </button>
              ) : (
                <button type="button" className={btnPrimary} disabled={busy || preview.summary.valid === 0} onClick={() => void send("import")}>
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />} Import qilish
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
