"use client";

import { useState, useEffect } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { 
  BookOpen, 
  Search, 
  Plus, 
  Clock, 
  Users, 
  CheckCircle, 
  Sparkles,
  Layers,
  GraduationCap,
  Loader2
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { CourseSettingsModal, type TariffRow } from "@/components/courses/course-settings-modal";
import { useToast } from "@/components/shared/toast";

interface CourseData {
  id: string;
  name: string;
  subject: string;
  description: string;
  price: number;
  durationMonths?: number;
  duration?: string;
  activeGroups: number;
  totalStudents: number;
  isActive: boolean;
  subscriptionDays: number;
  tariffs: TariffRow[];
}

export default function CoursesPage() {
  const toast = useToast();
  const [courses, setCourses] = useState<CourseData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("owner-courses:searchQuery", "");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [settingsCourse, setSettingsCourse] = useState<CourseData | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("Ingliz tili");
  const [price, setPrice] = useState("500000");
  const [duration, setDuration] = useState("6");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchCourses = () => {
    setLoading(true);
    fetch("/api/v1/owner/courses")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setCourses(
            data.map((c: any) => ({
              id: c.id,
              name: c.name,
              subject: c.subject || "Umumiy",
              description: c.description || "",
              price: c.price || 0,
              durationMonths: 6,
              subscriptionDays: c.subscriptionDays ?? 30,
              tariffs: Array.isArray(c.tariffs) ? c.tariffs : [],
              duration: c.duration || "6 oy",
              activeGroups: c.activeGroups ?? 0,
              totalStudents: c.totalStudents ?? 0,
              isActive: c.isActive ?? true,
            }))
          );
        }
      })
      .catch((err) => console.error("Fetch courses error:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCourses();
  }, []);

  const filteredCourses = courses.filter(
    (c) =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.subject.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/owner/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          subjectName: subject,
          price: parseInt(price) || 500000,
          description: description || "Ta'lim markazi kursi",
          subscriptionDays: (parseInt(duration) || 1) * 30,
        }),
      });

      if (res.ok) {
        fetchCourses();
        setName("");
        setDescription("");
        setIsAddModalOpen(false);
        toast.success("Kurs muvaffaqiyatli saqlandi");
      } else {
        const data = await res.json();
        toast.error(data.error || "Kurs saqlashda xatolik");
      }
    } catch (err) {
      console.error(err);
      toast.error("Xatolik yuz berdi");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            O&apos;quv Kurslari & Fanlar
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Markazdagi barcha ta&apos;lim yo&apos;nalishlari, oylik to&apos;lov narxlari va davomiyligi
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          Yangi kurs qo&apos;shish
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Faol kurslar"
          value={courses.length.toString()}
          icon={BookOpen}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="Jami guruhlar soni"
          value={courses.reduce((sum, c) => sum + c.activeGroups, 0).toString()}
          icon={Layers}
          iconColor="text-purple-500"
          iconBg="bg-purple-50 dark:bg-purple-950/40"
        />
        <StatCard
          title="O&apos;rtacha kurs narxi"
          value={`${Math.round(courses.reduce((sum, c) => sum + c.price, 0) / courses.length).toLocaleString()} so'm`}
          icon={Sparkles}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
      </div>

      {/* Search */}
      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="Kurs yoki fan nomi bo'yicha qidiruv..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>
      </div>

      {/* Course Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredCourses.map((course) => (
          <div
            key={course.id}
            className="p-6 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] font-medium text-[hsl(var(--muted-foreground))]">
                  {course.subject}
                </span>
                {course.isActive ? (
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                    Faol
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">Arxiv</span>
                )}
              </div>

              <h3 className="font-bold text-lg text-[hsl(var(--foreground))] mt-3">
                {course.name}
              </h3>

              <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1.5 line-clamp-2">
                {course.description}
              </p>
            </div>

            <div className="space-y-2 pt-3 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--muted-foreground))]">
              <div className="flex items-center justify-between">
                <span>Oylik to&apos;lov:</span>
                <span className="font-mono font-bold text-sm text-[hsl(var(--foreground))]">
                  {course.price.toLocaleString()} so&apos;m
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Kurs davomiyligi:</span>
                <span className="font-medium text-[hsl(var(--foreground))]">{course.durationMonths} oy</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Faol guruhlar:</span>
                <span className="font-bold text-[hsl(var(--foreground))]">{course.activeGroups} ta</span>
              </div>
              <div className="flex items-center justify-between">
                <span>O&apos;quvchilar:</span>
                <span className="font-bold text-[hsl(var(--foreground))]">{course.totalStudents} nafar</span>
              </div>
              {course.tariffs.filter((t) => t.isActive).length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {course.tariffs
                    .filter((t) => t.isActive)
                    .map((t) => (
                      <span key={t.id ?? t.name} className="px-2 py-0.5 rounded-full bg-[hsl(var(--muted))] text-[11px] text-[hsl(var(--foreground))]">
                        {t.name}: {t.price.toLocaleString("ru-RU")}
                      </span>
                    ))}
                </div>
              )}
              <button
                onClick={() => setSettingsCourse(course)}
                className="w-full mt-2 h-9 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
              >
                Tahrirlash va tariflar
              </button>
            </div>
          </div>
        ))}
      </div>

      {settingsCourse && (
        <CourseSettingsModal
          course={settingsCourse}
          onClose={() => setSettingsCourse(null)}
          onSaved={() => {
            setSettingsCourse(null);
            fetchCourses();
          }}
        />
      )}

      {/* Modal - Add Course */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[hsl(var(--foreground))]">
                Yangi kurs qo&apos;shish
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddCourse} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Kurs nomi
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masalan: Nemis tili B1"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Fan yo&apos;nalishi
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  <option>Ingliz tili</option>
                  <option>Matematika</option>
                  <option>IT/Dasturlash</option>
                  <option>Arab tili</option>
                  <option>Boshqa</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Oylik narxi (so&apos;m)
                  </label>
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-mono text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                    Davomiyligi (oy)
                  </label>
                  <input
                    type="number"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-mono text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Tavsif
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Kurs haqida qisqacha ma'lumot..."
                  className="w-full p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none resize-none"
                />
              </div>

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
                  Qo&apos;shish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
