"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Plus, Loader2, Trash2, Save, MapPin, Phone } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, Panel, Pill, inputCls, btnPrimary, btnGhost } from "@/components/growth/common";

interface Branch {
  id: string;
  name: string;
  address: string;
  phone: string;
  isActive: boolean;
  groups: { id: string; name: string; status: string }[];
}

interface GroupRow {
  id: string;
  name: string;
  branchId: string | null;
}

/** Filiallar: bitta markazning bir nechta manzili, guruhlar filialga biriktiriladi. */
export function BranchesManager() {
  const toast = useStableToast();
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [form, setForm] = useState({ name: "", address: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Branch | null>(null);

  const load = useCallback(async () => {
    try {
      const [b, g] = await Promise.all([api<Branch[]>("/api/v1/owner/branches"), api<GroupRow[]>("/api/v1/owner/groups")]);
      setBranches(b);
      setGroups(g);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api("/api/v1/owner/branches", { method: "POST", json: form });
      toast.success("Filial qo‘shildi");
      setForm({ name: "", address: "", phone: "" });
      load();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Filiallar" description="Markazning manzillari — guruhlar, xarajatlar va hisobotlar filial bo‘yicha" />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-4">
          {!branches ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : branches.length === 0 ? (
            <Panel>
              <EmptyState
                icon={<Building2 className="w-8 h-8 text-[hsl(var(--muted-foreground))]" />}
                title="Filial yo‘q"
                description="Bitta manzil bo‘lsa filial shart emas. Ikkinchi manzil ochganingizda qo‘shing."
              />
            </Panel>
          ) : (
            branches.map((b) => <BranchCard key={b.id} branch={b} groups={groups} onChanged={load} onDelete={() => setDeleting(b)} toast={toast} />)
          )}
        </div>
        <Panel title="Yangi filial" icon={<Plus className="w-4 h-4 text-violet-500" />} className="h-fit">
          <form onSubmit={create} className="space-y-2.5">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nomi: Chilonzor filiali" className={inputCls} required />
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Manzil" className={inputCls} />
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Telefon" className={inputCls} />
            <button type="submit" disabled={saving} className={cn(btnPrimary, "w-full")}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Qo‘shish
            </button>
          </form>
        </Panel>
      </div>
      <ConfirmModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api(`/api/v1/owner/branches/${deleting.id}`, { method: "DELETE" });
            toast.success("Filial o‘chirildi — guruhlari asosiy manzilga o‘tdi");
            setDeleting(null);
            load();
          } catch (e) {
            toast.error(errText(e));
          }
        }}
        title="Filialni o‘chirish"
        description={`«${deleting?.name}» o‘chiriladi. Guruhlar va xarajatlar saqlanadi, ular asosiy manzilga o‘tadi.`}
        confirmText="O‘chirish"
      />
    </div>
  );
}

function BranchCard({
  branch,
  groups,
  onChanged,
  onDelete,
  toast,
}: {
  branch: Branch;
  groups: GroupRow[];
  onChanged: () => void;
  onDelete: () => void;
  toast: ReturnType<typeof useStableToast>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set(branch.groups.map((g) => g.id)));
  const [busy, setBusy] = useState(false);
  const changed = selected.size !== branch.groups.length || branch.groups.some((g) => !selected.has(g.id));

  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/v1/owner/branches/${branch.id}`, { method: "PATCH", json: { groupIds: [...selected] } });
      toast.success("Guruhlar biriktirildi");
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title={branch.name}
      icon={<Building2 className="w-4 h-4 text-violet-500" />}
      action={
        <div className="flex gap-1.5">
          {changed && (
            <button onClick={save} disabled={busy} className={btnPrimary}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Saqlash
            </button>
          )}
          <button onClick={onDelete} className={cn(btnGhost, "text-red-600")} aria-label="O‘chirish">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap gap-3 text-xs text-[hsl(var(--muted-foreground))] mb-3">
        {branch.address && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5" />
            {branch.address}
          </span>
        )}
        {branch.phone && (
          <span className="inline-flex items-center gap-1">
            <Phone className="w-3.5 h-3.5" />
            {branch.phone}
          </span>
        )}
        <Pill tone="violet">{selected.size} ta guruh</Pill>
      </div>
      <p className="text-xs font-semibold mb-2">Guruhlar</p>
      <div className="flex flex-wrap gap-2">
        {groups.map((g) => {
          const on = selected.has(g.id);
          const elsewhere = !on && g.branchId && g.branchId !== branch.id;
          return (
            <button
              key={g.id}
              onClick={() =>
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (next.has(g.id)) next.delete(g.id);
                  else next.add(g.id);
                  return next;
                })
              }
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer",
                on ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] border-transparent" : "border-[hsl(var(--border))]",
                elsewhere && "opacity-50"
              )}
              title={elsewhere ? "Boshqa filialga biriktirilgan — tanlansa shu yerga o‘tadi" : undefined}
            >
              {g.name}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
