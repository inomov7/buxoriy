"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Panel kontenti (<main id="app-main">) skroll joyini sahifa bo‘yicha eslab qoladi:
 *  - ro‘yxatga qaytilganda — avvalgi joyida ochiladi (ma'lumot yuklanguncha bir necha marta urinadi);
 *  - yangi sahifa — tepadan ochiladi (oldingi sahifaning pastki qismida qolib ketmaydi).
 */
export function ScrollKeeper() {
  const pathname = usePathname();
  const current = useRef(pathname);

  useEffect(() => {
    const main = document.getElementById("app-main");
    if (!main) return;
    current.current = pathname;
    let saved = 0;
    try {
      saved = Number(sessionStorage.getItem(`crm:scroll:${pathname}`) || 0);
    } catch {
      saved = 0;
    }
    main.scrollTop = 0;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Ro‘yxat ma'lumoti keyin yuklanadi — balandlik yetguncha (ko‘pi bilan ~3 s) qayta urinamiz
    const restore = () => {
      if (!saved || current.current !== pathname) return;
      if (main.scrollHeight - main.clientHeight >= saved - 4) {
        main.scrollTop = saved;
        return;
      }
      if (++tries < 30) timer = setTimeout(restore, 100);
    };
    restore();

    const onScroll = () => {
      try {
        sessionStorage.setItem(`crm:scroll:${pathname}`, String(Math.round(main.scrollTop)));
      } catch {
        // jim
      }
    };
    // Foydalanuvchi o‘zi skroll qilsa — tiklashni to‘xtatamiz
    const stop = () => {
      tries = 999;
    };
    main.addEventListener("scroll", onScroll, { passive: true });
    main.addEventListener("wheel", stop, { passive: true });
    main.addEventListener("touchstart", stop, { passive: true });
    return () => {
      clearTimeout(timer);
      main.removeEventListener("scroll", onScroll);
      main.removeEventListener("wheel", stop);
      main.removeEventListener("touchstart", stop);
    };
  }, [pathname]);

  return null;
}
