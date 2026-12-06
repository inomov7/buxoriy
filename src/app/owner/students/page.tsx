"use client";

import Link from "next/link";
import { usePersistentState } from "@/lib/use-persistent-state";
import { useState, useEffect } from "react";
import { 
  Users, 
  Search, 
  Plus, 
  Phone, 
  AlertCircle, 
  CheckCircle, 
  GraduationCap,
  Loader2,
  Lock,
  Eye,
  EyeOff,
  Copy,
  Check,
  Send,
  Sparkles,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Smartphone,
  FileSpreadsheet,
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { sendCredentialsSms, smsButtonLabel, type SmsUiStatus } from "@/lib/credentials-sms";
import { generatePasswords } from "@/lib/passwords";
import { StudentAccountModal } from "@/components/students/student-account-modal";
import { StudentImportModal } from "@/components/students/student-import-modal";
import { MOBILE_APP_CONNECTED } from "@/lib/app-status";

interface StudentData {
  id: string;
  fullName: string;
  phone: string;
  parentPhone?: string;
  groupName: string;
  courseName: string;
  teacherName: string;
  operatorName?: string | null;
  subscription: { active: boolean; daysLeft: number | null; endDate: string } | null;
  status: "ACTIVE" | "DEBTOR" | "FROZEN" | "GRADUATED";
  enrolledAt: string;
  attendanceRate: number | null;
  lastLoginAt: string | null;
}


export default function StudentsPage() {
  const [students, setStudents] = useState<StudentData[]>([]);
  const [availableGroups, setAvailableGroups] = useState<Array<{ id: string; name: string; course: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("owner-students:searchQuery", "");
  const [filterStatus, setFilterStatus] = usePersistentState<string>("owner-students:filterStatus", "ALL");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [accountStudentId, setAccountStudentId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Form state
  const [newFullName, setNewFullName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [STANDARD_PASSWORDS, setPasswordSuggestions] = useState<string[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [smsStatus, setSmsStatus] = useState<SmsUiStatus>("idle");
  const [studentMsg, setStudentMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [createdStudentResult, setCreatedStudentResult] = useState<{
    login: string;
    password: string;
    name: string;
    groupName: string;
  } | null>(null);

  const fetchStudents = () => {
    setLoading(true);
    fetch("/api/v1/owner/students")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setStudents(data);
        }
      })
      .catch((err) => console.error("Fetch students error:", err))
      .finally(() => setLoading(false));
  };

  const fetchGroups = () => {
    fetch("/api/v1/owner/groups")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setAvailableGroups(
            data.map((g: any) => ({
              id: g.id,
              name: g.name,
              course: g.courseName || g.course || "Umumiy",
            }))
          );
        }
      })
      .catch((err) => console.error("Fetch groups error:", err));
  };

  useEffect(() => {
    fetchStudents();
    fetchGroups();
  }, []);

  const openAddModal = () => {
    setNewFullName("");
    setNewPhone("");
    {
      const fresh = generatePasswords(4);
      setPasswordSuggestions(fresh);
      setNewPassword(fresh[0]);
    }
    setShowPassword(false);
    setSelectedGroupId(availableGroups[0]?.id || "");
    setCreatedStudentResult(null);
    setSmsStatus("idle");
    setStudentMsg(null);
    setCopiedField(null);
    setIsAddModalOpen(true);
  };

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSendSms = async () => {
    if (!createdStudentResult) return;
    setSmsStatus("sending");
    setSmsStatus(await sendCredentialsSms(createdStudentResult.login, createdStudentResult.password));
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFullName.trim() || !newPhone.trim()) return;

    setIsSubmitting(true);
    setStudentMsg(null);

    try {
      const parts = newFullName.trim().split(" ");
      const firstName = parts[0] || "O'quvchi";
      const lastName = parts.slice(1).join(" ") || "Talaba";

      const res = await fetch("/api/v1/owner/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          phone: newPhone.trim(),
          // Parol faqat mobil ilovaga kirish uchun — ilova ulanmaguncha server o‘zi yaratadi
          password: MOBILE_APP_CONNECTED ? newPassword.trim() : undefined,
          groupId: selectedGroupId || undefined,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        const grp = availableGroups.find((g) => g.id === selectedGroupId);
        if (!MOBILE_APP_CONNECTED) {
          const name = data.studentName || newFullName.trim();
          setStudentMsg({
            type: "success",
            text: data.pending
              ? `${name} qo'shildi — guruhga qo'shish ustoz tasdig'ini kutmoqda`
              : `${name} qo'shildi${grp ? ` · ${grp.name}` : ""}`,
          });
          setNewFullName("");
          setNewPhone("");
          setSelectedGroupId("");
          fetchStudents();
          return;
        }
        setCreatedStudentResult({
          login: data.login || newPhone.trim(),
          password: data.password || newPassword.trim(),
          name: data.studentName || newFullName.trim(),
          groupName: grp?.name || "Biriktirilmagan",
        });
        fetchStudents();
      } else {
        setStudentMsg({ type: "error", text: data.error || "O'quvchi qo'shishda xatolik" });
      }
    } catch (err: any) {
      setStudentMsg({ type: "error", text: err.message || "Xatolik yuz berdi" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.phone.includes(searchQuery) ||
      s.groupName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.courseName.toLowerCase().includes(searchQuery.toLowerCase());

    if (filterStatus === "ALL") return matchesSearch;
    return matchesSearch && s.status === filterStatus;
  });

  const debtorsCount = students.filter((s) => s.status === "DEBTOR").length;
  const appUsers = students.filter((s) => s.lastLoginAt).length;
  const rated = students.filter((s) => s.attendanceRate !== null);
  const avgAttendance = rated.length
    ? `${Math.round(rated.reduce((sum, s) => sum + (s.attendanceRate ?? 0), 0) / rated.length)}%`
    : "—";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            O&apos;quvchilar Ro&apos;yxati
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            O&apos;quvchilar balansi, davomat ko&apos;rsatkichlari va guruhlarga biriktirish
          </p>
        </div>

        <div className="flex gap-2">
        <button
          onClick={() => setImportOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer w-fit"
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          Excel’dan import
        </button>
        <button
          onClick={() => openAddModal()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          O&apos;quvchi qo&apos;shish
        </button>
        </div>
      </div>
      {importOpen && <StudentImportModal onClose={() => setImportOpen(false)} onDone={() => fetchStudents()} />}

      {/* KPI Cards */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${MOBILE_APP_CONNECTED ? "lg:grid-cols-4" : "lg:grid-cols-3"} gap-4`}>
        <StatCard
          title="Jami o'quvchilar"
          value={students.length.toString()}
          icon={Users}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="Abonementi tugaganlar"
          value={debtorsCount.toString()}
          icon={AlertCircle}
          iconColor="text-red-500"
          iconBg="bg-red-50 dark:bg-red-950/40"
        />
        {MOBILE_APP_CONNECTED && <StatCard
          title="Ilovadan foydalanadi"
          value={`${appUsers} / ${students.length}`}
          icon={Smartphone}
          iconColor="text-violet-500"
          iconBg="bg-violet-50 dark:bg-violet-950/40"
        />}
        <StatCard
          title="O'rtacha davomat"
          value={avgAttendance}
          icon={GraduationCap}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="Ism, telefon raqami, guruh yoki kurs nomi bo'yicha qidiruv..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>

        {/* Status Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { id: "ALL", label: "Barchasi" },
            { id: "ACTIVE", label: "Faol" },
            { id: "DEBTOR", label: "Abonement tugagan" },
            { id: "FROZEN", label: "Bloklangan" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                filterStatus === tab.id
                  ? "bg-[hsl(var(--primary))] text-white shadow-sm"
                  : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Students Table */}
      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[hsl(var(--muted))]/60 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
              <tr>
                <th className="px-6 py-4 font-semibold">O&apos;quvchi</th>
                <th className="px-6 py-4 font-semibold">Guruh & Kurs</th>
                <th className="px-6 py-4 font-semibold">O&apos;qituvchi</th>
                <th className="px-6 py-4 font-semibold">Abonement</th>
                <th className="px-6 py-4 font-semibold">Davomat</th>
                <th className="px-6 py-4 font-semibold">Holat</th>
                {MOBILE_APP_CONNECTED && <th className="px-6 py-4 font-semibold">Ilova</th>}
                <th className="px-6 py-4 font-semibold">Operator</th>
                <th className="px-6 py-4 font-semibold text-right">Hisob</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={MOBILE_APP_CONNECTED ? 9 : 8} className="px-6 py-12 text-center text-sm text-[hsl(var(--muted-foreground))]">
                    {loading ? (
                      <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                    ) : students.length === 0 ? (
                      "Hali o'quvchilar qo'shilmagan"
                    ) : (
                      "Qidiruv bo'yicha o'quvchi topilmadi"
                    )}
                  </td>
                </tr>
              )}
              {filteredStudents.map((s) => (
                <tr key={s.id} className="hover:bg-[hsl(var(--muted))]/30 transition-colors">
                  <td className="px-6 py-4">
                    <Link
                      href={`/owner/students/${s.id}`}
                      className="font-semibold text-[hsl(var(--foreground))] hover:text-[hsl(var(--primary))] hover:underline"
                      title="O'sish profili: ball, hisobot, sertifikatlar"
                    >
                      {s.fullName}
                    </Link>
                    <div className="text-xs text-[hsl(var(--muted-foreground))] flex items-center gap-1 mt-0.5">
                      <Phone className="w-3 h-3" />
                      {s.phone}
                    </div>
                  </td>

                  <td className="px-6 py-4">
                    <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] font-semibold text-[hsl(var(--foreground))]">
                      {s.groupName}
                    </span>
                    <div className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
                      {s.courseName}
                    </div>
                  </td>

                  <td className="px-6 py-4 text-xs font-medium text-[hsl(var(--foreground))]">
                    {s.teacherName}
                  </td>

                  <td className="px-6 py-4">
                    {s.subscription ? (
                      <span
                        className={`text-xs font-semibold px-2 py-1 rounded-lg ${
                          s.subscription.active
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                            : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900"
                        }`}
                      >
                        {s.subscription.active
                          ? `${s.subscription.daysLeft} kun qoldi`
                          : `${new Date(s.subscription.endDate).toLocaleDateString("ru-RU")} da tugagan`}
                      </span>
                    ) : (
                      <span className="text-xs text-[hsl(var(--muted-foreground))]">Yo&apos;q</span>
                    )}
                  </td>

                  <td className="px-6 py-4">
                    {s.attendanceRate === null ? (
                      <span className="text-xs text-[hsl(var(--muted-foreground))]">—</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-2 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              s.attendanceRate >= 90
                                ? "bg-emerald-500"
                                : s.attendanceRate >= 75
                                ? "bg-amber-500"
                                : "bg-red-500"
                            }`}
                            style={{ width: `${s.attendanceRate}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold">{s.attendanceRate}%</span>
                      </div>
                    )}
                  </td>

                  <td className="px-6 py-4">
                    {s.status === "ACTIVE" && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 flex items-center gap-1 w-fit">
                        <CheckCircle className="w-3 h-3" />
                        Faol
                      </span>
                    )}
                    {s.status === "DEBTOR" && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400 flex items-center gap-1 w-fit">
                        <AlertCircle className="w-3 h-3" />
                        Abonement tugagan
                      </span>
                    )}
                    {s.status === "FROZEN" && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400 w-fit">
                        Bloklangan
                      </span>
                    )}
                  </td>

                  {MOBILE_APP_CONNECTED && <td className="px-6 py-4 text-xs">
                    {s.lastLoginAt ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {new Date(s.lastLoginAt).toLocaleDateString("ru-RU")}
                      </span>
                    ) : (
                      <span className="text-[hsl(var(--muted-foreground))]">Kirmagan</span>
                    )}
                  </td>}

                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))]">
                    {s.operatorName ?? "—"}
                  </td>

                  <td className="px-6 py-4 text-right">
                    <button
                      onClick={() => setAccountStudentId(s.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold whitespace-nowrap text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer"
                      title="Login, parol va kirish xavfsizligi"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-violet-500" />
                      Login / parol
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {accountStudentId && (
        <StudentAccountModal
          studentId={accountStudentId}
          onClose={() => setAccountStudentId(null)}
          onChanged={fetchStudents}
        />
      )}

      {/* Modal - Add Student */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[hsl(var(--border))]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[hsl(var(--foreground))]">
                    {createdStudentResult ? "Kirish Ma'lumotlari Tayyor" : "Yangi o'quvchi qo'shish"}
                  </h3>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {createdStudentResult
                      ? "O'quvchiga taqdim etiladigan login va parol"
                      : MOBILE_APP_CONNECTED ? "O'quvchi ma'lumotlari va ilovaga kirish paroli" : "O'quvchi ma'lumotlari"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
              >
                ✕
              </button>
            </div>

            {studentMsg && (
              <div
                className={`p-3 rounded-xl text-xs font-medium ${
                  studentMsg.type === "success"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                    : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                }`}
              >
                {studentMsg.text}
              </div>
            )}

            {createdStudentResult ? (
              <div className="space-y-4 py-1">
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      O&apos;quvchi muvaffaqiyatli saqlandi!
                    </h4>
                    <p className="text-xs text-emerald-600 dark:text-emerald-500">
                      Ushbu login va parolni o&apos;quvchiga yoki ota-onasiga yuboring.
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[hsl(var(--muted))] border border-[hsl(var(--border))] space-y-3">
                  <div className="flex items-center justify-between text-xs pb-2 border-b border-[hsl(var(--border))]">
                    <span className="text-[hsl(var(--muted-foreground))]">F.I.SH:</span>
                    <span className="font-bold text-[hsl(var(--foreground))]">{createdStudentResult.name}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs pb-2 border-b border-[hsl(var(--border))]">
                    <span className="text-[hsl(var(--muted-foreground))]">Guruh:</span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      {createdStudentResult.groupName}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-[hsl(var(--muted-foreground))] block">
                        Login (Telefon raqam)
                      </span>
                      <span className="text-sm font-mono font-bold text-[hsl(var(--foreground))]">
                        {createdStudentResult.login}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(createdStudentResult.login, "login")}
                      className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold hover:bg-[hsl(var(--muted))] flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedField === "login" ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-500 font-bold">Nusxalandi</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Nusxa olish</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-[hsl(var(--muted-foreground))] block">
                        Parol
                      </span>
                      <span className="text-sm font-mono font-bold text-amber-600 dark:text-amber-400">
                        {createdStudentResult.password}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(createdStudentResult.password, "password")}
                      className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold hover:bg-[hsl(var(--muted))] flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedField === "password" ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="text-emerald-500 font-bold">Nusxalandi</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Nusxa olish</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `Alif Academy tizimiga xush kelibsiz!\nSizning hisobingiz:\nLogin: ${createdStudentResult.login}\nParol: ${createdStudentResult.password}`,
                        "all"
                      )
                    }
                    className="w-full sm:flex-1 py-2.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold hover:bg-[hsl(var(--muted))] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {copiedField === "all" ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-500" />
                        <span className="text-emerald-500 font-bold">Hammasi nusxalandi!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Matnni nusxalash</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleSendSms}
                    className="w-full sm:flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
                  >
                    <Send className="w-4 h-4" />
                    <span>{smsButtonLabel(smsStatus)}</span>
                  </button>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl gradient-primary text-white text-xs font-bold hover:opacity-95 cursor-pointer"
                  >
                    Tushunarli, yopish
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleAddStudent} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    To&apos;liq ism (Familiya Ism) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Masalan: Azizbek Karimov"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Telefon raqami (Login) *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="+998 90 123 45 67"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1">
                    {MOBILE_APP_CONNECTED ? "Bu raqam mobil ilovaga kirish uchun LOGIN bo'ladi." : "O'quvchining asosiy aloqa raqami."}
                  </p>
                </div>

                {/* Password field with Generator and Eye toggle — faqat mobil ilova ulanganda */}
                {MOBILE_APP_CONNECTED && <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[hsl(var(--foreground))]">
                      Ilovaga kirish paroli *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const randomPwd =
                          (() => { const fresh = generatePasswords(4); setPasswordSuggestions(fresh); return fresh[0]; })();
                        setNewPassword(randomPwd);
                      }}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-medium cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Tasodifiy parol
                    </button>
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[hsl(var(--muted-foreground))]">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Parol kiriting"
                      className="w-full h-11 pl-10 pr-10 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-mono text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Standard Password quick-select pills */}
                  <div className="space-y-1 pt-1">
                    <span className="text-[10px] text-[hsl(var(--muted-foreground))] block">
                      Standart parollar to&apos;plami (tez tanlash):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {STANDARD_PASSWORDS.map((pwd) => (
                        <button
                          key={pwd}
                          type="button"
                          onClick={() => setNewPassword(pwd)}
                          className={`px-2 py-0.5 rounded-lg text-xs font-mono transition-all cursor-pointer ${
                            newPassword === pwd
                              ? "bg-blue-600 text-white font-bold shadow-sm"
                              : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--border))]"
                          }`}
                        >
                          {pwd}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>}

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Biriktiriladigan Guruh (ixtiyoriy)
                  </label>
                  <select
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  >
                    <option value="">Guruhga biriktirilmasin (Keyinroq)</option>
                    {availableGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.course})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer shadow-md shadow-blue-500/20"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Saqlanmoqda...
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        Qo&apos;shish va Login berish
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
