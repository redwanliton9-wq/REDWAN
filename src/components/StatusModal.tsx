import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Send,
  Image as ImageIcon,
  Type,
  Palette,
  Trash2,
  Eye,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Lock,
  ShieldCheck,
  Users,
  UserMinus,
  UserCheck,
  Check,
} from 'lucide-react';
import { StatusPrivacyConfig, StatusPrivacyMode, StatusUpdate, User } from '../types/chat.ts';
import { UserAvatar } from './UserAvatar.tsx';

export function formatStatusPrivacyLabel(privacy?: StatusPrivacyConfig): string {
  if (!privacy || privacy.mode === 'contacts') return 'My contacts';
  if (privacy.mode === 'contacts_except') {
    const count = privacy.excludedUserIds.length;
    return count > 0 ? `Contacts except (${count})` : 'My contacts except...';
  }
  const count = privacy.includedUserIds.length;
  return count > 0 ? `Only share with (${count})` : 'Only share with...';
}

const STATUS_BACKGROUNDS = [
  '#005c4b', // Meta WhatsApp Emerald
  '#4f46e5', // Royal Indigo
  '#be123c', // Crimson Rose
  '#b45309', // Warm Amber
  '#0f766e', // Deep Teal
  '#1d4ed8', // Ocean Blue
  '#6d28d9', // Violet
  '#334155', // Charcoal Slate
];

interface StatusComposerModalProps {
  isOpen: boolean;
  initialMode?: 'text' | 'image';
  statusPrivacy?: StatusPrivacyConfig;
  onOpenPrivacySettings?: () => void;
  onClose: () => void;
  onPostStatus: (status: {
    mediaType: 'text' | 'image';
    content: string;
    caption?: string;
    backgroundColor?: string;
  }) => void;
}

