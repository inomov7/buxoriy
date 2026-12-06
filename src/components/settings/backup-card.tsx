"use client";

import { useCallback, useEffect, useState } from "react";
import { DatabaseBackup, Download, FileSpreadsheet, Loader2, Send } from "lucide-react";
import { api, btnGhost, btnPrimary, errText, Panel, useStableToast } from "@/components/growth/common";

interface Info {
  autoBackupTelegram: boolean;
  telegramConfigured: boolean;
  meTelegramLinked: boolean;
  vercel: boolean;
}

/** Sozlamalar: Excel eksport, to‘liq zaxira (JSON) yuklab olish, Telegram'ga zaxira (qo‘lda va har kuni). */
export function BackupCard() {
  const toast = useStableToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setInfo(await api<Info>("/api/v1/owner/backup?info=1"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  /** Fayl yuklash: xato bo‘lsa (masalan Vercel hajm chegarasi) — matnini ko‘rsatamiz. */
  const download = async (url: string, key: string) => {
    setBusy(key);
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Yuklab bo‘lmadi");
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "zaxira";
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const sendTelegram = async () => {
    setBusy("tg");
    try {
      await api("/api/v1/owner/backup", { method: "POST", json: { action: "telegram" } });
      toast.success("Zaxira Telegram’ingizga yuborildi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const toggleAuto = async (on: boolean) => {
    setBusy("auto");
    try {
      await api("/api/v1/owner/backup", { method: "PUT", json: { autoBackupTelegram: on } });
      setInfo((i) => (i ? { ...i, autoBackupTelegram: on } : i));
      toast.success(on ? "Har kuni soat 03:00 da Telegram’ga yuboriladi" : "Avtomatik zaxira o‘chirildi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel title="Ma’lumotlar va zaxira nusxa" icon={<DatabaseBackup className="w-4 h-4 text-emerald-500" />}>
      <div className="space-y-4 text-sm">
        <div className="space-y-2">
          <p className="font-semibold">Excel</p>
          <p className="text-[hsl(var(--muted-foreground))]">
            O‘quvchilar, xodimlar, kurslar, guruhlar, to‘lovlar, davomat, baholar, leadlar (sifat, operator, reklama kampaniyasi), xarajatlar, abonementlar va bo‘lib to‘lash — bitta
            faylda, har biri alohida varaqda.
          </p>
          <button type="button" className={btnPrimary} disabled={!!busy} onClick={() => void download("/api/v1/owner/export", "xlsx")}>
            {busy === "xlsx" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel’ga yuklab olish
          </button>
        </div>

        <div className="space-y-2 pt-4 border-t border-[hsl(var(--border))]">
          <p className="font-semibold">To‘liq zaxira nusxa</p>
          <p className="text-[hsl(var(--muted-foreground))]">
            Markazning <b>barcha</b> ma’lumotlari (har bir jadval to‘liq) siqilgan JSON faylda — tiklash uchun. Faylda parol xeshlari va shifrlangan kalitlar ham bor:
            uni maxfiy joyda saqlang, hech kimga bermang.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnGhost} disabled={!!busy} onClick={() => void download("/api/v1/owner/backup", "json")}>
              {busy === "json" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Zaxirani yuklab olish
            </button>
            {info?.telegramConfigured && (
              <button type="button" className={btnGhost} disabled={!!busy || !info.meTelegramLinked} onClick={() => void sendTelegram()} title={info.meTelegramLinked ? "" : "Avval Telegram’ingizni ulang"}>
                {busy === "tg" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Telegram’ga yuborish
              </button>
            )}
          </div>
          {info?.vercel && <p className="text-[11px] text-amber-600">Serverless (Vercel/Netlify) rejimida 4 MB dan katta faylni brauzerga berib bo‘lmaydi — katta zaxira uchun «Telegram’ga yuborish» dan foydalaning.</p>}
        </div>

        <div className="space-y-2 pt-4 border-t border-[hsl(var(--border))]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" disabled={!info?.telegramConfigured || busy === "auto"} checked={!!info?.autoBackupTelegram} onChange={(e) => void toggleAuto(e.target.checked)} />
            <span className="font-semibold">Har kuni avtomatik zaxira — super admin Telegram’iga (03:00)</span>
          </label>
          <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
            {!info?.telegramConfigured
              ? "Telegram bot sozlanmagan (TELEGRAM_BOT_TOKEN) — avtomatik zaxira ishlamaydi."
              : info.meTelegramLinked
                ? "Server buzilsa ham ma’lumotlar Telegram’ingizda qoladi."
                : "Telegram’ingiz ulanmagan — Sozlamalar → Telegram bo‘limida ulang."}
          </p>
        </div>
      </div>
    </Panel>
  );
}
