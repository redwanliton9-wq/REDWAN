import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import type { ChatMessage, DeviceType, RoomState, User, ActiveCall, MessageStatus, SeenReceipt, StatusUpdate, StatusPrivacyMode, StatusReaction } from './src/types/chat.ts';

dotenv.config();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');
  next();
});
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const server = createServer(app);

// In-memory data store for rooms
interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  roomId?: string;
  user?: User;
  isAlive: boolean;
  rateWindowStart: number;
  rateCount: number;
}

const clients = new Map<WebSocket, ConnectedClient>();

interface RoomInternal {
  roomId: string;
  name: string;
  messages: ChatMessage[];
  statuses: StatusUpdate[];
  users: Map<string, User>;
  activeCall: ActiveCall | null;
  typingUsers: Set<string>;
}

const rooms = new Map<string, RoomInternal>();
const appUsersDirectory = new Map<string, User & { lastActive: number }>();

function getOnlineUserIds(): Set<string> {
  const online = new Set<string>();
  for (const [ws, c] of clients.entries()) {
    if (ws.readyState === WebSocket.OPEN && c.user) {
      online.add(c.userId);
    }
  }
  return online;
}

function getDirectorySnapshot(): Array<Omit<User, 'phone'> & { phone?: string }> {
  const onlineIds = getOnlineUserIds();
  const list: Array<Omit<User, 'phone'> & { phone?: string }> = [];

  for (const entry of appUsersDirectory.values()) {
    const isOnline = onlineIds.has(entry.id);
    list.push({
      id: entry.id,
      name: entry.name,
      about: entry.about,
      avatarColor: entry.avatarColor,
      avatarUrl: entry.avatarUrl,
      deviceType: entry.deviceType,
      joinedAt: entry.joinedAt,
      isOnline,
      lastActive: entry.lastActive,
      ...(entry.phone ? { phone: entry.phone } : {}),
    });
  }

  return list.sort((a, b) => {
    if (Boolean(a.isOnline) !== Boolean(b.isOnline)) {
      return a.isOnline ? -1 : 1;
    }
    return (b.lastActive || 0) - (a.lastActive || 0);
  });
}

function broadcastDirectoryUpdate() {
  const payload = JSON.stringify({
    type: 'directory_update',
    users: getDirectorySnapshot(),
  });
  for (const [ws] of clients.entries()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function notifyDirectMessageRecipients(roomId: string, message: ChatMessage, senderId: string) {
  if (!roomId.startsWith('dm-')) return;
  const payload = JSON.stringify({
    type: 'direct_message_alert',
    roomId,
    message,
  });
  for (const [ws, client] of clients.entries()) {
    if (
      ws.readyState === WebSocket.OPEN &&
      client.userId !== senderId &&
      client.roomId !== roomId
    ) {
      const cleanId = client.userId.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
      if (cleanId && roomId.includes(cleanId)) {
        ws.send(payload);
      }
    }
  }
}

function notifyDirectCallRecipients(roomId: string, message: any, excludeUserId: string) {
  if (!roomId.startsWith('dm-')) return;
  const payload = JSON.stringify(message);
  for (const [ws, client] of clients.entries()) {
    if (
      ws.readyState === WebSocket.OPEN &&
      client.userId !== excludeUserId &&
      client.roomId !== roomId
    ) {
      const cleanId = client.userId.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
      const phoneDigits = (client.user?.phone || '').replace(/\D/g, '');
      const phoneWaId = phoneDigits ? `wa_${phoneDigits}` : '';
      if ((cleanId && roomId.includes(cleanId)) || (phoneWaId && roomId.includes(phoneWaId))) {
        ws.send(payload);
      }
    }
  }
}

function getOrCreateRoom(roomId: string, name?: string): RoomInternal {
  let room = rooms.get(roomId);
  if (!room) {
    const cleanDefaultName =
      roomId === 'lobby'
        ? 'REDTEXT'
        : roomId.startsWith('dm-')
        ? name || 'Direct Chat'
        : roomId.startsWith('grp-')
        ? name || roomId.replace(/^grp-/, '').replace(/-[a-z0-9]{4,}$/i, '').replace(/[-_]+/g, ' ') || 'Group'
        : name || roomId;

    room = {
      roomId,
      name: cleanDefaultName,
      messages: [],
      statuses: [],
      users: new Map<string, User>(),
      activeCall: null,
      typingUsers: new Set<string>(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

getOrCreateRoom('lobby', 'REDTEXT');

function broadcastToRoom(roomId: string, message: any, excludeWs?: WebSocket) {
  const json = JSON.stringify(message);
  for (const [ws, client] of clients.entries()) {
    if (client.roomId === roomId && ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(json);
    }
  }
}

function sendToUserInRoom(userId: string, roomId: string, message: any) {
  const json = JSON.stringify(message);
  let delivered = false;
  for (const [ws, client] of clients.entries()) {
    if (client.userId === userId && client.roomId === roomId && ws.readyState === WebSocket.OPEN) {
      ws.send(json);
      delivered = true;
    }
  }
  return delivered;
}

function sendToUserForCall(userId: string, roomId: string, message: any) {
  if (sendToUserInRoom(userId, roomId, message)) {
    return true;
  }
  const room = rooms.get(roomId);
  const isCallParticipant = Boolean(room?.activeCall?.participants.includes(userId));
  if (!isCallParticipant && !room?.users.has(userId)) {
    return false;
  }
  const json = JSON.stringify(message);
  let delivered = false;
  for (const [ws, client] of clients.entries()) {
    if (client.userId === userId && ws.readyState === WebSocket.OPEN) {
      ws.send(json);
      delivered = true;
    }
  }
  return delivered;
}

function purgeExpiredMessages(room: RoomInternal) {
  const now = Date.now();
  if (room.messages.some((m) => m.expiresAt && m.expiresAt <= now)) {
    room.messages = room.messages.filter((m) => !m.expiresAt || m.expiresAt > now);
  }
  if (room.statuses.some((s) => s.expiresAt <= now)) {
    room.statuses = room.statuses.filter((s) => s.expiresAt > now);
  }
}

function canUserSeeStatus(viewerId: string, status: StatusUpdate): boolean {
  if (viewerId === status.userId) return true;
  if (status.privacyMode === 'contacts_except') {
    return !(status.excludedUserIds || []).includes(viewerId);
  }
  if (status.privacyMode === 'only_share_with') {
    return (status.includedUserIds || []).includes(viewerId);
  }
  return true;
}

// Setup WebSocket server
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 20 * 1024 * 1024 });

wss.on('connection', (ws: WebSocket) => {
  const clientData: ConnectedClient = {
    ws,
    userId: `user_${crypto.randomBytes(6).toString('hex')}`,
    isAlive: true,
    rateWindowStart: Date.now(),
    rateCount: 0,
  };
  clients.set(ws, clientData);

  ws.on('pong', () => {
    clientData.isAlive = true;
  });

  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - clientData.rateWindowStart > 10000) {
      clientData.rateWindowStart = now;
      clientData.rateCount = 0;
    }
    clientData.rateCount += 1;
    if (clientData.rateCount > 60) {
      ws.send(JSON.stringify({ type: 'error', message: 'Rate limit exceeded. Slow down briefly.' }));
      return;
    }

    try {
      const data = JSON.parse(raw.toString());
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
        ws.send(JSON.stringify({ type: 'error', message: 'Malformed message payload' }));
        return;
      }
      handleClientMessage(ws, clientData, data);
    } catch (err) {
      console.error('Error handling WS message:', err);
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid message payload' }));
    }
  });

  ws.on('close', () => {
    handleClientDisconnect(ws, clientData);
    clients.delete(ws);
  });

  ws.on('error', (err) => {
    console.error('WS client error:', err);
  });
});

