import React, { useCallback, useEffect, useRef, useState } from 'react';

interface Offset {
  x: number;
  y: number;
}

export function useDraggableWindow(
  windowRef: React.RefObject<HTMLElement | null>,
  resetKey?: string | number | boolean | null
) {
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const offsetRef = useRef<Offset>({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
    minDx: number;
    maxDx: number;
    minDy: number;
    maxDy: number;
  }>({
    active: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    minDx: -200,
    maxDx: 200,
    minDy: -200,
    maxDy: 200,
  });

  useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);

  const resetOffset = useCallback(() => {
    offsetRef.current = { x: 0, y: 0 };
    setOffset({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    resetOffset();
  }, [resetKey, resetOffset]);

  useEffect(() => {
    const onResize = () => resetOffset();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [resetOffset]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d.active || e.pointerId !== d.pointerId) return;
      const rawDx = e.clientX - d.startClientX;
      const rawDy = e.clientY - d.startClientY;
      const clampedDx = Math.max(d.minDx, Math.min(d.maxDx, rawDx));
      const clampedDy = Math.max(d.minDy, Math.min(d.maxDy, rawDy));
      const next = {
        x: Math.round(d.startOffsetX + clampedDx),
        y: Math.round(d.startOffsetY + clampedDy),
      };
      offsetRef.current = next;
      setOffset(next);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (dragRef.current.active && e.pointerId === dragRef.current.pointerId) {
        dragRef.current.active = false;
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const onHeaderPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, select, textarea, a, [data-no-drag]')) {
        return;
      }
      const el = windowRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pad = 8;

      // Keep window safely within viewport bounds (allowing generous movement while keeping header reachable)
      const minDx = pad - rect.left;
      const maxDx = vw - pad - rect.right;
      const minDy = pad - rect.top;
      const maxDy = vh - 56 - rect.top;

      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startOffsetX: offsetRef.current.x,
        startOffsetY: offsetRef.current.y,
        minDx: Math.min(0, minDx),
        maxDx: Math.max(0, maxDx),
        minDy: Math.min(0, minDy),
        maxDy: Math.max(0, maxDy),
      };
    },
    [windowRef]
  );

  return {
    dragStyle: {
      transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
    } as React.CSSProperties,
    dragHandleProps: {
      onPointerDown: onHeaderPointerDown,
    },
    resetOffset,
  };
}
