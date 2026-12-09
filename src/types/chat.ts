export type DeviceType = 'android' | 'windows' | 'mobile' | 'desktop' | 'web';

export type NetworkPreference = 'wifi' | 'cellular';

export type ChatBackgroundId =
  | 'default'
  | 'whatsapp-doodle'
  | 'dot-matrix'
  | 'grid-pattern'
  | 'emerald-grid'
  | 'diagonal-weave'
  | 'deep-forest'
  | 'midnight-navy'
  | 'warm-charcoal';

export interface User {
  id: string;
  name: string;
  phone?: string;
  about?: string;
  avatarColor: string;
  avatarUrl?: string;
  deviceType: DeviceType;
  joinedAt: number;
  isMuted?: boolean;
  isDeafened?: boolean;
  isInCall?: boolean;
  isSpeaking?: boolean;
  isVideoEnabled?: boolean;
  isOnline?: boolean;
  lastActive?: number;
}

export interface CallActionItem {
  task: string;
  owner?: string;
  priority?: 'high' | 'medium' | 'low';
  completed?: boolean;
}

export interface CallInsights {
  title: string;
  summary: string;
  keyTopics: string[];
  actionItems: CallActionItem[];
  decisions: string[];
  sentiment?: 'positive' | 'neutral' | 'urgent' | 'mixed';
  transcript: string;
  generatedAt: number;
  source: 'recording' | 'transcription' | 'both';
}

export interface CallTranscriptSegment {
  id: string;
  speaker: string;
  text: string;
  timestamp: number;
  isFinal: boolean;
}

export type CallQualityLevel = 'excellent' | 'good' | 'fair' | 'poor' | 'offline';

export interface CallQualityMetrics {
  level: CallQualityLevel;
  label: string;
  latencyMs: number | null;
  packetLossPct: number | null;
  jitterMs: number | null;
  source: 'webrtc' | 'signaling' | 'network';
  warningMessage: string | null;
  updatedAt: number;
}

export interface CallLogEntry {
  id: string;
  roomId: string;
  roomName: string;
  callType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming' | 'missed';
  timestamp: number;
  callerName: string;
  durationSeconds?: number;
  status?: 'completed' | 'missed' | 'declined' | 'ongoing';
  wasRecorded?: boolean;
  wasTranscribed?: boolean;
  insights?: CallInsights;
}

export interface Contact {
  id: string;
  name: string;
  phone?: string;
  phoneVerified?: boolean;
  verifiedAt?: number;
  avatarColor: string;
  avatarUrl?: string;
  about?: string;
  isOnline?: boolean;
  lastSeen?: number;
}

export interface Reaction {
  emoji: string;
  users: string[]; // user IDs
}

export type MessageStatus = 'sent' | 'delivered' | 'seen';

export interface SeenReceipt {
  userId: string;
  userName: string;
  seenAt: number;
}

export interface QuotedMessage {
  id: string;
  userName: string;
  content: string;
  type: 'text' | 'voice' | 'image' | 'video' | 'system';
}

export interface ChatMessage {
  id: string;
  roomId: string;
  userId: string;
  userName: string;
  userAvatarColor: string;
  userAvatarUrl?: string;
  deviceType: DeviceType;
  type: 'text' | 'voice' | 'image' | 'video' | 'system';
  content: string; // text or audio/image/video base64/url
  voiceDuration?: number; // seconds
  timestamp: number;
  reactions?: Record<string, string[]>; // emoji -> array of user names
  status?: MessageStatus;
  deliveredTo?: string[]; // Array of peer user IDs who received the message
  seenBy?: SeenReceipt[]; // Array of users who viewed/read the message with timestamp
  replyTo?: QuotedMessage; // Quoted parent message
  pinned?: boolean; // Pin-to-top status
  expiresAt?: number; // Ephemeral disappearing message expiration timestamp
}

export interface CallPeer {
  userId: string;
  userName: string;
  avatarColor: string;
  deviceType: DeviceType;
  isMuted: boolean;
  isSpeaking: boolean;
  isVideoEnabled?: boolean;
}

export interface ActiveCall {
  callId: string;
  roomId: string;
  callerId: string;
  callerName: string;
  callType?: 'audio' | 'video';
  startedAt: number;
  participants: string[]; // user IDs
}

export type StatusPrivacyMode = 'contacts' | 'contacts_except' | 'only_share_with';

export interface StatusPrivacyConfig {
  mode: StatusPrivacyMode;
  excludedUserIds: string[];
  includedUserIds: string[];
}

export interface StatusReaction {
  userId: string;
  userName: string;
  emoji: string;
  reactedAt: number;
}

