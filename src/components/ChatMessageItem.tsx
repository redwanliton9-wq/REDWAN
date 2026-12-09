import { useState, useEffect, useRef } from 'react';
import {
  Smartphone,
  Laptop,
  Globe,
  Smile,
  Check,
  CheckCheck,
  Info,
  Reply,
  Pin,
  Lock,
  Clock,
  Ban,
  Zap,
  Send,
  X,
} from 'lucide-react';
import { ChatMessage, DeviceType } from '../types/chat.ts';
import { VoiceNotePlayer } from './VoiceNotePlayer.tsx';
import { UserAvatar } from './UserAvatar.tsx';
import { decryptRoomText, isEncryptedPayload } from '../utils/crypto.ts';

interface ChatMessageItemProps {
  message: ChatMessage;
  isSelf: boolean;
  onReact: (messageId: string, emoji: string) => void;
  onOpenImage: (url: string) => void;
  onOpenDetails?: (message: ChatMessage) => void;
  onReply?: (message: ChatMessage) => void;
  onQuickReplyMessage?: (message: ChatMessage, phrase: string) => void;
  onTogglePin?: (messageId: string, pinned: boolean) => void;
  onScrollToMessage?: (messageId: string) => void;
  onBlockUser?: (userId: string, userName: string) => void;
  roomPassphrase?: string;
  currentUserName: string;
  searchQuery?: string;
}

const COMMON_EMOJIS = ['👍', '❤️', '😂', '🔥', '👏', '🚀', '🎉'];
const MESSAGE_QUICK_REPLIES = ['OK', 'Will talk later', 'Call you back', 'Got it 👍', 'Thanks!'];

