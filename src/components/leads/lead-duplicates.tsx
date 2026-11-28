"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, GitMerge, Loader2 } from "lucide-react";
import { api, btnPrimary, errText, fmtDate, Panel, Pill, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";
import { QualityBadge, type LeadQuality } from "@/components/leads/lead-insights";

interface Group {
  phone: string;
  leads: { id: string; name: string; status: string; source: string; quality: LeadQuality; createdAt: string; operator: string | null; isStudent: boolean; campaign: string | null }[];
}

/** Bir xil raqamli lidlar: asosiysini tanlab, qolganlarini unga birlashtirish (tarix, qo‘ng‘iroqlar, izohlar ko‘chadi). */
export function LeadDuplicates({ apiBase, backHref }: { apiBase: string; backHref: string }) {
  const toast = useStableToast();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [target, setTarget] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ groups: Group[] }>(`${apiBase}/duplicates`);
      setGroups(d.groups);
      // Standart asosiy lid: o‘quvchiga aylangani, bo‘lmasa eng eskisi
      setTarget(Object.fromEntries(d.groups.map((g) => [g.phone, (g.leads.find((l) => l.isStudent) ?? g.leads[0]).id])));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [apiBase, toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const merge = async (g: Group) => {
    const targetId = target[g.phone];
    const sourceIds = g.leads.filter((l) => l.id !== targetId).map((l) => l.id);
    if (!confirm(`${g.phone}: ${sourceIds.length} ta lid tanlangan lidga birlashtirilsinmi? Ular o‘chiriladi, tarixi asosiy lidga ko‘chadi.`)) return;
    setBusy(g.phone);
    try {
      await api(`${apiBase}/merge`, { method: "POST", json: { targetId, sourceIds } });
      toast.success("Birlashtirildi");
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Takroriy lidlar" description="Bir xil telefon raqamli lidlar — bitta kartochkaga birlashtiring">
        <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-[hsl(var(--primary))] hover:underline">
          <ArrowLeft className="w-4 h-4" /> Leadlar
        </Link>
      </PageHeader>
      {!groups ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : groups.length === 0 ? (
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Takroriy lid yo‘q.</p>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <Panel key={g.phone} title={`${g.phone} · ${g.leads.length} ta lid`} icon={<GitMerge className="w-4 h-4 text-violet-500" />}>
              <div className="space-y-2">
                {g.leads.map((l) => (
                  <label key={l.id} className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer ${target[g.phone] === l.id ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/5" : "border-[hsl(var(--border))]"}`}>
                    <input type="radio" name={g.phone} checked={target[g.phone] === l.id} onChange={() => setTarget({ ...target, [g.phone]: l.id })} className="mt-1" />
                    <div className="flex-1 text-sm">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b>{l.name}</b>
                        <Pill>{l.source}</Pill>
                        <Pill tone="sky">{l.status}</Pill>
                        <QualityBadge quality={l.quality} />
                        {l.isStudent && <Pill tone="green">O‘quvchi</Pill>}
                      </div>
                      <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                        {fmtDate(l.createdAt, true)}
                        {l.operator ? ` · ${l.operator}` : ""}
                        {l.campaign ? ` · 📣 ${l.campaign}` : ""}
                      </p>
                    </div>
                  </label>
                ))}
                <button className={btnPrimary} disabled={busy === g.phone} onClick={() => merge(g)}>
                  {busy === g.phone ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />} Tanlanganga birlashtirish
                </button>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
