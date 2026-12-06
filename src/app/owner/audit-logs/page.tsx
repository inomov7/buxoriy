"use client";

import { useState, useEffect } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { 
  ScrollText, 
  Search, 
  ShieldCheck, 
  User, 
  Clock, 
  Filter
} from "lucide-react";

interface AuditLogEntry {
  id: string;
  userName: string;
  userRole: string;
  action: string;
  details: string;
  ipAddress: string;
  timestamp: string;
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("owner-audit:searchQuery", "");

  useEffect(() => {
    fetch("/api/v1/owner/audit-logs")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setLogs(data);
        }
      })
      .catch((err) => console.error("Fetch audit logs error:", err))
      .finally(() => setLoading(false));
  }, []);

  const filtered = logs.filter(
    (l) =>
      l.userName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.details.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Tizim Faoliyati Tarixi (Audit Logs)
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Foydalanuvchilar harakatlari, yaratish, tahrirlash va xavfsizlik audit yozuvlari
        </p>
      </div>

      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="Foydalanuvchi, harakat yoki tafsilot bo'yicha qidiruv..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[hsl(var(--muted))]/60 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
              <tr>
                <th className="px-6 py-4 font-semibold">Foydalanuvchi</th>
                <th className="px-6 py-4 font-semibold">Rol</th>
                <th className="px-6 py-4 font-semibold">Harakat</th>
                <th className="px-6 py-4 font-semibold">Tafsilotlar</th>
                <th className="px-6 py-4 font-semibold">IP Manzil</th>
                <th className="px-6 py-4 font-semibold">Vaqti</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-[hsl(var(--muted))]/30 transition-colors">
                  <td className="px-6 py-4 font-semibold text-[hsl(var(--foreground))]">
                    {log.userName}
                  </td>
                  <td className="px-6 py-4">
                    <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] font-bold text-[hsl(var(--foreground))]">
                      {log.userRole}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-medium text-xs text-[hsl(var(--primary))]">
                    {log.action}
                  </td>
                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))] max-w-md">
                    {log.details}
                  </td>
                  <td className="px-6 py-4 font-mono text-xs text-[hsl(var(--muted-foreground))]">
                    {log.ipAddress}
                  </td>
                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))] whitespace-nowrap">
                    {log.timestamp}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
