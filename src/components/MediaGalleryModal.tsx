import { useState, useMemo, useEffect } from 'react';
import {
  X,
  Images,
  Video as VideoIcon,
  Image as ImageIcon,
  Download,
  Calendar,
  Play,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  User as UserIcon,
} from 'lucide-react';
import { ChatMessage } from '../types/chat.ts';

interface MediaGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomName: string;
  messages: ChatMessage[];
  onJumpToMessage: (messageId: string) => void;
}

type MediaFilter = 'all' | 'image' | 'video';

interface MediaItem {
  id: string;
  kind: 'image' | 'video';
  src: string;
  userName: string;
  timestamp: number;
}

function getDateBucketKey(ts: number): string {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateHeading(ts: number): string {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400000;

  if (ts >= todayStart) return 'Today';
  if (ts >= yesterdayStart) return 'Yesterday';

  return new Date(ts).toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function MediaGalleryModal({
  isOpen,
  onClose,
  roomName,
  messages,
  onJumpToMessage,
}: MediaGalleryModalProps) {
  const [activeFilter, setActiveFilter] = useState<MediaFilter>('all');
  const [selectedSender, setSelectedSender] = useState<string>('all');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const allMedia = useMemo<MediaItem[]>(() => {
    const items: MediaItem[] = [];
    for (const m of messages) {
      const isVideo =
        m.type === 'video' ||
        (typeof m.content === 'string' && m.content.startsWith('data:video/'));
      const isImage =
        m.type === 'image' ||
        (typeof m.content === 'string' && m.content.startsWith('data:image/'));

      if (isVideo || isImage) {
        items.push({
          id: m.id,
          kind: isVideo ? 'video' : 'image',
          src: m.content,
          userName: m.userName,
          timestamp: m.timestamp,
        });
      }
    }
    return items.sort((a, b) => b.timestamp - a.timestamp);
  }, [messages]);

  const photoCount = useMemo(
    () => allMedia.filter((item) => item.kind === 'image').length,
    [allMedia]
  );
  const videoCount = useMemo(
    () => allMedia.filter((item) => item.kind === 'video').length,
    [allMedia]
  );

  const uniqueSenders = useMemo(
    () => Array.from(new Set(allMedia.map((m) => m.userName))),
    [allMedia]
  );

  const filteredMedia = useMemo(() => {
    return allMedia.filter((item) => {
      if (activeFilter !== 'all' && item.kind !== activeFilter) return false;
      if (selectedSender !== 'all' && item.userName !== selectedSender) return false;
      return true;
    });
  }, [allMedia, activeFilter, selectedSender]);

  // Group filtered media by calendar date (already sorted newest-first)
  const groupedByDate = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      label: string;
      items: Array<{ item: MediaItem; flatIndex: number }>;
    }> = [];
    const indexMap = new Map<string, number>();

    filteredMedia.forEach((item, flatIndex) => {
      const dateKey = getDateBucketKey(item.timestamp);
      const existingIdx = indexMap.get(dateKey);
      if (existingIdx !== undefined) {
        groups[existingIdx].items.push({ item, flatIndex });
      } else {
        indexMap.set(dateKey, groups.length);
        groups.push({
          dateKey,
          label: formatDateHeading(item.timestamp),
          items: [{ item, flatIndex }],
        });
      }
    });

    return groups;
  }, [filteredMedia]);

  // Reset preview index when filter/modal changes
  useEffect(() => {
    setSelectedIndex(null);
  }, [activeFilter, selectedSender, isOpen]);

  // Keyboard navigation in full-size viewer
  useEffect(() => {
    if (!isOpen || selectedIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedIndex(null);
      } else if (e.key === 'ArrowLeft') {
        setSelectedIndex((prev) =>
          prev !== null && prev > 0 ? prev - 1 : prev
        );
      } else if (e.key === 'ArrowRight') {
        setSelectedIndex((prev) =>
          prev !== null && prev < filteredMedia.length - 1 ? prev + 1 : prev
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, selectedIndex, filteredMedia.length]);

  if (!isOpen) return null;

  const activePreview =
    selectedIndex !== null ? filteredMedia[selectedIndex] || null : null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full sm:h-[88vh] sm:max-w-3xl bg-[#111b21] sm:border sm:border-[#2a3942] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header AppBar */}
        <div className="px-4 sm:px-6 py-4 bg-[#202c33] border-b border-[#2a3942] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#00a884]/15 border border-[#00a884]/30 flex items-center justify-center text-[#00a884] shrink-0">
              <Images className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-white text-base sm:text-lg truncate">
                Media Gallery
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {roomName} · {allMedia.length} shared{' '}
                {allMedia.length === 1 ? 'file' : 'files'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-[#2a3942] transition"
            title="Close Media Gallery"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Tabs & Sender Filter Bar */}
        <div className="px-4 sm:px-6 py-3 bg-[#111b21] border-b border-[#222e35] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                activeFilter === 'all'
                  ? 'bg-[#00a884] text-[#0b141a]'
                  : 'bg-[#202c33] text-slate-300 hover:text-white'
              }`}
            >
              <span>All</span>
              <span className="opacity-80 tabular-nums">{allMedia.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter('image')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                activeFilter === 'image'
                  ? 'bg-[#00a884] text-[#0b141a]'
                  : 'bg-[#202c33] text-slate-300 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Photos</span>
              <span className="opacity-80 tabular-nums">{photoCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter('video')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 ${
                activeFilter === 'video'
                  ? 'bg-[#00a884] text-[#0b141a]'
                  : 'bg-[#202c33] text-slate-300 hover:text-white'
              }`}
            >
              <VideoIcon className="w-3.5 h-3.5" />
              <span>Videos</span>
              <span className="opacity-80 tabular-nums">{videoCount}</span>
            </button>
          </div>

          {uniqueSenders.length > 1 && (
            <div className="flex items-center gap-1.5">
              <UserIcon className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedSender}
                onChange={(e) => setSelectedSender(e.target.value)}
                aria-label="Filter media by sender"
                className="bg-[#202c33] border border-[#2a3942] rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-[#00a884] max-w-[160px] truncate"
              >
                <option value="all">All senders</option>
                {uniqueSenders.map((sender) => (
                  <option key={sender} value={sender}>
                    {sender}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Chronological Media Grid Organized by Date */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-6 bg-[#0b141a]">
          {groupedByDate.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4">
              <div className="w-16 h-16 rounded-3xl bg-[#202c33] border border-[#2a3942] flex items-center justify-center text-slate-400 mb-4">
                {activeFilter === 'video' ? (
                  <VideoIcon className="w-7 h-7" />
                ) : (
                  <Images className="w-7 h-7" />
                )}
              </div>
              <h4 className="text-sm font-semibold text-slate-200">
                No {activeFilter === 'video' ? 'videos' : activeFilter === 'image' ? 'photos' : 'media'} found
              </h4>
              <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                {allMedia.length === 0
                  ? 'Photos and videos shared in this chat room will appear here, grouped by date.'
                  : 'Try switching tabs or clearing the sender filter to view other shared files.'}
              </p>
            </div>
          ) : (
            groupedByDate.map((group) => (
              <section key={group.dateKey} className="space-y-2.5">
                <div className="sticky top-0 z-10 py-1.5 bg-[#0b141a]/95 backdrop-blur-sm flex items-center justify-between border-b border-[#222e35]/80">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#00a884]">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{group.label}</span>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5">
                  {group.items.map(({ item, flatIndex }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedIndex(flatIndex)}
                      className="group relative aspect-square rounded-xl overflow-hidden bg-[#202c33] border border-[#2a3942] hover:border-[#00a884]/70 focus:outline-none focus:ring-2 focus:ring-[#00a884] transition"
                      title={`Shared by ${item.userName} at ${new Date(
                        item.timestamp
                      ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                    >
                      {item.kind === 'video' ? (
                        <>
                          <video
                            src={item.src}
                            preload="metadata"
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/30 flex items-center justify-center group-hover:bg-black/20 transition">
                            <span className="w-9 h-9 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center shadow-lg">
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </span>
                          </div>
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-[10px] font-semibold text-white flex items-center gap-1">
                            <VideoIcon className="w-2.5 h-2.5 text-[#00a884]" />
                            Video
                          </span>
                        </>
                      ) : (
                        <img
                          src={item.src}
                          alt={`Shared by ${item.userName}`}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      )}

                      <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between gap-1 text-[10px] text-slate-200">
                        <span className="truncate font-medium">{item.userName}</span>
                        <span className="shrink-0 tabular-nums text-slate-300">
                          {new Date(item.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>

      {/* Fullscreen Media Item Preview Overlay */}
      {activePreview && (
        <div
          onClick={() => setSelectedIndex(null)}
          className="fixed inset-0 z-[60] bg-black/95 backdrop-blur-md flex flex-col justify-between p-4 animate-in fade-in duration-150"
        >
          {/* Preview Top Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between gap-3 text-white max-w-5xl w-full mx-auto"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{activePreview.userName}</p>
              <p className="text-xs text-slate-400">
                {new Date(activePreview.timestamp).toLocaleString()}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const targetId = activePreview.id;
                  setSelectedIndex(null);
                  onClose();
                  onJumpToMessage(targetId);
                }}
                className="px-3 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition"
                title="Jump to this message in chat"
              >
                <MessageSquare className="w-4 h-4" />
                <span className="hidden sm:inline">View in Chat</span>
              </button>

              <a
                href={activePreview.src}
                download={
                  activePreview.kind === 'video'
                    ? `whatsapp-video-${activePreview.timestamp}.mp4`
                    : `whatsapp-photo-${activePreview.timestamp}.png`
                }
                className="p-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-slate-200 transition"
                title="Download file"
              >
                <Download className="w-5 h-5" />
              </a>

              <button
                type="button"
                onClick={() => setSelectedIndex(null)}
                className="p-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-slate-200 transition"
                title="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Preview Stage */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex-1 flex items-center justify-center my-3 max-w-5xl w-full mx-auto min-h-0"
          >
            {selectedIndex !== null && selectedIndex > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIndex(selectedIndex - 1)}
                className="absolute left-2 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center transition"
                title="Previous media"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {activePreview.kind === 'video' ? (
              <video
                key={activePreview.id}
                src={activePreview.src}
                controls
                autoPlay
                playsInline
                className="max-h-[75vh] max-w-full rounded-2xl border border-white/10 shadow-2xl bg-black"
              />
            ) : (
              <img
                key={activePreview.id}
                src={activePreview.src}
                alt={`Shared by ${activePreview.userName}`}
                className="max-h-[75vh] max-w-full object-contain rounded-2xl border border-white/10 shadow-2xl"
              />
            )}

            {selectedIndex !== null && selectedIndex < filteredMedia.length - 1 && (
              <button
                type="button"
                onClick={() => setSelectedIndex(selectedIndex + 1)}
                className="absolute right-2 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center transition"
                title="Next media"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Footer counter */}
          <div className="text-center text-xs text-slate-400 tabular-nums">
            {(selectedIndex ?? 0) + 1} of {filteredMedia.length}
          </div>
        </div>
      )}
    </div>
  );
}
