import { useState, useEffect, useRef, useCallback } from 'react';
import { ActiveCall, ChatMessage, DeviceType, RoomState, QuotedMessage, StatusPrivacyMode, User } from '../types/chat.ts';
import { soundEffects } from '../utils/audioEffects.ts';

function getOrCreateClientId(): string {
  if (typeof window === 'undefined') {
    return `wa_${Math.random().toString(36).slice(2, 12)}`;
  }
  try {
    const existing = localStorage.getItem('echolive_client_id');
    if (existing && /^[a-zA-Z0-9_-]{6,48}$/.test(existing)) {
      return existing;
    }
    const generated = `wa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem('echolive_client_id', generated);
    return generated;
  } catch {
    return `wa_${Math.random().toString(36).slice(2, 12)}`;
  }
}

interface UseChatSocketProps {
  initialRoomId: string;
  userName: string;
  phone?: string;
  about?: string;
  avatarColor: string;
  avatarUrl?: string;
  deviceType: DeviceType;
  soundEnabled: boolean;
  mutedRooms?: Record<string, boolean>;
  keepAliveEnabled?: boolean;
  backgroundNotificationsEnabled?: boolean;
  onSignalingMessage?: (data: any, roomId: string) => void;
  onIncomingMessage?: (message: ChatMessage) => void;
  onDirectMessageAlert?: (roomId: string, message: ChatMessage) => void;
  onQuickReplyConfirmed?: (targetRoomId: string, message: ChatMessage) => void;
}

function dispatchBackgroundNotification(
  title: string,
  body: string,
  tag: string,
  meta?: {
    roomId?: string;
    senderName?: string;
    replyTo?: QuotedMessage;
    enableQuickReply?: boolean;
  }
) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => {
          if (registration.active) {
            registration.active.postMessage({
              type: 'SHOW_NOTIFICATION',
              title,
              body,
              tag,
              ...meta,
            });
          } else {
            new Notification(title, { body, icon: '/assets/aistudio/image_1b39d095.png', tag });
          }
        })
        .catch(() => {
          try {
            new Notification(title, { body, icon: '/assets/aistudio/image_1b39d095.png', tag });
          } catch {}
        });
    } else {
      new Notification(title, { body, icon: '/assets/aistudio/image_1b39d095.png', tag });
    }
  } catch {}
}

export function useChatSocket({
  initialRoomId,
  userName,
  phone,
  about,
  avatarColor,
  avatarUrl,
  deviceType,
  soundEnabled,
  mutedRooms = {},
  keepAliveEnabled = true,
  backgroundNotificationsEnabled = true,
  onSignalingMessage,
  onIncomingMessage,
  onDirectMessageAlert,
  onQuickReplyConfirmed,
}: UseChatSocketProps) {
  const clientIdRef = useRef<string>(getOrCreateClientId());
  const [roomId, setRoomId] = useState<string>(initialRoomId);
  const [currentUserId, setCurrentUserId] = useState<string>(() => clientIdRef.current);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [roomState, setRoomState] = useState<RoomState>({
    roomId: initialRoomId,
    roomName: initialRoomId === 'lobby' ? 'REDTEXT' : initialRoomId,
    users: [],
    messages: [],
    statuses: [],
    activeCall: null,
  });
  const [directoryUsers, setDirectoryUsers] = useState<User[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [incomingDirectCall, setIncomingDirectCall] = useState<{
    call: ActiveCall;
    roomName: string;
  } | null>(null);
  const [signalingLatencyMs, setSignalingLatencyMs] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const heartbeatIntervalRef = useRef<number | null>(null);
  const lastPingSentAtRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const outboxQueueRef = useRef<any[]>([]);

  const signalingCallbackRef = useRef(onSignalingMessage);
  signalingCallbackRef.current = onSignalingMessage;

  const incomingMsgCallbackRef = useRef(onIncomingMessage);
  incomingMsgCallbackRef.current = onIncomingMessage;

  const directMsgAlertCallbackRef = useRef(onDirectMessageAlert);
  directMsgAlertCallbackRef.current = onDirectMessageAlert;

  const quickReplyConfirmedRef = useRef(onQuickReplyConfirmed);
  quickReplyConfirmedRef.current = onQuickReplyConfirmed;

  const currentUserIdRef = useRef(currentUserId);
  currentUserIdRef.current = currentUserId;

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const mutedRoomsRef = useRef(mutedRooms);
  mutedRoomsRef.current = mutedRooms;

  const bgNotifEnabledRef = useRef(backgroundNotificationsEnabled);
  bgNotifEnabledRef.current = backgroundNotificationsEnabled;

  const keepAliveRef = useRef(keepAliveEnabled);
  keepAliveRef.current = keepAliveEnabled;

  const roomIdRef = useRef(roomId);
  roomIdRef.current = roomId;

  const profileRef = useRef({ userName, phone, about, avatarColor, avatarUrl, deviceType });
  profileRef.current = { userName, phone, about, avatarColor, avatarUrl, deviceType };

  const clearedAtByRoomRef = useRef<Record<string, number>>((() => {
    try {
      const saved = localStorage.getItem('echolive_cleared_rooms');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  })());

  // Send raw JSON payload over WebSocket (queues chat, quick_reply, or call_join if temporarily reconnecting)
  const sendWS = useCallback((payload: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else if (
      payload?.type === 'chat_message' ||
      payload?.type === 'quick_reply' ||
      payload?.type === 'call_join'
    ) {
      outboxQueueRef.current = [...outboxQueueRef.current.slice(-24), payload];
    }
  }, []);

  // Connect & maintain persistent WebSocket connection (never torn down on room switch!)
  useEffect(() => {
    let isMounted = true;

    const clearTimers = () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (heartbeatIntervalRef.current) {
        clearInterval(heartbeatIntervalRef.current);
        heartbeatIntervalRef.current = null;
      }
    };

    const connect = () => {
      if (!isMounted) return;
      clearTimers();

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        return;
      }

      clientIdRef.current = getOrCreateClientId();
      setConnectionStatus('connecting');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isMounted) return;
        reconnectAttemptsRef.current = 0;
        setConnectionStatus('connected');

        const profile = profileRef.current;
        // Immediately join current room with persistent clientId & full identity
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId: roomIdRef.current,
            user: {
              clientId: clientIdRef.current,
              name: profile.userName,
              phone: profile.phone || '',
              about: profile.about || '',
              avatarColor: profile.avatarColor,
              avatarUrl: profile.avatarUrl,
              deviceType: profile.deviceType,
            },
          })
        );

        // Flush any messages queued while offline/reconnecting
        if (outboxQueueRef.current.length > 0) {
          const pending = [...outboxQueueRef.current];
          outboxQueueRef.current = [];
          pending.forEach((msg) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(msg));
            }
          });
        }

        // Immediately probe signaling round-trip latency for pre-call quality awareness
        lastPingSentAtRef.current = performance.now();
        ws.send(JSON.stringify({ type: 'ping' }));

        // Start 20s heartbeat ping to keep mobile NAT & reverse proxy tunnels open
        heartbeatIntervalRef.current = window.setInterval(() => {
          if (keepAliveRef.current && ws.readyState === WebSocket.OPEN) {
            lastPingSentAtRef.current = performance.now();
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        if (!isMounted) return;
        try {
          const data = JSON.parse(event.data);

          switch (data.type) {
            case 'pong': {
              if (lastPingSentAtRef.current !== null) {
                const rtt = Math.max(1, Math.round(performance.now() - lastPingSentAtRef.current));
                lastPingSentAtRef.current = null;
                setSignalingLatencyMs(rtt);
              }
              break;
            }

            case 'welcome': {
              setCurrentUserId(data.userId);
              if (Array.isArray(data.directoryUsers)) {
                setDirectoryUsers(data.directoryUsers);
              }
              const targetRoom = data.room;
              const clearedAt = clearedAtByRoomRef.current[targetRoom?.roomId] || 0;
              setRoomState(
                clearedAt > 0
                  ? {
                      ...targetRoom,
                      messages: (targetRoom.messages || []).filter(
                        (m: ChatMessage) => m.timestamp > clearedAt
                      ),
                    }
                  : targetRoom
              );
              break;
            }

            case 'directory_update': {
              if (Array.isArray(data.users)) {
                setDirectoryUsers(data.users);
              }
              break;
            }

            case 'direct_message_alert': {
              const alertMsg = data.message as ChatMessage | undefined;
              const alertRoomId = (data.roomId || alertMsg?.roomId || '') as string;
              if (!alertMsg || !alertRoomId) break;
              const clearedAt = clearedAtByRoomRef.current[alertRoomId] || 0;
              if (alertMsg.timestamp <= clearedAt) break;

              const isFromSelf = alertMsg.userId === currentUserIdRef.current;
              const isRoomMuted = Boolean(mutedRoomsRef.current[alertRoomId]);

              if (soundEnabledRef.current && !isRoomMuted && !isFromSelf && alertMsg.type !== 'system') {
                soundEffects.playMessageReceived();
              }

              if (!isFromSelf && alertMsg.type !== 'system') {
                directMsgAlertCallbackRef.current?.(alertRoomId, alertMsg);
              }

              if (
                bgNotifEnabledRef.current &&
                !isRoomMuted &&
                !isFromSelf &&
                alertMsg.type !== 'system' &&
                typeof document !== 'undefined' &&
                document.visibilityState !== 'visible'
              ) {
                const preview =
                  alertMsg.type === 'voice'
                    ? '🎙️ Sent a voice message'
                    : alertMsg.type === 'image'
                    ? '📷 Sent a photo'
                    : alertMsg.type === 'video'
                    ? '🎬 Sent a video'
                    : alertMsg.content;
                dispatchBackgroundNotification(`${alertMsg.userName}`, preview, `msg-${alertRoomId}`, {
                  roomId: alertRoomId,
                  senderName: alertMsg.userName,
                  enableQuickReply: true,
                  replyTo: {
                    id: alertMsg.id,
                    userName: alertMsg.userName,
                    content: preview,
                    type: alertMsg.type,
                  },
                });
              }
              break;
            }

            case 'user_joined': {
              setRoomState((prev) => ({
                ...prev,
                users: [...prev.users.filter((u) => u.id !== data.user.id), data.user],
              }));
              break;
            }

            case 'user_left': {
              setRoomState((prev) => ({
                ...prev,
                users: prev.users.filter((u) => u.id !== data.userId),
              }));
              break;
            }

            case 'chat_message': {
              const clearedAt = clearedAtByRoomRef.current[data.message.roomId] || 0;
              if (data.message.timestamp <= clearedAt) {
                break;
              }
              setRoomState((prev) => {
                if (prev.messages.some((m) => m.id === data.message.id)) return prev;
                return {
                  ...prev,
                  messages: [...prev.messages, data.message],
                };
              });

              const isFromSelf = data.message.userId === currentUserIdRef.current;
              const isRoomMuted = Boolean(mutedRoomsRef.current[data.message.roomId]);
              if (soundEnabledRef.current && !isRoomMuted) {
                if (isFromSelf) {
                  soundEffects.playMessageSent();
                } else if (data.message.type !== 'system') {
                  soundEffects.playMessageReceived();
                }
              }

              if (!isFromSelf && data.message.type !== 'system') {
                incomingMsgCallbackRef.current?.(data.message);
              }

              // Background system notification with Android/Desktop Quick Reply action buttons
              if (
                bgNotifEnabledRef.current &&
                !isRoomMuted &&
                !isFromSelf &&
                data.message.type !== 'system' &&
                typeof document !== 'undefined' &&
                document.visibilityState !== 'visible'
              ) {
                const preview =
                  data.message.type === 'voice'
                    ? '🎙️ Sent a voice message'
                    : data.message.type === 'image'
                    ? '📷 Sent a photo'
                    : data.message.type === 'video'
                    ? '🎬 Sent a video'
                    : data.message.content;
                dispatchBackgroundNotification(
                  `${data.message.userName}`,
                  preview,
                  `msg-${data.message.roomId}`,
                  {
                    roomId: data.message.roomId,
                    senderName: data.message.userName,
                    enableQuickReply: true,
                    replyTo: {
                      id: data.message.id,
                      userName: data.message.userName,
                      content: preview,
                      type: data.message.type,
                    },
                  }
                );
              }
              break;
            }

            case 'quick_reply_sent': {
              const targetId = data.roomId || roomId;
              if (soundEnabledRef.current && !mutedRoomsRef.current[targetId]) {
                soundEffects.playMessageSent();
              }
              if (data.message) {
                quickReplyConfirmedRef.current?.(data.roomId, data.message);
              }
              break;
            }

            case 'reaction_updated': {
              setRoomState((prev) => ({
                ...prev,
                messages: prev.messages.map((msg) =>
                  msg.id === data.messageId ? { ...msg, reactions: data.reactions } : msg
                ),
              }));
              break;
            }

            case 'messages_seen': {
              const { messageIds, seenReceipt } = data;
              setRoomState((prev) => ({
                ...prev,
                messages: prev.messages.map((msg) => {
                  if (messageIds.includes(msg.id)) {
                    const existing = msg.seenBy || [];
                    const alreadyIn = existing.some((s) => s.userId === seenReceipt.userId);
                    const nextSeenBy = alreadyIn ? existing : [...existing, seenReceipt];
                    return {
                      ...msg,
                      status: 'seen',
                      seenBy: nextSeenBy,
                    };
                  }
                  return msg;
                }),
              }));
              break;
            }

            case 'messages_delivered': {
              const { messageIds, deliveredToUserId } = data;
              setRoomState((prev) => ({
                ...prev,
                messages: prev.messages.map((msg) => {
                  if (messageIds.includes(msg.id)) {
                    const existing = msg.deliveredTo || [];
                    const nextDelivered = existing.includes(deliveredToUserId)
                      ? existing
                      : [...existing, deliveredToUserId];
                    return {
                      ...msg,
                      status: msg.status === 'seen' ? 'seen' : 'delivered',
                      deliveredTo: nextDelivered,
                    };
                  }
                  return msg;
                }),
              }));
              break;
            }

            case 'message_pinned': {
              const { messageId, pinned } = data;
              setRoomState((prev) => ({
                ...prev,
                messages: prev.messages.map((m) => (m.id === messageId ? { ...m, pinned } : m)),
              }));
              break;
            }

            case 'typing_users': {
              setTypingUsers(data.users || []);
              break;
            }

            case 'call_started': {
              const activeRoom = roomIdRef.current;
              setRoomState((prev) => ({
                ...prev,
                activeCall: data.call,
              }));
              setIncomingDirectCall((curr) =>
                curr && curr.call.roomId === data.call?.roomId ? null : curr
              );

              if (
                bgNotifEnabledRef.current &&
                !mutedRoomsRef.current[activeRoom] &&
                data.call?.callerId !== currentUserIdRef.current &&
                typeof document !== 'undefined' &&
                document.visibilityState !== 'visible'
              ) {
                dispatchBackgroundNotification(
                  data.call?.callType === 'video' ? '📹 Incoming Video Call' : '📞 Incoming Voice Call',
                  `${data.call?.callerName || 'Someone'} is calling you on REDTEXT`,
                  `call-${activeRoom}`
                );
              }
              break;
            }

            case 'direct_call_alert': {
              const call: ActiveCall | undefined = data.call;
              const alertRoomId: string = data.roomId || call?.roomId || '';
              if (!call || !alertRoomId || call.callerId === currentUserIdRef.current) break;

              setIncomingDirectCall({
                call,
                roomName: data.roomName || call.callerName || 'REDTEXT',
              });

              if (
                bgNotifEnabledRef.current &&
                !mutedRoomsRef.current[alertRoomId] &&
                typeof document !== 'undefined' &&
                document.visibilityState !== 'visible'
              ) {
                dispatchBackgroundNotification(
                  call.callType === 'video' ? '📹 Incoming Video Call' : '📞 Incoming Voice Call',
                  `${call.callerName || 'Someone'} is calling you on REDTEXT`,
                  `call-${alertRoomId}`
                );
              }
              break;
            }

            case 'direct_call_ended': {
              const endedRoomId = data.roomId || '';
              setIncomingDirectCall((curr) =>
                curr && (!endedRoomId || curr.call.roomId === endedRoomId) ? null : curr
              );
              break;
            }

            case 'call_ended': {
              const activeRoom = data.roomId || roomIdRef.current;
              setRoomState((prev) => ({
                ...prev,
                activeCall: null,
              }));
              setIncomingDirectCall((curr) =>
                curr && curr.call.roomId === activeRoom ? null : curr
              );
              if (signalingCallbackRef.current) {
                signalingCallbackRef.current(data, activeRoom);
              }
              break;
            }

            case 'call_declined': {
              const activeRoom = data.roomId || roomIdRef.current;
              setIncomingDirectCall((curr) =>
                curr && curr.call.roomId === activeRoom ? null : curr
              );
              if (signalingCallbackRef.current) {
                signalingCallbackRef.current(data, activeRoom);
              }
              break;
            }

            case 'call_user_joined': {
              const activeRoom = data.roomId || roomIdRef.current;
              setRoomState((prev) => {
                if (!prev.activeCall) return prev;
                const participants = prev.activeCall.participants.includes(data.userId)
                  ? prev.activeCall.participants
                  : [...prev.activeCall.participants, data.userId];
                return {
                  ...prev,
                  activeCall: {
                    ...prev.activeCall,
                    participants,
                  },
                };
              });
              if (signalingCallbackRef.current) {
                signalingCallbackRef.current(data, activeRoom);
              }
              break;
            }

            case 'call_user_left': {
              const activeRoom = data.roomId || roomIdRef.current;
              setRoomState((prev) => {
                if (!prev.activeCall) return prev;
                return {
                  ...prev,
                  activeCall: {
                    ...prev.activeCall,
                    participants: prev.activeCall.participants.filter((id) => id !== data.userId),
                  },
                };
              });
              if (signalingCallbackRef.current) {
                signalingCallbackRef.current(data, activeRoom);
              }
              break;
            }

            case 'call_offer':
            case 'call_answer':
            case 'call_ice': {
              if (signalingCallbackRef.current) {
                signalingCallbackRef.current(data, data.roomId || roomIdRef.current);
              }
              break;
            }

            case 'voice_status_update': {
              setRoomState((prev) => ({
                ...prev,
                users: prev.users.map((u) =>
                  u.id === data.userId
                    ? { ...u, isMuted: data.isMuted, isDeafened: data.isDeafened, isSpeaking: data.isSpeaking }
                    : u
                ),
              }));
              break;
            }

            case 'video_status_update': {
              setRoomState((prev) => ({
                ...prev,
                users: prev.users.map((u) =>
                  u.id === data.userId ? { ...u, isVideoEnabled: data.isVideoEnabled } : u
                ),
              }));
              break;
            }

            case 'status_posted': {
              setRoomState((prev) => {
                const existing = prev.statuses || [];
                if (existing.some((s) => s.id === data.status.id)) return prev;
                return {
                  ...prev,
                  statuses: [...existing, data.status],
                };
              });
              break;
            }

            case 'status_deleted': {
              setRoomState((prev) => ({
                ...prev,
                statuses: (prev.statuses || []).filter((s) => s.id !== data.statusId),
              }));
              break;
            }

            case 'status_viewed': {
              setRoomState((prev) => ({
                ...prev,
                statuses: (prev.statuses || []).map((s) => {
                  if (s.id !== data.statusId) return s;
                  const viewed = s.viewedBy || [];
                  if (viewed.includes(data.viewerId)) return s;
                  return { ...s, viewedBy: [...viewed, data.viewerId] };
                }),
              }));
              break;
            }

            case 'status_reacted': {
              setRoomState((prev) => ({
                ...prev,
                statuses: (prev.statuses || []).map((s) =>
                  s.id === data.statusId ? { ...s, reactions: data.reactions || [] } : s
                ),
              }));
              break;
            }
          }
        } catch (e) {
          console.error('Error parsing WS message:', e);
        }
      };

      ws.onclose = () => {
        if (!isMounted) return;
        clearTimers();
        setConnectionStatus('disconnected');
        const delay = Math.min(10000, 1000 * Math.pow(2, reconnectAttemptsRef.current));
        reconnectAttemptsRef.current += 1;
        reconnectTimeoutRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {};
    };

    const handleResumeOrOnline = () => {
      if (!isMounted) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        reconnectAttemptsRef.current = 0;
        connect();
      } else if (ws.readyState === WebSocket.OPEN && keepAliveRef.current) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleResumeOrOnline();
      }
    };

    connect();
    window.addEventListener('online', handleResumeOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted = false;
      clearTimers();
      window.removeEventListener('online', handleResumeOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  // Sync profile changes on an already-open socket without tearing down active calls
  const profileSyncInitRef = useRef(false);
  useEffect(() => {
    if (!profileSyncInitRef.current) {
      profileSyncInitRef.current = true;
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'join',
          roomId: roomIdRef.current,
          user: {
            clientId: clientIdRef.current,
            name: userName,
            phone: phone || '',
            about: about || '',
            avatarColor,
            avatarUrl,
            deviceType,
          },
        })
      );
    }
  }, [userName, phone, about, avatarColor, avatarUrl, deviceType]);

  // Switch Room over the persistent WebSocket (zero drop in signaling)
  const switchRoom = useCallback(
    (newRoomId: string) => {
      const clean = newRoomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'lobby';
      if (clean === roomIdRef.current) return;
      roomIdRef.current = clean;
      setRoomId(clean);
      setTypingUsers([]);
      sendWS({
        type: 'join',
        roomId: clean,
        user: {
          clientId: clientIdRef.current,
          name: userName,
          phone: phone || '',
          about: about || '',
          avatarColor,
          avatarUrl,
          deviceType,
        },
      });
    },
    [sendWS, userName, phone, about, avatarColor, avatarUrl, deviceType]
  );

  const clearIncomingDirectCall = useCallback(() => {
    setIncomingDirectCall(null);
  }, []);

  // Send Chat Message
  const sendMessage = useCallback(
    (
      content: string,
      type: 'text' | 'voice' | 'image' | 'video' = 'text',
      voiceDuration?: number,
      replyTo?: QuotedMessage,
      expiresAt?: number
    ) => {
      if (!content.trim() && type === 'text') return;
      sendWS({
        type: 'chat_message',
        roomId,
        message: {
          roomId,
          userId: currentUserId,
          userName,
          userAvatarColor: avatarColor,
          userAvatarUrl: avatarUrl,
          deviceType,
          type,
          content,
          voiceDuration,
          replyTo,
          expiresAt,
        },
      });
    },
    [currentUserId, userName, avatarColor, avatarUrl, deviceType, roomId, sendWS]
  );

  // Send Reaction
  const sendReaction = useCallback(
    (messageId: string, emoji: string) => {
      sendWS({
        type: 'reaction',
        roomId,
        messageId,
        emoji,
      });
    },
    [roomId, sendWS]
  );

  // Pin / Unpin Message
  const pinMessage = useCallback(
    (messageId: string, pinned: boolean) => {
      sendWS({
        type: 'pin_message',
        roomId,
        messageId,
        pinned,
      });
    },
    [roomId, sendWS]
  );

  // Send Typing state
  const sendTyping = useCallback(
    (isTyping: boolean) => {
      sendWS({
        type: 'typing',
        roomId,
        isTyping,
      });
    },
    [roomId, sendWS]
  );

  // Mark messages as seen by current user
  const markMessagesAsSeen = useCallback(
    (messageIds: string[]) => {
      if (!messageIds || messageIds.length === 0) return;
      sendWS({
        type: 'mark_seen',
        roomId,
        messageIds,
      });
    },
    [roomId, sendWS]
  );

  // Post a 24h WhatsApp Status update with privacy rules
  const postStatus = useCallback(
    (status: {
      mediaType: 'text' | 'image';
      content: string;
      caption?: string;
      backgroundColor?: string;
      privacyMode?: StatusPrivacyMode;
      excludedUserIds?: string[];
      includedUserIds?: string[];
    }) => {
      const mode: StatusPrivacyMode = status.privacyMode || 'contacts';
      sendWS({
        type: 'post_status',
        roomId,
        status: {
          mediaType: status.mediaType,
          content: status.content,
          caption: status.caption,
          backgroundColor: status.backgroundColor,
          privacyMode: mode,
          excludedUserIds: mode === 'contacts_except' ? status.excludedUserIds || [] : [],
          includedUserIds: mode === 'only_share_with' ? status.includedUserIds || [] : [],
        },
      });
    },
    [roomId, sendWS]
  );

  const deleteStatus = useCallback(
    (statusId: string) => {
      sendWS({
        type: 'delete_status',
        roomId,
        statusId,
      });
    },
    [roomId, sendWS]
  );

  const viewStatus = useCallback(
    (statusId: string, emoji?: string) => {
      sendWS({
        type: 'view_status',
        roomId,
        statusId,
        ...(emoji ? { emoji } : {}),
      });
    },
    [roomId, sendWS]
  );

  const reactToStatus = useCallback(
    (statusId: string, emoji: string) => {
      sendWS({
        type: 'react_status',
        roomId,
        statusId,
        emoji,
      });
    },
    [roomId, sendWS]
  );

  // Send a Quick Reply directly to any room/chat without switching out of current view
  const sendQuickReply = useCallback(
    (targetRoomId: string, text: string, replyTo?: QuotedMessage) => {
      const cleanText = text.trim();
      if (!cleanText) return;
      sendWS({
        type: 'quick_reply',
        roomId: targetRoomId || roomId,
        text: cleanText,
        ...(replyTo ? { replyTo } : {}),
      });
    },
    [roomId, sendWS]
  );

  // Clear all local messages for the target (or active) room without affecting remote peers
  const clearRoomMessages = useCallback(
    (targetRoomId?: string) => {
      const target = targetRoomId || roomId;
      const clearedAt = Date.now();
      clearedAtByRoomRef.current = {
        ...clearedAtByRoomRef.current,
        [target]: clearedAt,
      };
      try {
        localStorage.setItem('echolive_cleared_rooms', JSON.stringify(clearedAtByRoomRef.current));
      } catch {}

      if (target === roomId) {
        setRoomState((prev) => ({
          ...prev,
          messages: [],
        }));
      }
    },
    [roomId]
  );

  const measureLatency = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      lastPingSentAtRef.current = performance.now();
      wsRef.current.send(JSON.stringify({ type: 'ping' }));
    }
  }, []);

  return {
    roomId,
    currentUserId,
    clientId: clientIdRef.current,
    connectionStatus,
    signalingLatencyMs,
    measureLatency,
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
  };
}
