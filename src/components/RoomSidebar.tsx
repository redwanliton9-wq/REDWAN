import { useState, useEffect, useRef } from 'react';
import {
  Hash,
  Plus,
  Smartphone,
  Laptop,
  Globe,
  Radio,
  QrCode,
  Settings,
  Sparkles,
  PhoneCall,
  Phone,
  PhoneMissed,
  Video,
  UserPlus,
  MessageSquare,
  Download,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  CircleDashed,
  Camera,
  Pencil,
  Lock,
  ShieldCheck,
  ChevronRight,
  Zap,
  Send,
  X,
  Search,
  CheckCheck,
  Power,
  Trash2,
  BellOff,
  Users,
  AlertTriangle,
  WifiOff,
} from 'lucide-react';
import { CallLogEntry, CallQualityMetrics, Contact, DeviceType, StatusPrivacyConfig, StatusPrivacyMode, StatusUpdate, User } from '../types/chat.ts';
import { SwipeableChatItem } from './SwipeableChatItem.tsx';
import { SwipeableCallLogItem } from './SwipeableCallLogItem.tsx';
import { WhatsAppSettingsProps } from './WhatsAppSettingsModal.tsx';
import { UserAvatar } from './UserAvatar.tsx';
import {
  StatusComposerModal,
  StatusViewerModal,
  StatusPrivacyModal,
  formatStatusPrivacyLabel,
} from './StatusModal.tsx';
import { RedTextLogo } from './RedTextLogo.tsx';

interface RoomSidebarProps {
  currentRoomId: string;
  onSelectRoom: (roomId: string) => void;
  users: User[];
  directoryUsers?: User[];
  currentUserId: string;
  userName: string;
  userPhone?: string;
  avatarColor: string;
  avatarUrl?: string;
  deviceType: DeviceType;
  onOpenShareModal: () => void;
  onOpenProfileModal: () => void;
  onOpenAddPeopleModal: () => void;
  onOpenInstallModal: () => void;
  onOpenAiModal: () => void;
  onOpenSettingsModal: () => void;
  onOpenCallSettings?: () => void;
  hasActiveCallInRoom: boolean;
  activeCallType?: 'audio' | 'video';
  onJoinCall: (type: 'audio' | 'video') => void;
  onStartCall: (type: 'audio' | 'video') => void;
  isInCall: boolean;
  activeCallDuration?: string;
  callQuality?: CallQualityMetrics;
  directChats?: Array<{
    id: string;
    name: string;
    avatarColor?: string;
    avatarUrl?: string;
    lastMessage?: string;
    lastTimestamp?: number;
  }>;
  roomLastMessages?: Record<
    string,
    { preview: string; timestamp: number; isOutgoing?: boolean }
  >;
  archivedChatIds?: string[];
  mutedRooms?: Record<string, boolean>;
  onArchiveChat?: (chatId: string) => void;
  onUnarchiveChat?: (chatId: string) => void;
  callLogs?: CallLogEntry[];
  onDeleteCallLog?: (id: string) => void;
  onClearCallLogs?: () => void;
  onOpenCallInsights?: (log: CallLogEntry) => void;
  statuses?: StatusUpdate[];
  blockedUserIds?: string[];
  onPostStatus?: (status: {
    mediaType: 'text' | 'image';
    content: string;
    caption?: string;
    backgroundColor?: string;
    privacyMode?: StatusPrivacyMode;
    excludedUserIds?: string[];
    includedUserIds?: string[];
  }) => void;
  onDeleteStatus?: (statusId: string) => void;
  onViewStatus?: (statusId: string, emoji?: string) => void;
  onReactStatus?: (statusId: string, emoji: string) => void;
  onQuickReply?: (targetRoomId: string, text: string, targetName: string) => void;
  onStartDirectChat?: (user: User) => void;
  onDeleteChat?: (roomId: string, name: string) => void;
  onPowerOff?: () => void;
  settingsProps?: Omit<WhatsAppSettingsProps, 'onClose' | 'isEmbedded'>;
}

const QUICK_REPLY_PHRASES = [
  'OK',
  'Will talk later',
  'Call you back',
  'Busy right now',
  'On my way!',
];

const IGNORED_SYSTEM_ROOMS = new Set(['lobby', 'general', 'tech', 'voice']);

