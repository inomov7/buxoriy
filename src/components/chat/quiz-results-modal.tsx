"use client";

import { useState, useEffect } from "react";
import { 
  X, 
  Loader2, 
  CheckCircle2, 
  Clock, 
  HelpCircle, 
  Users, 
  ChevronRight, 
  ArrowLeft,
  Award,
  BarChart3,
  FileQuestion,
  ListOrdered
} from "lucide-react";

interface StudentAnswer {
  questionId: string;
  question: string;
  options: string[];
  correctIndex: number;
  selectedOption: number;
  isCorrect: boolean;
}

interface StudentSubmission {
  studentId: string;
  name: string;
  avatar: string | null;
  status: "SUBMITTED" | "PENDING";
  submittedAt: string | null;
  score: number;
  maxScore: number;
  percent: number;
  content: string | null;
  answers: StudentAnswer[];
  feedback: string | null;
}

interface QuizResultsData {
  homework: {
    id: string;
    title: string;
    groupName: string;
    groupId: string;
    description: string;
    deadline: string;
    isQuiz: boolean;
    totalQuestions: number;
    quizQuestions: Array<{
      id: string;
      question: string;
      options: string[];
      correctIndex: number;
    }>;
  };
  stats: {
    totalStudents: number;
    submittedCount: number;
    pendingCount: number;
    submissionRate: string;
    averageScore: string;
  };
  students: StudentSubmission[];
}

interface QuizResultsModalProps {
  isOpen: boolean;
  onClose: () => void;
  homeworkId: string | null;
  title?: string;
}