function handleClientMessage(ws: WebSocket, client: ConnectedClient, data: any) {
  const { type } = data;

  switch (type) {
    case 'ping': {
      client.isAlive = true;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
      }
      break;
    }

    case 'join': {
      const { roomId, user } = data;
      const cleanRoomId =
        (typeof roomId === 'string' ? roomId : 'lobby')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '')
          .slice(0, 80) || 'lobby';

      // Adopt stable clientId if supplied by the browser so DM room IDs stay deterministic
      if (
        typeof user?.clientId === 'string' &&
        /^[a-zA-Z0-9_-]{6,48}$/.test(user.clientId) &&
        (!client.roomId || client.userId !== user.clientId)
      ) {
        if (client.roomId) {
          leaveCurrentRoom(ws, client);
        }
        client.userId = user.clientId;
      }

      // Leave old room if switching
      if (client.roomId && client.roomId !== cleanRoomId) {
        leaveCurrentRoom(ws, client);
      }

      const room = getOrCreateRoom(cleanRoomId);
      purgeExpiredMessages(room);
      client.roomId = cleanRoomId;

      const safeAvatarUrl =
        typeof user?.avatarUrl === 'string' &&
        user.avatarUrl.startsWith('data:image/') &&
        user.avatarUrl.length < 250000
          ? user.avatarUrl
          : undefined;

      const allowedDevices = new Set<DeviceType>(['android', 'windows', 'mobile', 'desktop', 'web']);
      const safeDevice: DeviceType = allowedDevices.has(user?.deviceType) ? user.deviceType : 'web';
      const safeColor =
        typeof user?.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(user.avatarColor)
          ? user.avatarColor
          : '#00a884';

      const now = Date.now();
      const newUser: User = {
        id: client.userId,
        name: (typeof user?.name === 'string' ? user.name : `User_${client.userId.slice(-4)}`)
          .trim()
          .slice(0, 32) || `User_${client.userId.slice(-4)}`,
        phone: typeof user?.phone === 'string' && user.phone.trim() ? user.phone.trim().slice(0, 24) : undefined,
        about: typeof user?.about === 'string' && user.about.trim() ? user.about.trim().slice(0, 120) : undefined,
        avatarColor: safeColor,
        avatarUrl: safeAvatarUrl,
        deviceType: safeDevice,
        joinedAt: now,
        isMuted: false,
        isDeafened: false,
        isInCall: false,
        isSpeaking: false,
        isOnline: true,
        lastActive: now,
      };
      client.user = newUser;
      room.users.set(client.userId, newUser);
      appUsersDirectory.set(client.userId, { ...newUser, lastActive: now });

      // Mark existing messages as delivered to this joining user
      const newlyDeliveredMsgIds: string[] = [];
      for (const msg of room.messages) {
        if (msg.userId !== client.userId && msg.type !== 'system') {
          if (!msg.deliveredTo) msg.deliveredTo = [];
          if (!msg.deliveredTo.includes(client.userId)) {
            msg.deliveredTo.push(client.userId);
            if (msg.status === 'sent' || !msg.status) {
              msg.status = 'delivered';
            }
            newlyDeliveredMsgIds.push(msg.id);
          }
        }
      }

      // Send initial room snapshot + full live app directory to joining user
      const roomSnapshot: RoomState = {
        roomId: room.roomId,
        roomName: room.name,
        users: Array.from(room.users.values()),
        messages: room.messages.slice(-100),
        statuses: room.statuses.filter((s) => canUserSeeStatus(client.userId, s)),
        activeCall: room.activeCall,
      };

      ws.send(
        JSON.stringify({
          type: 'welcome',
          userId: client.userId,
          room: roomSnapshot,
          directoryUsers: getDirectorySnapshot(),
        })
      );

      // Notify others in the room & broadcast updated app directory to all connected users
      broadcastToRoom(cleanRoomId, { type: 'user_joined', user: newUser }, ws);
      broadcastDirectoryUpdate();

      if (newlyDeliveredMsgIds.length > 0) {
        broadcastToRoom(cleanRoomId, {
          type: 'messages_delivered',
          roomId: cleanRoomId,
          messageIds: newlyDeliveredMsgIds,
          deliveredToUserId: client.userId,
        });
      }
      break;
    }

    case 'chat_message': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;

      const otherUserIds = Array.from(room.users.keys()).filter((id) => id !== client.userId);
      const initialDelivered = [...otherUserIds];
      const initialStatus: MessageStatus = otherUserIds.length > 0 ? 'delivered' : 'sent';

      const msgPayload = data.message;
      if (!msgPayload || typeof msgPayload.content !== 'string') return;

      const allowedMsgTypes = new Set(['text', 'voice', 'image', 'video']);
      const safeType = allowedMsgTypes.has(msgPayload.type) ? msgPayload.type : 'text';
      let safeContent = msgPayload.content;

      if (safeType === 'text') {
        safeContent = safeContent.slice(0, 6000);
        if (!safeContent.trim()) return;
      } else {
        // Media attachments must use safe image/audio/video data URIs
        const isSafeDataUri = /^data:(image|audio|video)\/[a-zA-Z0-9.+-]+(;[^,]*)?,/.test(safeContent);
        if (!isSafeDataUri || safeContent.length > 18 * 1024 * 1024) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid or oversized media payload.' }));
          return;
        }
      }

      const now = Date.now();
      const safeExpiresAt =
        typeof msgPayload.expiresAt === 'number' &&
        msgPayload.expiresAt > now &&
        msgPayload.expiresAt <= now + 7 * 24 * 60 * 60 * 1000
          ? msgPayload.expiresAt
          : undefined;

      const newMsg: ChatMessage = {
        id: `msg-${now}-${crypto.randomBytes(3).toString('hex')}`,
        roomId: client.roomId,
        userId: client.user.id,
        userName: client.user.name,
        userAvatarColor: client.user.avatarColor,
        userAvatarUrl: client.user.avatarUrl,
        deviceType: client.user.deviceType,
        type: safeType,
        content: safeContent,
        voiceDuration: typeof msgPayload.voiceDuration === 'number' ? msgPayload.voiceDuration : undefined,
        replyTo: msgPayload.replyTo,
        pinned: false,
        timestamp: now,
        expiresAt: safeExpiresAt,
        reactions: {},
        status: initialStatus,
        deliveredTo: initialDelivered,
        seenBy: [
          {
            userId: client.user.id,
            userName: client.user.name,
            seenAt: now,
          },
        ],
      };

      room.messages.push(newMsg);
      if (room.messages.length > 200) {
        room.messages.shift();
      }

      // Broadcast message to everyone in the room including sender
      broadcastToRoom(client.roomId, { type: 'chat_message', message: newMsg });
      notifyDirectMessageRecipients(client.roomId, newMsg, client.user.id);

      // Trigger AI reply if requested via @ai
      if (newMsg.type === 'text' && newMsg.content.trim().startsWith('@ai')) {
        const aiPrompt = newMsg.content.replace(/^@ai\s*/i, '').trim();
        triggerAiResponse(client.roomId, aiPrompt, newMsg.id, newMsg.userName);
      }

      // Clear typing indicator for this user
      if (room.typingUsers.has(client.user.name)) {
        room.typingUsers.delete(client.user.name);
        broadcastToRoom(client.roomId, {
          type: 'typing_users',
          users: Array.from(room.typingUsers),
        });
      }
      break;
    }

    case 'quick_reply': {
      if (!client.user) return;
      const rawTargetRoom = typeof data.roomId === 'string' && data.roomId.trim()
        ? data.roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
        : client.roomId || 'lobby';
      const targetRoomId = rawTargetRoom || 'lobby';
      const safeText = typeof data.text === 'string' ? data.text.trim().slice(0, 1000) : '';
      if (!safeText) return;

      const targetRoom = getOrCreateRoom(targetRoomId);
      const otherUserIds = Array.from(targetRoom.users.keys()).filter((id) => id !== client.userId);
      const initialDelivered = [...otherUserIds];
      const initialStatus: MessageStatus = otherUserIds.length > 0 ? 'delivered' : 'sent';
      const now = Date.now();

      const newMsg: ChatMessage = {
        id: `msg-${now}-${crypto.randomBytes(3).toString('hex')}`,
        roomId: targetRoomId,
        userId: client.user.id,
        userName: client.user.name,
        userAvatarColor: client.user.avatarColor,
        userAvatarUrl: client.user.avatarUrl,
        deviceType: client.user.deviceType,
        type: 'text',
        content: safeText,
        replyTo: data.replyTo && typeof data.replyTo === 'object' ? data.replyTo : undefined,
        pinned: false,
        timestamp: now,
        reactions: {},
        status: initialStatus,
        deliveredTo: initialDelivered,
        seenBy: [
          {
            userId: client.user.id,
            userName: client.user.name,
            seenAt: now,
          },
        ],
      };

      targetRoom.messages.push(newMsg);
      if (targetRoom.messages.length > 200) {
        targetRoom.messages.shift();
      }

      broadcastToRoom(targetRoomId, { type: 'chat_message', message: newMsg });
      notifyDirectMessageRecipients(targetRoomId, newMsg, client.user.id);

      if (client.roomId !== targetRoomId && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'quick_reply_sent', roomId: targetRoomId, message: newMsg }));
      }
      break;
    }

    case 'pin_message': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room) return;

      const { messageId, pinned } = data;
      const msg = room.messages.find((m) => m.id === messageId);
      if (msg) {
        msg.pinned = !!pinned;
        broadcastToRoom(client.roomId, {
          type: 'message_pinned',
          roomId: client.roomId,
          messageId,
          pinned: msg.pinned,
        });
      }
      break;
    }

    case 'mark_seen': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;

      const messageIds: string[] = Array.isArray(data.messageIds) ? data.messageIds : [];
      if (messageIds.length === 0) return;

      const seenAt = Date.now();
      const seenReceipt: SeenReceipt = {
        userId: client.user.id,
        userName: client.user.name,
        seenAt,
      };

      const updatedIds: string[] = [];

      for (const msgId of messageIds) {
        const msg = room.messages.find((m) => m.id === msgId);
        if (!msg) continue;
        if (!msg.seenBy) msg.seenBy = [];

        // Check if this user already marked seen
        const alreadySeen = msg.seenBy.some((s) => s.userId === client.user!.id);
        if (!alreadySeen && msg.userId !== client.user.id) {
          msg.seenBy.push(seenReceipt);
          msg.status = 'seen';
          if (!msg.deliveredTo) msg.deliveredTo = [];
          if (!msg.deliveredTo.includes(client.user.id)) {
            msg.deliveredTo.push(client.user.id);
          }
          updatedIds.push(msgId);
        }
      }

      if (updatedIds.length > 0) {
        broadcastToRoom(client.roomId, {
          type: 'messages_seen',
          roomId: client.roomId,
          messageIds: updatedIds,
          seenReceipt,
        });
      }
      break;
    }

    case 'reaction': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;

      const { messageId, emoji } = data;
      const msg = room.messages.find((m) => m.id === messageId);
      if (!msg) return;

      if (!msg.reactions) msg.reactions = {};
      const currentUsers = msg.reactions[emoji] || [];

      if (currentUsers.includes(client.user.name)) {
        msg.reactions[emoji] = currentUsers.filter((u) => u !== client.user!.name);
        if (msg.reactions[emoji].length === 0) {
          delete msg.reactions[emoji];
        }
      } else {
        msg.reactions[emoji] = [...currentUsers, client.user.name];
      }

      broadcastToRoom(client.roomId, {
        type: 'reaction_updated',
        messageId,
        reactions: msg.reactions,
      });
      break;
    }

    case 'typing': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;

      if (data.isTyping) {
        room.typingUsers.add(client.user.name);
      } else {
        room.typingUsers.delete(client.user.name);
      }

      broadcastToRoom(
        client.roomId,
        {
          type: 'typing_users',
          users: Array.from(room.typingUsers).filter((u) => u !== client.user?.name),
        },
        ws
      );
      break;
    }

    case 'voice_status': {
      if (!client.roomId || !client.user) return;
      client.user.isMuted = !!data.isMuted;
      client.user.isDeafened = !!data.isDeafened;
      client.user.isSpeaking = !!data.isSpeaking;

      broadcastToRoom(client.roomId, {
        type: 'voice_status_update',
        userId: client.user.id,
        isMuted: client.user.isMuted,
        isDeafened: client.user.isDeafened,
        isSpeaking: client.user.isSpeaking,
      });
      break;
    }

    case 'video_status': {
      if (!client.roomId || !client.user) return;
      client.user.isVideoEnabled = !!data.isVideoEnabled;

      broadcastToRoom(client.roomId, {
        type: 'video_status_update',
        userId: client.user.id,
        isVideoEnabled: client.user.isVideoEnabled,
      });
      break;
    }

    // WebRTC Calling Signaling (Audio & Video)
    case 'call_start': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;

      const requestedType = data.callType === 'video' ? 'video' : 'audio';
      const isFreshCall = !room.activeCall;

      if (!room.activeCall) {
        room.activeCall = {
          callId: `call-${Date.now()}`,
          roomId: client.roomId,
          callerId: client.user.id,
          callerName: client.user.name,
          callType: requestedType,
          startedAt: Date.now(),
          participants: [client.user.id],
        };
      } else {
        if (!room.activeCall.participants.includes(client.user.id)) {
          room.activeCall.participants.push(client.user.id);
        }
      }

      client.user.isInCall = true;
      client.user.isVideoEnabled = requestedType === 'video';

      // Broadcast call started inside the room
      broadcastToRoom(client.roomId, {
        type: 'call_started',
        call: room.activeCall,
      });

      // Alert DM recipient even if they are currently viewing Home/Chats or another room
      notifyDirectCallRecipients(
        client.roomId,
        {
          type: 'direct_call_alert',
          roomId: client.roomId,
          roomName: room.name,
          call: room.activeCall,
        },
        client.user.id
      );

      if (!isFreshCall) {
        broadcastToRoom(client.roomId, {
          type: 'call_user_joined',
          userId: client.user.id,
          user: client.user,
        });
      } else {
        const sysMsg: ChatMessage = {
          id: `sys-${Date.now()}`,
          roomId: client.roomId,
          userId: 'system',
          userName: 'REDTEXT',
          userAvatarColor: '#00a884',
          deviceType: 'web',
          type: 'system',
          content:
            requestedType === 'video'
              ? `📹 ${client.user.name} started a video call.`
              : `📞 ${client.user.name} started a voice call.`,
          timestamp: Date.now(),
        };
        room.messages.push(sysMsg);
        broadcastToRoom(client.roomId, { type: 'chat_message', message: sysMsg });
      }
      break;
    }

    case 'call_join': {
      const targetRoomId =
        typeof data.roomId === 'string' && data.roomId.trim()
          ? data.roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
          : client.roomId;
      if (!targetRoomId || !client.user) return;
      const room = rooms.get(targetRoomId);
      if (!room || !room.activeCall) return;

      if (!room.activeCall.participants.includes(client.user.id)) {
        room.activeCall.participants.push(client.user.id);
      }
      client.user.isInCall = true;
      client.user.isVideoEnabled = !!data.isVideoEnabled;

      const joinedPayload = {
        type: 'call_user_joined',
        roomId: targetRoomId,
        userId: client.user.id,
        user: client.user,
      };

      // Broadcast that this user joined the call so existing participants create SDP offers
      broadcastToRoom(targetRoomId, joinedPayload);

      // Ensure any call participant momentarily in another view still receives the join signal
      for (const participantId of room.activeCall.participants) {
        if (participantId !== client.user.id) {
          sendToUserForCall(participantId, targetRoomId, joinedPayload);
        }
      }
      break;
    }

    case 'call_decline': {
      const targetRoomId =
        typeof data.roomId === 'string' && data.roomId.trim()
          ? data.roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
          : client.roomId;
      if (!targetRoomId || !client.user) return;
      const room = rooms.get(targetRoomId);
      if (!room || !room.activeCall) return;

      const callId = room.activeCall.callId;
      broadcastToRoom(targetRoomId, {
        type: 'call_declined',
        roomId: targetRoomId,
        userId: client.user.id,
        userName: client.user.name,
      });

      // In a 1-on-1 DM call where nobody else has joined yet, declining ends the ring cleanly
      if (targetRoomId.startsWith('dm-') && room.activeCall.participants.length <= 1) {
        room.activeCall = null;
        for (const u of room.users.values()) {
          u.isInCall = false;
          u.isVideoEnabled = false;
        }
        broadcastToRoom(targetRoomId, {
          type: 'call_ended',
          roomId: targetRoomId,
        });
        notifyDirectCallRecipients(
          targetRoomId,
          { type: 'direct_call_ended', roomId: targetRoomId, callId },
          client.user.id
        );
      }
      break;
    }

    case 'call_leave': {
      leaveCall(client);
      break;
    }

    case 'call_offer': {
      const targetRoomId =
        typeof data.roomId === 'string' && data.roomId.trim()
          ? data.roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
          : client.roomId;
      if (data.targetUserId && targetRoomId) {
        sendToUserForCall(data.targetUserId, targetRoomId, {
          type: 'call_offer',
          roomId: targetRoomId,
          fromUserId: client.userId,
          sdp: data.sdp,
        });
      }
      break;
    }

    case 'call_answer': {
      const targetRoomId =
        typeof data.roomId === 'string' && data.roomId.trim()
          ? data.roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
          : client.roomId;
      if (data.targetUserId && targetRoomId) {
        sendToUserForCall(data.targetUserId, targetRoomId, {
          type: 'call_answer',
          roomId: targetRoomId,
          fromUserId: client.userId,
          sdp: data.sdp,
        });
      }
      break;
    }

    case 'call_ice': {
      const targetRoomId =
        typeof data.roomId === 'string' && data.roomId.trim()
          ? data.roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
          : client.roomId;
      if (data.targetUserId && targetRoomId) {
        sendToUserForCall(data.targetUserId, targetRoomId, {
          type: 'call_ice',
          roomId: targetRoomId,
          fromUserId: client.userId,
          candidate: data.candidate,
        });
      }
      break;
    }

    case 'post_status': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      purgeExpiredMessages(room);

      const stPayload = data.status;
      if (!stPayload || typeof stPayload.content !== 'string') return;

      const mediaType = stPayload.mediaType === 'image' ? 'image' : 'text';
      let content = stPayload.content;

      if (mediaType === 'text') {
        content = content.trim().slice(0, 700);
        if (!content) return;
      } else {
        const isSafeImg = /^data:image\/[a-zA-Z0-9.+-]+(;[^,]*)?,/.test(content);
        if (!isSafeImg || content.length > 8 * 1024 * 1024) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid or oversized status image.' }));
          return;
        }
      }

      const allowedPrivacyModes = new Set<StatusPrivacyMode>([
        'contacts',
        'contacts_except',
        'only_share_with',
      ]);
      const privacyMode: StatusPrivacyMode = allowedPrivacyModes.has(stPayload.privacyMode)
        ? stPayload.privacyMode
        : 'contacts';
      const excludedUserIds = Array.isArray(stPayload.excludedUserIds)
        ? stPayload.excludedUserIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 100)
        : [];
      const includedUserIds = Array.isArray(stPayload.includedUserIds)
        ? stPayload.includedUserIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 100)
        : [];

      const now = Date.now();
      const newStatus: StatusUpdate = {
        id: `st-${now}-${crypto.randomBytes(3).toString('hex')}`,
        userId: client.user.id,
        userName: client.user.name,
        userAvatarColor: client.user.avatarColor,
        userAvatarUrl: client.user.avatarUrl,
        mediaType,
        content,
        caption: typeof stPayload.caption === 'string' ? stPayload.caption.trim().slice(0, 200) : undefined,
        backgroundColor:
          typeof stPayload.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(stPayload.backgroundColor)
            ? stPayload.backgroundColor
            : '#005c4b',
        privacyMode,
        excludedUserIds,
        includedUserIds,
        createdAt: now,
        expiresAt: now + 24 * 60 * 60 * 1000,
        viewedBy: [client.user.id],
        reactions: [],
      };

      room.statuses.push(newStatus);
      if (room.statuses.length > 60) {
        room.statuses.shift();
      }

      const postedJson = JSON.stringify({ type: 'status_posted', status: newStatus });
      for (const [peerWs, peerClient] of clients.entries()) {
        if (
          peerClient.roomId === client.roomId &&
          peerWs.readyState === WebSocket.OPEN &&
          canUserSeeStatus(peerClient.userId, newStatus)
        ) {
          peerWs.send(postedJson);
        }
      }
      break;
    }

    case 'delete_status': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const target = room.statuses.find((s) => s.id === data.statusId);
      if (target && target.userId === client.userId) {
        room.statuses = room.statuses.filter((s) => s.id !== data.statusId);
        broadcastToRoom(client.roomId, { type: 'status_deleted', statusId: data.statusId });
      }
      break;
    }

    case 'view_status': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const target = room.statuses.find((s) => s.id === data.statusId);
      if (target && canUserSeeStatus(client.userId, target)) {
        if (!target.viewedBy) target.viewedBy = [];
        if (!target.viewedBy.includes(client.userId)) {
          target.viewedBy.push(client.userId);
          broadcastToRoom(client.roomId, {
            type: 'status_viewed',
            statusId: data.statusId,
            viewerId: client.userId,
          });
        }
        // Also support optional quick emoji reaction sent alongside view_status
        if (typeof data.emoji === 'string' && data.emoji.trim()) {
          const cleanEmoji = data.emoji.trim().slice(0, 12);
          if (!target.reactions) target.reactions = [];
          const existingIdx = target.reactions.findIndex(
            (r) => r.userId === client.userId && r.emoji === cleanEmoji
          );
          if (existingIdx >= 0) {
            target.reactions.splice(existingIdx, 1);
          } else {
            target.reactions = target.reactions.filter((r) => r.userId !== client.userId);
            const reaction: StatusReaction = {
              userId: client.userId,
              userName: client.user.name,
              emoji: cleanEmoji,
              reactedAt: Date.now(),
            };
            target.reactions.push(reaction);
          }
          const reactedJson = JSON.stringify({
            type: 'status_reacted',
            statusId: data.statusId,
            reactions: target.reactions,
          });
          for (const [peerWs, peerClient] of clients.entries()) {
            if (
              peerClient.roomId === client.roomId &&
              peerWs.readyState === WebSocket.OPEN &&
              canUserSeeStatus(peerClient.userId, target)
            ) {
              peerWs.send(reactedJson);
            }
          }
        }
      }
      break;
    }

    case 'react_status': {
      if (!client.roomId || !client.user) return;
      const room = rooms.get(client.roomId);
      if (!room) return;
      const target = room.statuses.find((s) => s.id === data.statusId);
      if (!target || !canUserSeeStatus(client.userId, target)) return;

      const cleanEmoji = typeof data.emoji === 'string' ? data.emoji.trim().slice(0, 12) : '';
      if (!cleanEmoji) return;

      if (!target.viewedBy) target.viewedBy = [];
      if (!target.viewedBy.includes(client.userId)) {
        target.viewedBy.push(client.userId);
        broadcastToRoom(client.roomId, {
          type: 'status_viewed',
          statusId: data.statusId,
          viewerId: client.userId,
        });
      }

      if (!target.reactions) target.reactions = [];
      const existingIdx = target.reactions.findIndex(
        (r) => r.userId === client.userId && r.emoji === cleanEmoji
      );
      if (existingIdx >= 0) {
        target.reactions.splice(existingIdx, 1);
      } else {
        target.reactions = target.reactions.filter((r) => r.userId !== client.userId);
        target.reactions.push({
          userId: client.userId,
          userName: client.user.name,
          emoji: cleanEmoji,
          reactedAt: Date.now(),
        });
      }

      const reactedJson = JSON.stringify({
        type: 'status_reacted',
        statusId: data.statusId,
        reactions: target.reactions,
      });
      for (const [peerWs, peerClient] of clients.entries()) {
        if (
          peerClient.roomId === client.roomId &&
          peerWs.readyState === WebSocket.OPEN &&
          canUserSeeStatus(peerClient.userId, target)
        ) {
          peerWs.send(reactedJson);
        }
      }
      break;
    }
  }
}

