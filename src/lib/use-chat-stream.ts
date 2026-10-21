"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Chat xonasining real vaqt oqimi (Server-Sent Events).
 * EventSource uzilganda o'zi qayta ulanadi; qayta ulangach `onResync` chaqiriladi
 * (uzilish paytida o'tkazib yuborilgan xabarlarni olish uchun).
 */
export function useChatStream<T extends { id: string }>(
  url: string | null,
  handlers: { onMessage: (m: T) => void; onDeleted?: (id: string) => void; onResync?: () => void }
) {
  const [live, setLive] = useState(false);
  const [typingName, setTypingName] = useState<string | null>(null);
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!url) return;
    const es = new EventSource(url);
    let typingTimer: ReturnType<typeof setTimeout> | undefined;
    let wasDisconnected = false;

    es.addEventListener("ready", () => {
      setLive(true);
      if (wasDisconnected) handlersRef.current.onResync?.();
      wasDisconnected = false;
    });
    es.addEventListener("message", (e) => {
      try {
        handlersRef.current.onMessage(JSON.parse((e as MessageEvent).data));
        setTypingName(null);
      } catch {
        // noto'g'ri JSON — e'tiborsiz
      }
    });
    es.addEventListener("deleted", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        if (data.id) handlersRef.current.onDeleted?.(data.id);
      } catch {
        // e'tiborsiz
      }
    });
    es.addEventListener("typing", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        setTypingName(data.name ?? "Kimdir");
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => setTypingName(null), 4000);
      } catch {
        // e'tiborsiz
      }
    });
    es.onerror = () => {
      setLive(false);
      wasDisconnected = true;
    };

    return () => {
      clearTimeout(typingTimer);
      es.close();
      setLive(false);
      setTypingName(null);
    };
  }, [url]);

  return { live, typingName };
}

/** "Yozmoqda..." signalini 3 soniyada ko'pi bilan bir marta yuboradi. */
export function useTypingSignal(roomId: string | null) {
  const last = useRef(0);
  return () => {
    if (!roomId) return;
    const now = Date.now();
    if (now - last.current < 3000) return;
    last.current = now;
    fetch(`/api/v1/teacher/chats/${roomId}/typing`, { method: "POST" }).catch(() => {});
  };
}
