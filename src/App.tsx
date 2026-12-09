import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Send,
  Mic,
  Image,
  Smile,
  Phone,
  PhoneOff,
  Video,
  ArrowLeft,
  MoreVertical,
  X,
  Search,
  Share2,
  Settings,
  Radio,
  Wifi,
  WifiOff,
  Sparkles,
  UserPlus,
  Reply,
  Download,
  Smartphone,
  Calendar,
  User as UserIcon,
  Images,
  CheckCheck,
  Lock,
  ShieldCheck,
  EyeOff,
  Zap,
  Trash2,
  Power,
  AlertTriangle,
  Bell,
  BellOff,
  Contact,
  Palette,
  Flag,
} from 'lucide-react';
import { useChatSocket } from './hooks/useChatSocket.ts';
import { useWebRTC } from './hooks/useWebRTC.ts';
import { RoomSidebar } from './components/RoomSidebar.tsx';
import { ChatMessageItem } from './components/ChatMessageItem.tsx';
import { VoiceNoteRecorder } from './components/VoiceNoteRecorder.tsx';
import { AudioCallOverlay } from './components/AudioCallOverlay.tsx';
import { IncomingCallModal } from './components/IncomingCallModal.tsx';
import { ShareRoomModal } from './components/ShareRoomModal.tsx';
import { ShareContactModal } from './components/ShareContactModal.tsx';
import { WallpaperPickerModal } from './components/WallpaperPickerModal.tsx';
import { UserProfileModal } from './components/UserProfileModal.tsx';
import { MicDiagnosticModal } from './components/MicDiagnosticModal.tsx';
import { ImageLightboxModal } from './components/ImageLightboxModal.tsx';
import { MessageInfoModal } from './components/MessageInfoModal.tsx';
import { PinnedMessageBanner } from './components/PinnedMessageBanner.tsx';
import { AddPeopleModal } from './components/AddPeopleModal.tsx';
import { InstallAppModal } from './components/InstallAppModal.tsx';
import { AndroidInstallBanner } from './components/AndroidInstallBanner.tsx';
import { AiAssistantModal } from './components/AiAssistantModal.tsx';
import { PhoneLoginModal } from './components/PhoneLoginModal.tsx';
import { WhatsAppSettingsModal, WhatsAppSettingsProps } from './components/WhatsAppSettingsModal.tsx';
import { MediaGalleryModal } from './components/MediaGalleryModal.tsx';
import { AppLockOverlay } from './components/AppLockOverlay.tsx';
import { CallInsightsModal } from './components/CallInsightsModal.tsx';
import { RedTextLogo, MetaBrandLockup } from './components/RedTextLogo.tsx';
import {
  DeviceType,
  ChatMessage,
  QuotedMessage,
  ChatBackgroundId,
  CallLogEntry,
  CallInsights,
  NetworkPreference,
} from './types/chat.ts';
import { CallCapturePayload } from './utils/callCapture.ts';
import { CHAT_BACKGROUNDS, getChatBackgroundClass } from './constants/chatBackgrounds.ts';
import { encryptRoomText, decryptRoomText, isEncryptedPayload, generateSalt, hashPinWithSalt } from './utils/crypto.ts';
import {
  auth,
  firebaseSignOut,
  syncVerifiedUserToFirestore,
  AuthMethod,
} from './firebase.ts';

// Auto-detect device
function detectInitialDevice(): DeviceType {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows/i.test(ua)) return 'windows';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'mobile';
  return 'web';
}

const DEFAULT_AVATARS = [
  '#10b981', // WhatsApp Emerald
  '#06b6d4',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f43f5e',
  '#f97316',
  '#3b82f6',
];