function leaveCall(client: ConnectedClient) {
  if (!client.roomId || !client.user) return;
  const room = rooms.get(client.roomId);
  if (!room || !room.activeCall) return;

  const endedType = room.activeCall.callType || 'audio';
  const endedCallId = room.activeCall.callId;
  client.user.isInCall = false;
  client.user.isVideoEnabled = false;
  room.activeCall.participants = room.activeCall.participants.filter((id) => id !== client.userId);

  broadcastToRoom(client.roomId, {
    type: 'call_user_left',
    userId: client.userId,
  });

  if (room.activeCall.participants.length === 0) {
    room.activeCall = null;
    broadcastToRoom(client.roomId, {
      type: 'call_ended',
      roomId: client.roomId,
    });
    notifyDirectCallRecipients(
      client.roomId,
      { type: 'direct_call_ended', roomId: client.roomId, callId: endedCallId },
      client.userId
    );

    const sysMsg: ChatMessage = {
      id: `sys-${Date.now()}`,
      roomId: client.roomId,
      userId: 'system',
      userName: 'REDTEXT',
      userAvatarColor: '#6b7280',
      deviceType: 'web',
      type: 'system',
      content: endedType === 'video' ? `📹 Video call ended.` : `📴 Voice call ended.`,
      timestamp: Date.now(),
    };
    room.messages.push(sysMsg);
    broadcastToRoom(client.roomId, { type: 'chat_message', message: sysMsg });
  }
}

