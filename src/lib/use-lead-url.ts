"use client";

import { useEffect, useRef } from "react";

/**
 * Lid kartasi ochiq bo‘lganda manzilda `?lead=<id>` turadi:
 *  - telefonda "orqaga" tugmasi kartani yopadi (sahifani tark etmaydi, filtrlar va skroll joyida qoladi);
 *  - Esc tugmasi ham yopadi;
 *  - havolani nusxalab yuborsa — aynan shu lid ochiladi.
 */
export function useLeadUrl(leadId: string | null, close: () => void) {
  const pushed = useRef(false);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  // Karta ochildi / boshqa lidga o‘tildi / yopildi — manzilni moslash
  useEffect(() => {
    const url = new URL(window.location.href);
    const inUrl = url.searchParams.get("lead");
    if (leadId) {
      if (inUrl === leadId) return;
      url.searchParams.set("lead", leadId);
      if (inUrl) window.history.replaceState(window.history.state, "", url);
      else {
        window.history.pushState(window.history.state, "", url);
        pushed.current = true;
      }
      return;
    }
    if (!inUrl) return;
    if (pushed.current) {
      // O‘zimiz qo‘shgan yozuvni olib tashlaymiz — "orqaga" bilan bir xil holat
      pushed.current = false;
      window.history.back();
    } else {
      url.searchParams.delete("lead");
      window.history.replaceState(window.history.state, "", url);
    }
  }, [leadId]);

  useEffect(() => {
    const onPop = () => {
      if (!new URL(window.location.href).searchParams.get("lead")) {
        pushed.current = false;
        closeRef.current();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && leadId) closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, [leadId]);
}
