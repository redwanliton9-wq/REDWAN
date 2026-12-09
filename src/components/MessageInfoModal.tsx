import { useState, useMemo, useEffect } from 'react';
import {
  X,
  Check,
  CheckCheck,
  Eye,
  Smartphone,
  Laptop,
  Globe,
  UserCheck,
  Hourglass,
  Smile,
  Lock,
} from 'lucide-react';
import { ChatMessage, DeviceType, User } from '../types/chat.ts';
import { UserAvatar } from './UserAvatar.tsx';
import { decryptRoomText, isEncryptedPayload } from '../utils/crypto.ts';

interface MessageInfoModalProps {
  message: ChatMessage | null;
  onClose: () => void;
  currentUserId: string;
  roomUsers?: User[];
  roomPassphrase?: string;
}

export function MessageInfoModal({
  message,
  onClose,
  currentUserId,
  roomUsers = [],
  roomPassphrase = '',
}: MessageInfoModalProps) {
  const [activeTab, setActiveTab] = useState<'summary' | 'read' | 'delivered' | 'reactions'>('summary');
  const [decryptedPreview, setDecryptedPreview] = useState<{
    text: string;
    decrypted: boolean;
    locked: boolean;
  }>({ text: '', decrypted: false, locked: false });

  useEffect(() => {
    setActiveTab('summary');
  }, [message?.id]);

  useEffect(() => {
    if (!message) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  useEffect(() => {
    let active = true;
    if (!message) {
      setDecryptedPreview({ text: '', decrypted: false, locked: false });
      return;
    }
    if (message.type !== 'text' || !isEncryptedPayload(message.content)) {
      setDecryptedPreview({ text: message.content, decrypted: false, locked: false });
      return;
    }
    decryptRoomText(message.content, roomPassphrase, message.roomId).then((res) => {
      if (active) setDecryptedPreview(res);
    });
    return () => {
      active = false;
    };
  }, [message, roomPassphrase]);

  const formatExactTime = (ts: number) => {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const formatExactDateTime = (ts: number) => {
    return new Date(ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const formatRelativeTime = (ts: number) => {
    const diffSecs = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSecs < 10) return 'Just now';
    if (diffSecs < 60) return `${diffSecs}s ago`;
    const diffMins = Math.floor(diffSecs / 60);
    if (diffMins < 60) return `${diffMins}m ago`;
    return formatExactTime(ts);
  };

  const getDeviceIcon = (dtype?: DeviceType) => {
    switch (dtype) {
      case 'android':
      case 'mobile':
        return (
          <span title="Android Device" className="inline-flex">
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
          </span>
        );
      case 'windows':
      case 'desktop':
        return (
          <span title="Windows PC" className="inline-flex">
            <Laptop className="w-3.5 h-3.5 text-sky-400" />
          </span>
        );
      default:
        return (
          <span title="Web Browser" className="inline-flex">
            <Globe className="w-3.5 h-3.5 text-indigo-400" />
          </span>
        );
    }
  };

  // Build normalized Read by & Delivered to lists for group chats
  const {
    readByList,
    deliveredPendingList,
    allDeliveredList,
    totalAudience,
    readPercentage,
    isDelivered,
    isRead,
  } = useMemo(() => {
    if (!message) {
      return {
        readByList: [],
        deliveredPendingList: [],
        allDeliveredList: [],
        totalAudience: 1,
        readPercentage: 0,
        isDelivered: false,
        isRead: false,
      };
    }

    const otherRoomUsers = roomUsers.filter((u) => u.id !== message.userId);
    const roomUserMap = new Map<string, User>(roomUsers.map((u) => [u.id, u]));

    // 1. Specific 'Read by' list from message.seenBy (excluding sender)
    const seenReceipts = (message.seenBy || [])
      .filter((s) => s.userId !== message.userId)
      .sort((a, b) => b.seenAt - a.seenAt);

    const readByList = seenReceipts.map((receipt) => {
      const matchedUser = roomUserMap.get(receipt.userId);
      return {
        userId: receipt.userId,
        userName: matchedUser?.name || receipt.userName,
        avatarColor: matchedUser?.avatarColor || '#00a884',
        avatarUrl: matchedUser?.avatarUrl,
        deviceType: matchedUser?.deviceType,
        seenAt: receipt.seenAt,
      };
    });

    const readIdSet = new Set(readByList.map((r) => r.userId));

    // 2. Specific 'Delivered to' user IDs (from message.deliveredTo + anyone in seenBy + active peers)
    const rawDeliveredIds = new Set<string>(
      (message.deliveredTo || []).filter((id) => id !== message.userId)
    );
    readIdSet.forEach((id) => rawDeliveredIds.add(id));

    const resolveParticipant = (uid: string) => {
      const matched = roomUserMap.get(uid);
      const readEntry = readByList.find((r) => r.userId === uid);
      return {
        userId: uid,
        userName: matched?.name || readEntry?.userName || `Participant (${uid.slice(-4)})`,
        avatarColor: matched?.avatarColor || '#64748b',
        avatarUrl: matched?.avatarUrl,
        deviceType: matched?.deviceType,
        hasRead: readIdSet.has(uid),
        seenAt: readEntry?.seenAt,
      };
    };

    const allDeliveredList = Array.from(rawDeliveredIds).map(resolveParticipant);

    // Delivered-but-unread users (includes explicitly deliveredTo peers & active room peers not yet in seenBy)
    const pendingDeliveredIdSet = new Set<string>();
    allDeliveredList.forEach((u) => {
      if (!u.hasRead) pendingDeliveredIdSet.add(u.userId);
    });
    otherRoomUsers.forEach((u) => {
      if (!readIdSet.has(u.id)) pendingDeliveredIdSet.add(u.id);
    });

    const deliveredPendingList = Array.from(pendingDeliveredIdSet).map(resolveParticipant);

    const audienceCount = Math.max(
      1,
      otherRoomUsers.length || allDeliveredList.length || readByList.length || 1
    );
    const pct = Math.min(100, Math.round((readByList.length / audienceCount) * 100));

    return {
      readByList,
      deliveredPendingList,
      allDeliveredList,
      totalAudience: audienceCount,
      readPercentage: pct,
      isDelivered: allDeliveredList.length > 0 || message.status === 'delivered' || readByList.length > 0,
      isRead: readByList.length > 0 || message.status === 'seen',
    };
  }, [message, roomUsers]);

  if (!message) return null;

  // Reactions calculations grouped by emoji
  const reactionsMap = message.reactions || {};
  const reactionGroups = Object.entries(reactionsMap).filter(([_, users]) => users.length > 0);
  const totalReactionsCount = reactionGroups.reduce((acc, [_, users]) => acc + users.length, 0);

  // Circular progress metrics
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (readPercentage / 100) * circumference;

  const messagePreviewText =
    message.type === 'voice'
      ? '🎙️ Voice Note'
      : message.type === 'image'
      ? '📷 Image Attachment'
      : message.type === 'video'
      ? '🎬 Video Attachment'
      : decryptedPreview.text || message.content;

  const deliveryStatusBadge = isRead
    ? {
        label: 'Read',
        icon: <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] stroke-[2.5]" />,
        pillClass: 'bg-[#53bdeb]/15 border-[#53bdeb]/40 text-[#53bdeb]',
      }
    : isDelivered
    ? {
        label: 'Delivered',
        icon: <CheckCheck className="w-3.5 h-3.5 text-emerald-300 stroke-[2]" />,
        pillClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
      }
    : {
        label: 'Sent',
        icon: <Check className="w-3.5 h-3.5 text-slate-300 stroke-[2]" />,
        pillClass: 'bg-slate-800 border-slate-700 text-slate-300',
      };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="message-info-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-[#111b21]/95 border border-[#222e35] rounded-3xl w-full max-w-md p-5 sm:p-6 shadow-2xl relative animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-[#53bdeb] flex items-center justify-center">
              <CheckCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 id="message-info-title" className="font-bold text-slate-100 text-base">
                Message Info
              </h3>
              <p className="text-xs text-slate-400">Delivery status &amp; exact timestamps</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message info"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Message preview snippet + Status Badge + Exact Timestamp */}
        <div className="my-3 p-3 bg-[#0b141a]/90 border border-[#222e35] rounded-2xl shrink-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-slate-200 line-clamp-2 italic font-sans flex-1">
              {decryptedPreview.locked && <Lock className="w-3 h-3 inline mr-1 text-amber-300" />}
              &ldquo;{messagePreviewText}&rdquo;
            </p>
            <span
              data-delivery-status={deliveryStatusBadge.label.toLowerCase()}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider shrink-0 ${deliveryStatusBadge.pillClass}`}
            >
              {deliveryStatusBadge.icon}
              <span>{deliveryStatusBadge.label}</span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 mt-2 text-[10px] text-slate-400 font-mono">
            <span className="truncate">By {message.userName}</span>
            <span className="shrink-0 text-slate-300">{formatExactDateTime(message.timestamp)}</span>
          </div>
        </div>

        {/* Nav Tabs (4 Tabs) */}
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-950/90 border border-slate-800/80 rounded-2xl mb-4 shrink-0 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`py-1.5 px-1 rounded-xl transition text-center truncate ${
              activeTab === 'summary'
                ? 'bg-[#00a884] text-[#0b141a] shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('read')}
            className={`py-1.5 px-1 rounded-xl transition flex items-center justify-center gap-1 truncate ${
              activeTab === 'read'
                ? 'bg-[#00a884] text-[#0b141a] shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Read by</span>
            <span
              className={`text-[10px] px-1.5 rounded-full font-mono ${
                activeTab === 'read' ? 'bg-black/20 text-[#0b141a]' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {readByList.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('delivered')}
            className={`py-1.5 px-1 rounded-xl transition flex items-center justify-center gap-1 truncate ${
              activeTab === 'delivered'
                ? 'bg-[#00a884] text-[#0b141a] shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Delivered</span>
            <span
              className={`text-[10px] px-1.5 rounded-full font-mono ${
                activeTab === 'delivered' ? 'bg-black/20 text-[#0b141a]' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {allDeliveredList.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reactions')}
            className={`py-1.5 px-1 rounded-xl transition flex items-center justify-center gap-1 truncate ${
              activeTab === 'reactions'
                ? 'bg-[#00a884] text-[#0b141a] shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>React</span>
            <span
              className={`text-[10px] px-1.5 rounded-full font-mono ${
                activeTab === 'reactions' ? 'bg-black/20 text-[#0b141a]' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {totalReactionsCount}
            </span>
          </button>
        </div>

        {/* Tab Contents (Scrollable) */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {activeTab === 'summary' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Circular Progress & Stat Box */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-950/90 to-slate-900 border border-slate-800 flex items-center justify-around">
                <div className="relative flex items-center justify-center w-24 h-24 shrink-0">
                  <svg className="w-24 h-24 -rotate-90 transform" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      className="text-slate-800"
                      strokeWidth="8"
                      stroke="currentColor"
                      fill="transparent"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      stroke="url(#seenGradient)"
                      strokeWidth="8"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      fill="transparent"
                      className="transition-all duration-700 ease-out"
                    />
                    <defs>
                      <linearGradient id="seenGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#53bdeb" />
                        <stop offset="100%" stopColor="#10b981" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="absolute flex flex-col items-center justify-center text-center">
                    <span className="text-lg font-extrabold text-[#53bdeb] font-mono tracking-tighter">
                      {readPercentage}%
                    </span>
                    <span className="text-[9px] uppercase tracking-wider font-semibold text-slate-400">
                      Read
                    </span>
                  </div>
                </div>

                {/* Read & Delivery Breakdown Metrics */}
                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <CheckCheck className="w-4 h-4 text-[#53bdeb]" />
                    <span className="text-slate-300 font-medium">Read by:</span>
                    <span className="font-bold text-[#53bdeb] font-mono">
                      {readByList.length} of {totalAudience}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCheck className="w-4 h-4 text-slate-400" />
                    <span className="text-slate-300 font-medium">Delivered to:</span>
                    <span className="font-bold text-slate-200 font-mono">
                      {allDeliveredList.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Hourglass className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-slate-400">Unread:</span>
                    <span className="font-bold text-amber-300 font-mono">
                      {deliveredPendingList.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Direct 'Read by' User List */}
              <div className="p-3.5 bg-slate-950/75 border border-slate-800 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#53bdeb]">
                    <CheckCheck className="w-4 h-4" />
                    <span>Read by ({readByList.length})</span>
                  </div>
                  {readByList.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('read')}
                      className="text-[11px] text-cyan-400 hover:underline font-medium"
                    >
                      View all
                    </button>
                  )}
                </div>

                {readByList.length > 0 ? (
                  <div className="space-y-2">
                    {readByList.slice(0, 5).map((receipt) => (
                      <div
                        key={receipt.userId}
                        className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-xl bg-slate-900/80 border border-slate-800/70 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            name={receipt.userName}
                            avatarColor={receipt.avatarColor}
                            avatarUrl={receipt.avatarUrl}
                            sizeClass="w-7 h-7"
                            textClass="text-[10px]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-200 truncate">
                                {receipt.userName}
                                {receipt.userId === currentUserId ? ' (You)' : ''}
                              </span>
                              {getDeviceIcon(receipt.deviceType)}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] text-[#53bdeb] font-mono shrink-0">
                          {formatExactTime(receipt.seenAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 py-1">
                    No other participants have read this message yet.
                  </p>
                )}
              </div>

              {/* Direct 'Delivered to' User List */}
              <div className="p-3.5 bg-slate-950/75 border border-slate-800 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                    <CheckCheck className="w-4 h-4 text-slate-400" />
                    <span>
                      Delivered to ({allDeliveredList.length})
                    </span>
                  </div>
                  {allDeliveredList.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('delivered')}
                      className="text-[11px] text-slate-400 hover:text-white hover:underline font-medium"
                    >
                      View all
                    </button>
                  )}
                </div>

                {allDeliveredList.length > 0 ? (
                  <div className="space-y-2">
                    {allDeliveredList.slice(0, 5).map((recipient) => (
                      <div
                        key={recipient.userId}
                        className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-xl bg-slate-900/70 border border-slate-800/60 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            name={recipient.userName}
                            avatarColor={recipient.avatarColor}
                            avatarUrl={recipient.avatarUrl}
                            sizeClass="w-7 h-7"
                            textClass="text-[10px]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-200 truncate">
                                {recipient.userName}
                                {recipient.userId === currentUserId ? ' (You)' : ''}
                              </span>
                              {getDeviceIcon(recipient.deviceType)}
                            </div>
                          </div>
                        </div>

                        {recipient.hasRead ? (
                          <span className="text-[10px] text-[#53bdeb] font-mono shrink-0 flex items-center gap-1">
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Read</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-mono shrink-0 flex items-center gap-1">
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Delivered</span>
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 py-1">
                    {isDelivered
                      ? 'Delivered to connected room devices.'
                      : 'Sent — awaiting other participants to come online.'}
                  </p>
                )}
              </div>

              {/* Status Timeline Pipeline */}
              <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-2.5 text-xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Delivery Timeline
                </span>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/60">
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-semibold text-slate-200">Sent</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-300 text-right">
                    {formatExactDateTime(message.timestamp)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/60">
                  <div className="flex items-center gap-2">
                    <CheckCheck className={`w-3.5 h-3.5 ${isDelivered ? 'text-emerald-300' : 'text-slate-500'}`} />
                    <span className="font-semibold text-slate-200">Delivered</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-300 text-right">
                    {isDelivered
                      ? `${allDeliveredList.length || 1} recipient(s) · ${formatExactTime(message.timestamp)}`
                      : 'Pending'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCheck className={`w-3.5 h-3.5 ${isRead ? 'text-[#53bdeb]' : 'text-slate-500'}`} />
                    <span className="font-semibold text-slate-200">Read</span>
                  </div>
                  <span className={`font-mono text-[10px] text-right ${isRead ? 'text-[#53bdeb]' : 'text-slate-500'}`}>
                    {isRead && readByList[0]
                      ? formatExactDateTime(readByList[0].seenAt)
                      : isRead
                      ? 'Read'
                      : 'Unread'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Read By Tab */}
          {activeTab === 'read' && (
            <div className="space-y-2 animate-in fade-in duration-150">
              {readByList.length > 0 ? (
                readByList.map((receipt) => (
                  <div
                    key={receipt.userId}
                    className="p-2.5 rounded-2xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between hover:border-[#53bdeb]/40 transition text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        name={receipt.userName}
                        avatarColor={receipt.avatarColor}
                        avatarUrl={receipt.avatarUrl}
                        sizeClass="w-8 h-8"
                        textClass="text-xs"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-200 truncate">
                            {receipt.userName}
                            {receipt.userId === currentUserId ? ' (You)' : ''}
                          </span>
                          {getDeviceIcon(receipt.deviceType)}
                        </div>
                        <span className="text-[10px] text-[#53bdeb] font-mono">
                          Read {formatExactDateTime(receipt.seenAt)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-1.5">
                      <CheckCheck className="w-4 h-4 text-[#53bdeb]" />
                      <span className="text-[10px] bg-sky-950/80 text-[#53bdeb] border border-sky-800/40 px-2 py-0.5 rounded-full font-mono">
                        {formatRelativeTime(receipt.seenAt)}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400">
                  <Eye className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                  <p className="text-xs font-medium">No one has read this message yet</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Read receipts appear here when group participants view the chat.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Delivered To Tab (shows Delivered-only awaiting read + already-read recipients) */}
          {activeTab === 'delivered' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Delivered & Awaiting Read */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Delivered · Awaiting Read</span>
                  <span>{deliveredPendingList.length}</span>
                </div>

                {deliveredPendingList.length > 0 ? (
                  deliveredPendingList.map((user) => (
                    <div
                      key={user.userId}
                      className="p-2.5 rounded-2xl bg-slate-950/70 border border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={user.userName}
                          avatarColor={user.avatarColor}
                          avatarUrl={user.avatarUrl}
                          sizeClass="w-8 h-8"
                          textClass="text-xs"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-200 truncate">
                              {user.userName}
                              {user.userId === currentUserId ? ' (You)' : ''}
                            </span>
                            {getDeviceIcon(user.deviceType)}
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono">
                            Delivered, not read yet
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-1 text-[10px] text-slate-400 font-mono">
                        <CheckCheck className="w-4 h-4 text-slate-400" />
                        <span>Delivered</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-5 rounded-2xl bg-slate-950/50 border border-slate-800/70 text-emerald-400">
                    <UserCheck className="w-6 h-6 mx-auto mb-1.5 text-emerald-400/80" />
                    <p className="text-xs font-semibold">
                      {readByList.length > 0
                        ? 'Everyone who received this message has read it!'
                        : 'No pending recipients in this room.'}
                    </p>
                  </div>
                )}
              </div>

              {/* All Delivered Participants (including those who have read it) */}
              {allDeliveredList.some((u) => u.hasRead) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Delivered &amp; Read</span>
                    <span>{allDeliveredList.filter((u) => u.hasRead).length}</span>
                  </div>

                  {allDeliveredList
                    .filter((u) => u.hasRead)
                    .map((user) => (
                      <div
                        key={user.userId}
                        className="p-2.5 rounded-2xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            name={user.userName}
                            avatarColor={user.avatarColor}
                            avatarUrl={user.avatarUrl}
                            sizeClass="w-8 h-8"
                            textClass="text-xs"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-200 truncate">
                                {user.userName}
                                {user.userId === currentUserId ? ' (You)' : ''}
                              </span>
                              {getDeviceIcon(user.deviceType)}
                            </div>
                            <span className="text-[10px] text-[#53bdeb] font-mono">
                              Read {user.seenAt ? formatExactTime(user.seenAt) : ''}
                            </span>
                          </div>
                        </div>

                        <CheckCheck className="w-4 h-4 text-[#53bdeb] shrink-0" />
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Reactions Tab */}
          {activeTab === 'reactions' && (
            <div className="space-y-3 animate-in fade-in duration-150">
              {reactionGroups.length > 0 ? (
                reactionGroups.map(([emoji, userNames]) => (
                  <div
                    key={emoji}
                    className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800/80 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xl p-1 bg-slate-900 rounded-xl border border-slate-800 inline-block shadow-sm">
                          {emoji}
                        </span>
                        <span className="text-xs font-bold text-slate-200">
                          {userNames.length} {userNames.length === 1 ? 'reaction' : 'reactions'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {userNames.map((name, i) => {
                        const matchedUser = roomUsers.find((u) => u.name === name);
                        return (
                          <div
                            key={i}
                            className="flex items-center gap-2 py-1.5 px-2.5 rounded-xl bg-slate-900/90 border border-slate-800/60 text-xs"
                          >
                            <UserAvatar
                              name={name}
                              avatarColor={matchedUser?.avatarColor || '#6366f1'}
                              avatarUrl={matchedUser?.avatarUrl}
                              sizeClass="w-6 h-6"
                              textClass="text-[10px]"
                            />
                            <span className="text-slate-200 font-medium truncate">{name}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-slate-400">
                  <Smile className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                  <p className="text-xs font-medium">No reactions on this message yet</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Participants can hover or tap the message to react with emojis.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-slate-800/80 shrink-0 mt-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-200 text-xs font-semibold transition shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