function formatContactTimestamp(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const sevenDaysAgo = startOfToday - 6 * 86400000;

  if (timestamp >= startOfToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (timestamp >= startOfYesterday) {
    return 'Yesterday';
  }
  if (timestamp >= sevenDaysAgo) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' });
}

export function RoomSidebar({
  currentRoomId,
  onSelectRoom,
  users,
  directoryUsers = [],
  currentUserId,
  userName,
  userPhone,
  avatarColor,
  avatarUrl,
  onOpenShareModal,
  onOpenProfileModal,
  onOpenAddPeopleModal,
  onOpenInstallModal,
  onOpenAiModal,
  onOpenSettingsModal,
  onOpenCallSettings,
  hasActiveCallInRoom,
  activeCallType = 'audio',
  onJoinCall,
  onStartCall,
  isInCall,
  activeCallDuration,
  callQuality,
  directChats = [],
  roomLastMessages = {},
  archivedChatIds = [],
  mutedRooms = {},
  onArchiveChat,
  onUnarchiveChat,
  callLogs = [],
  onDeleteCallLog,
  onClearCallLogs,
  onOpenCallInsights,
  statuses = [],
  blockedUserIds = [],
  onPostStatus,
  onDeleteStatus,
  onViewStatus,
  onReactStatus,
  onQuickReply,
  onStartDirectChat,
  onDeleteChat,
  onPowerOff,
}: RoomSidebarProps) {
  const [activeTab, setActiveTab] = useState<'chats' | 'status' | 'people' | 'calls'>('chats');
  const [callFilter, setCallFilter] = useState<'all' | 'missed' | 'incoming_outgoing'>('all');
  const [callSearch, setCallSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'recent' | 'viewed'>('all');
  const [statusComposerMode, setStatusComposerMode] = useState<'text' | 'image' | null>(null);
  const [isStatusPrivacyOpen, setIsStatusPrivacyOpen] = useState(false);
  const [statusPrivacy, setStatusPrivacy] = useState<StatusPrivacyConfig>(() => {
    try {
      const saved = localStorage.getItem('echolive_status_privacy');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.mode === 'string') {
          return {
            mode: parsed.mode as StatusPrivacyMode,
            excludedUserIds: Array.isArray(parsed.excludedUserIds) ? parsed.excludedUserIds : [],
            includedUserIds: Array.isArray(parsed.includedUserIds) ? parsed.includedUserIds : [],
          };
        }
      }
    } catch {}
    return { mode: 'contacts', excludedUserIds: [], includedUserIds: [] };
  });
  const [viewerUserId, setViewerUserId] = useState<string | null>(null);
  const [customRoomInput, setCustomRoomInput] = useState('');
  const [showNewRoomInput, setShowNewRoomInput] = useState(false);
  const [chatFilter, setChatFilter] = useState<'all' | 'online' | 'direct' | 'groups'>('all');
  const [contactSearch, setContactSearch] = useState('');
  const [showArchivedView, setShowArchivedView] = useState(false);
  const [recentArchived, setRecentArchived] = useState<{ id: string; name: string } | null>(null);
  const [savedContacts, setSavedContacts] = useState<Contact[]>(() => {
    try {
      const saved = localStorage.getItem('echolive_contacts');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [contextMenuState, setContextMenuState] = useState<{
    roomId: string;
    name: string;
    x: number;
    y: number;
    isArchived: boolean;
  } | null>(null);
  const [customQuickReply, setCustomQuickReply] = useState('');
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const openRoomContextMenu = (
    clientX: number,
    clientY: number,
    info: { roomId: string; name: string; isArchived: boolean }
  ) => {
    const menuWidth = 268;
    const menuHeight = 396;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
    const clampedX = Math.max(10, Math.min(clientX, vw - menuWidth - 10));
    const clampedY = Math.max(10, Math.min(clientY, vh - menuHeight - 10));
    setCustomQuickReply('');
    setContextMenuState({
      ...info,
      x: clampedX,
      y: clampedY,
    });
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const makeRowMenuHandlers = (info: { roomId: string; name: string; isArchived: boolean }) => ({
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      openRoomContextMenu(e.clientX, e.clientY, info);
    },
    onTouchStart: (e: React.TouchEvent) => {
      clearLongPressTimer();
      longPressTriggeredRef.current = false;
      const touch = e.touches[0];
      if (!touch) return;
      const tx = touch.clientX;
      const ty = touch.clientY;
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        openRoomContextMenu(tx, ty, info);
      }, 460);
    },
    onTouchMove: () => {
      clearLongPressTimer();
    },
    onTouchEnd: () => {
      clearLongPressTimer();
    },
    onTouchCancel: () => {
      clearLongPressTimer();
    },
  });

  useEffect(() => {
    if (!contextMenuState) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenuState(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [contextMenuState]);

  useEffect(() => {
    return () => clearLongPressTimer();
  }, []);

  useEffect(() => {
    const syncContacts = () => {
      try {
        const saved = localStorage.getItem('echolive_contacts');
        setSavedContacts(saved ? JSON.parse(saved) : []);
      } catch {}
    };
    window.addEventListener('echolive-contacts-updated', syncContacts);
    window.addEventListener('storage', syncContacts);
    return () => {
      window.removeEventListener('echolive-contacts-updated', syncContacts);
      window.removeEventListener('storage', syncContacts);
    };
  }, []);

  const handleSaveStatusPrivacy = (next: StatusPrivacyConfig) => {
    setStatusPrivacy(next);
    try {
      localStorage.setItem('echolive_status_privacy', JSON.stringify(next));
    } catch {}
  };

  const nowTs = Date.now();
  const activeStatuses = statuses.filter((s) => {
    if (s.expiresAt <= nowTs || blockedUserIds.includes(s.userId)) return false;
    if (s.userId === currentUserId) return true;
    if (s.privacyMode === 'contacts_except') {
      return !(s.excludedUserIds || []).includes(currentUserId);
    }
    if (s.privacyMode === 'only_share_with') {
      return (s.includedUserIds || []).includes(currentUserId);
    }
    return true;
  });
  const myStatuses = activeStatuses.filter((s) => s.userId === currentUserId);
  const peerStatuses = activeStatuses.filter((s) => s.userId !== currentUserId);

  const peerStatusGroups = Array.from(
    peerStatuses.reduce((map, st) => {
      const existing = map.get(st.userId) || [];
      existing.push(st);
      map.set(st.userId, existing);
      return map;
    }, new Map<string, StatusUpdate[]>())
  ).map(([uid, items]) => {
    const sorted = [...items].sort((a, b) => a.createdAt - b.createdAt);
    const hasUnviewed = sorted.some((s) => !s.viewedBy?.includes(currentUserId));
    return {
      userId: uid,
      latest: sorted[sorted.length - 1],
      items: sorted,
      hasUnviewed,
    };
  });

  const recentPeerGroups = peerStatusGroups.filter((g) => g.hasUnviewed);
  const viewedPeerGroups = peerStatusGroups.filter((g) => !g.hasUnviewed);
  const hasUnviewedPeerStatuses = recentPeerGroups.length > 0;

  const activeViewerStatuses = viewerUserId
    ? activeStatuses
        .filter((s) => s.userId === viewerUserId)
        .sort((a, b) => a.createdAt - b.createdAt)
    : null;

  const summarizeReactions = (items: StatusUpdate[]) => {
    const map = new Map<string, { count: number; reactedByMe: boolean; names: string[] }>();
    for (const st of items) {
      for (const r of st.reactions || []) {
        const curr = map.get(r.emoji) || { count: 0, reactedByMe: false, names: [] };
        curr.count += 1;
        if (r.userId === currentUserId) curr.reactedByMe = true;
        if (!curr.names.includes(r.userName)) curr.names.push(r.userName);
        map.set(r.emoji, curr);
      }
    }
    return Array.from(map.entries());
  };

  const myStatusReactions = summarizeReactions(myStatuses);

  const handleArchiveWithToast = (id: string, name: string) => {
    onArchiveChat?.(id);
    setRecentArchived({ id, name });
    window.setTimeout(() => {
      setRecentArchived((curr) => (curr?.id === id ? null : curr));
    }, 4500);
  };

  const activeDirectChats = directChats.filter((dc) => !archivedChatIds.includes(dc.id));
  const archivedDirectChats = directChats.filter((dc) => archivedChatIds.includes(dc.id));

  const archivedCustomRoomIds = archivedChatIds.filter(
    (id) => !directChats.some((dc) => dc.id === id) && !IGNORED_SYSTEM_ROOMS.has(id)
  );

  const totalArchivedCount = archivedDirectChats.length + archivedCustomRoomIds.length;

  // Build unified directory of people in the app (live online users + registered app users + saved contacts)
  const mergedPeopleMap = new Map<string, User>();
  for (const contact of savedContacts) {
    if (!blockedUserIds.includes(contact.id) && contact.id !== currentUserId) {
      mergedPeopleMap.set(contact.id, {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        about: contact.about || 'Hey there! I am using REDTEXT.',
        avatarColor: contact.avatarColor || '#00a884',
        deviceType: 'web',
        joinedAt: 0,
        isOnline: false,
      });
    }
  }
  for (const dirUser of directoryUsers) {
    if (!blockedUserIds.includes(dirUser.id) && dirUser.id !== currentUserId) {
      mergedPeopleMap.set(dirUser.id, dirUser);
    }
  }
  for (const roomUser of users) {
    if (!blockedUserIds.includes(roomUser.id) && roomUser.id !== currentUserId) {
      const prev = mergedPeopleMap.get(roomUser.id);
      mergedPeopleMap.set(roomUser.id, {
        ...prev,
        ...roomUser,
        isOnline: true,
        lastActive: Date.now(),
      });
    }
  }
  const allAppPeople = Array.from(mergedPeopleMap.values()).sort((a, b) => {
    if (Boolean(a.isOnline) !== Boolean(b.isOnline)) {
      return a.isOnline ? -1 : 1;
    }
    return (b.lastActive || b.joinedAt || 0) - (a.lastActive || a.joinedAt || 0);
  });
  const onlineAppPeople = allAppPeople.filter((p) => p.isOnline === true);

  const findLivePeerForDm = (dc: { id: string; name: string }) => {
    const cleanSelf = (currentUserId || '').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
    return allAppPeople.find((u) => {
      const cleanU = u.id.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
      if (cleanSelf && cleanU) {
        const expectedDmId = `dm-${[cleanSelf, cleanU].sort().join('-')}`;
        if (dc.id === expectedDmId) return true;
      }
      return u.name.trim().toLowerCase() === dc.name.trim().toLowerCase();
    });
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customRoomInput.trim()) return;
    const clean = customRoomInput.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (clean && !IGNORED_SYSTEM_ROOMS.has(clean)) {
      const groupRoomId = clean.startsWith('grp-') ? clean : `grp-${clean}`;
      onSelectRoom(groupRoomId);
      setCustomRoomInput('');
      setShowNewRoomInput(false);
    }
  };

  const getDeviceIcon = (dtype: DeviceType) => {
    switch (dtype) {
      case 'android':
      case 'mobile':
        return <Smartphone className="w-3.5 h-3.5 text-[#00a884]" />;
      case 'windows':
      case 'desktop':
        return <Laptop className="w-3.5 h-3.5 text-sky-400" />;
      default:
        return <Globe className="w-3.5 h-3.5 text-emerald-400" />;
    }
  };

  return (
    <aside className="w-full bg-[#111b21] flex flex-col h-full shrink-0 select-none relative">
      {/* Meta WhatsApp Top App Bar */}
      <div className="px-4 py-2.5 pt-safe border-b border-[#222e35] flex items-center justify-between gap-2 bg-[#111b21] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <RedTextLogo sizeClass="w-8 h-8" />
          <div className="min-w-0">
            <h1 className="font-bold text-white text-[21px] tracking-tight truncate leading-none">
              REDTEXT
            </h1>
          </div>
        </div>

        {/* Top Header Action Icons & Profile Avatar */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('status');
              setStatusComposerMode('image');
            }}
            className="min-h-[38px] min-w-[38px] rounded-full text-slate-200 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
            title="New photo status"
          >
            <Camera className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={onOpenShareModal}
            className="min-h-[38px] min-w-[38px] rounded-full text-slate-200 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
            title="Share QR / Invite"
          >
            <QrCode className="w-[18px] h-[18px] text-[#00a884]" />
          </button>

          <button
            type="button"
            onClick={onOpenAiModal}
            className="min-h-[38px] min-w-[38px] rounded-full text-sky-400 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
            title="Meta AI"
          >
            <Sparkles className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={onOpenSettingsModal}
            className="min-h-[38px] min-w-[38px] rounded-full text-slate-200 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
            title="REDTEXT Settings"
          >
            <Settings className="w-[18px] h-[18px]" />
          </button>

          {onPowerOff && (
            <button
              type="button"
              onClick={onPowerOff}
              className="min-h-[38px] min-w-[38px] rounded-full text-rose-300/90 hover:text-rose-200 hover:bg-rose-500/15 flex items-center justify-center transition active:scale-95"
              title="Turn Off App (Standby)"
              aria-label="Turn Off App"
            >
              <Power className="w-[18px] h-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenProfileModal}
            className="ml-0.5 rounded-full hover:ring-2 hover:ring-[#00a884]/60 transition"
            title={`Profile: ${userName}${userPhone ? ` (${userPhone})` : ''}`}
          >
            <UserAvatar
              name={userName}
              avatarColor={avatarColor}
              avatarUrl={avatarUrl}
              sizeClass="w-8 h-8 ring-1 ring-white/15"
              textClass="text-xs"
              showOnlineDot
            />
          </button>
        </div>
      </div>

      {/* Tab Content Area */}
      {activeTab === 'people' ? (
        /* People Tab — Online & Added People in App */
        <div className="flex-1 overflow-y-auto pb-20">
          <div className="px-3.5 pt-2.5 pb-2 space-y-2.5 border-b border-[#222e35]/60">
            <div className="flex items-center justify-between px-0.5">
              <div>
                <h2 className="text-sm font-bold text-white">People on REDTEXT</h2>
                <p className="text-[11px] text-[#8696a0]">
                  {onlineAppPeople.length} online now · {allAppPeople.length} total added
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAddPeopleModal}
                className="px-3 py-1.5 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Contact</span>
              </button>
            </div>

            <div className="flex items-center gap-2.5 bg-[#202c33] rounded-full px-3.5 py-2 border border-transparent focus-within:border-[#00a884]/50 transition">
              <Search className="w-4 h-4 text-[#8696a0] shrink-0" />
              <input
                type="text"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Search online & added people..."
                className="bg-transparent text-sm text-[#e9edef] placeholder:text-[#8696a0] outline-none w-full"
              />
              {contactSearch && (
                <button
                  type="button"
                  onClick={() => setContactSearch('')}
                  className="p-0.5 rounded-full text-[#8696a0] hover:text-white transition"
                  aria-label="Clear people search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {(() => {
            const q = contactSearch.trim().toLowerCase();
            const matchingPeople = allAppPeople.filter(
              (u) =>
                !q ||
                u.name.toLowerCase().includes(q) ||
                (u.phone && u.phone.toLowerCase().includes(q)) ||
                (u.about && u.about.toLowerCase().includes(q))
            );
            const onlineList = matchingPeople.filter((u) => u.isOnline === true);
            const offlineList = matchingPeople.filter((u) => u.isOnline !== true);

            if (matchingPeople.length === 0) {
              return (
                <div className="py-12 px-6 text-center space-y-3">
                  <div className="w-14 h-14 rounded-full bg-[#202c33] text-[#00a884] flex items-center justify-center mx-auto">
                    <Users className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-white">No people added yet</p>
                  <p className="text-xs text-[#8696a0] leading-relaxed max-w-xs mx-auto">
                    Add a contact directly or invite friends with your QR link — anyone who joins appears here live with their Online status.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onOpenAddPeopleModal}
                      className="px-4 py-2 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold transition"
                    >
                      + Add Contact
                    </button>
                    <button
                      type="button"
                      onClick={onOpenShareModal}
                      className="px-4 py-2 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-slate-200 text-xs font-semibold transition"
                    >
                      Share Invite Link
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div className="divide-y divide-[#222e35]/30">
                {onlineList.length > 0 && (
                  <div className="py-1">
                    <p className="px-4 py-2 text-[11px] font-bold text-[#00a884] uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#25d366] animate-pulse" />
                      <span>Online Now ({onlineList.length})</span>
                    </p>
                    {onlineList.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => onStartDirectChat?.(user)}
                        className="w-full min-h-[70px] px-4 py-2.5 flex items-center justify-between gap-3 bg-[#111b21] hover:bg-[#182229] active:bg-[#202c33] text-left transition"
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <UserAvatar
                            name={user.name}
                            avatarColor={user.avatarColor || '#00a884'}
                            avatarUrl={user.avatarUrl}
                            sizeClass="w-12 h-12"
                            textClass="text-sm"
                            status="online"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate font-semibold text-[15px] text-[#e9edef]">
                                {user.name}
                              </p>
                              <span className="text-[11px] font-semibold text-[#25d366] shrink-0">
                                Online
                              </span>
                            </div>
                            <p className="text-[13px] text-[#8696a0] truncate mt-0.5">
                              {user.about || 'Hey there! I am using REDTEXT.'}
                              {user.phone ? ` · ${user.phone}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 opacity-80">{getDeviceIcon(user.deviceType)}</span>
                      </button>
                    ))}
                  </div>
                )}

                {offlineList.length > 0 && (
                  <div className="py-1">
                    <p className="px-4 py-2 text-[11px] font-bold text-[#8696a0] uppercase tracking-wider">
                      Added in REDTEXT ({offlineList.length})
                    </p>
                    {offlineList.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => onStartDirectChat?.(user)}
                        className="w-full min-h-[70px] px-4 py-2.5 flex items-center justify-between gap-3 bg-[#111b21] hover:bg-[#182229] active:bg-[#202c33] text-left transition"
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <UserAvatar
                            name={user.name}
                            avatarColor={user.avatarColor || '#00a884'}
                            avatarUrl={user.avatarUrl}
                            sizeClass="w-12 h-12"
                            textClass="text-sm"
                            status="offline"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate font-semibold text-[15px] text-[#e9edef]">
                                {user.name}
                              </p>
                              <span className="text-[11px] text-[#8696a0] shrink-0">
                                {user.id.startsWith('contact-') ? 'Contact' : 'Offline'}
                              </span>
                            </div>
                            <p className="text-[13px] text-[#8696a0] truncate mt-0.5">
                              {user.phone || user.about || 'Tap to message'}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          <button
            type="button"
            onClick={onOpenAddPeopleModal}
            className="absolute bottom-18 right-4 z-20 w-13 h-13 rounded-2xl bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] flex items-center justify-center shadow-xl shadow-black/50 transition"
            title="New Contact"
          >
            <UserPlus className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>
      ) : activeTab === 'calls' ? (
        /* Dedicated Calls Tab (Detailed Incoming, Outgoing & Missed Voice/Video History from callLogs) */
        (() => {
          const missedCount = callLogs.filter((l) => l.direction === 'missed').length;
          const incomingOutgoingCount = callLogs.filter(
            (l) => l.direction === 'incoming' || l.direction === 'outgoing'
          ).length;
          const q = callSearch.trim().toLowerCase();

          const filteredLogs = callLogs.filter((log) => {
            if (callFilter === 'missed' && log.direction !== 'missed') return false;
            if (
              callFilter === 'incoming_outgoing' &&
              log.direction !== 'incoming' &&
              log.direction !== 'outgoing'
            ) {
              return false;
            }
            if (!q) return true;
            return (
              log.roomName.toLowerCase().includes(q) ||
              (log.callerName && log.callerName.toLowerCase().includes(q)) ||
              log.callType.toLowerCase().includes(q) ||
              log.direction.toLowerCase().includes(q)
            );
          });

          const formatDuration = (sec?: number) => {
            if (!sec || sec <= 0) return null;
            const mins = Math.floor(sec / 60);
            const rem = sec % 60;
            return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
          };

          const formatCallDateTime = (ts: number) => {
            const d = new Date(ts);
            const now = new Date();
            const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
            const startOfYesterday = startOfToday - 86400000;
            const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            if (ts >= startOfToday) return `Today, ${timeStr}`;
            if (ts >= startOfYesterday) return `Yesterday, ${timeStr}`;
            return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
          };

          return (
            <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
              {/* Calls Tab Header */}
              <div className="flex items-center justify-between px-1">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>Calls</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#202c33] text-slate-300 border border-[#2a3942]">
                      {callLogs.length}
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Incoming, outgoing &amp; missed voice/video history
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onOpenCallSettings || onOpenSettingsModal}
                    className="px-2.5 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] border border-[#2a3942] hover:border-[#00a884]/50 text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5 transition"
                    title="Mic, speaker & call settings"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Call Settings</span>
                  </button>

                  {callLogs.length > 0 && onClearCallLogs && (
                    <button
                      type="button"
                      onClick={onClearCallLogs}
                      className="px-2.5 py-1.5 rounded-xl bg-[#202c33] hover:bg-rose-950/60 hover:text-rose-300 border border-[#2a3942] hover:border-rose-500/35 text-[11px] font-semibold text-slate-300 flex items-center gap-1 transition"
                      title="Clear all call history"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Start / Join Live Call Card */}
              <div className="p-3.5 rounded-2xl bg-[#182229] border border-[#222e35] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-white">
                      {isInCall ? 'Active Call in Progress' : 'Start a Live Call'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {isInCall
                        ? `${activeCallType === 'video' ? 'Video' : 'Voice'} call ongoing`
                        : hasActiveCallInRoom
                        ? `${activeCallType === 'video' ? 'Video' : 'Voice'} call active in room`
                        : 'Connect with voice or HD video'}
                    </p>
                  </div>
                  {isInCall && activeCallDuration ? (
                    <span
                      role="timer"
                      aria-label={`Live call duration ${activeCallDuration}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-mono font-semibold tabular-nums shrink-0"
                    >
                      <span className="w-2 h-2 rounded-full bg-[#25d366] animate-pulse" />
                      <span>{activeCallDuration}</span>
                    </span>
                  ) : (
                    hasActiveCallInRoom && (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#25d366] animate-pulse shrink-0" />
                    )
                  )}
                </div>

                {callQuality &&
                  (callQuality.level === 'offline' ||
                    callQuality.level === 'poor' ||
                    callQuality.level === 'fair') && (
                    <div
                      role="status"
                      className={`px-2.5 py-2 rounded-xl border text-[11px] flex items-start gap-2 ${
                        callQuality.level === 'offline' || callQuality.level === 'poor'
                          ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                          : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      }`}
                    >
                      {callQuality.level === 'offline' ? (
                        <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            callQuality.level === 'poor' ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span>
                            {callQuality.level === 'offline'
                              ? 'Network Offline'
                              : callQuality.level === 'poor'
                              ? 'Poor Network Detected'
                              : 'Fair Network Connection'}
                          </span>
                          {callQuality.latencyMs !== null && (
                            <span className="font-mono text-[10px] opacity-90">
                              {callQuality.latencyMs}ms
                              {callQuality.packetLossPct !== null
                                ? ` · ${callQuality.packetLossPct.toFixed(1)}% loss`
                                : ''}
                            </span>
                          )}
                        </div>
                        {callQuality.warningMessage && (
                          <p className="text-[10px] opacity-90 leading-snug mt-0.5">
                            {callQuality.warningMessage}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => (hasActiveCallInRoom ? onJoinCall('audio') : onStartCall('audio'))}
                    className="min-h-[42px] py-2 px-3 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-emerald-400 font-semibold text-xs flex items-center justify-center gap-2 border border-[#2a3942] transition"
                  >
                    <Phone className="w-4 h-4" />
                    <span>{hasActiveCallInRoom ? 'Join Audio' : 'Voice Call'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => (hasActiveCallInRoom ? onJoinCall('video') : onStartCall('video'))}
                    className="min-h-[42px] py-2 px-3 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] font-bold text-xs flex items-center justify-center gap-2 shadow-md transition"
                  >
                    <Video className="w-4 h-4" />
                    <span>{hasActiveCallInRoom ? 'Join Video' : 'Video Call'}</span>
                  </button>
                </div>
              </div>

              {/* Search & Direction Filter Controls */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={callSearch}
                    onChange={(e) => setCallSearch(e.target.value)}
                    placeholder="Search caller, room, voice or video..."
                    className="w-full bg-[#202c33] border border-[#2a3942] rounded-xl pl-8 pr-8 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-[#00a884] transition"
                  />
                  {callSearch && (
                    <button
                      type="button"
                      onClick={() => setCallSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      aria-label="Clear call search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div
                  role="group"
                  aria-label="Filter call logs"
                  className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold"
                >
                  <button
                    type="button"
                    aria-pressed={callFilter === 'all'}
                    onClick={() => setCallFilter('all')}
                    className={`min-h-[34px] px-2 py-1.5 rounded-xl border flex items-center justify-center gap-1 transition ${
                      callFilter === 'all'
                        ? 'bg-[#00a884] text-[#0b141a] border-[#00a884] font-bold shadow-sm'
                        : 'bg-[#182229] text-slate-300 border-[#222e35] hover:border-slate-500'
                    }`}
                  >
                    <span>All</span>
                    <span className="opacity-80 tabular-nums">({callLogs.length})</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={callFilter === 'missed'}
                    onClick={() => setCallFilter('missed')}
                    className={`min-h-[34px] px-2 py-1.5 rounded-xl border flex items-center justify-center gap-1 transition ${
                      callFilter === 'missed'
                        ? 'bg-rose-500 text-white border-rose-500 font-bold shadow-sm'
                        : 'bg-[#182229] text-rose-300 border-[#222e35] hover:border-rose-500/40'
                    }`}
                  >
                    <PhoneMissed className="w-3 h-3 shrink-0" />
                    <span>Missed</span>
                    <span className="opacity-80 tabular-nums">({missedCount})</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={callFilter === 'incoming_outgoing'}
                    onClick={() => setCallFilter('incoming_outgoing')}
                    className={`min-h-[34px] px-2 py-1.5 rounded-xl border flex items-center justify-center gap-1 transition ${
                      callFilter === 'incoming_outgoing'
                        ? 'bg-sky-500 text-[#0b141a] border-sky-500 font-bold shadow-sm'
                        : 'bg-[#182229] text-sky-300 border-[#222e35] hover:border-sky-500/40'
                    }`}
                  >
                    <span className="truncate">Incoming/Outgoing</span>
                    <span className="opacity-80 tabular-nums shrink-0">({incomingOutgoingCount})</span>
                  </button>
                </div>
              </div>

              {/* Detailed Call History List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {callFilter === 'all'
                      ? 'Recent Calls'
                      : callFilter === 'missed'
                      ? 'Missed Calls'
                      : 'Incoming / Outgoing Calls'}{' '}
                    ({filteredLogs.length})
                  </p>
                </div>

                {filteredLogs.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-2 rounded-2xl bg-[#111b21] border border-[#1f2c34]">
                    <div className="w-12 h-12 rounded-full bg-[#202c33] text-slate-400 flex items-center justify-center mx-auto">
                      {callFilter === 'missed' ? (
                        <PhoneMissed className="w-5 h-5 text-rose-400" />
                      ) : (
                        <PhoneCall className="w-5 h-5" />
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-200">
                      {callLogs.length === 0
                        ? 'No call history yet'
                        : callFilter === 'missed'
                        ? 'No missed calls'
                        : callFilter === 'incoming_outgoing'
                        ? 'No incoming or outgoing calls'
                        : 'No matching calls'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {callLogs.length === 0
                        ? 'Your incoming, outgoing, and missed voice/video calls will appear here.'
                        : 'Try switching filters or clearing your search query.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredLogs.map((log) => {
                      const isMissed = log.direction === 'missed';
                      const isIncoming = log.direction === 'incoming';
                      const durationLabel = formatDuration(log.durationSeconds);
                      const primaryTitle =
                        log.callerName && log.callerName !== log.roomName && log.direction !== 'outgoing'
                          ? log.callerName
                          : log.roomName;
                      const showRoomSublabel =
                        log.callerName && log.callerName !== log.roomName && log.direction !== 'outgoing';

                      const directionLabel = isMissed
                        ? log.status === 'declined'
                          ? `Declined ${log.callType === 'video' ? 'video' : 'voice'} call`
                          : `Missed ${log.callType === 'video' ? 'video' : 'voice'} call`
                        : isIncoming
                        ? `Incoming ${log.callType === 'video' ? 'video' : 'voice'} call`
                        : `Outgoing ${log.callType === 'video' ? 'video' : 'voice'} call`;

                      return (
                        <SwipeableCallLogItem
                          key={log.id}
                          onDelete={onDeleteCallLog ? () => onDeleteCallLog(log.id) : undefined}
                        >
                          <div className="group p-3 rounded-2xl bg-[#182229] hover:bg-[#202c33] border border-[#222e35] flex items-center justify-between gap-2.5 transition">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border ${
                                  isMissed
                                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                    : isIncoming
                                    ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                                    : 'bg-[#00a884]/15 text-[#00a884] border-[#00a884]/30'
                                }`}
                              >
                                {isMissed ? (
                                  <PhoneMissed className="w-4 h-4" />
                                ) : log.callType === 'video' ? (
                                  <Video className="w-4 h-4" />
                                ) : (
                                  <Phone className="w-4 h-4" />
                                )}
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p
                                    className={`text-xs font-bold truncate ${
                                      isMissed ? 'text-rose-300' : 'text-white'
                                    }`}
                                  >
                                    {primaryTitle}
                                  </p>
                                  {showRoomSublabel && (
                                    <span className="text-[10px] text-slate-400 truncate">
                                      · {log.roomName}
                                    </span>
                                  )}
                                </div>

                                <p className="text-[11px] flex items-center gap-1 mt-0.5">
                                  {isMissed ? (
                                    <PhoneMissed className="w-3 h-3 text-rose-400 shrink-0" />
                                  ) : isIncoming ? (
                                    <ArrowDownLeft className="w-3 h-3 text-sky-400 shrink-0" />
                                  ) : (
                                    <ArrowUpRight className="w-3 h-3 text-[#25d366] shrink-0" />
                                  )}
                                  <span
                                    className={
                                      isMissed
                                        ? 'text-rose-300 font-medium'
                                        : isIncoming
                                        ? 'text-sky-300'
                                        : 'text-emerald-300'
                                    }
                                  >
                                    {directionLabel}
                                  </span>
                                </p>

                                <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  <span>{formatCallDateTime(log.timestamp)}</span>
                                  <span>·</span>
                                  <span className="font-mono text-slate-300">
                                    {isMissed
                                      ? log.status === 'declined'
                                        ? 'Declined'
                                        : 'No answer'
                                      : durationLabel || (log.status === 'ongoing' ? 'Active' : 'Connected')}
                                  </span>
                                  {log.insights && onOpenCallInsights && (
                                    <button
                                      type="button"
                                      data-no-swipe="true"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenCallInsights(log);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300 font-semibold transition"
                                      title="View Gemini AI call summary and action items"
                                    >
                                      <Sparkles className="w-2.5 h-2.5" />
                                      <span>
                                        AI Summary
                                        {log.insights.actionItems.length > 0
                                          ? ` (${log.insights.actionItems.length})`
                                          : ''}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0" data-no-swipe="true">
                              <button
                                type="button"
                                data-no-swipe="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectRoom(log.roomId);
                                  onStartCall(log.callType);
                                }}
                                className="min-h-[36px] min-w-[36px] rounded-full bg-[#202c33] hover:bg-[#00a884] text-[#00a884] hover:text-[#0b141a] border border-[#2a3942] flex items-center justify-center transition"
                                title={`Call back (${log.callType})`}
                                aria-label={`Call back ${primaryTitle}`}
                              >
                                {log.callType === 'video' ? (
                                  <Video className="w-4 h-4" />
                                ) : (
                                  <Phone className="w-4 h-4" />
                                )}
                              </button>

                              {onDeleteCallLog && (
                                <button
                                  type="button"
                                  data-no-swipe="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteCallLog(log.id);
                                  }}
                                  className="min-h-[36px] min-w-[36px] rounded-full bg-[#202c33]/80 hover:bg-rose-600 text-slate-300 hover:text-white border border-[#2a3942] hover:border-rose-500 flex items-center justify-center transition"
                                  title="Delete call log (or swipe left)"
                                  aria-label={`Delete call log with ${primaryTitle}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </SwipeableCallLogItem>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()
      ) : activeTab === 'status' ? (
        /* Status Tab (Meta WhatsApp Updates / Status Screen) */
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="text-sm font-bold text-white">Status</h2>
              <p className="text-[11px] text-slate-400">Share photos &amp; text for 24h</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsStatusPrivacyOpen(true)}
                className="p-2 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-[#00a884] transition"
                title="Status privacy settings"
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setStatusComposerMode('text')}
                className="p-2 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-slate-200 hover:text-white transition"
                title="New text status"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setStatusComposerMode('image')}
                className="p-2 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] transition shadow-md"
                title="New photo status"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Who can see my status updates privacy toggle */}
          <button
            type="button"
            onClick={() => setIsStatusPrivacyOpen(true)}
            className="w-full px-3 py-2 rounded-2xl bg-[#182229] hover:bg-[#202c33] border border-[#222e35] flex items-center justify-between gap-2 text-left transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center shrink-0">
                <Lock className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-white truncate">
                  Who can see my status updates
                </p>
                <p className="text-[10px] text-[#00a884] font-medium truncate">
                  {formatStatusPrivacyLabel(statusPrivacy)}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {/* Status Filter Tabs (All / Recent / Viewed) */}
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-full transition ${
                statusFilter === 'all'
                  ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                  : 'bg-[#202c33] text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('recent')}
              className={`px-3 py-1.5 rounded-full flex items-center gap-1.5 transition ${
                statusFilter === 'recent'
                  ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                  : 'bg-[#202c33] text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <span>Recent</span>
              {recentPeerGroups.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#25d366]/20 text-[#25d366] text-[10px] font-bold tabular-nums">
                  {recentPeerGroups.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('viewed')}
              className={`px-3 py-1.5 rounded-full flex items-center gap-1.5 transition ${
                statusFilter === 'viewed'
                  ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                  : 'bg-[#202c33] text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <span>Viewed</span>
              {viewedPeerGroups.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-slate-700 text-slate-300 text-[10px] font-bold tabular-nums">
                  {viewedPeerGroups.length}
                </span>
              )}
            </button>
          </div>

          {/* My Status Card (shown on All tab) */}
          {statusFilter === 'all' && (
            <div className="p-2.5 rounded-2xl bg-[#182229] border border-[#222e35] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (myStatuses.length > 0) {
                    setViewerUserId(currentUserId);
                  } else {
                    setStatusComposerMode('text');
                  }
                }}
                className="flex items-center gap-3 min-w-0 flex-1 text-left"
              >
                <div className="relative shrink-0">
                  <div
                    className={`p-0.5 rounded-full ${
                      myStatuses.length > 0
                        ? 'ring-2 ring-[#25d366] ring-offset-2 ring-offset-[#182229]'
                        : ''
                    }`}
                  >
                    <UserAvatar
                      name={userName}
                      avatarColor={avatarColor}
                      avatarUrl={avatarUrl}
                      sizeClass="w-11 h-11"
                      textClass="text-sm"
                    />
                  </div>
                  {myStatuses.length === 0 && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#00a884] text-[#0b141a] border-2 border-[#182229] flex items-center justify-center shadow">
                      <Plus className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">My status</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {myStatuses.length > 0
                      ? `${myStatuses.length} active · ${new Date(
                          myStatuses[myStatuses.length - 1].createdAt
                        ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : 'Tap to add status update'}
                  </p>
                  {myStatusReactions.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap mt-1">
                      {myStatusReactions.map(([emoji, info]) => (
                        <span
                          key={emoji}
                          title={`Reacted by ${info.names.join(', ')}`}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#202c33] border border-[#2a3942] text-slate-200"
                        >
                          <span>{emoji}</span>
                          <span className="tabular-nums text-slate-400">{info.count}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </button>

              {myStatuses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusComposerMode('text')}
                  className="px-2.5 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-[#00a884] text-[11px] font-bold shrink-0 transition"
                >
                  + Add
                </button>
              )}
            </div>
          )}

          {/* Recent Unviewed Updates */}
          {(statusFilter === 'all' || statusFilter === 'recent') && recentPeerGroups.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Recent updates
              </p>
              {recentPeerGroups.map((group) => {
                const groupReactions = summarizeReactions(group.items);
                return (
                  <button
                    key={group.userId}
                    type="button"
                    onClick={() => setViewerUserId(group.userId)}
                    className="w-full px-2.5 py-2 rounded-2xl hover:bg-[#202c33]/70 flex items-center gap-3 text-left transition"
                  >
                    <div className="p-0.5 rounded-full border-2 border-dashed border-[#25d366] shrink-0">
                      <UserAvatar
                        name={group.latest.userName}
                        avatarColor={group.latest.userAvatarColor}
                        avatarUrl={group.latest.userAvatarUrl}
                        sizeClass="w-10 h-10"
                        textClass="text-xs"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">
                        {group.latest.userName}
                      </p>
                      <p className="text-[11px] text-[#25d366] truncate">
                        {group.items.length > 1 ? `${group.items.length} updates · ` : ''}
                        {new Date(group.latest.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                      {groupReactions.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap mt-1">
                          {groupReactions.map(([emoji, info]) => (
                            <span
                              key={emoji}
                              title={info.names.join(', ')}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                                info.reactedByMe
                                  ? 'bg-[#00a884]/20 border-[#00a884]/40 text-[#00a884]'
                                  : 'bg-[#202c33] border-[#2a3942] text-slate-200'
                              }`}
                            >
                              <span>{emoji}</span>
                              <span className="tabular-nums">{info.count}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Viewed Updates */}
          {(statusFilter === 'all' || statusFilter === 'viewed') && viewedPeerGroups.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Viewed updates
              </p>
              {viewedPeerGroups.map((group) => {
                const groupReactions = summarizeReactions(group.items);
                return (
                  <button
                    key={group.userId}
                    type="button"
                    onClick={() => setViewerUserId(group.userId)}
                    className="w-full px-2.5 py-2 rounded-2xl hover:bg-[#202c33]/70 flex items-center gap-3 text-left transition"
                  >
                    <div className="p-0.5 rounded-full border-2 border-slate-600 shrink-0">
                      <UserAvatar
                        name={group.latest.userName}
                        avatarColor={group.latest.userAvatarColor}
                        avatarUrl={group.latest.userAvatarUrl}
                        sizeClass="w-10 h-10"
                        textClass="text-xs"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-200 truncate">
                        {group.latest.userName}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {new Date(group.latest.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                      {groupReactions.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap mt-1">
                          {groupReactions.map(([emoji, info]) => (
                            <span
                              key={emoji}
                              title={info.names.join(', ')}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                                info.reactedByMe
                                  ? 'bg-[#00a884]/20 border-[#00a884]/40 text-[#00a884]'
                                  : 'bg-[#202c33] border-[#2a3942] text-slate-200'
                              }`}
                            >
                              <span>{emoji}</span>
                              <span className="tabular-nums">{info.count}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Contextual Empty States per Filter Tab */}
          {statusFilter === 'all' && peerStatusGroups.length === 0 && myStatuses.length === 0 && (
            <div className="py-8 px-4 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-full bg-[#202c33] text-[#00a884] flex items-center justify-center mx-auto">
                <CircleDashed className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-slate-200">No status updates yet</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Post a text or photo status above to share moments with people in this room for 24 hours.
              </p>
            </div>
          )}

          {statusFilter === 'recent' && recentPeerGroups.length === 0 && (
            <div className="py-8 px-4 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#202c33] text-[#00a884] flex items-center justify-center mx-auto">
                <CircleDashed className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-slate-200">No recent updates</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Unviewed status updates from room participants will appear here.
              </p>
            </div>
          )}

          {statusFilter === 'viewed' && viewedPeerGroups.length === 0 && (
            <div className="py-8 px-4 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#202c33] text-slate-400 flex items-center justify-center mx-auto">
                <CircleDashed className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-slate-200">No viewed updates yet</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Status updates you have already watched will appear here.
              </p>
            </div>
          )}

          <div className="pt-2 pb-20 border-t border-[#222e35] flex items-center justify-center gap-1.5 text-[10px] text-slate-500">
            <Lock className="w-3 h-3 text-[#00a884]" />
            <span>Status updates are private &amp; auto-delete in 24h</span>
          </div>

          {/* Android Material 3 Status FABs (Text & Camera) */}
          <div className="absolute bottom-20 right-4 z-20 flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={() => setStatusComposerMode('text')}
              className="w-11 h-11 rounded-2xl bg-[#202c33] hover:bg-[#2a3942] active:scale-95 text-slate-100 border border-[#2a3942] flex items-center justify-center shadow-lg transition"
              title="New text status"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setStatusComposerMode('image')}
              className="w-13 h-13 rounded-2xl bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] flex items-center justify-center shadow-xl shadow-black/50 transition"
              title="New photo status"
            >
              <Camera className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      ) : (
        /* Chats Tab — WhatsApp Mobile Contact List Format */
        <>
          {/* WhatsApp Search Bar */}
          <div className="px-3.5 pt-2.5 pb-1.5 shrink-0">
            <div className="flex items-center gap-2.5 bg-[#202c33] rounded-full px-3.5 py-2 border border-transparent focus-within:border-[#00a884]/50 transition">
              <Search className="w-4 h-4 text-[#8696a0] shrink-0" />
              <input
                type="text"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Ask Meta AI or Search..."
                className="bg-transparent text-sm text-[#e9edef] placeholder:text-[#8696a0] outline-none w-full"
              />
              {contactSearch && (
                <button
                  type="button"
                  onClick={() => setContactSearch('')}
                  className="p-0.5 rounded-full text-[#8696a0] hover:text-white transition"
                  aria-label="Clear contact search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* WhatsApp Style Filter Chips */}
          <div className="px-3.5 pt-1 pb-2 flex items-center gap-1.5 text-xs font-semibold shrink-0 overflow-x-auto">
            <button
              type="button"
              onClick={() => setChatFilter('all')}
              className={`px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 transition ${
                chatFilter === 'all'
                  ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                  : 'bg-[#202c33] text-[#8696a0] hover:text-slate-200'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setChatFilter('online')}
              className={`px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
                chatFilter === 'online'
                  ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                  : 'bg-[#202c33] text-[#8696a0] hover:text-slate-200'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-[#25d366]" />
              <span>Online ({onlineAppPeople.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setChatFilter('direct')}
              className={`px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 transition ${
                chatFilter === 'direct'
                  ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                  : 'bg-[#202c33] text-[#8696a0] hover:text-slate-200'
              }`}
            >
              Contacts
            </button>
            <button
              type="button"
              onClick={() => setChatFilter('groups')}
              className={`px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 transition ${
                chatFilter === 'groups'
                  ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                  : 'bg-[#202c33] text-[#8696a0] hover:text-slate-200'
              }`}
            >
              Groups
            </button>
            <button
              type="button"
              onClick={() => setShowNewRoomInput((prev) => !prev)}
              className="px-3 py-1.5 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-[#8696a0] hover:text-white flex items-center gap-1 whitespace-nowrap shrink-0 transition"
              title="Create or join custom group"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Group</span>
            </button>

            <button
              type="button"
              onClick={onOpenInstallModal}
              className="ml-auto min-h-[34px] min-w-[34px] p-1.5 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-[#00a884] flex items-center justify-center shrink-0 transition"
              title="Install Android App"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>

          {showNewRoomInput && (
            <form onSubmit={handleCreateRoom} className="px-3.5 pb-2 shrink-0">
              <div className="flex items-center gap-1 bg-[#202c33] border border-[#2a3942] rounded-xl p-1">
                <input
                  type="text"
                  placeholder="group-name..."
                  value={customRoomInput}
                  onChange={(e) => setCustomRoomInput(e.target.value)}
                  className="bg-transparent text-xs text-slate-200 px-2.5 py-1.5 outline-none w-full font-mono"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold whitespace-nowrap"
                >
                  Join
                </button>
              </div>
            </form>
          )}

          {/* Active Live Call Banner inside List if ongoing */}
          {hasActiveCallInRoom && !isInCall && (
            <div className="px-3.5 pb-2 shrink-0">
              <button
                type="button"
                onClick={() => onJoinCall(activeCallType)}
                className="w-full py-2 px-3 rounded-2xl bg-[#005c4b] hover:bg-[#00735e] border border-[#00a884]/40 text-white font-semibold text-xs flex items-center justify-between transition"
              >
                <span className="flex items-center gap-2">
                  {activeCallType === 'video' ? (
                    <Video className="w-4 h-4 text-[#25d366]" />
                  ) : (
                    <Radio className="w-4 h-4 text-[#25d366]" />
                  )}
                  <span>Live {activeCallType === 'video' ? 'Video' : 'Voice'} Call</span>
                </span>
                <span className="bg-[#25d366] text-[#0b141a] px-2.5 py-0.5 rounded-full font-bold text-[11px]">
                  Join
                </span>
              </button>
            </div>
          )}

          {/* WhatsApp Mobile Contact List Scroll Area */}
          <div className="flex-1 overflow-y-auto pb-20">
            {/* Recent Archive Undo Toast */}
            {recentArchived && !showArchivedView && (
              <div className="mx-3.5 mb-2 px-3 py-2 rounded-xl bg-[#202c33] border border-[#00a884]/40 flex items-center justify-between gap-2 text-xs shadow-lg animate-in fade-in slide-in-from-top-1 duration-150">
                <span className="text-slate-200 truncate">
                  Archived <strong className="text-white">{recentArchived.name}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onUnarchiveChat?.(recentArchived.id);
                    setRecentArchived(null);
                  }}
                  className="text-[#00a884] hover:text-[#25d366] font-bold shrink-0 px-2 py-0.5 rounded-lg bg-[#0b141a] transition"
                >
                  Undo
                </button>
              </div>
            )}

            {showArchivedView ? (
              /* Archived Chats View */
              <div className="space-y-3 animate-in fade-in slide-in-from-right-2 duration-150">
                <div className="flex items-center justify-between px-1 py-1.5 border-b border-[#222e35]">
                  <button
                    type="button"
                    onClick={() => setShowArchivedView(false)}
                    className="flex items-center gap-2 text-xs font-bold text-slate-200 hover:text-[#00a884] transition"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Archived ({totalArchivedCount})</span>
                  </button>

                  {totalArchivedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        [
                          ...archivedDirectChats.map((d) => d.id),
                          ...archivedCustomRoomIds,
                        ].forEach((id) => onUnarchiveChat?.(id));
                        setShowArchivedView(false);
                      }}
                      className="text-[11px] font-semibold text-[#00a884] hover:text-[#25d366] px-2 py-0.5 rounded-lg transition"
                    >
                      Unarchive all
                    </button>
                  )}
                </div>

                {totalArchivedCount === 0 ? (
                  <div className="py-8 px-3 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-[#202c33] text-slate-400 flex items-center justify-center mx-auto">
                      <Archive className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-semibold text-slate-300">No archived chats</p>
                    <p className="text-[11px] text-slate-500">
                      Swipe left on any chat or group to move it here.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowArchivedView(false)}
                      className="mt-2 px-3 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-xs font-semibold text-slate-200 transition"
                    >
                      Back to Chats
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[10px] text-slate-500 px-2">
                      Swipe left on a chat to move it back to main list
                    </p>

                    {archivedDirectChats.map((dc) => {
                      const isActive = currentRoomId === dc.id;
                      return (
                        <SwipeableChatItem
                          key={dc.id}
                          isArchived
                          onSwipeAction={() => onUnarchiveChat?.(dc.id)}
                          onClick={() => {
                            if (longPressTriggeredRef.current) {
                              longPressTriggeredRef.current = false;
                              return;
                            }
                            onSelectRoom(dc.id);
                          }}
                        >
                          <div
                            {...makeRowMenuHandlers({ roomId: dc.id, name: dc.name, isArchived: true })}
                            className={`w-full px-3 py-2.5 rounded-2xl text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                              isActive
                                ? 'bg-[#2a3942] text-white'
                                : 'bg-[#182229] text-slate-300 hover:bg-[#202c33]'
                            }`}
                          >
                            <div className="flex items-center gap-3 truncate min-w-0 pr-6">
                              <div
                                className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0 opacity-85"
                                style={{ backgroundColor: dc.avatarColor || '#00a884' }}
                              >
                                {dc.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="truncate text-left">
                                <p className="truncate font-semibold text-sm text-white">{dc.name}</p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {dc.lastMessage || 'Archived direct message'}
                                </p>
                              </div>
                            </div>
                          </div>
                        </SwipeableChatItem>
                      );
                    })}

                    {archivedCustomRoomIds.map((customId) => {
                      const isActive = currentRoomId === customId;
                      return (
                        <SwipeableChatItem
                          key={customId}
                          isArchived
                          onSwipeAction={() => onUnarchiveChat?.(customId)}
                          onClick={() => {
                            if (longPressTriggeredRef.current) {
                              longPressTriggeredRef.current = false;
                              return;
                            }
                            onSelectRoom(customId);
                          }}
                        >
                          <div
                            {...makeRowMenuHandlers({
                              roomId: customId,
                              name: `#${customId}`,
                              isArchived: true,
                            })}
                            className={`w-full px-3 py-2.5 rounded-2xl text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                              isActive
                                ? 'bg-[#2a3942] text-white'
                                : 'bg-[#182229] text-slate-300 hover:bg-[#202c33]'
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate pr-6">
                              <Hash className="w-4 h-4 shrink-0 text-[#00a884]" />
                              <span className="truncate text-sm text-white">#{customId}</span>
                            </div>
                          </div>
                        </SwipeableChatItem>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Main WhatsApp Mobile Contact & Chat List View */
              <div>
                {totalArchivedCount > 0 && !contactSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => setShowArchivedView(true)}
                    className="w-full px-4 py-3 hover:bg-[#182229] active:bg-[#202c33] flex items-center justify-between transition border-b border-[#222e35]/45"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 flex items-center justify-center text-[#00a884] shrink-0">
                        <Archive className="w-5 h-5" />
                      </div>
                      <span className="text-[15px] font-semibold text-[#e9edef] truncate">
                        Archived
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-[#00a884] tabular-nums pr-1">
                      {totalArchivedCount}
                    </span>
                  </button>
                )}

                {/* Direct 1-on-1 Contacts */}
                {(chatFilter === 'all' || chatFilter === 'direct' || chatFilter === 'online') &&
                  activeDirectChats
                    .filter((dc) => {
                      const peerUser = findLivePeerForDm(dc);
                      if (chatFilter === 'online' && !peerUser?.isOnline) return false;
                      const q = contactSearch.trim().toLowerCase();
                      if (!q) return true;
                      const liveRoom = roomLastMessages[dc.id];
                      const searchablePreview = liveRoom?.preview || dc.lastMessage || '';
                      return (
                        dc.name.toLowerCase().includes(q) ||
                        searchablePreview.toLowerCase().includes(q)
                      );
                    })
                    .map((dc) => {
                      const isActive = currentRoomId === dc.id;
                      const liveRoom = roomLastMessages[dc.id];
                      const rawPreview = liveRoom?.preview ?? dc.lastMessage ?? '';
                      const isOutgoingPreview =
                        liveRoom?.isOutgoing ?? rawPreview.startsWith('You: ');
                      const previewText = rawPreview.startsWith('You: ')
                        ? rawPreview.slice(5)
                        : rawPreview || 'Tap to message';
                      const peerUser = findLivePeerForDm(dc);
                      const isPeerOnline = Boolean(peerUser?.isOnline);
                      const timestampLabel = formatContactTimestamp(
                        liveRoom?.timestamp ?? dc.lastTimestamp
                      );
                      return (
                        <SwipeableChatItem
                          key={dc.id}
                          isArchived={false}
                          onSwipeAction={() => handleArchiveWithToast(dc.id, dc.name)}
                          onClick={() => {
                            if (longPressTriggeredRef.current) {
                              longPressTriggeredRef.current = false;
                              return;
                            }
                            onSelectRoom(dc.id);
                          }}
                        >
                          <div
                            {...makeRowMenuHandlers({ roomId: dc.id, name: dc.name, isArchived: false })}
                            className={`w-full min-h-[72px] px-4 py-2.5 flex items-center justify-between gap-3 transition cursor-pointer ${
                              isActive ? 'bg-[#202c33]' : 'bg-[#111b21] hover:bg-[#182229] active:bg-[#202c33]'
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                              <UserAvatar
                                name={dc.name}
                                avatarColor={peerUser?.avatarColor || dc.avatarColor || '#00a884'}
                                avatarUrl={peerUser?.avatarUrl || dc.avatarUrl}
                                sizeClass="w-12 h-12"
                                textClass="text-sm"
                                status={isPeerOnline ? 'online' : 'offline'}
                              />
                              <div className="min-w-0 flex-1 border-b border-[#222e35]/45 pb-2.5 -mb-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="truncate font-semibold text-[15px] text-[#e9edef] leading-snug">
                                    {dc.name}
                                  </p>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {mutedRooms[dc.id] && (
                                      <BellOff
                                        className="w-3.5 h-3.5 text-[#8696a0]"
                                        aria-label="Notifications muted"
                                      />
                                    )}
                                    <span
                                      className={`text-[11px] tabular-nums ${
                                        isPeerOnline ? 'text-[#25d366]' : 'text-[#8696a0]'
                                      }`}
                                    >
                                      {isPeerOnline ? 'Online' : timestampLabel}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 mt-0.5">
                                  <p className="text-[13px] text-[#8696a0] truncate flex items-center gap-1 min-w-0">
                                    {isOutgoingPreview && (
                                      <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] shrink-0" />
                                    )}
                                    <span className="truncate">{previewText}</span>
                                  </p>
                                </div>
                              </div>
                            </div>
                            {onQuickReply && (
                              <button
                                type="button"
                                data-no-swipe="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  openRoomContextMenu(rect.left - 180, rect.bottom + 6, {
                                    roomId: dc.id,
                                    name: dc.name,
                                    isArchived: false,
                                  });
                                }}
                                className="shrink-0 sm:group-hover/row:mr-8 min-h-[36px] min-w-[36px] p-1.5 rounded-full hover:bg-[#2a3942] text-amber-300/85 hover:text-amber-300 flex items-center justify-center transition-all"
                                title={`Quick reply to ${dc.name} (or right-click / long-press)`}
                              >
                                <Zap className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </SwipeableChatItem>
                      );
                    })}

                {/* Custom Group Rooms (only user-created groups, never preset rooms) */}
                {(chatFilter === 'all' || chatFilter === 'groups') &&
                  !IGNORED_SYSTEM_ROOMS.has(currentRoomId) &&
                  !currentRoomId.startsWith('dm-') &&
                  !archivedChatIds.includes(currentRoomId) &&
                  (!contactSearch.trim() ||
                    currentRoomId.toLowerCase().includes(contactSearch.trim().toLowerCase())) && (() => {
                    const customLive = roomLastMessages[currentRoomId];
                    const customTime = formatContactTimestamp(customLive?.timestamp);
                    const displayGroupName = currentRoomId
                      .replace(/^grp-/, '')
                      .replace(/-[a-z0-9]{4,}$/i, '')
                      .replace(/[-_]+/g, ' ') || currentRoomId;
                    return (
                      <SwipeableChatItem
                        isArchived={false}
                        onSwipeAction={() => handleArchiveWithToast(currentRoomId, displayGroupName)}
                        onClick={() => {
                          if (longPressTriggeredRef.current) {
                            longPressTriggeredRef.current = false;
                            return;
                          }
                          onSelectRoom(currentRoomId);
                        }}
                      >
                        <div
                          {...makeRowMenuHandlers({
                            roomId: currentRoomId,
                            name: displayGroupName,
                            isArchived: false,
                          })}
                          className="w-full min-h-[72px] px-4 py-2.5 flex items-center justify-between gap-3 bg-[#202c33] cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <div className="w-12 h-12 rounded-full bg-[#00a884]/20 text-[#00a884] flex items-center justify-center">
                                <Hash className="w-5 h-5" />
                              </div>
                              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#202c33] bg-[#25d366]" />
                            </div>
                            <div className="min-w-0 flex-1 border-b border-[#222e35]/45 pb-2.5 -mb-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-[15px] font-semibold text-[#e9edef] leading-snug capitalize">
                                  {displayGroupName}
                                </p>
                                <span className="text-[11px] text-[#00a884] tabular-nums shrink-0">
                                  {customTime || 'Active'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 mt-0.5 min-w-0">
                                {customLive?.isOutgoing && (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] shrink-0" />
                                )}
                                <p className="text-[13px] text-[#8696a0] truncate">
                                  {customLive?.preview || 'Group chat'}
                                </p>
                              </div>
                            </div>
                          </div>
                          {onQuickReply && (
                            <button
                              type="button"
                              data-no-swipe="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                openRoomContextMenu(rect.left - 180, rect.bottom + 6, {
                                  roomId: currentRoomId,
                                  name: displayGroupName,
                                  isArchived: false,
                                });
                              }}
                              className="shrink-0 sm:group-hover/row:mr-8 min-h-[36px] min-w-[36px] p-1.5 rounded-full hover:bg-[#2a3942] text-amber-300/85 hover:text-amber-300 flex items-center justify-center transition-all"
                              title="Quick reply without switching chat"
                            >
                              <Zap className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </SwipeableChatItem>
                    );
                  })()}

                {/* Online & App-Added People (tap to start 1-on-1 chat immediately) */}
                {(chatFilter === 'all' || chatFilter === 'direct' || chatFilter === 'online') && (() => {
                  const cleanSelf = (currentUserId || '').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
                  const peopleToDiscover = allAppPeople.filter((u) => {
                    if (chatFilter === 'online' && !u.isOnline) return false;
                    const cleanU = u.id.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
                    const expectedDmId = cleanSelf && cleanU ? `dm-${[cleanSelf, cleanU].sort().join('-')}` : '';
                    const alreadyInDirectChats = directChats.some(
                      (dc) =>
                        (expectedDmId && dc.id === expectedDmId) ||
                        dc.name.trim().toLowerCase() === u.name.trim().toLowerCase()
                    );
                    if (alreadyInDirectChats) return false;
                    const q = contactSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      u.name.toLowerCase().includes(q) ||
                      (u.phone && u.phone.toLowerCase().includes(q)) ||
                      (u.about && u.about.toLowerCase().includes(q))
                    );
                  });

                  if (peopleToDiscover.length === 0) {
                    if (activeDirectChats.length === 0) {
                      return (
                        <div className="py-12 px-6 text-center space-y-3">
                          <div className="w-14 h-14 rounded-full bg-[#202c33] text-[#00a884] flex items-center justify-center mx-auto">
                            <MessageSquare className="w-6 h-6" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-white">Start messaging on REDTEXT</p>
                            <p className="text-xs text-[#8696a0] mt-1 leading-relaxed max-w-xs mx-auto">
                              Add a person or share your QR invite link. Everyone who joins this app and anyone currently online appears right here.
                            </p>
                          </div>
                          <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                            <button
                              type="button"
                              onClick={onOpenAddPeopleModal}
                              className="px-4 py-2 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold flex items-center gap-1.5 transition"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Add People</span>
                            </button>
                            <button
                              type="button"
                              onClick={onOpenShareModal}
                              className="px-4 py-2 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition"
                            >
                              <QrCode className="w-3.5 h-3.5 text-[#00a884]" />
                              <span>Share Invite</span>
                            </button>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }

                  return (
                    <div className="pt-2">
                      <p className="px-4 py-1.5 text-[11px] font-semibold text-[#8696a0] uppercase tracking-wider flex items-center justify-between">
                        <span>People on REDTEXT ({peopleToDiscover.length})</span>
                        <span className="text-[#25d366]">
                          {peopleToDiscover.filter((p) => p.isOnline).length} online
                        </span>
                      </p>
                      {peopleToDiscover.map((user) => {
                        const cleanTargetId = user.id.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
                        const dmId = `dm-${[cleanSelf || 'self', cleanTargetId].sort().join('-')}`;
                        const isOnline = Boolean(user.isOnline);
                        return (
                          <button
                            key={user.id}
                            type="button"
                            {...makeRowMenuHandlers({ roomId: dmId, name: user.name, isArchived: false })}
                            onClick={() => {
                              if (longPressTriggeredRef.current) {
                                longPressTriggeredRef.current = false;
                                return;
                              }
                              onStartDirectChat?.(user);
                            }}
                            className="w-full min-h-[70px] px-4 py-2.5 flex items-center justify-between gap-3 bg-[#111b21] hover:bg-[#182229] active:bg-[#202c33] text-left transition"
                          >
                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                              <UserAvatar
                                name={user.name}
                                avatarColor={user.avatarColor || '#00a884'}
                                avatarUrl={user.avatarUrl}
                                sizeClass="w-12 h-12"
                                textClass="text-sm"
                                status={isOnline ? 'online' : 'offline'}
                              />
                              <div className="min-w-0 flex-1 border-b border-[#222e35]/45 pb-2.5 -mb-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="truncate font-semibold text-[15px] text-[#e9edef]">
                                    {user.name}
                                  </p>
                                  <span
                                    className={`text-[11px] tabular-nums shrink-0 font-medium ${
                                      isOnline ? 'text-[#25d366]' : 'text-[#8696a0]'
                                    }`}
                                  >
                                    {isOnline ? 'Online' : user.id.startsWith('contact-') ? 'Contact' : 'Offline'}
                                  </span>
                                </div>
                                <p className="text-[13px] text-[#8696a0] truncate mt-0.5 flex items-center gap-1.5">
                                  <span className="truncate">
                                    {user.about || 'Hey there! I am using REDTEXT.'}
                                  </span>
                                  {user.phone && <span className="shrink-0">· {user.phone}</span>}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 opacity-80">{getDeviceIcon(user.deviceType)}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* WhatsApp Android Floating Action Button (New Chat / Add People) */}
          <button
            type="button"
            onClick={onOpenAddPeopleModal}
            className="absolute bottom-18 right-4 z-20 w-13 h-13 rounded-2xl bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] flex items-center justify-center shadow-xl shadow-black/50 transition"
            title="New Chat / Add People"
          >
            <UserPlus className="w-5 h-5 stroke-[2.5]" />
          </button>
        </>
      )}

      {/* Meta WhatsApp Material 3 Bottom Navigation Bar (Chats / Updates / People / Calls) */}
      <nav className="grid grid-cols-4 border-t border-[#222e35] bg-[#111b21] min-h-[60px] pb-safe shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('chats')}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 transition active:scale-95"
        >
          <div
            className={`px-4 py-1 rounded-full transition ${
              activeTab === 'chats' ? 'bg-[#00a884]/20 text-[#00a884]' : 'text-slate-400'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
          </div>
          <span
            className={`text-[11px] font-semibold ${
              activeTab === 'chats' ? 'text-white' : 'text-slate-400'
            }`}
          >
            Chats
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('status')}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 transition relative active:scale-95"
        >
          <div
            className={`px-4 py-1 rounded-full transition ${
              activeTab === 'status' ? 'bg-[#00a884]/20 text-[#00a884]' : 'text-slate-400'
            }`}
          >
            <CircleDashed className="w-4 h-4" />
          </div>
          <span
            className={`text-[11px] font-semibold ${
              activeTab === 'status' ? 'text-white' : 'text-slate-400'
            }`}
          >
            Updates
          </span>
          {hasUnviewedPeerStatuses && (
            <span className="absolute top-1.5 right-1/4 w-2 h-2 rounded-full bg-[#25d366]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('people')}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 transition relative active:scale-95"
        >
          <div
            className={`px-4 py-1 rounded-full transition ${
              activeTab === 'people' ? 'bg-[#00a884]/20 text-[#00a884]' : 'text-slate-400'
            }`}
          >
            <Users className="w-4 h-4" />
          </div>
          <span
            className={`text-[11px] font-semibold ${
              activeTab === 'people' ? 'text-white' : 'text-slate-400'
            }`}
          >
            People
          </span>
          {onlineAppPeople.length > 0 && (
            <span className="absolute top-1.5 right-1/4 w-2 h-2 rounded-full bg-[#25d366]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('calls')}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 transition relative active:scale-95"
        >
          <div
            className={`px-4 py-1 rounded-full transition ${
              activeTab === 'calls' ? 'bg-[#00a884]/20 text-[#00a884]' : 'text-slate-400'
            }`}
          >
            <PhoneCall className="w-4 h-4" />
          </div>
          <span
            className={`text-[11px] font-semibold ${
              activeTab === 'calls' ? 'text-white' : 'text-slate-400'
            }`}
          >
            Calls
          </span>
          {hasActiveCallInRoom ? (
            <span className="absolute top-1.5 right-1/4 w-2 h-2 rounded-full bg-[#25d366]" />
          ) : callLogs.some((l) => l.direction === 'missed') ? (
            <span className="absolute top-1 right-[22%] min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
              {callLogs.filter((l) => l.direction === 'missed').length}
            </span>
          ) : null}
        </button>
      </nav>

      {/* Meta WhatsApp Status Composer, Privacy & Viewer Modals */}
      <StatusComposerModal
        isOpen={statusComposerMode !== null}
        initialMode={statusComposerMode || 'text'}
        statusPrivacy={statusPrivacy}
        onOpenPrivacySettings={() => setIsStatusPrivacyOpen(true)}
        onClose={() => setStatusComposerMode(null)}
        onPostStatus={(st) =>
          onPostStatus?.({
            ...st,
            privacyMode: statusPrivacy.mode,
            excludedUserIds:
              statusPrivacy.mode === 'contacts_except' ? statusPrivacy.excludedUserIds : [],
            includedUserIds:
              statusPrivacy.mode === 'only_share_with' ? statusPrivacy.includedUserIds : [],
          })
        }
      />

      <StatusPrivacyModal
        isOpen={isStatusPrivacyOpen}
        privacy={statusPrivacy}
        peers={users.filter((u) => u.id !== currentUserId && !blockedUserIds.includes(u.id))}
        onSave={handleSaveStatusPrivacy}
        onClose={() => setIsStatusPrivacyOpen(false)}
      />

      {activeViewerStatuses && activeViewerStatuses.length > 0 && (
        <StatusViewerModal
          statuses={activeViewerStatuses}
          currentUserId={currentUserId}
          onClose={() => setViewerUserId(null)}
          onViewStatus={(id, emoji) => onViewStatus?.(id, emoji)}
          onReactStatus={(id, emoji) => onReactStatus?.(id, emoji)}
          onDeleteStatus={(id) => {
            onDeleteStatus?.(id);
            if (activeViewerStatuses.length <= 1) {
              setViewerUserId(null);
            }
          }}
        />
      )}

      {/* Floating Chat Context Menu with 1-Tap Quick Reply */}
      {contextMenuState && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px]"
            onClick={() => setContextMenuState(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenuState(null);
            }}
          />
          <div
            role="menu"
            style={{ left: contextMenuState.x, top: contextMenuState.y }}
            className="fixed z-50 w-[268px] rounded-2xl bg-[#1f2c34] border border-[#2f3e46] shadow-2xl p-2.5 text-slate-100 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#2a3942]">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                  <Zap className="w-3 h-3" />
                  <span>Quick Reply</span>
                </p>
                <p className="text-xs font-semibold text-white truncate">
                  {contextMenuState.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContextMenuState(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#2a3942] transition"
                aria-label="Close quick reply menu"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {onQuickReply && (
              <>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {QUICK_REPLY_PHRASES.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => {
                        onQuickReply(contextMenuState.roomId, phrase, contextMenuState.name);
                        setContextMenuState(null);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#2a3942] hover:bg-[#00a884] text-slate-100 hover:text-[#0b141a] text-[11px] font-semibold transition active:scale-95 text-left"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = customQuickReply.trim();
                    if (!trimmed) return;
                    onQuickReply(contextMenuState.roomId, trimmed, contextMenuState.name);
                    setCustomQuickReply('');
                    setContextMenuState(null);
                  }}
                  className="flex items-center gap-1 bg-[#111b21] border border-[#2a3942] rounded-xl p-1 mb-2"
                >
                  <input
                    type="text"
                    value={customQuickReply}
                    onChange={(e) => setCustomQuickReply(e.target.value)}
                    placeholder="Custom quick reply..."
                    className="bg-transparent text-xs text-white px-2 py-1 outline-none w-full placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={!customQuickReply.trim()}
                    className="p-1.5 rounded-lg bg-[#00a884] disabled:bg-[#202c33] text-[#0b141a] disabled:text-slate-500 transition shrink-0"
                    title="Send quick reply"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </>
            )}

            <div className="pt-1.5 border-t border-[#2a3942] flex flex-col gap-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  const targetId = contextMenuState.roomId;
                  setContextMenuState(null);
                  onSelectRoom(targetId);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl hover:bg-[#2a3942] text-left flex items-center gap-2 text-slate-200 transition"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Open full chat</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const { roomId: id, name, isArchived } = contextMenuState;
                  setContextMenuState(null);
                  if (isArchived) {
                    onUnarchiveChat?.(id);
                  } else {
                    handleArchiveWithToast(id, name);
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-xl hover:bg-[#2a3942] text-left flex items-center gap-2 text-slate-300 transition"
              >
                {contextMenuState.isArchived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5 text-sky-400" />
                    <span>Unarchive chat</span>
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5 text-slate-400" />
                    <span>Archive chat</span>
                  </>
                )}
              </button>
              {onDeleteChat && (
                <button
                  type="button"
                  onClick={() => {
                    const { roomId: id, name } = contextMenuState;
                    setContextMenuState(null);
                    onDeleteChat(id, name);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl hover:bg-rose-500/15 text-left flex items-center gap-2 text-rose-300 font-medium transition"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>Delete chat</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
