"use client";

import { useState } from "react";
import { BookOpenCheck, Loader2, X } from "lucide-react";
import { api, btnGhost, errText, useStableToast } from "@/components/growth/common";

/** Operator qo‘ng‘iroq paytida ochib qo‘yadigan sotuv skripti (super admin Avtomatlashtirish sahifasida yozadi). */
export function SalesScriptButton() {
  const toast = useStableToast();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ script: string; centerName: string; criteria: { key: string; label: string }[] } | null>(null);

  const show = async () => {
    setOpen(true);
    if (data) return;
    try {
      setData(await api("/api/v1/call-center/script"));
    } catch (e) {
      toast.error(errText(e));
      setOpen(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => void show()} className={btnGhost} title="Qo‘ng‘iroq uchun sotuv skripti">
        <BookOpenCheck className="w-4 h-4" /> Skript
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/30" onClick={() => setOpen(false)}>
          <aside
            className="absolute right-0 top-0 h-full w-full max-w-md bg-[hsl(var(--card))] border-l border-[hsl(var(--border))] p-5 overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <BookOpenCheck className="w-5 h-5 text-indigo-500" /> Sotuv skripti
              </h3>
              <button type="button" onClick={() => setOpen(false)} className="p-1 cursor-pointer" aria-label="Yopish">
                <X className="w-5 h-5" />
              </button>
            </div>
            {!data ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <div className="text-sm whitespace-pre-wrap leading-relaxed text-[hsl(var(--foreground))]">{data.script.replaceAll("{markaz}", data.centerName || "markazimiz")}</div>
                <div className="pt-3 border-t border-[hsl(var(--border))] space-y-1.5">
                  <p className="text-xs font-bold uppercase text-[hsl(var(--muted-foreground))]">Qo‘ng‘iroq shu mezonlar bo‘yicha baholanadi</p>
                  {data.criteria.map((c) => (
                    <p key={c.key} className="text-xs">
                      ✓ {c.label}
                    </p>
                  ))}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
