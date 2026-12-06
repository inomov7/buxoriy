"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Filtr/qidiruv holati — brauzer sessiyasida (sessionStorage) saqlanadi: operator boshqa sahifaga o‘tib
 * qaytsa yoki sahifa qayta yuklansa ham tanlagan filtrlari joyida turadi. Oyna yopilsa — tozalanadi.
 * Server render bilan mos kelishi uchun saqlangan qiymat sahifa ochilgandan keyin tiklanadi.
 */
export function usePersistentState<T>(key: string, initial: T) {
  const storageKey = `crm:filter:${key}`;
  const [value, setValue] = useState<T>(initial);
  const loaded = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw !== null) setValue(JSON.parse(raw) as T);
      } catch {
        // saqlash taqiqlangan (maxfiy rejim) — standart qiymat qoladi
      }
      loaded.current = true;
    }, 0);
    return () => clearTimeout(t);
  }, [storageKey]);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      // jim
    }
  }, [storageKey, value]);

  return [value, setValue] as const;
}
