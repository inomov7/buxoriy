"use client";

import { useEffect, useRef } from "react";

interface AutoScrollOptions {
  edgeZone?: number; // Pixels from viewport edge to trigger auto-scroll
  maxSpeed?: number; // Maximum pixels scrolled per animation frame
}

/**
 * Custom hook to enable automatic smooth scrolling while dragging elements
 * in Next.js CRM kanban boards where `<main>` is an `overflow-y-auto` container.
 * Also enables mouse wheel scrolling during drag.
 */
export function useDragAutoScroll(
  isDragging: boolean,
  options: AutoScrollOptions = {}
) {
  const { edgeZone = 140, maxSpeed = 28 } = options;
  const dragPosRef = useRef<{ x: number; y: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isDragging) {
      dragPosRef.current = null;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const mainEl = document.querySelector("main") as HTMLElement | null;

    const scrollLoop = () => {
      if (dragPosRef.current) {
        const { x, y } = dragPosRef.current;

        // Bounding box of scroll container (or window if null)
        const rect = mainEl
          ? mainEl.getBoundingClientRect()
          : {
              top: 0,
              bottom: window.innerHeight,
              left: 0,
              right: window.innerWidth,
            };

        // 1. Vertical Auto-Scroll (Up / Down)
        const distFromBottom = rect.bottom - y;
        const distFromTop = y - rect.top;

        if (distFromBottom < edgeZone && distFromBottom >= -60) {
          // Cursor is near bottom edge -> Scroll DOWN
          const intensity = Math.min(
            1,
            Math.max(0.12, (edgeZone - Math.max(0, distFromBottom)) / edgeZone)
          );
          const delta = Math.round(intensity * maxSpeed);
          if (mainEl) {
            mainEl.scrollTop += delta;
          } else {
            window.scrollBy(0, delta);
          }
        } else if (distFromTop < edgeZone && distFromTop >= -60) {
          // Cursor is near top edge -> Scroll UP
          const intensity = Math.min(
            1,
            Math.max(0.12, (edgeZone - Math.max(0, distFromTop)) / edgeZone)
          );
          const delta = Math.round(intensity * maxSpeed);
          if (mainEl) {
            mainEl.scrollTop -= delta;
          } else {
            window.scrollBy(0, -delta);
          }
        }

        // 2. Horizontal Auto-Scroll (Left / Right)
        const distFromRight = rect.right - x;
        const distFromLeft = x - rect.left;

        if (distFromRight < edgeZone && distFromRight >= -60) {
          const intensity = Math.min(
            1,
            Math.max(0.12, (edgeZone - Math.max(0, distFromRight)) / edgeZone)
          );
          const delta = Math.round(intensity * maxSpeed);
          if (mainEl) {
            mainEl.scrollLeft += delta;
          } else {
            window.scrollBy(delta, 0);
          }
        } else if (distFromLeft < edgeZone && distFromLeft >= -60) {
          const intensity = Math.min(
            1,
            Math.max(0.12, (edgeZone - Math.max(0, distFromLeft)) / edgeZone)
          );
          const delta = Math.round(intensity * maxSpeed);
          if (mainEl) {
            mainEl.scrollLeft -= delta;
          } else {
            window.scrollBy(-delta, 0);
          }
        }
      }

      rafRef.current = requestAnimationFrame(scrollLoop);
    };

    rafRef.current = requestAnimationFrame(scrollLoop);

    const handleWindowDragOver = (e: DragEvent) => {
      // Prevent default to allow dropping anywhere and prevent browser "no-drop" cursor
      e.preventDefault();
      dragPosRef.current = { x: e.clientX, y: e.clientY };
    };

    const handleWindowWheel = (e: WheelEvent) => {
      // Allow user to use mouse wheel while dragging
      if (mainEl) {
        mainEl.scrollTop += e.deltaY;
        if (e.deltaX) mainEl.scrollLeft += e.deltaX;
      } else {
        window.scrollBy(e.deltaX, e.deltaY);
      }
    };

    const handleDragEnd = () => {
      dragPosRef.current = null;
    };

    window.addEventListener("dragover", handleWindowDragOver, { passive: false });
    window.addEventListener("wheel", handleWindowWheel, { passive: true });
    window.addEventListener("dragend", handleDragEnd);
    window.addEventListener("drop", handleDragEnd);
    window.addEventListener("mouseup", handleDragEnd);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener("dragover", handleWindowDragOver);
      window.removeEventListener("wheel", handleWindowWheel);
      window.removeEventListener("dragend", handleDragEnd);
      window.removeEventListener("drop", handleDragEnd);
      window.removeEventListener("mouseup", handleDragEnd);
      dragPosRef.current = null;
    };
  }, [isDragging, edgeZone, maxSpeed]);
}
