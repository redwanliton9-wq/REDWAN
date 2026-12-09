import React, { useState, useRef } from 'react';
import { Archive, ArchiveRestore } from 'lucide-react';

interface SwipeableChatItemProps {
  isArchived?: boolean;
  onSwipeAction: () => void;
  onClick: () => void;
  children: React.ReactNode;
}

export function SwipeableChatItem({
  isArchived = false,
  onSwipeAction,
  onClick,
  children,
}: SwipeableChatItemProps) {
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

  const FULL_SWIPE_THRESHOLD = -96;
  const REVEAL_THRESHOLD = -36;
  const REVEAL_OFFSET = -78;

  const triggerArchiveAction = () => {
    setIsExiting(true);
    setOffsetX(-320);
    setTimeout(() => {
      onSwipeAction();
      setIsExiting(false);
      setOffsetX(0);
      setIsRevealed(false);
    }, 180);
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
        triggerArchiveAction();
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
      setTimeout(() => {
        didSwipeRef.current = false;
      }, 80);
    }
  };

  const handleContentClick = () => {
    if (didSwipeRef.current) return;
    if (isRevealed) {
      setOffsetX(0);
      setIsRevealed(false);
      return;
    }
    onClick();
  };

  const isPastFullThreshold = offsetX <= FULL_SWIPE_THRESHOLD;

  return (
    <div
      className={`relative overflow-hidden select-none transition-all duration-200 ${
        isDragging || isRevealed ? 'rounded-xl' : ''
      } ${
        isExiting ? 'opacity-0 max-h-0 my-0' : 'max-h-24 opacity-100'
      }`}
    >
      {/* Revealed Archive / Unarchive Action Backdrop */}
      <div
        className={`absolute inset-y-0 right-0 flex items-center justify-end rounded-2xl transition-colors duration-150 ${
          isArchived
            ? isPastFullThreshold
              ? 'bg-sky-500'
              : 'bg-sky-700'
            : isPastFullThreshold
            ? 'bg-emerald-500'
            : 'bg-emerald-700'
        }`}
        style={{ width: '100%' }}
      >
        <button
          type="button"
          data-no-swipe="true"
          onClick={(e) => {
            e.stopPropagation();
            triggerArchiveAction();
          }}
          className="h-full px-4 flex flex-col items-center justify-center gap-0.5 text-white font-bold text-[10px] min-w-[78px] cursor-pointer"
          title={isArchived ? 'Unarchive chat' : 'Archive chat'}
        >
          {isArchived ? (
            <>
              <ArchiveRestore
                className={`w-4 h-4 transition-transform ${isPastFullThreshold ? 'scale-125' : ''}`}
              />
              <span>{isPastFullThreshold ? 'Release!' : 'Unarchive'}</span>
            </>
          ) : (
            <>
              <Archive
                className={`w-4 h-4 transition-transform ${isPastFullThreshold ? 'scale-125' : ''}`}
              />
              <span>{isPastFullThreshold ? 'Release!' : 'Archive'}</span>
            </>
          )}
        </button>
      </div>

      {/* Foreground Draggable Chat Row */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        onClick={handleContentClick}
        style={{
          transform: `translateX(${offsetX}px)`,
          touchAction: 'pan-y',
        }}
        className={`relative z-10 group/row ${
          isDragging ? 'transition-none cursor-grabbing' : 'transition-transform duration-200 ease-out'
        }`}
      >
        {children}

        {/* Subtle Desktop Hover Quick-Archive Button (for mouse users who prefer clicking) */}
        <button
          type="button"
          data-no-swipe="true"
          onClick={(e) => {
            e.stopPropagation();
            triggerArchiveAction();
          }}
          className="hidden sm:flex opacity-0 group-hover/row:opacity-100 absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-xl bg-slate-900/90 hover:bg-emerald-600 text-slate-300 hover:text-white border border-slate-700/70 shadow-md transition z-20"
          title={isArchived ? 'Unarchive chat (or swipe left)' : 'Archive chat (or swipe left)'}
        >
          {isArchived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