function leaveCurrentRoom(ws: WebSocket, client: ConnectedClient) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (room && client.user) {
    if (client.user.isInCall) {
      leaveCall(client);
    }
    room.users.delete(client.userId);
    room.typingUsers.delete(client.user.name);

    broadcastToRoom(client.roomId, {
      type: 'user_left',
      userId: client.userId,
      userName: client.user.name,
    });
  }
  client.roomId = undefined;
}

function handleClientDisconnect(ws: WebSocket, client: ConnectedClient) {
  const existing = appUsersDirectory.get(client.userId);
  if (existing) {
    existing.lastActive = Date.now();
    existing.isOnline = false;
  }
  leaveCurrentRoom(ws, client);
  broadcastDirectoryUpdate();
}

// Ping interval to keep connections alive and clean stales
const heartbeatInterval = setInterval(() => {
  for (const [ws, client] of clients.entries()) {
    if (!client.isAlive) {
      ws.terminate();
      clients.delete(ws);
      continue;
    }
    client.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on('close', () => {
  clearInterval(heartbeatInterval);
});

// REST API for room details & system health
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'REDTEXT',
    organisation: 'SAS',
    uptimeSeconds: Math.floor(process.uptime()),
    connections: clients.size,
    roomsCount: rooms.size,
    timestamp: Date.now(),
  });
});

