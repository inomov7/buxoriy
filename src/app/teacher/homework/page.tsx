"use client";

import { useState, useEffect } from "react";
import { 
  FileText, 
  Plus, 
  Calendar, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  UploadCloud, 
  FileCheck, 
  RefreshCw, 
  Loader2,
  HelpCircle,
  Check,
  X,
  Trash2,
  Users,
  Award,
  ChevronRight,
  Sparkles,
  BarChart3,
  Eye,
  ArrowLeft
} from "lucide-react";

interface HomeworkTask {
  id: string;
  title: string;
  groupName: string;
  groupId: string;
  deadline: string;
  submittedCount: number;
  totalCount: number;
  description: string;
  status: "ACTIVE" | "EXPIRED";
  isQuiz?: boolean;
  questionsCount?: number;
  quizData?: any;
}

interface GroupOption {
  id: string;
  name: string;
}

interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
}

interface StudentSubmissionResult {
  studentId: string;
  name: string;
  avatar?: string | null;
  status: "SUBMITTED" | "PENDING";
  submittedAt: string | null;
  score: number;
  maxScore: number;
  percent: number;
  content: string | null;
  answers: Array<{
    questionId: string;
    question: string;
    options: string[];
    correctIndex: number;
    selectedOption: number | null;
    isCorrect: boolean;
  }>;
  feedback?: string | null;
  submissionId?: string;
  fileUrl?: string | null;
  graded?: boolean;
}