export interface StatusUpdate {
  id: string;
  userId: string;
  userName: string;
  userAvatarColor: string;
  userAvatarUrl?: string;
  mediaType: 'text' | 'image';
  content: string;
  caption?: string;
  backgroundColor?: string;
  privacyMode?: StatusPrivacyMode;
  excludedUserIds?: string[];
  includedUserIds?: string[];
  createdAt: number;
  expiresAt: number;
  viewedBy?: string[];
  reactions?: StatusReaction[];
}

export interface RoomState {
  roomId: string;
  roomName: string;
  isDirectMessage?: boolean;
  targetUser?: User;
  users: User[];
  messages: ChatMessage[];
  statuses?: StatusUpdate[];
  activeCall: ActiveCall | null;
}

// WebSocket message protocols
export type WSClientMessage =
  | { type: 'join'; roomId: string; user: { name: string; phone?: string; about?: string; avatarColor: string; avatarUrl?: string; deviceType: DeviceType } }
  | { type: 'leave'; roomId: string }
  | { type: 'ping' }
  | { type: 'chat_message'; roomId: string; message: Omit<ChatMessage, 'id' | 'timestamp'> }
  | { type: 'reaction'; roomId: string; messageId: string; emoji: string }
  | { type: 'mark_seen'; roomId: string; messageIds: string[] }
  | { type: 'pin_message'; roomId: string; messageId: string; pinned: boolean }
  | { type: 'typing'; roomId: string; isTyping: boolean }
  | { type: 'call_start'; roomId: string; callType?: 'audio' | 'video' }
  | { type: 'call_join'; roomId: string; isVideoEnabled?: boolean }
  | { type: 'call_leave'; roomId: string }
  | { type: 'call_decline'; roomId: string; callId?: string }
  | { type: 'call_offer'; roomId: string; targetUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call_answer'; roomId: string; targetUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call_ice'; roomId: string; targetUserId: string; candidate: RTCIceCandidateInit }
  | { type: 'voice_status'; roomId: string; isMuted: boolean; isDeafened: boolean; isSpeaking: boolean }
  | { type: 'video_status'; roomId: string; isVideoEnabled: boolean }
  | {
      type: 'post_status';
      roomId: string;
      status: {
        mediaType: 'text' | 'image';
        content: string;
        caption?: string;
        backgroundColor?: string;
        privacyMode?: StatusPrivacyMode;
        excludedUserIds?: string[];
        includedUserIds?: string[];
      };
    }
  | { type: 'delete_status'; roomId: string; statusId: string }
  | { type: 'view_status'; roomId: string; statusId: string; emoji?: string }
  | { type: 'react_status'; roomId: string; statusId: string; emoji: string }
  | { type: 'quick_reply'; roomId: string; text: string; replyTo?: QuotedMessage };

export type WSServerMessage =
  | { type: 'welcome'; userId: string; room: RoomState }
  | { type: 'user_joined'; user: User }
  | { type: 'user_left'; userId: string; userName: string }
  | { type: 'user_updated'; user: User }
  | { type: 'chat_message'; message: ChatMessage }
  | { type: 'quick_reply_sent'; roomId: string; message: ChatMessage }
  | { type: 'messages_seen'; roomId: string; messageIds: string[]; seenReceipt: SeenReceipt }
  | { type: 'messages_delivered'; roomId: string; messageIds: string[]; deliveredToUserId: string }
  | { type: 'message_pinned'; roomId: string; messageId: string; pinned: boolean }
  | { type: 'reaction_updated'; messageId: string; reactions: Record<string, string[]> }
  | { type: 'typing_users'; users: string[] }
  | { type: 'call_started'; call: ActiveCall }
  | { type: 'call_ended'; roomId: string }
  | { type: 'direct_call_alert'; roomId: string; roomName: string; call: ActiveCall }
  | { type: 'direct_call_ended'; roomId: string; callId?: string }
  | { type: 'call_declined'; roomId: string; userId: string; userName: string }
  | { type: 'call_user_joined'; userId: string; user: User }
  | { type: 'call_user_left'; userId: string }
  | { type: 'call_offer'; fromUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call_answer'; fromUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call_ice'; fromUserId: string; candidate: RTCIceCandidateInit }
  | { type: 'voice_status_update'; userId: string; isMuted: boolean; isDeafened: boolean; isSpeaking: boolean }
  | { type: 'video_status_update'; userId: string; isVideoEnabled: boolean }
  | { type: 'status_posted'; status: StatusUpdate }
  | { type: 'status_deleted'; statusId: string }
  | { type: 'status_viewed'; statusId: string; viewerId: string }
  | { type: 'status_reacted'; statusId: string; reactions: StatusReaction[] }
  | { type: 'pong'; timestamp: number }
  | { type: 'error'; message: string };