app.get('/api/rooms', (req, res) => {
  const roomList = Array.from(rooms.values())
    .filter((r) => r.roomId !== 'lobby')
    .map((r) => ({
      id: r.roomId,
      name: r.name,
      activeUsers: r.users.size,
      hasActiveCall: !!r.activeCall,
      callParticipants: r.activeCall ? r.activeCall.participants.length : 0,
    }));
  res.json({ rooms: roomList });
});

app.get('/api/users', (_req, res) => {
  res.json({ users: getDirectorySnapshot() });
});

// In-memory OTP storage for WhatsApp-style phone authentication (with brute-force protection)
interface OtpSession {
  phone: string;
  code: string;
  createdAt: number;
  expiresAt: number;
  attempts: number;
}
const otpSessions = new Map<string, OtpSession>();

interface RegisteredUserProfile {
  phone: string;
  name: string;
  about: string;
  avatarColor: string;
  deviceType: DeviceType;
  lastActive: number;
}

const registeredProfiles = new Map<string, RegisteredUserProfile>();

async function dispatchOtpViaThirdPartyOrHost(
  phone: string,
  digits: string,
  code: string,
  purpose: 'login' | 'contact'
): Promise<'twilio' | 'webhook' | 'host'> {
  const e164Phone = `+${digits}`;
  const smsBody = `REDTEXT: Your verification code is ${code}. Valid for 10 minutes.`;

  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
  const twilioMessagingSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();

  if (twilioSid && twilioToken && (twilioFrom || twilioMessagingSid)) {
    const params = new URLSearchParams();
    params.set('To', e164Phone);
    params.set('Body', smsBody);
    if (twilioMessagingSid) {
      params.set('MessagingServiceSid', twilioMessagingSid);
    } else if (twilioFrom) {
      params.set('From', twilioFrom);
    }

    const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    const twilioRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      }
    );

    if (!twilioRes.ok) {
      const errText = await twilioRes.text().catch(() => 'Twilio error');
      console.error(`[REDTEXT SMS] Twilio delivery failed for ${e164Phone}:`, errText);
      throw new Error('Failed to deliver SMS OTP via 3rd-party SMS provider.');
    }

    return 'twilio';
  }

  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    const apiKey = process.env.SMS_WEBHOOK_API_KEY?.trim();
    const webhookRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        to: e164Phone,
        phone,
        code,
        purpose,
        app: 'REDTEXT',
        message: smsBody,
      }),
    });

    if (!webhookRes.ok) {
      const errText = await webhookRes.text().catch(() => 'Webhook error');
      console.error(`[REDTEXT SMS] Webhook delivery failed for ${e164Phone}:`, errText);
      throw new Error('Failed to deliver SMS OTP via 3rd-party SMS gateway.');
    }

    return 'webhook';
  }

  // Host-only server log fallback (never exposed to browser client)
  console.info(`[REDTEXT HOST OTP] (${purpose}) To: ${e164Phone} (${phone}) | Code: ${code}`);
  return 'host';
}

// Send Phone Verification OTP (host / 3rd-party SMS only — never returned to browser)
app.post('/api/auth/send-otp', async (req, res) => {
  const { phone } = req.body;
  if (!phone || typeof phone !== 'string' || phone.trim().length < 5) {
    return res.status(400).json({ error: 'Valid international phone number is required' });
  }

  const cleanPhone = phone.trim().slice(0, 24);
  const digits = cleanPhone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return res.status(400).json({ error: 'Phone number must be between 7 and 15 digits' });
  }

  const existingSession = otpSessions.get(digits);
  if (existingSession && Date.now() - existingSession.createdAt < 3000) {
    return res.status(429).json({ error: 'Please wait a moment before requesting another code.' });
  }

  // Cryptographically random 6-digit OTP code stored strictly on host server
  const code = crypto.randomInt(100000, 1000000).toString();
  const session: OtpSession = {
    phone: cleanPhone,
    code,
    createdAt: Date.now(),
    expiresAt: Date.now() + 10 * 60 * 1000,
    attempts: 0,
  };
  otpSessions.set(digits, session);

  let delivery: 'twilio' | 'webhook' | 'host' = 'host';
  try {
    delivery = await dispatchOtpViaThirdPartyOrHost(cleanPhone, digits, code, 'login');
  } catch (err: any) {
    otpSessions.delete(digits);
    return res.status(502).json({
      error: err?.message || 'Unable to dispatch verification SMS right now.',
    });
  }

  const existingProfile = registeredProfiles.get(digits) || registeredProfiles.get(`+${digits}`);

  res.json({
    success: true,
    delivery,
    message: `Verification code sent to ${cleanPhone} via SMS`,
    phone: cleanPhone,
    existingUser: existingProfile
      ? {
          name: existingProfile.name,
          about: existingProfile.about,
          avatarColor: existingProfile.avatarColor,
          deviceType: existingProfile.deviceType,
        }
      : null,
  });
});

