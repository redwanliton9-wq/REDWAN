import React, { useState, useEffect } from 'react';
import {
  X,
  ArrowLeft,
  Phone,
  Lock,
  MessageSquare,
  Bell,
  Video,
  Smartphone,
  QrCode,
  ChevronRight,
  LogOut,
  Palette,
  Mic,
  Archive,
  Check,
  Camera,
  BatteryCharging,
  Wifi,
  Signal,
  Copy,
  ShieldCheck,
  EyeOff,
  KeyRound,
  Clock,
  Ban,
  Trash2,
  Volume2,
  Sliders,
  Server,
  RefreshCw,
  Speaker,
} from 'lucide-react';
import { ChatBackgroundId, NetworkPreference } from '../types/chat.ts';
import { CHAT_BACKGROUNDS } from '../constants/chatBackgrounds.ts';
import { UserAvatar } from './UserAvatar.tsx';
import { RedTextLogo, MetaBrandLockup } from './RedTextLogo.tsx';
import {
  DEFAULT_RTC_OVERRIDES,
  formatAudioInputLabel,
  formatAudioOutputLabel,
  getSavedMicDeviceId,
  getSavedMicSettings,
  getSavedRtcOverrides,
  getSavedSpeakerOutputId,
  listAudioInputDevices,
  listAudioOutputDevices,
  MicSettings,
  RtcOverrideSettings,
  saveMicDeviceId,
  saveMicSettings,
  saveRtcOverrides,
  saveSpeakerOutputId,
} from '../utils/microphone.ts';

export interface WhatsAppSettingsProps {
  userName: string;
  userPhone: string;
  userEmail?: string;
  authMethod?: 'phone' | 'google' | 'email';
  userAbout: string;
  avatarColor: string;
  avatarUrl?: string;
  chatBackground: ChatBackgroundId;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  readReceiptsEnabled: boolean;
  typingIndicatorsEnabled: boolean;
  enterToSend: boolean;
  hdVideoEnabled: boolean;
  backgroundNotificationsEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  keepAliveEnabled: boolean;
  connectionStatus?: 'connecting' | 'connected' | 'disconnected';
  archivedCount: number;
  // Security & Privacy props
  appPinEnabled?: boolean;
  appLockDelaySeconds?: number;
  privacyBlurEnabled?: boolean;
  sharePhoneInRooms?: boolean;
  disappearingTimerMs?: number;
  activeRoomName?: string;
  activeRoomHasPassphrase?: boolean;
  blockedUsers?: Array<{ id: string; name: string }>;
  onSetAppPin?: (pin: string) => void;
  onDisableAppPin?: () => void;
  onLockNow?: () => void;
  onChangeAutoLockDelay?: (seconds: number) => void;
  onTogglePrivacyBlur?: () => void;
  onToggleSharePhoneInRooms?: () => void;
  onChangeDisappearingTimer?: (ms: number) => void;
  onSetRoomPassphrase?: (passphrase: string) => void;
  onUnblockUser?: (userId: string) => void;
  onClearAllLocalData?: () => void;
  onToggleSound: () => void;
  onToggleVibration: () => void;
  onToggleReadReceipts: () => void;
  onToggleTypingIndicators: () => void;
  onToggleEnterToSend: () => void;
  onToggleHdVideo: () => void;
  autoTranscribeCalls?: boolean;
  onToggleAutoTranscribeCalls?: () => void;
  networkPreference?: NetworkPreference;
  onChangeNetworkPreference?: (pref: NetworkPreference) => void;
  onToggleBackgroundNotifications: () => void;
  onToggleKeepAlive: () => void;
  onChangeChatBackground: (bg: ChatBackgroundId) => void;
  onOpenProfile: () => void;
  onOpenShareQr: () => void;
  onChangePhoneNumber: () => void;
  onOpenMicTest: () => void;
  onOpenInstallApp: () => void;
  onUnarchiveAll?: () => void;
  onLogout: () => void;
  onClose?: () => void;
  isEmbedded?: boolean;
}

const NATIVE_ARCH_SNIPPETS = [
  {
    id: 'ws-mqtt',
    title: '01. WebSocket / MQTT Background Architecture',
    summary: 'Persistent socket + heartbeat + FCM/APNs wake-up bridge',
    code: `// Mobile Persistent Delivery Flow:
// Foreground: WebSocket/MQTT with 20s ping/pong + offline outbox queue
// Background/Killed: Server detects offline ACK -> pushes high-priority FCM/APNs
// Client wakes via FirebaseMessagingService / UNNotificationServiceExtension -> syncs delta`,
  },
  {
    id: 'android-fgs',
    title: '02. Android Foreground Service & Doze Mode (Kotlin)',
    summary: 'START_STICKY + dataSync service type + persistent notification',
    code: `class MessagingSyncService : Service() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notif = NotificationCompat.Builder(this, "msg_sync_channel")
      .setContentTitle("REDTEXT Active")
      .setContentText("Connected for instant messages & calls")
      .setSmallIcon(R.drawable.ic_chat)
      .setOngoing(true)
      .build()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(101, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else startForeground(101, notif)
    connectWebSocketWithHeartbeat()
    return START_STICKY
  }
}`,
  },
  {
    id: 'ios-apns',
    title: '03. iOS Background Modes & APNs Silent Push (Swift)',
    summary: 'content-available: 1 + remote-notification + BGAppRefreshTask',
    code: `// Enable Info.plist UIBackgroundModes: remote-notification, fetch, voip
func application(_ app: UIApplication,
  didReceiveRemoteNotification userInfo: [AnyHashable: Any],
  fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
  MessageSyncEngine.shared.fetchUnreadDelta { hasNew in
    completionHandler(hasNew ? .newData : .noData)
  }
}`,
  },
  {
    id: 'battery-opt',
    title: '04. Android Battery Optimization Whitelist (Kotlin)',
    summary: 'Check PowerManager & open system ignore-battery-optimization dialog',
    code: `val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
    !pm.isIgnoringBatteryOptimizations(packageName)) {
  val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
    data = Uri.parse("package:$packageName")
  }
  startActivity(intent)
}`,
  },
];

function AndroidToggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus:outline-none ${
        checked ? 'bg-[#00a884]' : 'bg-[#374248]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export const WhatsAppSettingsContent: React.FC<WhatsAppSettingsProps> = ({
  userName,
  userPhone,
  userEmail = '',
  authMethod = 'phone',
  userAbout,
  avatarColor,
  avatarUrl,
  chatBackground,
  soundEnabled,
  vibrationEnabled,
  readReceiptsEnabled,
  typingIndicatorsEnabled,
  enterToSend,
  hdVideoEnabled,
  backgroundNotificationsEnabled,
  notificationPermission,
  keepAliveEnabled,
  connectionStatus = 'connected',
  archivedCount,
  appPinEnabled = false,
  appLockDelaySeconds = 60,
  privacyBlurEnabled = false,
  sharePhoneInRooms = false,
  disappearingTimerMs = 0,
  activeRoomName = 'Current Room',
  activeRoomHasPassphrase = false,
  blockedUsers = [],
  onSetAppPin,
  onDisableAppPin,
  onLockNow,
  onChangeAutoLockDelay,
  onTogglePrivacyBlur,
  onToggleSharePhoneInRooms,
  onChangeDisappearingTimer,
  onSetRoomPassphrase,
  onUnblockUser,
  onClearAllLocalData,
  onToggleSound,
  onToggleVibration,
  onToggleReadReceipts,
  onToggleTypingIndicators,
  onToggleEnterToSend,
  onToggleHdVideo,
  autoTranscribeCalls = false,
  onToggleAutoTranscribeCalls,
  networkPreference = 'wifi',
  onChangeNetworkPreference,
  onToggleBackgroundNotifications,
  onToggleKeepAlive,
  onChangeChatBackground,
  onOpenProfile,
  onOpenShareQr,
  onChangePhoneNumber,
  onOpenMicTest,
  onOpenInstallApp,
  onUnarchiveAll,
  onLogout,
  onClose,
  isEmbedded = false,
}) => {
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [showNativeArch, setShowNativeArch] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showPinEditor, setShowPinEditor] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [showE2eeEditor, setShowE2eeEditor] = useState(false);
  const [e2eePassInput, setE2eePassInput] = useState('');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [detectedNetLabel, setDetectedNetLabel] = useState<string | null>(null);
  const [micSettings, setMicSettings] = useState<MicSettings>(() => getSavedMicSettings());
  const [availableMics, setAvailableMics] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>(() => getSavedMicDeviceId());
  const [availableSpeakers, setAvailableSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>(() => getSavedSpeakerOutputId());
  const [rtcOverrides, setRtcOverrides] = useState<RtcOverrideSettings>(() => getSavedRtcOverrides());
  const [showTurnSettings, setShowTurnSettings] = useState(false);
  const [turnSavedNotice, setTurnSavedNotice] = useState<string | null>(null);

  const refreshCallAudioDevices = () => {
    listAudioInputDevices().then(setAvailableMics).catch(() => {});
    listAudioOutputDevices().then(setAvailableSpeakers).catch(() => {});
  };

  const updateMicSettings = (next: MicSettings) => {
    setMicSettings(next);
    saveMicSettings(next);
    try {
      window.dispatchEvent(new CustomEvent('redtext_mic_settings_updated', { detail: next }));
    } catch {}
  };

  useEffect(() => {
    refreshCallAudioDevices();

    const syncFromExternalMicSettings = (evt: Event) => {
      const detail = (evt as CustomEvent<MicSettings>)?.detail;
      setMicSettings(detail || getSavedMicSettings());
    };
    const syncSpeaker = () => {
      setSelectedSpeakerId(getSavedSpeakerOutputId());
    };
    window.addEventListener('redtext_mic_settings_updated', syncFromExternalMicSettings);
    window.addEventListener('redtext_speaker_output_updated', syncSpeaker);

    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    mediaDevices?.addEventListener?.('devicechange', refreshCallAudioDevices);

    const navConn = (navigator as any)?.connection;
    let cleanupConn: (() => void) | undefined;
    if (navConn) {
      const updateNetInfo = () => {
        const type = navConn.type;
        const eff = navConn.effectiveType;
        if (type === 'wifi') setDetectedNetLabel('Wi-Fi detected');
        else if (type === 'cellular') setDetectedNetLabel(`Cellular${eff ? ` (${String(eff).toUpperCase()})` : ''}`);
        else if (eff) setDetectedNetLabel(String(eff).toUpperCase());
        else setDetectedNetLabel(null);
      };
      updateNetInfo();
      navConn.addEventListener?.('change', updateNetInfo);
      cleanupConn = () => navConn.removeEventListener?.('change', updateNetInfo);
    }

    return () => {
      window.removeEventListener('redtext_mic_settings_updated', syncFromExternalMicSettings);
      window.removeEventListener('redtext_speaker_output_updated', syncSpeaker);
      mediaDevices?.removeEventListener?.('devicechange', refreshCallAudioDevices);
      cleanupConn?.();
    };
  }, []);

  const currentBgLabel = CHAT_BACKGROUNDS.find((b) => b.id === chatBackground)?.label || 'Obsidian (Default)';

  const handleCopySnippet = (id: string, code: string) => {
    try {
      navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {}
  };

  return (
    <div className="flex flex-col h-full bg-[#0b141a] text-slate-100 select-none">
      {/* Android Material Top App Bar */}
      <div className="px-4 py-3.5 bg-[#111b21] border-b border-[#202c33] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {onClose && !isEmbedded && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] -ml-1 rounded-full text-slate-300 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
              title="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h2 className="text-base sm:text-lg font-bold text-white truncate">Settings</h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onChangeNetworkPreference && (
            <button
              type="button"
              role="switch"
              aria-checked={networkPreference === 'cellular'}
              aria-label={`WebRTC call network mode: ${networkPreference === 'wifi' ? 'Wi-Fi' : 'Cellular'}. Tap to switch.`}
              onClick={() =>
                onChangeNetworkPreference(networkPreference === 'wifi' ? 'cellular' : 'wifi')
              }
              title={`Call network: ${networkPreference === 'wifi' ? 'Wi-Fi (HD)' : 'Cellular (Data Saver)'} — tap to switch`}
              className={`min-h-[34px] px-2.5 py-1 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 ${
                networkPreference === 'wifi'
                  ? 'bg-[#00a884]/15 border-[#00a884]/45 text-[#00a884] hover:bg-[#00a884]/25'
                  : 'bg-amber-500/15 border-amber-400/45 text-amber-300 hover:bg-amber-500/25'
              }`}
            >
              {networkPreference === 'wifi' ? (
                <>
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                  <span>Wi-Fi</span>
                </>
              ) : (
                <>
                  <Signal className="w-3.5 h-3.5 shrink-0" />
                  <span>Cellular</span>
                </>
              )}
            </button>
          )}

          {onClose && !isEmbedded && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-full text-slate-400 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
              title="Close Settings"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Android Settings List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#1f2c34]">
        {/* WhatsApp Profile Header Row (with Profile Picture & Camera Edit Badge) */}
        <div className="p-4 bg-[#0b141a] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onOpenProfile}
            className="flex items-center gap-3.5 min-w-0 flex-1 text-left group"
          >
            <div className="relative shrink-0">
              <UserAvatar
                name={userName}
                avatarColor={avatarColor}
                avatarUrl={avatarUrl}
                sizeClass="w-15 h-15 ring-2 ring-[#00a884]/35"
                textClass="text-lg"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#00a884] text-[#0b141a] border-2 border-[#0b141a] flex items-center justify-center shadow">
                <Camera className="w-3 h-3" />
              </span>
            </div>

            <div className="min-w-0">
              <p className="text-base font-bold text-white truncate group-hover:text-[#00a884] transition">
                {userName}
              </p>
              <p className="text-xs text-slate-400 truncate mt-0.5">{userAbout}</p>
              <p className="text-[11px] font-mono text-[#00a884] mt-0.5 truncate">
                {userPhone || userEmail || 'Tap to edit photo & profile'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenShareQr}
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-[#202c33] text-[#00a884] flex items-center justify-center transition shrink-0"
            title="Share QR Code"
          >
            <QrCode className="w-5 h-5" />
          </button>
        </div>

        {/* Account Section */}
        <div className="py-2">
          <button
            type="button"
            onClick={onChangePhoneNumber}
            className="w-full px-4 py-3 hover:bg-[#111b21] flex items-center justify-between gap-3 text-left transition min-h-[56px]"
          >
            <div className="flex items-center gap-4 min-w-0">
              <Phone className="w-5 h-5 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">Account & Phone Number</p>
                <p className="text-xs text-slate-400 truncate">
                  {userPhone
                    ? `Verified phone: ${userPhone} · Tap to switch`
                    : userEmail
                    ? `${authMethod === 'google' ? 'Google' : 'Email'}: ${userEmail} · Tap to verify phone (OTP)`
                    : 'Verify phone number (Main) or sign in with Google/Email'}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>
        </div>

        {/* Privacy & Security Section */}
        <div className="py-2 space-y-1">
          <div className="px-4 pt-2 pb-1 flex items-center gap-2 text-xs font-semibold text-[#00a884]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Security &amp; Privacy</span>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">Read receipts</p>
              <p className="text-xs text-slate-400">
                Show blue double checkmarks when you read messages
              </p>
            </div>
            <AndroidToggle
              checked={readReceiptsEnabled}
              onChange={onToggleReadReceipts}
              label="Toggle read receipts"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">Typing status</p>
              <p className="text-xs text-slate-400">Let others see when you are typing</p>
            </div>
            <AndroidToggle
              checked={typingIndicatorsEnabled}
              onChange={onToggleTypingIndicators}
              label="Toggle typing indicators"
            />
          </div>

          {onToggleSharePhoneInRooms && (
            <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">Share phone number in rooms</p>
                <p className="text-xs text-slate-400">
                  {sharePhoneInRooms
                    ? 'Visible to participants in rooms'
                    : 'Hidden — only your display name is shared'}
                </p>
              </div>
              <AndroidToggle
                checked={sharePhoneInRooms}
                onChange={onToggleSharePhoneInRooms}
                label="Toggle phone number visibility in rooms"
              />
            </div>
          )}

          {onTogglePrivacyBlur && (
            <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                  <span>Screen privacy blur</span>
                </p>
                <p className="text-xs text-slate-400">
                  Blur chat content when switching tabs or minimizing
                </p>
              </div>
              <AndroidToggle
                checked={privacyBlurEnabled}
                onChange={onTogglePrivacyBlur}
                label="Toggle privacy screen blur"
              />
            </div>
          )}

          {/* App Lock PIN Configuration */}
          {onSetAppPin && (
            <div className="px-4 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#00a884]" />
                    <span>App PIN Lock</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    {appPinEnabled
                      ? 'Active · Salted SHA-256 PIN protects your chats'
                      : 'Require a 4–6 digit PIN to open REDTEXT'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {appPinEnabled && onLockNow && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose?.();
                        onLockNow();
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-emerald-300 text-xs font-semibold transition"
                    >
                      Lock
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinEditor(!showPinEditor);
                      setNewPinInput('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#00a884]/15 hover:bg-[#00a884]/25 border border-[#00a884]/35 text-[#00a884] text-xs font-semibold transition"
                  >
                    {appPinEnabled ? 'Manage' : 'Set PIN'}
                  </button>
                </div>
              </div>

              {appPinEnabled && onChangeAutoLockDelay && (
                <div className="flex items-center justify-between gap-2 text-xs pl-5">
                  <span className="text-slate-400">Auto-lock after hiding:</span>
                  <select
                    value={appLockDelaySeconds}
                    onChange={(e) => onChangeAutoLockDelay(Number(e.target.value))}
                    className="bg-[#111b21] border border-[#2a3942] rounded-xl px-2.5 py-1 text-xs text-slate-200 outline-none"
                  >
                    <option value={0}>Immediately</option>
                    <option value={60}>1 minute</option>
                    <option value={300}>5 minutes</option>
                    <option value={-1}>Manual only</option>
                  </select>
                </div>
              )}

              {showPinEditor && (
                <div className="p-3 rounded-2xl bg-[#111b21] border border-[#222e35] space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={newPinInput}
                      onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter 4–6 digit PIN"
                      className="flex-1 bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-[#00a884]"
                    />
                    <button
                      type="button"
                      disabled={newPinInput.length < 4}
                      onClick={() => {
                        onSetAppPin(newPinInput);
                        setNewPinInput('');
                        setShowPinEditor(false);
                      }}
                      className="px-3 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] disabled:opacity-40 text-[#0b141a] text-xs font-bold transition"
                    >
                      Save
                    </button>
                  </div>
                  {appPinEnabled && onDisableAppPin && (
                    <button
                      type="button"
                      onClick={() => {
                        onDisableAppPin();
                        setShowPinEditor(false);
                      }}
                      className="text-[11px] text-rose-400 hover:underline font-medium"
                    >
                      Remove App PIN Lock
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* AES-256-GCM Room Passphrase (True client-side E2EE) */}
          {onSetRoomPassphrase && (
            <div className="px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#00a884]" />
                    <span>E2E Room Encryption ({activeRoomName})</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    {activeRoomHasPassphrase
                      ? 'AES-256-GCM active — text encrypted before leaving device'
                      : 'Add a shared passphrase to encrypt text in this room'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowE2eeEditor(!showE2eeEditor);
                    setE2eePassInput('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-emerald-300 text-xs font-semibold transition shrink-0"
                >
                  {activeRoomHasPassphrase ? 'Change Key' : 'Enable'}
                </button>
              </div>

              {showE2eeEditor && (
                <div className="p-3 rounded-2xl bg-[#111b21] border border-[#222e35] space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={e2eePassInput}
                      onChange={(e) => setE2eePassInput(e.target.value)}
                      placeholder="Shared room secret passphrase"
                      className="flex-1 bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#00a884]"
                    />
                    <button
                      type="button"
                      disabled={!e2eePassInput.trim()}
                      onClick={() => {
                        onSetRoomPassphrase(e2eePassInput.trim());
                        setE2eePassInput('');
                        setShowE2eeEditor(false);
                      }}
                      className="px-3 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] disabled:opacity-40 text-[#0b141a] text-xs font-bold transition"
                    >
                      Apply
                    </button>
                  </div>
                  {activeRoomHasPassphrase && (
                    <button
                      type="button"
                      onClick={() => {
                        onSetRoomPassphrase('');
                        setShowE2eeEditor(false);
                      }}
                      className="text-[11px] text-rose-400 hover:underline font-medium"
                    >
                      Disable E2E passphrase for this room
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Disappearing Messages Timer */}
          {onChangeDisappearingTimer && (
            <div className="px-4 py-3 flex items-center justify-between gap-3 min-h-[56px]">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Disappearing messages</span>
                </p>
                <p className="text-xs text-slate-400">Auto-delete new messages after timer</p>
              </div>
              <select
                value={disappearingTimerMs}
                onChange={(e) => onChangeDisappearingTimer(Number(e.target.value))}
                className="bg-[#111b21] border border-[#2a3942] rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-[#00a884]"
              >
                <option value={0}>Off</option>
                <option value={60000}>1 minute</option>
                <option value={3600000}>1 hour</option>
                <option value={86400000}>24 hours</option>
              </select>
            </div>
          )}

          {/* Blocked Participants Management */}
          {blockedUsers.length > 0 && onUnblockUser && (
            <div className="px-4 py-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                <Ban className="w-3.5 h-3.5" />
                <span>Blocked contacts ({blockedUsers.length})</span>
              </div>
              <div className="space-y-1.5">
                {blockedUsers.map((bu) => (
                  <div
                    key={bu.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#111b21] border border-[#222e35] text-xs"
                  >
                    <span className="text-slate-200 font-medium truncate">{bu.name}</span>
                    <button
                      type="button"
                      onClick={() => onUnblockUser(bu.id)}
                      className="text-emerald-400 hover:underline font-semibold shrink-0"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Wipe Local Data */}
          {onClearAllLocalData && (
            <div className="px-4 py-2">
              {!confirmWipe ? (
                <button
                  type="button"
                  onClick={() => setConfirmWipe(true)}
                  className="w-full py-2.5 px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/60 border border-rose-500/25 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Wipe Local Data &amp; Reset Session</span>
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 flex items-center justify-between gap-2 text-xs">
                  <span className="text-rose-200">Erase all local keys, logs &amp; settings?</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(false)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmWipe(false);
                        onClearAllLocalData();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold"
                    >
                      Wipe All
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Chats & Wallpaper Section */}
        <div className="py-2 space-y-1">
          <div className="px-4 pt-2 pb-1 flex items-center gap-2 text-xs font-semibold text-[#00a884]">
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Chats & Theme</span>
          </div>

          <button
            type="button"
            onClick={() => setShowBgPicker(!showBgPicker)}
            className="w-full px-4 py-3 hover:bg-[#111b21] flex items-center justify-between gap-3 text-left transition min-h-[56px]"
          >
            <div className="flex items-center gap-4 min-w-0">
              <Palette className="w-5 h-5 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">Chat wallpaper</p>
                <p className="text-xs text-slate-400 truncate">Current: {currentBgLabel}</p>
              </div>
            </div>
            <ChevronRight
              className={`w-4 h-4 text-slate-500 transition-transform ${showBgPicker ? 'rotate-90' : ''}`}
            />
          </button>

          {showBgPicker && (
            <div className="px-4 pb-3 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CHAT_BACKGROUNDS.map((bg) => {
                  const active = chatBackground === bg.id;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => onChangeChatBackground(bg.id)}
                      className={`rounded-xl overflow-hidden border text-left transition ${
                        active
                          ? 'border-[#00a884] ring-2 ring-[#00a884]/40'
                          : 'border-[#222e35] hover:border-slate-500'
                      }`}
                    >
                      <div className={`h-9 w-full ${bg.className} flex items-center justify-end p-1.5`}>
                        {active && (
                          <span className="w-4 h-4 rounded-full bg-[#00a884] text-[#0b141a] flex items-center justify-center">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="bg-[#111b21] px-2 py-1 text-[10px] font-medium text-slate-300 truncate">
                        {bg.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">Enter is send</p>
              <p className="text-xs text-slate-400">Enter key will send your message</p>
            </div>
            <AndroidToggle
              checked={enterToSend}
              onChange={onToggleEnterToSend}
              label="Toggle Enter key to send"
            />
          </div>

          {archivedCount > 0 && onUnarchiveAll && (
            <button
              type="button"
              onClick={onUnarchiveAll}
              className="w-full px-4 py-3 hover:bg-[#111b21] flex items-center justify-between gap-3 text-left transition min-h-[56px]"
            >
              <div className="flex items-center gap-4 min-w-0">
                <Archive className="w-5 h-5 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100">Unarchive all chats</p>
                  <p className="text-xs text-slate-400">
                    Restore {archivedCount} archived conversation{archivedCount === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#00a884]">Restore</span>
            </button>
          )}
        </div>

        {/* Notifications & Background Delivery */}
        <div className="py-2 space-y-1">
          <div className="px-4 pt-2 pb-1 flex items-center gap-2 text-xs font-semibold text-[#00a884]">
            <Bell className="w-3.5 h-3.5" />
            <span>Notifications & Background Sync</span>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">Background notifications</p>
              <p className="text-xs text-slate-400">
                {notificationPermission === 'denied'
                  ? 'Blocked by browser — allow notifications in site settings'
                  : notificationPermission === 'granted'
                  ? 'Active · Alerts when app is minimized or backgrounded'
                  : 'Tap to enable Android/Desktop background alerts'}
              </p>
            </div>
            <AndroidToggle
              checked={backgroundNotificationsEnabled && notificationPermission !== 'denied'}
              onChange={onToggleBackgroundNotifications}
              label="Toggle background notifications"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100 flex items-center gap-2">
                <span>Always-on heartbeat & Wake Lock</span>
              </p>
              <p className="text-xs text-slate-400">
                20s WebSocket keep-alive ({connectionStatus}) & screen lock on calls
              </p>
            </div>
            <AndroidToggle
              checked={keepAliveEnabled}
              onChange={onToggleKeepAlive}
              label="Toggle WebSocket keep-alive heartbeat"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">Conversation tones</p>
              <p className="text-xs text-slate-400">Play sounds for incoming & outgoing messages</p>
            </div>
            <AndroidToggle
              checked={soundEnabled}
              onChange={onToggleSound}
              label="Toggle conversation tones"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">Haptic vibration</p>
              <p className="text-xs text-slate-400">Vibrate Android phone on send and calls</p>
            </div>
            <AndroidToggle
              checked={vibrationEnabled}
              onChange={onToggleVibration}
              label="Toggle vibration"
            />
          </div>
        </div>

        {/* Calls & Media */}
        <div className="py-2 space-y-1">
          <div className="px-4 pt-2 pb-1 flex items-center justify-between gap-2 text-xs font-semibold text-[#00a884]">
            <span className="flex items-center gap-2">
              <Video className="w-3.5 h-3.5" />
              <span>Voice & Video Calls</span>
            </span>
            {detectedNetLabel && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#111b21] border border-[#222e35] text-slate-400">
                {detectedNetLabel}
              </span>
            )}
          </div>

          {/* Quick Wi-Fi / Cellular Network Optimization Switcher */}
          {onChangeNetworkPreference && (
            <div className="px-4 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100">Call network preference</p>
                  <p className="text-xs text-slate-400">
                    {networkPreference === 'wifi'
                      ? 'Wi-Fi HD · 64 kbps Opus voice & up to 720p/30fps video'
                      : 'Cellular Adaptive · 24 kbps resilient voice & 360p/20fps video'}
                  </p>
                </div>
              </div>

              <div
                role="radiogroup"
                aria-label="Call network preference"
                className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#111b21] border border-[#222e35]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={networkPreference === 'wifi'}
                  onClick={() => onChangeNetworkPreference('wifi')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${
                    networkPreference === 'wifi'
                      ? 'bg-[#00a884] text-[#0b141a] shadow-sm'
                      : 'text-slate-300 hover:bg-[#182229]'
                  }`}
                >
                  <Wifi className="w-4 h-4 shrink-0" />
                  <div className="text-left leading-tight">
                    <div className="font-bold">Wi-Fi</div>
                    <div className={`text-[10px] ${networkPreference === 'wifi' ? 'text-[#0b141a]/80' : 'text-slate-400'}`}>
                      Max HD Quality
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={networkPreference === 'cellular'}
                  onClick={() => onChangeNetworkPreference('cellular')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${
                    networkPreference === 'cellular'
                      ? 'bg-amber-400 text-[#0b141a] shadow-sm'
                      : 'text-slate-300 hover:bg-[#182229]'
                  }`}
                >
                  <Signal className="w-4 h-4 shrink-0" />
                  <div className="text-left leading-tight">
                    <div className="font-bold">Cellular</div>
                    <div className={`text-[10px] ${networkPreference === 'cellular' ? 'text-[#0b141a]/80' : 'text-slate-400'}`}>
                      Save Mobile Data
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100">HD Video Quality</p>
              <p className="text-xs text-slate-400">
                Use 720p HD video (disable to reduce mobile data usage)
              </p>
            </div>
            <AndroidToggle
              checked={hdVideoEnabled}
              onChange={onToggleHdVideo}
              label="Toggle HD video calling"
            />
          </div>

          {onToggleAutoTranscribeCalls && (
            <div className="px-4 py-3 flex items-center justify-between gap-4 min-h-[56px]">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">
                  Call Transcription &amp; Gemini AI Insights
                </p>
                <p className="text-xs text-slate-400">
                  Automatically enable live captions on calls and generate AI summaries &amp; action items
                </p>
              </div>
              <AndroidToggle
                checked={autoTranscribeCalls}
                onChange={onToggleAutoTranscribeCalls}
                label="Toggle automatic call transcription and Gemini AI insights"
              />
            </div>
          )}

          {/* Direct Call Audio & Routing Controls */}
          <div className="mx-4 my-2 p-3.5 rounded-2xl bg-[#111b21] border border-[#222e35] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Microphone &amp; Speaker Routing</span>
              </p>
              <button
                type="button"
                onClick={refreshCallAudioDevices}
                className="text-[11px] font-semibold text-[#00a884] hover:underline flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Refresh</span>
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Call Microphone Input
                </label>
                <select
                  value={selectedMicId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedMicId(id);
                    saveMicDeviceId(id);
                  }}
                  className="w-full min-h-[38px] bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-[#00a884]"
                >
                  <option value="">System Default Microphone</option>
                  {availableMics.map((mic, idx) => (
                    <option key={mic.deviceId || idx} value={mic.deviceId}>
                      {formatAudioInputLabel(mic, idx)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                  <Speaker className="w-3 h-3 text-[#00a884]" />
                  <span>Speaker / Earbuds Output</span>
                </label>
                <select
                  value={selectedSpeakerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedSpeakerId(id);
                    saveSpeakerOutputId(id);
                  }}
                  className="w-full min-h-[38px] bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-[#00a884]"
                >
                  <option value="">System Default Speaker</option>
                  {availableSpeakers.map((spk, idx) => (
                    <option key={spk.deviceId || idx} value={spk.deviceId}>
                      {formatAudioOutputLabel(spk, idx)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Incoming Call Volume */}
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>Incoming Call Volume</span>
                </span>
                <span className="font-mono font-bold text-[#00a884]">
                  {Math.round(Math.min(1, Math.max(0.25, micSettings.outputVolume)) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.0}
                step={0.05}
                value={Math.min(1, Math.max(0.25, micSettings.outputVolume))}
                onChange={(e) =>
                  updateMicSettings({ ...micSettings, outputVolume: Number(e.target.value) })
                }
                className="w-full accent-[#00a884] cursor-pointer"
              />
            </div>

            {/* Hardware Audio Filter Toggles */}
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {[
                { key: 'echoCancellation' as const, label: 'Echo Cancel' },
                { key: 'noiseSuppression' as const, label: 'Noise Filter' },
                { key: 'autoGainControl' as const, label: 'Auto Level' },
              ].map((item) => {
                const on = micSettings[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => updateMicSettings({ ...micSettings, [item.key]: !on })}
                    className={`py-2 px-1.5 rounded-xl border font-semibold transition flex items-center justify-center gap-1 ${
                      on
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#182229] border-[#2a3942] text-slate-400'
                    }`}
                  >
                    <Sliders className="w-3 h-3 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* DSP Passthrough & Start Muted Toggles */}
            <div className="space-y-2 pt-2 border-t border-[#1f2c34]">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-100">Voice Clarity DSP filter</p>
                  <p className="text-[11px] text-slate-400">
                    Turn off for Direct Raw Mic if the other caller cannot hear you
                  </p>
                </div>
                <AndroidToggle
                  checked={micSettings.dspEnabled}
                  onChange={() =>
                    updateMicSettings({ ...micSettings, dspEnabled: !micSettings.dspEnabled })
                  }
                  label="Toggle Voice Clarity DSP processing"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-100">Auto-use Bluetooth earbuds</p>
                  <p className="text-[11px] text-slate-400">
                    Automatically route call audio to paired earbuds
                  </p>
                </div>
                <AndroidToggle
                  checked={micSettings.preferBluetoothMic}
                  onChange={() =>
                    updateMicSettings({
                      ...micSettings,
                      preferBluetoothMic: !micSettings.preferBluetoothMic,
                    })
                  }
                  label="Toggle auto-use Bluetooth earbuds"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-100">Start calls muted</p>
                  <p className="text-[11px] text-slate-400">
                    Join voice/video calls with mic muted initially
                  </p>
                </div>
                <AndroidToggle
                  checked={micSettings.startMutedOnJoin}
                  onChange={() =>
                    updateMicSettings({
                      ...micSettings,
                      startMutedOnJoin: !micSettings.startMutedOnJoin,
                    })
                  }
                  label="Toggle start calls muted"
                />
              </div>
            </div>
          </div>

          {/* Expandable Network & Custom TURN Relay Configuration */}
          <button
            type="button"
            onClick={() => setShowTurnSettings((prev) => !prev)}
            className="w-full px-4 py-3 hover:bg-[#111b21] flex items-center justify-between gap-3 text-left transition min-h-[56px]"
          >
            <div className="flex items-center gap-4 min-w-0">
              <Server className="w-5 h-5 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">Peer Network &amp; TURN Relay</p>
                <p className="text-xs text-slate-400 truncate">
                  {rtcOverrides.customTurnUrl
                    ? `Custom TURN active${rtcOverrides.forceTurnRelay ? ' (Forced Relay)' : ''}`
                    : 'Default STUN/TURN peer routing'}
                </p>
              </div>
            </div>
            <ChevronRight
              className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                showTurnSettings ? 'rotate-90' : ''
              }`}
            />
          </button>

          {showTurnSettings && (
            <div className="mx-4 mb-2 p-3.5 rounded-2xl bg-[#111b21] border border-[#222e35] space-y-2.5 text-xs">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                If calls get stuck on &ldquo;Connecting peer audio&rdquo; across strict mobile firewalls, enter a TURN server below.
              </p>
              <input
                type="text"
                value={rtcOverrides.customTurnUrl}
                onChange={(e) =>
                  setRtcOverrides((prev) => ({ ...prev, customTurnUrl: e.target.value }))
                }
                placeholder="turn:relay.example.com:3478"
                className="w-full bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-[#00a884]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={rtcOverrides.customTurnUsername}
                  onChange={(e) =>
                    setRtcOverrides((prev) => ({ ...prev, customTurnUsername: e.target.value }))
                  }
                  placeholder="TURN username"
                  className="w-full bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-[#00a884]"
                />
                <input
                  type="password"
                  value={rtcOverrides.customTurnCredential}
                  onChange={(e) =>
                    setRtcOverrides((prev) => ({ ...prev, customTurnCredential: e.target.value }))
                  }
                  placeholder="TURN password"
                  className="w-full bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-[#00a884]"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-300">Force TURN relay only</span>
                <AndroidToggle
                  checked={rtcOverrides.forceTurnRelay}
                  onChange={() =>
                    setRtcOverrides((prev) => ({
                      ...prev,
                      forceTurnRelay: !prev.forceTurnRelay,
                    }))
                  }
                  label="Toggle force TURN relay"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setRtcOverrides(DEFAULT_RTC_OVERRIDES);
                    saveRtcOverrides(DEFAULT_RTC_OVERRIDES);
                    setTurnSavedNotice('Reset to default servers');
                    window.setTimeout(() => setTurnSavedNotice(null), 2000);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-slate-300 font-semibold"
                >
                  Reset
                </button>
                <div className="flex items-center gap-2">
                  {turnSavedNotice && (
                    <span className="text-[11px] text-emerald-400 font-semibold">
                      {turnSavedNotice}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      saveRtcOverrides(rtcOverrides);
                      setTurnSavedNotice('Relay saved');
                      window.setTimeout(() => setTurnSavedNotice(null), 2000);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] font-bold"
                  >
                    Save Relay
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenMicTest}
            className="w-full px-4 py-3 hover:bg-[#111b21] flex items-center justify-between gap-3 text-left transition min-h-[56px]"
          >
            <div className="flex items-center gap-4 min-w-0">
              <Mic className="w-5 h-5 text-[#00a884] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">Mic &amp; Speaker Test Studio</p>
                <p className="text-xs text-slate-400">Live voice meter, speaker chime &amp; 3s loopback check</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>
        </div>

        {/* Background Execution & Native Mobile Architecture Guide */}
        <div className="py-2 space-y-1">
          <button
            type="button"
            onClick={() => setShowNativeArch(!showNativeArch)}
            className="w-full px-4 py-3 hover:bg-[#111b21] flex items-center justify-between gap-3 text-left transition min-h-[56px]"
          >
            <div className="flex items-center gap-4 min-w-0">
              <BatteryCharging className="w-5 h-5 text-[#00a884] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">Battery, Doze & Native Sync Guide</p>
                <p className="text-xs text-slate-400 truncate">
                  Android Foreground Service, iOS APNs & Battery Whitelist code
                </p>
              </div>
            </div>
            <ChevronRight
              className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                showNativeArch ? 'rotate-90' : ''
              }`}
            />
          </button>

          {showNativeArch && (
            <div className="px-4 pb-3 space-y-2.5">
              <div className="p-3 rounded-xl bg-[#111b21] border border-[#222e35] text-xs text-slate-300 flex items-center gap-2">
                <Wifi className="w-4 h-4 text-[#00a884] shrink-0" />
                <span>
                  This web app uses 20s WebSocket heartbeats + Service Worker notifications. For native Android/iOS APK/IPA builds, use these 4 production modules:
                </span>
              </div>

              {NATIVE_ARCH_SNIPPETS.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#111b21] border border-[#222e35] overflow-hidden"
                >
                  <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-[#1f2c34]">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">{item.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopySnippet(item.id, item.code)}
                      className="px-2.5 py-1 rounded-lg bg-[#202c33] hover:bg-[#2a3942] text-[11px] font-semibold text-[#00a884] flex items-center gap-1 shrink-0"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-2.5 text-[10px] leading-relaxed font-mono text-emerald-200/90 overflow-x-auto bg-[#091015]">
                    {item.code}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Android Install & Log Out */}
        <div className="py-2 space-y-1 pb-6">
          <button
            type="button"
            onClick={onOpenInstallApp}
            className="w-full px-4 py-3 hover:bg-[#111b21] flex items-center justify-between gap-3 text-left transition min-h-[56px]"
          >
            <div className="flex items-center gap-4 min-w-0">
              <Smartphone className="w-5 h-5 text-[#00a884] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">Install Android App / Get APK</p>
                <p className="text-xs text-slate-400">Add REDTEXT WebAPK or download Android APK kit</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full px-4 py-3 hover:bg-rose-950/30 flex items-center gap-4 text-left transition min-h-[56px]"
          >
            <LogOut className="w-5 h-5 text-rose-400 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-rose-400">Log Out</p>
              <p className="text-xs text-slate-500">Sign out of {userPhone || userEmail || userName}</p>
            </div>
          </button>

          <div className="px-4 pt-5 pb-2 flex flex-col items-center justify-center text-center gap-2">
            <RedTextLogo sizeClass="w-11 h-11" />
            <MetaBrandLockup compact />
          </div>
        </div>
      </div>
    </div>
  );
};

export function WhatsAppSettingsModal(props: WhatsAppSettingsProps & { isOpen: boolean }) {
  if (!props.isOpen) return null;

  return (
    <div
      onClick={props.onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-3xl overflow-hidden border-0 sm:border sm:border-[#222e35] shadow-2xl flex flex-col bg-[#0b141a]"
      >
        <WhatsAppSettingsContent {...props} />
      </div>
    </div>
  );
}