export function StatusComposerModal({
  isOpen,
  initialMode = 'text',
  statusPrivacy,
  onOpenPrivacySettings,
  onClose,
  onPostStatus,
}: StatusComposerModalProps) {
  const [mode, setMode] = useState<'text' | 'image'>(initialMode);
  const [textContent, setTextContent] = useState('');
  const [bgIndex, setBgIndex] = useState(0);
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError('');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Status photo must be under 5MB.');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onloadend = () => {
      setImageDataUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = () => {
    if (mode === 'text') {
      if (!textContent.trim()) {
        setError('Write something to share on your status.');
        return;
      }
      onPostStatus({
        mediaType: 'text',
        content: textContent.trim(),
        backgroundColor: STATUS_BACKGROUNDS[bgIndex],
      });
      setTextContent('');
      onClose();
    } else {
      if (!imageDataUrl) {
        setError('Select a photo to share on your status.');
        return;
      }
      onPostStatus({
        mediaType: 'image',
        content: imageDataUrl,
        caption: caption.trim() || undefined,
      });
      setImageDataUrl('');
      setCaption('');
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-md rounded-3xl bg-[#111b21] border border-[#222e35] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#222e35] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-slate-300 hover:text-white hover:bg-[#202c33] transition"
            >
              <X className="w-5 h-5" />
            </button>
            <div>
              <h3 className="text-sm font-bold text-white">Create Status</h3>
              <p className="text-[11px] text-slate-400">Disappears after 24 hours</p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-[#202c33] p-1 rounded-xl border border-[#2a3942]">
            <button
              type="button"
              onClick={() => {
                setMode('text');
                setError('');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                mode === 'text' ? 'bg-[#00a884] text-[#0b141a]' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Text</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('image');
                setError('');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                mode === 'image' ? 'bg-[#00a884] text-[#0b141a]' : 'text-slate-300 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Photo</span>
            </button>
          </div>
        </div>

        {/* Canvas Preview */}
        {mode === 'text' ? (
          <div
            className="relative h-72 sm:h-80 flex flex-col items-center justify-center p-6 transition-colors duration-300"
            style={{ backgroundColor: STATUS_BACKGROUNDS[bgIndex] }}
          >
            <textarea
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              placeholder="Type a status..."
              maxLength={400}
              rows={4}
              autoFocus
              className="w-full bg-transparent text-white placeholder-white/60 text-center text-xl sm:text-2xl font-bold resize-none outline-none leading-snug"
            />

            <button
              type="button"
              onClick={() => setBgIndex((prev) => (prev + 1) % STATUS_BACKGROUNDS.length)}
              className="absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-black/35 hover:bg-black/50 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm transition"
              title="Change background color"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Color</span>
            </button>
          </div>
        ) : (
          <div className="p-4 space-y-3 bg-[#0b141a]">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImagePick}
              className="hidden"
            />
            {imageDataUrl ? (
              <div className="relative rounded-2xl overflow-hidden bg-black border border-[#222e35]">
                <img
                  src={imageDataUrl}
                  alt="Status preview"
                  className="w-full h-56 object-contain"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/70 text-white text-xs font-semibold hover:bg-black transition"
                >
                  Change Photo
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-52 rounded-2xl border-2 border-dashed border-[#2a3942] hover:border-[#00a884] bg-[#111b21] flex flex-col items-center justify-center gap-2 text-slate-300 hover:text-white transition"
              >
                <div className="w-12 h-12 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <span className="text-xs font-semibold">Tap to pick a photo from device</span>
                <span className="text-[11px] text-slate-500">JPG, PNG, WebP under 5MB</span>
              </button>
            )}

            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption (optional)..."
              maxLength={200}
              className="w-full bg-[#202c33] border border-[#2a3942] focus:border-[#00a884] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-400 outline-none"
            />
          </div>
        )}

        {error && (
          <div className="px-4 py-2 bg-rose-500/15 border-t border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-3 bg-[#111b21] border-t border-[#222e35] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenPrivacySettings?.()}
            className="text-[11px] text-slate-300 hover:text-white bg-[#202c33] hover:bg-[#2a3942] border border-[#2a3942] px-2.5 py-1.5 rounded-full flex items-center gap-1.5 transition truncate"
            title="Configure who can see my status updates"
          >
            <Lock className="w-3 h-3 text-[#00a884] shrink-0" />
            <span className="truncate">{formatStatusPrivacyLabel(statusPrivacy)}</span>
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-4 py-2 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold flex items-center gap-1.5 shadow-lg transition active:scale-95 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Post Status</span>
          </button>
        </div>
      </div>
    </div>
  );
}

const QUICK_STATUS_EMOJIS = ['❤️', '😂', '😮', '😢', '🙏', '🔥', '👏', '🎉'];

interface StatusViewerModalProps {
  statuses: StatusUpdate[];
  initialIndex?: number;
  currentUserId: string;
  onClose: () => void;
  onViewStatus: (statusId: string, emoji?: string) => void;
  onReactStatus?: (statusId: string, emoji: string) => void;
  onDeleteStatus?: (statusId: string) => void;
}

export function StatusViewerModal({
  statuses,
  initialIndex = 0,
  currentUserId,
  onClose,
  onViewStatus,
  onReactStatus,
  onDeleteStatus,
}: StatusViewerModalProps) {
  const [index, setIndex] = useState(initialIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [floatingEmoji, setFloatingEmoji] = useState<{ id: number; emoji: string } | null>(null);

  useEffect(() => {
    setIndex(Math.min(initialIndex, Math.max(0, statuses.length - 1)));
    setProgress(0);
  }, [initialIndex, statuses.length]);

  const currentStatus = statuses[index];

  useEffect(() => {
    if (!currentStatus) return;
    if (!currentStatus.viewedBy?.includes(currentUserId)) {
      onViewStatus(currentStatus.id);
    }
  }, [currentStatus, currentUserId, onViewStatus]);

  useEffect(() => {
    if (!currentStatus || isPaused) return;
    const durationMs = 5000;
    const stepMs = 50;
    const increment = (stepMs / durationMs) * 100;

    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev + increment >= 100) {
          if (index < statuses.length - 1) {
            setIndex((i) => i + 1);
            return 0;
          } else {
            onClose();
            return 100;
          }
        }
        return prev + increment;
      });
    }, stepMs);

    return () => clearInterval(timer);
  }, [currentStatus, isPaused, index, statuses.length, onClose]);

  if (!currentStatus) return null;

  const isOwn = currentStatus.userId === currentUserId;
  const viewCount = Math.max(0, (currentStatus.viewedBy?.length || 1) - 1);
  const myReaction = currentStatus.reactions?.find((r) => r.userId === currentUserId)?.emoji;

  const groupedReactions = Array.from(
    (currentStatus.reactions || []).reduce((map, r) => {
      const curr = map.get(r.emoji) || { count: 0, reactedByMe: false, names: [] as string[] };
      curr.count += 1;
      if (r.userId === currentUserId) curr.reactedByMe = true;
      curr.names.push(r.userName);
      map.set(r.emoji, curr);
      return map;
    }, new Map<string, { count: number; reactedByMe: boolean; names: string[] }>())
  );

  const handleQuickReact = (emoji: string) => {
    if (onReactStatus) {
      onReactStatus(currentStatus.id, emoji);
    } else {
      onViewStatus(currentStatus.id, emoji);
    }
    if (myReaction !== emoji) {
      const burstId = Date.now();
      setFloatingEmoji({ id: burstId, emoji });
      window.setTimeout(() => {
        setFloatingEmoji((curr) => (curr?.id === burstId ? null : curr));
      }, 900);
    }
  };

  const handlePrev = () => {
    setProgress(0);
    if (index > 0) setIndex((i) => i - 1);
  };

  const handleNext = () => {
    setProgress(0);
    if (index < statuses.length - 1) {
      setIndex((i) => i + 1);
    } else {
      onClose();
    }
  };

  const formatTimeAgo = (ts: number) => {
    const mins = Math.floor((Date.now() - ts) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ago`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col select-none animate-in fade-in duration-150">
      {/* Top Segmented Progress Bars */}
      <div className="pt-3 px-3 sm:px-6 max-w-2xl w-full mx-auto space-y-3 z-20">
        <div className="flex items-center gap-1.5">
          {statuses.map((st, idx) => {
            const width = idx < index ? 100 : idx === index ? progress : 0;
            return (
              <div
                key={st.id}
                className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden"
              >
                <div
                  className="h-full bg-white transition-all duration-75"
                  style={{ width: `${width}%` }}
                />
              </div>
            );
          })}
        </div>

        {/* Header Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar
              name={currentStatus.userName}
              avatarColor={currentStatus.userAvatarColor}
              avatarUrl={currentStatus.userAvatarUrl}
              sizeClass="w-9 h-9 ring-2 ring-[#00a884]"
              textClass="text-xs"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">
                {isOwn ? 'My Status' : currentStatus.userName}
              </p>
              <p className="text-[11px] text-white/70">
                {formatTimeAgo(currentStatus.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
              title={isPaused ? 'Resume' : 'Pause'}
            >
              {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            {isOwn && onDeleteStatus && (
              <button
                type="button"
                onClick={() => {
                  onDeleteStatus(currentStatus.id);
                  if (statuses.length <= 1) {
                    onClose();
                  } else if (index >= statuses.length - 1) {
                    setIndex((i) => Math.max(0, i - 1));
                  }
                }}
                className="p-2 rounded-full bg-rose-500/20 hover:bg-rose-500/40 text-rose-200 transition"
                title="Delete status"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Status Content */}
      <div
        className="flex-1 relative flex items-center justify-center p-4 sm:p-8 overflow-hidden"
        style={
          currentStatus.mediaType === 'text'
            ? { backgroundColor: currentStatus.backgroundColor || '#005c4b' }
            : undefined
        }
      >
        {currentStatus.mediaType === 'text' ? (
          <p className="max-w-xl text-center text-2xl sm:text-3xl font-bold text-white leading-relaxed break-words">
            {currentStatus.content}
          </p>
        ) : (
          <div className="max-w-3xl max-h-full flex flex-col items-center justify-center">
            <img
              src={currentStatus.content}
              alt="Status media"
              className="max-h-[75vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />
            {currentStatus.caption && (
              <p className="mt-4 px-4 py-2 rounded-2xl bg-black/60 text-white text-sm text-center max-w-lg">
                {currentStatus.caption}
              </p>
            )}
          </div>
        )}

        {/* Floating Emoji Reaction Burst */}
        {floatingEmoji && (
          <div
            key={floatingEmoji.id}
            className="pointer-events-none absolute inset-0 flex items-center justify-center z-30 animate-in zoom-in-50 fade-in duration-200"
          >
            <span className="text-6xl drop-shadow-2xl scale-110">{floatingEmoji.emoji}</span>
          </div>
        )}

        {/* Left/Right Navigation Tap Zones */}
        {index > 0 && (
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/40 hover:bg-black/70 text-white transition"
            aria-label="Previous status"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <button
          type="button"
          onClick={handleNext}
          className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/40 hover:bg-black/70 text-white transition"
          aria-label="Next status"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>

      {/* Bottom Quick Reactions & View Count / Privacy Info Bar */}
      <div className="pb-5 pt-2 px-4 flex flex-col items-center justify-center gap-2.5 z-20">
        {groupedReactions.length > 0 && (
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {groupedReactions.map(([emoji, info]) => (
              <span
                key={emoji}
                title={info.names.join(', ')}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1 backdrop-blur-sm border ${
                  info.reactedByMe
                    ? 'bg-[#00a884]/25 border-[#00a884]/60 text-white'
                    : 'bg-white/10 border-white/15 text-white/90'
                }`}
              >
                <span>{emoji}</span>
                <span className="tabular-nums text-[11px]">{info.count}</span>
              </span>
            ))}
          </div>
        )}

        {!isOwn && (
          <div className="flex items-center gap-1.5 bg-[#111b21]/85 border border-white/15 backdrop-blur-md px-3 py-1.5 rounded-full shadow-2xl flex-wrap justify-center">
            {QUICK_STATUS_EMOJIS.map((emoji) => {
              const isSelected = myReaction === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleQuickReact(emoji)}
                  className={`w-9 h-9 rounded-full text-lg flex items-center justify-center transition hover:scale-125 active:scale-95 ${
                    isSelected
                      ? 'bg-[#00a884]/30 ring-2 ring-[#00a884] scale-110'
                      : 'hover:bg-white/15'
                  }`}
                  title={isSelected ? `Remove ${emoji} reaction` : `React with ${emoji}`}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-center gap-2 flex-wrap">
          {isOwn ? (
            <>
              <div className="px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-sm text-white text-xs font-semibold flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-[#00a884]" />
                <span>
                  {viewCount} {viewCount === 1 ? 'view' : 'views'}
                </span>
              </div>
              <div className="px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-sm text-white/85 text-[11px] font-medium flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-[#00a884]" />
                <span>
                  {currentStatus.privacyMode === 'contacts_except'
                    ? `Hidden from ${currentStatus.excludedUserIds?.length || 0}`
                    : currentStatus.privacyMode === 'only_share_with'
                    ? `Only ${currentStatus.includedUserIds?.length || 0} selected`
                    : 'My contacts'}
                </span>
              </div>
            </>
          ) : (
            <span className="text-[11px] text-white/60">
              {myReaction ? `Reacted ${myReaction} · Tap an emoji to change` : 'Tap an emoji to react quickly'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

interface StatusPrivacyModalProps {
  isOpen: boolean;
  privacy: StatusPrivacyConfig;
  peers: User[];
  onSave: (next: StatusPrivacyConfig) => void;
  onClose: () => void;
}

export function StatusPrivacyModal({
  isOpen,
  privacy,
  peers,
  onSave,
  onClose,
}: StatusPrivacyModalProps) {
  const [draftMode, setDraftMode] = useState<StatusPrivacyMode>(privacy.mode);
  const [excludedIds, setExcludedIds] = useState<string[]>(privacy.excludedUserIds);
  const [includedIds, setIncludedIds] = useState<string[]>(privacy.includedUserIds);

  useEffect(() => {
    if (isOpen) {
      setDraftMode(privacy.mode);
      setExcludedIds(privacy.excludedUserIds);
      setIncludedIds(privacy.includedUserIds);
    }
  }, [isOpen, privacy]);

  if (!isOpen) return null;

  const togglePeerId = (userId: string) => {
    if (draftMode === 'contacts_except') {
      setExcludedIds((prev) =>
        prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
      );
    } else if (draftMode === 'only_share_with') {
      setIncludedIds((prev) =>
        prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
      );
    }
  };

  const handleSave = () => {
    onSave({
      mode: draftMode,
      excludedUserIds: excludedIds,
      includedUserIds: includedIds,
    });
    onClose();
  };

  const showPeerPicker = draftMode === 'contacts_except' || draftMode === 'only_share_with';
  const activeSelectedIds = draftMode === 'contacts_except' ? excludedIds : includedIds;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-md rounded-3xl bg-[#111b21] border border-[#222e35] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[#222e35] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Status privacy</h3>
              <p className="text-[11px] text-slate-400">Who can see my status updates</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-[#202c33] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Options */}
        <div className="p-4 space-y-2.5 overflow-y-auto flex-1">
          <button
            type="button"
            onClick={() => setDraftMode('contacts')}
            className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition ${
              draftMode === 'contacts'
                ? 'bg-[#00a884]/15 border-[#00a884]/50 text-white'
                : 'bg-[#182229] border-[#222e35] text-slate-200 hover:bg-[#202c33]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Users className="w-4 h-4 text-[#00a884] shrink-0" />
              <div>
                <p className="text-xs font-bold">My contacts</p>
                <p className="text-[11px] text-slate-400">
                  Share with all participants in your rooms
                </p>
              </div>
            </div>
            <div
              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                draftMode === 'contacts' ? 'border-[#00a884] bg-[#00a884]' : 'border-slate-500'
              }`}
            >
              {draftMode === 'contacts' && <Check className="w-3 h-3 text-[#0b141a] stroke-[3]" />}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDraftMode('contacts_except')}
            className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition ${
              draftMode === 'contacts_except'
                ? 'bg-[#00a884]/15 border-[#00a884]/50 text-white'
                : 'bg-[#182229] border-[#222e35] text-slate-200 hover:bg-[#202c33]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <UserMinus className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <p className="text-xs font-bold">
                  My contacts except...
                  {excludedIds.length > 0 && (
                    <span className="ml-1.5 text-[10px] text-amber-300 font-semibold">
                      ({excludedIds.length} excluded)
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-400">
                  Hide status updates from selected participants
                </p>
              </div>
            </div>
            <div
              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                draftMode === 'contacts_except' ? 'border-[#00a884] bg-[#00a884]' : 'border-slate-500'
              }`}
            >
              {draftMode === 'contacts_except' && (
                <Check className="w-3 h-3 text-[#0b141a] stroke-[3]" />
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDraftMode('only_share_with')}
            className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition ${
              draftMode === 'only_share_with'
                ? 'bg-[#00a884]/15 border-[#00a884]/50 text-white'
                : 'bg-[#182229] border-[#222e35] text-slate-200 hover:bg-[#202c33]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <div>
                <p className="text-xs font-bold">
                  Only share with...
                  {includedIds.length > 0 && (
                    <span className="ml-1.5 text-[10px] text-sky-300 font-semibold">
                      ({includedIds.length} selected)
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-400">
                  Only selected participants can view your status
                </p>
              </div>
            </div>
            <div
              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                draftMode === 'only_share_with' ? 'border-[#00a884] bg-[#00a884]' : 'border-slate-500'
              }`}
            >
              {draftMode === 'only_share_with' && (
                <Check className="w-3 h-3 text-[#0b141a] stroke-[3]" />
              )}
            </div>
          </button>

          {/* Participant Picker when 'contacts_except' or 'only_share_with' is chosen */}
          {showPeerPicker && (
            <div className="pt-2 space-y-2">
              <p className="px-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                {draftMode === 'contacts_except'
                  ? 'Select contacts to hide from'
                  : 'Select contacts to share with'}
              </p>

              {peers.length === 0 ? (
                <div className="p-4 rounded-2xl bg-[#182229] border border-[#222e35] text-center text-[11px] text-slate-400">
                  No other participants currently online in this room. Your selection rule will apply when peers join.
                </div>
              ) : (
                <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                  {peers.map((peer) => {
                    const isChecked = activeSelectedIds.includes(peer.id);
                    return (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => togglePeerId(peer.id)}
                        className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition ${
                          isChecked
                            ? draftMode === 'contacts_except'
                              ? 'bg-amber-500/15 border border-amber-500/40'
                              : 'bg-[#00a884]/15 border border-[#00a884]/40'
                            : 'bg-[#182229] hover:bg-[#202c33] border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            name={peer.name}
                            avatarColor={peer.avatarColor || '#00a884'}
                            avatarUrl={peer.avatarUrl}
                            sizeClass="w-8 h-8"
                            textClass="text-xs"
                          />
                          <span className="text-xs font-semibold text-white truncate">
                            {peer.name}
                          </span>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            isChecked
                              ? draftMode === 'contacts_except'
                                ? 'bg-amber-500 border-amber-500 text-[#0b141a]'
                                : 'bg-[#00a884] border-[#00a884] text-[#0b141a]'
                              : 'border-slate-500'
                          }`}
                        >
                          {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-500 px-1 pt-1 leading-relaxed">
            Changes to your privacy settings will apply to new status updates you post.
          </p>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#222e35] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-slate-200 text-xs font-semibold transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold transition shadow"
          >
            Save Privacy
          </button>
        </div>
      </div>
    </div>
  );
}