// Verify Phone OTP & Complete Profile (strict verification + attempt lock)
app.post('/api/auth/verify-otp', (req, res) => {
  const { phone, code, name, about, avatarColor, deviceType } = req.body;
  if (!phone || !code || typeof phone !== 'string' || typeof code !== 'string') {
    return res.status(400).json({ error: 'Phone number and verification code are required' });
  }

  const cleanPhone = phone.trim().slice(0, 24);
  const digits = cleanPhone.replace(/\D/g, '');
  const trimmedCode = code.trim();
  const session = otpSessions.get(digits);

  if (!session) {
    return res.status(400).json({ error: 'No active verification session. Request a new code.' });
  }

  if (Date.now() > session.expiresAt) {
    otpSessions.delete(digits);
    return res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
  }

  if (session.attempts >= 5) {
    otpSessions.delete(digits);
    return res.status(429).json({ error: 'Too many failed attempts. Please request a new code.' });
  }

  if (session.code !== trimmedCode) {
    session.attempts += 1;
    const remaining = Math.max(0, 5 - session.attempts);
    return res.status(400).json({
      error:
        remaining > 0
          ? `Invalid verification code (${remaining} attempts remaining)`
          : 'Too many failed attempts. Request a new code.',
    });
  }

  let profile = registeredProfiles.get(digits) || registeredProfiles.get(`+${digits}`);
  if (!profile) {
    profile = {
      phone: cleanPhone,
      name: (typeof name === 'string' && name.trim() ? name : `User_${digits.slice(-4)}`).trim().slice(0, 32),
      about: (typeof about === 'string' && about.trim() ? about : 'Hey there! I am using REDTEXT.').trim().slice(0, 120),
      avatarColor: typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor) ? avatarColor : '#00a884',
      deviceType: deviceType || 'web',
      lastActive: Date.now(),
    };
    registeredProfiles.set(digits, profile);
  } else {
    if (typeof name === 'string' && name.trim()) profile.name = name.trim().slice(0, 32);
    if (typeof about === 'string' && about.trim()) profile.about = about.trim().slice(0, 120);
    if (typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor)) profile.avatarColor = avatarColor;
    if (deviceType) profile.deviceType = deviceType;
    profile.lastActive = Date.now();
  }

  const reqClientId =
    typeof req.body.clientId === 'string' && /^[a-zA-Z0-9_-]{6,48}$/.test(req.body.clientId)
      ? req.body.clientId
      : `wa_${digits}`;
  appUsersDirectory.set(reqClientId, {
    id: reqClientId,
    name: profile.name,
    about: profile.about,
    avatarColor: profile.avatarColor,
    deviceType: profile.deviceType,
    joinedAt: profile.lastActive,
    isOnline: getOnlineUserIds().has(reqClientId),
    lastActive: profile.lastActive,
  });
  broadcastDirectoryUpdate();

  const reqEmail =
    typeof req.body.email === 'string' && req.body.email.trim()
      ? req.body.email.trim().toLowerCase().slice(0, 160)
      : '';
  if (reqEmail) {
    const existingSocial = socialAccounts.get(reqEmail);
    socialAccounts.set(reqEmail, {
      email: reqEmail,
      phone: cleanPhone,
      name: profile.name,
      about: profile.about,
      avatarColor: profile.avatarColor,
      deviceType: profile.deviceType,
      authMethod: existingSocial?.authMethod || 'phone',
      lastActive: Date.now(),
    });
  }

  // Clear OTP session once verified
  otpSessions.delete(digits);

  res.json({
    success: true,
    user: profile,
    clientId: reqClientId,
    token: crypto.randomBytes(24).toString('hex'),
  });
});

// Dedicated OTP sessions for verifying added contacts without mutating active auth session
const contactOtpSessions = new Map<string, OtpSession>();

function findRegisteredOrDirectoryUserByDigits(digits: string) {
  const registered = registeredProfiles.get(digits) || registeredProfiles.get(`+${digits}`);
  const dirEntry = appUsersDirectory.get(`wa_${digits}`);
  if (!registered && !dirEntry) return null;
  return {
    id: dirEntry?.id || `wa_${digits}`,
    name: dirEntry?.name || registered?.name || '',
    about: dirEntry?.about || registered?.about || 'Hey there! I am using REDTEXT.',
    avatarColor: dirEntry?.avatarColor || registered?.avatarColor || '#00a884',
    avatarUrl: dirEntry?.avatarUrl,
    deviceType: dirEntry?.deviceType || registered?.deviceType || 'web',
    isOnline: dirEntry ? getOnlineUserIds().has(dirEntry.id) : false,
  };
}

// Send Contact Phone Verification OTP (host / 3rd-party SMS only — never returned to browser)
app.post('/api/contacts/send-otp', async (req, res) => {
  const { phone } = req.body || {};
  if (!phone || typeof phone !== 'string' || phone.trim().length < 5) {
    return res.status(400).json({ error: 'Valid international phone number is required' });
  }

  const cleanPhone = phone.trim().slice(0, 24);
  const digits = cleanPhone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return res.status(400).json({ error: 'Phone number must be between 7 and 15 digits' });
  }

  const existingSession = contactOtpSessions.get(digits);
  if (existingSession && Date.now() - existingSession.createdAt < 3000) {
    return res.status(429).json({ error: 'Please wait a moment before requesting another code.' });
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  contactOtpSessions.set(digits, {
    phone: cleanPhone,
    code,
    createdAt: Date.now(),
    expiresAt: Date.now() + 10 * 60 * 1000,
    attempts: 0,
  });

  let delivery: 'twilio' | 'webhook' | 'host' = 'host';
  try {
    delivery = await dispatchOtpViaThirdPartyOrHost(cleanPhone, digits, code, 'contact');
  } catch (err: any) {
    contactOtpSessions.delete(digits);
    return res.status(502).json({
      error: err?.message || 'Unable to dispatch contact verification SMS right now.',
    });
  }

  res.json({
    success: true,
    delivery,
    message: `Contact verification code sent to ${cleanPhone} via SMS`,
    phone: cleanPhone,
    matchedUser: findRegisteredOrDirectoryUserByDigits(digits),
  });
});

// Verify Contact Phone OTP
app.post('/api/contacts/verify-otp', (req, res) => {
  const { phone, code } = req.body || {};
  if (!phone || !code || typeof phone !== 'string' || typeof code !== 'string') {
    return res.status(400).json({ error: 'Phone number and 6-digit OTP code are required' });
  }

  const cleanPhone = phone.trim().slice(0, 24);
  const digits = cleanPhone.replace(/\D/g, '');
  const trimmedCode = code.trim();
  const session = contactOtpSessions.get(digits);

  if (!session) {
    return res.status(400).json({ error: 'No active OTP session for this number. Request a new code.' });
  }

  if (Date.now() > session.expiresAt) {
    contactOtpSessions.delete(digits);
    return res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
  }

  if (session.attempts >= 5) {
    contactOtpSessions.delete(digits);
    return res.status(429).json({ error: 'Too many failed attempts. Please request a new code.' });
  }

  if (session.code !== trimmedCode) {
    session.attempts += 1;
    const remaining = Math.max(0, 5 - session.attempts);
    return res.status(400).json({
      error:
        remaining > 0
          ? `Invalid OTP code (${remaining} attempts remaining)`
          : 'Too many failed attempts. Request a new code.',
    });
  }

  contactOtpSessions.delete(digits);

  res.json({
    success: true,
    verifiedPhone: session.phone,
    digits,
    matchedUser: findRegisteredOrDirectoryUserByDigits(digits),
  });
});

interface SocialAccountRecord {
  email: string;
  phone?: string;
  name: string;
  about: string;
  avatarColor: string;
  deviceType: DeviceType;
  authMethod: 'phone' | 'google' | 'email';
  lastActive: number;
}
const socialAccounts = new Map<string, SocialAccountRecord>();

// Sync verified Google or Email/Password session with REDTEXT server directory
app.post('/api/auth/social-session', (req, res) => {
  const { email, name, phone, about, avatarColor, avatarUrl, deviceType, authMethod, clientId } = req.body || {};
  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }

  const cleanEmail = email.trim().toLowerCase().slice(0, 160);
  const existing = socialAccounts.get(cleanEmail);
  const cleanName =
    (typeof name === 'string' && name.trim() ? name.trim() : existing?.name || cleanEmail.split('@')[0] || 'User')
      .slice(0, 32);
  const cleanAbout =
    (typeof about === 'string' && about.trim() ? about.trim() : existing?.about || 'Hey there! I am using REDTEXT.')
      .slice(0, 120);
  const cleanColor =
    typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor)
      ? avatarColor
      : existing?.avatarColor || '#10b981';
  const cleanPhone =
    typeof phone === 'string' && phone.trim() ? phone.trim().slice(0, 24) : existing?.phone || '';
  const cleanMethod: 'google' | 'email' = authMethod === 'google' ? 'google' : 'email';
  const cleanDevice: DeviceType = deviceType || existing?.deviceType || 'web';

  const record: SocialAccountRecord = {
    email: cleanEmail,
    phone: cleanPhone || undefined,
    name: cleanName,
    about: cleanAbout,
    avatarColor: cleanColor,
    deviceType: cleanDevice,
    authMethod: cleanMethod,
    lastActive: Date.now(),
  };
  socialAccounts.set(cleanEmail, record);

  const emailHash = crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 16);
  const reqClientId =
    typeof clientId === 'string' && /^[a-zA-Z0-9_-]{6,48}$/.test(clientId)
      ? clientId
      : `wa_${emailHash}`;

  appUsersDirectory.set(reqClientId, {
    id: reqClientId,
    name: record.name,
    about: record.about,
    avatarColor: record.avatarColor,
    avatarUrl: typeof avatarUrl === 'string' && /^data:image\//.test(avatarUrl) ? avatarUrl : undefined,
    deviceType: record.deviceType,
    joinedAt: record.lastActive,
    isOnline: getOnlineUserIds().has(reqClientId),
    lastActive: record.lastActive,
  });
  broadcastDirectoryUpdate();

  res.json({
    success: true,
    user: record,
    clientId: reqClientId,
  });
});


