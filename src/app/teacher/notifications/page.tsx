"use client";

import { useState, useEffect } from "react";
import { Bell, CheckCircle2, Clock, Calendar, AlertCircle, RefreshCw, Loader2 } from "lucide-react";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
  type: "CLASS" | "HOMEWORK" | "SYSTEM";
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchNotifications = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/v1/teacher/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifications(data);
      }
    } catch (e) {
      console.error("Notifications fetch error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const markAllAsRead = async () => {
    try {
      setNotifications(notifications.map((n) => ({ ...n, read: true })));
      await fetch("/api/v1/teacher/notifications", { method: "PATCH" });
    } catch (e) {
      console.error("Mark read error:", e);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Bildirishnomalar
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Darslar, o&apos;quvchilar faoliyati va tizim eslatmalari
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchNotifications}
            disabled={isLoading}
            className="p-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={markAllAsRead}
            className="text-xs font-semibold text-[hsl(var(--primary))] hover:underline cursor-pointer"
          >
            Barchasini o&apos;qilgan deb belgilash
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-12 text-[hsl(var(--muted-foreground))]">
          <Loader2 className="w-8 h-8 animate-spin" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
          <Bell className="w-12 h-12 mx-auto text-[hsl(var(--muted-foreground))] mb-3 opacity-50" />
          <h3 className="font-semibold text-[hsl(var(--foreground))]">Bildirishnomalar mavjud emas</h3>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">Yangi xabarlar shu yerda aks etadi</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-2xl border transition-all flex items-start gap-4 ${
                !n.read
                  ? "bg-[hsl(var(--card))] border-blue-500/40 shadow-sm"
                  : "bg-[hsl(var(--card))] border-[hsl(var(--border))] opacity-75"
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  n.type === "CLASS"
                    ? "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400"
                    : n.type === "HOMEWORK"
                    ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
                    : "bg-purple-50 text-purple-600 dark:bg-purple-950/40 dark:text-purple-400"
                }`}
              >
                <Bell className="w-5 h-5" />
              </div>

              <div className="space-y-1 flex-1">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[hsl(var(--foreground))]">
                    {n.title}
                  </h4>
                  <span className="text-[11px] text-[hsl(var(--muted-foreground))]">{n.time}</span>
                </div>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{n.body}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
