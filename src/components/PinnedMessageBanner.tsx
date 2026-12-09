import { Pin, X, ChevronRight, MessageSquare } from 'lucide-react';
import { ChatMessage } from '../types/chat.ts';

interface PinnedMessageBannerProps {
  pinnedMessages: ChatMessage[];
  onScrollToMessage: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
}

export function PinnedMessageBanner({
  pinnedMessages,
  onScrollToMessage,
  onUnpin,
}: PinnedMessageBannerProps) {
  if (!pinnedMessages || pinnedMessages.length === 0) return null;

  const latestPinned = pinnedMessages[pinnedMessages.length - 1];

  return (
    <div className="bg-slate-900/90 border-b border-amber-500/30 px-3 sm:px-6 py-2 flex items-center justify-between text-xs backdrop-blur-md z-10 transition-all animate-in slide-in-from-top-1">
      <div
        onClick={() => onScrollToMessage(latestPinned.id)}
        className="flex items-center gap-2.5 min-w-0 cursor-pointer hover:opacity-90 flex-1 pr-2"
        title="Click to jump to pinned message"
      >
        <div className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center shrink-0">
          <Pin className="w-3.5 h-3.5 fill-amber-400 rotate-45" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-bold text-amber-400 text-[11px] uppercase tracking-wider">
              Pinned Message
            </span>
            {pinnedMessages.length > 1 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-950 text-amber-300 border border-amber-800/40 font-mono">
                +{pinnedMessages.length - 1} more
              </span>
            )}
            <span className="text-[10px] text-slate-400 font-medium truncate">
              {latestPinned.userName}:
            </span>
          </div>

          <p className="text-[11px] text-slate-200 truncate mt-0.5 font-sans">
            {latestPinned.type === 'voice'
              ? '🎙️ Voice Note'
              : latestPinned.type === 'image'
              ? '📷 Image Attachment'
              : latestPinned.content}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onScrollToMessage(latestPinned.id)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition"
          title="Jump to message"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          onClick={() => onUnpin(latestPinned.id)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
          title="Unpin message"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
