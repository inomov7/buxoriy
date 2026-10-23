"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { 
  Layers, 
  Search, 
  Plus, 
  Clock, 
  Calendar, 
  Users, 
  GraduationCap, 
  DoorOpen,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UserPlus,
  Trash2,
  Phone,
  User,
  X,
  BookOpen,
  Lock,
  Key,
  Eye,
  EyeOff,
  Copy,
  Check,
  Send,
  Sparkles,
  ShieldCheck,
  MessageSquare,
  Video,
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { useToast } from "@/components/shared/toast";
import { sendCredentialsSms, smsButtonLabel, type SmsUiStatus } from "@/lib/credentials-sms";
import { generatePasswords } from "@/lib/passwords";

interface GroupData {
  id: string;
  name: string;
  course: string;
  teacher: string;
  room: string;
  days: string;
  time: string;
  studentsCount: number;
  maxCapacity: number;
  status: "ACTIVE" | "RECRUITING" | "COMPLETED";
  startDate: string;
}

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Add form state
  const [newGroupName, setNewGroupName] = useState("");
  const [newCourse, setNewCourse] = useState("Ingliz tili - IELTS");
  const [newTeacher, setNewTeacher] = useState("Sherzod Normatov");
  const [newDays, setNewDays] = useState("Dush / Chor / Juma");
  const [newTime, setNewTime] = useState("09:00 - 10:30");
  const [newRoom, setNewRoom] = useState("Xona 201");
  const [newCapacity, setNewCapacity] = useState("15");
  const [newBranch, setNewBranch] = useState("");
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/v1/owner/branches")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setBranches(Array.isArray(d) ? d.filter((b: { isActive: boolean }) => b.isActive) : []))
      .catch(() => {});
  }, []);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const toast = useToast();
  const [studentToRemove, setStudentToRemove] = useState<{ id: string; name: string } | null>(null);
  const [isRemovingStudent, setIsRemovingStudent] = useState(false);

  // Student management modal state
  const [viewStudentsGroup, setViewStudentsGroup] = useState<GroupData | null>(null);
  const [groupStudents, setGroupStudents] = useState<any[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Standard passwords list for quick selection

  const [addStudentGroup, setAddStudentGroup] = useState<GroupData | null>(null);
  const [studentPhone, setStudentPhone] = useState("");
  const [studentFirstName, setStudentFirstName] = useState("");
  const [studentLastName, setStudentLastName] = useState("");
  const [studentPassword, setStudentPassword] = useState("");
  const [STANDARD_PASSWORDS, setPasswordSuggestions] = useState<string[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [smsStatus, setSmsStatus] = useState<SmsUiStatus>("idle");
  const [createdStudentResult, setCreatedStudentResult] = useState<{
    login: string;
    password: string;
    name: string;
    isNewUser: boolean;
    groupName: string;
  } | null>(null);
  const [isAddingStudent, setIsAddingStudent] = useState(false);
  const [studentMsg, setStudentMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchGroups = () => {
    setLoading(true);
    fetch("/api/v1/owner/groups")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setGroups(
            data.map((g: any) => ({
              id: g.id,
              name: g.name,
              course: g.courseName || g.course || "Umumiy kurs",
              teacher: g.teacherName || g.teacher || "O'qituvchi",
              room: g.room || "101-xona",
              days: g.scheduleDays || g.days || "Dush / Chor / Juma",
              time: g.scheduleTime || g.time || "18:00 - 19:30",
              studentsCount: g.studentsCount ?? 0,
              maxCapacity: g.maxStudents ?? g.maxCapacity ?? 20,
              status: g.status || "ACTIVE",
              startDate: g.startDate || "Bugun",
            }))
          );
        }
      })
      .catch((err) => console.error("Fetch groups error:", err))
      .finally(() => setLoading(false));
  };

  const [activeLiveRooms, setActiveLiveRooms] = useState<string[]>([]);

  useEffect(() => {
    fetchGroups();

    const fetchLiveRooms = () => {
      fetch("/api/v1/livekit/room-status")
        .then((res) => res.json())
        .then((data) => {
          if (data?.activeRooms && Array.isArray(data.activeRooms)) {
            setActiveLiveRooms(data.activeRooms.map((r: any) => r.room || r.groupName));
          } else {
            setActiveLiveRooms([]);
          }
        })
        .catch(() => {});
    };

    fetchLiveRooms();
    const interval = setInterval(fetchLiveRooms, 4000);
    return () => clearInterval(interval);
  }, []);

  const filteredGroups = groups.filter((g) => {
    const matchesSearch =
      g.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      g.course.toLowerCase().includes(searchQuery.toLowerCase()) ||
      g.teacher.toLowerCase().includes(searchQuery.toLowerCase());

    if (statusFilter === "ALL") return matchesSearch;
    return matchesSearch && g.status === statusFilter;
  });

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName) return;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/owner/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newGroupName,
          room: newRoom,
          maxStudents: Number(newCapacity) || 16,
          branchId: newBranch || undefined,
        }),
      });

      if (res.ok) {
        fetchGroups();
        setNewGroupName("");
        setIsAddModalOpen(false);
        toast.success("Guruh muvaffaqiyatli ochildi");
      } else {
        const data = await res.json();
        toast.error(data.error || "Guruh ochishda xatolik");
      }
    } catch (err) {
      console.error(err);
      toast.error("Xatolik yuz berdi");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openViewStudents = async (group: GroupData) => {
    setViewStudentsGroup(group);
    setLoadingStudents(true);
    try {
      const res = await fetch(`/api/v1/owner/groups/${group.id}/students`);
      if (res.ok) {
        const data = await res.json();
        setGroupStudents(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStudents(false);
    }
  };

  const openAddStudent = (group: GroupData) => {
    setAddStudentGroup(group);
    setStudentPhone("");
    setStudentFirstName("");
    setStudentLastName("");
    {
      const fresh = generatePasswords(4);
      setPasswordSuggestions(fresh);
      setStudentPassword(fresh[0]);
    }
    setShowPassword(false);
    setStudentMsg(null);
    setCreatedStudentResult(null);
    setSmsStatus("idle");
    setCopiedField(null);
  };

  const generateRandomPassword = () => {
    const fresh = generatePasswords(4);
                          setPasswordSuggestions(fresh);
                          const randomPw = fresh[0];
    setStudentPassword(randomPw);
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
    if (!addStudentGroup || !studentPhone.trim()) return;

    setIsAddingStudent(true);
    setStudentMsg(null);

    try {
      const res = await fetch(`/api/v1/owner/groups/${addStudentGroup.id}/students`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: studentPhone.trim(),
          login: studentPhone.trim(),
          firstName: studentFirstName.trim() || undefined,
          lastName: studentLastName.trim() || undefined,
          password: studentPassword.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setCreatedStudentResult({
          login: data.login || studentPhone.trim(),
          password: data.password || studentPassword.trim(),
          name: data.studentName || `${studentFirstName} ${studentLastName}`.trim() || "O'quvchi",
          isNewUser: data.isNewUser ?? true,
          groupName: addStudentGroup.name,
        });

        setStudentMsg({
          type: "success",
          text: `O'quvchi (${data.studentName || studentPhone}) muvaffaqiyatli ${addStudentGroup.name} guruhiga biriktirildi!`,
        });

        fetchGroups();
        if (viewStudentsGroup && viewStudentsGroup.id === addStudentGroup.id) {
          openViewStudents(viewStudentsGroup);
        }
      } else {
        setStudentMsg({ type: "error", text: data.error || "Qo'shishda xatolik yuz berdi" });
      }
    } catch (err: any) {
      setStudentMsg({ type: "error", text: err.message || "Xatolik yuz berdi" });
    } finally {
      setIsAddingStudent(false);
    }
  };

  const handleRequestRemoveStudent = (student: { id: string; name: string }) => {
    setStudentToRemove(student);
  };

  const handleConfirmRemoveStudent = async () => {
    if (!viewStudentsGroup || !studentToRemove) return;
    setIsRemovingStudent(true);

    try {
      const res = await fetch(`/api/v1/owner/groups/${viewStudentsGroup.id}/students`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: studentToRemove.id }),
      });

      if (res.ok) {
        setGroupStudents((prev) => prev.filter((s) => s.id !== studentToRemove.id));
        fetchGroups();
        toast.success("O'quvchi guruhdan chiqarildi");
      } else {
        const data = await res.json();
        toast.error(data.error || "Chiqarishda xatolik");
      }
    } catch (err) {
      console.error(err);
      toast.error("Xatolik yuz berdi");
    } finally {
      setIsRemovingStudent(false);
      setStudentToRemove(null);
    }
  };

  const totalCapacity = groups.reduce((sum, g) => sum + g.maxCapacity, 0);
  const totalEnrolled = groups.reduce((sum, g) => sum + g.studentsCount, 0);
  const occupancyRate = ((totalEnrolled / totalCapacity) * 100).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Guruhlar Boshqaruvi
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Dars jadvallari, o&apos;quv xonalari, to&apos;liqlik foizi va qabul holati
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          Yangi guruh ochish
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Jami guruhlar"
          value={groups.length.toString()}
          icon={Layers}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="Xonalar to'liqligi"
          value={`${occupancyRate}%`}
          change={5.2}
          changeLabel="o'tgan oydan yuqori"
          icon={Users}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
        <StatCard
          title="Qabul ochilgan"
          value={groups.filter((g) => g.status === "RECRUITING").length.toString()}
          icon={Calendar}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="Jami band joylar"
          value={`${totalEnrolled} / ${totalCapacity}`}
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
            placeholder="Guruh kodi, kurs yoki o'qituvchi bo'yicha qidirish..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: "ALL", label: "Barchasi" },
            { id: "ACTIVE", label: "Faol guruhlar" },
            { id: "RECRUITING", label: "Qabul ketmoqda" },
            { id: "COMPLETED", label: "Tugallangan" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                statusFilter === tab.id
                  ? "bg-[hsl(var(--primary))] text-white shadow-sm"
                  : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Groups Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredGroups.map((group) => {
          const fillPercent = Math.round((group.studentsCount / group.maxCapacity) * 100);
          const isGroupLive = activeLiveRooms.includes(group.name);
          return (
            <div
              key={group.id}
              className={`rounded-2xl border bg-[hsl(var(--card))] p-6 shadow-sm hover:shadow-md transition-all space-y-4 ${
                isGroupLive ? "border-rose-500/40 ring-1 ring-rose-500/30" : "border-[hsl(var(--border))]"
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] font-bold text-[hsl(var(--foreground))]">
                    {group.name}
                  </span>
                  <h3 className="font-bold text-base text-[hsl(var(--foreground))] mt-2">
                    {group.course}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  {isGroupLive && (
                    <span className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-bold bg-rose-500 text-white animate-pulse shadow-sm shadow-rose-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                      Jonli efir
                    </span>
                  )}
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                      group.status === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                        : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
                    }`}
                  >
                    {group.status === "ACTIVE" ? "Faol" : "Qabul ochiq"}
                  </span>
                </div>
              </div>

              {/* Progress bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[hsl(var(--muted-foreground))]">O&apos;quvchilar:</span>
                  <span className="font-bold text-[hsl(var(--foreground))]">
                    {group.studentsCount} / {group.maxCapacity} ({fillPercent}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      fillPercent >= 90
                        ? "bg-red-500"
                        : fillPercent >= 70
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                    style={{ width: `${fillPercent}%` }}
                  />
                </div>
              </div>

              {/* Details */}
              <div className="space-y-2 pt-2 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--muted-foreground))]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5" />
                    O&apos;qituvchi:
                  </span>
                  <span className="font-medium text-[hsl(var(--foreground))]">{group.teacher}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    Kunlar:
                  </span>
                  <span className="font-medium text-[hsl(var(--foreground))]">{group.days}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Vaqti:
                  </span>
                  <span className="font-mono font-medium text-[hsl(var(--foreground))]">{group.time}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <DoorOpen className="w-3.5 h-3.5" />
                    Xona:
                  </span>
                  <span className="font-medium text-[hsl(var(--foreground))]">{group.room}</span>
                </div>
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openViewStudents(group)}
                    className="px-3 py-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-[hsl(var(--foreground))] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-blue-500" />
                    <span>O&apos;quvchilar ({group.studentsCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openAddStudent(group)}
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ O&apos;quvchi</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href={`/owner/chat-monitoring?groupId=${group.id}`}
                    className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Guruh chati</span>
                  </Link>

                  <Link
                    href={`/owner/live/${encodeURIComponent(group.name)}`}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm ${
                      isGroupLive
                        ? "bg-rose-600 hover:bg-rose-700 text-white animate-pulse"
                        : "border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                    }`}
                  >
                    <Video className={`w-3.5 h-3.5 ${isGroupLive ? "text-white" : "text-rose-500"}`} />
                    <span>{isGroupLive ? "🔴 Efirga kirish" : "Jonli efir"}</span>
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal - Add Group */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[hsl(var(--foreground))]">
                Yangi guruh ochish
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddGroup} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Guruh kodi / nomi
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masalan: ENG-IELTS-02"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Kurs
                </label>
                <select
                  value={newCourse}
                  onChange={(e) => setNewCourse(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  <option>Ingliz tili - IELTS</option>
                  <option>Ingliz tili - Boshlang&apos;ich</option>
                  <option>Matematika - Abituriyent</option>
                  <option>Web Dasturlash</option>
                  <option>Arab tili</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  O&apos;qituvchi
                </label>
                <select
                  value={newTeacher}
                  onChange={(e) => setNewTeacher(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  <option>Sherzod Normatov</option>
                  <option>Dilshod Akramov</option>
                  <option>Rustam Xamidov</option>
                  <option>Hikmatulloh Saidov</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Kunlar
                  </label>
                  <select
                    value={newDays}
                    onChange={(e) => setNewDays(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  >
                    <option>Dush / Chor / Juma</option>
                    <option>Sesh / Pay / Shan</option>
                    <option>Har kuni</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Vaqti
                  </label>
                  <input
                    type="text"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    placeholder="09:00 - 10:30"
                    className="w-full h-11 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Xona
                  </label>
                  <input
                    type="text"
                    value={newRoom}
                    onChange={(e) => setNewRoom(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Sig&apos;im (o&apos;quvchi)
                  </label>
                  <input
                    type="number"
                    value={newCapacity}
                    onChange={(e) => setNewCapacity(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>
              </div>

              {branches.length > 0 && (
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">Filial</label>
                  <select
                    value={newBranch}
                    onChange={(e) => setNewBranch(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  >
                    <option value="">Asosiy manzil</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-90"
                >
                  Guruhni ochish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal - View Group Students */}
      {viewStudentsGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[hsl(var(--border))]">
              <div>
                <h3 className="text-lg font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-blue-500" />
                  <span>{viewStudentsGroup.name} — O&apos;quvchilar ro&apos;yxati</span>
                </h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  {viewStudentsGroup.course} • {viewStudentsGroup.teacher}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const grp = viewStudentsGroup;
                    openAddStudent(grp);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>+ O&apos;quvchi qo&apos;shish</span>
                </button>
                <button
                  onClick={() => setViewStudentsGroup(null)}
                  className="p-1.5 rounded-lg text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {loadingStudents ? (
                <div className="py-12 text-center text-sm text-[hsl(var(--muted-foreground))] flex items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                  <span>O&apos;quvchilar yuklanmoqda...</span>
                </div>
              ) : groupStudents.length === 0 ? (
                <div className="py-12 text-center text-sm text-[hsl(var(--muted-foreground))] space-y-3">
                  <Users className="w-10 h-10 mx-auto text-[hsl(var(--muted-foreground))]/40" />
                  <p>Ushbu guruhda hali o&apos;quvchilar yo&apos;q</p>
                  <button
                    type="button"
                    onClick={() => {
                      const grp = viewStudentsGroup;
                      openAddStudent(grp);
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
                  >
                    + Birinchi o&apos;quvchini qo&apos;shish
                  </button>
                </div>
              ) : (
                groupStudents.map((st) => (
                  <div
                    key={st.groupStudentId || st.id}
                    className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] flex items-center justify-between gap-3 hover:border-blue-500/40 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-500/10 text-blue-600 font-bold flex items-center justify-center text-sm">
                        {st.fullName ? st.fullName.charAt(0) : "O"}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[hsl(var(--foreground))]">
                          {st.fullName}
                        </div>
                        <div className="text-xs text-[hsl(var(--muted-foreground))] flex items-center gap-2">
                          <span className="font-mono">{st.phone}</span>
                          <span>• Qo&apos;shilgan: {st.joinedAt}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right text-xs">
                        <div className="text-[hsl(var(--muted-foreground))]">Davomat: <span className="font-bold text-emerald-600">{st.attendanceRate}%</span></div>
                        <div className="text-[hsl(var(--muted-foreground))]">Bahosi: <span className="font-bold text-amber-600">{st.averageGrade || "-"}</span></div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRequestRemoveStudent({ id: st.id, name: st.fullName || st.name || "O'quvchi" })}
                        className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Guruhdan chiqarish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-[hsl(var(--border))] flex justify-end">
              <button
                type="button"
                onClick={() => setViewStudentsGroup(null)}
                className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Add Student to Group */}
      {addStudentGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-primary" />
                  <span>Guruhga o&apos;quvchi qo&apos;shish</span>
                </h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  {addStudentGroup.name} • <span className="font-semibold text-primary">{addStudentGroup.course}</span>
                </p>
              </div>
              <button
                onClick={() => {
                  setAddStudentGroup(null);
                  setStudentMsg(null);
                  setCreatedStudentResult(null);
                }}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] cursor-pointer p-1 rounded-lg hover:bg-[hsl(var(--muted))]"
              >
                ✕
              </button>
            </div>

            {studentMsg && (
              <div
                className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                  studentMsg.type === "success"
                    ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                    : "bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300"
                }`}
              >
                {studentMsg.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                )}
                <span>{studentMsg.text}</span>
              </div>
            )}

            {/* If Student Successfully Added: Display Login/Password Card with Copy & SMS */}
            {createdStudentResult ? (
              <div className="space-y-4 animate-fade-in">
                <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[hsl(var(--foreground))] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      <span>O&apos;quvchi hisob ma&apos;lumotlari:</span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      {createdStudentResult.isNewUser ? "Yangi o'quvchi" : "Mavjud hisob yangilandi"}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    {/* Login */}
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-[hsl(var(--background))] border border-[hsl(var(--border))]">
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-primary" />
                        <span className="text-[hsl(var(--muted-foreground))]">Login (Tel):</span>
                        <span className="font-mono font-bold text-[hsl(var(--foreground))]">
                          {createdStudentResult.login}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(createdStudentResult.login, "login")}
                        className="px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] hover:bg-[hsl(var(--muted))]/80 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        {copiedField === "login" ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            <span className="text-emerald-500">Nusxalandi</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Nusxalash</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Password */}
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-[hsl(var(--background))] border border-[hsl(var(--border))]">
                      <div className="flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="text-[hsl(var(--muted-foreground))]">Parol:</span>
                        <span className="font-mono font-bold text-[hsl(var(--foreground))]">
                          {createdStudentResult.password}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(createdStudentResult.password, "password")}
                        className="px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] hover:bg-[hsl(var(--muted))]/80 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        {copiedField === "password" ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            <span className="text-emerald-500">Nusxalandi</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Nusxalash</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-[hsl(var(--muted-foreground))] leading-relaxed">
                    💡 O&apos;quvchi mobil ilovaga ushbu login va parol orqali kirsa, <strong>{createdStudentResult.groupName}</strong> guruhi avtomatik ravishda uning shaxsiy kabinetida ochiladi.
                  </p>
                </div>

                {/* SMS Section */}
                <div className="p-3.5 rounded-2xl bg-[hsl(var(--muted))]/50 border border-[hsl(var(--border))] flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-semibold text-[hsl(var(--foreground))]">SMS xabarnoma</p>
                    <p className="text-[11px] text-[hsl(var(--muted-foreground))]">Login va parolni o&apos;quvchiga SMS orqali jo&apos;natish</p>
                  </div>

                  {smsStatus === "sent" ? (
                    <span className="px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5 animate-fade-in">
                      <Check className="w-3.5 h-3.5" />
                      SMS yuborildi ✓
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSendSms}
                      disabled={smsStatus === "sending"}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md shadow-blue-500/20 cursor-pointer disabled:opacity-50"
                    >
                      {smsStatus === "sending" ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Yuborilmoqda...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>{smsStatus === "idle" ? "SMS yuborish" : smsButtonLabel(smsStatus)}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                  <button
                    type="button"
                    onClick={() => {
                      setCreatedStudentResult(null);
                      setStudentPhone("");
                      setStudentFirstName("");
                      setStudentLastName("");
                      {
      const fresh = generatePasswords(4);
      setPasswordSuggestions(fresh);
      setStudentPassword(fresh[0]);
    }
                      setStudentMsg(null);
                    }}
                    className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer transition-colors"
                  >
                    + Yana o&apos;quvchi qo&apos;shish
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddStudentGroup(null);
                      setStudentMsg(null);
                      setCreatedStudentResult(null);
                    }}
                    className="px-4 py-2 rounded-xl gradient-primary text-white text-xs font-semibold hover:opacity-90 cursor-pointer transition-opacity shadow-sm"
                  >
                    Tayyor / Yopish
                  </button>
                </div>
              </div>
            ) : (
              /* Add Student Form with Login, Password, Name, and Quick Passwords */
              <form onSubmit={handleAddStudent} className="space-y-3.5">
                {/* Login (Phone) */}
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Login / Telefon raqam <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
                    <input
                      type="tel"
                      required
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      placeholder="+998 90 123 45 67"
                      className="w-full h-10 pl-9 pr-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none font-mono"
                    />
                  </div>
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-1">
                    Ushbu raqam o&apos;quvchining mobil ilovaga kirish logini bo&apos;ladi.
                  </p>
                </div>

                {/* Password field */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[hsl(var(--foreground))]">
                      Parol <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={generateRandomPassword}
                      className="text-[11px] text-primary hover:underline flex items-center gap-1 font-medium cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Tasodifiy parol</span>
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={studentPassword}
                      onChange={(e) => setStudentPassword(e.target.value)}
                      placeholder="Parol kiriting"
                      className="w-full h-10 pl-9 pr-10 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] cursor-pointer p-1"
                      title={showPassword ? "Parolni yashirish" : "Parolni ko'rsatish"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Quick Standard Password Presets */}
                  <div className="mt-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-[hsl(var(--muted-foreground))] block mb-1">
                      Tezkor standart parollar:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {STANDARD_PASSWORDS.map((pw) => (
                        <button
                          key={pw}
                          type="button"
                          onClick={() => setStudentPassword(pw)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all cursor-pointer ${
                            studentPassword === pw
                              ? "bg-primary text-white font-bold shadow-sm"
                              : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]/80 hover:text-[hsl(var(--foreground))]"
                          }`}
                        >
                          {pw}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* First and Last Name */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                      Ismi (ixtiyoriy)
                    </label>
                    <input
                      type="text"
                      value={studentFirstName}
                      onChange={(e) => setStudentFirstName(e.target.value)}
                      placeholder="Masalan: Sardor"
                      className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                      Familiyasi (ixtiyoriy)
                    </label>
                    <input
                      type="text"
                      value={studentLastName}
                      onChange={(e) => setStudentLastName(e.target.value)}
                      placeholder="Masalan: Aliyev"
                      className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                  <button
                    type="button"
                    onClick={() => {
                      setAddStudentGroup(null);
                      setStudentMsg(null);
                      setCreatedStudentResult(null);
                    }}
                    className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer transition-colors"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={isAddingStudent || !studentPhone.trim() || !studentPassword.trim()}
                    className="px-4 py-2 rounded-xl gradient-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 shadow-sm cursor-pointer transition-opacity"
                  >
                    {isAddingStudent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Guruhga biriktirish</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Remove Student Confirmation Modal */}
      <ConfirmModal
        isOpen={!!studentToRemove}
        onClose={() => setStudentToRemove(null)}
        onConfirm={handleConfirmRemoveStudent}
        title="O'quvchini guruhdan chiqarish"
        description={`${studentToRemove?.name || "O'quvchi"}ni ushbu guruhdan chiqarishni tasdiqlaysizmi?`}
        confirmText="Ha, guruhdan chiqarish"
        cancelText="Bekor qilish"
        variant="danger"
        isLoading={isRemovingStudent}
      />
    </div>
  );
}
