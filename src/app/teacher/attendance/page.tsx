"use client";

import { useState, useEffect } from "react";
import { CheckinButton } from "@/components/attendance/checkin-panel";
import { 
  ClipboardCheck, 
  Calendar, 
  Check, 
  X, 
  Clock, 
  AlertCircle, 
  Save, 
  Users, 
  CheckCircle2,
  Loader2
} from "lucide-react";
import { useToast } from "@/components/shared/toast";

interface StudentAttendance {
  id: string;
  name: string;
  status: "PRESENT" | "ABSENT" | "EXCUSED" | "LATE";
  grade?: number;
  note?: string;
}

export default function AttendancePage() {
  const toast = useToast();
  const [groups, setGroups] = useState<{ id: string; name: string; time?: string }[]>([]);
  const [selectedGroup, setSelectedGroup] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [students, setStudents] = useState<StudentAttendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetch("/api/v1/teacher/groups")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setGroups(data);
          setSelectedGroup(data[0].id);
        }
      })
      .catch((err) => console.error("Fetch teacher groups error:", err));

    fetch("/api/v1/teacher/students")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setStudents(
            data.map((s: any) => ({
              id: s.id,
              name: s.name,
              status: "PRESENT",
              grade: s.averageGrade || undefined,
            }))
          );
        }
      })
      .catch((err) => console.error("Fetch teacher students error:", err))
      .finally(() => setLoading(false));
  }, []);

  const handleStatusChange = (
    studentId: string,
    status: StudentAttendance["status"]
  ) => {
    setStudents(
      students.map((s) => (s.id === studentId ? { ...s, status } : s))
    );
    setIsSaved(false);
  };

  const handleGradeChange = (studentId: string, gradeStr: string) => {
    const grade = gradeStr === "" ? undefined : parseInt(gradeStr);
    setStudents(
      students.map((s) => (s.id === studentId ? { ...s, grade } : s))
    );
    setIsSaved(false);
  };

  const handleSave = async () => {
    if (students.length === 0) return;
    setIsSaving(true);
    try {
      const res = await fetch("/api/v1/teacher/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: selectedGroup,
          date: selectedDate,
          attendances: students.map((s) => ({
            studentId: s.id,
            status: s.status,
            note: s.note,
          })),
        }),
      });

      if (res.ok) {
        setIsSaved(true);
        toast.success("Davomat muvaffaqiyatli saqlandi");
        setTimeout(() => setIsSaved(false), 3000);
      } else {
        const data = await res.json();
        toast.error(data.error || "Davomatni saqlashda xatolik yuz berdi");
      }
    } catch (err) {
      console.error("Attendance save error:", err);
      toast.error("Server bilan bog'lanishda xatolik yuz berdi");
    } finally {
      setIsSaving(false);
    }
  };

  const presentCount = students.filter((s) => s.status === "PRESENT" || s.status === "LATE").length;
  const attendanceRate = students.length > 0 ? Math.round((presentCount / students.length) * 100) : 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Elektron Davomat Jurnali
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Dars davomati va uyga vazifa baholarini tezkor kiritish
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
        <CheckinButton groupId={selectedGroup} />
        <button
          onClick={handleSave}
          disabled={isSaving}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer w-fit disabled:opacity-60"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Saqlanmoqda...
            </>
          ) : isSaved ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              Saqlandi!
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              Davomatni saqlash
            </>
          )}
        </button>
        </div>
      </div>

      {/* Group & Date Selectors */}
      <div className="p-4 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="text-xs font-semibold text-[hsl(var(--muted-foreground))] block mb-1">
              Guruhni tanlang:
            </label>
            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-medium text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
            >
              {groups.length === 0 ? (
                <option value="">Guruhlar yuklanmoqda...</option>
              ) : (
                groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.time || "18:00 - 19:30"})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-[hsl(var(--muted-foreground))] block mb-1">
              Dars sanasi:
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-10 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-medium text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
            />
          </div>
        </div>

        {/* Quick stat */}
        <div className="flex items-center gap-4 text-xs font-medium px-4 py-2 rounded-xl bg-[hsl(var(--muted))]/60">
          <div>
            Jami: <b className="text-[hsl(var(--foreground))]">{students.length}</b>
          </div>
          <div>
            Qatnashdi: <b className="text-emerald-600">{presentCount}</b>
          </div>
          <div>
            Davomat: <b className="text-blue-600">{attendanceRate}%</b>
          </div>
        </div>
      </div>

      {/* Attendance Table */}
      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[hsl(var(--muted))]/60 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
              <tr>
                <th className="px-6 py-4 font-semibold">№</th>
                <th className="px-6 py-4 font-semibold">O&apos;quvchi ismi</th>
                <th className="px-6 py-4 font-semibold text-center">Davomat holati</th>
                <th className="px-6 py-4 font-semibold text-center">Uyga vazifa bali (1-100)</th>
                <th className="px-6 py-4 font-semibold">Qo&apos;shimcha izoh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {students.map((student, index) => (
                <tr key={student.id} className="hover:bg-[hsl(var(--muted))]/30 transition-colors">
                  <td className="px-6 py-4 text-xs font-bold text-[hsl(var(--muted-foreground))]">
                    {index + 1}
                  </td>
                  <td className="px-6 py-4 font-semibold text-[hsl(var(--foreground))]">
                    {student.name}
                  </td>

                  {/* Status buttons */}
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, "PRESENT")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          student.status === "PRESENT"
                            ? "bg-emerald-500 text-white shadow-sm"
                            : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                        }`}
                      >
                        ✓ Bor
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, "LATE")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          student.status === "LATE"
                            ? "bg-amber-500 text-white shadow-sm"
                            : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                        }`}
                      >
                        ⏱ Kechikdi
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, "EXCUSED")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          student.status === "EXCUSED"
                            ? "bg-blue-500 text-white shadow-sm"
                            : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                        }`}
                      >
                        Sababli
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStatusChange(student.id, "ABSENT")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          student.status === "ABSENT"
                            ? "bg-red-500 text-white shadow-sm"
                            : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                        }`}
                      >
                        ✕ Yo&apos;q
                      </button>
                    </div>
                  </td>

                  {/* Grade */}
                  <td className="px-6 py-4 text-center">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={student.grade ?? ""}
                      onChange={(e) => handleGradeChange(student.id, e.target.value)}
                      placeholder="Ball"
                      className="w-20 h-9 px-2 text-center rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] font-mono font-bold text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    />
                  </td>

                  {/* Note */}
                  <td className="px-6 py-4">
                    <input
                      type="text"
                      value={student.note || ""}
                      onChange={(e) => {
                        const note = e.target.value;
                        setStudents(
                          students.map((s) => (s.id === student.id ? { ...s, note } : s))
                        );
                        setIsSaved(false);
                      }}
                      placeholder="Izoh yozish..."
                      className="w-full h-9 px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    />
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
