"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, Mic, X } from "lucide-react";

interface ChatAttachmentProps {
  type?: string;
  url: string;
  mine?: boolean;
  audioDuration?: number | null;
}

/** Chat biriktirmasi: ovozli xabar (haqiqiy pleyer) yoki rasm (kattalashtirish bilan). */
export function ChatAttachment({ type, url, mine, audioDuration }: ChatAttachmentProps) {
  const [zoomed, setZoomed] = useState(false);
  const isImage = type === "IMAGE" || url.startsWith("/uploads/images/");

  if (isImage) {
    return (
      <>
        <button
          type="button"
          onClick={() => setZoomed(true)}
          className="block overflow-hidden rounded-2xl border border-[hsl(var(--border))] cursor-zoom-in"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- yuklangan fayl, optimizatsiya shart emas */}
          <img src={url} alt="Chatdagi rasm" className="max-h-72 max-w-[280px] object-cover" loading="lazy" />
        </button>
        {zoomed && (
          <div
            role="dialog"
            aria-label="Rasmni ko'rish"
            onClick={() => setZoomed(false)}
            className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6 cursor-zoom-out"
          >
            <button
              type="button"
              aria-label="Yopish"
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element -- to'liq o'lchamli ko'rinish */}
            <img src={url} alt="Chatdagi rasm" className="max-h-full max-w-full rounded-xl" />
          </div>
        )}
      </>
    );
  }

  return (
    <div
      className={`p-3 rounded-2xl flex items-center gap-3 border shadow-xs w-[300px] max-w-full ${
        mine ? "rounded-tr-sm bg-blue-600 text-white border-blue-500/30" : "rounded-tl-sm bg-card border-border"
      }`}
    >
      <div
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
          mine ? "bg-white text-blue-600" : "bg-blue-600 text-white"
        }`}
      >
        <Mic className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="text-[11px] font-bold opacity-80">
          Ovozli xabar{audioDuration ? ` · ${Math.floor(audioDuration / 60)}:${String(audioDuration % 60).padStart(2, "0")}` : ""}
        </div>
        <audio controls preload="none" src={url} className="w-full h-8" />
      </div>
    </div>
  );
}

/** Rasm tanlab, CRM upload endpointiga yuklaydi va URL'ni qaytaradi. */
export function AttachImageButton({
  onUploaded,
  disabled,
}: {
  onUploaded: (url: string) => void | Promise<void>;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/v1/chat/upload", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || "Rasmni yuklab bo'lmadi");
      await onUploaded(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rasmni yuklab bo'lmadi");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
      <button
        type="button"
        title="Rasm yuborish"
        aria-label="Rasm yuborish"
        disabled={disabled || uploading}
        onClick={() => inputRef.current?.click()}
        className="h-11 w-11 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] flex items-center justify-center text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--primary))] hover:border-[hsl(var(--primary))] disabled:opacity-50 transition-colors cursor-pointer"
      >
        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
      </button>
      {error && (
        <div className="absolute bottom-full mb-2 left-0 w-64 text-[11px] p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 border border-red-200 dark:border-red-900">
          {error}
        </div>
      )}
    </div>
  );
}
