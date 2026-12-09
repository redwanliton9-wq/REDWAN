import { useState, useRef, useEffect, useCallback } from 'react';
import { soundEffects, RingtonePlayer } from '../utils/audioEffects.ts';
import {
  ActiveCall,
  CallQualityLevel,
  CallQualityMetrics,
  CallTranscriptSegment,
  NetworkPreference,
  User,
} from '../types/chat.ts';
import {
  blobToBase64,
  CallCapturePayload,
  getSpeechRecognitionConstructor,
  pickSupportedRecordingMimeType,
} from '../utils/callCapture.ts';
import {
  acquireMicrophoneStream,
  createProcessedMicStream,
  findBluetoothInputDevice,
  findMatchingBluetoothOutputId,
  formatMicrophoneError,
  getSavedMicDeviceId,
  getSavedMicSettings,
  getSavedRtcOverrides,
  getSavedSpeakerOutputId,
  isBluetoothAudioDevice,
  listAudioInputDevices,
  listAudioOutputDevices,
  MicSettings,
  ProcessedMicPipeline,
  saveMicDeviceId,
  saveSpeakerOutputId,
} from '../utils/microphone.ts';

interface UseWebRTCProps {
  currentUserId: string;
  currentUserName: string;
  activeCall: ActiveCall | null;
  users: User[];
  sendWS: (msg: any) => void;
  soundEnabled: boolean;
  hdVideoEnabled?: boolean;
  networkPreference?: NetworkPreference;
  autoTranscribeCalls?: boolean;
  signalingLatencyMs?: number | null;
  onMeasureLatency?: () => void;
  onCallDeclined?: (userName: string, roomId: string) => void;
  onCallCaptureReady?: (capture: CallCapturePayload) => void;
}

function getAdaptiveVideoConstraints(
  hdEnabled: boolean,
  networkPref: NetworkPreference,
  facing: 'user' | 'environment'
): MediaTrackConstraints {
  if (networkPref === 'cellular') {
    return {
      facingMode: facing,
      width: { ideal: hdEnabled ? 640 : 480 },
      height: { ideal: hdEnabled ? 360 : 270 },
      frameRate: { ideal: 20, max: 24 },
    };
  }
  return {
    facingMode: facing,
    width: { ideal: hdEnabled ? 1280 : 640 },
    height: { ideal: hdEnabled ? 720 : 360 },
    frameRate: { ideal: 30, max: 30 },
  };
}

async function applyNetworkSenderParameters(
  pc: RTCPeerConnection,
  networkPref: NetworkPreference,
  hdEnabled: boolean
): Promise<void> {
  const isCellular = networkPref === 'cellular';
  const senders = pc.getSenders();
  for (const sender of senders) {
    if (!sender.track) continue;
    try {
      const params = sender.getParameters();
      const encodings =
        params.encodings && params.encodings.length > 0 ? params.encodings : [{}];

      if (sender.track.kind === 'audio') {
        encodings[0] = {
          ...encodings[0],
          maxBitrate: isCellular ? 24_000 : 64_000,
          priority: 'high',
          networkPriority: 'high',
        } as RTCRtpEncodingParameters;
      } else if (sender.track.kind === 'video') {
        encodings[0] = {
          ...encodings[0],
          maxBitrate: isCellular ? 300_000 : hdEnabled ? 1_500_000 : 650_000,
          maxFramerate: isCellular ? 20 : 30,
          scaleResolutionDownBy: isCellular ? 1.5 : 1,
        };
        (params as any).degradationPreference = isCellular
          ? 'maintain-framerate'
          : 'balanced';
      }

      params.encodings = encodings;
      await sender.setParameters(params).catch(async () => {
        const safeParams = sender.getParameters();
        const safeEnc =
          safeParams.encodings && safeParams.encodings.length > 0
            ? safeParams.encodings
            : [{}];
        if (sender.track?.kind === 'audio') {
          safeEnc[0] = {
            ...safeEnc[0],
            maxBitrate: isCellular ? 24_000 : 64_000,
          };
        } else if (sender.track?.kind === 'video') {
          safeEnc[0] = {
            ...safeEnc[0],
            maxBitrate: isCellular ? 300_000 : hdEnabled ? 1_500_000 : 650_000,
            maxFramerate: isCellular ? 20 : 30,
          };
        }
        safeParams.encodings = safeEnc;
        await sender.setParameters(safeParams).catch(() => {});
      });
    } catch {
      // Ignore unsupported sender parameter errors cleanly
    }
  }
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

let htmlAudioUnlocked = false;
function unlockHtmlAudioPlayback(): void {
  if (htmlAudioUnlocked || typeof document === 'undefined') return;
  try {
    const audio = new Audio(
      'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'
    );
    audio.volume = 0.001;
    audio.muted = false;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          htmlAudioUnlocked = true;
          audio.pause();
          audio.remove();
        })
        .catch(() => {
          audio.remove();
        });
    }
  } catch {
    // Ignore autoplay unlock errors
  }
}

