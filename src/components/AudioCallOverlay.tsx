import { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneOff,
  Maximize2,
  Minimize2,
  Radio,
  Smartphone,
  Laptop,
  Globe,
  Settings2,
  Video,
  VideoOff,
  SwitchCamera,
  Lock,
  RefreshCw,
  Bluetooth,
  Sparkles,
  Captions,
  Disc,
  Square,
  AlertTriangle,
  WifiOff,
} from 'lucide-react';
import { CallQualityMetrics, CallTranscriptSegment, User } from '../types/chat.ts';
import { UserAvatar } from './UserAvatar.tsx';
import {
  findBluetoothInputDevice,
  formatAudioInputLabel,
  formatAudioOutputLabel,
  isBluetoothAudioDevice,
} from '../utils/microphone.ts';

interface VideoStreamTileProps {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}

function VideoStreamView({ stream, muted = false, mirror = false, className = '' }: VideoStreamTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirror ? '-scale-x-100' : ''} ${className}`}
    />
  );
}

interface AudioCallOverlayProps {
  roomName: string;
  isInCall: boolean;
  callType?: 'audio' | 'video';
  isConnecting: boolean;
  callDuration: string;
  isMuted: boolean;
  isDeafened: boolean;
  isVideoEnabled?: boolean;
  facingMode?: 'user' | 'environment';
  localAudioLevel: number;
  remoteAudioLevels: Record<string, number>;
  localStream?: MediaStream | null;
  remoteStreams?: Record<string, MediaStream>;
  callParticipants: string[]; // user IDs
  allUsers: User[];
  currentUserId: string;
  hasLocalAudioTrack?: boolean;
  audioPlaybackBlocked?: boolean;
  availableMics?: MediaDeviceInfo[];
  selectedMicId?: string;
  availableSpeakers?: MediaDeviceInfo[];
  selectedSpeakerId?: string;
  peerConnectionStates?: Record<string, RTCPeerConnectionState>;
  callQuality?: CallQualityMetrics;
  isRecordingCall?: boolean;
  recordingDuration?: number;
  isTranscriptionEnabled?: boolean;
  liveTranscriptSegments?: CallTranscriptSegment[];
  interimTranscript?: string;
  speechRecognitionSupported?: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleVideo?: () => void;
  onSwitchCamera?: () => void;
  onRetryMic?: () => void;
  onSwitchMic?: (deviceId: string) => void;
  onSwitchSpeaker?: (deviceId: string) => void;
  onResumeAudio?: () => void;
  onToggleRecording?: () => void;
  onToggleTranscription?: () => void;
  onGenerateCallInsights?: () => void;
  onHangup: () => void;
  onOpenMicTest: () => void;
}

function LiveCallDuration({
  duration,
  isConnecting,
  variant = 'banner',
}: {
  duration: string;
  isConnecting: boolean;
  variant?: 'banner' | 'expanded';
}) {
  const [tickPulse, setTickPulse] = useState(false);

  useEffect(() => {
    if (isConnecting) return;
    setTickPulse(true);
    const t = window.setTimeout(() => setTickPulse(false), 280);
    return () => clearTimeout(t);
  }, [duration, isConnecting]);

  const parts = duration.split(':');
  const hasSegments = parts.length >= 2;

  return (
    <span
      role="timer"
      aria-label={isConnecting ? 'Connecting call' : `Call duration ${duration}`}
      className={`inline-flex items-center gap-1.5 font-mono tabular-nums rounded-full transition-all duration-300 shrink-0 ${
        variant === 'banner'
          ? 'px-2.5 py-0.5 bg-black/30 border border-emerald-300/20 text-emerald-50 text-xs font-semibold'
          : 'px-3 py-1 bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs sm:text-sm font-semibold shadow-sm backdrop-blur-md'
      } ${tickPulse ? 'ring-1 ring-emerald-300/60 scale-[1.03]' : 'ring-0 scale-100'}`}
      aria-live="off"
      title={isConnecting ? 'Connecting call...' : `Live call duration: ${duration}`}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        <span
          className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
            isConnecting ? 'bg-amber-400' : 'bg-[#25d366]'
          }`}
        />
        <span
          className={`relative inline-flex rounded-full h-2 w-2 transition-transform duration-200 ${
            isConnecting
              ? 'bg-amber-400'
              : tickPulse
              ? 'bg-white scale-110'
              : 'bg-[#25d366] scale-100'
          }`}
        />
      </span>
      {isConnecting ? (
        <span className="text-amber-200">Connecting...</span>
      ) : hasSegments ? (
        <span className="tracking-tight">
          {parts.map((segment, idx) => (
            <span key={idx}>
              {idx > 0 && (
                <span
                  className={`inline-block mx-[0.5px] transition-opacity duration-200 ${
                    tickPulse ? 'opacity-45' : 'opacity-100'
                  }`}
                >
                  :
                </span>
              )}
              {segment}
            </span>
          ))}
        </span>
      ) : (
        <span>{duration}</span>
      )}
    </span>
  );
}

