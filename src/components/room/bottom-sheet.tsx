"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SheetSnap = "peek" | "half" | "full";

/** Gap kept above a fully open sheet so the map (and the floating top bar) stays visible. */
const FULL_TOP_GAP = 84;
/** A drag shorter than this (px) is a tap. */
const DRAG_SLOP = 6;
/** Flicks faster than this (px/ms) jump to the next snap in that direction. */
const FLICK_VELOCITY = 0.45;

type Drag = {
  pointerId: number | "touch";
  startY: number;
  startOffset: number;
  lastY: number;
  lastT: number;
  velocity: number;
  moved: boolean;
};

/**
 * A phone bottom sheet over the full-screen map, like Google or Apple Maps: drag it (or flick it)
 * between a peek, half and full height. Swiping down at the top of the content collapses it.
 * `onHeightChange` reports the visible height so the map can keep things above it.
 */
export function BottomSheet({
  snap,
  onSnapChange,
  header,
  footer,
  children,
  onHeightChange,
  hidden = false,
}: {
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  /** Always-visible part under the handle (shown at peek height). */
  header: ReactNode;
  /** Docked under the sheet at every height (main actions). */
  footer?: ReactNode;
  children: ReactNode;
  /** Visible height in px after each settle, and live during a drag. */
  onHeightChange: (px: number, settled: boolean) => void;
  hidden?: boolean;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const [footerH, setFooterH] = useState(0);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [viewport, setViewport] = useState(0);
  const [peekH, setPeekH] = useState(132);
  const [dragOffset, setDragOffset] = useState<number | null>(null);

  // Track the viewport and the header's height (the peek height follows its content).
  useLayoutEffect(() => {
    const update = () => setViewport(window.innerHeight);
    update();
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(() => {
      const h = headerRef.current?.offsetHeight ?? 0;
      const f = footerRef.current?.offsetHeight ?? 0;
      setFooterH(f);
      // + the 20px handle above it, + the docked footer under it.
      if (h) setPeekH(Math.round(h + 20 + f));
    });
    if (headerRef.current) observer.observe(headerRef.current);
    if (footerRef.current) observer.observe(footerRef.current);
    return () => {
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, []);

  const fullH = Math.max(peekH, viewport - FULL_TOP_GAP);
  const heights: Record<SheetSnap, number> = {
    peek: peekH,
    half: Math.max(peekH, Math.min(fullH, Math.round(viewport * 0.5))),
    full: fullH,
  };
  const visible = hidden ? 0 : dragOffset !== null ? fullH - dragOffset : heights[snap];
  const offset = fullH - visible;

  const report = useRef(onHeightChange);
  useEffect(() => {
    report.current = onHeightChange;
  });
  useEffect(() => {
    if (viewport) report.current(visible, dragOffset === null);
  }, [visible, dragOffset, viewport]);

  const settle = useCallback(
    (finalOffset: number, velocity: number) => {
      const current = fullH - finalOffset;
      const order: SheetSnap[] = ["peek", "half", "full"];
      let target: SheetSnap;
      if (Math.abs(velocity) > FLICK_VELOCITY) {
        // Flick: next snap in the flick's direction from where the finger let go.
        const up = velocity < 0;
        const candidates = order.filter((s) => (up ? heights[s] > current + 8 : heights[s] < current - 8));
        target = candidates.length ? (up ? candidates[0] : candidates[candidates.length - 1]) : up ? "full" : "peek";
      } else {
        target = order.reduce((best, s) =>
          Math.abs(heights[s] - current) < Math.abs(heights[best] - current) ? s : best,
        );
      }
      setDragOffset(null);
      onSnapChange(target);
    },
    // heights is derived from fullH/peekH/viewport.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fullH, peekH, viewport, onSnapChange],
  );

  const begin = (id: Drag["pointerId"], y: number) => {
    drag.current = { pointerId: id, startY: y, startOffset: offset, lastY: y, lastT: performance.now(), velocity: 0, moved: false };
  };
  const move = (y: number): boolean => {
    const d = drag.current;
    if (!d) return false;
    if (!d.moved && Math.abs(y - d.startY) < DRAG_SLOP) return false;
    if (!d.moved) window.getSelection()?.removeAllRanges();
    d.moved = true;
    const t = performance.now();
    d.velocity = (y - d.lastY) / Math.max(1, t - d.lastT);
    d.lastY = y;
    d.lastT = t;
    const raw = d.startOffset + (y - d.startY);
    // Rubber-band past the ends.
    const min = 0;
    const max = fullH - peekH;
    const clamped = raw < min ? min + (raw - min) / 4 : raw > max ? max + (raw - max) / 4 : raw;
    setDragOffset(clamped);
    return true;
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      settle(d.startOffset + (d.lastY - d.startY), d.velocity);
    } else {
      setDragOffset(null);
    }
  };

  // Mouse and pen, plus touch outside the scrolling content. Moves are tracked on the window so a
  // fast drag that leaves the sheet (e.g. flinging it up over the map) still counts.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const inContent = contentRef.current?.contains(e.target as Node);
    if (inContent && snap === "full") return; // touch: handled by the touch listeners; mouse: scroll/select
    const id = e.pointerId;
    begin(id, e.clientY);
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId === id) move(ev.clientY);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (ev.type === "pointerup") move(ev.clientY);
      end();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Fully open: the content scrolls; pulling down from its top drags the sheet instead.
  useEffect(() => {
    const el = contentRef.current;
    if (!el || snap !== "full") return;
    let startY = 0;
    let dragging = false;
    const onStart = (e: TouchEvent) => {
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onMove = (e: TouchEvent) => {
      const y = e.touches[0].clientY;
      if (!dragging) {
        if (el.scrollTop <= 0 && y - startY > DRAG_SLOP) {
          dragging = true;
          begin("touch", startY);
        } else return;
      }
      e.preventDefault();
      move(y);
    };
    const onEnd = () => {
      if (dragging) end();
      dragging = false;
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
    // begin/move/end read refs and the latest offset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, fullH, peekH]);

  // Scroll back to the top when the sheet closes down so the next open starts at the top.
  useEffect(() => {
    if (snap !== "full" && contentRef.current) contentRef.current.scrollTop = 0;
  }, [snap]);

  const cycle = () => onSnapChange(snap === "peek" ? "half" : snap === "half" ? "full" : "peek");

  return (
    <>
    <div
      ref={sheetRef}
      role="region"
      aria-label="Room panel"
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-[28px] border-t bg-card shadow-[0_-8px_32px_-8px_rgb(15_23_42/0.25)] will-change-transform",
        dragOffset === null && "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
        snap !== "full" && "touch-none select-none",
        dragOffset !== null && "select-none",
      )}
      style={{ height: fullH || "85dvh", transform: `translateY(${hidden ? fullH + 40 : offset}px)` }}
      onPointerDown={onPointerDown}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <button
        type="button"
        onClick={cycle}
        className="flex h-5 w-full shrink-0 cursor-grab items-end justify-center active:cursor-grabbing"
        aria-label={snap === "full" ? "Collapse panel" : "Expand panel"}
        aria-expanded={snap !== "peek"}
      >
        <span className="h-1.5 w-10 rounded-full bg-muted-foreground/25" aria-hidden />
      </button>
      <div ref={headerRef} className="shrink-0 px-4 pt-2 pb-3 select-none">
        {header}
      </div>
      <div
        ref={contentRef}
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-4 overscroll-contain px-4",
          snap === "full" ? "overflow-y-auto" : "overflow-hidden",
        )}
        style={{ paddingBottom: footer ? footerH + 16 : "max(1rem, env(safe-area-inset-bottom))" }}
      >
        {children}
      </div>
    </div>
    {footer && (
      <div
        ref={footerRef}
        className={cn(
          "fixed inset-x-0 bottom-0 z-[31] border-t border-border/60 bg-card px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-transform duration-300",
          hidden && "translate-y-full",
        )}
      >
        {footer}
      </div>
    )}
    </>
  );
}

/** True at the desktop breakpoint, where the panel floats beside the map instead. */
export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}