export default function HomeworkPage() {
  const [tasks, setTasks] = useState<HomeworkTask[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [taskType, setTaskType] = useState<"STANDARD" | "QUIZ">("STANDARD");
  const [title, setTitle] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [deadline, setDeadline] = useState("");
  const [description, setDescription] = useState("");
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([
    {
      id: "q_1",
      question: "",
      options: ["", "", "", ""],
      correctIndex: 0,
    },
  ]);

  // Results Modal State
  const [selectedTaskForResults, setSelectedTaskForResults] = useState<HomeworkTask | null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsData, setResultsData] = useState<{
    homework: any;
    stats: {
      totalStudents: number;
      submittedCount: number;
      pendingCount: number;
      submissionRate: string;
      averageScore: string;
    };
    students: StudentSubmissionResult[];
  } | null>(null);
  const [viewingStudentAnswers, setViewingStudentAnswers] = useState<StudentSubmissionResult | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [resHw, resGrp] = await Promise.all([
        fetch("/api/v1/teacher/homework"),
        fetch("/api/v1/teacher/groups"),
      ]);

      if (resHw.ok) {
        const data = await resHw.json();
        setTasks(data);
      }
      if (resGrp.ok) {
        const grpData = await resGrp.json();
        setGroups(grpData);
        if (grpData.length > 0 && !selectedGroupId) {
          setSelectedGroupId(grpData[0].id);
        }
      }
    } catch (e) {
      console.error("Homework fetch error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAddQuestion = () => {
    setQuizQuestions([
      ...quizQuestions,
      {
        id: `q_${Date.now()}`,
        question: "",
        options: ["", "", "", ""],
        correctIndex: 0,
      },
    ]);
  };

  const handleRemoveQuestion = (index: number) => {
    if (quizQuestions.length <= 1) return;
    setQuizQuestions(quizQuestions.filter((_, i) => i !== index));
  };

  const handleUpdateQuestionText = (index: number, text: string) => {
    const updated = [...quizQuestions];
    updated[index].question = text;
    setQuizQuestions(updated);
  };

  const handleUpdateOption = (qIndex: number, optIndex: number, text: string) => {
    const updated = [...quizQuestions];
    updated[qIndex].options[optIndex] = text;
    setQuizQuestions(updated);
  };

  const handleSetCorrectIndex = (qIndex: number, optIndex: number) => {
    const updated = [...quizQuestions];
    updated[qIndex].correctIndex = optIndex;
    setQuizQuestions(updated);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !selectedGroupId) return;

    if (taskType === "QUIZ") {
      const invalidQ = quizQuestions.find((q) => !q.question.trim());
      if (invalidQ) {
        alert("Barcha savollarning matnini to'ldiring!");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/teacher/homework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          groupId: selectedGroupId,
          deadline,
          description,
          type: taskType,
          quizQuestions: taskType === "QUIZ" ? quizQuestions : undefined,
        }),
      });

      if (res.ok) {
        const created = await res.json();
        setTasks([created, ...tasks]);
        setTitle("");
        setDescription("");
        setTaskType("STANDARD");
        setQuizQuestions([
          {
            id: `q_${Date.now()}`,
            question: "",
            options: ["", "", "", ""],
            correctIndex: 0,
          },
        ]);
        setIsModalOpen(false);
      }
    } catch (err) {
      console.error("Create homework error:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Yozma vazifani baholash (0–100) va izoh — o‘quvchiga bildirishnoma boradi
  const gradeWritten = async (student: StudentSubmissionResult) => {
    if (!selectedTaskForResults || !student.submissionId) return;
    const grade = prompt(`${student.name} — baho (0–100):`, student.graded ? String(student.percent) : "");
    if (grade === null || grade.trim() === "") return;
    const feedback = prompt("Izoh (ixtiyoriy):", student.feedback ?? "") ?? "";
    const res = await fetch(`/api/v1/teacher/homework/${selectedTaskForResults.id}/submissions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submissionId: student.submissionId, grade: Number(grade), feedback }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return alert(data.error || "Saqlab bo‘lmadi");
    openResultsModal(selectedTaskForResults);
  };

  const openResultsModal = async (task: HomeworkTask) => {
    setSelectedTaskForResults(task);
    setViewingStudentAnswers(null);
    setResultsLoading(true);
    try {
      const res = await fetch(`/api/v1/teacher/homework/${task.id}/submissions`);
      if (res.ok) {
        const data = await res.json();
        setResultsData(data);
      }
    } catch (err) {
      console.error("Fetch submissions error:", err);
    } finally {
      setResultsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Uyga Vazifalar & Testlar Tizimi
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Topshiriqlar va Quiz testlar berish, o&apos;quvchilar natijalarini to&apos;g&apos;ri javoblar kesimida tahlil qilish
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchData}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))] transition-all"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer w-fit"
          >
            <Plus className="w-4 h-4" />
            Yangi vazifa / Test berish
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-12 text-[hsl(var(--muted-foreground))]">
          <Loader2 className="w-8 h-8 animate-spin" />
        </div>
      ) : tasks.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
          <FileText className="w-12 h-12 mx-auto text-[hsl(var(--muted-foreground))] mb-3 opacity-50" />
          <h3 className="font-semibold text-[hsl(var(--foreground))]">Hozircha vazifalar mavjud emas</h3>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">Yangi vazifa yoki test yaratish uchun yuqoridagi tugmani bosing</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {tasks.map((task) => {
            const percent = Math.round((task.submittedCount / task.totalCount) * 100);
            return (
              <div
                key={task.id}
                className="p-6 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs px-2.5 py-0.5 rounded-lg bg-[hsl(var(--muted))] font-bold text-[hsl(var(--foreground))]">
                      {task.groupName}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {task.isQuiz && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          Test ({task.questionsCount || 0} savol)
                        </span>
                      )}
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                          task.status === "ACTIVE"
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {task.status === "ACTIVE" ? "Faol" : "Tugagan"}
                      </span>
                    </div>
                  </div>

                  <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
                    {task.title}
                  </h3>

                  <p className="text-xs text-[hsl(var(--muted-foreground))] line-clamp-2">
                    {task.description || (task.isQuiz ? "Test topshirig'i (Variantli savollar)" : "Topshiriq ko'rsatmasi yo'q")}
                  </p>
                </div>

                <div className="space-y-3 pt-2 border-t border-[hsl(var(--border))]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[hsl(var(--muted-foreground))]">Topshirildi:</span>
                      <span className="font-bold text-[hsl(var(--foreground))]">
                        {task.submittedCount} / {task.totalCount} ({percent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          percent === 100 ? "bg-emerald-500" : "bg-blue-500"
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[hsl(var(--muted-foreground))]">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Muddat:
                    </span>
                    <span className="font-medium text-[hsl(var(--foreground))]">{task.deadline}</span>
                  </div>

                  <button
                    onClick={() => openResultsModal(task)}
                    className="w-full mt-2 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[hsl(var(--border))] hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 text-xs font-bold text-[hsl(var(--foreground))] group transition-all cursor-pointer"
                  >
                    <BarChart3 className="w-4 h-4 text-blue-500 group-hover:scale-110 transition-transform" />
                    Natijalar & O&apos;quvchilar tahlili
                    <ChevronRight className="w-3.5 h-3.5 ml-auto text-[hsl(var(--muted-foreground))]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================= MODAL: ADD HOMEWORK / QUIZ ================= */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="w-full max-w-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <div>
                <h3 className="text-lg font-bold text-[hsl(var(--foreground))]">
                  Yangi topshiriq biriktirish
                </h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Oddiy uyga vazifa yoki avtomatik baholanuvchi Test/Quiz tuzing
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            {/* Type selector Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-[hsl(var(--muted))]">
              <button
                type="button"
                onClick={() => setTaskType("STANDARD")}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  taskType === "STANDARD"
                    ? "bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-sm"
                    : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                }`}
              >
                📄 Oddiy topshiriq (Matnli)
              </button>
              <button
                type="button"
                onClick={() => setTaskType("QUIZ")}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  taskType === "QUIZ"
                    ? "bg-[hsl(var(--card))] text-amber-600 dark:text-amber-400 shadow-sm"
                    : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                ⚡ Test / Quiz topshirig&apos;i
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Topshiriq mavzusi
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={taskType === "QUIZ" ? "Masalan: Present Simple Quiz Test" : "Masalan: Essay writing task 2"}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Guruh
                  </label>
                  <select
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Topshirish muddati (Deadline)
                  </label>
                  <input
                    type="datetime-local"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Qo&apos;shimcha tavsif / Izoh
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Masalan: Testni diqqat bilan yeching..."
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>
              </div>

              {/* ============ QUIZ QUESTIONS BUILDER ============ */}
              {taskType === "QUIZ" && (
                <div className="space-y-4 pt-2 border-t border-[hsl(var(--border))]">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-[hsl(var(--foreground))] flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4 text-amber-500" />
                        Test Savollari ({quizQuestions.length} ta savol)
                      </h4>
                      <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                        Har bir savol uchun variantlarni kiriting va to&apos;g&apos;ri javobni yashil doira orqali belgilang
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddQuestion}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 text-xs font-bold transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Savol qo&apos;shish
                    </button>
                  </div>

                  <div className="space-y-4 max-h-[380px] overflow-y-auto pr-1">
                    {quizQuestions.map((q, qIndex) => (
                      <div
                        key={q.id}
                        className="p-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-md">
                            {qIndex + 1}-savol
                          </span>

                          {quizQuestions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveQuestion(qIndex)}
                              className="text-rose-500 hover:text-rose-600 p-1 rounded-md"
                              title="Savolni o'chirish"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div>
                          <input
                            type="text"
                            required
                            placeholder={`${qIndex + 1}-savol matnini kiriting...`}
                            value={q.question}
                            onChange={(e) => handleUpdateQuestionText(qIndex, e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-xs font-medium text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {["A", "B", "C", "D"].map((letter, optIndex) => {
                            const isCorrect = q.correctIndex === optIndex;
                            return (
                              <div
                                key={optIndex}
                                className={`flex items-center gap-2 p-1.5 rounded-lg border transition-all ${
                                  isCorrect
                                    ? "border-emerald-500 bg-emerald-500/10 dark:bg-emerald-950/20"
                                    : "border-[hsl(var(--border))] bg-[hsl(var(--card))]"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSetCorrectIndex(qIndex, optIndex)}
                                  className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold transition-all cursor-pointer shrink-0 ${
                                    isCorrect
                                      ? "bg-emerald-500 text-white shadow-sm"
                                      : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
                                  }`}
                                  title="To'g'ri javob sifatida belgilash"
                                >
                                  {isCorrect ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : letter}
                                </button>

                                <input
                                  type="text"
                                  required
                                  placeholder={`${letter} varianti...`}
                                  value={q.options[optIndex] || ""}
                                  onChange={(e) => handleUpdateOption(qIndex, optIndex, e.target.value)}
                                  className="w-full bg-transparent text-xs text-[hsl(var(--foreground))] outline-none"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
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
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Yuborilmoqda...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      {taskType === "QUIZ" ? "Testni e'lon qilish" : "Topshiriqni e'lon qilish"}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: SUBMISSION RESULTS & PROGRESS ================= */}
      {selectedTaskForResults && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="w-full max-w-4xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-6 my-8 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4 shrink-0">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-lg bg-[hsl(var(--muted))] font-bold text-[hsl(var(--foreground))]">
                    {selectedTaskForResults.groupName}
                  </span>
                  {selectedTaskForResults.isQuiz ? (
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                      ⚡ Test natijalari
                    </span>
                  ) : (
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-500/10 text-blue-600">
                      📄 Vazifa topshiriqlari
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-bold text-[hsl(var(--foreground))]">
                  {selectedTaskForResults.title}
                </h2>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Muddat: {selectedTaskForResults.deadline}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => openResultsModal(selectedTaskForResults)}
                  disabled={resultsLoading}
                  className="p-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                  title="Natijalarni yangilash"
                >
                  <RefreshCw className={`w-4 h-4 ${resultsLoading ? "animate-spin" : ""}`} />
                </button>
                <button
                  onClick={() => {
                    setSelectedTaskForResults(null);
                    setViewingStudentAnswers(null);
                  }}
                  className="p-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                >
                  ✕
                </button>
              </div>
            </div>

            {resultsLoading ? (
              <div className="flex flex-col items-center justify-center p-16 space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
                <p className="text-xs text-[hsl(var(--muted-foreground))]">Natijalar tahlil qilinmoqda...</p>
              </div>
            ) : viewingStudentAnswers ? (
              /* ================= DETAILED STUDENT ANSWERS VIEW ================= */
              <div className="space-y-4 overflow-y-auto flex-1 pr-1">
                <div className="flex items-center justify-between bg-[hsl(var(--muted))]/50 p-4 rounded-xl border border-[hsl(var(--border))]">
                  <div>
                    <button
                      onClick={() => setViewingStudentAnswers(null)}
                      className="text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1 hover:underline mb-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      O&apos;quvchilar ro&apos;yxatiga qaytish
                    </button>
                    <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
                      {viewingStudentAnswers.name} — Test Javoblari
                    </h3>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      Topshirilgan vaqt: {viewingStudentAnswers.submittedAt || "Noma'lum"}
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                      {viewingStudentAnswers.score} / {viewingStudentAnswers.maxScore} ta to&apos;g&apos;ri
                    </div>
                    <div className="text-xs font-semibold text-[hsl(var(--muted-foreground))]">
                      Umumiy aniqlik: {viewingStudentAnswers.percent}%
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {viewingStudentAnswers.answers.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[hsl(var(--muted-foreground))] bg-[hsl(var(--muted))]/30 rounded-xl">
                      Ushbu o&apos;quvchi uchun batafsil javoblar qayd etilmagan
                    </div>
                  ) : (
                    viewingStudentAnswers.answers.map((ans, idx) => {
                      return (
                        <div
                          key={idx}
                          className={`p-4 rounded-xl border ${
                            ans.isCorrect
                              ? "border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-950/20"
                              : "border-rose-500/40 bg-rose-500/5 dark:bg-rose-950/20"
                          } space-y-3`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                                  ans.isCorrect
                                    ? "bg-emerald-500 text-white"
                                    : "bg-rose-500 text-white"
                                }`}
                              >
                                {ans.isCorrect ? "✓" : "✕"}
                              </span>
                              <h4 className="text-sm font-bold text-[hsl(var(--foreground))]">
                                {idx + 1}-savol: {ans.question}
                              </h4>
                            </div>

                            <span
                              className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                                ans.isCorrect
                                  ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                                  : "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              {ans.isCorrect ? "To'g'ri yechilgan" : "Xato javob"}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {ans.options.map((optText, optIdx) => {
                              const isStudentSelected = ans.selectedOption === optIdx;
                              const isTheCorrectOne = ans.correctIndex === optIdx;

                              let cardStyle = "border-[hsl(var(--border))] bg-[hsl(var(--card))]";
                              if (isTheCorrectOne) {
                                cardStyle = "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300";
                              } else if (isStudentSelected && !ans.isCorrect) {
                                cardStyle = "border-rose-500 bg-rose-500/15 font-semibold text-rose-700 dark:text-rose-300 line-through";
                              }

                              return (
                                <div
                                  key={optIdx}
                                  className={`p-2.5 rounded-lg border flex items-center justify-between ${cardStyle}`}
                                >
                                  <span>
                                    {String.fromCharCode(65 + optIdx)}) {optText}
                                  </span>

                                  {isStudentSelected && isTheCorrectOne && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500 text-white">
                                      O&apos;quvchi tanlovi (To&apos;g&apos;ri)
                                    </span>
                                  )}

                                  {isStudentSelected && !isTheCorrectOne && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500 text-white">
                                      O&apos;quvchi tanlovi (Noto&apos;g&apos;ri)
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
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              /* ================= OVERALL STATS & STUDENTS TABLE ================= */
              <div className="space-y-6 overflow-y-auto flex-1 pr-1">
                {/* Stats Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30 text-center">
                    <div className="text-xs text-[hsl(var(--muted-foreground))]">Guruhdagi o&apos;quvchilar</div>
                    <div className="text-xl font-bold text-[hsl(var(--foreground))] mt-1">
                      {resultsData?.stats.totalStudents || 0} nafar
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-center">
                    <div className="text-xs text-emerald-600 dark:text-emerald-400">Yechganlar soni</div>
                    <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                      {resultsData?.stats.submittedCount || 0} nafar ({resultsData?.stats.submissionRate})
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/5 text-center">
                    <div className="text-xs text-amber-600 dark:text-amber-400">Hali yechmaganlar</div>
                    <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                      {resultsData?.stats.pendingCount || 0} nafar
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-blue-500/20 bg-blue-500/5 text-center">
                    <div className="text-xs text-blue-600 dark:text-blue-400">O&apos;rtacha o&apos;zlashtirish</div>
                    <div className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                      {resultsData?.stats.averageScore || "0%"}
                    </div>
                  </div>
                </div>

                {/* Students Progress Table */}
                <div className="rounded-xl border border-[hsl(var(--border))] overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[hsl(var(--muted))]/70 uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))] font-semibold">
                      <tr>
                        <th className="px-4 py-3">№</th>
                        <th className="px-4 py-3">O&apos;quvchi ismi</th>
                        <th className="px-4 py-3 text-center">Holati</th>
                        <th className="px-4 py-3">Natijasi (To&apos;g&apos;ri javoblar)</th>
                        <th className="px-4 py-3 text-center">Aniqlik</th>
                        <th className="px-4 py-3 text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border))]">
                      {resultsData?.students.map((student, idx) => {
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
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                  Yechilgan
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-medium text-[11px] bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
                                  <Clock className="w-3 h-3" />
                                  Kutilmoqda
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              {isSubmitted && student.answers.length === 0 ? (
                                <div className="space-y-1 max-w-xs">
                                  {student.content && <p className="text-xs line-clamp-3">{student.content}</p>}
                                  {student.fileUrl && (
                                    <a href={student.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">
                                      Rasmni ochish
                                    </a>
                                  )}
                                  {student.feedback && <p className="text-[11px] text-[hsl(var(--muted-foreground))]">Izoh: {student.feedback}</p>}
                                </div>
                              ) : isSubmitted ? (
                                <div className="space-y-1">
                                  <span className="font-bold text-[hsl(var(--foreground))]">
                                    {student.score} / {student.maxScore} ta to&apos;g&apos;ri
                                  </span>
                                  <div className="w-28 h-2 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        student.percent >= 80
                                          ? "bg-emerald-500"
                                          : student.percent >= 50
                                          ? "bg-amber-500"
                                          : "bg-rose-500"
                                      }`}
                                      style={{ width: `${student.percent}%` }}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[hsl(var(--muted-foreground))] italic">Topshirilmagan</span>
                              )}
                            </td>

                            <td className="px-4 py-3 text-center font-bold">
                              {isSubmitted && student.answers.length === 0 && !student.graded ? (
                                <span className="text-[11px] text-amber-600">Baholanmagan</span>
                              ) : isSubmitted ? (
                                <span
                                  className={
                                    student.percent >= 80
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : student.percent >= 50
                                      ? "text-amber-600"
                                      : "text-rose-600"
                                  }
                                >
                                  {student.percent}%
                                </span>
                              ) : (
                                <span className="text-[hsl(var(--muted-foreground))]">—</span>
                              )}
                            </td>

                            <td className="px-4 py-3 text-right">
                              {isSubmitted && student.answers.length === 0 ? (
                                <button
                                  onClick={() => gradeWritten(student)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 font-bold text-xs cursor-pointer"
                                >
                                  {student.graded ? "Bahoni o‘zgartirish" : "Baholash"}
                                </button>
                              ) : isSubmitted ? (
                                <button
                                  onClick={() => setViewingStudentAnswers(student)}
                                  className="px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 font-bold text-xs inline-flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Javoblarni ko&apos;rish
                                </button>
                              ) : (
                                <span className="text-[11px] text-[hsl(var(--muted-foreground))]">Natija yo&apos;q</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