function renderHighlightedText(text: string, query?: string) {
  const trimmed = query?.trim();
  if (!trimmed) return text;

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);

  if (parts.length <= 1) return text;

  return parts.map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark
        key={idx}
        className="bg-amber-300 text-[#0b141a] font-semibold px-0.5 rounded-sm"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function ChatMessageItem({
  message,
  isSelf,
  onReact,
  onOpenImage,
  onOpenDetails,
  onReply,
  onQuickReplyMessage,
  onTogglePin,
  onScrollToMessage,
  onBlockUser,
  roomPassphrase = '',
  currentUserName,
  searchQuery = '',
}: ChatMessageItemProps) {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showQuickReplyMenu, setShowQuickReplyMenu] = useState(false);
  const [isTouchActionsActive, setIsTouchActionsActive] = useState(false);
  const [customQuickText, setCustomQuickText] = useState('');
  const [isTickPopping, setIsTickPopping] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  };
  const isCipherText = message.type === 'text' && isEncryptedPayload(message.content);
  const [decryptedState, setDecryptedState] = useState<{
    text: string;
    decrypted: boolean;
    locked: boolean;
  }>(() => ({
    text: isCipherText ? '🔒 Encrypted message — unlocking...' : message.content,
    decrypted: false,
    locked: isCipherText,
  }));

  useEffect(() => {
    let active = true;
    if (!isCipherText) {
      setDecryptedState({ text: message.content, decrypted: false, locked: false });
      return;
    }
    decryptRoomText(message.content, roomPassphrase, message.roomId).then((res) => {
      if (active) setDecryptedState(res);
    });
    return () => {
      active = false;
    };
  }, [isCipherText, message.content, message.roomId, roomPassphrase]);

  const seenPeers = (message.seenBy || []).filter((s) => s.userId !== message.userId);
  const isRead = seenPeers.length > 0 || message.status === 'seen';
  const isDelivered =
    !isRead &&
    (message.status === 'delivered' ||
      (message.deliveredTo && message.deliveredTo.length > 0));
  const currentStatus: 'sent' | 'delivered' | 'read' = isRead
    ? 'read'
    : isDelivered
    ? 'delivered'
    : 'sent';

  const prevStatusRef = useRef<'sent' | 'delivered' | 'read'>(currentStatus);

  useEffect(() => {
    const prev = prevStatusRef.current;
    if (prev !== currentStatus) {
      prevStatusRef.current = currentStatus;
      if (currentStatus === 'delivered' || currentStatus === 'read') {
        setIsTickPopping(true);
        const timer = window.setTimeout(() => setIsTickPopping(false), 360);
        return () => clearTimeout(timer);
      }
    }
  }, [currentStatus]);

  // System notification style
  if (message.type === 'system') {
    return (
      <div id={`msg-${message.id}`} className="flex justify-center my-3">
        <span className="text-[11px] font-medium bg-slate-900/80 text-slate-400 border border-slate-800/80 px-3.5 py-1 rounded-full shadow-sm max-w-[90%] text-center">
          {message.content}
        </span>
      </div>
    );
  }

  const formatTime = (ts: number) => {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getDeviceIcon = (dtype: DeviceType) => {
    switch (dtype) {
      case 'android':
      case 'mobile':
        return <span title="Sent from Android"><Smartphone className="w-3 h-3 text-emerald-400" /></span>;
      case 'windows':
      case 'desktop':
        return <span title="Sent from Windows"><Laptop className="w-3 h-3 text-sky-400" /></span>;
      default:
        return <span title="Sent from Web"><Globe className="w-3 h-3 text-indigo-400" /></span>;
    }
  };

  const reactions = message.reactions || {};
  const activeReactions = Object.entries(reactions).filter(([_, users]) => users.length > 0);

  const getStatusDisplay = () => {
    if (isRead) {
      const names = seenPeers.map((s) => s.userName).join(', ');
      return {
        icon: (
          <CheckCheck
            data-status="read"
            className="w-4 h-4 text-[#53bdeb] stroke-[2.5] drop-shadow-[0_0_3px_rgba(83,189,235,0.45)] transition-colors duration-300"
          />
        ),
        tooltip: names ? `Read by ${names}` : 'Read',
        label: 'Read',
        colorClass: 'text-[#53bdeb]',
      };
    }
    if (isDelivered) {
      const count = message.deliveredTo?.length || 1;
      return {
        icon: (
          <CheckCheck
            data-status="delivered"
            className="w-4 h-4 text-slate-400 stroke-[2] transition-colors duration-300"
          />
        ),
        tooltip: `Delivered to ${count} participant(s) (Unread)`,
        label: 'Delivered',
        colorClass: 'text-slate-400',
      };
    }
    return {
      icon: (
        <Check
          data-status="sent"
          className="w-3.5 h-3.5 text-slate-400 stroke-[2] transition-colors duration-300"
        />
      ),
      tooltip: 'Sent (Awaiting participants)',
      label: 'Sent',
      colorClass: 'text-slate-400',
    };
  };

  const statusInfo = getStatusDisplay();

  return (
    <div
      id={`msg-${message.id}`}
      className={`group relative flex gap-2 sm:gap-2.5 my-2 transition-all ${
        isSelf ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Avatar (WhatsApp circular profile photo or initials) */}
      <UserAvatar
        name={message.userName}
        avatarColor={message.userAvatarColor || '#00a884'}
        avatarUrl={message.userAvatarUrl}
        sizeClass="w-8 h-8 mt-0.5"
        textClass="text-xs"
      />

      <div className={`max-w-[85%] sm:max-w-[70%] flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
        {/* Header: Sender name, device badge, pinned tag */}
        <div className="flex items-center gap-1.5 mb-0.5 px-1 text-[11px] text-slate-400 flex-wrap">
          <span className="font-semibold text-emerald-300/90">{message.userName}</span>
          <span className="opacity-70">{getDeviceIcon(message.deviceType)}</span>

          {/* Pinned Badge */}
          {message.pinned && (
            <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 bg-amber-950/70 border border-amber-800/40 px-1.5 py-0.2 rounded-md font-medium">
              <Pin className="w-2.5 h-2.5 fill-amber-400" />
              <span>Pinned</span>
            </span>
          )}
        </div>

        {/* Dismiss backdrop for touch long-press actions */}
        {isTouchActionsActive && (
          <div
            className="fixed inset-0 z-10"
            onClick={() => {
              setIsTouchActionsActive(false);
              setShowEmojiPicker(false);
            }}
          />
        )}

        {/* Message Bubble Container */}
        <div
          className={`relative group/bubble ${isTouchActionsActive ? 'z-20' : ''}`}
          onContextMenu={(e) => {
            if (!onQuickReplyMessage) return;
            e.preventDefault();
            setShowEmojiPicker(false);
            setIsTouchActionsActive(false);
            setShowQuickReplyMenu(true);
          }}
          onTouchStart={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest('button, a, input, video, audio')) return;
            const touch = e.touches[0];
            if (!touch) return;
            clearLongPressTimer();
            touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
            longPressTimerRef.current = window.setTimeout(() => {
              setShowQuickReplyMenu(false);
              setShowEmojiPicker(false);
              setIsTouchActionsActive(true);
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(12);
              }
              longPressTimerRef.current = null;
            }, 450);
          }}
          onTouchMove={(e) => {
            const start = touchStartPosRef.current;
            const touch = e.touches[0];
            if (!start || !touch) return;
            if (
              Math.abs(touch.clientX - start.x) > 10 ||
              Math.abs(touch.clientY - start.y) > 10
            ) {
              clearLongPressTimer();
            }
          }}
          onTouchEnd={clearLongPressTimer}
          onTouchCancel={clearLongPressTimer}
        >
          <div
            className={`px-3 py-2 rounded-2xl text-xs sm:text-sm leading-relaxed shadow-sm break-words transition-shadow ${
              isSelf
                ? 'bg-[#005c4b] text-slate-50 rounded-tr-sm border border-emerald-400/15'
                : 'bg-[#202c33] text-slate-100 border border-white/5 rounded-tl-sm'
            } ${isTouchActionsActive ? 'ring-2 ring-[#00a884]/70 shadow-lg' : ''}`}
          >
            {/* WhatsApp-Style Quoted Parent Message */}
            {message.replyTo && (
              <div
                onClick={() => onScrollToMessage?.(message.replyTo!.id)}
                className={`mb-2 p-2 rounded-xl border-l-4 cursor-pointer transition text-left ${
                  isSelf
                    ? 'bg-black/25 border-[#25d366] hover:bg-black/35'
                    : 'bg-black/30 border-[#00a884] hover:bg-black/40'
                }`}
                title="Click to jump to quoted message"
              >
                <div className="flex items-center gap-1 text-[11px] font-bold text-[#25d366]">
                  <Reply className="w-3 h-3 -scale-x-100" />
                  <span>{message.replyTo.userName}</span>
                </div>
                <p className="text-[11px] text-slate-300/90 truncate mt-0.5 font-sans">
                  {message.replyTo.type === 'voice'
                    ? '🎙️ Voice Note'
                    : message.replyTo.type === 'image'
                    ? '📷 Image Attachment'
                    : message.replyTo.type === 'video'
                    ? '🎬 Video Attachment'
                    : message.replyTo.content}
                </p>
              </div>
            )}

            {/* Main Content */}
            {message.type === 'voice' ? (
              <VoiceNotePlayer audioSrc={message.content} duration={message.voiceDuration} />
            ) : message.type === 'image' ? (
              <div className="overflow-hidden rounded-xl border border-white/10 shadow-md">
                <img
                  src={message.content}
                  alt="Chat attachment"
                  onClick={() => onOpenImage(message.content)}
                  className="max-h-64 sm:max-h-80 w-auto rounded-xl cursor-pointer hover:opacity-95 transition object-cover"
                  loading="lazy"
                />
              </div>
            ) : message.type === 'video' ? (
              <div className="overflow-hidden rounded-xl border border-white/10 shadow-md bg-black">
                <video
                  src={message.content}
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-64 sm:max-h-80 w-auto max-w-full rounded-xl"
                />
              </div>
            ) : (
              <div className={decryptedState.locked ? 'text-amber-300/90 italic text-xs flex items-center gap-1.5' : ''}>
                {decryptedState.locked && <Lock className="w-3.5 h-3.5 shrink-0" />}
                <span>{renderHighlightedText(decryptedState.text, searchQuery)}</span>
              </div>
            )}

            {/* Message Footer: Ephemeral/E2EE Badges, Timestamp & Double Checkmarks Read Receipt */}
            <div className="mt-1 flex items-center justify-end gap-1.5 select-none">
              {decryptedState.decrypted && (
                <span
                  title="End-to-end AES-256-GCM encrypted"
                  className="inline-flex items-center text-[10px] text-emerald-300/80"
                >
                  <Lock className="w-2.5 h-2.5" />
                </span>
              )}

              {message.expiresAt && (
                <span
                  title={`Disappearing message · expires at ${formatTime(message.expiresAt)}`}
                  className="inline-flex items-center gap-0.5 text-[10px] text-amber-300/85"
                >
                  <Clock className="w-2.5 h-2.5" />
                </span>
              )}

              <span
                className={`text-[10px] leading-none tabular-nums ${
                  isSelf ? 'text-emerald-100/75' : 'text-slate-400'
                }`}
              >
                {formatTime(message.timestamp)}
              </span>

              {isSelf && (
                <button
                  type="button"
                  onClick={() => onOpenDetails?.(message)}
                  data-seen={isRead ? 'true' : 'false'}
                  data-status={currentStatus}
                  aria-label={statusInfo.tooltip}
                  className="inline-flex items-center hover:opacity-100 transition cursor-pointer leading-none"
                  title={`${statusInfo.tooltip} (Click for details)`}
                >
                  <span
                    className={`inline-flex items-center origin-center ${
                      isTickPopping ? 'animate-tick-pop' : ''
                    }`}
                  >
                    {statusInfo.icon}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Quick Actions Hover / Long-Press Bar (Quick Reply, Reply, Pin, Emoji, Info, Block) */}
          <div
            className={`absolute -top-9 ${
              isSelf ? 'right-0' : 'left-0'
            } transition-all duration-150 z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-[#111b21]/95 backdrop-blur-md border border-[#2a3942] shadow-xl ${
              isTouchActionsActive || showEmojiPicker
                ? 'opacity-100 pointer-events-auto scale-100'
                : 'opacity-0 pointer-events-none scale-95 group-hover/bubble:opacity-100 group-hover/bubble:pointer-events-auto group-hover/bubble:scale-100 group-focus-within/bubble:opacity-100 group-focus-within/bubble:pointer-events-auto group-focus-within/bubble:scale-100'
            }`}
          >
            {onQuickReplyMessage && (
              <button
                type="button"
                onClick={() => {
                  setShowEmojiPicker(false);
                  setIsTouchActionsActive(false);
                  setShowQuickReplyMenu((prev) => !prev);
                }}
                className="p-1.5 rounded-full text-amber-300 hover:bg-slate-800 hover:text-amber-200 transition"
                title="Instant Quick Reply"
                aria-label="Instant Quick Reply"
              >
                <Zap className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsTouchActionsActive(false);
                onReply?.(message);
              }}
              className="p-1.5 rounded-full text-slate-300 hover:bg-slate-800 hover:text-white transition"
              title="Quote & Reply"
              aria-label="Quote and Reply"
            >
              <Reply className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setIsTouchActionsActive(false);
                onTogglePin?.(message.id, !message.pinned);
              }}
              className={`p-1.5 rounded-full hover:bg-slate-800 transition ${
                message.pinned ? 'text-amber-400 bg-amber-950/60' : 'text-slate-300 hover:text-white'
              }`}
              title={message.pinned ? 'Unpin message' : 'Pin to top'}
              aria-label={message.pinned ? 'Unpin message' : 'Pin message'}
            >
              <Pin className={`w-3.5 h-3.5 ${message.pinned ? 'fill-amber-400' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowQuickReplyMenu(false);
                setShowEmojiPicker(!showEmojiPicker);
              }}
              className="p-1.5 rounded-full text-slate-300 hover:bg-slate-800 hover:text-white transition"
              title="Add reaction"
              aria-label="Add reaction"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>

            {onOpenDetails && (
              <button
                type="button"
                onClick={() => {
                  setIsTouchActionsActive(false);
                  setShowEmojiPicker(false);
                  onOpenDetails(message);
                }}
                className="p-1.5 rounded-full text-[#53bdeb] hover:bg-slate-800 hover:text-white transition"
                title="Message info & delivery status"
                aria-label="Message info"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            )}

            {!isSelf && onBlockUser && (
              <button
                type="button"
                onClick={() => {
                  setIsTouchActionsActive(false);
                  onBlockUser(message.userId, message.userName);
                }}
                className="p-1.5 rounded-full text-rose-400 hover:bg-slate-800 hover:text-rose-300 transition"
                title={`Block ${message.userName}`}
                aria-label={`Block ${message.userName}`}
              >
                <Ban className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Emoji Selector Bubble */}
            {showEmojiPicker && (
              <div
                className={`absolute bottom-full mb-1.5 ${
                  isSelf ? 'right-0' : 'left-0'
                } bg-slate-900 border border-slate-700 rounded-2xl p-1.5 flex items-center gap-1 shadow-2xl z-30 animate-in zoom-in-95 duration-150`}
                onMouseLeave={() => setShowEmojiPicker(false)}
              >
                {COMMON_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onReact(message.id, emoji);
                      setShowEmojiPicker(false);
                      setIsTouchActionsActive(false);
                    }}
                    className="p-1.5 hover:bg-slate-800 rounded-xl text-sm hover:scale-125 transition"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Reply Popover (Hover Trigger or Right-Click Context Menu) */}
          {showQuickReplyMenu && onQuickReplyMessage && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShowQuickReplyMenu(false)}
              />
              <div
                className={`absolute bottom-full mb-2 ${
                  isSelf ? 'right-0' : 'left-0'
                } z-40 w-60 rounded-2xl bg-[#1f2c34] border border-[#2f3e46] p-2.5 shadow-2xl animate-in fade-in zoom-in-95 duration-150`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1 truncate">
                    <Zap className="w-3 h-3 shrink-0" />
                    <span className="truncate">Quick reply · {message.userName}</span>
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {onOpenDetails && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowQuickReplyMenu(false);
                          onOpenDetails(message);
                        }}
                        className="p-1 rounded-md text-[#53bdeb] hover:bg-[#2a3942] transition"
                        title="Message info"
                        aria-label="Message info"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowQuickReplyMenu(false)}
                      className="p-0.5 rounded-md text-slate-400 hover:text-white"
                      aria-label="Close quick reply"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {MESSAGE_QUICK_REPLIES.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => {
                        onQuickReplyMessage(message, phrase);
                        setShowQuickReplyMenu(false);
                      }}
                      className="px-2 py-1 rounded-xl bg-[#2a3942] hover:bg-[#00a884] text-slate-100 hover:text-[#0b141a] text-[11px] font-semibold transition"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = customQuickText.trim();
                    if (!trimmed) return;
                    onQuickReplyMessage(message, trimmed);
                    setCustomQuickText('');
                    setShowQuickReplyMenu(false);
                  }}
                  className="flex items-center gap-1 bg-[#111b21] border border-[#2a3942] rounded-xl p-1"
                >
                  <input
                    type="text"
                    value={customQuickText}
                    onChange={(e) => setCustomQuickText(e.target.value)}
                    placeholder="Instant reply..."
                    className="bg-transparent text-xs text-white px-2 py-1 outline-none w-full placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={!customQuickText.trim()}
                    className="p-1 rounded-lg bg-[#00a884] disabled:bg-[#202c33] text-[#0b141a] disabled:text-slate-500 transition shrink-0"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                </form>
              </div>
            </>
          )}
        </div>

        {/* Reactions List */}
        {activeReactions.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap mt-1.5 px-0.5">
            {activeReactions.map(([emoji, users]) => {
              const hasReacted = users.includes(currentUserName);
              return (
                <button
                  key={emoji}
                  onClick={() => onReact(message.id, emoji)}
                  className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 transition border ${
                    hasReacted
                      ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'
                      : 'bg-slate-800/80 border-slate-700/60 text-slate-300 hover:bg-slate-700'
                  }`}
                  title={`${users.join(', ')} reacted with ${emoji}`}
                >
                  <span>{emoji}</span>
                  <span className="text-[10px] font-semibold">{users.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