function CallQualityBadge({
  quality,
  variant = 'banner',
  onClick,
}: {
  quality: CallQualityMetrics;
  variant?: 'banner' | 'expanded';
  onClick?: () => void;
}) {
  const activeBars =
    quality.level === 'excellent'
      ? 4
      : quality.level === 'good'
      ? 3
      : quality.level === 'fair'
      ? 2
      : quality.level === 'poor'
      ? 1
      : 0;

  const isWarning =
    quality.level === 'poor' || quality.level === 'offline' || quality.level === 'fair';

  const toneClasses =
    quality.level === 'offline' || quality.level === 'poor'
      ? 'bg-rose-500/20 border-rose-400/45 text-rose-100'
      : quality.level === 'fair'
      ? 'bg-amber-500/20 border-amber-400/45 text-amber-100'
      : variant === 'banner'
      ? 'bg-black/25 border-emerald-300/20 text-emerald-100'
      : 'bg-white/10 border-white/15 text-slate-100';

  const barColor =
    quality.level === 'poor' || quality.level === 'offline'
      ? 'bg-rose-400'
      : quality.level === 'fair'
      ? 'bg-amber-400'
      : 'bg-[#25d366]';

  const latencyLabel = quality.latencyMs !== null ? `${quality.latencyMs}ms` : '';
  const lossLabel =
    quality.packetLossPct !== null && (quality.packetLossPct > 0 || quality.source === 'webrtc')
      ? `${quality.packetLossPct}% loss`
      : '';

  const summaryMetrics = [latencyLabel, lossLabel].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={(e) => {
        if (onClick) {
          e.stopPropagation();
          onClick();
        }
      }}
      className={`inline-flex items-center gap-1.5 rounded-full border font-mono tabular-nums transition shrink-0 ${
        variant === 'banner' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px] backdrop-blur-md'
      } ${toneClasses} ${isWarning ? 'animate-pulse' : ''}`}
      title={
        quality.warningMessage ||
        `Network quality: ${quality.label}${summaryMetrics ? ` (${summaryMetrics})` : ''}`
      }
      aria-label={`Call network quality: ${quality.label}${summaryMetrics ? `, ${summaryMetrics}` : ''}`}
    >
      {quality.level === 'offline' ? (
        <WifiOff className="w-3 h-3 text-rose-300 shrink-0" />
      ) : (
        <span className="inline-flex items-end gap-[1.5px] h-3 shrink-0" aria-hidden="true">
          {[1, 2, 3, 4].map((bar) => (
            <span
              key={bar}
              className={`w-[2.5px] rounded-full transition-colors ${
                bar <= activeBars ? barColor : 'bg-white/20'
              } ${
                bar === 1
                  ? 'h-1.5'
                  : bar === 2
                  ? 'h-2'
                  : bar === 3
                  ? 'h-2.5'
                  : 'h-3'
              }`}
            />
          ))}
        </span>
      )}
      <span className="font-sans font-semibold">
        {isWarning ? quality.label : summaryMetrics || quality.label}
      </span>
      {isWarning && summaryMetrics && (
        <span className="hidden sm:inline opacity-90">({summaryMetrics})</span>
      )}
    </button>
  );
}

