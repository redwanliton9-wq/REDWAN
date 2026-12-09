import { useState, useEffect } from 'react';
import { X, Check, Palette, RotateCcw, Sparkles } from 'lucide-react';
import { ChatBackgroundId } from '../types/chat.ts';
import { CHAT_BACKGROUNDS, getChatBackgroundClass } from '../constants/chatBackgrounds.ts';

interface WallpaperPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomName: string;
  currentBackground: ChatBackgroundId;
  hasRoomOverride: boolean;
  onSelectRoomBackground: (bg: ChatBackgroundId) => void;
  onResetRoomBackground: () => void;
  onApplyToAllRooms: (bg: ChatBackgroundId) => void;
}

export function WallpaperPickerModal({
  isOpen,
  onClose,
  roomName,
  currentBackground,
  hasRoomOverride,
  onSelectRoomBackground,
  onResetRoomBackground,
  onApplyToAllRooms,
}: WallpaperPickerModalProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'pattern' | 'solid'>('all');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredBackgrounds =
    categoryFilter === 'all'
      ? CHAT_BACKGROUNDS
      : CHAT_BACKGROUNDS.filter((bg) => bg.category === categoryFilter);

  const activeOption =
    CHAT_BACKGROUNDS.find((bg) => bg.id === currentBackground) || CHAT_BACKGROUNDS[0];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallpaper-picker-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[#111b21] border border-[#222e35] shadow-2xl p-5 sm:p-6 text-slate-100 animate-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#222e35] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#00a884]/15 border border-[#00a884]/35 text-[#00a884] flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="wallpaper-picker-title" className="text-base font-bold text-white truncate">
                Change Wallpaper
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {roomName} · {activeOption.label}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallpaper picker"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-full text-slate-400 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Mini-Chat Preview */}
        <div
          className={`mt-4 rounded-2xl border border-[#222e35] p-3.5 space-y-2 shrink-0 transition-all duration-300 ${getChatBackgroundClass(
            currentBackground
          )}`}
        >
          <div className="flex justify-start">
            <div className="max-w-[78%] px-3 py-1.5 rounded-xl rounded-tl-sm bg-[#202c33] text-slate-100 text-xs shadow-sm border border-white/5">
              <span>Hey! How does this wallpaper look?</span>
              <span className="ml-2 text-[10px] text-slate-400 tabular-nums">10:42</span>
            </div>
          </div>
          <div className="flex justify-end">
            <div className="max-w-[78%] px-3 py-1.5 rounded-xl rounded-tr-sm bg-[#005c4b] text-slate-50 text-xs shadow-sm border border-emerald-400/15">
              <span>Clean and crisp for {roomName}!</span>
              <span className="ml-2 text-[10px] text-emerald-100/75 tabular-nums">10:43</span>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 p-1 bg-[#0b141a] border border-[#222e35] rounded-2xl shrink-0 text-xs font-semibold">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'pattern', label: 'Patterns' },
              { id: 'solid', label: 'Solid Colors' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`min-h-[36px] py-1.5 px-2 rounded-xl transition whitespace-nowrap ${
                categoryFilter === tab.id
                  ? 'bg-[#00a884] text-[#0b141a] shadow-sm'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Color & Pattern Grid */}
        <div className="mt-3 flex-1 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-2.5">
            {filteredBackgrounds.map((bg) => {
              const isSelected = currentBackground === bg.id;
              return (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => onSelectRoomBackground(bg.id)}
                  aria-pressed={isSelected}
                  className={`rounded-2xl overflow-hidden border text-left transition active:scale-[0.98] ${
                    isSelected
                      ? 'border-[#00a884] ring-2 ring-[#00a884]/35'
                      : 'border-[#222e35] hover:border-slate-500'
                  }`}
                >
                  <div className={`h-16 w-full ${bg.className} flex items-start justify-end p-2`}>
                    {isSelected && (
                      <span className="w-5 h-5 rounded-full bg-[#00a884] text-[#0b141a] flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <div className="bg-[#0b141a] px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {bg.label}
                    </span>
                    <span className="text-[10px] text-slate-400 capitalize shrink-0">
                      {bg.category}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-4 pt-3 border-t border-[#222e35] flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-2">
            {hasRoomOverride && (
              <button
                type="button"
                onClick={onResetRoomBackground}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
                title="Revert this room to your default wallpaper"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-300" />
                <span>Default</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onApplyToAllRooms(currentBackground)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
              title="Set this wallpaper as the default for all rooms"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#00a884]" />
              <span>Set for All</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold transition shadow-md ml-auto"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
