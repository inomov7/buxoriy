"use client";

import { Award, Clock, FileQuestion, HelpCircle, Sparkles, CheckCircle2, ChevronRight } from "lucide-react";

interface QuizChatCardProps {
  content: string;
  onOpenResults: (homeworkId: string | null, title: string) => void;
  groupQuizzes?: Array<{
    id: string;
    title: string;
    questionsCount: number;
    submittedCount: number;
    totalCount: number;
  }>;
}

export function isQuizOrHomeworkMessage(content: string): boolean {
  return (
    content.includes("⚡ Yangi Test") ||
    content.includes("⚡ Yangi test") ||
    content.includes("📚 Yangi uyga vazifa") ||
    content.includes("⚡ Yangi Quiz")
  );
}

export function QuizChatCard({ content, onOpenResults, groupQuizzes = [] }: QuizChatCardProps) {
  const isQuiz = content.includes("⚡ Yangi Test") || content.includes("⚡ Yangi test") || content.includes("Quiz");

  // Extract metadata from content lines
  const lines = content.split("\n");
  let title = "";
  let questionsText = "";
  let description = "";
  let deadline = "";
  let homeworkId: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("📌 Mavzu:")) {
      title = trimmed.replace("📌 Mavzu:", "").trim();
    } else if (trimmed.startsWith("🎯 Savollar soni:")) {
      questionsText = trimmed.replace("🎯 Savollar soni:", "").trim();
    } else if (trimmed.startsWith("📝 Tavsif:") || trimmed.startsWith("📝 Topshiriq:")) {
      description = trimmed.replace(/📝 (Tavsif|Topshiriq):/, "").trim();
    } else if (trimmed.startsWith("⏰ Topshirish muddati:") || trimmed.startsWith("⏰ Muddat:")) {
      deadline = trimmed.replace(/⏰ (Topshirish muddati|Muddat):/, "").trim();
    } else if (trimmed.includes("[homeworkId:")) {
      const match = trimmed.match(/\[homeworkId:([^\]]+)\]/);
      if (match) homeworkId = match[1];
    }
  }

  // Fallback: match by title in groupQuizzes
  if (!homeworkId && title && groupQuizzes.length > 0) {
    const matched = groupQuizzes.find((q) => q.title.toLowerCase() === title.toLowerCase());
    if (matched) {
      homeworkId = matched.id;
    }
  }

  // If still not matched, take first quiz if only 1 quiz exists
  if (!homeworkId && groupQuizzes.length === 1) {
    homeworkId = groupQuizzes[0].id;
  }

  const matchedQuiz = groupQuizzes.find((q) => q.id === homeworkId);

  return (
    <div className="w-full max-w-md rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-50/70 via-indigo-50/40 to-purple-50/50 dark:from-blue-950/40 dark:via-indigo-950/20 dark:to-purple-950/30 p-4 shadow-sm hover:shadow-md transition-all space-y-3">
      {/* Card Header Badge */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-600 text-white shadow-xs">
          <Sparkles className="w-3.5 h-3.5" />
          {isQuiz ? "TEST QUIZ TOPSHIRIG'I" : "UYGA VAZIFA"}
        </span>

        {deadline && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[hsl(var(--muted-foreground))]">
            <Clock className="w-3 h-3 text-amber-500" />
            <span>{deadline}</span>
          </span>
        )}
      </div>

      {/* Title */}
      <div className="space-y-1">
        <h4 className="font-bold text-sm sm:text-base text-[hsl(var(--foreground))] leading-snug">
          {title || "Yangi topshiriq"}
        </h4>
        {description && (
          <p className="text-xs text-[hsl(var(--muted-foreground))] line-clamp-2">
            {description}
          </p>
        )}
      </div>

      {/* Quiz Details / Stats Pill */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {questionsText && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold text-[11px]">
            <HelpCircle className="w-3.5 h-3.5 text-blue-600" />
            <span>{questionsText}</span>
          </div>
        )}

        {matchedQuiz && (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px]">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>{matchedQuiz.submittedCount} / {matchedQuiz.totalCount} topshirdi</span>
          </div>
        )}
      </div>

      {/* Action Button */}
      <div className="pt-1">
        <button
          onClick={() => onOpenResults(homeworkId, title || "Test natijalari")}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl gradient-primary text-white text-xs font-bold hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer shadow-xs"
        >
          <span>📊 Natijalar va tahlilni ko&apos;rish</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