export function AudioCallOverlay({
  roomName,
  isInCall,
  callType = 'audio',
  isConnecting,
  callDuration,
  isMuted,
  isDeafened,
  isVideoEnabled = false,
  facingMode = 'user',
  localAudioLevel,
  remoteAudioLevels,
  localStream = null,
  remoteStreams = {},
  callParticipants,
  allUsers,
  currentUserId,
  hasLocalAudioTrack = true,
  audioPlaybackBlocked = false,
  availableMics = [],
  selectedMicId = '',
  availableSpeakers = [],
  selectedSpeakerId = '',
  peerConnectionStates = {},
  callQuality,
  isRecordingCall = false,
  recordingDuration = 0,
  isTranscriptionEnabled = false,
  liveTranscriptSegments = [],
  interimTranscript = '',
  speechRecognitionSupported = false,
  onToggleMute,
  onToggleDeafen,
  onToggleVideo,
  onSwitchCamera,
  onRetryMic,
  onSwitchMic,
  onSwitchSpeaker,
  onResumeAudio,
  onToggleRecording,
  onToggleTranscription,
  onGenerateCallInsights,
  onHangup,
  onOpenMicTest,
}: AudioCallOverlayProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [showQualityDetails, setShowQualityDetails] = useState(false);

  const formatRecTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Automatically open full-screen theater when a video call begins
  useEffect(() => {
    if (isInCall && callType === 'video') {
      setIsExpanded(true);
    }
    if (!isInCall && !isConnecting) {
      setIsExpanded(false);
    }
  }, [isInCall, callType, isConnecting]);

  if (!isInCall && !isConnecting) return null;

  const participantsData = callParticipants.map((id) => {
    const found = allUsers.find((u) => u.id === id);
    if (found) return found;
    return {
      id,
      name: id === currentUserId ? 'You' : `User (${id.slice(-4)})`,
      avatarColor: '#00a884',
      deviceType: 'android' as const,
      joinedAt: Date.now(),
      isInCall: true,
    };
  });

  const remoteParticipants = participantsData.filter((p) => p.id !== currentUserId);
  const hasRemotePeers = remoteParticipants.length > 0;
  const localHasVideoTrack =
    isVideoEnabled && !!localStream && localStream.getVideoTracks().some((t) => t.enabled);
  const connectedBluetoothMic = findBluetoothInputDevice(availableMics);
  const activeMicObj = availableMics.find((m) => m.deviceId === selectedMicId);
  const isUsingBluetooth = isBluetoothAudioDevice(activeMicObj);
  const peerStateValues = Object.values(peerConnectionStates);
  const hasFailedPeer = peerStateValues.some((s) => s === 'failed');
  const hasReconnectingPeer = peerStateValues.some((s) => s === 'disconnected');
  const hasConnectedPeer = peerStateValues.some((s) => s === 'connected');
  const peerStatusSummary = !hasRemotePeers
    ? 'Ringing / Waiting...'
    : hasConnectedPeer
    ? 'Audio Connected'
    : hasFailedPeer
    ? 'Failed — Open Call Settings'
    : hasReconnectingPeer
    ? 'Reconnecting ICE...'
    : 'Connecting peer audio...';

  const getDeviceIcon = (deviceType?: string) => {
    switch (deviceType) {
      case 'android':
      case 'mobile':
        return <Smartphone className="w-3 h-3 text-emerald-400" />;
      case 'windows':
      case 'desktop':
        return <Laptop className="w-3 h-3 text-sky-400" />;
      default:
        return <Globe className="w-3 h-3 text-indigo-400" />;
    }
  };

  return (
    <>
      {/* Minimized WhatsApp Android Call Banner */}
      {!isExpanded && (
        <div
          onClick={() => setIsExpanded(true)}
          className="bg-[#005c4b] border-b border-emerald-400/20 px-3 sm:px-6 py-2.5 flex items-center justify-between shadow-lg z-30 cursor-pointer transition-all"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              {callType === 'video' || isVideoEnabled ? (
                <Video className="w-4 h-4 text-white" />
              ) : (
                <Radio className="w-4 h-4 text-white" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-white flex-wrap">
                <span>{callType === 'video' ? 'Video Call' : 'Voice Call'}</span>
                <LiveCallDuration
                  duration={callDuration}
                  isConnecting={isConnecting}
                  variant="banner"
                />
                {callQuality && (
                  <CallQualityBadge
                    quality={callQuality}
                    variant="banner"
                    onClick={() => setIsExpanded(true)}
                  />
                )}
                {isRecordingCall && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-600/90 text-white text-[10px] font-bold flex items-center gap-1 shadow">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    <span>REC {formatRecTime(recordingDuration)}</span>
                  </span>
                )}
                {isTranscriptionEnabled && (
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 text-[10px] font-bold flex items-center gap-1">
                    <Captions className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">CC</span>
                  </span>
                )}
                {isUsingBluetooth && (
                  <span className="px-1.5 py-0.5 rounded-full bg-sky-400/25 border border-sky-300/40 text-[10px] font-bold text-sky-100 flex items-center gap-1">
                    <Bluetooth className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">Earbuds</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-emerald-100/85 truncate max-w-[180px] sm:max-w-xs">
                {peerStatusSummary} · {participantsData.length} in call
              </p>
            </div>
          </div>

          {/* Quick Call Controls */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1.5"
          >
            {audioPlaybackBlocked && onResumeAudio && (
              <button
                type="button"
                onClick={onResumeAudio}
                className="min-h-[36px] px-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#0b141a] text-[11px] font-bold flex items-center gap-1 shadow transition"
                title="Tap to unblock incoming call audio"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Unmute Audio</span>
              </button>
            )}

            {isInCall && !hasLocalAudioTrack && onRetryMic && (
              <button
                type="button"
                onClick={onRetryMic}
                className="min-h-[36px] px-2.5 rounded-full bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-bold flex items-center gap-1 shadow transition"
                title="Microphone unavailable — tap to retry"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Enable Mic</span>
              </button>
            )}

            {isInCall && onToggleRecording && (
              <button
                type="button"
                onClick={onToggleRecording}
                className={`min-h-[40px] min-w-[40px] px-2.5 rounded-full text-xs font-medium flex items-center justify-center transition ${
                  isRecordingCall
                    ? 'bg-rose-600 text-white shadow'
                    : 'bg-black/25 text-emerald-100 hover:bg-black/35'
                }`}
                title={isRecordingCall ? 'Stop recording & generate Gemini summary' : 'Record call for Gemini AI summary'}
              >
                {isRecordingCall ? <Square className="w-3.5 h-3.5 fill-current" /> : <Disc className="w-4 h-4" />}
              </button>
            )}

            {isInCall && onToggleTranscription && (
              <button
                type="button"
                onClick={onToggleTranscription}
                className={`min-h-[40px] min-w-[40px] px-2.5 rounded-full text-xs font-medium flex items-center justify-center transition ${
                  isTranscriptionEnabled
                    ? 'bg-emerald-400 text-[#0b141a] font-bold'
                    : 'bg-black/25 text-emerald-100 hover:bg-black/35'
                }`}
                title={isTranscriptionEnabled ? 'Live transcription active' : 'Enable call transcription for Gemini insights'}
              >
                <Captions className="w-4 h-4" />
              </button>
            )}

            {isInCall &&
              (isRecordingCall || isTranscriptionEnabled || liveTranscriptSegments.length > 0) &&
              onGenerateCallInsights && (
                <button
                  type="button"
                  onClick={onGenerateCallInsights}
                  className="min-h-[40px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold flex items-center gap-1 transition"
                  title="Generate Gemini AI summary & actionable insights"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                  <span className="hidden md:inline">Insights</span>
                </button>
              )}

            {onToggleVideo && (
              <button
                type="button"
                onClick={onToggleVideo}
                className={`min-h-[40px] min-w-[40px] px-2.5 rounded-full text-xs font-medium flex items-center justify-center transition ${
                  isVideoEnabled
                    ? 'bg-white/20 text-white'
                    : 'bg-black/25 text-emerald-100 hover:bg-black/35'
                }`}
                title={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
              >
                {isVideoEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              className={`min-h-[40px] min-w-[40px] px-2.5 rounded-full text-xs font-medium flex items-center justify-center transition ${
                isMuted ? 'bg-rose-500 text-white' : 'bg-black/25 text-white hover:bg-black/35'
              }`}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="min-h-[40px] min-w-[40px] rounded-full bg-black/25 hover:bg-black/35 text-white flex items-center justify-center transition"
              title="Expand Call Screen"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onHangup}
              className="min-h-[40px] min-w-[40px] px-3 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-md transition active:scale-95"
              title="End call"
            >
              <PhoneOff className="w-4 h-4" />
              <span className="hidden sm:inline">End</span>
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Android WhatsApp Voice / Video Call Theater */}
      {isExpanded && (
        <div className="fixed inset-0 z-50 bg-[#0b141a] flex flex-col justify-between overflow-hidden animate-in fade-in duration-200 pt-safe pb-safe">
          {/* Top Call AppBar */}
          <div className="relative z-20 px-4 sm:px-6 pt-4 pb-3 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/45 to-transparent">
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition backdrop-blur-md"
              title="Minimize to chat"
            >
              <Minimize2 className="w-5 h-5" />
            </button>

            <div className="text-center flex flex-col items-center">
              <h3 className="font-bold text-base sm:text-lg text-white truncate max-w-[200px] sm:max-w-sm">
                {roomName}
              </h3>
              <div className="flex items-center justify-center flex-wrap gap-2 text-xs text-slate-300 mt-1">
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-emerald-400" />
                  <span>{callType === 'video' || isVideoEnabled ? 'End-to-end encrypted' : 'Voice Call'}</span>
                </span>
                <LiveCallDuration
                  duration={callDuration}
                  isConnecting={isConnecting}
                  variant="expanded"
                />
                {callQuality && (
                  <CallQualityBadge
                    quality={callQuality}
                    variant="expanded"
                    onClick={() => setShowQualityDetails((prev) => !prev)}
                  />
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenMicTest}
              className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition backdrop-blur-md"
              title="Audio & Mic Diagnostic"
            >
              <Settings2 className="w-5 h-5" />
            </button>
          </div>

          {/* Real-Time Network Quality Telemetry Details or Poor/Fair Network Warning */}
          {callQuality &&
            (showQualityDetails ||
              callQuality.level === 'poor' ||
              callQuality.level === 'offline' ||
              callQuality.level === 'fair') && (
              <div className="relative z-20 px-4 pb-2 flex justify-center">
                <div
                  className={`max-w-xl w-full rounded-2xl px-3.5 py-2 border backdrop-blur-md flex items-center justify-between gap-2.5 text-xs ${
                    callQuality.level === 'offline' || callQuality.level === 'poor'
                      ? 'bg-rose-950/80 border-rose-500/45 text-rose-100'
                      : callQuality.level === 'fair'
                      ? 'bg-amber-950/75 border-amber-500/40 text-amber-100'
                      : 'bg-[#1f2c34]/90 border-white/15 text-slate-200'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        callQuality.level === 'offline' || callQuality.level === 'poor'
                          ? 'text-rose-400'
                          : callQuality.level === 'fair'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-semibold leading-snug">
                        {callQuality.warningMessage ||
                          `Network Quality: ${callQuality.label}`}
                      </p>
                      <p className="text-[11px] font-mono opacity-85 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>
                          Latency:{' '}
                          {callQuality.latencyMs !== null ? `${callQuality.latencyMs} ms` : '—'}
                        </span>
                        <span>
                          Packet Loss:{' '}
                          {callQuality.packetLossPct !== null
                            ? `${callQuality.packetLossPct}%`
                            : '0.0%'}
                        </span>
                        {callQuality.jitterMs !== null && (
                          <span>Jitter: {callQuality.jitterMs} ms</span>
                        )}
                        <span className="font-sans">
                          ({callQuality.source === 'webrtc' ? 'WebRTC Peer Stats' : 'Network Probe'})
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isVideoEnabled &&
                      onToggleVideo &&
                      (callQuality.level === 'poor' || callQuality.level === 'fair') && (
                        <button
                          type="button"
                          onClick={onToggleVideo}
                          className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-semibold transition whitespace-nowrap"
                        >
                          Audio Only
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={onOpenMicTest}
                      className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-semibold transition whitespace-nowrap"
                    >
                      Settings
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* Recording, Transcription & Audio Recovery Toolbar in Expanded Theater */}
          <div className="relative z-20 px-4 pb-2 flex flex-wrap items-center justify-center gap-2">
            {isInCall && onToggleRecording && (
              <button
                type="button"
                onClick={onToggleRecording}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-lg transition border ${
                  isRecordingCall
                    ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                    : 'bg-[#1f2c34]/90 hover:bg-[#2a3942] border-white/15 text-slate-200'
                }`}
                title={
                  isRecordingCall
                    ? 'Stop recording and generate Gemini AI call summary'
                    : 'Record call audio for Gemini AI summary & insights'
                }
              >
                {isRecordingCall ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                    <span>REC · {formatRecTime(recordingDuration)} · Stop</span>
                  </>
                ) : (
                  <>
                    <Disc className="w-3.5 h-3.5 text-rose-400" />
                    <span>Record Call</span>
                  </>
                )}
              </button>
            )}

            {isInCall && onToggleTranscription && (
              <button
                type="button"
                onClick={onToggleTranscription}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-lg transition border ${
                  isTranscriptionEnabled
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#1f2c34]/90 hover:bg-[#2a3942] border-white/15 text-slate-200'
                }`}
                title="Enable live transcription & post-call Gemini AI insights"
              >
                <Captions className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isTranscriptionEnabled ? 'Transcription On' : 'Transcribe'}</span>
              </button>
            )}

            {isInCall &&
              (isRecordingCall || isTranscriptionEnabled || liveTranscriptSegments.length > 0) &&
              onGenerateCallInsights && (
                <button
                  type="button"
                  onClick={onGenerateCallInsights}
                  className="px-3.5 py-1.5 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold flex items-center gap-1.5 shadow-lg transition"
                  title="Generate Gemini AI summary & actionable insights now"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Insights</span>
                </button>
              )}
              {audioPlaybackBlocked && onResumeAudio && (
                <button
                  type="button"
                  onClick={onResumeAudio}
                  className="px-3.5 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#0b141a] text-xs font-bold flex items-center gap-1.5 shadow-lg animate-pulse transition"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Tap to Hear Call Audio</span>
                </button>
              )}

              {hasFailedPeer && (
                <button
                  type="button"
                  onClick={onOpenMicTest}
                  className="px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg transition"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Audio Blocked — Check Call Settings</span>
                </button>
              )}

              {isInCall && !hasLocalAudioTrack && onRetryMic && (
                <button
                  type="button"
                  onClick={onRetryMic}
                  className="px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Listen-Only · Tap to Enable Mic</span>
                </button>
              )}

              {connectedBluetoothMic && onSwitchMic && !isUsingBluetooth && (
                <button
                  type="button"
                  onClick={() => onSwitchMic(connectedBluetoothMic.deviceId)}
                  className="px-3.5 py-1.5 rounded-full bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 text-xs font-semibold flex items-center gap-1.5 shadow-lg transition"
                >
                  <Bluetooth className="w-3.5 h-3.5 text-sky-400" />
                  <span>Use Bluetooth Earbuds</span>
                </button>
              )}

              {isUsingBluetooth && (
                <span className="px-3 py-1 rounded-full bg-sky-500/15 border border-sky-400/35 text-sky-300 text-[11px] font-semibold flex items-center gap-1.5">
                  <Bluetooth className="w-3.5 h-3.5 text-sky-400" />
                  <span className="truncate max-w-[180px]">
                    {activeMicObj?.label || 'Bluetooth Earbuds Active'}
                  </span>
                </span>
              )}

              {availableMics.length > 1 && onSwitchMic && (
                <select
                  value={selectedMicId}
                  onChange={(e) => onSwitchMic(e.target.value)}
                  aria-label="Select call microphone"
                  className="bg-[#1f2c34] border border-white/15 rounded-full px-3 py-1.5 text-xs text-slate-200 outline-none max-w-[210px] truncate"
                >
                  <option value="">Mic: System Default</option>
                  {availableMics.map((mic, idx) => (
                    <option key={mic.deviceId || idx} value={mic.deviceId}>
                      Mic: {formatAudioInputLabel(mic, idx)}
                    </option>
                  ))}
                </select>
              )}

              {availableSpeakers.length > 1 && onSwitchSpeaker && (
                <select
                  value={selectedSpeakerId}
                  onChange={(e) => onSwitchSpeaker(e.target.value)}
                  aria-label="Select call speaker output"
                  className="bg-[#1f2c34] border border-white/15 rounded-full px-3 py-1.5 text-xs text-slate-200 outline-none max-w-[210px] truncate"
                >
                  <option value="">Speaker: Default</option>
                  {availableSpeakers.map((spk, idx) => (
                    <option key={spk.deviceId || idx} value={spk.deviceId}>
                      Out: {formatAudioOutputLabel(spk, idx)}
                    </option>
                  ))}
                </select>
              )}
          </div>

          {/* Main Video / Participant Stage */}
          <div className="relative flex-1 flex items-center justify-center p-3 sm:p-6 overflow-hidden">
            {/* Case 1: Video Call waiting for others (Show local camera full-stage like WhatsApp calling) */}
            {!hasRemotePeers && localHasVideoTrack ? (
              <div className="relative w-full h-full max-w-2xl rounded-3xl overflow-hidden bg-[#111b21] border border-white/10 shadow-2xl">
                <VideoStreamView
                  stream={localStream}
                  muted
                  mirror={facingMode === 'user'}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30 flex flex-col items-center justify-end pb-10 text-center px-4 gap-2">
                  <p className="text-white font-bold text-lg">Calling {roomName}...</p>
                  <LiveCallDuration
                    duration={callDuration}
                    isConnecting={isConnecting}
                    variant="expanded"
                  />
                  <p className="text-xs text-slate-300">
                    Share the room or wait for others to answer the video call
                  </p>
                </div>
              </div>
            ) : (
              /* Case 2: Active Participants Grid (Remote videos or voice avatars) */
              <div
                className={`grid gap-3 w-full h-full max-w-5xl place-items-center ${
                  (hasRemotePeers ? remoteParticipants : participantsData).length <= 1
                    ? 'grid-cols-1'
                    : (hasRemotePeers ? remoteParticipants : participantsData).length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-2 md:grid-cols-3'
                }`}
              >
                {(hasRemotePeers ? remoteParticipants : participantsData).map((participant) => {
                  const isMe = participant.id === currentUserId;
                  const stream = isMe ? localStream : remoteStreams[participant.id] || null;
                  const hasVideoTrack =
                    !!stream &&
                    stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live') &&
                    (isMe ? isVideoEnabled : participant.isVideoEnabled !== false);
                  const audioLevel = isMe
                    ? isMuted
                      ? 0
                      : localAudioLevel
                    : remoteAudioLevels[participant.id] || 0;
                  const isSpeaking = audioLevel > 12;

                  return (
                    <div
                      key={participant.id}
                      className={`relative w-full h-full min-h-[220px] max-h-[68vh] rounded-3xl overflow-hidden flex flex-col items-center justify-center transition-all border ${
                        isSpeaking
                          ? 'bg-[#111b21] border-emerald-400/80 ring-2 ring-emerald-500/30'
                          : 'bg-[#111b21] border-white/10'
                      }`}
                    >
                      {hasVideoTrack && stream ? (
                        <VideoStreamView
                          stream={stream}
                          muted
                          mirror={isMe && facingMode === 'user'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        /* Voice Avatar Fallback Card */
                        <div className="flex flex-col items-center justify-center p-6">
                          <div className="relative mb-4">
                            {isSpeaking && (
                              <div
                                className="absolute inset-0 rounded-full bg-emerald-400/25 animate-ping"
                                style={{ animationDuration: '1.2s' }}
                              />
                            )}
                            <div
                              className="transition-transform"
                              style={{
                                transform: isSpeaking
                                  ? `scale(${1 + Math.min(0.12, audioLevel / 300)})`
                                  : 'scale(1)',
                              }}
                            >
                              <UserAvatar
                                name={participant.name}
                                avatarColor={participant.avatarColor || '#00a884'}
                                avatarUrl={participant.avatarUrl}
                                sizeClass="w-24 h-24 sm:w-28 sm:h-28 shadow-2xl ring-2 ring-white/15"
                                textClass="text-3xl"
                              />
                            </div>
                          </div>

                          <h4 className="font-bold text-white text-base">
                            {participant.name} {isMe && '(You)'}
                          </h4>
                          <p className="text-xs text-slate-400 mt-1">
                            {isSpeaking
                              ? 'Speaking...'
                              : isMe
                              ? isMuted
                                ? 'Mic muted'
                                : 'Mic active'
                              : peerConnectionStates[participant.id] === 'connected'
                              ? 'Audio connected'
                              : peerConnectionStates[participant.id] === 'disconnected'
                              ? 'Reconnecting audio...'
                              : peerConnectionStates[participant.id] === 'failed'
                              ? 'ICE route failed'
                              : hasRemotePeers
                              ? 'Connecting peer audio...'
                              : 'Waiting for others to join...'}
                          </p>
                        </div>
                      )}

                      {/* Participant Bottom Scrim */}
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          {getDeviceIcon(participant.deviceType)}
                          <span className="text-xs font-semibold text-white truncate">
                            {participant.name} {isMe && '(You)'}
                          </span>
                        </div>
                        {(isMe ? isMuted : participant.isMuted) && (
                          <span className="p-1.5 rounded-full bg-rose-500/80 text-white">
                            <MicOff className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Local Picture-in-Picture (PiP) Corner Video Preview when remote participants are visible */}
            {hasRemotePeers && localHasVideoTrack && (
              <div className="absolute bottom-5 right-5 z-30 w-28 h-40 sm:w-36 sm:h-48 rounded-2xl overflow-hidden bg-[#202c33] border-2 border-white/25 shadow-2xl">
                <VideoStreamView
                  stream={localStream}
                  muted
                  mirror={facingMode === 'user'}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-1.5 left-2 text-[10px] font-semibold text-white bg-black/50 px-1.5 py-0.5 rounded">
                  You
                </span>
              </div>
            )}
            {/* Live Transcription Preview Card (Expanded Mode) */}
            {isTranscriptionEnabled && (
              <div className="absolute bottom-3 left-3 right-3 sm:left-auto sm:right-auto sm:max-w-xl w-auto mx-auto z-20 px-4 py-2.5 rounded-2xl bg-[#111b21]/85 border border-emerald-400/25 backdrop-blur-xl shadow-xl space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  <span className="flex items-center gap-1.5">
                    <Captions className="w-3.5 h-3.5 text-[#25d366]" />
                    <span>Live Call Transcription</span>
                  </span>
                  {onGenerateCallInsights && (
                    <button
                      type="button"
                      onClick={onGenerateCallInsights}
                      className="text-[10px] font-bold text-[#00a884] hover:text-[#06cf9c] flex items-center gap-1 normal-case"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Summarize now</span>
                    </button>
                  )}
                </div>
                <div className="text-xs text-slate-100 leading-relaxed max-h-20 overflow-y-auto space-y-0.5">
                  {liveTranscriptSegments.length === 0 && !interimTranscript ? (
                    <p className="text-slate-400 italic text-[11px]">
                      {speechRecognitionSupported
                        ? 'Listening for speech… Gemini AI will summarize & extract action items automatically.'
                        : 'Capturing call audio for Gemini AI transcription & actionable insights…'}
                    </p>
                  ) : (
                    <>
                      {liveTranscriptSegments.slice(-3).map((seg) => (
                        <p key={seg.id}>
                          <span className="font-semibold text-emerald-300">{seg.speaker}: </span>
                          <span>{seg.text}</span>
                        </p>
                      ))}
                      {interimTranscript && (
                        <p className="text-slate-300 italic">{interimTranscript}</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* WhatsApp Android Bottom Call Controls Sheet */}
          <div className="relative z-20 pb-6 pt-3 px-4 flex justify-center bg-gradient-to-t from-black/90 via-black/60 to-transparent">
            <div className="flex items-center justify-center gap-3 sm:gap-5 bg-[#1f2c34]/95 border border-white/10 rounded-full px-5 py-3 shadow-2xl backdrop-blur-xl">
              {/* Flip Camera (Front/Back on Android) */}
              {onSwitchCamera && isVideoEnabled && (
                <button
                  type="button"
                  onClick={onSwitchCamera}
                  className="w-12 h-12 rounded-full bg-[#2a3942] hover:bg-[#374854] text-white flex items-center justify-center transition active:scale-95"
                  title="Flip front/back camera"
                >
                  <SwitchCamera className="w-5 h-5" />
                </button>
              )}

              {/* Toggle Video Camera */}
              {onToggleVideo && (
                <button
                  type="button"
                  onClick={onToggleVideo}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition active:scale-95 ${
                    isVideoEnabled
                      ? 'bg-white text-[#111b21]'
                      : 'bg-[#2a3942] hover:bg-[#374854] text-white'
                  }`}
                  title={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
                >
                  {isVideoEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                </button>
              )}

              {/* Speaker / Deafen */}
              <button
                type="button"
                onClick={onToggleDeafen}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition active:scale-95 ${
                  isDeafened
                    ? 'bg-white text-[#111b21]'
                    : 'bg-[#2a3942] hover:bg-[#374854] text-white'
                }`}
                title={isDeafened ? 'Turn speaker on' : 'Mute incoming audio'}
              >
                {isDeafened ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              {/* Mute Mic with live voice activity ring */}
              <button
                type="button"
                onClick={onToggleMute}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition active:scale-95 ${
                  isMuted
                    ? 'bg-white text-[#111b21]'
                    : localAudioLevel > 8
                    ? 'bg-[#00a884] text-[#0b141a] ring-4 ring-[#00a884]/35'
                    : 'bg-[#2a3942] hover:bg-[#374854] text-white'
                }`}
                title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              >
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              {/* Hangup Red Button */}
              <button
                type="button"
                onClick={() => {
                  setIsExpanded(false);
                  onHangup();
                }}
                className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-lg shadow-rose-600/40 transition"
                title="End call"
              >
                <PhoneOff className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
