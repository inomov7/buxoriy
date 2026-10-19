"use client";

import { useState, useEffect } from "react";
import {
  X,
  ClipboardCheck,
  Check,
  UserCheck,
  UserX,
  Star,
  Loader2,
  Sparkles,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Save,
} from "lucide-react";

interface StudentAttendanceRecord {
  studentId: string;
  name: string;
  avatar?: string | null;
  status: "PRESENT" | "ABSENT" | "LATE";
  grade: number; // 1 to 5
  note?: string;
}

interface LiveAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomName: string;
  onSuccess?: () => void;
}

const GRADE_LABELS: Record<number, { label: string; color: string; desc: string }> = {
  1: { label: "1 ball", color: "text-rose-500", desc: "Qoniqarsiz" },
  2: { label: "2 ball", color: "text-orange-500", desc: "Yetarli emas" },
  3: { label: "3 ball", color: "text-amber-500", desc: "Qoniqarli" },
  4: { label: "4 ball", color: "text-blue-500", desc: "Yaxshi" },
  5: { label: "5 ball", color: "text-emerald-500", desc: "A'lo darajada" },
};

export function LiveAttendanceModal({
  isOpen,
  onClose,
  roomName,
  onSuccess,
}: LiveAttendanceModalProps) {
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [groupInfo, setGroupInfo] = useState<{
    groupId: string;
    groupName: string;
    courseName: string;
    lessonTopic: string;
  } | null>(null);

  const [records, setRecords] = useState<StudentAttendanceRecord[]>([]);

  // Fetch students and current attendance/grade state
  const fetchData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/v1/teacher/live/attendance?room=${encodeURIComponent(roomName)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Guruh o'quvchilarini yuklab bo'lmadi");
      }

      setGroupInfo({
        groupId: data.groupId,
        groupName: data.groupName,
        courseName: data.courseName,
        lessonTopic: data.lessonTopic,
      });

      setRecords(
        data.students.map((s: any) => ({
          studentId: s.studentId,
          name: s.name,
          avatar: s.avatar,
          status: s.status || "PRESENT",
          grade: s.grade || 5,
          note: s.note || "",
        }))
      );
    } catch (err: any) {
      console.error("Fetch live attendance error:", err);
      setErrorMsg(err.message || "Xatolik yuz berdi");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchData();
      setSuccessMsg(null);
    }
  }, [isOpen, roomName]);

  // Bulk actions
  const handleMarkAllPresent = () => {
    setRecords((prev) =>
      prev.map((r) => ({
        ...r,
        status: "PRESENT",
      }))
    );
  };

  const handleSetAllGrade5 = () => {
    setRecords((prev) =>
      prev.map((r) => ({
        ...r,
        grade: 5,
      }))
    );
  };

  // Student specific handlers
  const handleToggleStatus = (studentId: string, status: "PRESENT" | "ABSENT") => {
    setRecords((prev) =>
      prev.map((r) =>
        r.studentId === studentId
          ? {
              ...r,
              status,
              // default to 5 if switching back to present
              grade: status === "PRESENT" && (!r.grade || r.grade < 1) ? 5 : r.grade,
            }
          : r
      )
    );
  };

  const handleSetGrade = (studentId: string, grade: number) => {
    setRecords((prev) =>
      prev.map((r) =>
        r.studentId === studentId
          ? {
              ...r,
              grade,
              status: "PRESENT", // grading implies present
            }
          : r
      )
    );
  };

  const handleNoteChange = (studentId: string, note: string) => {
    setRecords((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, note } : r))
    );
  };

  // Save to database
  const handleSave = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/v1/teacher/live/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room: roomName,
          groupId: groupInfo?.groupId,
          lessonTopic: groupInfo?.lessonTopic,
          records,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Saqlashda xatolik yuz berdi");
      }

      setSuccessMsg("Davomat va 5 ballik baholar muvaffaqiyatli saqlandi! ✓");
      if (onSuccess) onSuccess();

      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      console.error("Save live attendance error:", err);
      setErrorMsg(err.message || "Saqlashda xatolik yuz berdi");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const presentCount = records.filter((r) => r.status === "PRESENT").length;
  const absentCount = records.filter((r) => r.status === "ABSENT").length;
  const totalCount = records.length;
  const averageGrade =
    presentCount > 0
      ? (
          records
            .filter((r) => r.status === "PRESENT")
            .reduce((sum, r) => sum + r.grade, 0) / presentCount
        ).toFixed(1)
      : "0";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-scale-up">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
                <span>Jonli Dars Davomati & Baholash</span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-bold">
                  5 ballik tizim
                </span>
              </h3>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                Guruh: <strong className="text-[hsl(var(--foreground))]">{groupInfo?.groupName || roomName}</strong>
                {groupInfo?.courseName && ` • ${groupInfo.courseName}`}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stats and Quick Bulk Actions */}
        <div className="px-5 py-3 bg-[hsl(var(--muted))]/15 border-b border-[hsl(var(--border))] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-xs">
            <span className="text-[hsl(var(--muted-foreground))]">
              Jami: <strong className="text-[hsl(var(--foreground))]">{totalCount}</strong>
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
              <UserCheck className="w-3.5 h-3.5" />
              Kelgan: {presentCount}
            </span>
            <span className="text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
              <UserX className="w-3.5 h-3.5" />
              Kelmagan: {absentCount}
            </span>
            {presentCount > 0 && (
              <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                O&apos;rtacha: {averageGrade}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleMarkAllPresent}
              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Check className="w-3 h-3" />
              <span>Hammasi keldi</span>
            </button>

            <button
              type="button"
              onClick={handleSetAllGrade5}
              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              <span>Barchasiga 5★</span>
            </button>
          </div>
        </div>

        {/* Message alerts */}
        {successMsg && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 animate-fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2 animate-fade-in">
            <AlertCircle className="w-4 h-4 text-rose-500" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Student List Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 space-y-3 text-[hsl(var(--muted-foreground))]">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-xs">Guruh o&apos;quvchilari yuklanmoqda...</p>
            </div>
          ) : records.length === 0 ? (
            <div className="text-center py-12 text-sm text-[hsl(var(--muted-foreground))]">
              Ushbu guruhda faol o&apos;quvchilar topilmadi
            </div>
          ) : (
            records.map((rec, idx) => {
              const isPresent = rec.status === "PRESENT";
              const gradeInfo = GRADE_LABELS[rec.grade] || GRADE_LABELS[5];

              return (
                <div
                  key={rec.studentId}
                  className={`p-3.5 rounded-2xl border transition-all space-y-3 ${
                    isPresent
                      ? "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/20 dark:bg-emerald-950/15"
                      : "border-rose-200 dark:border-rose-900/40 bg-rose-50/15 dark:bg-rose-950/10 opacity-75"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Student Name */}
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-[hsl(var(--muted))] text-[hsl(var(--foreground))] flex items-center justify-center text-xs font-bold shrink-0">
                        {idx + 1}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-[hsl(var(--foreground))]">
                          {rec.name}
                        </h4>
                        <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                          {isPresent ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              Darsda ishtirok etmoqda • Bilim darajasi: {gradeInfo.label} ({gradeInfo.desc})
                            </span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              Darsda yo&apos;q (Kelmadi)
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Attendance Toggle: Keldi / Kelmadi */}
                    <div className="flex items-center gap-1.5 shrink-0 bg-[hsl(var(--background))] p-1 rounded-xl border border-[hsl(var(--border))]">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(rec.studentId, "PRESENT")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          isPresent
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "text-[hsl(var(--muted-foreground))] hover:text-emerald-600"
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Keldi</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleStatus(rec.studentId, "ABSENT")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          !isPresent
                            ? "bg-rose-600 text-white shadow-xs"
                            : "text-[hsl(var(--muted-foreground))] hover:text-rose-600"
                        }`}
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Kelmadi</span>
                      </button>
                    </div>
                  </div>

                  {/* 5-ball scale rating (Only visible & active when Keldi) */}
                  {isPresent && (
                    <div className="pt-2 border-t border-[hsl(var(--border))]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-[hsl(var(--muted-foreground))] mr-1">
                          Bilim darajasi:
                        </span>

                        {[1, 2, 3, 4, 5].map((starValue) => {
                          const isSelected = rec.grade === starValue;
                          const isFilled = rec.grade >= starValue;

                          return (
                            <button
                              key={starValue}
                              type="button"
                              onClick={() => handleSetGrade(rec.studentId, starValue)}
                              title={`${starValue} ball - ${GRADE_LABELS[starValue].desc}`}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                                isSelected
                                  ? "bg-amber-500 text-white shadow-sm scale-105"
                                  : isFilled
                                  ? "bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 hover:bg-amber-200"
                                  : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:bg-amber-50 dark:hover:bg-amber-950/30"
                              }`}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isFilled ? "fill-current text-current" : ""
                                }`}
                              />
                              <span>{starValue}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Optional Note */}
                      <input
                        type="text"
                        value={rec.note || ""}
                        onChange={(e) => handleNoteChange(rec.studentId, e.target.value)}
                        placeholder="Qisqa izoh (ixtiyoriy)..."
                        className="h-8 px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-1 focus:ring-primary w-full sm:w-56"
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-[hsl(var(--muted-foreground))] transition-colors cursor-pointer"
          >
            Yopish
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || loading || records.length === 0}
            className="px-6 py-2.5 rounded-xl gradient-primary text-white text-xs font-bold flex items-center gap-2 shadow-md shadow-blue-500/20 hover:opacity-95 active:scale-[0.98] disabled:opacity-50 transition-all cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Davomat va Baholarni Saqlash</span>
          </button>
        </div>
      </div>
    </div>
  );
}