async function triggerAiResponse(roomId: string, query: string, replyToId: string, authorName: string) {
  const room = rooms.get(roomId);
  if (!room) return;

  let replyText = '';
  try {
    if (process.env.GEMINI_API_KEY) {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are Meta AI inside REDTEXT, an intelligent, friendly assistant in a live chat and voice calling app. The user "${authorName}" asks: "${query}". Keep your reply natural, helpful, conversational, and under 100 words.`,
      });
      replyText = response.text?.trim() || "I'm here to help!";
    } else {
      replyText = `Meta AI: Hi ${authorName}! I received: "${query}". Configure GEMINI_API_KEY to unlock live Gemini responses!`;
    }
  } catch (err) {
    console.warn('triggerAiResponse error:', err);
    replyText = `Meta AI: I heard "${query}". How can I assist you in this chat?`;
  }

  const aiMessage: ChatMessage = {
    id: `msg-ai-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    roomId,
    userId: 'meta-ai',
    userName: 'Meta AI',
    userAvatarColor: '#00a884',
    deviceType: 'web',
    type: 'text',
    content: replyText,
    timestamp: Date.now(),
    status: 'seen',
    replyTo: {
      id: replyToId,
      userName: authorName,
      content: query,
      type: 'text',
    },
    pinned: false,
  };

  room.messages.push(aiMessage);
  broadcastToRoom(roomId, { type: 'chat_message', message: aiMessage });
}

// AI Feature: Smart Quick Replies
app.post('/api/ai/smart-replies', async (req, res) => {
  const { messages } = req.body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.json({ replies: ['Sounds good! 👍', 'Sure thing!', 'Let us do an audio call 🎙️'] });
  }

  const defaultReplies = ['Sounds great! 👍', 'Got it, thanks!', 'Hop on a voice call? 🎙️'];

  if (!process.env.GEMINI_API_KEY) {
    return res.json({ replies: defaultReplies });
  }

  try {
    const prompt = `Based on the following recent chat conversation:
${messages.slice(-5).map((m: any) => `${m.userName || 'Peer'}: ${m.content}`).join('\n')}

Generate exactly 3 short, realistic, contextual quick-reply suggestions for the recipient (maximum 4-5 words each).
Format your answer strictly as a valid JSON array of 3 strings. Example: ["Sounds like a plan!", "Can we talk now?", "On my way!"]`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text?.trim() || '';
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return res.json({ replies: parsed.slice(0, 3) });
    }
    res.json({ replies: defaultReplies });
  } catch (err) {
    console.warn('AI smart replies error, returning fallbacks:', err);
    res.json({ replies: defaultReplies });
  }
});

// AI Feature: Room Conversation Catch-Up / Summarizer
app.post('/api/ai/summarize', async (req, res) => {
  const { roomName, messages } = req.body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.json({
      summary: 'No messages yet to summarize.',
      bulletPoints: ['Room is currently quiet.'],
    });
  }

  const textMessages = messages
    .filter((m: any) => m.type !== 'system')
    .slice(-30)
    .map((m: any) => `${m.userName}: ${m.content}`);

  if (textMessages.length === 0) {
    return res.json({
      summary: 'Only system activity recorded so far.',
      bulletPoints: ['No text messages to summarize.'],
    });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.json({
      summary: `Catch-up for ${roomName || 'this room'}: Active conversation with ${textMessages.length} recent messages.`,
      bulletPoints: [
        `Participants discussed topics across ${textMessages.length} messages.`,
        'Active voice and messaging exchange.',
      ],
    });
  }

  try {
    const prompt = `You are an executive assistant for a real-time team chat room named "${roomName}".
Here is the recent transcript of messages:
${textMessages.join('\n')}

Provide:
1. A 1-2 sentence overall TL;DR summary.
2. 3-4 bullet points highlighting key discussion points, questions asked, or action items.

Format response strictly as JSON with keys "summary" (string) and "bulletPoints" (array of strings).`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text?.trim() || '';
    const parsed = JSON.parse(text);
    res.json({
      summary: parsed.summary || 'Summary generated.',
      bulletPoints: Array.isArray(parsed.bulletPoints) ? parsed.bulletPoints : [],
    });
  } catch (err: any) {
    console.error('AI summarize error:', err);
    res.status(500).json({ error: 'Failed to generate AI summary', details: err.message });
  }
});

// AI Feature: Voice Note Transcription
app.post('/api/ai/transcribe', async (req, res) => {
  const { base64Audio, mimeType = 'audio/webm' } = req.body;
  if (!base64Audio) {
    return res.status(400).json({ error: 'Missing audio data' });
  }

  // Strip data URL header if present
  const cleanBase64 = base64Audio.includes('base64,') ? base64Audio.split('base64,')[1] : base64Audio;

  if (!process.env.GEMINI_API_KEY) {
    return res.json({ text: '(AI Voice Note transcription requires configured GEMINI_API_KEY)' });
  }

  try {
    const audioPart = {
      inlineData: {
        mimeType: mimeType.split(';')[0] || 'audio/webm',
        data: cleanBase64,
      },
    };

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [audioPart, { text: 'Accurately transcribe this spoken audio into plain text.' }],
      },
    });

    const transcription = response.text?.trim() || '(Unclear speech in audio)';
    res.json({ text: transcription });
  } catch (err: any) {
    console.error('AI transcribe error:', err);
    res.status(500).json({ error: 'Failed to transcribe audio', details: err.message });
  }
});

