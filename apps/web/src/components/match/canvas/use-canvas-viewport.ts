"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export const MIN_ZOOM = 0.4;
export const MAX_ZOOM = 1.75;
const ZOOM_STEP = 1.2;
const PAN_THRESHOLD = 4;
/** Things that take their own clicks and drags, so pressing them never pans. */
const INTERACTIVE = "button, a, input, textarea, select, [role='menuitem'], [data-no-pan]";

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 100) / 100));
}

/**
 * Zoom and pan for the canvas. The board is sized in em, so zooming changes
 * its font size and everything lays out again: sticky headers, scrolling and
 * drop targets all keep working, which a CSS transform would not give us.
 */
export function useCanvasViewport() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoomState] = useState(1);
  const zoomRef = useRef(1);
  const pendingScroll = useRef<{ left: number; top: number } | null>(null);
  const [panning, setPanning] = useState(false);

  /** Zooms, keeping the point at `anchor` (viewport pixels, default the centre) where it is. */
  const setZoom = useCallback((next: number, anchor?: { x: number; y: number }) => {
    const zoomed = clampZoom(next);
    const previous = zoomRef.current;
    if (zoomed === previous) return;
    const viewport = viewportRef.current;
    if (viewport) {
      const x = anchor?.x ?? viewport.clientWidth / 2;
      const y = anchor?.y ?? viewport.clientHeight / 2;
      const ratio = zoomed / previous;
      pendingScroll.current = {
        left: (viewport.scrollLeft + x) * ratio - x,
        top: (viewport.scrollTop + y) * ratio - y,
      };
    }
    zoomRef.current = zoomed;
    setZoomState(zoomed);
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !pendingScroll.current) return;
    viewport.scrollLeft = pendingScroll.current.left;
    viewport.scrollTop = pendingScroll.current.top;
    pendingScroll.current = null;
  }, [zoom]);

  const zoomIn = useCallback(() => setZoom(zoomRef.current * ZOOM_STEP), [setZoom]);
  const zoomOut = useCallback(() => setZoom(zoomRef.current / ZOOM_STEP), [setZoom]);
  const resetZoom = useCallback(() => setZoom(1), [setZoom]);

  /** Shrinks the board until all of it is on screen. Never enlarges past 100%. */
  const fit = useCallback(() => {
    const viewport = viewportRef.current;
    const boardEl = boardRef.current;
    if (!viewport || !boardEl) return;
    const current = zoomRef.current;
    // The board sits in a padded frame; leave room for that, and a pixel for rounding.
    const frame = boardEl.parentElement ? getComputedStyle(boardEl.parentElement) : null;
    const marginX = (frame ? parseFloat(frame.paddingLeft) + parseFloat(frame.paddingRight) : 48) + 2;
    const marginY = (frame ? parseFloat(frame.paddingTop) + parseFloat(frame.paddingBottom) : 48) + 2;
    const width = boardEl.offsetWidth / current;
    const height = boardEl.offsetHeight / current;
    if (!width || !height) return;
    // Round down, so a rounded-up zoom never leaves the last pixel off screen.
    const target = clampZoom(
      Math.floor(
        Math.min(1, (viewport.clientWidth - marginX) / width, (viewport.clientHeight - marginY) / height) * 100
      ) / 100
    );
    if (target === current) {
      viewport.scrollTo({ left: 0, top: 0 });
      return;
    }
    setZoom(target);
    pendingScroll.current = { left: 0, top: 0 };
  }, [setZoom]);

  // Pinch on a trackpad, or Ctrl/Cmd + wheel, zooms around the pointer. React
  // registers wheel listeners as passive, so this one is attached by hand.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      setZoom(zoomRef.current * Math.exp(-event.deltaY * 0.01), {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [setZoom]);

  /** Press and drag empty canvas with a mouse to pan. Touch and trackpads scroll on their own. */
  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const viewport = viewportRef.current;
    if (!viewport || event.pointerType !== "mouse" || event.button > 1) return;
    // Empty cells are buttons, but they cover most of the board, so they pan too:
    // a press that doesn't move is still their click.
    const control = event.button === 0 ? (event.target as Element).closest(INTERACTIVE) : null;
    if (control && !control.hasAttribute("data-pan-through")) return;

    const start = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
    let moved = false;

    const onMove = (move: PointerEvent) => {
      const dx = move.clientX - start.x;
      const dy = move.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < PAN_THRESHOLD) return;
      if (!moved) {
        moved = true;
        setPanning(true);
      }
      viewport.scrollLeft = start.left - dx;
      viewport.scrollTop = start.top - dy;
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (!moved) return;
      setPanning(false);
      // The press that ends a pan must not also click whatever is under it.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  return { viewportRef, boardRef, zoom, zoomIn, zoomOut, resetZoom, fit, panning, onPointerDown };
}
