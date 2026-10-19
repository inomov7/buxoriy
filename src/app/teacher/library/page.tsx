"use client";

import { useState, useEffect } from "react";
import { 
  Library, 
  FileText, 
  Download, 
  Plus, 
  Search, 
  BookOpen, 
  File, 
  Video,
  Eye,
  RefreshCw,
  Loader2
} from "lucide-react";

interface LibraryResource {
  id: string;
  title: string;
  subject: string;
  fileType: "PDF" | "DOCX" | "VIDEO" | "AUDIO" | "BOOK" | "TEST" | "MATERIAL";
  fileSize: string;
  downloadsCount: number;
  uploadedAt: string;
  url: string;
}

export default function TeacherLibraryPage() {
  const [resources, setResources] = useState<LibraryResource[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"PDF" | "BOOK" | "VIDEO">("PDF");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/v1/teacher/library");
      if (res.ok) {
        const data = await res.json();
        setResources(data);
      }
    } catch (e) {
      console.error("Library fetch error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/teacher/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          type,
          url,
          description,
        }),
      });

      if (res.ok) {
        const created = await res.json();
        setResources([created, ...resources]);
        setTitle("");
        setUrl("");
        setDescription("");
        setIsModalOpen(false);
      }
    } catch (e) {
      console.error("Create library file error:", e);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filtered = resources.filter(
    (r) =>
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.subject.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Elektron Kutubxona & O&apos;quv Materiallari
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Kitoblar, darsliklar, PDF qo&apos;llanmalar va audio resurslar bazasi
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
            Material yuklash
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="Material nomi yoki fan bo'yicha qidiruv..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-12 text-[hsl(var(--muted-foreground))]">
          <Loader2 className="w-8 h-8 animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
          <BookOpen className="w-12 h-12 mx-auto text-[hsl(var(--muted-foreground))] mb-3 opacity-50" />
          <h3 className="font-semibold text-[hsl(var(--foreground))]">Materiallar topilmadi</h3>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">Yangi material qo&apos;shish uchun yuqoridagi tugmani bosing</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="p-5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                  {item.fileType === "VIDEO" ? (
                    <Video className="w-6 h-6" />
                  ) : item.fileType === "BOOK" ? (
                    <BookOpen className="w-6 h-6" />
                  ) : (
                    <FileText className="w-6 h-6" />
                  )}
                </div>
                <div className="space-y-1">
                  <h4 className="font-bold text-sm text-[hsl(var(--foreground))]">
                    {item.title}
                  </h4>
                  <div className="flex items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
                    <span className="font-medium text-[hsl(var(--primary))]">{item.subject}</span>
                    <span>• {item.fileSize}</span>
                    <span>• {item.downloadsCount} marta yuklandi</span>
                  </div>
                </div>
              </div>

              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="p-2.5 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))] transition-colors shrink-0 cursor-pointer"
                title="Yuklab olish / Ko'rish"
              >
                <Download className="w-4 h-4" />
              </a>
            </div>
          ))}
        </div>
      )}

      {/* Modal - Add Library File */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[hsl(var(--foreground))]">
                Yangi material qo&apos;shish
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Material nomi
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masalan: Cambridge Grammar in Use"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Material turi
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as any)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  <option value="PDF">PDF Qo&apos;llanma</option>
                  <option value="BOOK">Kitob / Darslik</option>
                  <option value="VIDEO">Video Darslik</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Fayl havolasi (URL)
                </label>
                <input
                  type="url"
                  placeholder="https://example.com/file.pdf"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Tavsif
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Material haqida qisqacha ma'lumot..."
                  className="w-full p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