export default function App() {
  // Query param check for room & user
  const searchParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const rawRoomParam = searchParams.get('room');
  const initialRoom =
    rawRoomParam && !['general', 'tech', 'voice'].includes(rawRoomParam)
      ? rawRoomParam
      : 'lobby';

  // User identity state (Phone Number is Main option; Google / Email also supported)
  const [userPhone, setUserPhone] = useState<string>(() => {
    return localStorage.getItem('echolive_phone') || '';
  });
  const [userEmail, setUserEmail] = useState<string>(() => {
    return localStorage.getItem('echolive_email') || '';
  });
  const [authMethod, setAuthMethod] = useState<AuthMethod>(() => {
    const saved = localStorage.getItem('echolive_auth_method');
    return saved === 'google' || saved === 'email' ? saved : 'phone';
  });
  const [userAbout, setUserAbout] = useState<string>(() => {
    const saved = localStorage.getItem('echolive_about');
    if (!saved || saved === 'Hey there! I am using WhatsApp.') return 'Hey there! I am using REDTEXT.';
    return saved;
  });
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    const hasIdentity = Boolean(
      localStorage.getItem('echolive_phone') || localStorage.getItem('echolive_email')
    );
    const loggedIn = localStorage.getItem('echolive_is_logged_in') === 'true';
    return hasIdentity && loggedIn;
  });
  const [isPhoneLoginOpen, setIsPhoneLoginOpen] = useState<boolean>(() => {
    const hasIdentity = Boolean(
      localStorage.getItem('echolive_phone') || localStorage.getItem('echolive_email')
    );
    const loggedIn = localStorage.getItem('echolive_is_logged_in') === 'true';
    return !hasIdentity || !loggedIn;
  });

  const [userName, setUserName] = useState<string>(() => {
    return localStorage.getItem('echolive_username') || `User_${Math.floor(1000 + Math.random() * 9000)}`;
  });
  const [avatarColor, setAvatarColor] = useState<string>(() => {
    return localStorage.getItem('echolive_avatar') || DEFAULT_AVATARS[0];
  });
  const [avatarUrl, setAvatarUrl] = useState<string>(() => {
    return localStorage.getItem('echolive_avatar_url') || '';
  });
  const [deviceType, setDeviceType] = useState<DeviceType>(() => {
    const saved = localStorage.getItem('echolive_device') as DeviceType;
    return saved || detectInitialDevice();
  });

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_sound') !== 'false';
  });

  const [chatBackground, setChatBackground] = useState<ChatBackgroundId>(() => {
    return (localStorage.getItem('echolive_chat_bg') as ChatBackgroundId) || 'default';
  });
  const [roomChatBackgrounds, setRoomChatBackgrounds] = useState<Record<string, ChatBackgroundId>>(() => {
    try {
      const saved = localStorage.getItem('echolive_room_chat_bgs');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  // Direct 1-on-1 chats stored locally (real contacts and peers only)
  const [directChats, setDirectChats] = useState<
    Array<{
      id: string;
      name: string;
      avatarColor?: string;
      avatarUrl?: string;
      lastMessage?: string;
      lastTimestamp?: number;
    }>
  >(() => {
    try {
      const saved = localStorage.getItem('echolive_direct_chats');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (c) => c && c.id !== 'dm-sarah-chen' && c.id !== 'dm-alex-rivera'
          );
        }
      }
    } catch {}
    return [];
  });

  // Live latest message preview & timestamp per room for WhatsApp contact list
  const [roomLastMessages, setRoomLastMessages] = useState<
    Record<string, { preview: string; timestamp: number; isOutgoing?: boolean }>
  >(() => {
    try {
      const saved = localStorage.getItem('echolive_room_previews');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  // Archived chats/rooms stored locally
  const [archivedChatIds, setArchivedChatIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('echolive_archived_chats');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((id) => !['lobby', 'general', 'tech', 'voice'].includes(id));
        }
      }
    } catch {}
    return [];
  });

  const saveArchivedChatIds = (updated: string[]) => {
    setArchivedChatIds(updated);
    try {
      localStorage.setItem('echolive_archived_chats', JSON.stringify(updated));
    } catch {}
  };

  const handleArchiveChat = (chatId: string) => {
    if (!archivedChatIds.includes(chatId)) {
      saveArchivedChatIds([...archivedChatIds, chatId]);
    }
  };

  const handleUnarchiveChat = (chatId: string) => {
    saveArchivedChatIds(archivedChatIds.filter((id) => id !== chatId));
  };

  // WhatsApp Settings & Android Preferences
  const [vibrationEnabled, setVibrationEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_vibration') !== 'false';
  });
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_read_receipts') !== 'false';
  });
  const [roomReadReceiptsOverrides, setRoomReadReceiptsOverrides] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('echolive_room_read_receipts');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const [mutedRooms, setMutedRooms] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('echolive_muted_rooms');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const [toastNotification, setToastNotification] = useState<{
    id: number;
    text: string;
    enabled: boolean;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [typingIndicatorsEnabled, setTypingIndicatorsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_typing_indicators') !== 'false';
  });
  const [enterToSend, setEnterToSend] = useState<boolean>(() => {
    return localStorage.getItem('echolive_enter_sends') !== 'false';
  });
  const [hdVideoEnabled, setHdVideoEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_hd_video') !== 'false';
  });
  const [autoTranscribeCalls, setAutoTranscribeCalls] = useState<boolean>(() => {
    return localStorage.getItem('echolive_auto_transcribe') === 'true';
  });
  const [networkPreference, setNetworkPreference] = useState<NetworkPreference>(() => {
    const saved = localStorage.getItem('echolive_network_preference');
    if (saved === 'wifi' || saved === 'cellular') return saved;
    const navConn = typeof navigator !== 'undefined' ? (navigator as any).connection : undefined;
    if (navConn?.type === 'cellular') return 'cellular';
    return 'wifi';
  });
  const [backgroundNotificationsEnabled, setBackgroundNotificationsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_bg_notifications') !== 'false';
  });
  const [keepAliveEnabled, setKeepAliveEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_keep_alive') !== 'false';
  });
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Top-Notch Security & Privacy State
  const [pinHash, setPinHash] = useState<string>(() => localStorage.getItem('echolive_pin_hash') || '');
  const [pinSalt, setPinSalt] = useState<string>(() => localStorage.getItem('echolive_pin_salt') || '');
  const [isAppLocked, setIsAppLocked] = useState<boolean>(() => {
    return Boolean(localStorage.getItem('echolive_pin_hash') && localStorage.getItem('echolive_pin_salt'));
  });
  const [appLockDelaySeconds, setAppLockDelaySeconds] = useState<number>(() => {
    const raw = Number(localStorage.getItem('echolive_lock_delay'));
    return Number.isFinite(raw) && raw >= 0 ? raw : 60;
  });
  const hiddenAtRef = useRef<number | null>(null);

  const [privacyBlurEnabled, setPrivacyBlurEnabled] = useState<boolean>(() => {
    return localStorage.getItem('echolive_privacy_blur') === 'true';
  });
  const [isWindowBlurred, setIsWindowBlurred] = useState<boolean>(false);

  const [sharePhoneInRooms, setSharePhoneInRooms] = useState<boolean>(() => {
    return localStorage.getItem('echolive_share_phone') === 'true';
  });

  const [roomPassphrases, setRoomPassphrases] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('echolive_room_keys');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  const [disappearingTimers, setDisappearingTimers] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('echolive_disappearing_timers');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  const [blockedUsers, setBlockedUsers] = useState<Array<{ id: string; name: string }>>(() => {
    try {
      const saved = localStorage.getItem('echolive_blocked_users');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Recent Call History (WhatsApp Calls Tab)
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem('echolive_call_logs');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  const activeCallLogIdRef = useRef<string | null>(null);
  const lastCallLogIdRef = useRef<string | null>(null);
  const activeCallStartedAtRef = useRef<number | null>(null);

  // Gemini Call Summary & Actionable Insights Modal State
  const [callInsightsState, setCallInsightsState] = useState<{
    isOpen: boolean;
    callLogId: string | null;
    roomName: string;
    callType: 'audio' | 'video';
    durationSeconds: number;
    insights: CallInsights | null;
    isLoading: boolean;
    error: string | null;
    audioUrl?: string;
    lastCapture?: CallCapturePayload | null;
  }>({
    isOpen: false,
    callLogId: null,
    roomName: '',
    callType: 'audio',
    durationSeconds: 0,
    insights: null,
    isLoading: false,
    error: null,
    audioUrl: undefined,
    lastCapture: null,
  });
  const pendingIncomingCallRef = useRef<{
    callId: string;
    roomId: string;
    roomName: string;
    callType: 'audio' | 'video';
    callerName: string;
    callerId: string;
  } | null>(null);
  const handledIncomingCallIdsRef = useRef<Set<string>>(new Set());

  const recordCallLog = useCallback(
    (
      targetRoomId: string,
      targetRoomName: string,
      type: 'audio' | 'video',
      direction: 'outgoing' | 'incoming' | 'missed',
      callerName: string,
      status?: 'completed' | 'missed' | 'declined' | 'ongoing'
    ): string => {
      const id = `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const entry: CallLogEntry = {
        id,
        roomId: targetRoomId,
        roomName: targetRoomName,
        callType: type,
        direction,
        timestamp: Date.now(),
        callerName,
        status,
      };
      setCallLogs((prev) => {
        const updated = [entry, ...prev].slice(0, 60);
        try {
          localStorage.setItem('echolive_call_logs', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      return id;
    },
    []
  );

  const handleDeleteCallLog = useCallback((logId: string) => {
    setCallLogs((prev) => {
      const updated = prev.filter((item) => item.id !== logId);
      try {
        localStorage.setItem('echolive_call_logs', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  const handleClearCallLogs = useCallback(() => {
    setCallLogs([]);
    try {
      localStorage.removeItem('echolive_call_logs');
    } catch {}
  }, []);

  // Mobile Android View Navigation ('list' = Chats/Calls/Settings home, 'chat' = active conversation)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');

  // App Power On / Off Animation Lifecycle ('booting' -> 'on' <-> 'turning-off' -> 'off')
  const [appPowerState, setAppPowerState] = useState<'booting' | 'on' | 'turning-off' | 'off'>('booting');
  const [powerAnimKey, setPowerAnimKey] = useState<number>(1);
  const powerTimerRef = useRef<number | null>(null);

  // UI Modals & Menus
  const [showChatOverflowMenu, setShowChatOverflowMenu] = useState(false);

  useEffect(() => {
    if (!showChatOverflowMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowChatOverflowMenu(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showChatOverflowMenu]);
  const [clearChatTarget, setClearChatTarget] = useState<{
    roomId: string;
    name: string;
    mode: 'clear' | 'delete';
  } | null>(null);
  const [reportUserTarget, setReportUserTarget] = useState<{
    userId: string;
    name: string;
    roomId: string;
    isDirect: boolean;
    candidates: Array<{ id: string; name: string }>;
    reason: string;
    description: string;
    alsoBlock: boolean;
  } | null>(null);
  const [showReportDiscardConfirm, setShowReportDiscardConfirm] = useState(false);
  const [isReportDismissShaking, setIsReportDismissShaking] = useState(false);
  const reportShakeTimerRef = useRef<number | null>(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isShareContactOpen, setIsShareContactOpen] = useState(false);
  const [isWallpaperPickerOpen, setIsWallpaperPickerOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isMicTestOpen, setIsMicTestOpen] = useState(false);
  const [isAddPeopleOpen, setIsAddPeopleOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isMediaGalleryOpen, setIsMediaGalleryOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [selectedMessageForInfo, setSelectedMessageForInfo] = useState<ChatMessage | null>(null);

  // Replying state (WhatsApp style quote)
  const [replyingToMessage, setReplyingToMessage] = useState<ChatMessage | null>(null);

  // Chat Input State
  const [textInput, setTextInput] = useState('');
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  // Search & Filtering State
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUserFilter, setSelectedUserFilter] = useState<string | null>(null);
  const [selectedDateFilter, setSelectedDateFilter] = useState<'all' | 'today' | 'yesterday' | 'older'>('all');

  // PWA Install prompt listener & Standalone mode detection
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  // Incoming message notification banner (allows 1-tap Quick Reply without opening full chat)
  const [incomingQuickBanner, setIncomingQuickBanner] = useState<{
    id: string;
    roomId: string;
    roomLabel: string;
    senderName: string;
    avatarColor: string;
    preview: string;
    replyTo: QuotedMessage;
  } | null>(null);
  const incomingBannerTimerRef = useRef<number | null>(null);

  // Refs synced each render so WebSocket / SW callbacks always see fresh state
  const roomIdRef = useRef<string>(initialRoom);
  const mobileViewRef = useRef<'list' | 'chat'>(mobileView);
  mobileViewRef.current = mobileView;
  const blockedUsersRef = useRef(blockedUsers);
  blockedUsersRef.current = blockedUsers;
  const roomPassphrasesRef = useRef(roomPassphrases);
  roomPassphrasesRef.current = roomPassphrases;
  const directChatsRef = useRef(directChats);
  directChatsRef.current = directChats;
  const mutedRoomsRef = useRef(mutedRooms);
  mutedRoomsRef.current = mutedRooms;
  const isChatObscuredRef = useRef(false);
  isChatObscuredRef.current =
    isSettingsModalOpen ||
    isProfileModalOpen ||
    isShareModalOpen ||
    isInstallModalOpen ||
    isAddPeopleOpen ||
    isMediaGalleryOpen;
  const showToastRef = useRef<((text: string, enabled: boolean) => void) | null>(null);
  const handleQuickReplyRef = useRef<
    ((targetRoomId: string, text: string, targetLabel?: string, replyTo?: QuotedMessage) => void) | null
  >(null);

  // WebRTC signaling dispatcher ref
  const signalingDispatcherRef = useRef<((data: any, roomId: string) => void) | null>(null);

  // Real-time Chat Socket Hook
  const {
    roomId,
    currentUserId,
    connectionStatus,
    roomState,
    directoryUsers,
    typingUsers,
    incomingDirectCall,
    clearIncomingDirectCall,
    switchRoom,
    sendMessage,
    sendQuickReply,
    sendReaction,
    sendTyping,
    markMessagesAsSeen,
    pinMessage,
    postStatus,
    deleteStatus,
    viewStatus,
    reactToStatus,
    clearRoomMessages,
    sendWS,
    signalingLatencyMs,
    measureLatency,
  } = useChatSocket({
    initialRoomId: initialRoom,
    userName,
    phone: sharePhoneInRooms ? userPhone : '',
    about: userAbout,
    avatarColor,
    avatarUrl: avatarUrl || undefined,
    deviceType,
    soundEnabled,
    mutedRooms,
    keepAliveEnabled,
    backgroundNotificationsEnabled,
    onSignalingMessage: (data, rId) => {
      if (signalingDispatcherRef.current) {
        signalingDispatcherRef.current(data, rId);
      }
    },
    onIncomingMessage: (msg) => {
      if (blockedUsersRef.current.some((b) => b.id === msg.userId)) return;

      const preview =
        msg.type === 'voice'
          ? '🎙️ Voice Note'
          : msg.type === 'image'
          ? '📷 Photo'
          : msg.type === 'video'
          ? '🎬 Video'
          : isEncryptedPayload(msg.content)
          ? '🔒 Encrypted message'
          : msg.content;

      setRoomLastMessages((prev) => {
        const updated = {
          ...prev,
          [msg.roomId]: { preview, timestamp: msg.timestamp, isOutgoing: false },
        };
        try {
          localStorage.setItem('echolive_room_previews', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      const matchingDm = directChatsRef.current.find((c) => c.id === msg.roomId);
      if (matchingDm || msg.roomId.startsWith('dm-')) {
        setDirectChats((prev) => {
          const exists = prev.some((c) => c.id === msg.roomId);
          const updated = exists
            ? prev.map((c) =>
                c.id === msg.roomId
                  ? {
                      ...c,
                      name: msg.userName || c.name,
                      avatarColor: msg.userAvatarColor || c.avatarColor,
                      avatarUrl: msg.userAvatarUrl || c.avatarUrl,
                      lastMessage: preview,
                      lastTimestamp: msg.timestamp,
                    }
                  : c
              )
            : [
                {
                  id: msg.roomId,
                  name: msg.userName,
                  avatarColor: msg.userAvatarColor || '#00a884',
                  avatarUrl: msg.userAvatarUrl,
                  lastMessage: preview,
                  lastTimestamp: msg.timestamp,
                },
                ...prev,
              ];
          try {
            localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }

      const isCurrentlyViewingExactChat =
        msg.roomId === roomIdRef.current &&
        mobileViewRef.current === 'chat' &&
        !isChatObscuredRef.current &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible';

      if (isCurrentlyViewingExactChat || mutedRoomsRef.current[msg.roomId]) return;

      const roomLabel = matchingDm
        ? matchingDm.name
        : msg.roomId.startsWith('dm-')
        ? msg.userName
        : `#${msg.roomId}`;

      if (incomingBannerTimerRef.current) {
        clearTimeout(incomingBannerTimerRef.current);
      }
      setIncomingQuickBanner({
        id: msg.id,
        roomId: msg.roomId,
        roomLabel,
        senderName: msg.userName,
        avatarColor: msg.userAvatarColor || '#00a884',
        preview,
        replyTo: {
          id: msg.id,
          userName: msg.userName,
          content: msg.content,
          type: msg.type,
        },
      });
      incomingBannerTimerRef.current = window.setTimeout(() => {
        setIncomingQuickBanner(null);
        incomingBannerTimerRef.current = null;
      }, 9500);
    },
    onDirectMessageAlert: (alertRoomId, msg) => {
      if (blockedUsersRef.current.some((b) => b.id === msg.userId)) return;

      const preview =
        msg.type === 'voice'
          ? '🎙️ Voice Note'
          : msg.type === 'image'
          ? '📷 Photo'
          : msg.type === 'video'
          ? '🎬 Video'
          : isEncryptedPayload(msg.content)
          ? '🔒 Encrypted message'
          : msg.content;

      setRoomLastMessages((prev) => {
        const updated = {
          ...prev,
          [alertRoomId]: { preview, timestamp: msg.timestamp, isOutgoing: false },
        };
        try {
          localStorage.setItem('echolive_room_previews', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      setDirectChats((prev) => {
        const exists = prev.some((c) => c.id === alertRoomId);
        const updated = exists
          ? prev.map((c) =>
              c.id === alertRoomId
                ? {
                    ...c,
                    name: msg.userName || c.name,
                    avatarColor: msg.userAvatarColor || c.avatarColor,
                    avatarUrl: msg.userAvatarUrl || c.avatarUrl,
                    lastMessage: preview,
                    lastTimestamp: msg.timestamp,
                  }
                : c
            )
          : [
              {
                id: alertRoomId,
                name: msg.userName,
                avatarColor: msg.userAvatarColor || '#00a884',
                avatarUrl: msg.userAvatarUrl,
                lastMessage: preview,
                lastTimestamp: msg.timestamp,
              },
              ...prev,
            ];
        try {
          localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      const isCurrentlyViewingExactChat =
        alertRoomId === roomIdRef.current &&
        mobileViewRef.current === 'chat' &&
        !isChatObscuredRef.current &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible';

      if (isCurrentlyViewingExactChat || mutedRoomsRef.current[alertRoomId]) return;

      if (incomingBannerTimerRef.current) {
        clearTimeout(incomingBannerTimerRef.current);
      }
      setIncomingQuickBanner({
        id: msg.id,
        roomId: alertRoomId,
        roomLabel: msg.userName,
        senderName: msg.userName,
        avatarColor: msg.userAvatarColor || '#00a884',
        preview,
        replyTo: {
          id: msg.id,
          userName: msg.userName,
          content: msg.content,
          type: msg.type,
        },
      });
      incomingBannerTimerRef.current = window.setTimeout(() => {
        setIncomingQuickBanner(null);
        incomingBannerTimerRef.current = null;
      }, 9500);
    },
    onQuickReplyConfirmed: (targetRoomId, sentMsg) => {
      const ts = sentMsg.timestamp || Date.now();
      const preview = isEncryptedPayload(sentMsg.content)
        ? '🔒 Encrypted message'
        : sentMsg.content;
      setRoomLastMessages((prev) => {
        const updated = {
          ...prev,
          [targetRoomId]: { preview, timestamp: ts, isOutgoing: true },
        };
        try {
          localStorage.setItem('echolive_room_previews', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      setDirectChats((prev) => {
        const idx = prev.findIndex((c) => c.id === targetRoomId);
        if (idx === -1) return prev;
        const updated = prev.map((c, i) =>
          i === idx
            ? { ...c, lastMessage: `You: ${preview}`, lastTimestamp: ts }
            : c
        );
        try {
          localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    },
  });

  roomIdRef.current = roomId;

  const incomingCallCandidate =
    roomState.activeCall && roomState.activeCall.callerId !== currentUserId
      ? { call: roomState.activeCall, roomName: roomState.roomName }
      : incomingDirectCall;

  const analyzeCallCaptureWithGemini = useCallback(
    async (
      capture: CallCapturePayload,
      targetLogId: string | null,
      targetRoomName: string,
      participantNames: string[]
    ) => {
      setCallInsightsState({
        isOpen: true,
        callLogId: targetLogId,
        roomName: targetRoomName,
        callType: capture.callType,
        durationSeconds: capture.durationSeconds,
        insights: null,
        isLoading: true,
        error: null,
        audioUrl: capture.audioUrl,
        lastCapture: capture,
      });

      try {
        const response = await fetch('/api/ai/call-insights', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomName: targetRoomName,
            callType: capture.callType,
            durationSeconds: capture.durationSeconds,
            participants: participantNames,
            transcriptText: capture.transcript,
            base64Audio: capture.audioBase64,
            mimeType: capture.audioMimeType,
            wasRecorded: capture.wasRecorded,
            wasTranscribed: capture.wasTranscribed,
          }),
        });
        const data = await response.json();

        if (!response.ok || data.noSpeech || !data.insights) {
          setCallInsightsState((prev) => ({
            ...prev,
            isLoading: false,
            error:
              data?.error ||
              'Could not extract conversation insights from this call.',
          }));
          return;
        }

        const generatedInsights: CallInsights = data.insights;
        setCallInsightsState((prev) => ({
          ...prev,
          isLoading: false,
          error: null,
          insights: generatedInsights,
        }));

        if (targetLogId) {
          setCallLogs((prev) => {
            const updated = prev.map((entry) =>
              entry.id === targetLogId
                ? {
                    ...entry,
                    wasRecorded: entry.wasRecorded || capture.wasRecorded,
                    wasTranscribed: entry.wasTranscribed || capture.wasTranscribed,
                    insights: generatedInsights,
                  }
                : entry
            );
            try {
              localStorage.setItem('echolive_call_logs', JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      } catch (err: any) {
        setCallInsightsState((prev) => ({
          ...prev,
          isLoading: false,
          error: err?.message || 'Network error while generating Gemini call insights.',
        }));
      }
    },
    []
  );

  // WebRTC Voice & HD Video Calling Hook
  const {
    isInCall,
    callType,
    isMuted,
    isDeafened,
    isVideoEnabled,
    facingMode,
    isConnecting,
    callDuration,
    localAudioLevel,
    remoteAudioLevels,
    localStream,
    remoteStreams,
    peerConnectionStates,
    hasLocalAudioTrack,
    audioPlaybackBlocked,
    availableMics,
    selectedMicId,
    availableSpeakers,
    selectedSpeakerId,
    micError,
    setMicError,
    hasIncomingCallPrompt,
    isRecordingCall,
    recordingDuration,
    isTranscriptionEnabled,
    liveTranscriptSegments,
    interimTranscript,
    speechRecognitionSupported,
    startOrJoinCall,
    leaveCall,
    declineCall,
    toggleMute,
    toggleDeafen,
    toggleVideo,
    switchCamera,
    switchMicrophone,
    switchSpeaker,
    retryMicrophone,
    resumeRemoteAudio,
    toggleCallRecording,
    toggleTranscription,
    getCallCaptureSnapshot,
    callQuality,
    handleSignalingMessage,
  } = useWebRTC({
    currentUserId,
    currentUserName: userName,
    activeCall: incomingCallCandidate?.call || roomState.activeCall,
    users: roomState.users,
    sendWS,
    signalingLatencyMs,
    onMeasureLatency: measureLatency,
    soundEnabled: soundEnabled && !mutedRooms[incomingCallCandidate?.call.roomId || roomId],
    hdVideoEnabled,
    networkPreference,
    autoTranscribeCalls,
    onCallDeclined: (declinerName) => {
      showToastRef.current?.(`${declinerName} declined the call`, false);
    },
    onCallCaptureReady: (capture) => {
      const targetLogId = lastCallLogIdRef.current || activeCallLogIdRef.current;
      const participantNames = roomState.users
        .filter((u) => roomState.activeCall?.participants?.includes(u.id))
        .map((u) => u.name);
      void analyzeCallCaptureWithGemini(
        capture,
        targetLogId,
        roomState.roomName,
        participantNames.length > 0 ? participantNames : [userName]
      );
    },
  });

  const handleGenerateCallInsightsNow = useCallback(async () => {
    const capture = await getCallCaptureSnapshot();
    const targetLogId = activeCallLogIdRef.current || lastCallLogIdRef.current;
    const participantNames = roomState.users
      .filter((u) => roomState.activeCall?.participants?.includes(u.id))
      .map((u) => u.name);
    await analyzeCallCaptureWithGemini(
      capture,
      targetLogId,
      roomState.roomName,
      participantNames.length > 0 ? participantNames : [userName]
    );
  }, [
    analyzeCallCaptureWithGemini,
    getCallCaptureSnapshot,
    roomState.activeCall?.participants,
    roomState.roomName,
    roomState.users,
    userName,
  ]);

  signalingDispatcherRef.current = handleSignalingMessage;

  // Persist direct chats
  const saveDirectChats = (updated: typeof directChats) => {
    setDirectChats(updated);
    try {
      localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
    } catch {}
  };

  // Listen for PWA beforeinstallprompt on Android & Windows
  useEffect(() => {
    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Persist settings
  useEffect(() => {
    localStorage.setItem('echolive_username', userName);
    localStorage.setItem('echolive_avatar', avatarColor);
    localStorage.setItem('echolive_device', deviceType);
  }, [userName, avatarColor, deviceType]);

  useEffect(() => {
    localStorage.setItem('echolive_sound', soundEnabled.toString());
  }, [soundEnabled]);

  useEffect(() => {
    localStorage.setItem('echolive_vibration', vibrationEnabled.toString());
  }, [vibrationEnabled]);

  useEffect(() => {
    localStorage.setItem('echolive_read_receipts', readReceiptsEnabled.toString());
  }, [readReceiptsEnabled]);

  useEffect(() => {
    localStorage.setItem('echolive_typing_indicators', typingIndicatorsEnabled.toString());
  }, [typingIndicatorsEnabled]);

  useEffect(() => {
    localStorage.setItem('echolive_enter_sends', enterToSend.toString());
  }, [enterToSend]);

  useEffect(() => {
    localStorage.setItem('echolive_hd_video', hdVideoEnabled.toString());
  }, [hdVideoEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('echolive_auto_transcribe', autoTranscribeCalls.toString());
    } catch {}
  }, [autoTranscribeCalls]);

  useEffect(() => {
    try {
      localStorage.setItem('echolive_network_preference', networkPreference);
    } catch {}
  }, [networkPreference]);

  useEffect(() => {
    localStorage.setItem('echolive_bg_notifications', backgroundNotificationsEnabled.toString());
  }, [backgroundNotificationsEnabled]);

  useEffect(() => {
    localStorage.setItem('echolive_keep_alive', keepAliveEnabled.toString());
  }, [keepAliveEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('echolive_privacy_blur', privacyBlurEnabled.toString());
    } catch {}
  }, [privacyBlurEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('echolive_share_phone', sharePhoneInRooms.toString());
    } catch {}
  }, [sharePhoneInRooms]);

  // Privacy Screen Blur when tab/window loses focus
  useEffect(() => {
    const onBlur = () => setIsWindowBlurred(true);
    const onFocus = () => setIsWindowBlurred(false);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setIsWindowBlurred(true);
      } else {
        setIsWindowBlurred(false);
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Auto-Lock App PIN after tab/app is hidden for configured delay
  useEffect(() => {
    const handleAutoLock = () => {
      if (!pinHash || !pinSalt) return;
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const elapsed = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
        if (appLockDelaySeconds === 0 || (hiddenAtRef.current && elapsed >= appLockDelaySeconds * 1000)) {
          setIsAppLocked(true);
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', handleAutoLock);
    return () => document.removeEventListener('visibilitychange', handleAutoLock);
  }, [pinHash, pinSalt, appLockDelaySeconds]);

  // Live expiration ticker for disappearing messages in active room
  useEffect(() => {
    const hasExpiring = roomState.messages.some((m) => Boolean(m.expiresAt));
    if (!hasExpiring) return;
    setNowTick(Date.now());
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 5000);
    return () => clearInterval(timer);
  }, [roomState.messages]);

  // Keep Android/Mobile screen awake during active voice/video calls when Keep-Alive is enabled
  useEffect(() => {
    let wakeLock: any = null;
    const requestWakeLock = async () => {
      if (!isInCall || !keepAliveEnabled) return;
      try {
        if ('wakeLock' in navigator && (navigator as any).wakeLock?.request) {
          wakeLock = await (navigator as any).wakeLock.request('screen');
        }
      } catch {}
    };
    requestWakeLock();
    return () => {
      if (wakeLock && typeof wakeLock.release === 'function') {
        wakeLock.release().catch(() => {});
      }
    };
  }, [isInCall, keepAliveEnabled]);

  const handleToggleBackgroundNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }

    if (Notification.permission === 'default') {
      try {
        const result = await Notification.requestPermission();
        setNotificationPermission(result);
        setBackgroundNotificationsEnabled(result === 'granted');
      } catch {}
    } else if (Notification.permission === 'granted') {
      setNotificationPermission('granted');
      setBackgroundNotificationsEnabled((prev) => !prev);
    } else {
      setNotificationPermission(Notification.permission);
      setBackgroundNotificationsEnabled(false);
    }
  }, []);

  const triggerHaptic = useCallback(
    (ms = 15) => {
      if (!vibrationEnabled) return;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(ms);
        } catch {}
      }
    },
    [vibrationEnabled]
  );

  // Track unanswered incoming calls as 'missed' when the call ends before we join
  useEffect(() => {
    const active = incomingCallCandidate?.call;
    if (
      hasIncomingCallPrompt &&
      active &&
      !isInCall &&
      !blockedUsers.some((b) => b.id === active.callerId)
    ) {
      pendingIncomingCallRef.current = {
        callId: active.callId,
        roomId: active.roomId || roomId,
        roomName: incomingCallCandidate?.roomName || roomState.roomName,
        callType: active.callType || 'audio',
        callerName: active.callerName,
        callerId: active.callerId,
      };
    } else if (!active && pendingIncomingCallRef.current) {
      const pending = pendingIncomingCallRef.current;
      pendingIncomingCallRef.current = null;
      if (!handledIncomingCallIdsRef.current.has(pending.callId)) {
        handledIncomingCallIdsRef.current.add(pending.callId);
        recordCallLog(
          pending.roomId,
          pending.roomName,
          pending.callType,
          'missed',
          pending.callerName,
          'missed'
        );
      }
    }
  }, [hasIncomingCallPrompt, incomingCallCandidate, roomState.roomName, roomId, isInCall, blockedUsers, recordCallLog]);

  // Update duration on the active call log entry once the user leaves the call
  useEffect(() => {
    if (!isInCall && activeCallLogIdRef.current && activeCallStartedAtRef.current) {
      const targetId = activeCallLogIdRef.current;
      const elapsedSec = Math.max(1, Math.round((Date.now() - activeCallStartedAtRef.current) / 1000));
      activeCallLogIdRef.current = null;
      activeCallStartedAtRef.current = null;
      setCallLogs((prev) => {
        const updated = prev.map((entry) =>
          entry.id === targetId
            ? { ...entry, durationSeconds: elapsedSec, status: 'completed' as const }
            : entry
        );
        try {
          localStorage.setItem('echolive_call_logs', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    }
  }, [isInCall]);

  const handleStartOrJoinCall = useCallback(
    (requestedType: 'audio' | 'video', isJoining: boolean) => {
      triggerHaptic(25);
      if (isJoining && roomState.activeCall?.callId) {
        handledIncomingCallIdsRef.current.add(roomState.activeCall.callId);
        pendingIncomingCallRef.current = null;
      }
      const logId = recordCallLog(
        roomId,
        roomState.roomName,
        requestedType,
        isJoining ? 'incoming' : 'outgoing',
        isJoining ? roomState.activeCall?.callerName || roomState.roomName : userName,
        'ongoing'
      );
      activeCallLogIdRef.current = logId;
      lastCallLogIdRef.current = logId;
      activeCallStartedAtRef.current = Date.now();
      startOrJoinCall(roomId, isJoining, requestedType);
    },
    [triggerHaptic, recordCallLog, roomId, roomState.roomName, roomState.activeCall?.callId, roomState.activeCall?.callerName, userName, startOrJoinCall]
  );

  const handleAcceptIncomingCall = useCallback(
    (requestedType: 'audio' | 'video') => {
      triggerHaptic(25);
      const targetCall = incomingCallCandidate?.call || roomState.activeCall;
      const targetRoomId = targetCall?.roomId || roomId;
      const targetRoomName =
        incomingCallCandidate?.roomName || targetCall?.callerName || roomState.roomName;

      if (targetCall?.callId) {
        handledIncomingCallIdsRef.current.add(targetCall.callId);
        pendingIncomingCallRef.current = null;
      }
      if (targetRoomId && targetRoomId !== roomId) {
        switchRoom(targetRoomId);
      }
      setMobileView('chat');
      clearIncomingDirectCall();

      const logId = recordCallLog(
        targetRoomId,
        targetRoomName,
        requestedType,
        'incoming',
        targetCall?.callerName || targetRoomName,
        'ongoing'
      );
      activeCallLogIdRef.current = logId;
      lastCallLogIdRef.current = logId;
      activeCallStartedAtRef.current = Date.now();
      startOrJoinCall(targetRoomId, true, requestedType);
    },
    [
      clearIncomingDirectCall,
      incomingCallCandidate,
      recordCallLog,
      roomId,
      roomState.activeCall,
      roomState.roomName,
      startOrJoinCall,
      switchRoom,
      triggerHaptic,
    ]
  );

  const handleDeclineIncomingCall = useCallback(() => {
    const active = incomingCallCandidate?.call || roomState.activeCall;
    const targetRoomId = active?.roomId || roomId;
    if (active) {
      handledIncomingCallIdsRef.current.add(active.callId);
      pendingIncomingCallRef.current = null;
      recordCallLog(
        targetRoomId,
        incomingCallCandidate?.roomName || roomState.roomName,
        active.callType || 'audio',
        'missed',
        active.callerName,
        'declined'
      );
    }
    clearIncomingDirectCall();
    declineCall(targetRoomId, active?.callId);
  }, [
    clearIncomingDirectCall,
    declineCall,
    incomingCallCandidate,
    recordCallLog,
    roomId,
    roomState.activeCall,
    roomState.roomName,
  ]);

  // Export conversation history locally as a WhatsApp-formatted .txt file
  const handleExportChat = useCallback(async () => {
    triggerHaptic(15);
    const activePassphrase = roomPassphrases[roomId] || '';
    const currentNow = Date.now();
    const visibleMessages = roomState.messages.filter(
      (msg) =>
        (!msg.expiresAt || msg.expiresAt > currentNow) &&
        !blockedUsers.some((b) => b.id === msg.userId)
    );

    const header = [
      `REDTEXT Live Chat Export — ${roomState.roomName} (#${roomId})`,
      `Exported on: ${new Date().toLocaleString()}`,
      `Total messages: ${visibleMessages.length}`,
      '------------------------------------------------------------',
      '',
    ];

    const formattedLines = await Promise.all(
      visibleMessages.map(async (msg) => {
        const dateTime = new Date(msg.timestamp).toLocaleString();
        if (msg.type === 'system') {
          return `[${dateTime}] ${msg.content}`;
        }
        const replyPrefix = msg.replyTo
          ? `[Replying to ${msg.replyTo.userName}] `
          : '';
        let body = msg.content;
        if (msg.type === 'voice') {
          body = `<Voice note omitted (${msg.voiceDuration || 0}s)>`;
        } else if (msg.type === 'image') {
          body = '<Media omitted>';
        } else if (msg.type === 'video') {
          body = '<Video omitted>';
        } else if (isEncryptedPayload(msg.content)) {
          const res = await decryptRoomText(msg.content, activePassphrase, roomId);
          body = res.decrypted ? res.text : '<Encrypted E2EE message — locked>';
        }
        return `[${dateTime}] ${msg.userName}: ${replyPrefix}${body}`;
      })
    );

    const textContent = [...header, ...formattedLines].join('\n');
    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const safeName = (roomState.roomName || roomId)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'chat';
    const dateStamp = new Date().toISOString().slice(0, 10);

    const link = document.createElement('a');
    link.href = url;
    link.download = `REDTEXT_Chat_${safeName}_${dateStamp}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [triggerHaptic, roomPassphrases, roomId, roomState.roomName, roomState.messages, blockedUsers]);

  // Keep URL query param in sync with current room
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('room') !== roomId) {
      url.searchParams.set('room', roomId);
      window.history.replaceState({}, '', url.toString());
    }
  }, [roomId]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomState.messages]);

  const hasRoomReadReceiptsOverride = roomId in roomReadReceiptsOverrides;
  const effectiveRoomReadReceipts = hasRoomReadReceiptsOverride
    ? roomReadReceiptsOverrides[roomId]
    : readReceiptsEnabled;

  const showToast = useCallback((text: string, enabled: boolean) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastNotification({ id: Date.now(), text, enabled });
    toastTimerRef.current = window.setTimeout(() => {
      setToastNotification(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  showToastRef.current = showToast;

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      if (incomingBannerTimerRef.current) {
        clearTimeout(incomingBannerTimerRef.current);
      }
      if (powerTimerRef.current) {
        clearTimeout(powerTimerRef.current);
      }
    };
  }, []);

  // Initial App On boot reveal animation
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppPowerState((curr) => (curr === 'booting' ? 'on' : curr));
    }, 520);
    return () => clearTimeout(timer);
  }, []);

  // Sync latest message preview & timestamp of active room for contact list
  useEffect(() => {
    const nonSystem = roomState.messages.filter((m) => m.type !== 'system');
    if (nonSystem.length === 0) return;
    const latest = nonSystem[nonSystem.length - 1];
    const isOutgoing = latest.userId === currentUserId;
    const previewBody =
      latest.type === 'voice'
        ? '🎙️ Voice Note'
        : latest.type === 'image'
        ? '📷 Photo'
        : latest.type === 'video'
        ? '🎬 Video'
        : isEncryptedPayload(latest.content)
        ? '🔒 Encrypted message'
        : latest.content;

    const fullPreview =
      !isOutgoing && !roomId.startsWith('dm-')
        ? `${latest.userName}: ${previewBody}`
        : previewBody;

    setRoomLastMessages((prev) => {
      const existing = prev[roomId];
      if (
        existing &&
        existing.timestamp === latest.timestamp &&
        existing.preview === fullPreview &&
        existing.isOutgoing === isOutgoing
      ) {
        return prev;
      }
      const updated = {
        ...prev,
        [roomId]: { preview: fullPreview, timestamp: latest.timestamp, isOutgoing },
      };
      try {
        localStorage.setItem('echolive_room_previews', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (roomId.startsWith('dm-')) {
      setDirectChats((prev) => {
        const idx = prev.findIndex((c) => c.id === roomId);
        if (idx === -1) return prev;
        const formatted = isOutgoing ? `You: ${previewBody}` : previewBody;
        if (prev[idx].lastTimestamp === latest.timestamp && prev[idx].lastMessage === formatted) {
          return prev;
        }
        const updated = prev.map((c, i) =>
          i === idx ? { ...c, lastMessage: formatted, lastTimestamp: latest.timestamp } : c
        );
        try {
          localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    }
  }, [roomState.messages, roomId, currentUserId]);

  const handleTurnOffApp = useCallback(() => {
    setShowChatOverflowMenu(false);
    setClearChatTarget(null);
    triggerHaptic(18);
    if (powerTimerRef.current) clearTimeout(powerTimerRef.current);
    setAppPowerState('turning-off');
    powerTimerRef.current = window.setTimeout(() => {
      setAppPowerState('off');
      powerTimerRef.current = null;
    }, 380);
  }, [triggerHaptic]);

  const handleTurnOnApp = useCallback(() => {
    triggerHaptic(22);
    if (powerTimerRef.current) clearTimeout(powerTimerRef.current);
    setPowerAnimKey((k) => k + 1);
    setAppPowerState('booting');
    powerTimerRef.current = window.setTimeout(() => {
      setAppPowerState('on');
      powerTimerRef.current = null;
    }, 520);
  }, [triggerHaptic]);

  const handleConfirmClearChat = useCallback(() => {
    if (!clearChatTarget) return;
    const { roomId: targetId, name: targetName, mode } = clearChatTarget;

    clearRoomMessages(targetId);
    if (targetId === roomId) {
      setReplyingToMessage(null);
    }
    setClearChatTarget(null);
    triggerHaptic(20);

    setRoomLastMessages((prev) => {
      if (!(targetId in prev)) return prev;
      const updated = { ...prev };
      delete updated[targetId];
      try {
        localStorage.setItem('echolive_room_previews', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (mode === 'delete') {
      if (targetId.startsWith('dm-')) {
        setDirectChats((prev) => {
          const updated = prev.filter((c) => c.id !== targetId);
          try {
            localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }

      if (archivedChatIds.includes(targetId)) {
        saveArchivedChatIds(archivedChatIds.filter((id) => id !== targetId));
      }

      if (targetId === roomId && targetId !== 'lobby') {
        switchRoom('lobby');
        if (mobileView === 'chat') {
          setMobileView('list');
        }
      }

      showToast(`Deleted chat with ${targetName}`, false);
    } else {
      if (targetId.startsWith('dm-')) {
        setDirectChats((prev) => {
          const updated = prev.map((c) =>
            c.id === targetId ? { ...c, lastMessage: 'Chat cleared', lastTimestamp: Date.now() } : c
          );
          try {
            localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }

      showToast(`Cleared local chat history for ${targetName}`, false);
    }
  }, [
    archivedChatIds,
    clearChatTarget,
    clearRoomMessages,
    mobileView,
    roomId,
    showToast,
    switchRoom,
    triggerHaptic,
  ]);

  // Close Clear / Delete Chat confirmation modal on Escape
  useEffect(() => {
    if (!clearChatTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setClearChatTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clearChatTarget]);

  const handleToggleRoomReadReceipts = useCallback(() => {
    const nextEnabled = !effectiveRoomReadReceipts;
    setRoomReadReceiptsOverrides((prev) => {
      const updated = { ...prev, [roomId]: nextEnabled };
      try {
        localStorage.setItem('echolive_room_read_receipts', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    triggerHaptic(15);
    showToast(
      `Read receipts ${nextEnabled ? 'enabled' : 'disabled'} for ${roomState.roomName}`,
      nextEnabled
    );
  }, [effectiveRoomReadReceipts, roomId, roomState.roomName, showToast, triggerHaptic]);

  const handleResetRoomReadReceipts = useCallback(() => {
    setRoomReadReceiptsOverrides((prev) => {
      if (!(roomId in prev)) return prev;
      const updated = { ...prev };
      delete updated[roomId];
      try {
        localStorage.setItem('echolive_room_read_receipts', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    triggerHaptic(12);
    showToast(
      `Using global read receipts (${readReceiptsEnabled ? 'ON' : 'OFF'}) for ${roomState.roomName}`,
      readReceiptsEnabled
    );
  }, [roomId, readReceiptsEnabled, roomState.roomName, showToast, triggerHaptic]);

  const isCurrentRoomMuted = Boolean(mutedRooms[roomId]);

  const handleToggleMuteRoom = useCallback(() => {
    const nextMuted = !isCurrentRoomMuted;
    setMutedRooms((prev) => {
      const updated = { ...prev };
      if (nextMuted) {
        updated[roomId] = true;
      } else {
        delete updated[roomId];
      }
      try {
        localStorage.setItem('echolive_muted_rooms', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    triggerHaptic(15);
    showToast(
      nextMuted
        ? `Notifications muted for ${roomState.roomName}`
        : `Notifications unmuted for ${roomState.roomName}`,
      !nextMuted
    );
  }, [isCurrentRoomMuted, roomId, roomState.roomName, showToast, triggerHaptic]);

  const hasRoomWallpaperOverride = roomId in roomChatBackgrounds;
  const effectiveChatBackground: ChatBackgroundId = roomChatBackgrounds[roomId] || chatBackground;
  const activeWallpaperLabel =
    CHAT_BACKGROUNDS.find((bg) => bg.id === effectiveChatBackground)?.label || 'Obsidian (Default)';

  const handleSelectRoomWallpaper = useCallback(
    (bgId: ChatBackgroundId) => {
      setRoomChatBackgrounds((prev) => {
        const updated = { ...prev, [roomId]: bgId };
        try {
          localStorage.setItem('echolive_room_chat_bgs', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      triggerHaptic(10);
      const label = CHAT_BACKGROUNDS.find((bg) => bg.id === bgId)?.label || bgId;
      showToast(`Wallpaper set to ${label} for ${roomState.roomName}`, true);
    },
    [roomId, roomState.roomName, showToast, triggerHaptic]
  );

  const handleResetRoomWallpaper = useCallback(() => {
    setRoomChatBackgrounds((prev) => {
      if (!(roomId in prev)) return prev;
      const updated = { ...prev };
      delete updated[roomId];
      try {
        localStorage.setItem('echolive_room_chat_bgs', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    triggerHaptic(10);
    showToast(`Using default wallpaper for ${roomState.roomName}`, true);
  }, [roomId, roomState.roomName, showToast, triggerHaptic]);

  const handleApplyWallpaperToAllRooms = useCallback(
    (bgId: ChatBackgroundId) => {
      setChatBackground(bgId);
      setRoomChatBackgrounds({});
      try {
        localStorage.setItem('echolive_chat_bg', bgId);
        localStorage.removeItem('echolive_room_chat_bgs');
      } catch {}
      triggerHaptic(12);
      const label = CHAT_BACKGROUNDS.find((bg) => bg.id === bgId)?.label || bgId;
      showToast(`Wallpaper "${label}" applied to all chats`, true);
    },
    [showToast, triggerHaptic]
  );

  // Automatically mark incoming unread messages as seen when chat view is active (respects per-room & global Read Receipts setting)
  useEffect(() => {
    if (!effectiveRoomReadReceipts || !currentUserId || !roomState.messages.length) return;

    const checkAndMarkSeen = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }

      const unseenIds = roomState.messages
        .filter(
          (m) =>
            m.type !== 'system' &&
            m.userId !== currentUserId &&
            (!m.seenBy || !m.seenBy.some((s) => s.userId === currentUserId))
        )
        .map((m) => m.id);

      if (unseenIds.length > 0) {
        markMessagesAsSeen(unseenIds);
      }
    };

    checkAndMarkSeen();

    const handleFocus = () => checkAndMarkSeen();
    const handleVisibility = () => checkAndMarkSeen();

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [effectiveRoomReadReceipts, roomState.messages, currentUserId, markMessagesAsSeen]);

  // Smooth scroll to message helper
  const scrollToMessage = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-emerald-400', 'rounded-2xl', 'transition-all');
      setTimeout(() => {
        el.classList.remove('ring-2', 'ring-emerald-400', 'rounded-2xl');
      }, 1800);
    }
  };

  // Start 1-on-1 Direct Chat (WhatsApp style)
  const handleStartDirectChat = (target: {
    id: string;
    name: string;
    avatarColor?: string;
    avatarUrl?: string;
  }) => {
    // Generate clean persistent room code
    const cleanTargetId = target.id.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
    const cleanSelfId = (currentUserId || 'self').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
    const sortedIds = [cleanSelfId, cleanTargetId].sort();
    const directRoomId = `dm-${sortedIds.join('-')}`;

    // Add or update directChats
    const existing = directChats.find((c) => c.id === directRoomId);
    if (!existing) {
      const updated = [
        {
          id: directRoomId,
          name: target.name,
          avatarColor: target.avatarColor || '#00a884',
          avatarUrl: target.avatarUrl,
          lastMessage: 'Tap to message',
          lastTimestamp: Date.now(),
        },
        ...directChats,
      ];
      saveDirectChats(updated);
    } else if (
      (target.avatarUrl && !existing.avatarUrl) ||
      (target.name && existing.name !== target.name)
    ) {
      const updated = directChats.map((c) =>
        c.id === directRoomId
          ? {
              ...c,
              name: target.name || c.name,
              avatarColor: target.avatarColor || c.avatarColor,
              avatarUrl: target.avatarUrl || c.avatarUrl,
            }
          : c
      );
      saveDirectChats(updated);
    }

    if (archivedChatIds.includes(directRoomId)) {
      handleUnarchiveChat(directRoomId);
    }
    switchRoom(directRoomId);
    setMobileView('chat');
  };

  // Create Group
  const handleCreateGroup = (name: string, _members: string[]) => {
    const cleanGroupId = `grp-${name.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')}-${Date.now().toString(36)}`;
    switchRoom(cleanGroupId);
    setMobileView('chat');
  };

  // REDTEXT Phone Number (Main) + Google / Email Login & Onboarding Handlers
  const handlePhoneLoginSuccess = (user: {
    phone: string;
    email?: string;
    authMethod: AuthMethod;
    name: string;
    avatarColor: string;
    avatarUrl?: string;
    about: string;
    deviceType: DeviceType;
  }) => {
    setUserPhone(user.phone || '');
    setUserEmail(user.email || '');
    setAuthMethod(user.authMethod || 'phone');
    setUserName(user.name);
    setAvatarColor(user.avatarColor);
    if (user.avatarUrl !== undefined) setAvatarUrl(user.avatarUrl || '');
    setUserAbout(user.about);
    setDeviceType(user.deviceType);
    setIsLoggedIn(true);
    setIsPhoneLoginOpen(false);

    try {
      if (user.phone) {
        localStorage.setItem('echolive_phone', user.phone);
      } else {
        localStorage.removeItem('echolive_phone');
      }
      if (user.email) {
        localStorage.setItem('echolive_email', user.email);
      } else {
        localStorage.removeItem('echolive_email');
      }
      localStorage.setItem('echolive_auth_method', user.authMethod || 'phone');
      localStorage.setItem('echolive_username', user.name);
      localStorage.setItem('echolive_avatar', user.avatarColor);
      if (user.avatarUrl) {
        localStorage.setItem('echolive_avatar_url', user.avatarUrl);
      } else if (user.avatarUrl === '') {
        localStorage.removeItem('echolive_avatar_url');
      }
      localStorage.setItem('echolive_about', user.about);
      localStorage.setItem('echolive_device', user.deviceType);
      localStorage.setItem('echolive_is_logged_in', 'true');
    } catch {}

    let clientId: string | undefined;
    try {
      clientId = localStorage.getItem('echolive_client_id') || undefined;
    } catch {}

    sendWS({
      type: 'join',
      roomId,
      user: {
        clientId,
        name: user.name,
        phone: sharePhoneInRooms ? user.phone : '',
        about: user.about,
        avatarColor: user.avatarColor,
        avatarUrl: user.avatarUrl || avatarUrl || undefined,
        deviceType: user.deviceType,
      },
    });
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem('echolive_is_logged_in');
      localStorage.removeItem('echolive_phone');
      localStorage.removeItem('echolive_email');
      localStorage.removeItem('echolive_auth_method');
    } catch {}
    firebaseSignOut(auth).catch(() => {});
    setUserPhone('');
    setUserEmail('');
    setAuthMethod('phone');
    setIsLoggedIn(false);
    setIsPhoneLoginOpen(true);
  };

  // Handle typing indicator dispatch (respects Privacy Typing Indicator setting)
  const handleInputChange = (val: string) => {
    setTextInput(val);
    if (!typingIndicatorsEnabled) return;

    sendTyping(true);

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      sendTyping(false);
    }, 1500);
  };

  const handleSetAppPin = useCallback(
    async (pin: string) => {
      const salt = generateSalt();
      const hashed = await hashPinWithSalt(pin, salt);
      setPinSalt(salt);
      setPinHash(hashed);
      setIsAppLocked(false);
      try {
        localStorage.setItem('echolive_pin_salt', salt);
        localStorage.setItem('echolive_pin_hash', hashed);
      } catch {}
      showToast('App Lock PIN enabled', true);
    },
    [showToast]
  );

  const handleDisableAppPin = useCallback(() => {
    setPinHash('');
    setPinSalt('');
    setIsAppLocked(false);
    try {
      localStorage.removeItem('echolive_pin_hash');
      localStorage.removeItem('echolive_pin_salt');
    } catch {}
    showToast('App Lock PIN disabled', false);
  }, [showToast]);

  const handleChangeAutoLockDelay = useCallback((seconds: number) => {
    setAppLockDelaySeconds(seconds);
    try {
      localStorage.setItem('echolive_lock_delay', String(seconds));
    } catch {}
  }, []);

  const handleSetRoomPassphrase = useCallback(
    (passphrase: string) => {
      const trimmed = passphrase.trim();
      setRoomPassphrases((prev) => {
        const updated = { ...prev };
        if (trimmed) {
          updated[roomId] = trimmed;
        } else {
          delete updated[roomId];
        }
        try {
          localStorage.setItem('echolive_room_keys', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      showToast(
        trimmed
          ? `AES-256-GCM encryption active in ${roomState.roomName}`
          : `Room encryption key cleared for ${roomState.roomName}`,
        Boolean(trimmed)
      );
    },
    [roomId, roomState.roomName, showToast]
  );

  const handleChangeDisappearingTimer = useCallback(
    (ms: number) => {
      setDisappearingTimers((prev) => {
        const updated = { ...prev, [roomId]: ms };
        try {
          localStorage.setItem('echolive_disappearing_timers', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      const label =
        ms === 0
          ? 'Off'
          : ms === 60000
          ? '1 minute'
          : ms === 3600000
          ? '1 hour'
          : '24 hours';
      showToast(`Disappearing messages: ${label}`, ms > 0);
    },
    [roomId, showToast]
  );

  const handleBlockUser = useCallback(
    (targetUserId: string, targetUserName: string) => {
      if (!targetUserId || targetUserId === currentUserId) return;
      setBlockedUsers((prev) => {
        if (prev.some((b) => b.id === targetUserId)) return prev;
        const updated = [...prev, { id: targetUserId, name: targetUserName }];
        try {
          localStorage.setItem('echolive_blocked_users', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      triggerHaptic(20);
      showToast(`Blocked ${targetUserName}`, false);
    },
    [currentUserId, showToast, triggerHaptic]
  );

  const handleUnblockUser = useCallback(
    (targetUserId: string) => {
      setBlockedUsers((prev) => {
        const updated = prev.filter((b) => b.id !== targetUserId);
        try {
          localStorage.setItem('echolive_blocked_users', JSON.stringify(updated));
        } catch {}
        return updated;
      });
      showToast('User unblocked', true);
    },
    [showToast]
  );

  const handleOpenReportUserDialog = useCallback(() => {
    const isDm = roomId.startsWith('dm-');
    const otherRoomUsers = roomState.users.filter((u) => u.id !== currentUserId);
    const messageAuthors = roomState.messages
      .filter((m) => m.type !== 'system' && m.userId && m.userId !== currentUserId)
      .map((m) => ({ id: m.userId, name: m.userName }));

    const candidateMap = new Map<string, { id: string; name: string }>();
    [...otherRoomUsers, ...messageAuthors].forEach((entry) => {
      if (entry.id && !candidateMap.has(entry.id)) {
        candidateMap.set(entry.id, { id: entry.id, name: entry.name });
      }
    });
    const candidates = Array.from(candidateMap.values());
    const directoryMatch = isDm
      ? directoryUsers.find((u) => u.id !== currentUserId && u.name === roomState.roomName)
      : undefined;
    const primaryTarget =
      candidates[0] || (directoryMatch ? { id: directoryMatch.id, name: directoryMatch.name } : undefined);

    setShowReportDiscardConfirm(false);
    setIsReportDismissShaking(false);
    setReportUserTarget({
      userId: primaryTarget?.id || '',
      name: isDm ? roomState.roomName : primaryTarget?.name || roomState.roomName,
      roomId,
      isDirect: isDm,
      candidates,
      reason: 'Spam or unwanted messages',
      description: '',
      alsoBlock: false,
    });
  }, [currentUserId, directoryUsers, roomId, roomState.messages, roomState.roomName, roomState.users]);

  const handleRequestDismissReportDialog = useCallback(() => {
    if (!reportUserTarget) return;
    if (reportUserTarget.description.trim().length > 0) {
      triggerHaptic(15);
      if (reportShakeTimerRef.current !== null) {
        clearTimeout(reportShakeTimerRef.current);
      }
      setIsReportDismissShaking(false);
      window.requestAnimationFrame(() => {
        setIsReportDismissShaking(true);
        reportShakeTimerRef.current = window.setTimeout(() => {
          setIsReportDismissShaking(false);
          reportShakeTimerRef.current = null;
        }, 380);
      });
      setShowReportDiscardConfirm(true);
      return;
    }
    setShowReportDiscardConfirm(false);
    setIsReportDismissShaking(false);
    setReportUserTarget(null);
  }, [reportUserTarget, triggerHaptic]);

  const handleForceDiscardReportDialog = useCallback(() => {
    setShowReportDiscardConfirm(false);
    setIsReportDismissShaking(false);
    setReportUserTarget(null);
  }, []);

  const handleConfirmReportUser = useCallback(() => {
    if (!reportUserTarget) return;
    const selectedCandidate = reportUserTarget.candidates.find(
      (c) => c.id === reportUserTarget.userId
    );
    const targetName = selectedCandidate?.name || reportUserTarget.name;
    const targetUserId = selectedCandidate?.id || reportUserTarget.userId;

    try {
      const existingRaw = localStorage.getItem('echolive_user_reports');
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      const nextReports = [
        {
          id: `rep-${Date.now()}`,
          targetUserId: targetUserId || null,
          targetName,
          roomId: reportUserTarget.roomId,
          reason: reportUserTarget.reason,
          description: reportUserTarget.description.trim() || undefined,
          blocked: Boolean(reportUserTarget.alsoBlock && targetUserId),
          createdAt: Date.now(),
        },
        ...(Array.isArray(existing) ? existing : []),
      ].slice(0, 50);
      localStorage.setItem('echolive_user_reports', JSON.stringify(nextReports));
    } catch {}

    if (reportUserTarget.alsoBlock && targetUserId) {
      handleBlockUser(targetUserId, targetName);
    } else {
      triggerHaptic(20);
    }

    setShowReportDiscardConfirm(false);
    setReportUserTarget(null);
    showToast(
      reportUserTarget.alsoBlock && targetUserId
        ? `Reported & blocked ${targetName}`
        : `Safety report submitted for ${targetName}`,
      true
    );
  }, [handleBlockUser, reportUserTarget, showToast, triggerHaptic]);

  // Close or confirm discarding Report User modal on Escape
  useEffect(() => {
    if (!reportUserTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showReportDiscardConfirm) {
          setShowReportDiscardConfirm(false);
        } else {
          handleRequestDismissReportDialog();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reportUserTarget, showReportDiscardConfirm, handleRequestDismissReportDialog]);

  const handleClearAllLocalData = useCallback(() => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('echolive_'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
    setPinHash('');
    setPinSalt('');
    setIsAppLocked(false);
    setRoomPassphrases({});
    setDisappearingTimers({});
    setBlockedUsers([]);
    setPrivacyBlurEnabled(false);
    setSharePhoneInRooms(false);
    setNetworkPreference('wifi');
    setRoomLastMessages({});
    setMutedRooms({});
    setCallLogs([]);
    setIsSettingsModalOpen(false);
    setIsLoggedIn(false);
    setUserPhone('');
    setUserEmail('');
    setAuthMethod('phone');
    firebaseSignOut(auth).catch(() => {});
    setIsPhoneLoginOpen(true);
    showToast('All local data & keys wiped', false);
  }, [showToast]);

  const getActiveExpiresAt = useCallback(() => {
    const ms = disappearingTimers[roomId] || 0;
    return ms > 0 ? Date.now() + ms : undefined;
  }, [disappearingTimers, roomId]);

  const handleQuickReply = useCallback(
    async (
      targetRoomId: string,
      rawText: string,
      targetLabel?: string,
      replyTo?: QuotedMessage
    ) => {
      const trimmed = rawText.trim();
      if (!trimmed || !targetRoomId) return;

      const targetPassphrase = roomPassphrasesRef.current[targetRoomId];
      const outgoingContent = targetPassphrase
        ? await encryptRoomText(trimmed, targetPassphrase, targetRoomId)
        : trimmed;

      sendQuickReply(targetRoomId, outgoingContent, replyTo);
      triggerHaptic(15);

      const nowTs = Date.now();
      setRoomLastMessages((prev) => {
        const updated = {
          ...prev,
          [targetRoomId]: { preview: trimmed, timestamp: nowTs, isOutgoing: true },
        };
        try {
          localStorage.setItem('echolive_room_previews', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      const matchingDm = directChatsRef.current.find((c) => c.id === targetRoomId);
      if (matchingDm) {
        setDirectChats((prev) => {
          const updated = prev.map((c) =>
            c.id === targetRoomId
              ? { ...c, lastMessage: `You: ${trimmed}`, lastTimestamp: nowTs }
              : c
          );
          try {
            localStorage.setItem('echolive_direct_chats', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }

      setIncomingQuickBanner((curr) => (curr?.roomId === targetRoomId ? null : curr));
      const label = targetLabel || matchingDm?.name || `#${targetRoomId}`;
      showToast(`Quick reply "${trimmed}" sent to ${label}`, true);
    },
    [sendQuickReply, showToast, triggerHaptic]
  );

  handleQuickReplyRef.current = handleQuickReply;

  // Listen for Service Worker Quick Reply notification actions & ?quickReply= launch params
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.type === 'QUICK_REPLY_ACTION' && data.roomId && data.phrase) {
        handleQuickReplyRef.current?.(data.roomId, data.phrase, data.senderName, data.replyTo);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  const consumedUrlQuickReplyRef = useRef(false);
  useEffect(() => {
    if (consumedUrlQuickReplyRef.current || connectionStatus !== 'connected' || !currentUserId) return;
    const params = new URLSearchParams(window.location.search);
    const pendingPhrase = params.get('quickReply');
    const pendingRoom = params.get('room') || roomId;
    if (pendingPhrase) {
      consumedUrlQuickReplyRef.current = true;
      handleQuickReplyRef.current?.(pendingRoom, pendingPhrase);
      params.delete('quickReply');
      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [connectionStatus, currentUserId, roomId]);

  const handleSendMessage = async () => {
    const rawText = textInput.trim();
    if (!rawText) return;

    const replyPayload: QuotedMessage | undefined = replyingToMessage
      ? {
          id: replyingToMessage.id,
          userName: replyingToMessage.userName,
          content: replyingToMessage.content,
          type: replyingToMessage.type,
        }
      : undefined;

    const activePassphrase = roomPassphrases[roomId];
    const outgoingContent = activePassphrase
      ? await encryptRoomText(rawText, activePassphrase, roomId)
      : rawText;

    sendMessage(outgoingContent, 'text', undefined, replyPayload, getActiveExpiresAt());
    triggerHaptic(15);
    setTextInput('');
    setReplyingToMessage(null);
    sendTyping(false);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Voice note send
  const handleSendVoiceNote = (base64Audio: string, durationSeconds: number) => {
    const replyPayload: QuotedMessage | undefined = replyingToMessage
      ? {
          id: replyingToMessage.id,
          userName: replyingToMessage.userName,
          content: replyingToMessage.content,
          type: replyingToMessage.type,
        }
      : undefined;

    sendMessage(base64Audio, 'voice', durationSeconds, replyPayload, getActiveExpiresAt());
    setIsRecordingVoice(false);
    setReplyingToMessage(null);
  };

  // Photo & Video attachment send
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const maxBytes = isVideo ? 15 * 1024 * 1024 : 8 * 1024 * 1024;
    if (file.size > maxBytes) {
      setMicError(
        isVideo
          ? 'Video file is too large. Please select a video under 15MB.'
          : 'Image file is too large. Please select an image under 8MB.'
      );
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = reader.result as string;
      const replyPayload: QuotedMessage | undefined = replyingToMessage
        ? {
            id: replyingToMessage.id,
            userName: replyingToMessage.userName,
            content: replyingToMessage.content,
            type: replyingToMessage.type,
          }
        : undefined;

      sendMessage(base64, isVideo ? 'video' : 'image', undefined, replyPayload, getActiveExpiresAt());
      setReplyingToMessage(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Keyboard shortcut on desktop (Windows / Mac)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      // Alt+M or Ctrl+M for mute toggle when in call
      if (isInCall && (e.altKey || e.ctrlKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [isInCall, toggleMute]);

  // Date boundaries for search filtering
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;

  // Filter messages based on disappearing expiry, blocked users, search query, specific user, and date range
  const filteredMessages = roomState.messages.filter((m) => {
    if (m.expiresAt && m.expiresAt <= nowTick) return false;
    if (blockedUsers.some((b) => b.id === m.userId)) return false;

    if (m.type === 'system') return !searchQuery;

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchesContent = m.content.toLowerCase().includes(q);
      const matchesUser = m.userName.toLowerCase().includes(q);
      if (!matchesContent && !matchesUser) return false;
    }

    // Specific user filter
    if (selectedUserFilter && m.userName !== selectedUserFilter) {
      return false;
    }

    // Date range filter
    if (selectedDateFilter === 'today') {
      if (m.timestamp < startOfToday) return false;
    } else if (selectedDateFilter === 'yesterday') {
      if (m.timestamp < startOfYesterday || m.timestamp >= startOfToday) return false;
    } else if (selectedDateFilter === 'older') {
      if (m.timestamp >= startOfYesterday) return false;
    }

    return true;
  });

  // Extract unique authors for user filter chips
  const roomMessageAuthors = Array.from(
    new Set(roomState.messages.filter((m) => m.type !== 'system').map((m) => m.userName))
  );

  // Currently pinned messages
  const pinnedMessages = roomState.messages.filter((m) => m.pinned);

  // Check if current room is a 1-to-1 direct chat
  const isDirectRoom = roomId.startsWith('dm-');

  const EMOJI_OPTIONS = ['😀', '😂', '😍', '🔥', '👍', '🎉', '🚀', '💯', '👏', '✨', '🎙️', '📱'];

  const settingsProps: Omit<WhatsAppSettingsProps, 'onClose' | 'isEmbedded'> = {
    userName,
    userPhone,
    userEmail,
    authMethod,
    userAbout,
    avatarColor,
    avatarUrl: avatarUrl || undefined,
    chatBackground,
    soundEnabled,
    vibrationEnabled,
    readReceiptsEnabled,
    typingIndicatorsEnabled,
    enterToSend,
    hdVideoEnabled,
    networkPreference,
    backgroundNotificationsEnabled,
    notificationPermission,
    keepAliveEnabled,
    connectionStatus,
    archivedCount: archivedChatIds.length,
    appPinEnabled: Boolean(pinHash && pinSalt),
    appLockDelaySeconds,
    privacyBlurEnabled,
    sharePhoneInRooms,
    disappearingTimerMs: disappearingTimers[roomId] || 0,
    activeRoomName: roomState.roomName,
    activeRoomHasPassphrase: Boolean(roomPassphrases[roomId]),
    blockedUsers,
    onSetAppPin: handleSetAppPin,
    onDisableAppPin: handleDisableAppPin,
    onLockNow: () => {
      if (pinHash && pinSalt) {
        setIsSettingsModalOpen(false);
        setIsAppLocked(true);
      }
    },
    onChangeAutoLockDelay: handleChangeAutoLockDelay,
    onTogglePrivacyBlur: () => setPrivacyBlurEnabled((prev) => !prev),
    onToggleSharePhoneInRooms: () => setSharePhoneInRooms((prev) => !prev),
    onChangeDisappearingTimer: handleChangeDisappearingTimer,
    onSetRoomPassphrase: handleSetRoomPassphrase,
    onUnblockUser: handleUnblockUser,
    onClearAllLocalData: handleClearAllLocalData,
    onToggleSound: () => setSoundEnabled((prev) => !prev),
    onToggleVibration: () => setVibrationEnabled((prev) => !prev),
    onToggleReadReceipts: () => setReadReceiptsEnabled((prev) => !prev),
    onToggleTypingIndicators: () => setTypingIndicatorsEnabled((prev) => !prev),
    onToggleEnterToSend: () => setEnterToSend((prev) => !prev),
    onToggleHdVideo: () => setHdVideoEnabled((prev) => !prev),
    autoTranscribeCalls,
    onToggleAutoTranscribeCalls: () => {
      setAutoTranscribeCalls((prev) => {
        const next = !prev;
        showToast(
          next
            ? 'Call transcription & Gemini AI insights enabled for calls'
            : 'Auto call transcription disabled',
          next
        );
        return next;
      });
    },
    onChangeNetworkPreference: (pref: NetworkPreference) => {
      setNetworkPreference(pref);
      showToast(
        pref === 'cellular'
          ? 'Call mode: Cellular Data Saver (24 kbps voice · 360p)'
          : 'Call mode: Wi-Fi HD (64 kbps voice · 720p)',
        pref === 'wifi'
      );
    },
    onToggleBackgroundNotifications: handleToggleBackgroundNotifications,
    onToggleKeepAlive: () => setKeepAliveEnabled((prev) => !prev),
    onChangeChatBackground: (bg) => {
      setChatBackground(bg);
      try {
        localStorage.setItem('echolive_chat_bg', bg);
      } catch {}
    },
    onOpenProfile: () => {
      setIsSettingsModalOpen(false);
      setIsProfileModalOpen(true);
    },
    onOpenShareQr: () => {
      setIsSettingsModalOpen(false);
      setIsShareModalOpen(true);
    },
    onChangePhoneNumber: () => {
      setIsSettingsModalOpen(false);
      setIsPhoneLoginOpen(true);
    },
    onOpenMicTest: () => {
      setIsSettingsModalOpen(false);
      setIsMicTestOpen(true);
    },
    onOpenInstallApp: () => {
      setIsSettingsModalOpen(false);
      setIsInstallModalOpen(true);
    },
    onUnarchiveAll: () => saveArchivedChatIds([]),
    onLogout: () => {
      setIsSettingsModalOpen(false);
      handleLogout();
    },
  };

  const handleSelectRoomFromSidebar = (id: string) => {
    switchRoom(id);
    setMobileView('chat');
  };

  const isPrivacyCurtainActive =
    (privacyBlurEnabled && isWindowBlurred) || (Boolean(pinHash && pinSalt) && isAppLocked);

  return (
    <div className="relative flex h-dvh-app w-full bg-[#0b141a] text-slate-100 overflow-hidden font-sans">
      {appPowerState !== 'off' && (
      <div
        key={powerAnimKey}
        className={`flex h-full w-full overflow-hidden transition-all duration-200 ${
          appPowerState === 'turning-off'
            ? 'animate-app-power-off pointer-events-none'
            : 'animate-app-power-on'
        } ${
          isPrivacyCurtainActive ? 'blur-xl scale-[1.01] select-none pointer-events-none' : ''
        }`}
      >
      {/* Full-Screen WhatsApp Mobile Home ('Chats | Calls | Status | Settings') */}
      <div
        className={`${
          mobileView === 'list' ? 'flex w-full animate-view-list' : 'hidden'
        } h-full shrink-0`}
      >
        <RoomSidebar
          currentRoomId={roomId}
          onSelectRoom={handleSelectRoomFromSidebar}
          users={roomState.users}
          directoryUsers={directoryUsers}
          currentUserId={currentUserId}
          userName={userName}
          userPhone={sharePhoneInRooms ? userPhone : ''}
          avatarColor={avatarColor}
          avatarUrl={avatarUrl || undefined}
          deviceType={deviceType}
          onOpenShareModal={() => setIsShareModalOpen(true)}
          onOpenProfileModal={() => setIsProfileModalOpen(true)}
          onOpenAddPeopleModal={() => setIsAddPeopleOpen(true)}
          onOpenInstallModal={() => setIsInstallModalOpen(true)}
          onOpenAiModal={() => setIsAiModalOpen(true)}
          onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
          onOpenCallSettings={() => setIsSettingsModalOpen(true)}
          hasActiveCallInRoom={!!roomState.activeCall}
          activeCallType={roomState.activeCall?.callType || 'audio'}
          onJoinCall={(type) => {
            setMobileView('chat');
            handleStartOrJoinCall(type, true);
          }}
          onStartCall={(type) => {
            setMobileView('chat');
            handleStartOrJoinCall(type, false);
          }}
          isInCall={isInCall}
          activeCallDuration={isInCall ? callDuration : undefined}
          callQuality={callQuality}
          directChats={directChats}
          roomLastMessages={roomLastMessages}
          archivedChatIds={archivedChatIds}
          mutedRooms={mutedRooms}
          onArchiveChat={handleArchiveChat}
          onUnarchiveChat={handleUnarchiveChat}
          onStartDirectChat={handleStartDirectChat}
          onDeleteChat={(targetRoomId, targetName) =>
            setClearChatTarget({
              roomId: targetRoomId,
              name: targetName,
              mode: 'delete',
            })
          }
          onPowerOff={handleTurnOffApp}
          callLogs={callLogs}
          onDeleteCallLog={handleDeleteCallLog}
          onClearCallLogs={handleClearCallLogs}
          onOpenCallInsights={(log) => {
            if (!log.insights) return;
            setCallInsightsState({
              isOpen: true,
              callLogId: log.id,
              roomName: log.roomName,
              callType: log.callType,
              durationSeconds: log.durationSeconds || 0,
              insights: log.insights,
              isLoading: false,
              error: null,
              audioUrl: undefined,
              lastCapture: {
                roomId: log.roomId,
                callType: log.callType,
                durationSeconds: log.durationSeconds || 0,
                transcript: log.insights.transcript,
                wasRecorded: Boolean(log.wasRecorded),
                wasTranscribed: Boolean(log.wasTranscribed),
              },
            });
          }}
          statuses={roomState.statuses || []}
          blockedUserIds={blockedUsers.map((b) => b.id)}
          onPostStatus={(st) => {
            postStatus(st);
            showToast('Status update posted (24h)', true);
          }}
          onDeleteStatus={deleteStatus}
          onViewStatus={viewStatus}
          onReactStatus={reactToStatus}
          onQuickReply={(targetRoomId, text, targetName) =>
            handleQuickReply(targetRoomId, text, targetName)
          }
          settingsProps={settingsProps}
        />
      </div>

      {/* Main Chat & Calling Arena */}
      <main
        className={`${
          mobileView === 'chat' ? 'flex animate-view-chat' : 'hidden'
        } flex-1 flex-col h-full overflow-hidden bg-[#0b141a] relative`}
      >
        {/* Top Android Material App Bar */}
        <header className="min-h-14 sm:min-h-16 pt-safe px-2.5 sm:px-5 border-b border-[#222e35] bg-[#111b21] flex items-center justify-between shrink-0 z-20">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            {/* Back Arrow to WhatsApp Mobile Chats List */}
            <button
              type="button"
              onClick={() => setMobileView('list')}
              className="min-h-[44px] min-w-[44px] -ml-1 rounded-full text-slate-200 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
              title="Back to Chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            {/* Room / Contact Avatar */}
            <button
              type="button"
              onClick={() => setIsShareModalOpen(true)}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#202c33] border border-[#2a3942] flex items-center justify-center text-sm font-bold text-[#00a884] shrink-0"
              title="Room info & QR"
            >
              {isDirectRoom ? roomState.roomName.slice(0, 2).toUpperCase() : '#'}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-sm sm:text-base text-white truncate">
                  {roomState.roomName}
                </h2>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-[#00a884] bg-[#00a884]/10 px-2 py-0.5 rounded-full border border-[#00a884]/25">
                  {isDirectRoom ? 'Direct' : `#${roomId}`}
                </span>
                {roomPassphrases[roomId] && (
                  <button
                    type="button"
                    onClick={() => setIsSettingsModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30 hover:bg-emerald-500/25 transition"
                    title="AES-256-GCM room encryption active"
                  >
                    <Lock className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">E2EE</span>
                  </button>
                )}
                {(disappearingTimers[roomId] || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsSettingsModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/30 hover:bg-amber-500/25 transition"
                    title="Disappearing messages enabled for this room"
                  >
                    <ShieldCheck className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">Auto-Erase</span>
                  </button>
                )}
                {!effectiveRoomReadReceipts && (
                  <button
                    type="button"
                    onClick={handleToggleRoomReadReceipts}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-300 bg-slate-700/60 px-2 py-0.5 rounded-full border border-slate-600/60 hover:bg-slate-700 transition"
                    title="Read receipts are OFF in this chat — click to enable"
                  >
                    <CheckCheck className="w-2.5 h-2.5 text-slate-400" />
                    <span className="hidden sm:inline">Receipts Off</span>
                  </button>
                )}
                {isCurrentRoomMuted && (
                  <button
                    type="button"
                    onClick={handleToggleMuteRoom}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-200 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/30 hover:bg-amber-500/25 transition"
                    title="Notifications muted for this room — click to unmute"
                  >
                    <BellOff className="w-2.5 h-2.5 text-amber-300" />
                    <span className="hidden sm:inline">Muted</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <span className="w-2 h-2 rounded-full bg-[#25d366] inline-block shrink-0" />
                <span className="truncate">
                  {typingUsers.length > 0
                    ? `${typingUsers[0]} is typing...`
                    : `${roomState.users.length} active${sharePhoneInRooms && userPhone ? ` · ${userPhone}` : ''}`}
                </span>
              </div>
            </div>
          </div>

          {/* WhatsApp Android Call & Overflow Actions */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            {/* Video Call Button */}
            {roomState.activeCall && roomState.activeCall.callType === 'video' && !isInCall ? (
              <button
                type="button"
                onClick={() => handleStartOrJoinCall('video', true)}
                disabled={isConnecting}
                className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] font-bold text-xs flex items-center gap-1.5 shadow-md transition active:scale-95 animate-pulse"
                title="Join Live Video Call"
              >
                <Video className="w-4 h-4" />
                <span className="hidden sm:inline">Join Video</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  isInCall
                    ? toggleVideo()
                    : handleStartOrJoinCall('video', !!roomState.activeCall)
                }
                disabled={isConnecting}
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition active:scale-95 ${
                  isInCall && isVideoEnabled
                    ? 'bg-[#00a884]/20 text-[#00a884]'
                    : 'text-slate-200 hover:text-white hover:bg-[#202c33]'
                }`}
                title={isInCall ? 'Toggle Camera' : 'Start Video Call'}
              >
                <Video className="w-5 h-5" />
              </button>
            )}

            {/* Voice Call / Hangup Button */}
            {roomState.activeCall ? (
              isInCall ? (
                <button
                  type="button"
                  onClick={() => leaveCall(roomId)}
                  className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md transition active:scale-95"
                  title="Leave Call"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span className="hidden sm:inline">End</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleStartOrJoinCall('audio', true)}
                  disabled={isConnecting}
                  className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] font-bold text-xs flex items-center gap-1.5 shadow-md transition active:scale-95 animate-pulse"
                  title="Join Voice Call"
                >
                  <Phone className="w-4 h-4" />
                  <span className="hidden sm:inline">Join Call</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => handleStartOrJoinCall('audio', false)}
                disabled={isConnecting}
                className="min-h-[44px] min-w-[44px] rounded-full text-slate-200 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition active:scale-95"
                title="Start Voice Call"
              >
                <Phone className="w-5 h-5" />
              </button>
            )}

            {/* Search Toggle */}
            <button
              type="button"
              onClick={() => setIsSearchActive(!isSearchActive)}
              className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition ${
                isSearchActive ? 'bg-[#00a884] text-[#0b141a]' : 'text-slate-200 hover:text-white hover:bg-[#202c33]'
              }`}
              title="Search and filter messages"
            >
              <Search className="w-5 h-5" />
            </button>

            {/* Desktop Settings Shortcut */}
            <button
              type="button"
              onClick={() => setIsSettingsModalOpen(true)}
              className="hidden sm:flex min-h-[40px] min-w-[40px] rounded-full text-slate-300 hover:text-white hover:bg-[#202c33] items-center justify-center transition"
              title="REDTEXT Settings"
            >
              <Settings className="w-5 h-5" />
            </button>

            {/* Android Three-Dot Overflow Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowChatOverflowMenu((prev) => !prev)}
                aria-expanded={showChatOverflowMenu}
                aria-haspopup="menu"
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition active:scale-95 ${
                  showChatOverflowMenu
                    ? 'bg-[#202c33] text-white'
                    : 'text-slate-200 hover:text-white hover:bg-[#202c33]'
                }`}
                title="More options"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {showChatOverflowMenu && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setShowChatOverflowMenu(false)}
                  />
                  <div
                    role="menu"
                    className="absolute right-0 top-12 w-64 rounded-2xl bg-[#233138] border border-[#2a3942] shadow-2xl py-1.5 z-40 text-sm text-slate-100 animate-overflow-menu-in"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsAddPeopleOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <UserPlus className="w-4 h-4 text-[#00a884]" />
                      <span>Add People / New Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsShareModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <Share2 className="w-4 h-4 text-[#00a884]" />
                      <span>Share Room / QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsShareContactOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <Contact className="w-4 h-4 text-[#00a884]" />
                      <span>Share Contact</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsAiModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>AI Message Assistant</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsInstallModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <Smartphone className="w-4 h-4 text-[#00a884]" />
                      <span>Install Android App</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsWallpaperPickerOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <Palette className="w-4 h-4 text-[#00a884] shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">Change Wallpaper</span>
                        <span className="block text-[10px] text-slate-400 truncate">
                          {activeWallpaperLabel}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsProfileModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <UserIcon className="w-4 h-4 text-sky-400" />
                      <span>Profile & Wallpaper</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsMediaGalleryOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center justify-between gap-2 transition"
                    >
                      <span className="flex items-center gap-3">
                        <Images className="w-4 h-4 text-[#00a884]" />
                        <span>Media Gallery</span>
                      </span>
                      {roomState.messages.some(
                        (m) => m.type === 'image' || m.type === 'video'
                      ) && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-[#00a884]/15 text-[#00a884] tabular-nums">
                          {
                            roomState.messages.filter(
                              (m) => m.type === 'image' || m.type === 'video'
                            ).length
                          }
                        </span>
                      )}
                    </button>
                    <div className="hover:bg-[#182229] transition">
                      <button
                        type="button"
                        onClick={() => {
                          setShowChatOverflowMenu(false);
                          handleToggleRoomReadReceipts();
                        }}
                        className="w-full px-4 py-2.5 text-left flex items-center justify-between gap-2"
                        title="Override global Read Receipts setting for this room"
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <CheckCheck
                            className={`w-4 h-4 shrink-0 ${
                              effectiveRoomReadReceipts ? 'text-[#53bdeb]' : 'text-slate-400'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block truncate">Read Receipts</span>
                            <span className="block text-[10px] text-slate-400 truncate">
                              {hasRoomReadReceiptsOverride
                                ? `Room override (global: ${readReceiptsEnabled ? 'ON' : 'OFF'})`
                                : 'Using global setting'}
                            </span>
                          </span>
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            effectiveRoomReadReceipts
                              ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/40'
                              : 'bg-slate-700/70 text-slate-300 border border-slate-600/60'
                          }`}
                        >
                          {effectiveRoomReadReceipts ? 'ON' : 'OFF'}
                        </span>
                      </button>
                      {hasRoomReadReceiptsOverride && (
                        <div className="px-4 pb-2 -mt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setShowChatOverflowMenu(false);
                              handleResetRoomReadReceipts();
                            }}
                            className="text-[10px] font-semibold text-sky-400 hover:text-sky-300 transition"
                          >
                            Reset to global ({readReceiptsEnabled ? 'ON' : 'OFF'})
                          </button>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        handleToggleMuteRoom();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center justify-between gap-2 transition"
                      title="Mute or unmute notification sounds for this room"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        {isCurrentRoomMuted ? (
                          <BellOff className="w-4 h-4 shrink-0 text-amber-400" />
                        ) : (
                          <Bell className="w-4 h-4 shrink-0 text-[#00a884]" />
                        )}
                        <span className="min-w-0">
                          <span className="block truncate">Mute Notifications</span>
                          <span className="block text-[10px] text-slate-400 truncate">
                            {isCurrentRoomMuted
                              ? 'Sounds suppressed for this room'
                              : 'Room sounds enabled'}
                          </span>
                        </span>
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          isCurrentRoomMuted
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-slate-700/70 text-slate-300 border border-slate-600/60'
                        }`}
                      >
                        {isCurrentRoomMuted ? 'ON' : 'OFF'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        handleExportChat();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 transition"
                    >
                      <Download className="w-4 h-4 text-[#00a884]" />
                      <span>Export Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setClearChatTarget({
                          roomId,
                          name: roomState.roomName,
                          mode: 'clear',
                        });
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-rose-500/15 flex items-center gap-3 font-medium text-rose-300 transition"
                    >
                      <Trash2 className="w-4 h-4 text-rose-400" />
                      <span>Clear Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        handleOpenReportUserDialog();
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-rose-500/15 flex items-center gap-3 font-medium text-rose-300 transition"
                    >
                      <Flag className="w-4 h-4 text-rose-400" />
                      <span>Report User</span>
                    </button>
                    <div className="my-1 border-t border-[#2a3942]" />
                    {pinHash && pinSalt && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowChatOverflowMenu(false);
                          setIsAppLocked(true);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 font-medium text-amber-300 transition"
                      >
                        <Lock className="w-4 h-4 text-amber-400" />
                        <span>Lock App Now</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverflowMenu(false);
                        setIsSettingsModalOpen(true);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 font-medium text-white transition"
                    >
                      <Settings className="w-4 h-4 text-[#00a884]" />
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTurnOffApp}
                      className="w-full px-4 py-2.5 text-left hover:bg-[#182229] flex items-center gap-3 font-medium text-slate-300 transition"
                    >
                      <Power className="w-4 h-4 text-rose-400" />
                      <span>Turn Off App</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Connection Status Indicator */}
            <div
              className={`hidden sm:flex p-1.5 rounded-full text-xs items-center ${
                connectionStatus === 'connected'
                  ? 'text-[#00a884]'
                  : connectionStatus === 'connecting'
                  ? 'text-amber-400 animate-pulse'
                  : 'text-rose-400'
              }`}
              title={`Connection status: ${connectionStatus}`}
            >
              {connectionStatus === 'connected' ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            </div>
          </div>
        </header>

        {/* Search Bar & Filter Chips when active */}
        {isSearchActive && (
          <div className="bg-[#111b21] border-b border-slate-800 p-2.5 sm:px-6 space-y-2 animate-in slide-in-from-top-2 duration-150 shrink-0">
            {/* Input row */}
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-emerald-400 shrink-0" />
              <input
                type="text"
                placeholder="Search chat messages or users..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-transparent text-xs sm:text-sm text-slate-200 outline-none w-full"
                autoFocus
              />
              {searchQuery.trim() && (
                <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {filteredMessages.length} {filteredMessages.length === 1 ? 'match' : 'matches'}
                </span>
              )}
              {(searchQuery || selectedUserFilter || selectedDateFilter !== 'all') && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedUserFilter(null);
                    setSelectedDateFilter('all');
                  }}
                  className="p-1 text-xs text-slate-400 hover:text-white whitespace-nowrap shrink-0"
                >
                  Clear all
                </button>
              )}
            </div>

            {/* Filter Chips Bar (Date Range & Specific User) */}
            <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-800/60 text-xs">
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                <Calendar className="w-3 h-3 text-slate-500" />
                <span>Date:</span>
              </div>
              {(['all', 'today', 'yesterday', 'older'] as const).map((df) => (
                <button
                  key={df}
                  onClick={() => setSelectedDateFilter(df)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium capitalize transition ${
                    selectedDateFilter === df
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {df === 'all' ? 'All time' : df}
                </button>
              ))}

              {roomMessageAuthors.length > 0 && (
                <>
                  <span className="text-slate-600">|</span>
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <UserIcon className="w-3 h-3 text-slate-500" />
                    <span>User:</span>
                  </div>
                  {roomMessageAuthors.slice(0, 5).map((author) => (
                    <button
                      key={author}
                      onClick={() =>
                        setSelectedUserFilter(selectedUserFilter === author ? null : author)
                      }
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition ${
                        selectedUserFilter === author
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {author}
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        )}

        {/* Persistent Pinned Messages Area in Chat Header */}
        <PinnedMessageBanner
          pinnedMessages={pinnedMessages}
          onScrollToMessage={scrollToMessage}
          onUnpin={(msgId) => pinMessage(msgId, false)}
        />

        {/* Voice & HD Video Call Overlay */}
        <AudioCallOverlay
          roomName={roomState.roomName}
          isInCall={isInCall}
          callType={callType}
          isConnecting={isConnecting}
          callDuration={callDuration}
          isMuted={isMuted}
          isDeafened={isDeafened}
          isVideoEnabled={isVideoEnabled}
          facingMode={facingMode}
          localAudioLevel={localAudioLevel}
          remoteAudioLevels={remoteAudioLevels}
          localStream={localStream}
          remoteStreams={remoteStreams}
          callParticipants={roomState.activeCall ? roomState.activeCall.participants : []}
          allUsers={roomState.users}
          currentUserId={currentUserId}
          hasLocalAudioTrack={hasLocalAudioTrack}
          audioPlaybackBlocked={audioPlaybackBlocked}
          availableMics={availableMics}
          selectedMicId={selectedMicId}
          availableSpeakers={availableSpeakers}
          selectedSpeakerId={selectedSpeakerId}
          peerConnectionStates={peerConnectionStates}
          callQuality={callQuality}
          isRecordingCall={isRecordingCall}
          recordingDuration={recordingDuration}
          isTranscriptionEnabled={isTranscriptionEnabled}
          liveTranscriptSegments={liveTranscriptSegments}
          interimTranscript={interimTranscript}
          speechRecognitionSupported={speechRecognitionSupported}
          onToggleMute={toggleMute}
          onToggleDeafen={toggleDeafen}
          onToggleVideo={toggleVideo}
          onSwitchCamera={switchCamera}
          onRetryMic={retryMicrophone}
          onSwitchMic={switchMicrophone}
          onSwitchSpeaker={switchSpeaker}
          onResumeAudio={resumeRemoteAudio}
          onToggleRecording={() => {
            if (!isRecordingCall) {
              showToast('Call recording started — Gemini will summarize when stopped', true);
            }
            void toggleCallRecording();
          }}
          onToggleTranscription={() => {
            const next = !isTranscriptionEnabled;
            toggleTranscription();
            showToast(
              next
                ? 'Live transcription enabled — Gemini insights ready after call'
                : 'Live transcription paused',
              next
            );
          }}
          onGenerateCallInsights={() => void handleGenerateCallInsightsNow()}
          onHangup={() => leaveCall(roomId)}
          onOpenMicTest={() => setIsMicTestOpen(true)}
        />

        {/* Mic Error Banner if any */}
        {micError && (
          <div className="bg-rose-950/80 border-b border-rose-500/40 p-2.5 px-4 sm:px-6 text-xs text-rose-200 flex items-center justify-between gap-2 flex-wrap">
            <span className="flex-1 min-w-[200px]">{micError}</span>
            <div className="flex items-center gap-2 shrink-0">
              {isInCall && (
                <button
                  type="button"
                  onClick={() => retryMicrophone()}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold transition"
                >
                  Retry Mic
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMicTestOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium transition"
              >
                Test / Select Mic
              </button>
              <button
                type="button"
                onClick={() => setMicError(null)}
                className="p-1 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Chat Messages Feed */}
        <div
          className={`flex-1 overflow-y-auto px-3 sm:px-6 py-4 flex flex-col justify-start transition-colors duration-300 ${getChatBackgroundClass(
            effectiveChatBackground
          )}`}
        >
          {/* Meta WhatsApp Encryption & Chat Welcome Card */}
          <div className="max-w-md mx-auto text-center my-6 p-6 rounded-3xl bg-[#111b21]/85 border border-[#222e35] shadow-inner space-y-2.5">
            <RedTextLogo sizeClass="w-14 h-14" className="mx-auto" />
            <div>
              <h3 className="font-bold text-slate-100 text-sm sm:text-base">
                {roomId === 'lobby' ? 'REDTEXT' : roomState.roomName}
              </h3>
              <div className="mt-1">
                <MetaBrandLockup compact />
              </div>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {roomId === 'lobby'
                ? 'Messages and calls are end-to-end encrypted. Pick someone online or add a new contact to start a private conversation.'
                : 'Messages and calls in this chat are end-to-end encrypted. Send messages, voice notes, photos, or start a live call.'}
            </p>
            <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                onClick={() => setIsAddPeopleOpen(true)}
                className="px-3.5 py-1.5 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold flex items-center gap-1.5 transition shadow-md"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add People</span>
              </button>
              <button
                onClick={() => setIsShareModalOpen(true)}
                className="px-3.5 py-1.5 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition border border-[#2a3942]"
              >
                <Share2 className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Share Invite QR</span>
              </button>
              <button
                onClick={() => setIsMicTestOpen(true)}
                className="px-3.5 py-1.5 rounded-full bg-[#202c33] hover:bg-[#2a3942] text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition border border-[#2a3942]"
              >
                <Mic className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Test Mic</span>
              </button>
            </div>
          </div>

          {/* Messages Feed */}
          {filteredMessages.map((msg) => (
            <ChatMessageItem
              key={msg.id}
              message={msg}
              isSelf={msg.userId === currentUserId}
              onReact={sendReaction}
              onOpenImage={(url) => setLightboxImageUrl(url)}
              onOpenDetails={(m) => setSelectedMessageForInfo(m)}
              onReply={(m) => {
                setReplyingToMessage(m);
                textInputRef.current?.focus();
              }}
              onQuickReplyMessage={(m, phrase) =>
                handleQuickReply(roomId, phrase, m.userName, {
                  id: m.id,
                  userName: m.userName,
                  content: m.content,
                  type: m.type,
                })
              }
              onTogglePin={(id, pinned) => pinMessage(id, pinned)}
              onScrollToMessage={scrollToMessage}
              onBlockUser={handleBlockUser}
              roomPassphrase={roomPassphrases[roomId] || ''}
              currentUserName={userName}
              searchQuery={isSearchActive ? searchQuery : ''}
            />
          ))}

          <div ref={messagesEndRef} />
        </div>

        {/* Typing indicator */}
        {typingUsers.length > 0 && (
          <div className="px-4 py-1 text-[11px] text-slate-400 flex items-center gap-2 animate-fade-in">
            <span className="flex gap-1 items-center">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0s' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0.2s' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0.4s' }} />
            </span>
            <span>
              {typingUsers.length === 1
                ? `${typingUsers[0]} is typing...`
                : `${typingUsers.join(', ')} are typing...`}
            </span>
          </div>
        )}

        {/* Active Quoted Reply Preview Bar above Composer */}
        {replyingToMessage && (
          <div className="px-4 py-2 bg-[#202c33] border-t border-slate-800 flex items-center justify-between text-xs animate-in slide-in-from-bottom-2 duration-150">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-1 h-8 rounded-full bg-emerald-400 shrink-0" />
              <div className="min-w-0">
                <span className="font-bold text-emerald-400 text-[11px] flex items-center gap-1">
                  <Reply className="w-3 h-3 -scale-x-100" />
                  <span>Replying to {replyingToMessage.userName}</span>
                </span>
                <p className="text-[11px] text-slate-300 truncate font-sans">
                  {replyingToMessage.type === 'voice'
                    ? '🎙️ Voice Note'
                    : replyingToMessage.type === 'image'
                    ? '📷 Image Attachment'
                    : replyingToMessage.type === 'video'
                    ? '🎬 Video Attachment'
                    : replyingToMessage.content}
                </p>
              </div>
            </div>

            <button
              onClick={() => setReplyingToMessage(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/60 transition"
              title="Cancel reply"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Chat Composer Bar (Android Material Keyboard-Safe) */}
        <div className="px-2.5 py-2 pb-safe sm:px-4 sm:py-3 bg-[#0b141a]/95 border-t border-[#222e35]/80 shrink-0">
          {isRecordingVoice ? (
            <VoiceNoteRecorder
              onSendVoiceNote={handleSendVoiceNote}
              onCancel={() => setIsRecordingVoice(false)}
              existingCallStream={isInCall ? localStream : null}
              onOpenMicTest={() => setIsMicTestOpen(true)}
            />
          ) : (
            <div className="relative flex items-end gap-2">
              {/* Emoji quick popup */}
              {showEmojiPicker && (
                <div className="absolute bottom-full mb-2 left-2 bg-[#233138] border border-[#2a3942] rounded-2xl p-2 flex items-center gap-1.5 shadow-2xl z-20 flex-wrap max-w-xs animate-in zoom-in-95 duration-150">
                  {EMOJI_OPTIONS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => {
                        setTextInput((prev) => prev + e);
                        setShowEmojiPicker(false);
                      }}
                      className="p-1.5 hover:bg-[#182229] rounded-xl text-base hover:scale-125 transition"
                    >
                      {e}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 flex items-center gap-1 bg-[#202c33] border border-[#2a3942] rounded-3xl px-2 py-1 focus-within:border-[#00a884]/70 transition shadow-inner">
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  className="min-h-[40px] min-w-[40px] rounded-full text-slate-400 hover:text-slate-200 hover:bg-[#2a3942]/60 flex items-center justify-center transition shrink-0"
                  title="Insert emoji"
                >
                  <Smile className="w-5 h-5" />
                </button>

                {/* Text input area */}
                <textarea
                  ref={textInputRef}
                  value={textInput}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Message"
                  rows={1}
                  className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 resize-none outline-none py-2 px-1 max-h-24 overflow-y-auto leading-normal"
                />

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  accept="image/*,video/*"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] min-w-[40px] rounded-full text-slate-400 hover:text-slate-200 hover:bg-[#2a3942]/60 flex items-center justify-center transition shrink-0"
                  title="Send photo or video"
                >
                  <Image className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsAiModalOpen(true)}
                  className="min-h-[40px] min-w-[40px] rounded-full text-amber-300 hover:text-amber-200 hover:bg-[#2a3942]/60 flex items-center justify-center transition shrink-0"
                  title="AI Message Assistant"
                >
                  <Sparkles className="w-4 h-4" />
                </button>
              </div>

              {/* WhatsApp Android Circular Send / Voice Note FAB */}
              {textInput.trim() ? (
                <button
                  type="button"
                  onClick={handleSendMessage}
                  className="w-12 h-12 rounded-full bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] flex items-center justify-center shadow-lg transition shrink-0"
                  title="Send message"
                >
                  <Send className="w-5 h-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(15);
                    setIsRecordingVoice(true);
                  }}
                  className="w-12 h-12 rounded-full bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] flex items-center justify-center shadow-lg transition shrink-0"
                  title="Record voice note"
                >
                  <Mic className="w-5 h-5" />
                </button>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Non-intrusive Android Install Banner (shown in mobile home list) */}
      {mobileView === 'list' && (
        <AndroidInstallBanner
          deferredPrompt={deferredPrompt}
          onOpenFullModal={() => setIsInstallModalOpen(true)}
          isStandalone={isStandalone}
        />
      )}

      {/* Incoming Voice / Video Call Modal */}
      {!isInCall &&
        hasIncomingCallPrompt &&
        incomingCallCandidate &&
        !blockedUsers.some((b) => b.id === incomingCallCandidate.call.callerId) && (
          <IncomingCallModal
            activeCall={incomingCallCandidate.call}
            callQuality={callQuality}
            onAcceptAudio={() => handleAcceptIncomingCall('audio')}
            onAcceptVideo={() => handleAcceptIncomingCall('video')}
            onDecline={handleDeclineIncomingCall}
          />
        )}

      {/* WhatsApp Settings Modal */}
      <WhatsAppSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        {...settingsProps}
      />

      {/* Gemini Call Summary & Actionable Insights Modal */}
      <CallInsightsModal
        isOpen={callInsightsState.isOpen}
        onClose={() =>
          setCallInsightsState((prev) => ({
            ...prev,
            isOpen: false,
          }))
        }
        roomName={callInsightsState.roomName || roomState.roomName}
        callType={callInsightsState.callType}
        durationSeconds={callInsightsState.durationSeconds}
        insights={callInsightsState.insights}
        isLoading={callInsightsState.isLoading}
        error={callInsightsState.error}
        audioUrl={callInsightsState.audioUrl}
        onToggleActionItem={(idx) => {
          setCallInsightsState((prev) => {
            if (!prev.insights) return prev;
            const nextItems = prev.insights.actionItems.map((item, i) =>
              i === idx ? { ...item, completed: !item.completed } : item
            );
            const updatedInsights: CallInsights = {
              ...prev.insights,
              actionItems: nextItems,
            };
            if (prev.callLogId) {
              setCallLogs((logs) => {
                const updatedLogs = logs.map((entry) =>
                  entry.id === prev.callLogId ? { ...entry, insights: updatedInsights } : entry
                );
                try {
                  localStorage.setItem('echolive_call_logs', JSON.stringify(updatedLogs));
                } catch {}
                return updatedLogs;
              });
            }
            return { ...prev, insights: updatedInsights };
          });
        }}
        onRegenerate={
          callInsightsState.lastCapture
            ? () => {
                const capture = callInsightsState.lastCapture!;
                void analyzeCallCaptureWithGemini(
                  capture,
                  callInsightsState.callLogId,
                  callInsightsState.roomName || roomState.roomName,
                  [userName]
                );
              }
            : undefined
        }
        onPostToChat={async (formattedSummary) => {
          const activePassphrase = roomPassphrases[roomId];
          const outgoing = activePassphrase
            ? await encryptRoomText(formattedSummary, activePassphrase, roomId)
            : formattedSummary;
          sendMessage(outgoing, 'text', undefined, undefined, getActiveExpiresAt());
          showToast('Call summary & action items shared in chat', true);
        }}
      />

      {/* Share / QR Code Modal */}
      <ShareRoomModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        roomId={roomId}
        roomName={roomState.roomName}
      />

      {/* Share Contact Card Modal */}
      <ShareContactModal
        isOpen={isShareContactOpen}
        onClose={() => setIsShareContactOpen(false)}
        userName={userName}
        userPhone={userPhone}
        userAbout={userAbout}
        avatarColor={avatarColor}
        avatarUrl={avatarUrl || undefined}
        deviceType={deviceType}
        roomId={roomId}
        roomName={roomState.roomName}
        onSendContactInChat={async (formattedCardText) => {
          const activePassphrase = roomPassphrases[roomId];
          const outgoing = activePassphrase
            ? await encryptRoomText(formattedCardText, activePassphrase, roomId)
            : formattedCardText;
          sendMessage(outgoing, 'text', undefined, undefined, getActiveExpiresAt());
          showToast('Contact card shared in chat', true);
        }}
      />

      {/* Change Room Wallpaper Picker Modal */}
      <WallpaperPickerModal
        isOpen={isWallpaperPickerOpen}
        onClose={() => setIsWallpaperPickerOpen(false)}
        roomName={roomState.roomName}
        currentBackground={effectiveChatBackground}
        hasRoomOverride={hasRoomWallpaperOverride}
        onSelectRoomBackground={handleSelectRoomWallpaper}
        onResetRoomBackground={handleResetRoomWallpaper}
        onApplyToAllRooms={handleApplyWallpaperToAllRooms}
      />

      {/* Meta WhatsApp Add People & Direct Chat Modal */}
      <AddPeopleModal
        isOpen={isAddPeopleOpen}
        onClose={() => setIsAddPeopleOpen(false)}
        currentUserId={currentUserId}
        currentUserName={userName}
        directoryUsers={directoryUsers}
        onStartDirectChat={handleStartDirectChat}
        onCreateGroup={handleCreateGroup}
        onOpenShareModal={() => setIsShareModalOpen(true)}
      />

      {/* Install App for Android & Windows Modal */}
      <InstallAppModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        deferredPrompt={deferredPrompt}
      />

      {/* Gemini AI Assistant Modal */}
      <AiAssistantModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        roomName={roomState.roomName}
        messages={roomState.messages}
        onInsertText={(txt) => setTextInput((prev) => (prev ? `${prev} ${txt}` : txt))}
        onSendMessage={async (txt) => {
          const activePassphrase = roomPassphrases[roomId];
          const outgoing = activePassphrase
            ? await encryptRoomText(txt, activePassphrase, roomId)
            : txt;
          sendMessage(outgoing, 'text', undefined, undefined, getActiveExpiresAt());
        }}
      />

      {/* User Profile Settings Modal */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        currentName={userName}
        currentColor={avatarColor}
        currentAvatarUrl={avatarUrl || undefined}
        currentDevice={deviceType}
        currentPhone={userPhone}
        currentEmail={userEmail}
        currentAuthMethod={authMethod}
        currentAbout={userAbout}
        currentChatBackground={chatBackground}
        onChangeChatBackground={(bg) => {
          setChatBackground(bg);
          try {
            localStorage.setItem('echolive_chat_bg', bg);
          } catch {}
        }}
        onSave={(name, color, device, about, bg, nextAvatarUrl) => {
          setUserName(name);
          setAvatarColor(color);
          setAvatarUrl(nextAvatarUrl || '');
          setDeviceType(device);
          if (about) setUserAbout(about);
          if (bg) setChatBackground(bg);
          try {
            localStorage.setItem('echolive_username', name);
            localStorage.setItem('echolive_avatar', color);
            if (nextAvatarUrl) {
              localStorage.setItem('echolive_avatar_url', nextAvatarUrl);
            } else {
              localStorage.removeItem('echolive_avatar_url');
            }
            localStorage.setItem('echolive_device', device);
            if (about) localStorage.setItem('echolive_about', about);
            if (bg) localStorage.setItem('echolive_chat_bg', bg);
          } catch {}
          if (auth.currentUser?.emailVerified) {
            syncVerifiedUserToFirestore({
              name,
              about: about || userAbout,
              avatarColor: color,
              avatarUrl: nextAvatarUrl,
              deviceType: device,
              authMethod,
              email: userEmail || auth.currentUser.email || '',
              phone: userPhone,
              hasPhoneVerified: Boolean(userPhone),
            }).catch(() => {});
          }
          // Update socket user state
          let clientId: string | undefined;
          try {
            clientId = localStorage.getItem('echolive_client_id') || undefined;
          } catch {}
          sendWS({
            type: 'join',
            roomId,
            user: {
              clientId,
              name,
              phone: sharePhoneInRooms ? userPhone : '',
              about: about || userAbout,
              avatarColor: color,
              avatarUrl: nextAvatarUrl,
              deviceType: device,
            },
          });
        }}
        onChangePhoneNumber={() => {
          setIsProfileModalOpen(false);
          setIsPhoneLoginOpen(true);
        }}
        onLogout={handleLogout}
      />

      {/* REDTEXT Phone Number (Main) + Google & Email Login Modal */}
      <PhoneLoginModal
        isOpen={isPhoneLoginOpen || !isLoggedIn}
        onClose={() => {
          if (isLoggedIn) setIsPhoneLoginOpen(false);
        }}
        allowClose={isLoggedIn}
        currentPhone={userPhone}
        currentEmail={userEmail}
        currentAuthMethod={authMethod}
        currentName={userName}
        currentAvatar={avatarColor}
        currentAvatarUrl={avatarUrl || undefined}
        currentAbout={userAbout}
        currentDevice={deviceType}
        onLoginSuccess={handlePhoneLoginSuccess}
      />

      {/* Microphone Diagnostic Modal */}
      <MicDiagnosticModal
        isOpen={isMicTestOpen}
        onClose={() => setIsMicTestOpen(false)}
        onMicSelected={(deviceId) => {
          if (isInCall) {
            switchMicrophone(deviceId);
          }
        }}
        onSpeakerSelected={(deviceId) => {
          switchSpeaker(deviceId);
        }}
      />

      {/* Room Media Gallery Modal */}
      <MediaGalleryModal
        isOpen={isMediaGalleryOpen}
        onClose={() => setIsMediaGalleryOpen(false)}
        roomName={roomState.roomName}
        messages={roomState.messages.filter(
          (m) =>
            (!m.expiresAt || m.expiresAt > nowTick) &&
            !blockedUsers.some((b) => b.id === m.userId)
        )}
        onJumpToMessage={scrollToMessage}
      />

      {/* Full-size Image Lightbox */}
      <ImageLightboxModal
        imageUrl={lightboxImageUrl}
        onClose={() => setLightboxImageUrl(null)}
      />

      {/* Message Info & Read Receipts Modal */}
      <MessageInfoModal
        message={
          selectedMessageForInfo
            ? roomState.messages.find((m) => m.id === selectedMessageForInfo.id) || selectedMessageForInfo
            : null
        }
        onClose={() => setSelectedMessageForInfo(null)}
        currentUserId={currentUserId}
        roomUsers={roomState.users}
        roomPassphrase={roomPassphrases[roomId] || ''}
      />

      {/* Incoming Message Notification Banner with 1-Tap Quick Replies */}
      {incomingQuickBanner && (
        <div
          role="region"
          aria-label="Incoming message quick reply"
          className="fixed top-3 right-3 left-3 sm:left-auto sm:w-96 z-50 rounded-2xl bg-[#1f2c34]/95 backdrop-blur-md border border-[#2f3e46] shadow-2xl p-3 text-slate-100 animate-in fade-in slide-in-from-top-3 duration-200"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0"
                style={{ backgroundColor: incomingQuickBanner.avatarColor }}
              >
                {incomingQuickBanner.senderName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-white truncate">
                    {incomingQuickBanner.senderName}
                  </span>
                  <span className="text-[10px] font-medium text-[#00a884] truncate">
                    · {incomingQuickBanner.roomLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-300 truncate mt-0.5">
                  {incomingQuickBanner.preview}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const target = incomingQuickBanner.roomId;
                  setIncomingQuickBanner(null);
                  switchRoom(target);
                  setMobileView('chat');
                }}
                className="px-2 py-1 rounded-lg bg-[#2a3942] hover:bg-[#374852] text-[10px] font-semibold text-slate-200 transition"
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => setIncomingQuickBanner(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition"
                aria-label="Dismiss incoming notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-[#2a3942] flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 mr-0.5">
              <Zap className="w-3 h-3" />
              Quick reply:
            </span>
            {['OK', 'Will talk later', 'Call you back', 'On my way!'].map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() =>
                  handleQuickReply(
                    incomingQuickBanner.roomId,
                    phrase,
                    incomingQuickBanner.senderName,
                    incomingQuickBanner.replyTo
                  )
                }
                className="px-2.5 py-1 rounded-xl bg-[#2a3942] hover:bg-[#00a884] text-slate-100 hover:text-[#0b141a] text-[11px] font-semibold transition active:scale-95"
              >
                {phrase}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Confirmation Toast Notification */}
      {toastNotification && (
        <div
          key={toastNotification.id}
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-md bg-[#202c33]/95 backdrop-blur-md border border-[#2a3942] text-slate-100 px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2.5 text-xs font-medium animate-in fade-in slide-in-from-bottom-3 duration-200"
        >
          <CheckCheck
            className={`w-4 h-4 shrink-0 ${
              toastNotification.enabled ? 'text-[#53bdeb]' : 'text-slate-400'
            }`}
          />
          <span className="truncate">{toastNotification.text}</span>
          <button
            type="button"
            onClick={() => setToastNotification(null)}
            className="p-0.5 rounded-full text-slate-400 hover:text-white transition shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Clear / Delete Chat Confirmation Modal */}
      {clearChatTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setClearChatTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-chat-title"
            aria-describedby="clear-chat-desc"
            className="w-full max-w-sm rounded-2xl bg-[#111b21] border border-[#222e35] shadow-2xl p-5 text-slate-100 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="clear-chat-title" className="text-base font-bold text-white">
                  {clearChatTarget.mode === 'delete'
                    ? `Delete ${clearChatTarget.name}?`
                    : 'Clear Chat'}
                </h3>
                <p id="clear-chat-desc" className="text-sm text-slate-300 mt-1.5 leading-relaxed">
                  All messages in this conversation will be permanently deleted
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setClearChatTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-sm font-semibold text-slate-200 transition active:scale-95"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearChat}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white shadow-md transition active:scale-95"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Report User Confirmation Modal */}
      {reportUserTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={handleRequestDismissReportDialog}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-user-title"
            aria-describedby="report-user-desc"
            className={`relative w-full max-w-sm rounded-2xl bg-[#111b21] border shadow-2xl p-5 text-slate-100 overflow-hidden transition-colors ${
              isReportDismissShaking
                ? 'animate-modal-warning-shake border-amber-500/60'
                : 'animate-in zoom-in-95 duration-150 border-[#222e35]'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <Flag className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="report-user-title" className="text-base font-bold text-white">
                  Report {reportUserTarget.isDirect ? reportUserTarget.name : 'User'}
                </h3>
                <p id="report-user-desc" className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Confirm submitting a safety report. No encrypted message history is exposed automatically.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {!reportUserTarget.isDirect && reportUserTarget.candidates.length > 0 && (
                <div>
                  <label
                    htmlFor="report-user-select"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                  >
                    User in conversation
                  </label>
                  <select
                    id="report-user-select"
                    value={reportUserTarget.userId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const match = reportUserTarget.candidates.find((c) => c.id === nextId);
                      setReportUserTarget((prev) =>
                        prev
                          ? {
                              ...prev,
                              userId: nextId,
                              name: match?.name || prev.name,
                            }
                          : prev
                      );
                    }}
                    className="w-full rounded-xl bg-[#202c33] border border-[#2a3942] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00a884]"
                  >
                    {reportUserTarget.candidates.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="report-reason-select"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                >
                  Reason
                </label>
                <select
                  id="report-reason-select"
                  value={reportUserTarget.reason}
                  onChange={(e) =>
                    setReportUserTarget((prev) =>
                      prev ? { ...prev, reason: e.target.value } : prev
                    )
                  }
                  className="w-full rounded-xl bg-[#202c33] border border-[#2a3942] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00a884]"
                >
                  <option value="Spam or unwanted messages">Spam or unwanted messages</option>
                  <option value="Harassment or abuse">Harassment or abuse</option>
                  <option value="Impersonation or scam">Impersonation or scam</option>
                  <option value="Suspicious security activity">Suspicious security activity</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="report-description-input"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Description (optional)
                  </label>
                  {reportUserTarget.description.length > 0 && (
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {reportUserTarget.description.length}/500
                    </span>
                  )}
                </div>
                <textarea
                  id="report-description-input"
                  rows={3}
                  maxLength={500}
                  value={reportUserTarget.description}
                  onChange={(e) => {
                    const value = e.target.value;
                    setReportUserTarget((prev) =>
                      prev ? { ...prev, description: value } : prev
                    );
                  }}
                  placeholder="Describe what happened..."
                  className="w-full rounded-xl bg-[#202c33] border border-[#2a3942] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-[#00a884] resize-none"
                />
              </div>

              {reportUserTarget.userId && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#182229] border border-[#222e35] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={reportUserTarget.alsoBlock}
                    onChange={(e) =>
                      setReportUserTarget((prev) =>
                        prev ? { ...prev, alsoBlock: e.target.checked } : prev
                      )
                    }
                    className="mt-0.5 rounded border-[#2a3942] bg-[#202c33] text-[#00a884] focus:ring-[#00a884]"
                  />
                  <span className="text-xs text-slate-300 leading-snug">
                    Also block this user and hide their messages & incoming calls
                  </span>
                </label>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleRequestDismissReportDialog}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-sm font-semibold text-slate-200 transition active:scale-95"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReportUser}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white shadow-md transition active:scale-95"
              >
                Report
              </button>
            </div>

            {/* Guarded Discard Sub-Dialog ("Are you sure?") */}
            {showReportDiscardConfirm && (
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="report-discard-title"
                aria-describedby="report-discard-desc"
                className="absolute inset-0 z-10 bg-[#0b141a]/92 backdrop-blur-sm flex items-center justify-center p-5 animate-in fade-in duration-150"
              >
                <div className="w-full rounded-2xl bg-[#182229] border border-amber-500/40 shadow-2xl p-4 text-slate-100 animate-in zoom-in-95 duration-150">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 id="report-discard-title" className="text-sm font-bold text-white">
                        Are you sure?
                      </h4>
                      <p id="report-discard-desc" className="text-xs text-slate-300 mt-1 leading-relaxed">
                        You have unsaved report details. Dismissing now will discard what you typed.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowReportDiscardConfirm(false)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-xs font-semibold text-slate-200 transition active:scale-95"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={handleForceDiscardReportDialog}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-[#0b141a] transition active:scale-95"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
      )}

      {/* Boot / Power-On Reveal Splash Overlay */}
      {appPowerState === 'booting' && (
        <div className="fixed inset-0 z-50 bg-[#0b141a]/95 backdrop-blur-sm flex flex-col items-center justify-between py-12 px-6 pointer-events-none animate-in fade-in duration-150">
          <div />
          <div className="flex flex-col items-center gap-3 animate-app-power-on">
            <RedTextLogo sizeClass="w-16 h-16" />
            <p className="text-lg font-bold tracking-tight text-white">REDTEXT</p>
          </div>
          <MetaBrandLockup />
        </div>
      )}

      {/* App Power-Off Standby Screen (Tap to Turn On with Animation) */}
      {appPowerState === 'off' && (
        <div className="fixed inset-0 z-50 bg-[#070d11] flex flex-col items-center justify-center p-6 text-center animate-app-standby">
          <div className="w-full max-w-xs rounded-3xl bg-[#111b21] border border-[#222e35] p-6 shadow-2xl flex flex-col items-center gap-4">
            <div className="opacity-75 grayscale-[25%]">
              <RedTextLogo sizeClass="w-16 h-16" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">REDTEXT is Off</h2>
              <p className="text-xs text-slate-400 mt-1">
                Standby mode active. Turn on to resume your chats and calls.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTurnOnApp}
              className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#00a884]/25 transition active:scale-95"
            >
              <Power className="w-4 h-4 stroke-[2.5]" />
              <span>Turn On REDTEXT</span>
            </button>
            <MetaBrandLockup compact />
          </div>
        </div>
      )}

      {/* Privacy Screen Blur Curtain when tab/window is unfocused */}
      {appPowerState !== 'off' && privacyBlurEnabled && isWindowBlurred && !(pinHash && pinSalt && isAppLocked) && (
        <div className="fixed inset-0 z-50 bg-[#0b141a]/65 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center select-none pointer-events-none">
          <div className="w-14 h-14 rounded-2xl bg-[#00a884]/20 border border-[#00a884]/40 text-[#00a884] flex items-center justify-center mb-3 shadow-lg">
            <EyeOff className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-white">Privacy Screen Active</h3>
          <p className="text-xs text-slate-300 mt-1 max-w-xs">
            Screen content is hidden while this window is unfocused.
          </p>
        </div>
      )}

      {/* Full-Screen PIN App Lock Overlay */}
      <AppLockOverlay
        isLocked={appPowerState !== 'off' && Boolean(pinHash && pinSalt) && isAppLocked}
        pinHash={pinHash}
        pinSalt={pinSalt}
        userName={userName}
        onUnlock={() => setIsAppLocked(false)}
        onForgotReset={handleClearAllLocalData}
      />
    </div>
  );
}
