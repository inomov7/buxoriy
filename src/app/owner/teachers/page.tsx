"use client";

import { useState, useEffect } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { 
  GraduationCap, 
  Search, 
  Plus, 
  Phone, 
  Star, 
  BookOpen, 
  Users, 
  Award,
  DollarSign,
  Calendar,
  CheckCircle2,
  Loader2,
  Lock,
  Eye,
  EyeOff,
  Copy,
  Check,
  Send,
  Sparkles,
  ShieldCheck,
  UserPlus
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { sendCredentialsSms, smsButtonLabel, type SmsUiStatus } from "@/lib/credentials-sms";
import { generatePasswords } from "@/lib/passwords";


interface TeacherData {
  id: string;
  fullName: string;
  phone: string;
  specialty: string;
  subjects?: string[];
  activeGroups?: number;
  groupsCount?: number;
  totalStudents?: number;
  studentsCount?: number;
  rating: number;
  monthlySalary?: number;
  salaryPercentage?: number;
  status: "ACTIVE" | "ON_LEAVE";
  experience?: string;
  joinedAt?: string;
}

export default function TeachersPage() {
  const [teachers, setTeachers] = useState<TeacherData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("owner-teachers:searchQuery", "");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Modal form
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newSpecialty, setNewSpecialty] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [STANDARD_PASSWORDS, setPasswordSuggestions] = useState<string[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [teacherMsg, setTeacherMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [createdTeacherResult, setCreatedTeacherResult] = useState<{
    login: string;
    password: string;
    name: string;
    specialty: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [smsStatus, setSmsStatus] = useState<SmsUiStatus>("idle");

  const openAddModal = () => {
    setNewName("");
    setNewPhone("");
    setNewSpecialty("");
    {
      const fresh = generatePasswords(4);
      setPasswordSuggestions(fresh);
      setNewPassword(fresh[0]);
    }
    setShowPassword(false);
    setCreatedTeacherResult(null);
    setTeacherMsg(null);
    setCopiedField(null);
    setSmsStatus("idle");
    setIsAddModalOpen(true);
  };

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSendSms = async () => {
    if (!createdTeacherResult) return;
    setSmsStatus("sending");
    setSmsStatus(await sendCredentialsSms(createdTeacherResult.login, createdTeacherResult.password));
  };

  const fetchTeachers = () => {
    setLoading(true);
    fetch("/api/v1/owner/teachers")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setTeachers(data);
        }
      })
      .catch((err) => console.error("Fetch teachers error:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTeachers();
  }, []);

  const filteredTeachers = teachers.filter(
    (t) =>
      t.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.phone.includes(searchQuery) ||
      (t.specialty && t.specialty.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;

    setIsSubmitting(true);
    setTeacherMsg(null);
    try {
      const parts = newName.trim().split(" ");
      const firstName = parts[0] || "Ustoz";
      const lastName = parts.slice(1).join(" ") || "O'qituvchi";

      const res = await fetch("/api/v1/owner/teachers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          phone: newPhone.trim(),
          specialty: newSpecialty.trim() || "Ingliz tili",
          password: newPassword.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setCreatedTeacherResult({
          login: data.login || newPhone.trim(),
          password: data.password || newPassword.trim(),
          name: data.teacherName || newName.trim(),
          specialty: data.specialty || newSpecialty.trim() || "Ingliz tili",
        });
        fetchTeachers();
      } else {
        setTeacherMsg({ type: "error", text: data.error || "O'qituvchi saqlashda xatolik" });
      }
    } catch (err: any) {
      console.error(err);
      setTeacherMsg({ type: "error", text: err.message || "Xatolik yuz berdi" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalGroups = teachers.reduce((sum, t) => sum + (t.groupsCount ?? t.activeGroups ?? 0), 0);
  const totalStudents = teachers.reduce((sum, t) => sum + (t.studentsCount ?? t.totalStudents ?? 0), 0);
  const avgRating = teachers.length > 0
    ? (teachers.reduce((sum, t) => sum + t.rating, 0) / teachers.length).toFixed(1)
    : "5.0";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            O&apos;qituvchilar Tarkibi
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Ustozlar ro&apos;yxati, guruhlar yuklamasi, oylik hisob-kitoblar va reyting
          </p>
        </div>

        <button
          onClick={() => openAddModal()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          O&apos;qituvchi qo&apos;shish
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Jami o'qituvchilar"
          value={teachers.length.toString()}
          icon={GraduationCap}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="O'rtacha ustoz reytingi"
          value={`★ ${avgRating}`}
          icon={Star}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="Faol guruhlar yuklamasi"
          value={totalGroups.toString()}
          icon={BookOpen}
          iconColor="text-purple-500"
          iconBg="bg-purple-50 dark:bg-purple-950/40"
        />
        <StatCard
          title="Qamrab olingan o'quvchilar"
          value={totalStudents.toString()}
          icon={Users}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="O'qituvchi ismi, mutaxassisligi yoki telefon raqami..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>
      </div>

      {/* Teacher Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredTeachers.map((teacher) => (
          <div
            key={teacher.id}
            className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-sm hover:shadow-md transition-all space-y-4"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl gradient-primary flex items-center justify-center text-white font-bold text-lg">
                  {teacher.fullName.charAt(0)}
                </div>
                <div>
                  <h3 className="font-bold text-[hsl(var(--foreground))]">
                    {teacher.fullName}
                  </h3>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {teacher.specialty}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 text-amber-500 text-xs font-bold px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40">
                <Star className="w-3.5 h-3.5 fill-amber-500" />
                {teacher.rating}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[hsl(var(--border))] text-xs">
              <div className="flex items-center justify-between text-[hsl(var(--muted-foreground))]">
                <span>Telefon:</span>
                <a href={`tel:${teacher.phone}`} className="font-mono text-[hsl(var(--primary))] hover:underline">
                  {teacher.phone}
                </a>
              </div>
              <div className="flex items-center justify-between text-[hsl(var(--muted-foreground))]">
                <span>Tajriba:</span>
                <span className="font-medium text-[hsl(var(--foreground))]">{teacher.experience || "3 yil"}</span>
              </div>
              <div className="flex items-center justify-between text-[hsl(var(--muted-foreground))]">
                <span>Guruhlar soni:</span>
                <span className="font-bold text-[hsl(var(--foreground))]">{teacher.groupsCount ?? teacher.activeGroups ?? 0} ta</span>
              </div>
              <div className="flex items-center justify-between text-[hsl(var(--muted-foreground))]">
                <span>O&apos;quvchilar:</span>
                <span className="font-bold text-[hsl(var(--foreground))]">{teacher.studentsCount ?? teacher.totalStudents ?? 0} nafar</span>
              </div>
              <div className="flex items-center justify-between text-[hsl(var(--muted-foreground))]">
                <span>Oylik ulush:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                  {teacher.salaryPercentage ? `${teacher.salaryPercentage}%` : `${(teacher.monthlySalary ?? 0).toLocaleString()} so'm`}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-[hsl(var(--border))]">
              <div className="text-[11px] font-semibold text-[hsl(var(--muted-foreground))] mb-1.5">
                Dars beradigan kurslari:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(teacher.subjects || [teacher.specialty]).map((sub, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-0.5 rounded-lg bg-[hsl(var(--muted))] text-[hsl(var(--foreground))] text-[11px] font-medium"
                  >
                    {sub}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal - Add Teacher */}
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
                    {createdTeacherResult ? "Kirish Ma'lumotlari Tayyor" : "Yangi o'qituvchi qo'shish"}
                  </h3>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {createdTeacherResult
                      ? "O'qituvchiga taqdim etiladigan login va parol"
                      : "Ustoz ma'lumotlari va tizimga kirish paroli"}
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

            {teacherMsg && (
              <div
                className={`p-3 rounded-xl text-xs font-medium ${
                  teacherMsg.type === "success"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                    : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                }`}
              >
                {teacherMsg.text}
              </div>
            )}

            {createdTeacherResult ? (
              <div className="space-y-4 py-1">
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      O&apos;qituvchi muvaffaqiyatli saqlandi!
                    </h4>
                    <p className="text-xs text-emerald-600 dark:text-emerald-500">
                      Ushbu login va parolni ustozga yuborishingiz mumkin.
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[hsl(var(--muted))] border border-[hsl(var(--border))] space-y-3">
                  <div className="flex items-center justify-between text-xs pb-2 border-b border-[hsl(var(--border))]">
                    <span className="text-[hsl(var(--muted-foreground))]">F.I.SH:</span>
                    <span className="font-bold text-[hsl(var(--foreground))]">{createdTeacherResult.name}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs pb-2 border-b border-[hsl(var(--border))]">
                    <span className="text-[hsl(var(--muted-foreground))]">Mutaxassisligi:</span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      {createdTeacherResult.specialty}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-[hsl(var(--muted-foreground))] block">
                        Login (Telefon raqam)
                      </span>
                      <span className="text-sm font-mono font-bold text-[hsl(var(--foreground))]">
                        {createdTeacherResult.login}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(createdTeacherResult.login, "login")}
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
                        {createdTeacherResult.password}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(createdTeacherResult.password, "password")}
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
                        `Alif Academy tizimiga xush kelibsiz!\nUstoz hisobingiz ma'lumotlari:\nLogin: ${createdTeacherResult.login}\nParol: ${createdTeacherResult.password}`,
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
              <form onSubmit={handleAddTeacher} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    To&apos;liq ism (Familiya Ism) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Masalan: Azizbek Karimov"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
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
                    Bu raqam CRM ga kirish uchun LOGIN bo&apos;lib xizmat qiladi.
                  </p>
                </div>

                {/* Password field with Generator and Eye toggle */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[hsl(var(--foreground))]">
                      Kirish paroli *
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
                </div>

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Mutaxassisligi (Bio / Fan)
                  </label>
                  <input
                    type="text"
                    placeholder="Masalan: IELTS 8.5 instruktor, Web Dasturlash"
                    value={newSpecialty}
                    onChange={(e) => setNewSpecialty(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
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
