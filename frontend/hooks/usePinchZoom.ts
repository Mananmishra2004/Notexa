import { useEffect, useRef, type RefObject } from 'react';

interface UsePinchZoomOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  min?: number;
  max?: number;
}

interface PinchState {
  startDist: number;
  startZoom: number;
  anchorX: number;
  anchorY: number;
  midX: number;
  midY: number;
}

function getTouchDistance(t1: Touch, t2: Touch): number {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function getTouchMidpoint(
  t1: Touch,
  t2: Touch,
  rect: DOMRect
): { x: number; y: number } {
  return {
    x: (t1.clientX + t2.clientX) / 2 - rect.left,
    y: (t1.clientY + t2.clientY) / 2 - rect.top,
  };
}

/**
 * Adds smooth two-finger pinch-to-zoom to a scrollable viewport container.
 * Uses requestAnimationFrame throttling and anchors scroll around the gesture
 * midpoint so zooming stays centered under the user's fingers.
 */
export function usePinchZoom({
  containerRef,
  zoom,
  onZoomChange,
  min = 0.5,
  max = 2,
}: UsePinchZoomOptions): void {
  const zoomRef = useRef(zoom);
  const onZoomChangeRef = useRef(onZoomChange);
  const pendingScrollRef = useRef<{ left: number; top: number } | null>(null);

  useEffect(() => {
    zoomRef.current = zoom;
    const pending = pendingScrollRef.current;
    const el = containerRef.current;
    if (pending && el) {
      el.scrollLeft = Math.max(0, pending.left);
      el.scrollTop = Math.max(0, pending.top);
      pendingScrollRef.current = null;
    }
  }, [zoom, containerRef]);

  useEffect(() => {
    onZoomChangeRef.current = onZoomChange;
  }, [onZoomChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let pinch: PinchState | null = null;
    let rafId: number | null = null;
    let pendingZoom: number | null = null;

    const beginPinch = (touches: TouchList) => {
      const t1 = touches[0];
      const t2 = touches[1];
      const dist = getTouchDistance(t1, t2);
      if (dist < 10) return;

      const rect = el.getBoundingClientRect();
      const mid = getTouchMidpoint(t1, t2, rect);
      const currentZoom = zoomRef.current;

      pinch = {
        startDist: dist,
        startZoom: currentZoom,
        anchorX: (el.scrollLeft + mid.x) / currentZoom,
        anchorY: (el.scrollTop + mid.y) / currentZoom,
        midX: mid.x,
        midY: mid.y,
      };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        beginPinch(e.touches);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      e.preventDefault();

      if (!pinch) {
        beginPinch(e.touches);
        return;
      }

      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = getTouchDistance(t1, t2);
      if (dist < 10 || pinch.startDist < 10) return;

      const rect = el.getBoundingClientRect();
      const mid = getTouchMidpoint(t1, t2, rect);
      const ratio = dist / pinch.startDist;
      const clamped = Math.max(min, Math.min(max, Number((pinch.startZoom * ratio).toFixed(3))));

      pendingZoom = clamped;
      pendingScrollRef.current = {
        left: pinch.anchorX * clamped - mid.x,
        top: pinch.anchorY * clamped - mid.y,
      };

      if (rafId === null) {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          if (pendingZoom === null) return;
          const next = pendingZoom;
          pendingZoom = null;
          if (Math.abs(next - zoomRef.current) >= 0.002) {
            onZoomChangeRef.current(next);
          } else {
            pendingScrollRef.current = null;
          }
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinch = null;
        pendingZoom = null;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false, capture: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true, capture: true });

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      el.removeEventListener('touchstart', onTouchStart, true);
      el.removeEventListener('touchmove', onTouchMove, true);
      el.removeEventListener('touchend', onTouchEnd, true);
      el.removeEventListener('touchcancel', onTouchEnd, true);
    };
  }, [containerRef, min, max]);
}