export function useWebRTC({
  currentUserId,
  currentUserName,
  activeCall,
  sendWS,
  soundEnabled,
  hdVideoEnabled = true,
  networkPreference = 'wifi',
  autoTranscribeCalls = false,
  signalingLatencyMs = null,
  onMeasureLatency,
  onCallDeclined,
  onCallCaptureReady,
}: UseWebRTCProps) {
  const [isInCall, setIsInCall] = useState(false);
  const [callType, setCallType] = useState<'audio' | 'video'>('audio');
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isConnecting, setIsConnecting] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [remoteAudioLevels, setRemoteAudioLevels] = useState<Record<string, number>>({});
  const [micError, setMicError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerConnectionStates, setPeerConnectionStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [hasLocalAudioTrack, setHasLocalAudioTrack] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [availableMics, setAvailableMics] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>(() => getSavedMicDeviceId());
  const [availableSpeakers, setAvailableSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>(() => getSavedSpeakerOutputId());
  const [isUsingBluetoothMic, setIsUsingBluetoothMic] = useState(false);

  // Incoming call state (when call is active in room and user is not yet joined)
  const [hasIncomingCallPrompt, setHasIncomingCallPrompt] = useState(false);

  // Call recording & live transcription state
  const [isRecordingCall, setIsRecordingCall] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [isTranscriptionEnabled, setIsTranscriptionEnabled] = useState(false);
  const [liveTranscriptSegments, setLiveTranscriptSegments] = useState<CallTranscriptSegment[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const speechRecognitionSupported = Boolean(getSpeechRecognitionConstructor());

  // Real-time Call Quality Telemetry (Packet Loss / Latency / Jitter)
  const [callQuality, setCallQuality] = useState<CallQualityMetrics>({
    level: 'excellent',
    label: 'Checking...',
    latencyMs: null,
    packetLossPct: null,
    jitterMs: null,
    source: 'network',
    warningMessage: null,
    updatedAt: Date.now(),
  });

  const localStreamRef = useRef<MediaStream | null>(null);
  const rawMicStreamRef = useRef<MediaStream | null>(null);
  const micPipelineRef = useRef<ProcessedMicPipeline | null>(null);
  const lastAudioSettingsRef = useRef<MicSettings>(getSavedMicSettings());
  const baseIceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const activeRoomIdRef = useRef<string>('');
  const activeCallRef = useRef<ActiveCall | null>(activeCall);
  const isInCallRef = useRef<boolean>(false);
  const isConnectingRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const isDeafenedRef = useRef<boolean>(false);
  const currentUserIdRef = useRef<string>(currentUserId);
  const currentUserNameRef = useRef<string>(currentUserName);
  currentUserNameRef.current = currentUserName;
  const networkPreferenceRef = useRef<NetworkPreference>(networkPreference);
  const hdVideoEnabledRef = useRef<boolean>(hdVideoEnabled);
  const autoTranscribeCallsRef = useRef<boolean>(autoTranscribeCalls);
  autoTranscribeCallsRef.current = autoTranscribeCalls;
  const signalingLatencyRef = useRef<number | null>(signalingLatencyMs);
  signalingLatencyRef.current = signalingLatencyMs;
  const onMeasureLatencyRef = useRef(onMeasureLatency);
  onMeasureLatencyRef.current = onMeasureLatency;
  const selectedSpeakerIdRef = useRef<string>(selectedSpeakerId);
  const outputVolumeRef = useRef<number>(getSavedMicSettings().outputVolume);
  const knownBluetoothIdRef = useRef<string>('');
  const switchMicrophoneRef = useRef<((deviceId?: string) => Promise<boolean>) | null>(null);
  const onCallDeclinedRef = useRef(onCallDeclined);
  onCallDeclinedRef.current = onCallDeclined;
  const onCallCaptureReadyRef = useRef(onCallCaptureReady);
  onCallCaptureReadyRef.current = onCallCaptureReady;
  const prevRtpStatsRef = useRef<
    Map<string, { packetsReceived: number; packetsLost: number }>
  >(new Map());

  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const pendingOffersRef = useRef<Map<string, Array<{ roomId: string; sdp: RTCSessionDescriptionInit }>>>(
    new Map()
  );
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const remoteAudioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const iceRestartAttemptsRef = useRef<Map<string, number>>(new Map());
  const disconnectTimerRef = useRef<Map<string, number>>(new Map());
  const rtcConfigPromiseRef = useRef<Promise<void> | null>(null);
  const audioHostRef = useRef<HTMLDivElement | null>(null);
  const ringtonePlayerRef = useRef<RingtonePlayer>(new RingtonePlayer());
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const localAudioCtxRef = useRef<AudioContext | null>(null);
  const remoteAnalysersRef = useRef<Map<string, AnalyserNode>>(new Map());
  const remoteAudioCtxsRef = useRef<Map<string, AudioContext>>(new Map());
  const animationFrameRef = useRef<number | null>(null);
  const callTimerRef = useRef<number | null>(null);
  const callStartedAtRef = useRef<number | null>(null);
  const callDurationRef = useRef<number>(0);
  const callTypeRef = useRef<'audio' | 'video'>('audio');

  // Call recording & transcription internals
  const mixerCtxRef = useRef<AudioContext | null>(null);
  const mixerDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const mixedStreamIdsRef = useRef<Set<string>>(new Set());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingMimeTypeRef = useRef<string>('audio/webm');
  const recordingTimerRef = useRef<number | null>(null);
  const recordingStartedAtRef = useRef<number | null>(null);
  const speechRecognitionRef = useRef<any | null>(null);
  const isRecordingCallRef = useRef<boolean>(false);
  const isTranscriptionEnabledRef = useRef<boolean>(false);
  const wasRecordedThisCallRef = useRef<boolean>(false);
  const wasTranscribedThisCallRef = useRef<boolean>(false);
  const captureEmittedRef = useRef<boolean>(false);
  const liveTranscriptSegmentsRef = useRef<CallTranscriptSegment[]>([]);
  const interimTranscriptRef = useRef<string>('');

  callDurationRef.current = callDuration;
  callTypeRef.current = callType;
  isRecordingCallRef.current = isRecordingCall;
  isTranscriptionEnabledRef.current = isTranscriptionEnabled;
  liveTranscriptSegmentsRef.current = liveTranscriptSegments;
  interimTranscriptRef.current = interimTranscript;

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    isInCallRef.current = isInCall;
  }, [isInCall]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isDeafenedRef.current = isDeafened;
  }, [isDeafened]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    selectedSpeakerIdRef.current = selectedSpeakerId;
  }, [selectedSpeakerId]);

  const getOrCreateAudioHost = useCallback(() => {
    if (audioHostRef.current && document.body.contains(audioHostRef.current)) {
      return audioHostRef.current;
    }
    const host = document.createElement('div');
    host.setAttribute('data-redtext-audio-host', 'true');
    host.style.position = 'fixed';
    host.style.width = '0';
    host.style.height = '0';
    host.style.overflow = 'hidden';
    host.style.pointerEvents = 'none';
    host.style.opacity = '0';
    document.body.appendChild(host);
    audioHostRef.current = host;
    return host;
  }, []);

  const buildRtcConfiguration = useCallback((): RTCConfiguration => {
    const overrides = getSavedRtcOverrides();
    const servers: RTCIceServer[] = [...baseIceServersRef.current];

    if (overrides.customTurnUrl) {
      servers.unshift({
        urls: overrides.customTurnUrl,
        ...(overrides.customTurnUsername ? { username: overrides.customTurnUsername } : {}),
        ...(overrides.customTurnCredential ? { credential: overrides.customTurnCredential } : {}),
      });
    }

    const hasAnyTurn = servers.some((s) => {
      const list = Array.isArray(s.urls) ? s.urls : [s.urls];
      return list.some((u) => /^turns?:/i.test(String(u)));
    });

    return {
      iceServers: servers,
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
      iceCandidatePoolSize: networkPreferenceRef.current === 'cellular' ? 4 : 2,
      ...(overrides.forceTurnRelay && hasAnyTurn ? { iceTransportPolicy: 'relay' as const } : {}),
    };
  }, []);

  const ensureRtcConfigReady = useCallback(async () => {
    if (!rtcConfigPromiseRef.current) return;
    await Promise.race([
      rtcConfigPromiseRef.current,
      new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
    ]);
  }, []);

  useEffect(() => {
    networkPreferenceRef.current = networkPreference;
    hdVideoEnabledRef.current = hdVideoEnabled;

    if (!isInCallRef.current) return;

    for (const pc of peerConnectionsRef.current.values()) {
      applyNetworkSenderParameters(pc, networkPreference, hdVideoEnabled);
    }
    const videoTrack = localStreamRef.current?.getVideoTracks()[0];
    if (videoTrack && typeof videoTrack.applyConstraints === 'function') {
      videoTrack
        .applyConstraints(
          getAdaptiveVideoConstraints(hdVideoEnabled, networkPreference, facingMode)
        )
        .catch(() => {});
    }
  }, [networkPreference, hdVideoEnabled, facingMode]);

  const refreshAvailableDevices = useCallback(async () => {
    const [mics, speakers] = await Promise.all([
      listAudioInputDevices(),
      listAudioOutputDevices(),
    ]);
    setAvailableMics(mics);
    setAvailableSpeakers(speakers);
    return { mics, speakers };
  }, []);

  const applySinkIdToAllRemoteAudio = useCallback(async (sinkId: string) => {
    for (const el of remoteAudioElementsRef.current.values()) {
      if (typeof (el as any).setSinkId === 'function') {
        try {
          await (el as any).setSinkId(sinkId || '');
        } catch {
          // Ignore devices/browsers that reject specific sinkIds
        }
      }
    }
  }, []);

  const switchSpeaker = useCallback(
    async (deviceId: string) => {
      setSelectedSpeakerId(deviceId);
      selectedSpeakerIdRef.current = deviceId;
      saveSpeakerOutputId(deviceId);
      await applySinkIdToAllRemoteAudio(deviceId);
    },
    [applySinkIdToAllRemoteAudio]
  );

  useEffect(() => {
    refreshAvailableDevices();
    const configPromise = fetch('/api/rtc-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          baseIceServersRef.current = data.iceServers;
        }
      })
      .catch(() => {})
      .then(() => undefined);
    rtcConfigPromiseRef.current = configPromise;

    const handleMicSettingsUpdated = (evt: Event) => {
      const detail = (evt as CustomEvent<MicSettings>)?.detail;
      if (!detail) return;

      outputVolumeRef.current = detail.outputVolume;
      for (const el of remoteAudioElementsRef.current.values()) {
        el.volume = Math.min(1, Math.max(0.05, detail.outputVolume));
      }

      if (micPipelineRef.current) {
        micPipelineRef.current.setGain(detail.micGain);
        const hz =
          detail.preset === 'noisy_room' ? 120 : detail.preset === 'studio' ? 40 : 85;
        micPipelineRef.current.setHighPass(hz);
      }

      const prev = lastAudioSettingsRef.current;
      const hardwareOrDspModeChanged =
        prev.echoCancellation !== detail.echoCancellation ||
        prev.noiseSuppression !== detail.noiseSuppression ||
        prev.autoGainControl !== detail.autoGainControl ||
        prev.dspEnabled !== detail.dspEnabled;

      const onlyConstraintsChanged =
        !hardwareOrDspModeChanged ? false : prev.dspEnabled === detail.dspEnabled;

      lastAudioSettingsRef.current = detail;

      if (hardwareOrDspModeChanged && isInCallRef.current) {
        if (!onlyConstraintsChanged && switchMicrophoneRef.current) {
          switchMicrophoneRef.current();
        } else if (rawMicStreamRef.current) {
          const rawTrack = rawMicStreamRef.current.getAudioTracks()[0];
          if (rawTrack && typeof rawTrack.applyConstraints === 'function') {
            rawTrack
              .applyConstraints({
                echoCancellation: detail.echoCancellation,
                noiseSuppression: detail.noiseSuppression,
                autoGainControl: detail.autoGainControl,
              })
              .catch(() => {});
          }
        }
      }
    };

    const handleSpeakerUpdated = (evt: Event) => {
      const sinkId = typeof (evt as CustomEvent<string>)?.detail === 'string'
        ? (evt as CustomEvent<string>).detail
        : getSavedSpeakerOutputId();
      setSelectedSpeakerId(sinkId);
      selectedSpeakerIdRef.current = sinkId;
      applySinkIdToAllRemoteAudio(sinkId);
    };

    window.addEventListener('redtext_mic_settings_updated', handleMicSettingsUpdated);
    window.addEventListener('redtext_speaker_output_updated', handleSpeakerUpdated);

    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices?.addEventListener) {
      return () => {
        window.removeEventListener('redtext_mic_settings_updated', handleMicSettingsUpdated);
        window.removeEventListener('redtext_speaker_output_updated', handleSpeakerUpdated);
      };
    }

    const handleDeviceChange = async () => {
      const prevBtId = knownBluetoothIdRef.current;
      const { mics } = await refreshAvailableDevices();
      const btMic = findBluetoothInputDevice(mics);
      knownBluetoothIdRef.current = btMic?.deviceId || '';

      const settings = getSavedMicSettings();
      if (
        settings.preferBluetoothMic &&
        btMic?.deviceId &&
        btMic.deviceId !== prevBtId &&
        isInCallRef.current &&
        switchMicrophoneRef.current
      ) {
        switchMicrophoneRef.current(btMic.deviceId);
      }
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      window.removeEventListener('redtext_mic_settings_updated', handleMicSettingsUpdated);
      window.removeEventListener('redtext_speaker_output_updated', handleSpeakerUpdated);
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      if (audioHostRef.current) {
        audioHostRef.current.remove();
        audioHostRef.current = null;
      }
    };
  }, [applySinkIdToAllRemoteAudio, refreshAvailableDevices]);

  // Ringtone handling when call is initiated by another user in the room
  useEffect(() => {
    if (activeCall && !isInCall && activeCall.callerId !== currentUserId) {
      setHasIncomingCallPrompt(true);
      if (soundEnabled) {
        ringtonePlayerRef.current.start();
      }
    } else {
      setHasIncomingCallPrompt(false);
      ringtonePlayerRef.current.stop();
    }

    return () => {
      ringtonePlayerRef.current.stop();
    };
  }, [activeCall, isInCall, currentUserId, soundEnabled]);

  const startAudioLevelLoop = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    const updateLevels = () => {
      if (localAnalyserRef.current && !isMutedRef.current) {
        const dataArray = new Uint8Array(localAnalyserRef.current.frequencyBinCount);
        localAnalyserRef.current.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        setLocalAudioLevel(Math.min(100, Math.round((avg / 96) * 100)));
      } else {
        setLocalAudioLevel(0);
      }

      const newRemoteLevels: Record<string, number> = {};
      for (const [peerId, analyser] of remoteAnalysersRef.current.entries()) {
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        newRemoteLevels[peerId] = Math.min(100, Math.round((avg / 96) * 100));
      }
      setRemoteAudioLevels(newRemoteLevels);

      animationFrameRef.current = requestAnimationFrame(updateLevels);
    };

    updateLevels();
  }, []);

  useEffect(() => {
    if (!isInCall) {
      callStartedAtRef.current = null;
      setCallDuration(0);
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
      return;
    }

    if (!callStartedAtRef.current) {
      callStartedAtRef.current = Date.now();
    }

    const syncDuration = () => {
      if (!callStartedAtRef.current) return;
      const elapsedSeconds = Math.max(
        0,
        Math.floor((Date.now() - callStartedAtRef.current) / 1000)
      );
      setCallDuration((prev) => (prev === elapsedSeconds ? prev : elapsedSeconds));
    };

    syncDuration();
    callTimerRef.current = window.setInterval(syncDuration, 500);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDuration();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
    };
  }, [isInCall]);

  // Real-time Call Quality Polling (WebRTC getStats() during calls + signaling/network probe before calls)
  useEffect(() => {
    const evaluateMetrics = async () => {
      const now = Date.now();
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      const navConn = typeof navigator !== 'undefined' ? (navigator as any).connection : undefined;
      const effectiveType: string | undefined = navConn?.effectiveType;
      const navRtt: number | null =
        typeof navConn?.rtt === 'number' && navConn.rtt > 0 ? Math.round(navConn.rtt) : null;

      if (!isOnline) {
        setCallQuality({
          level: 'offline',
          label: 'Offline',
          latencyMs: null,
          packetLossPct: null,
          jitterMs: null,
          source: 'network',
          warningMessage:
            'No internet connection detected. Check Wi-Fi or mobile data before continuing the call.',
          updatedAt: now,
        });
        return;
      }

      const peerEntries = Array.from(peerConnectionsRef.current.entries());
      const hasFailedOrDisconnected = peerEntries.some(
        ([, pc]) => pc.connectionState === 'failed' || pc.connectionState === 'disconnected'
      );

      let measuredRttMs: number | null = null;
      let measuredLossPct: number | null = null;
      let measuredJitterMs: number | null = null;
      let usedWebRtcStats = false;

      if (isInCallRef.current && peerEntries.length > 0) {
        const rttSamples: number[] = [];
        const jitterSamples: number[] = [];
        let intervalReceived = 0;
        let intervalLost = 0;
        let cumulativeReceived = 0;
        let cumulativeLost = 0;
        const fractionLossSamples: number[] = [];

        await Promise.all(
          peerEntries.map(async ([peerId, pc]) => {
            try {
              const stats = await pc.getStats();
              let peerRx = 0;
              let peerLost = 0;

              stats.forEach((report: any) => {
                if (
                  report.type === 'candidate-pair' &&
                  (report.state === 'succeeded' || report.nominated) &&
                  typeof report.currentRoundTripTime === 'number'
                ) {
                  rttSamples.push(Math.max(1, Math.round(report.currentRoundTripTime * 1000)));
                } else if (report.type === 'remote-inbound-rtp') {
                  if (typeof report.roundTripTime === 'number') {
                    rttSamples.push(Math.max(1, Math.round(report.roundTripTime * 1000)));
                  }
                  if (typeof report.fractionLost === 'number') {
                    fractionLossSamples.push(Math.max(0, report.fractionLost * 100));
                  }
                } else if (report.type === 'inbound-rtp' && (report.kind === 'audio' || report.kind === 'video')) {
                  if (typeof report.packetsReceived === 'number') {
                    peerRx += report.packetsReceived;
                  }
                  if (typeof report.packetsLost === 'number' && report.packetsLost > 0) {
                    peerLost += report.packetsLost;
                  }
                  if (typeof report.jitter === 'number') {
                    jitterSamples.push(Math.max(0, Math.round(report.jitter * 1000)));
                  }
                }
              });

              if (peerRx > 0 || peerLost > 0) {
                const prev = prevRtpStatsRef.current.get(peerId);
                if (prev) {
                  const dRx = Math.max(0, peerRx - prev.packetsReceived);
                  const dLost = Math.max(0, peerLost - prev.packetsLost);
                  intervalReceived += dRx;
                  intervalLost += dLost;
                }
                cumulativeReceived += peerRx;
                cumulativeLost += peerLost;
                prevRtpStatsRef.current.set(peerId, {
                  packetsReceived: peerRx,
                  packetsLost: peerLost,
                });
              }
            } catch {
              // Ignore transient getStats error on closing peer
            }
          })
        );

        if (rttSamples.length > 0) {
          measuredRttMs = Math.max(...rttSamples);
          usedWebRtcStats = true;
        }
        if (jitterSamples.length > 0) {
          measuredJitterMs = Math.max(...jitterSamples);
          usedWebRtcStats = true;
        }
        if (intervalReceived + intervalLost > 0) {
          measuredLossPct = Number(
            ((intervalLost / (intervalReceived + intervalLost)) * 100).toFixed(1)
          );
          usedWebRtcStats = true;
        } else if (fractionLossSamples.length > 0) {
          measuredLossPct = Number(Math.max(...fractionLossSamples).toFixed(1));
          usedWebRtcStats = true;
        } else if (cumulativeReceived + cumulativeLost > 0) {
          measuredLossPct = Number(
            ((cumulativeLost / (cumulativeReceived + cumulativeLost)) * 100).toFixed(1)
          );
          usedWebRtcStats = true;
        }
      }

      const fallbackLatency =
        measuredRttMs ?? signalingLatencyRef.current ?? navRtt ?? null;
      const effectiveSource: 'webrtc' | 'signaling' | 'network' = usedWebRtcStats
        ? 'webrtc'
        : signalingLatencyRef.current !== null
        ? 'signaling'
        : 'network';

      const isSlowRadio = effectiveType === 'slow-2g' || effectiveType === '2g';
      const isModerateRadio = effectiveType === '3g';

      let level: CallQualityLevel = 'excellent';
      let label = 'Excellent';
      let warningMessage: string | null = null;

      if (
        hasFailedOrDisconnected ||
        isSlowRadio ||
        (measuredLossPct !== null && measuredLossPct >= 5) ||
        (fallbackLatency !== null && fallbackLatency >= 300) ||
        (measuredJitterMs !== null && measuredJitterMs >= 60)
      ) {
        level = 'poor';
        label = 'Poor Network';
        const reasons: string[] = [];
        if (hasFailedOrDisconnected) reasons.push('peer ICE route unstable');
        if (fallbackLatency !== null && fallbackLatency >= 300) {
          reasons.push(`${fallbackLatency} ms latency`);
        }
        if (measuredLossPct !== null && measuredLossPct >= 5) {
          reasons.push(`${measuredLossPct}% packet loss`);
        }
        if (isSlowRadio) {
          reasons.push(`${effectiveType?.toUpperCase()} connection`);
        }
        warningMessage = `Poor connection (${reasons.join(' · ') || 'high lag'}). Audio or video may cut out — switch to Wi-Fi or enable Cellular Data Saver in Call Settings.`;
      } else if (
        isModerateRadio ||
        (measuredLossPct !== null && measuredLossPct >= 2) ||
        (fallbackLatency !== null && fallbackLatency >= 160) ||
        (measuredJitterMs !== null && measuredJitterMs >= 30)
      ) {
        level = 'fair';
        label = 'Fair Network';
        const details: string[] = [];
        if (fallbackLatency !== null) details.push(`${fallbackLatency} ms latency`);
        if (measuredLossPct !== null && measuredLossPct > 0) {
          details.push(`${measuredLossPct}% loss`);
        }
        warningMessage = `Unstable network (${details.join(' · ') || 'moderate jitter'}). Turning off HD video can improve voice clarity.`;
      } else if (
        (fallbackLatency !== null && fallbackLatency >= 85) ||
        (measuredLossPct !== null && measuredLossPct >= 0.5)
      ) {
        level = 'good';
        label = 'Good';
      } else if (fallbackLatency !== null || measuredLossPct !== null) {
        level = 'excellent';
        label = 'Excellent';
      } else {
        level = 'good';
        label = 'Measuring...';
      }

      setCallQuality({
        level,
        label,
        latencyMs: fallbackLatency,
        packetLossPct: measuredLossPct,
        jitterMs: measuredJitterMs,
        source: effectiveSource,
        warningMessage,
        updatedAt: now,
      });
    };

    void evaluateMetrics();

    // Poll every 1.5s during an active/connecting call, or every 5s pre-call (e.g., incoming call prompt)
    const pollMs = isInCall || isConnecting ? 1500 : 5000;
    let probeTick = 0;
    const intervalId = window.setInterval(() => {
      probeTick += 1;
      if ((isInCall || isConnecting) && probeTick % 2 === 0) {
        onMeasureLatencyRef.current?.();
      } else if (!isInCall && !isConnecting && hasIncomingCallPrompt) {
        onMeasureLatencyRef.current?.();
      }
      void evaluateMetrics();
    }, pollMs);

    const handleOnlineChange = () => {
      void evaluateMetrics();
    };
    window.addEventListener('online', handleOnlineChange);
    window.addEventListener('offline', handleOnlineChange);
    const navConn = typeof navigator !== 'undefined' ? (navigator as any).connection : undefined;
    navConn?.addEventListener?.('change', handleOnlineChange);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('online', handleOnlineChange);
      window.removeEventListener('offline', handleOnlineChange);
      navConn?.removeEventListener?.('change', handleOnlineChange);
    };
  }, [isInCall, isConnecting, hasIncomingCallPrompt, signalingLatencyMs, peerConnectionStates]);

  // --- Call Recording & Live Transcription Helpers ---
  const connectStreamToMixer = useCallback((stream: MediaStream | null | undefined, key: string) => {
    if (!stream || !mixerCtxRef.current || !mixerDestRef.current) return;
    if (stream.getAudioTracks().length === 0) return;
    const trackKey = `${key}:${stream.id}:${stream.getAudioTracks().map((t) => t.id).join(',')}`;
    if (mixedStreamIdsRef.current.has(trackKey)) return;
    try {
      const source = mixerCtxRef.current.createMediaStreamSource(stream);
      source.connect(mixerDestRef.current);
      mixedStreamIdsRef.current.add(trackKey);
    } catch (err) {
      console.warn('Could not route audio stream into call recorder mixer:', err);
    }
  }, []);

  const ensureAudioCaptureRunning = useCallback(() => {
    if (!isInCallRef.current) return;
    if (typeof MediaRecorder === 'undefined') return;

    if (!mixerCtxRef.current || !mixerDestRef.current) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx: AudioContext = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const dest = ctx.createMediaStreamDestination();
      mixerCtxRef.current = ctx;
      mixerDestRef.current = dest;
      mixedStreamIdsRef.current.clear();
    } else if (mixerCtxRef.current.state === 'suspended') {
      mixerCtxRef.current.resume().catch(() => {});
    }

    if (localStreamRef.current) {
      connectStreamToMixer(localStreamRef.current, 'local');
    }
    for (const [peerId, audioEl] of remoteAudioElementsRef.current.entries()) {
      const remoteObj = audioEl.srcObject as MediaStream | null;
      if (remoteObj) {
        connectStreamToMixer(remoteObj, `remote:${peerId}`);
      }
    }

    if (!mediaRecorderRef.current && mixerDestRef.current) {
      try {
        const mimeType = pickSupportedRecordingMimeType();
        recordingMimeTypeRef.current = mimeType;
        recordedChunksRef.current = [];
        const recorder = new MediaRecorder(mixerDestRef.current.stream, {
          mimeType,
          audioBitsPerSecond: 32000,
        });
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
          }
        };
        recorder.start(1000);
        mediaRecorderRef.current = recorder;
      } catch (err) {
        console.warn('Failed to start call MediaRecorder:', err);
      }
    }
  }, [connectStreamToMixer]);

  // Keep newly joined remote streams wired into the active call mixer
  useEffect(() => {
    if (!isInCall || (!isRecordingCall && !isTranscriptionEnabled)) return;
    ensureAudioCaptureRunning();
    Object.entries(remoteStreams).forEach(([peerId, stream]) => {
      connectStreamToMixer(stream, `remote:${peerId}`);
    });
    if (localStream) {
      connectStreamToMixer(localStream, 'local');
    }
  }, [isInCall, isRecordingCall, isTranscriptionEnabled, remoteStreams, localStream, ensureAudioCaptureRunning, connectStreamToMixer]);

  // Recording elapsed duration timer
  useEffect(() => {
    if (!isRecordingCall) {
      recordingStartedAtRef.current = null;
      setRecordingDuration(0);
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      return;
    }

    if (!recordingStartedAtRef.current) {
      recordingStartedAtRef.current = Date.now();
    }
    recordingTimerRef.current = window.setInterval(() => {
      if (!recordingStartedAtRef.current) return;
      setRecordingDuration(
        Math.max(0, Math.floor((Date.now() - recordingStartedAtRef.current) / 1000))
      );
    }, 500);

    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
    };
  }, [isRecordingCall]);

  // Manage SpeechRecognition live captions while transcription is enabled
  useEffect(() => {
    if (!isInCall || !isTranscriptionEnabled) {
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.onend = null;
          speechRecognitionRef.current.stop();
        } catch {}
        speechRecognitionRef.current = null;
      }
      setInterimTranscript('');
      return;
    }

    ensureAudioCaptureRunning();

    const SpeechRec = getSpeechRecognitionConstructor();
    if (!SpeechRec) {
      return;
    }

    let cancelled = false;
    const startRecognition = () => {
      if (cancelled || !isInCallRef.current || !isTranscriptionEnabledRef.current) return;
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || 'en-US';

        rec.onresult = (event: any) => {
          let interim = '';
          const finals: CallTranscriptSegment[] = [];
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const transcript = (res?.[0]?.transcript || '').trim();
            if (!transcript) continue;
            if (res.isFinal) {
              finals.push({
                id: `seg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
                speaker: currentUserNameRef.current || 'You',
                text: transcript,
                timestamp: Date.now(),
                isFinal: true,
              });
            } else {
              interim = interim ? `${interim} ${transcript}` : transcript;
            }
          }
          if (finals.length > 0) {
            setLiveTranscriptSegments((prev) => [...prev, ...finals].slice(-200));
          }
          setInterimTranscript(interim);
        };

        rec.onerror = (event: any) => {
          if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
            cancelled = true;
          }
        };

        rec.onend = () => {
          if (!cancelled && isInCallRef.current && isTranscriptionEnabledRef.current) {
            window.setTimeout(startRecognition, 350);
          }
        };

        rec.start();
        speechRecognitionRef.current = rec;
      } catch (err) {
        console.warn('SpeechRecognition unavailable, falling back to audio capture:', err);
      }
    };

    startRecognition();

    return () => {
      cancelled = true;
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.onend = null;
          speechRecognitionRef.current.stop();
        } catch {}
        speechRecognitionRef.current = null;
      }
      setInterimTranscript('');
    };
  }, [isInCall, isTranscriptionEnabled, ensureAudioCaptureRunning]);

  const buildTranscriptString = useCallback(() => {
    const lines = liveTranscriptSegmentsRef.current.map(
      (seg) => `${seg.speaker}: ${seg.text}`
    );
    if (interimTranscriptRef.current.trim()) {
      lines.push(`${currentUserNameRef.current || 'You'}: ${interimTranscriptRef.current.trim()}`);
    }
    return lines.join('\n').trim();
  }, []);

  const stopAndCollectRecorderBlob = useCallback(async (): Promise<{
    blob: Blob | null;
    mimeType: string;
  }> => {
    const recorder = mediaRecorderRef.current;
    const mimeType = recorder?.mimeType || recordingMimeTypeRef.current || 'audio/webm';
    if (!recorder) {
      if (recordedChunksRef.current.length === 0) {
        return { blob: null, mimeType };
      }
      const blob = new Blob(recordedChunksRef.current, { type: mimeType });
      return { blob: blob.size > 0 ? blob : null, mimeType };
    }

    mediaRecorderRef.current = null;
    if (recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const prevOnStop = recorder.onstop;
        recorder.onstop = (ev) => {
          if (typeof prevOnStop === 'function') prevOnStop.call(recorder, ev);
          done();
        };
        try {
          recorder.requestData();
        } catch {}
        try {
          recorder.stop();
        } catch {
          done();
        }
        window.setTimeout(done, 1100);
      });
    }

    if (recordedChunksRef.current.length === 0) {
      return { blob: null, mimeType };
    }
    const blob = new Blob(recordedChunksRef.current, { type: mimeType });
    return { blob: blob.size > 0 ? blob : null, mimeType };
  }, []);

  const buildCapturePayloadFromBlob = useCallback(
    async (
      blob: Blob | null,
      mimeType: string,
      roomId: string,
      wasRecorded: boolean,
      wasTranscribed: boolean
    ): Promise<CallCapturePayload> => {
      const transcript = buildTranscriptString();
      let audioBase64: string | undefined;
      let audioUrl: string | undefined;
      if (blob && blob.size > 200) {
        try {
          if (wasRecorded) {
            audioUrl = URL.createObjectURL(blob);
          }
          // Cap inline base64 payload safely under server 25MB limit (~16MB raw blob)
          if (blob.size <= 16 * 1024 * 1024) {
            audioBase64 = await blobToBase64(blob);
          }
        } catch {}
      }
      return {
        roomId: roomId || activeRoomIdRef.current,
        callType: callTypeRef.current,
        durationSeconds: callDurationRef.current,
        transcript,
        audioBase64,
        audioMimeType: mimeType,
        audioUrl,
        wasRecorded,
        wasTranscribed,
      };
    },
    [buildTranscriptString]
  );

  const toggleCallRecording = useCallback(async () => {
    if (!isInCallRef.current) return;
    if (!isRecordingCallRef.current) {
      wasRecordedThisCallRef.current = true;
      captureEmittedRef.current = false;
      setIsRecordingCall(true);
      isRecordingCallRef.current = true;
      ensureAudioCaptureRunning();
      return;
    }

    // Stop recording mid-call and generate Gemini AI insights from recorded audio
    setIsRecordingCall(false);
    isRecordingCallRef.current = false;
    const targetRoomId = activeRoomIdRef.current;
    const { blob, mimeType } = await stopAndCollectRecorderBlob();

    if (mixerCtxRef.current && !isTranscriptionEnabledRef.current) {
      mixerCtxRef.current.close().catch(() => {});
      mixerCtxRef.current = null;
      mixerDestRef.current = null;
      mixedStreamIdsRef.current.clear();
    } else if (isTranscriptionEnabledRef.current && isInCallRef.current) {
      // Restart background audio buffer for ongoing transcription
      recordedChunksRef.current = [];
      ensureAudioCaptureRunning();
    }

    const payload = await buildCapturePayloadFromBlob(
      blob,
      mimeType,
      targetRoomId,
      true,
      wasTranscribedThisCallRef.current
    );
    captureEmittedRef.current = true;
    onCallCaptureReadyRef.current?.(payload);
  }, [buildCapturePayloadFromBlob, ensureAudioCaptureRunning, stopAndCollectRecorderBlob]);

  const toggleTranscription = useCallback(() => {
    if (!isInCallRef.current) return;
    const next = !isTranscriptionEnabledRef.current;
    if (next) {
      wasTranscribedThisCallRef.current = true;
      captureEmittedRef.current = false;
      ensureAudioCaptureRunning();
    }
    setIsTranscriptionEnabled(next);
    isTranscriptionEnabledRef.current = next;
  }, [ensureAudioCaptureRunning]);

  const getCallCaptureSnapshot = useCallback(async (): Promise<CallCapturePayload> => {
    const mimeType =
      mediaRecorderRef.current?.mimeType || recordingMimeTypeRef.current || 'audio/webm';
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.requestData();
        await new Promise((r) => window.setTimeout(r, 120));
      }
    } catch {}
    const blob =
      recordedChunksRef.current.length > 0
        ? new Blob(recordedChunksRef.current, { type: mimeType })
        : null;
    return buildCapturePayloadFromBlob(
      blob,
      mimeType,
      activeRoomIdRef.current,
      wasRecordedThisCallRef.current,
      wasTranscribedThisCallRef.current
    );
  }, [buildCapturePayloadFromBlob]);

  const setupAudioAnalysis = useCallback((stream: MediaStream, isLocal: boolean, peerId?: string) => {
    try {
      if (stream.getAudioTracks().length === 0) return;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;

      if (isLocal && localAudioCtxRef.current) {
        localAudioCtxRef.current.close().catch(() => {});
        localAudioCtxRef.current = null;
        localAnalyserRef.current = null;
      } else if (!isLocal && peerId && remoteAudioCtxsRef.current.has(peerId)) {
        remoteAudioCtxsRef.current.get(peerId)?.close().catch(() => {});
        remoteAudioCtxsRef.current.delete(peerId);
        remoteAnalysersRef.current.delete(peerId);
      }

      const ctx: AudioContext = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      if (isLocal) {
        localAudioCtxRef.current = ctx;
        localAnalyserRef.current = analyser;
      } else if (peerId) {
        remoteAudioCtxsRef.current.set(peerId, ctx);
        remoteAnalysersRef.current.set(peerId, analyser);
      }
    } catch (err) {
      console.warn('Audio analyser setup notice:', err);
    }
  }, []);

  const cleanupPeer = useCallback((peerId: string) => {
    const disconnectTimer = disconnectTimerRef.current.get(peerId);
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      disconnectTimerRef.current.delete(peerId);
    }
    iceRestartAttemptsRef.current.delete(peerId);
    remoteStreamsRef.current.delete(peerId);

    const pc = peerConnectionsRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.close();
      peerConnectionsRef.current.delete(peerId);
    }
    pendingIceCandidatesRef.current.delete(peerId);
    pendingOffersRef.current.delete(peerId);
    prevRtpStatsRef.current.delete(peerId);
    const audioEl = remoteAudioElementsRef.current.get(peerId);
    if (audioEl) {
      audioEl.srcObject = null;
      audioEl.remove();
      remoteAudioElementsRef.current.delete(peerId);
    }
    remoteAnalysersRef.current.delete(peerId);
    const rCtx = remoteAudioCtxsRef.current.get(peerId);
    if (rCtx) {
      rCtx.close().catch(() => {});
      remoteAudioCtxsRef.current.delete(peerId);
    }
    setRemoteStreams((prev) => {
      if (!prev[peerId]) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
    setPeerConnectionStates((prev) => {
      if (!prev[peerId]) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const flushPendingIceCandidates = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceCandidatesRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceCandidatesRef.current.delete(peerId);

    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn('Error flushing queued ICE candidate:', e);
      }
    }
  }, []);

  const resumeRemoteAudio = useCallback(async () => {
    unlockHtmlAudioPlayback();
    let stillBlocked = false;
    for (const audioEl of remoteAudioElementsRef.current.values()) {
      audioEl.muted = isDeafenedRef.current;
      audioEl.volume = Math.min(1, Math.max(0.05, outputVolumeRef.current));
      try {
        await audioEl.play();
      } catch {
        stillBlocked = true;
      }
    }
    if (micPipelineRef.current) {
      await micPipelineRef.current.resume().catch(() => false);
    }
    if (localAudioCtxRef.current?.state === 'suspended') {
      localAudioCtxRef.current.resume().catch(() => {});
    }
    for (const ctx of remoteAudioCtxsRef.current.values()) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }
    setAudioPlaybackBlocked(stillBlocked);
  }, []);

  useEffect(() => {
    if (!audioPlaybackBlocked) return;
    const handleUnlockGesture = () => {
      void resumeRemoteAudio();
    };
    window.addEventListener('pointerdown', handleUnlockGesture, { passive: true });
    window.addEventListener('touchstart', handleUnlockGesture, { passive: true });
    window.addEventListener('keydown', handleUnlockGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlockGesture);
      window.removeEventListener('touchstart', handleUnlockGesture);
      window.removeEventListener('keydown', handleUnlockGesture);
    };
  }, [audioPlaybackBlocked, resumeRemoteAudio]);

  const bindAudioTrackHandlers = useCallback((track: MediaStreamTrack) => {
    track.onended = () => {
      const stillHasLiveAudio =
        !!localStreamRef.current &&
        localStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live');
      setHasLocalAudioTrack(stillHasLiveAudio);
      if (!stillHasLiveAudio && isInCallRef.current) {
        setMicError('Microphone disconnected or stopped. Tap "Enable Mic" to reconnect.');
      }
    };
  }, []);

  const attachDspPipelineHealthGuard = useCallback(
    (pipeline: ProcessedMicPipeline) => {
      const ctx = pipeline.audioContext;
      if (!ctx || pipeline.isPassThrough) return;

      const fallbackToRawMicTrack = async () => {
        if (!isInCallRef.current || !rawMicStreamRef.current) return;
        const rawTrack = rawMicStreamRef.current
          .getAudioTracks()
          .find((t) => t.readyState === 'live');
        if (!rawTrack) return;

        rawTrack.enabled = !isMutedRef.current;
        bindAudioTrackHandlers(rawTrack);

        if (localStreamRef.current) {
          const currentTracks = localStreamRef.current.getAudioTracks();
          if (currentTracks.length === 1 && currentTracks[0].id === rawTrack.id) {
            return;
          }
          currentTracks.forEach((t) => {
            if (t.id !== rawTrack.id) {
              t.onended = null;
              localStreamRef.current?.removeTrack(t);
            }
          });
          localStreamRef.current.addTrack(rawTrack);
          const updated = new MediaStream(localStreamRef.current.getTracks());
          localStreamRef.current = updated;
          setLocalStream(updated);
          setupAudioAnalysis(updated, true);
        }

        for (const pc of peerConnectionsRef.current.values()) {
          const audioTransceiver = pc
            .getTransceivers()
            .find(
              (tr) =>
                tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio'
            );
          if (audioTransceiver?.sender) {
            await audioTransceiver.sender.replaceTrack(rawTrack).catch(() => {});
          }
        }
      };

      ctx.onstatechange = () => {
        if (!isInCallRef.current || micPipelineRef.current !== pipeline) return;
        const state = ctx.state as string;
        if (state === 'suspended' || state === 'interrupted') {
          pipeline.resume().then((resumed) => {
            if (!resumed && isInCallRef.current && micPipelineRef.current === pipeline) {
              void fallbackToRawMicTrack();
            }
          });
        }
      };
    },
    [bindAudioTrackHandlers, setupAudioAnalysis]
  );

  const createPeerConnection = useCallback(
    (peerId: string, isOfferer = true) => {
      const existing = peerConnectionsRef.current.get(peerId);
      if (existing) {
        if (
          existing.signalingState !== 'closed' &&
          existing.connectionState !== 'closed' &&
          existing.connectionState !== 'failed'
        ) {
          return existing;
        }
        cleanupPeer(peerId);
      }

      const pc = new RTCPeerConnection(buildRtcConfiguration());
      peerConnectionsRef.current.set(peerId, pc);
      setPeerConnectionStates((prev) => ({ ...prev, [peerId]: pc.connectionState }));

      const stream = localStreamRef.current;
      const audioTracks = stream
        ? stream.getAudioTracks().filter((t) => t.readyState === 'live')
        : [];
      const videoTracks = stream
        ? stream.getVideoTracks().filter((t) => t.readyState === 'live')
        : [];

      if (stream && audioTracks.length > 0) {
        audioTracks.forEach((track) => {
          pc.addTrack(track, stream);
        });
      } else if (isOfferer) {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch (err) {
          console.warn('Could not add audio transceiver:', err);
        }
      }

      if (stream && videoTracks.length > 0) {
        videoTracks.forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      applyNetworkSenderParameters(
        pc,
        networkPreferenceRef.current,
        hdVideoEnabledRef.current
      );

      pc.onicecandidate = (event) => {
        const targetRoomId = activeCallRef.current?.roomId || activeRoomIdRef.current;
        if (event.candidate && targetRoomId) {
          sendWS({
            type: 'call_ice',
            roomId: targetRoomId,
            targetUserId: peerId,
            candidate: event.candidate,
          });
        }
      };

      const ensureRemoteAudioPlayback = (remoteStream: MediaStream) => {
        if (remoteStream.getAudioTracks().length === 0) return;
        let audioEl = remoteAudioElementsRef.current.get(peerId);
        if (!audioEl) {
          audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          (audioEl as any).playsInline = true;
          getOrCreateAudioHost().appendChild(audioEl);
          remoteAudioElementsRef.current.set(peerId, audioEl);
        }

        if (audioEl.srcObject !== remoteStream) {
          audioEl.srcObject = remoteStream;
        }
        audioEl.muted = isDeafenedRef.current;
        audioEl.volume = Math.min(1, Math.max(0.05, outputVolumeRef.current));

        const targetSinkId = selectedSpeakerIdRef.current;
        if (targetSinkId && typeof (audioEl as any).setSinkId === 'function') {
          (audioEl as any).setSinkId(targetSinkId).catch(() => {});
        }

        if (audioEl.paused) {
          audioEl
            .play()
            .then(() => {
              setAudioPlaybackBlocked(false);
            })
            .catch((e) => {
              console.warn('Autoplay audio blocked, prompting user tap:', e);
              setAudioPlaybackBlocked(true);
            });
        } else {
          setAudioPlaybackBlocked(false);
        }
        setupAudioAnalysis(remoteStream, false, peerId);
      };

      pc.ontrack = (event) => {
        let remoteStream = remoteStreamsRef.current.get(peerId);
        if (event.streams && event.streams[0]) {
          remoteStream = event.streams[0];
        } else {
          if (!remoteStream) {
            remoteStream = new MediaStream();
          }
          if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
            remoteStream.addTrack(event.track);
          }
        }
        remoteStreamsRef.current.set(peerId, remoteStream);

        setRemoteStreams((prev) => ({
          ...prev,
          [peerId]: remoteStream!,
        }));

        if (event.track.kind === 'audio' || remoteStream.getAudioTracks().length > 0) {
          ensureRemoteAudioPlayback(remoteStream);
          event.track.onunmute = () => {
            const latestStream = remoteStreamsRef.current.get(peerId) || remoteStream;
            if (latestStream) {
              ensureRemoteAudioPlayback(latestStream);
            }
          };
        }
      };

      const triggerIceRestart = async () => {
        if (!isInCallRef.current) return;
        const attempts = iceRestartAttemptsRef.current.get(peerId) || 0;
        if (attempts >= 2) return;
        if (pc.signalingState !== 'stable') return;
        iceRestartAttemptsRef.current.set(peerId, attempts + 1);
        try {
          if (typeof pc.restartIce === 'function') {
            pc.restartIce();
          }
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          const targetRoomId = activeCallRef.current?.roomId || activeRoomIdRef.current;
          if (targetRoomId) {
            sendWS({
              type: 'call_offer',
              roomId: targetRoomId,
              targetUserId: peerId,
              sdp: offer,
            });
          }
        } catch (err) {
          console.warn('ICE restart offer error:', err);
        }
      };

      const handleConnectivityState = (state: RTCPeerConnectionState | RTCIceConnectionState) => {
        if (state === 'connected' || state === 'completed') {
          iceRestartAttemptsRef.current.set(peerId, 0);
          const pendingTimer = disconnectTimerRef.current.get(peerId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            disconnectTimerRef.current.delete(peerId);
          }
        } else if (state === 'disconnected') {
          if (!disconnectTimerRef.current.has(peerId)) {
            const timerId = window.setTimeout(() => {
              disconnectTimerRef.current.delete(peerId);
              if (
                pc.connectionState === 'disconnected' ||
                pc.iceConnectionState === 'disconnected'
              ) {
                void triggerIceRestart();
              }
            }, 1500);
            disconnectTimerRef.current.set(peerId, timerId);
          }
        } else if (state === 'failed') {
          const attempts = iceRestartAttemptsRef.current.get(peerId) || 0;
          if (attempts < 2 && isInCallRef.current) {
            void triggerIceRestart();
          } else {
            setMicError(
              'Peer audio route failed on this network. Open Call Settings to check NAT/TURN relay or switch Wi-Fi/Cellular.'
            );
            cleanupPeer(peerId);
          }
        } else if (state === 'closed') {
          cleanupPeer(peerId);
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        setPeerConnectionStates((prev) => ({ ...prev, [peerId]: state }));
        handleConnectivityState(state);
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
          handleConnectivityState(pc.iceConnectionState);
        }
      };

      return pc;
    },
    [buildRtcConfiguration, cleanupPeer, getOrCreateAudioHost, sendWS, setupAudioAnalysis]
  );

  const processOffer = useCallback(
    async (fromUserId: string, roomId: string, sdp: RTCSessionDescriptionInit) => {
      await ensureRtcConfigReady();
      const pc = createPeerConnection(fromUserId, false);
      try {
        if (pc.signalingState !== 'stable') {
          const isPolite = currentUserIdRef.current < fromUserId;
          if (!isPolite) {
            return;
          }
          await pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit);
        }

        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushPendingIceCandidates(fromUserId, pc);

        // Ensure answerer binds its local live audio/video tracks onto the negotiated transceivers before createAnswer()
        const stream = localStreamRef.current;
        if (stream) {
          const localAudioTrack = stream
            .getAudioTracks()
            .find((t) => t.readyState === 'live');
          if (localAudioTrack) {
            const audioTransceiver = pc
              .getTransceivers()
              .find(
                (tr) =>
                  tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio'
              );
            if (audioTransceiver) {
              if (!audioTransceiver.sender.track) {
                await audioTransceiver.sender.replaceTrack(localAudioTrack);
              }
              if (
                audioTransceiver.direction === 'recvonly' ||
                audioTransceiver.direction === 'inactive'
              ) {
                audioTransceiver.direction = 'sendrecv';
              }
            } else {
              pc.addTrack(localAudioTrack, stream);
            }
          }

          const localVideoTrack = stream
            .getVideoTracks()
            .find((t) => t.readyState === 'live');
          if (localVideoTrack) {
            const videoTransceiver = pc
              .getTransceivers()
              .find(
                (tr) =>
                  tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video'
              );
            if (videoTransceiver) {
              if (!videoTransceiver.sender.track) {
                await videoTransceiver.sender.replaceTrack(localVideoTrack);
              }
              if (
                videoTransceiver.direction === 'recvonly' ||
                videoTransceiver.direction === 'inactive'
              ) {
                videoTransceiver.direction = 'sendrecv';
              }
            } else {
              pc.addTrack(localVideoTrack, stream);
            }
          }
        }

        applyNetworkSenderParameters(
          pc,
          networkPreferenceRef.current,
          hdVideoEnabledRef.current
        );

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWS({
          type: 'call_answer',
          roomId,
          targetUserId: fromUserId,
          sdp: answer,
        });
      } catch (e) {
        console.error('Error handling SDP offer:', e);
      }
    },
    [createPeerConnection, ensureRtcConfigReady, flushPendingIceCandidates, sendWS]
  );

  // Start or Join Call (Audio or Video) — NEVER locks out a peer if mic is unavailable/busy!
  const startOrJoinCall = useCallback(
    async (
      roomId: string,
      isJoiningExisting = false,
      requestedCallType: 'audio' | 'video' = 'audio'
    ) => {
      unlockHtmlAudioPlayback();
      setMicError(null);
      setAudioPlaybackBlocked(false);
      isConnectingRef.current = true;
      setIsConnecting(true);
      activeRoomIdRef.current = roomId;
      ringtonePlayerRef.current.stop();
      setHasIncomingCallPrompt(false);

      const stream = new MediaStream();
      let micAcquired = false;
      let actualVideoEnabled = false;
      const notices: string[] = [];
      const micSettings = getSavedMicSettings();
      outputVolumeRef.current = micSettings.outputVolume;

      try {
        const micResult = await acquireMicrophoneStream(
          selectedMicId || undefined,
          null,
          micSettings
        );
        rawMicStreamRef.current = micResult.stream;

        if (micPipelineRef.current) {
          micPipelineRef.current.cleanup();
          micPipelineRef.current = null;
        }
        const highPassHz =
          micSettings.preset === 'noisy_room'
            ? 120
            : micSettings.preset === 'studio'
            ? micResult.isBluetooth
              ? 45
              : 40
            : micResult.isBluetooth
            ? 105
            : 85;

        const pipeline = createProcessedMicStream(
          micResult.stream,
          micSettings.micGain,
          highPassHz,
          micSettings.dspEnabled
        );
        micPipelineRef.current = pipeline;

        const ctxResumed = pipeline.isPassThrough
          ? true
          : await pipeline.resume().catch(() => false);

        setIsUsingBluetoothMic(micResult.isBluetooth);
        if (micResult.isBluetooth && !selectedSpeakerIdRef.current) {
          findMatchingBluetoothOutputId(micResult.actualLabel).then((sinkId) => {
            if (!sinkId) return;
            applySinkIdToAllRemoteAudio(sinkId);
          });
        }

        // Fall back directly to hardware mic track if Web Audio Context remained suspended
        const audioTrack =
          ctxResumed && pipeline.processedStream.getAudioTracks()[0]
            ? pipeline.processedStream.getAudioTracks()[0]
            : micResult.stream.getAudioTracks()[0];

        if (audioTrack) {
          const enabledOnJoin = !micSettings.startMutedOnJoin;
          audioTrack.enabled = enabledOnJoin;
          micResult.stream.getAudioTracks().forEach((t) => {
            t.enabled = enabledOnJoin;
          });
          if (!pipeline.isPassThrough && audioTrack !== micResult.stream.getAudioTracks()[0]) {
            attachDspPipelineHealthGuard(pipeline);
          }
          bindAudioTrackHandlers(audioTrack);
          stream.addTrack(audioTrack);
          micAcquired = true;
          if (micResult.actualDeviceId && micResult.actualDeviceId !== selectedMicId) {
            setSelectedMicId(micResult.actualDeviceId);
            saveMicDeviceId(micResult.actualDeviceId);
          }
        }
      } catch (audioErr: any) {
        console.warn('Microphone unavailable on call join, continuing in Listen-Only mode:', audioErr);
        notices.push(formatMicrophoneError(audioErr));
      }

      if (requestedCallType === 'video') {
        try {
          const videoStream = await navigator.mediaDevices.getUserMedia({
            video: getAdaptiveVideoConstraints(
              hdVideoEnabled,
              networkPreferenceRef.current,
              facingMode
            ),
          });
          const videoTrack = videoStream.getVideoTracks()[0];
          if (videoTrack) {
            stream.addTrack(videoTrack);
            actualVideoEnabled = true;
          }
        } catch (videoErr: any) {
          console.warn('Camera unavailable for video call:', videoErr);
          if (micAcquired) {
            notices.push('Camera unavailable — joined with voice audio.');
          }
        }
      }

      await Promise.all([refreshAvailableDevices(), ensureRtcConfigReady()]);

      const shouldStartMuted = !micAcquired || micSettings.startMutedOnJoin;
      localStreamRef.current = stream;
      setLocalStream(stream);
      setHasLocalAudioTrack(micAcquired);
      setIsVideoEnabled(actualVideoEnabled);
      setCallType(requestedCallType);
      setIsMuted(shouldStartMuted);
      isMutedRef.current = shouldStartMuted;

      if (notices.length > 0) {
        setMicError(
          micAcquired
            ? notices[0]
            : `${notices[0]} You are connected in listen-only mode — fix mic or select another input to speak.`
        );
      }

      if (micAcquired) {
        setupAudioAnalysis(stream, true);
      }
      startAudioLevelLoop();

      isInCallRef.current = true;
      isConnectingRef.current = false;
      setIsInCall(true);
      setIsConnecting(false);

      // Reset capture buffers for the new call and apply auto-transcription setting if enabled
      recordedChunksRef.current = [];
      captureEmittedRef.current = false;
      wasRecordedThisCallRef.current = false;
      wasTranscribedThisCallRef.current = autoTranscribeCallsRef.current;
      setLiveTranscriptSegments([]);
      setInterimTranscript('');
      setIsRecordingCall(false);
      isRecordingCallRef.current = false;
      setIsTranscriptionEnabled(autoTranscribeCallsRef.current);
      isTranscriptionEnabledRef.current = autoTranscribeCallsRef.current;

      if (soundEnabled) {
        soundEffects.playCallConnected();
      }

      if (isJoiningExisting) {
        sendWS({ type: 'call_join', roomId, isVideoEnabled: actualVideoEnabled });
      } else {
        sendWS({ type: 'call_start', roomId, callType: requestedCallType });
      }

      if (shouldStartMuted && roomId) {
        sendWS({
          type: 'voice_status',
          roomId,
          isMuted: true,
          isDeafened: isDeafenedRef.current,
          isSpeaking: false,
        });
      }

      // Flush any early SDP offers received while mic/camera permissions were resolving
      if (pendingOffersRef.current.size > 0) {
        const entries = Array.from(pendingOffersRef.current.entries());
        pendingOffersRef.current.clear();
        for (const [peerId, offers] of entries) {
          const latest = offers[offers.length - 1];
          if (latest) {
            await processOffer(peerId, latest.roomId || roomId, latest.sdp);
          }
        }
      }
    },
    [
      applySinkIdToAllRemoteAudio,
      attachDspPipelineHealthGuard,
      bindAudioTrackHandlers,
      ensureRtcConfigReady,
      facingMode,
      hdVideoEnabled,
      processOffer,
      refreshAvailableDevices,
      selectedMicId,
      sendWS,
      setupAudioAnalysis,
      soundEnabled,
      startAudioLevelLoop,
    ]
  );

  // Switch or Retry Microphone mid-call without dropping the call!
  const switchMicrophone = useCallback(
    async (deviceId?: string) => {
      const targetDeviceId = deviceId !== undefined ? deviceId : selectedMicId;
      if (deviceId !== undefined) {
        setSelectedMicId(deviceId);
        saveMicDeviceId(deviceId);
      }

      if (!isInCallRef.current || !localStreamRef.current) {
        return true;
      }

      try {
        const micSettings = getSavedMicSettings();
        const micResult = await acquireMicrophoneStream(
          targetDeviceId || undefined,
          null,
          micSettings
        );

        if (micPipelineRef.current) {
          micPipelineRef.current.cleanup();
          micPipelineRef.current = null;
        }
        if (rawMicStreamRef.current) {
          rawMicStreamRef.current.getTracks().forEach((t) => {
            t.onended = null;
            t.stop();
          });
        }
        rawMicStreamRef.current = micResult.stream;

        const highPassHz =
          micSettings.preset === 'noisy_room'
            ? 120
            : micSettings.preset === 'studio'
            ? micResult.isBluetooth
              ? 45
              : 40
            : micResult.isBluetooth
            ? 105
            : 85;
        const pipeline = createProcessedMicStream(
          micResult.stream,
          micSettings.micGain,
          highPassHz,
          micSettings.dspEnabled
        );
        micPipelineRef.current = pipeline;
        const ctxResumed = pipeline.isPassThrough
          ? true
          : await pipeline.resume().catch(() => false);

        setIsUsingBluetoothMic(micResult.isBluetooth);
        if (micResult.isBluetooth && !selectedSpeakerIdRef.current) {
          findMatchingBluetoothOutputId(micResult.actualLabel).then((sinkId) => {
            if (!sinkId) return;
            applySinkIdToAllRemoteAudio(sinkId);
          });
        }

        const newAudioTrack =
          ctxResumed && pipeline.processedStream.getAudioTracks()[0]
            ? pipeline.processedStream.getAudioTracks()[0]
            : micResult.stream.getAudioTracks()[0];
        if (!newAudioTrack) {
          throw new Error('No audio track returned from microphone.');
        }

        newAudioTrack.enabled = true;
        micResult.stream.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        if (!pipeline.isPassThrough && newAudioTrack !== micResult.stream.getAudioTracks()[0]) {
          attachDspPipelineHealthGuard(pipeline);
        }

        bindAudioTrackHandlers(newAudioTrack);

        const oldAudioTracks = localStreamRef.current.getAudioTracks();
        oldAudioTracks.forEach((t) => {
          t.onended = null;
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });

        localStreamRef.current.addTrack(newAudioTrack);
        const updatedStream = new MediaStream(localStreamRef.current.getTracks());
        localStreamRef.current = updatedStream;
        setLocalStream(updatedStream);
        setHasLocalAudioTrack(true);
        setIsMuted(false);
        isMutedRef.current = false;
        setMicError(null);

        if (micResult.actualDeviceId) {
          setSelectedMicId(micResult.actualDeviceId);
          saveMicDeviceId(micResult.actualDeviceId);
        }
        await refreshAvailableDevices();

        setupAudioAnalysis(updatedStream, true);
        startAudioLevelLoop();

        for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
          const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
          const audioTransceiver = pc
            .getTransceivers()
            .find(
              (tr) =>
                tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio'
            );

          if (audioSender) {
            await audioSender.replaceTrack(newAudioTrack);
            if (
              audioTransceiver &&
              (audioTransceiver.direction === 'recvonly' ||
                audioTransceiver.direction === 'inactive')
            ) {
              audioTransceiver.direction = 'sendrecv';
              if (pc.signalingState === 'stable') {
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                sendWS({
                  type: 'call_offer',
                  roomId: activeRoomIdRef.current,
                  targetUserId: peerId,
                  sdp: offer,
                });
              }
            }
          } else if (audioTransceiver) {
            await audioTransceiver.sender.replaceTrack(newAudioTrack);
            if (
              audioTransceiver.direction === 'recvonly' ||
              audioTransceiver.direction === 'inactive'
            ) {
              audioTransceiver.direction = 'sendrecv';
              if (pc.signalingState === 'stable') {
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                sendWS({
                  type: 'call_offer',
                  roomId: activeRoomIdRef.current,
                  targetUserId: peerId,
                  sdp: offer,
                });
              }
            }
          } else {
            pc.addTrack(newAudioTrack, updatedStream);
            if (pc.signalingState === 'stable') {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendWS({
                type: 'call_offer',
                roomId: activeRoomIdRef.current,
                targetUserId: peerId,
                sdp: offer,
              });
            }
          }
        }

        if (activeRoomIdRef.current) {
          sendWS({
            type: 'voice_status',
            roomId: activeRoomIdRef.current,
            isMuted: false,
            isDeafened: isDeafenedRef.current,
            isSpeaking: false,
          });
        }
        return true;
      } catch (err: any) {
        setMicError(formatMicrophoneError(err));
        return false;
      }
    },
    [
      applySinkIdToAllRemoteAudio,
      attachDspPipelineHealthGuard,
      bindAudioTrackHandlers,
      refreshAvailableDevices,
      selectedMicId,
      sendWS,
      setupAudioAnalysis,
      startAudioLevelLoop,
    ]
  );

  switchMicrophoneRef.current = switchMicrophone;

  const retryMicrophone = useCallback(() => {
    return switchMicrophone(selectedMicId);
  }, [selectedMicId, switchMicrophone]);

  const connectBluetoothEarbuds = useCallback(async () => {
    const { mics } = await refreshAvailableDevices();
    const btMic = findBluetoothInputDevice(mics);
    if (!btMic?.deviceId) return false;
    return switchMicrophone(btMic.deviceId);
  }, [refreshAvailableDevices, switchMicrophone]);

  // Hangup or Leave Call
  const leaveCall = useCallback(
    (roomId: string) => {
      const shouldEmitCapture =
        (wasRecordedThisCallRef.current || wasTranscribedThisCallRef.current) &&
        !captureEmittedRef.current;
      const recordedFlag = wasRecordedThisCallRef.current;
      const transcribedFlag = wasTranscribedThisCallRef.current;
      const capturedDuration = callDurationRef.current;
      const capturedCallType = callTypeRef.current;
      const targetRoomId = roomId || activeRoomIdRef.current;

      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.onend = null;
          speechRecognitionRef.current.stop();
        } catch {}
        speechRecognitionRef.current = null;
      }

      if (shouldEmitCapture) {
        captureEmittedRef.current = true;
        void (async () => {
          const { blob, mimeType } = await stopAndCollectRecorderBlob();
          if (mixerCtxRef.current) {
            mixerCtxRef.current.close().catch(() => {});
            mixerCtxRef.current = null;
            mixerDestRef.current = null;
            mixedStreamIdsRef.current.clear();
          }
          const payload = await buildCapturePayloadFromBlob(
            blob,
            mimeType,
            targetRoomId,
            recordedFlag,
            transcribedFlag
          );
          payload.durationSeconds = capturedDuration;
          payload.callType = capturedCallType;
          onCallCaptureReadyRef.current?.(payload);
        })();
      } else {
        void stopAndCollectRecorderBlob();
        if (mixerCtxRef.current) {
          mixerCtxRef.current.close().catch(() => {});
          mixerCtxRef.current = null;
          mixerDestRef.current = null;
          mixedStreamIdsRef.current.clear();
        }
      }

      setIsRecordingCall(false);
      isRecordingCallRef.current = false;
      setIsTranscriptionEnabled(false);
      isTranscriptionEnabledRef.current = false;
      setInterimTranscript('');

      ringtonePlayerRef.current.stop();
      setHasIncomingCallPrompt(false);
      isConnectingRef.current = false;
      setIsConnecting(false);

      if (micPipelineRef.current) {
        micPipelineRef.current.cleanup();
        micPipelineRef.current = null;
      }
      if (rawMicStreamRef.current) {
        rawMicStreamRef.current.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
        rawMicStreamRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
        localStreamRef.current = null;
      }
      setLocalStream(null);
      setHasLocalAudioTrack(false);
      setAudioPlaybackBlocked(false);
      setRemoteStreams({});
      setPeerConnectionStates({});

      for (const timer of disconnectTimerRef.current.values()) {
        clearTimeout(timer);
      }
      disconnectTimerRef.current.clear();
      iceRestartAttemptsRef.current.clear();

      for (const peerId of Array.from(peerConnectionsRef.current.keys())) {
        cleanupPeer(peerId);
      }
      peerConnectionsRef.current.clear();
      pendingIceCandidatesRef.current.clear();
      pendingOffersRef.current.clear();
      remoteStreamsRef.current.clear();
      remoteAudioElementsRef.current.clear();
      remoteAnalysersRef.current.clear();

      if (localAudioCtxRef.current) {
        localAudioCtxRef.current.close().catch(() => {});
        localAudioCtxRef.current = null;
      }
      localAnalyserRef.current = null;

      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }

      isInCallRef.current = false;
      isMutedRef.current = false;
      setIsInCall(false);
      setIsVideoEnabled(false);
      setIsMuted(false);
      setCallType('audio');
      setLocalAudioLevel(0);
      setRemoteAudioLevels({});

      if (soundEnabled) {
        soundEffects.playCallEnded();
      }

      sendWS({ type: 'call_leave', roomId });
    },
    [
      buildCapturePayloadFromBlob,
      cleanupPeer,
      sendWS,
      soundEnabled,
      stopAndCollectRecorderBlob,
    ]
  );

  // Decline incoming ringing call without falsely leaving another room
  const declineCall = useCallback(
    (targetRoomId: string, callId?: string) => {
      ringtonePlayerRef.current.stop();
      setHasIncomingCallPrompt(false);
      if (soundEnabled) {
        soundEffects.playCallEnded();
      }
      sendWS({
        type: 'call_decline',
        roomId: targetRoomId,
        ...(callId ? { callId } : {}),
      });
    },
    [sendWS, soundEnabled]
  );

  // Mute / Unmute Mic (syncs both processed and raw streams, or retries acquiring mic)
  const toggleMute = useCallback(async () => {
    if (!localStreamRef.current) return;
    const audioTracks = localStreamRef.current.getAudioTracks();

    if (audioTracks.length === 0 || audioTracks.every((t) => t.readyState !== 'live')) {
      await retryMicrophone();
      return;
    }

    const nextMuted = !isMutedRef.current;
    audioTracks.forEach((track) => {
      track.enabled = !nextMuted;
    });
    if (rawMicStreamRef.current) {
      rawMicStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    if (!nextMuted && micPipelineRef.current) {
      micPipelineRef.current.resume().catch(() => {});
    }

    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    if (soundEnabled) {
      soundEffects.playToggleTone(!nextMuted);
    }
    if (activeRoomIdRef.current) {
      sendWS({
        type: 'voice_status',
        roomId: activeRoomIdRef.current,
        isMuted: nextMuted,
        isDeafened: isDeafenedRef.current,
        isSpeaking: false,
      });
    }
  }, [retryMicrophone, sendWS, soundEnabled]);

  const toggleDeafen = useCallback(() => {
    const nextDeafened = !isDeafenedRef.current;
    isDeafenedRef.current = nextDeafened;
    setIsDeafened(nextDeafened);
    remoteAudioElementsRef.current.forEach((el) => {
      el.muted = nextDeafened;
      el.volume = Math.min(1, Math.max(0.05, outputVolumeRef.current));
      if (!nextDeafened) {
        el.play().catch(() => {});
      }
    });
    if (soundEnabled) {
      soundEffects.playToggleTone(!nextDeafened);
    }
  }, [soundEnabled]);

  const toggleVideo = useCallback(async () => {
    if (!localStreamRef.current) return;

    const existingVideoTracks = localStreamRef.current.getVideoTracks();
    if (existingVideoTracks.length > 0) {
      const nextEnabled = !isVideoEnabled;
      existingVideoTracks.forEach((track) => {
        track.enabled = nextEnabled;
      });
      setIsVideoEnabled(nextEnabled);
      if (activeRoomIdRef.current) {
        sendWS({
          type: 'video_status',
          roomId: activeRoomIdRef.current,
          isVideoEnabled: nextEnabled,
        });
      }
      return;
    }

    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: getAdaptiveVideoConstraints(
          hdVideoEnabled,
          networkPreferenceRef.current,
          facingMode
        ),
      });
      const newVideoTrack = videoStream.getVideoTracks()[0];
      if (!newVideoTrack || !localStreamRef.current) return;

      localStreamRef.current.addTrack(newVideoTrack);
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      setIsVideoEnabled(true);
      setCallType('video');

      for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
        pc.addTrack(newVideoTrack, localStreamRef.current);
        applyNetworkSenderParameters(
          pc,
          networkPreferenceRef.current,
          hdVideoEnabledRef.current
        );
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWS({
            type: 'call_offer',
            roomId: activeRoomIdRef.current,
            targetUserId: peerId,
            sdp: offer,
          });
        } catch (err) {
          console.warn('Video upgrade renegotiation error:', err);
        }
      }

      if (activeRoomIdRef.current) {
        sendWS({
          type: 'video_status',
          roomId: activeRoomIdRef.current,
          isVideoEnabled: true,
        });
      }
    } catch (err: any) {
      setMicError('Could not enable camera: ' + (err.message || 'Permission denied'));
    }
  }, [facingMode, hdVideoEnabled, isVideoEnabled, sendWS]);

  const switchCamera = useCallback(async () => {
    if (!localStreamRef.current) return;
    const nextFacingMode: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: getAdaptiveVideoConstraints(
          hdVideoEnabled,
          networkPreferenceRef.current,
          nextFacingMode
        ),
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const oldTracks = localStreamRef.current.getVideoTracks();
      oldTracks.forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });

      localStreamRef.current.addTrack(newVideoTrack);
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      setFacingMode(nextFacingMode);
      setIsVideoEnabled(true);

      for (const pc of peerConnectionsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newVideoTrack);
        }
      }
    } catch (err: any) {
      console.warn('Camera switch unavailable on this device:', err);
    }
  }, [facingMode, hdVideoEnabled]);

  const handleSignalingMessage = useCallback(
    async (data: any, roomId: string) => {
      switch (data.type) {
        case 'call_user_joined': {
          if (isInCallRef.current && data.userId !== currentUserIdRef.current) {
            await ensureRtcConfigReady();
            const pc = createPeerConnection(data.userId, true);
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendWS({
                type: 'call_offer',
                roomId: activeRoomIdRef.current || roomId,
                targetUserId: data.userId,
                sdp: offer,
              });
            } catch (e) {
              console.error('Error creating SDP offer:', e);
            }
          }
          break;
        }

        case 'call_user_left': {
          cleanupPeer(data.userId);
          break;
        }

        case 'call_offer': {
          const fromUserId = data.fromUserId;
          if (!isInCallRef.current) {
            if (isConnectingRef.current && fromUserId && data.sdp) {
              const queue = pendingOffersRef.current.get(fromUserId) || [];
              queue.push({ roomId, sdp: data.sdp });
              pendingOffersRef.current.set(fromUserId, queue);
            }
            break;
          }
          await processOffer(fromUserId, activeRoomIdRef.current || roomId, data.sdp);
          break;
        }

        case 'call_answer': {
          const fromUserId = data.fromUserId;
          const pc = peerConnectionsRef.current.get(fromUserId);
          if (pc && pc.signalingState === 'have-local-offer') {
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
              await flushPendingIceCandidates(fromUserId, pc);
            } catch (e) {
              console.error('Error setting remote answer description:', e);
            }
          }
          break;
        }

        case 'call_ice': {
          const fromUserId = data.fromUserId;
          if (!fromUserId || !data.candidate) break;
          const pc = peerConnectionsRef.current.get(fromUserId);
          if (!pc || !pc.remoteDescription || !pc.remoteDescription.type) {
            if (pc || isInCallRef.current || isConnectingRef.current) {
              const queue = pendingIceCandidatesRef.current.get(fromUserId) || [];
              queue.push(data.candidate);
              pendingIceCandidatesRef.current.set(fromUserId, queue);
            }
          } else {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch (e) {
              console.warn('Error adding ICE candidate:', e);
            }
          }
          break;
        }

        case 'call_declined': {
          if (data.userId !== currentUserIdRef.current) {
            onCallDeclinedRef.current?.(data.userName || 'Recipient', data.roomId || roomId);
          }
          break;
        }

        case 'call_ended': {
          if (isInCallRef.current) {
            leaveCall(data.roomId || activeRoomIdRef.current || roomId);
          }
          break;
        }
      }
    },
    [
      cleanupPeer,
      createPeerConnection,
      ensureRtcConfigReady,
      flushPendingIceCandidates,
      leaveCall,
      processOffer,
      sendWS,
    ]
  );

  const formatDuration = (seconds: number) => {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(safeSeconds / 3600);
    const mins = Math.floor((safeSeconds % 3600) / 60);
    const secs = safeSeconds % 60;
    if (hours > 0) {
      return `${hours.toString().padStart(2, '0')}:${mins
        .toString()
        .padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return {
    isInCall,
    callType,
    isMuted,
    isDeafened,
    isVideoEnabled,
    facingMode,
    isConnecting,
    callDuration: formatDuration(callDuration),
    rawDurationSeconds: callDuration,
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
    isUsingBluetoothMic:
      isUsingBluetoothMic ||
      isBluetoothAudioDevice(availableMics.find((m) => m.deviceId === selectedMicId)),
    micError,
    setMicError,
    hasIncomingCallPrompt,
    callQuality,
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
    connectBluetoothEarbuds,
    retryMicrophone,
    resumeRemoteAudio,
    toggleCallRecording,
    toggleTranscription,
    getCallCaptureSnapshot,
    handleSignalingMessage,
  };
}