export function QuizResultsModal({
  isOpen,
  onClose,
  homeworkId,
  title,
}: QuizResultsModalProps) {
  const [data, setData] = useState<QuizResultsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentSubmission | null>(null);
  const [activeTab, setActiveTab] = useState<"students" | "questions">("students");

  useEffect(() => {
    if (!isOpen || !homeworkId) {
      setData(null);
      setSelectedStudent(null);
      return;
    }

    setLoading(true);
    fetch(`/api/v1/teacher/homework/${homeworkId}/submissions`)
      .then((res) => (res.ok ? res.json() : null))
      .then((resData) => {
        setData(resData);
      })
      .catch((err) => console.error("Error fetching quiz results:", err))
      .finally(() => setLoading(false));
  }, [isOpen, homeworkId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="w-full max-w-4xl max-h-[90vh] bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-5 border-b border-[hsl(var(--border))] flex items-center justify-between gap-4 bg-[hsl(var(--muted))]/30">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center gap-1">
                ⚡ Test Natijalari & Tahlili
              </span>
              <span className="text-xs text-[hsl(var(--muted-foreground))] truncate">
                {data?.homework.groupName}
              </span>
            </div>
            <h2 className="text-lg font-bold text-[hsl(var(--foreground))] truncate">
              {data?.homework.title || title || "Test tahlili"}
            </h2>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center p-16 space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              <p className="text-xs text-[hsl(var(--muted-foreground))] font-medium">Natijalar yuklanmoqda...</p>
            </div>
          ) : !data ? (
            <div className="p-12 text-center text-sm text-[hsl(var(--muted-foreground))]">
              Ma&apos;lumot topilmadi
            </div>
          ) : selectedStudent ? (
            /* Student's Question-by-Question Answer Inspector */
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  onClick={() => setSelectedStudent(null)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-[hsl(var(--foreground))] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Barcha o&apos;quvchilarga qaytish</span>
                </button>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs font-bold text-[hsl(var(--foreground))]">{selectedStudent.name}</div>
                    <div className="text-[11px] text-[hsl(var(--muted-foreground))]">
                      Ball: <span className="font-bold text-blue-600">{selectedStudent.score}/{selectedStudent.maxScore}</span> ({selectedStudent.percent}%)
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    selectedStudent.percent >= 60
                      ? "bg-emerald-500/10 text-emerald-600"
                      : "bg-rose-500/10 text-rose-600"
                  }`}>
                    {selectedStudent.percent}%
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                {selectedStudent.answers.length === 0 ? (
                  <p className="text-xs text-center text-[hsl(var(--muted-foreground))] p-8">
                    Bu o&apos;quvchining batafsil javoblari mavjud emas
                  </p>
                ) : (
                  selectedStudent.answers.map((ans, idx) => (
                    <div
                      key={ans.questionId || idx}
                      className={`p-4 rounded-xl border transition-all ${
                        ans.isCorrect
                          ? "border-emerald-500/30 bg-emerald-500/5"
                          : "border-rose-500/30 bg-rose-500/5"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-[hsl(var(--muted))] text-xs font-bold flex items-center justify-center text-[hsl(var(--foreground))]">
                            {idx + 1}
                          </span>
                          <h4 className="font-semibold text-xs sm:text-sm text-[hsl(var(--foreground))]">
                            {ans.question}
                          </h4>
                        </div>

                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          ans.isCorrect
                            ? "bg-emerald-500 text-white"
                            : "bg-rose-500 text-white"
                        }`}>
                          {ans.isCorrect ? "To'g'ri" : "Noto'g'ri"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 text-xs">
                        {ans.options.map((optText, optIdx) => {
                          const isStudentSelected = ans.selectedOption === optIdx;
                          const isTheCorrectOne = ans.correctIndex === optIdx;

                          let style = "border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--foreground))]";
                          if (isTheCorrectOne) {
                            style = "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300";
                          } else if (isStudentSelected && !ans.isCorrect) {
                            style = "border-rose-500 bg-rose-500/15 font-semibold text-rose-700 dark:text-rose-300 line-through";
                          }

                          const letters = ["A", "B", "C", "D", "E", "F"];

                          return (
                            <div
                              key={optIdx}
                              className={`p-2.5 rounded-lg border flex items-center justify-between ${style}`}
                            >
                              <span>
                                {letters[optIdx] || optIdx + 1}) {optText}
                              </span>

                              {isStudentSelected && isTheCorrectOne && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500 text-white">
                                  O&apos;quvchi tanlovi (To&apos;g&apos;ri)
                                </span>
                              )}
                              {isStudentSelected && !isTheCorrectOne && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500 text-white">
                                  O&apos;quvchi tanlovi (Xato)
                                </span>
                              )}
                              {!isStudentSelected && isTheCorrectOne && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-600">
                                  To&apos;g&apos;ri javob
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            /* Main Overview & Students Table */
            <div className="space-y-5">
              {/* KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30 text-center">
                  <div className="text-xs text-[hsl(var(--muted-foreground))] flex items-center justify-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    <span>Jami o&apos;quvchilar</span>
                  </div>
                  <div className="text-lg font-bold text-[hsl(var(--foreground))] mt-1">
                    {data.stats.totalStudents} nafar
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-center">
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Topshirganlar</span>
                  </div>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    {data.stats.submittedCount} ({data.stats.submissionRate})
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 text-center">
                  <div className="text-xs text-amber-600 dark:text-amber-400 flex items-center justify-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Topshirmaganlar</span>
                  </div>
                  <div className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-1">
                    {data.stats.pendingCount} nafar
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-blue-500/30 bg-blue-500/5 text-center">
                  <div className="text-xs text-blue-600 dark:text-blue-400 flex items-center justify-center gap-1">
                    <Award className="w-3.5 h-3.5" />
                    <span>O&apos;rtacha ko&apos;rsatkich</span>
                  </div>
                  <div className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-1">
                    {data.stats.averageScore}
                  </div>
                </div>
              </div>

              {/* Tabs Switcher */}
              <div className="flex items-center gap-2 border-b border-[hsl(var(--border))] pb-2">
                <button
                  onClick={() => setActiveTab("students")}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    activeTab === "students"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>O&apos;quvchilar natijalari ({data.students.length})</span>
                </button>

                <button
                  onClick={() => setActiveTab("questions")}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                    activeTab === "questions"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"
                  }`}
                >
                  <FileQuestion className="w-3.5 h-3.5" />
                  <span>Savollar va To&apos;g&apos;ri javoblar ({data.homework.quizQuestions.length})</span>
                </button>
              </div>

              {activeTab === "students" ? (
                /* Students Progress Table */
                <div className="rounded-xl border border-[hsl(var(--border))] overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[hsl(var(--muted))]/70 uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))] font-semibold">
                      <tr>
                        <th className="px-4 py-3">№</th>
                        <th className="px-4 py-3">O&apos;quvchi ismi</th>
                        <th className="px-4 py-3 text-center">Holati</th>
                        <th className="px-4 py-3 text-center">Natijasi</th>
                        <th className="px-4 py-3 text-center">Aniqlik</th>
                        <th className="px-4 py-3 text-right">Tahlil</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border))]">
                      {data.students.map((student, idx) => {
                        const isSubmitted = student.status === "SUBMITTED";
                        return (
                          <tr key={student.studentId} className="hover:bg-[hsl(var(--muted))]/20 transition-colors">
                            <td className="px-4 py-3 font-mono text-[hsl(var(--muted-foreground))] font-bold">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3 font-semibold text-[hsl(var(--foreground))]">
                              {student.name}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {isSubmitted ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[10px] bg-emerald-500/10 text-emerald-600">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Topshirdi
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[10px] bg-amber-500/10 text-amber-600">
                                  <Clock className="w-3 h-3" />
                                  Kutilmoqda
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center font-bold">
                              {isSubmitted ? (
                                <span className="text-blue-600 dark:text-blue-400">
                                  {student.score} / {student.maxScore}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {isSubmitted ? (
                                <span className={`font-bold px-2 py-0.5 rounded-md text-[11px] ${
                                  student.percent >= 80
                                    ? "bg-emerald-500/15 text-emerald-600"
                                    : student.percent >= 50
                                    ? "bg-amber-500/15 text-amber-600"
                                    : "bg-rose-500/15 text-rose-600"
                                }`}>
                                  {student.percent}%
                                </span>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isSubmitted && student.answers.length > 0 ? (
                                <button
                                  onClick={() => setSelectedStudent(student)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 font-semibold text-[11px] transition-colors cursor-pointer"
                                >
                                  <span>Javoblar</span>
                                  <ChevronRight className="w-3 h-3" />
                                </button>
                              ) : (
                                <span className="text-muted-foreground text-[10px] italic">Mavjud emas</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* Quiz Questions and Correct Answers List */
                <div className="space-y-3">
                  {data.homework.quizQuestions.map((q, qIdx) => (
                    <div key={q.id || qIdx} className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-blue-500/10 text-blue-600 font-bold text-xs flex items-center justify-center">
                          {qIdx + 1}
                        </span>
                        <h4 className="font-semibold text-xs sm:text-sm text-[hsl(var(--foreground))]">
                          {q.question}
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2 text-xs">
                        {q.options.map((opt, optIdx) => {
                          const isCorrect = q.correctIndex === optIdx;
                          const letters = ["A", "B", "C", "D", "E", "F"];
                          return (
                            <div
                              key={optIdx}
                              className={`p-2 rounded-lg border flex items-center justify-between ${
                                isCorrect
                                  ? "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300"
                                  : "border-[hsl(var(--border))] bg-[hsl(var(--muted))]/20 text-[hsl(var(--muted-foreground))]"
                              }`}
                            >
                              <span>
                                {letters[optIdx] || optIdx + 1}) {opt}
                              </span>
                              {isCorrect && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500 text-white">
                                  To&apos;g&apos;ri javob
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-[hsl(var(--border))] bg-[hsl(var(--muted))]/20 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-[hsl(var(--foreground))] transition-colors"
          >
            Yopish
          </button>
        </div>
      </div>
    </div>
  );
}
