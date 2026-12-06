"use client";

import { useState, useEffect } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { 
  CreditCard, 
  Search, 
  Plus, 
  ArrowUpRight, 
  ArrowDownRight, 
  Calendar, 
  Download, 
  DollarSign, 
  Wallet, 
  CheckCircle2, 
  Clock, 
  FileSpreadsheet
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { useToast } from "@/components/shared/toast";

interface PaymentData {
  id: string;
  studentName: string;
  studentPhone: string;
  courseName: string;
  amount: number;
  method: "CLICK" | "PAYME" | "UZUM" | "CASH" | "BANK_TRANSFER";
  status: "PAID" | "PENDING" | "REFUNDED";
  paidAt: string;
  receiptNumber: string;
  // To‘lov paytidagi biriktiruv
  groupName: string | null;
  teacherName: string | null;
  salesOperatorName: string | null;
}

interface PaymentOptions {
  courses: {
    id: string;
    name: string;
    price: number;
    subscriptionDays: number;
    tariffs?: { id: string; name: string; months: number; price: number }[];
    groups?: { id: string; name: string; teacher: string }[];
  }[];
  students: {
    id: string;
    name: string;
    phone: string;
    discountPercent?: number;
    groups: string[];
    groupOptions?: { id: string; name: string; courseId: string; teacher: string }[];
    courseIds: string[];
    subscriptions: { courseId: string; endDate: string }[];
  }[];
}

export default function PaymentsPage() {
  const toast = useToast();
  const [payments, setPayments] = useState<PaymentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("owner-payments:searchQuery", "");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [isNewPaymentOpen, setIsNewPaymentOpen] = useState(false);

  // Form state
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentId, setStudentId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [months, setMonths] = useState(1);
  const [tariffId, setTariffId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [quote, setQuote] = useState<{
    base: number;
    total: number;
    discount: number;
    discountPercent: number;
    personalPercent: number;
    siblingPercent: number;
    months: number;
  } | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentData["method"]>("CASH");
  const [isSaving, setIsSaving] = useState(false);
  const [openedAt, setOpenedAt] = useState(0);

  const selectedStudent = options?.students.find((s) => s.id === studentId) ?? null;
  const studentCourses =
    options?.courses.filter((c) => !selectedStudent?.courseIds.length || selectedStudent.courseIds.includes(c.id)) ?? [];
  const selectedCourse = options?.courses.find((c) => c.id === courseId) ?? null;
  const courseTariffs = selectedCourse?.tariffs ?? [];
  const effectiveMonths = quote?.months ?? months;

  // Narx serverda hisoblanadi: tarif yoki oylik narx × oy, shaxsiy va oilaviy chegirma bilan
  useEffect(() => {
    if (!studentId || !courseId) return;
    const params = new URLSearchParams({ studentId, courseId, ...(tariffId ? { tariffId } : { months: String(months) }) });
    let cancelled = false;
    fetch(`/api/v1/owner/payments/quote?${params}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((q) => {
        if (cancelled || !q) return;
        setQuote(q);
        setAmount(String(q.total));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [studentId, courseId, tariffId, months]);
  const currentSub = selectedStudent?.subscriptions.find((x) => x.courseId === courseId);
  const previewUntil = (() => {
    if (!selectedCourse) return null;
    const now = openedAt;
    const base = currentSub && new Date(currentSub.endDate).getTime() > now ? new Date(currentSub.endDate).getTime() : now;
    return new Date(base + effectiveMonths * selectedCourse.subscriptionDays * 86400000);
  })();
  const studentMatches = (options?.students ?? []).filter((s) => {
    const q = studentQuery.trim().toLowerCase();
    return !q || s.name.toLowerCase().includes(q) || s.phone.replace(/\D/g, "").includes(q.replace(/\D/g, "") || "~");
  });

  const openNewPayment = () => {
    setIsNewPaymentOpen(true);
    setOpenedAt(Date.now());
    setStudentQuery("");
    setStudentId("");
    setCourseId("");
    setMonths(1);
    setTariffId("");
    setQuote(null);
    setAmount("");
    if (!options) {
      fetch("/api/v1/owner/payments/options")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setOptions(d))
        .catch(() => toast.error("O'quvchilar ro'yxatini yuklab bo'lmadi"));
    }
  };

  const pickStudent = (id: string) => {
    setStudentId(id);
    const st = options?.students.find((s) => s.id === id);
    const firstCourse = options?.courses.find((c) => !st?.courseIds.length || st.courseIds.includes(c.id));
    setCourseId(firstCourse?.id ?? "");
    setGroupId(st?.groupOptions?.find((g) => g.courseId === firstCourse?.id)?.id ?? "");
    setAmount(firstCourse ? String(firstCourse.price * months) : "");
  };

  const fetchPayments = () => {
    setLoading(true);
    fetch("/api/v1/owner/payments")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setPayments(
            data.map((p: any) => {
              let methodVal: PaymentData["method"] = "CASH";
              if (p.provider === "CLICK" || p.method === "Click") methodVal = "CLICK";
              else if (p.provider === "PAYME" || p.method === "Payme") methodVal = "PAYME";
              else if (p.provider === "BANK_CARD" || p.method === "Bank kartasi" || p.method === "BANK_TRANSFER") methodVal = "BANK_TRANSFER";
              else if (p.provider === "UZUM" || p.method === "Uzum") methodVal = "UZUM";

              return {
                id: p.id,
                studentName: p.studentName || "O'quvchi",
                studentPhone: p.studentPhone || "+998 90 000 00 00",
                courseName: p.courseName || "Kurs",
                amount: Number(p.amount) || 0,
                method: methodVal,
                status: p.status === "SUCCESS" || p.status === "PARTIAL" ? "PAID" : p.status,
                paidAt: `${p.date || ""} ${p.time || ""}`.trim() || "Yaqinda",
                receiptNumber: p.receiptNumber || "TRX",
                groupName: p.groupName ?? null,
                teacherName: p.teacherName ?? null,
                salesOperatorName: p.salesOperatorName ?? null,
              };
            })
          );
        }
      })
      .catch((err) => console.error("Fetch payments error:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchPayments();
  }, []);

  const filteredPayments = payments.filter((p) => {
    const matchesSearch =
      p.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.receiptNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.courseName.toLowerCase().includes(searchQuery.toLowerCase());

    if (methodFilter === "ALL") return matchesSearch;
    return matchesSearch && p.method === methodFilter;
  });

  // Chekni o‘quvchi/ota-onaga yuborish: Telegram'da PDF, xohlansa SMS
  const sendReceipt = async (p: PaymentData) => {
    const sms = confirm("Chek SMS'da ham yuborilsinmi? (Bekor — faqat Telegram)");
    const res = await fetch(`/api/v1/owner/receipts/${p.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sms }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(data.error || "Yuborib bo'lmadi");
    toast.success(
      data.telegram || data.sms === "SENT"
        ? `Yuborildi: Telegram ${data.telegram} ta${data.sms === "SENT" ? ", SMS" : ""}`
        : "Yuborilmadi: o'quvchi Telegram'ni ulamagan va SMS yuborilmadi"
    );
  };

  // Qaytarish: sabab so‘raladi, abonement shu to‘lovga mos kunlarga qisqaradi
  const refundPayment = async (p: PaymentData) => {
    const reason = prompt(`${p.studentName} — ${p.amount.toLocaleString("ru-RU")} so'm qaytarilsinmi? Sababini yozing:`);
    if (!reason) return;
    const shorten = confirm("Abonement ham shu to'lovga to'g'ri keladigan kunlarga qisqartirilsinmi?");
    const res = await fetch(`/api/v1/owner/payments/${p.id}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, shortenSubscription: shorten }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(data.shortenedDays ? `Qaytarildi, abonement ${data.shortenedDays} kunga qisqardi` : "To'lov qaytarildi");
      fetchPayments();
    } else toast.error(data.error || "Qaytarib bo'lmadi");
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !courseId || !amount || isSaving) return;
    setIsSaving(true);

    try {
      const res = await fetch("/api/v1/owner/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          courseId,
          months: effectiveMonths,
          tariffId: tariffId || undefined,
          groupId: groupId || undefined,
          amount: parseInt(amount) || 0,
          method,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        fetchPayments();
        setOptions(null);
        setIsNewPaymentOpen(false);
        toast.success(
          `To'lov saqlandi (${data.receiptNumber}). Abonement ${new Date(data.subscriptionUntil).toLocaleDateString("ru-RU")} gacha`
        );
      } else {
        const errData = await res.json();
        toast.error(errData.error || "To'lovni saqlashda xatolik yuz berdi");
      }
    } catch (err) {
      console.error("Payment submit error:", err);
      toast.error("Server bilan bog'lanishda xatolik yuz berdi");
    } finally {
      setIsSaving(false);
    }
  };

  const totalRevenueThisMonth = payments.reduce((acc, p) => (p.status === "PAID" ? acc + p.amount : acc), 0);
  const onlineTotal = payments.reduce((acc, p) => (p.status === "PAID" && p.method !== "CASH" ? acc + p.amount : acc), 0);
  const cashTotal = payments.reduce((acc, p) => (p.status === "PAID" && p.method === "CASH" ? acc + p.amount : acc), 0);
  const totalCount = payments.filter((p) => p.status === "PAID").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Moliya & To&apos;lovlar
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            To&apos;lovlar monitoringi, Click/Payme/Naqd integratsiyasi va tushumlar hisoboti
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={openNewPayment}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            To&apos;lov qabul qilish
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Oylik tushum"
          value={`${totalRevenueThisMonth.toLocaleString()} so'm`}
          icon={Wallet}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
        <StatCard
          title="Onlayn to'lovlar (Click/Payme)"
          value={`${onlineTotal.toLocaleString()} so'm`}
          change={totalRevenueThisMonth > 0 ? Math.round((onlineTotal / totalRevenueThisMonth) * 100) : 0}
          changeLabel={`ulushi ${totalRevenueThisMonth > 0 ? Math.round((onlineTotal / totalRevenueThisMonth) * 100) : 0}%`}
          icon={CreditCard}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="Naqd pul tushumi"
          value={`${cashTotal.toLocaleString()} so'm`}
          icon={DollarSign}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="To'lovlar soni"
          value={`${totalCount} ta`}
          icon={CheckCircle2}
          iconColor="text-purple-500"
          iconBg="bg-purple-50 dark:bg-purple-950/40"
        />
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="O'quvchi ismi yoki chek raqami bo'yicha qidirish..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: "ALL", label: "Barcha usullar" },
            { id: "CLICK", label: "Click" },
            { id: "PAYME", label: "Payme" },
            { id: "UZUM", label: "Uzum" },
            { id: "CASH", label: "Naqd" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setMethodFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                methodFilter === tab.id
                  ? "bg-[hsl(var(--primary))] text-white shadow-sm"
                  : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Payments Table */}
      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[hsl(var(--muted))]/60 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
              <tr>
                <th className="px-6 py-4 font-semibold">Chek raqami</th>
                <th className="px-6 py-4 font-semibold">O&apos;quvchi</th>
                <th className="px-6 py-4 font-semibold">Kurs</th>
                <th className="px-6 py-4 font-semibold">Miqdor</th>
                <th className="px-6 py-4 font-semibold">Usul</th>
                <th className="px-6 py-4 font-semibold">Holat</th>
                <th className="px-6 py-4 font-semibold">Sana</th>
                <th className="px-6 py-4 font-semibold">Ustoz</th>
                <th className="px-6 py-4 font-semibold">Operator</th>
                <th className="px-6 py-4 font-semibold"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filteredPayments.map((p) => (
                <tr key={p.id} className="hover:bg-[hsl(var(--muted))]/30 transition-colors">
                  <td className="px-6 py-4 font-mono text-xs font-semibold text-[hsl(var(--foreground))]">
                    {p.receiptNumber}
                  </td>
                  <td className="px-6 py-4 font-medium text-[hsl(var(--foreground))]">
                    {p.studentName}
                  </td>
                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))]">
                    {p.courseName}
                  </td>
                  <td className={`px-6 py-4 font-mono font-bold ${p.status === "REFUNDED" ? "line-through text-[hsl(var(--muted-foreground))]" : "text-emerald-600 dark:text-emerald-400"}`}>
                    +{p.amount.toLocaleString()} so&apos;m
                  </td>
                  <td className="px-6 py-4">
                    <span className="px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] text-[hsl(var(--foreground))] text-xs font-semibold">
                      {p.method}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {p.status === "PAID" ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 flex items-center gap-1 w-fit">
                        <CheckCircle2 className="w-3 h-3" />
                        To&apos;landi
                      </span>
                    ) : p.status === "REFUNDED" ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 w-fit inline-block">
                        Qaytarilgan
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 flex items-center gap-1 w-fit">
                        <Clock className="w-3 h-3" />
                        Kutilmoqda
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))]">
                    {p.paidAt}
                  </td>
                  <td className="px-6 py-4 text-xs">
                    {p.teacherName ? (
                      <>
                        <span className="font-semibold text-[hsl(var(--foreground))] block">{p.teacherName}</span>
                        {p.groupName && <span className="text-[hsl(var(--muted-foreground))]">{p.groupName}</span>}
                      </>
                    ) : (
                      <span className="text-[hsl(var(--muted-foreground))]">Biriktirilmagan</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))]">
                    {p.salesOperatorName ?? "—"}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <a href={`/api/v1/owner/receipts/${p.id}`} target="_blank" rel="noreferrer" className="text-xs text-[hsl(var(--primary))] hover:underline mr-3">
                      Chek
                    </a>
                    {p.status === "PAID" && (
                      <button onClick={() => sendReceipt(p)} className="text-xs text-[hsl(var(--primary))] hover:underline mr-3">
                        Yuborish
                      </button>
                    )}
                    {p.status === "PAID" && (
                      <button onClick={() => refundPayment(p)} className="text-xs text-rose-600 hover:underline">
                        Qaytarish
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal - New Payment */}
      {isNewPaymentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[hsl(var(--foreground))]">
                To&apos;lovni qabul qilish
              </h3>
              <button
                onClick={() => setIsNewPaymentOpen(false)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddPayment} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  O&apos;quvchi
                </label>
                {selectedStudent ? (
                  <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[hsl(var(--primary))]/40 bg-[hsl(var(--primary))]/5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[hsl(var(--foreground))] truncate">{selectedStudent.name}</p>
                      <p className="text-[11px] text-[hsl(var(--muted-foreground))] truncate">
                        {selectedStudent.phone}{selectedStudent.groups.length ? ` · ${selectedStudent.groups.join(", ")}` : ""}
                      </p>
                    </div>
                    <button type="button" onClick={() => setStudentId("")} className="text-xs font-semibold text-[hsl(var(--primary))] cursor-pointer">
                      O&apos;zgartirish
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      autoFocus
                      placeholder="Ism yoki telefon bo'yicha qidirish"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    />
                    <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-[hsl(var(--border))] divide-y divide-[hsl(var(--border))]">
                      {!options ? (
                        <p className="p-3 text-xs text-[hsl(var(--muted-foreground))]">Yuklanmoqda...</p>
                      ) : studentMatches.length === 0 ? (
                        <p className="p-3 text-xs text-[hsl(var(--muted-foreground))]">O&apos;quvchi topilmadi</p>
                      ) : (
                        studentMatches.slice(0, 30).map((st) => (
                          <button
                            type="button"
                            key={st.id}
                            onClick={() => pickStudent(st.id)}
                            className="w-full text-left p-2.5 hover:bg-[hsl(var(--muted))] cursor-pointer"
                          >
                            <span className="block text-sm text-[hsl(var(--foreground))]">{st.name}</span>
                            <span className="block text-[11px] text-[hsl(var(--muted-foreground))]">
                              {st.phone}{st.groups.length ? ` · ${st.groups.join(", ")}` : ""}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">Kurs</label>
                  <select
                    required
                    value={courseId}
                    disabled={!selectedStudent}
                    onChange={(e) => {
                      setCourseId(e.target.value);
                      setTariffId("");
                      setGroupId(selectedStudent?.groupOptions?.find((g) => g.courseId === e.target.value)?.id ?? "");
                      const c = options?.courses.find((x) => x.id === e.target.value);
                      if (c) setAmount(String(c.price * months));
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  >
                    <option value="" disabled>
                      Kursni tanlang
                    </option>
                    {studentCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.price.toLocaleString("ru-RU")} so&apos;m
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">Oy</label>
                  <select
                    value={effectiveMonths}
                    disabled={!!tariffId}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setMonths(m);
                      if (selectedCourse) setAmount(String(selectedCourse.price * m));
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  >
                    {[1, 2, 3, 6, 12].map((m) => (
                      <option key={m} value={m}>
                        {m} oy
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedCourse && (
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">Guruh / ustoz</label>
                  <select
                    value={groupId}
                    onChange={(e) => setGroupId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  >
                    <option value="">Guruhsiz — o‘quvchi guruhga qo‘shilganda biriktiriladi</option>
                    {(selectedCourse.groups ?? []).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} — {g.teacher}
                        {selectedStudent?.groupOptions?.some((o) => o.id === g.id) ? " (o‘quvchi guruhi)" : ""}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1">
                    To‘lov shu ustozga biriktirilib saqlanadi — keyin guruh almashsa ham tarix o‘zgarmaydi.
                  </p>
                </div>
              )}

              {courseTariffs.length > 0 && (
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">Tarif</label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setTariffId("")}
                      className={`h-9 px-3 rounded-xl border text-sm ${!tariffId ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/10 font-medium" : "border-[hsl(var(--border))]"}`}
                    >
                      Oylik narx × oy
                    </button>
                    {courseTariffs.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => setTariffId(t.id)}
                        className={`h-9 px-3 rounded-xl border text-sm ${tariffId === t.id ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/10 font-medium" : "border-[hsl(var(--border))]"}`}
                      >
                        {t.name} · {t.price.toLocaleString("ru-RU")}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  To&apos;lov summasi (so&apos;m)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none font-mono"
                />
                {quote && quote.discount > 0 && (
                  <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
                    Narx {quote.base.toLocaleString("ru-RU")} − chegirma {quote.discountPercent}%
                    {quote.personalPercent > 0 && quote.siblingPercent > 0
                      ? ` (shaxsiy ${quote.personalPercent}% + oilaviy ${quote.siblingPercent}%)`
                      : quote.siblingPercent > 0
                        ? " (oilaviy)"
                        : " (shaxsiy)"}{" "}
                    = <b className="text-[hsl(var(--foreground))]">{quote.total.toLocaleString("ru-RU")} so&apos;m</b>
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  To&apos;lov usuli
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentData["method"])}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  <option value="CASH">Naqd pul</option>
                  <option value="CLICK">Click</option>
                  <option value="PAYME">Payme</option>
                  <option value="UZUM">Uzum Bank</option>
                  <option value="BANK_TRANSFER">Bank orqali o&apos;tkazma</option>
                </select>
              </div>

              {previewUntil && (
                <div className="text-xs p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300">
                  Abonement <b>{previewUntil.toLocaleDateString("ru-RU")}</b> gacha uzayadi
                  {currentSub && new Date(currentSub.endDate).getTime() > openedAt ? " (joriy muddat davomiga qo'shiladi)" : ""}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewPaymentOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={!studentId || !courseId || !amount || isSaving}
                  className="px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {isSaving ? "Saqlanmoqda..." : "To'lovni tasdiqlash"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
