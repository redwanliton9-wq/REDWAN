import React, { useState, useRef } from 'react';
import { Trash2 } from 'lucide-react';

interface SwipeableCallLogItemProps {
  onDelete?: () => void;
  children: React.ReactNode;
}

export function SwipeableCallLogItem({
  onDelete,
  children,
}: SwipeableCallLogItemProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const baseOffsetRef = useRef(0);
  const swipeLockedRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const didSwipeRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);

  if (!onDelete) {
    return <>{children}</>;
  }

  const FULL_SWIPE_THRESHOLD = -96;
  const REVEAL_THRESHOLD = -36;
  const REVEAL_OFFSET = -76;

  const triggerDeleteAction = () => {
    if (isExiting) return;
    setIsExiting(true);
    setOffsetX(-320);
    window.setTimeout(() => {
      onDelete();
    }, 170);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-no-swipe="true"]')) return;

    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    baseOffsetRef.current = isRevealed ? REVEAL_OFFSET : 0;
    swipeLockedRef.current = 'none';
    didSwipeRef.current = false;
    pointerIdRef.current = e.pointerId;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || pointerIdRef.current !== e.pointerId) return;

    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (swipeLockedRef.current === 'none') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        swipeLockedRef.current = 'vertical';
        setIsDragging(false);
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        swipeLockedRef.current = 'horizontal';
        didSwipeRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      } else {
        return;
      }
    }

    if (swipeLockedRef.current === 'horizontal') {
      const next = Math.min(0, Math.max(-145, baseOffsetRef.current + dx));
      setOffsetX(next);
    }
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging && swipeLockedRef.current !== 'horizontal') return;

    if (pointerIdRef.current !== null) {
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
    }

    setIsDragging(false);
    pointerIdRef.current = null;

    if (swipeLockedRef.current === 'horizontal') {
      if (offsetX <= FULL_SWIPE_THRESHOLD) {
        triggerDeleteAction();
      } else if (offsetX <= REVEAL_THRESHOLD) {
        setOffsetX(REVEAL_OFFSET);
        setIsRevealed(true);
      } else {
        setOffsetX(0);
        setIsRevealed(false);
      }
    }

    swipeLockedRef.current = 'none';
    if (didSwipeRef.current) {
      window.setTimeout(() => {
        didSwipeRef.current = false;
      }, 80);
    }
  };

  const handleRowTap = () => {
    if (didSwipeRef.current) return;
    if (isRevealed) {
      setOffsetX(0);
      setIsRevealed(false);
    }
  };

  const isPastFullThreshold = offsetX <= FULL_SWIPE_THRESHOLD;

  return (
    <div
      className={`relative overflow-hidden rounded-2xl select-none transition-all duration-200 ${
        isExiting ? 'opacity-0 max-h-0 my-0' : 'max-h-32 opacity-100'
      }`}
    >
      {/* Revealed Swipe-to-Delete Backdrop */}
      <div
        className={`absolute inset-y-0 right-0 flex items-center justify-end rounded-2xl transition-colors duration-150 ${
          isPastFullThreshold ? 'bg-rose-500' : 'bg-rose-700'
        }`}
        style={{ width: '100%' }}
      >
        <button
          type="button"
          data-no-swipe="true"
          onClick={(e) => {
            e.stopPropagation();
            triggerDeleteAction();
          }}
          className="h-full px-4 flex flex-col items-center justify-center gap-0.5 text-white font-bold text-[10px] min-w-[76px] cursor-pointer"
          title="Delete call log"
          aria-label="Confirm delete call log"
        >
          <Trash2
            className={`w-4 h-4 transition-transform ${isPastFullThreshold ? 'scale-125' : ''}`}
          />
          <span>{isPastFullThreshold ? 'Release!' : 'Delete'}</span>
        </button>
      </div>

      {/* Foreground Draggable Call Log Card */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        onClick={handleRowTap}
        style={{
          transform: `translateX(${offsetX}px)`,
          touchAction: 'pan-y',
        }}
        className={`relative z-10 ${
          isDragging ? 'transition-none cursor-grabbing' : 'transition-transform duration-200 ease-out'
        }`}
      >
        {children}
      </div>
    </div>
  );
}