// AI Feature: Text Tone Enhancer / Polish
app.post('/api/ai/polish', async (req, res) => {
  const { text, tone = 'friendly' } = req.body;
  if (!text || !text.trim()) {
    return res.json({ polished: text });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.json({ polished: text });
  }

  try {
    const prompt = `Rewrite the following chat message to make it ${tone}, clear, and engaging for live chat, while keeping the original intent:
"${text}"
Output ONLY the rewritten text without quotation marks or explanations.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
    });

    const polished = response.text?.trim() || text;
    res.json({ polished });
  } catch (err: any) {
    console.error('AI polish error:', err);
    res.json({ polished: text });
  }
});

// AI Feature: Call Recording & Transcription -> Summary & Actionable Insights
app.post('/api/ai/call-insights', async (req, res) => {
  const {
    roomName = 'Voice / Video Call',
    callType = 'audio',
    durationSeconds = 0,
    participants = [],
    transcriptText = '',
    base64Audio,
    mimeType = 'audio/webm',
    wasRecorded = false,
    wasTranscribed = false,
  } = req.body || {};

  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error:
        'Gemini AI requires an API key. Add GEMINI_API_KEY in Settings > Secrets to generate call summaries and actionable insights.',
    });
  }

  const trimmedLiveTranscript = typeof transcriptText === 'string' ? transcriptText.trim() : '';
  const hasAudioPayload = typeof base64Audio === 'string' && base64Audio.trim().length > 128;

  if (!trimmedLiveTranscript && !hasAudioPayload) {
    return res.status(400).json({
      error: 'No call recording audio or live transcript was provided to analyze.',
    });
  }

  try {
    let audioTranscript = '';

    if (hasAudioPayload) {
      const cleanBase64 = base64Audio.includes('base64,')
        ? base64Audio.split('base64,')[1]
        : base64Audio;
      const cleanMimeType = (typeof mimeType === 'string' ? mimeType : 'audio/webm')
        .split(';')[0]
        .trim() || 'audio/webm';

      if (cleanBase64.length > 240) {
        const audioPart = {
          inlineData: {
            mimeType: cleanMimeType,
            data: cleanBase64,
          },
        };
        const transcribeResponse = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              audioPart,
              {
                text: 'Transcribe all spoken dialogue in this call recording accurately as plain text. Separate distinct utterances cleanly. If the audio contains only silence, static, or no recognizable speech, reply strictly with NO_SPEECH.',
              },
            ],
          },
        });
        const rawText = (transcribeResponse.text || '').trim();
        if (rawText && rawText.toUpperCase() !== 'NO_SPEECH') {
          audioTranscript = rawText;
        }
      }
    }

    const combinedTranscript =
      audioTranscript && trimmedLiveTranscript
        ? audioTranscript.length >= trimmedLiveTranscript.length * 0.75
          ? `${audioTranscript}\n\n[Live Captions Reference]\n${trimmedLiveTranscript}`
          : `${trimmedLiveTranscript}\n\n[Call Audio Transcript]\n${audioTranscript}`
        : audioTranscript || trimmedLiveTranscript;

    if (!combinedTranscript || combinedTranscript.trim().length < 3) {
      return res.json({
        noSpeech: true,
        transcript: '',
        error:
          'No spoken conversation was detected in the call recording or live captions. Ensure microphone audio was active while recording or transcribing.',
      });
    }

    const participantList =
      Array.isArray(participants) && participants.length > 0
        ? participants.filter((p: unknown) => typeof p === 'string' && p.trim()).join(', ')
        : 'Call participants';

    const mins = Math.floor(Math.max(0, Number(durationSeconds) || 0) / 60);
    const secs = Math.max(0, Number(durationSeconds) || 0) % 60;
    const formattedDuration = `${mins}m ${secs}s`;

    const insightsResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this ${callType} call conversation from room "${roomName}" (Duration: ${formattedDuration}, Participants: ${participantList}).

Conversation Transcript:
"""
${combinedTranscript.slice(0, 45000)}
"""

Extract a clear title, a concise executive summary, key discussion topics, concrete actionable next steps (action items with suggested owner and priority), any decisions reached, and the overall tone.`,
      config: {
        systemInstruction:
          'You are an expert meeting & call intelligence assistant. Produce accurate, grounded summaries and concrete actionable insights solely from the provided call transcript. Never invent facts not supported by the transcript.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'A short 4 to 8 word headline summarizing the call topic.',
            },
            summary: {
              type: Type.STRING,
              description: 'A concise 2 to 3 sentence summary of the conversation.',
            },
            keyTopics: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Up to 5 concise topic phrases discussed during the call.',
            },
            actionItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  task: {
                    type: Type.STRING,
                    description: 'Specific actionable next step or follow-up item.',
                  },
                  owner: {
                    type: Type.STRING,
                    description: 'Speaker or role responsible, or "Team / Caller" if unspecified.',
                  },
                  priority: {
                    type: Type.STRING,
                    description: 'Priority level: "high", "medium", or "low".',
                  },
                },
                required: ['task'],
              },
              description: 'Concrete actionable insights or follow-up tasks from the call.',
            },
            decisions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Key decisions, agreements, or conclusions reached.',
            },
            sentiment: {
              type: Type.STRING,
              description: 'Overall conversation tone: "positive", "neutral", "urgent", or "mixed".',
            },
          },
          required: ['title', 'summary', 'keyTopics', 'actionItems', 'decisions', 'sentiment'],
        },
      },
    });

    const jsonStr = (insightsResponse.text ?? '{}').trim();
    const parsed = JSON.parse(jsonStr);

    const normalizedActions = Array.isArray(parsed.actionItems)
      ? parsed.actionItems
          .filter((item: any) => item && typeof item.task === 'string' && item.task.trim())
          .map((item: any) => ({
            task: item.task.trim(),
            owner: typeof item.owner === 'string' && item.owner.trim() ? item.owner.trim() : undefined,
            priority:
              item.priority === 'high' || item.priority === 'medium' || item.priority === 'low'
                ? item.priority
                : 'medium',
            completed: false,
          }))
      : [];

    const source: 'recording' | 'transcription' | 'both' =
      wasRecorded && wasTranscribed
        ? 'both'
        : wasRecorded
        ? 'recording'
        : 'transcription';

    return res.json({
      transcript: combinedTranscript,
      insights: {
        title:
          typeof parsed.title === 'string' && parsed.title.trim()
            ? parsed.title.trim()
            : `${roomName} Call Summary`,
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : 'Call analyzed by Gemini AI.',
        keyTopics: Array.isArray(parsed.keyTopics)
          ? parsed.keyTopics.filter((t: unknown) => typeof t === 'string' && t.trim())
          : [],
        actionItems: normalizedActions,
        decisions: Array.isArray(parsed.decisions)
          ? parsed.decisions.filter((d: unknown) => typeof d === 'string' && d.trim())
          : [],
        sentiment:
          parsed.sentiment === 'positive' ||
          parsed.sentiment === 'neutral' ||
          parsed.sentiment === 'urgent' ||
          parsed.sentiment === 'mixed'
            ? parsed.sentiment
            : 'neutral',
        transcript: combinedTranscript,
        generatedAt: Date.now(),
        source,
      },
    });
  } catch (err: any) {
    console.error('AI call insights error:', err);
    const statusCode =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return res.status(statusCode).json({
      error: err?.message || 'Failed to generate Gemini call insights.',
    });
  }
});

// WebRTC ICE / STUN / Optional TURN Configuration for Cross-Network Mobile Calls
app.get('/api/rtc-config', (_req, res) => {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  if (process.env.TURN_URL) {
    const turnEntry: { urls: string; username?: string; credential?: string } = {
      urls: process.env.TURN_URL,
    };
    if (process.env.TURN_USERNAME) turnEntry.username = process.env.TURN_USERNAME;
    if (process.env.TURN_CREDENTIAL) turnEntry.credential = process.env.TURN_CREDENTIAL;
    iceServers.push(turnEntry);
  }

  res.json({ iceServers });
});

// Android Trusted Web Activity (TWA) Digital Asset Links for APK domain verification
app.get('/.well-known/assetlinks.json', (_req, res) => {
  const packageName = process.env.ANDROID_APK_PACKAGE_NAME || 'com.sas.redtext';
  const fingerprints = (process.env.ANDROID_APK_SHA256 || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (fingerprints.length === 0) {
    return res.json([]);
  }

  res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]);
});

// Download complete ready-to-compile Android APK project (with Bluetooth SCO + WebRTC support)
app.get('/api/android-apk-kit', (_req, res) => {
  const apkDir = path.resolve(__dirname, 'android-apk');
  if (!fs.existsSync(apkDir)) {
    return res.status(404).json({ error: 'Android APK project directory not found' });
  }

  const filesToArchive = ['android-apk'];
  if (fs.existsSync(path.resolve(__dirname, 'APK_BUILD.md'))) {
    filesToArchive.push('APK_BUILD.md');
  }

  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="REDTEXT-Android-APK-Kit.tar.gz"'
  );

  const tar = spawn('tar', ['-czf', '-', ...filesToArchive], { cwd: __dirname });
  tar.stdout.pipe(res);
  tar.stderr.on('data', (chunk) => {
    console.warn('APK tar notice:', chunk.toString());
  });
  tar.on('error', (err) => {
    console.error('Failed to bundle Android APK kit:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to create Android APK kit archive' });
    } else {
      res.end();
    }
  });
});

// Return JSON 404 for unknown API routes instead of SPA index.html
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Full-stack Vite integration & Production Hosting
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.json') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(
      `REDTEXT (Organised by SAS) server running on http://0.0.0.0:${port} [${
        isProduction ? 'production' : 'development'
      }]`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down REDTEXT server cleanly...`);
    wss.close(() => {
      server.close(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
