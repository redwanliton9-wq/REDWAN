export const SELECTED_MIC_STORAGE_KEY = 'echolive_selected_mic_id';
export const SELECTED_SPEAKER_STORAGE_KEY = 'echolive_selected_speaker_id';
export const MIC_SETTINGS_STORAGE_KEY = 'echolive_mic_settings';
export const RTC_OVERRIDE_STORAGE_KEY = 'echolive_rtc_overrides';

export type VoiceProfilePreset = 'balanced' | 'noisy_room' | 'studio';
export type AudioInputKind = 'bluetooth' | 'usb' | 'builtin';

export interface MicSettings {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  micGain: number; // 0.5 to 2.5 (1.0 = unity, 1.25 = subtle clarity boost)
  preset: VoiceProfilePreset;
  preferBluetoothMic: boolean;
  dspEnabled: boolean; // When false, sends direct raw mic track for ultra-low latency / compatibility
  startMutedOnJoin: boolean;
  outputVolume: number; // 0.25 to 1.5
}

export interface RtcOverrideSettings {
  customTurnUrl: string;
  customTurnUsername: string;
  customTurnCredential: string;
  forceTurnRelay: boolean;
}

export const DEFAULT_MIC_SETTINGS: MicSettings = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  micGain: 1.25,
  preset: 'balanced',
  preferBluetoothMic: true,
  dspEnabled: false,
  startMutedOnJoin: false,
  outputVolume: 1.0,
};

export const DEFAULT_RTC_OVERRIDES: RtcOverrideSettings = {
  customTurnUrl: '',
  customTurnUsername: '',
  customTurnCredential: '',
  forceTurnRelay: false,
};

const BLUETOOTH_DEVICE_PATTERN =
  /bluetooth|airpods|buds|earbud|earphone|tws|sco|hfp|headset|hands-free|handsfree|wireless|wh-|wf-|airdopes|boat|realme|oneplus|redmi|oppo|vivo|jbl|anker|soundcore|nothing ear|bose|sennheiser|beats|jabra/i;

const USB_EXTERNAL_PATTERN =
  /usb|interface|rode|shure|blue|yeti|condenser|elgato|focusrite|scalar|lavalier/i;

export function classifyAudioInputDevice(device?: MediaDeviceInfo | null): AudioInputKind {
  const label = (device?.label || '').trim();
  if (!label) return 'builtin';
  if (BLUETOOTH_DEVICE_PATTERN.test(label)) return 'bluetooth';
  if (USB_EXTERNAL_PATTERN.test(label)) return 'usb';
  return 'builtin';
}

export function isBluetoothAudioDevice(device?: MediaDeviceInfo | null): boolean {
  return classifyAudioInputDevice(device) === 'bluetooth';
}

export function formatAudioInputLabel(device: MediaDeviceInfo, idx: number): string {
  const raw = (device.label || '').trim();
  if (!raw) return `Microphone ${idx + 1}`;
  const kind = classifyAudioInputDevice(device);
  if (kind === 'bluetooth') {
    return `🎧 Bluetooth Earbuds — ${raw}`;
  }
  if (kind === 'usb') {
    return `🎙️ External USB — ${raw}`;
  }
  return raw;
}

export function findBluetoothInputDevice(devices: MediaDeviceInfo[]): MediaDeviceInfo | undefined {
  return devices.find((d) => classifyAudioInputDevice(d) === 'bluetooth');
}

export async function findMatchingBluetoothOutputId(
  preferredMicLabel?: string
): Promise<string | undefined> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return undefined;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices.filter((d) => d.kind === 'audiooutput');
    if (outputs.length === 0) return undefined;

    if (preferredMicLabel) {
      const cleanToken = preferredMicLabel
        .replace(/hands-free|ag audio|headset|microphone|default/gi, '')
        .trim()
        .toLowerCase();
      if (cleanToken.length >= 3) {
        const matched = outputs.find((o) =>
          o.label.toLowerCase().includes(cleanToken)
        );
        if (matched) return matched.deviceId;
      }
    }

    const btOut = outputs.find((o) => BLUETOOTH_DEVICE_PATTERN.test(o.label || ''));
    return btOut?.deviceId;
  } catch {
    return undefined;
  }
}

export function formatAudioOutputLabel(device: MediaDeviceInfo, idx: number): string {
  const raw = (device.label || '').trim();
  if (!raw) return `Speaker ${idx + 1}`;
  const kind = classifyAudioInputDevice(device);
  if (kind === 'bluetooth') {
    return `🎧 Bluetooth Audio — ${raw}`;
  }
  return raw;
}

export function getSavedMicSettings(): MicSettings {
  try {
    const raw = localStorage.getItem(MIC_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_MIC_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      echoCancellation:
        typeof parsed.echoCancellation === 'boolean'
          ? parsed.echoCancellation
          : DEFAULT_MIC_SETTINGS.echoCancellation,
      noiseSuppression:
        typeof parsed.noiseSuppression === 'boolean'
          ? parsed.noiseSuppression
          : DEFAULT_MIC_SETTINGS.noiseSuppression,
      autoGainControl:
        typeof parsed.autoGainControl === 'boolean'
          ? parsed.autoGainControl
          : DEFAULT_MIC_SETTINGS.autoGainControl,
      micGain:
        typeof parsed.micGain === 'number' && parsed.micGain >= 0.5 && parsed.micGain <= 2.5
          ? parsed.micGain
          : DEFAULT_MIC_SETTINGS.micGain,
      preset:
        parsed.preset === 'noisy_room' || parsed.preset === 'studio' || parsed.preset === 'balanced'
          ? parsed.preset
          : 'balanced',
      preferBluetoothMic:
        typeof parsed.preferBluetoothMic === 'boolean'
          ? parsed.preferBluetoothMic
          : DEFAULT_MIC_SETTINGS.preferBluetoothMic,
      dspEnabled:
        typeof parsed.dspEnabled === 'boolean'
          ? parsed.dspEnabled
          : DEFAULT_MIC_SETTINGS.dspEnabled,
      startMutedOnJoin:
        typeof parsed.startMutedOnJoin === 'boolean'
          ? parsed.startMutedOnJoin
          : DEFAULT_MIC_SETTINGS.startMutedOnJoin,
      outputVolume:
        typeof parsed.outputVolume === 'number' && parsed.outputVolume >= 0.25 && parsed.outputVolume <= 1.5
          ? parsed.outputVolume
          : DEFAULT_MIC_SETTINGS.outputVolume,
    };
  } catch {
    return DEFAULT_MIC_SETTINGS;
  }
}

export function saveMicSettings(settings: MicSettings): void {
  try {
    localStorage.setItem(MIC_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function getSavedRtcOverrides(): RtcOverrideSettings {
  try {
    const raw = localStorage.getItem(RTC_OVERRIDE_STORAGE_KEY);
    if (!raw) return DEFAULT_RTC_OVERRIDES;
    const parsed = JSON.parse(raw);
    return {
      customTurnUrl: typeof parsed.customTurnUrl === 'string' ? parsed.customTurnUrl.trim() : '',
      customTurnUsername: typeof parsed.customTurnUsername === 'string' ? parsed.customTurnUsername.trim() : '',
      customTurnCredential: typeof parsed.customTurnCredential === 'string' ? parsed.customTurnCredential : '',
      forceTurnRelay: Boolean(parsed.forceTurnRelay),
    };
  } catch {
    return DEFAULT_RTC_OVERRIDES;
  }
}

export function saveRtcOverrides(overrides: RtcOverrideSettings): void {
  try {
    localStorage.setItem(RTC_OVERRIDE_STORAGE_KEY, JSON.stringify(overrides));
    window.dispatchEvent(new CustomEvent('redtext_rtc_overrides_updated', { detail: overrides }));
  } catch {
    // Ignore storage errors
  }
}

export function getSavedMicDeviceId(): string {
  try {
    return localStorage.getItem(SELECTED_MIC_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveMicDeviceId(deviceId: string): void {
  try {
    if (deviceId) {
      localStorage.setItem(SELECTED_MIC_STORAGE_KEY, deviceId);
    } else {
      localStorage.removeItem(SELECTED_MIC_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getSavedSpeakerOutputId(): string {
  try {
    return localStorage.getItem(SELECTED_SPEAKER_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveSpeakerOutputId(deviceId: string): void {
  try {
    if (deviceId) {
      localStorage.setItem(SELECTED_SPEAKER_STORAGE_KEY, deviceId);
    } else {
      localStorage.removeItem(SELECTED_SPEAKER_STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent('redtext_speaker_output_updated', { detail: deviceId }));
  } catch {
    // Ignore storage errors
  }
}

export async function listAudioInputDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  } catch {
    return [];
  }
}

export async function listAudioOutputDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audiooutput');
  } catch {
    return [];
  }
}

export function formatMicrophoneError(err: any): string {
  const name = err?.name || '';
  const msg = err?.message || '';

  if (name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
    return 'Microphone permission blocked. Allow mic & Nearby Devices permissions in Android settings and tap Retry.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone detected. Pair your Bluetooth earbuds or check Android audio permissions.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone or Bluetooth headset is busy in another app. Close other call apps or switch mic input.';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'Selected Bluetooth/mic profile unavailable. Switched back to adaptive input — tap Retry.';
  }
  if (name === 'SecurityError') {
    return 'Microphone requires a secure HTTPS connection or the REDTEXT Android APK.';
  }
  return `Could not access microphone${msg ? `: ${msg}` : '.'}`;
}

export interface AcquiredMicResult {
  stream: MediaStream;
  usedFallbackConstraints: boolean;
  actualDeviceId: string;
  actualLabel: string;
  isBluetooth: boolean;
}

/**
 * Attempts to acquire a microphone stream with progressive fallbacks, Bluetooth HFP/SCO support & DSP preferences:
 * 1) Preferred deviceId (or auto-selected Bluetooth earbuds when preferBluetoothMic is enabled)
 * 2) Adaptive Bluetooth-safe constraints (avoids strict 48kHz constraint that breaks SCO/HFP earbuds)
 * 3) Default mic + saved DSP
 * 4) Plain { audio: true } (handles restrictive Android WebViews & Bluetooth SCO drivers)
 * 5) Cloned live track if Android holds hardware mic exclusively during an active call
 */
export async function acquireMicrophoneStream(
  preferredDeviceId?: string,
  fallbackCloneStream?: MediaStream | null,
  overrideSettings?: Partial<MicSettings>
): Promise<AcquiredMicResult> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone API is not supported in this browser.');
  }

  const dsp = { ...getSavedMicSettings(), ...overrideSettings };
  let targetId = preferredDeviceId ?? getSavedMicDeviceId();

  const knownMics = await listAudioInputDevices();
  const btMic = findBluetoothInputDevice(knownMics);

  // Auto-select Bluetooth earbuds microphone when preferBluetoothMic is on and no manual device is pinned (or pinned device disconnected)
  const pinnedExists = targetId ? knownMics.some((d) => d.deviceId === targetId) : false;
  if ((!targetId || !pinnedExists) && dsp.preferBluetoothMic && btMic?.deviceId) {
    targetId = btMic.deviceId;
  } else if (targetId && !pinnedExists) {
    targetId = '';
  }

  const targetDeviceObj = knownMics.find((d) => d.deviceId === targetId);
  const isTargetBluetooth = isBluetoothAudioDevice(targetDeviceObj);

  let lastError: any = null;

  const baseDspConstraints: MediaTrackConstraints = {
    echoCancellation: dsp.echoCancellation,
    noiseSuppression: dsp.noiseSuppression,
    autoGainControl: dsp.autoGainControl,
    channelCount: { ideal: 1 },
    // Bluetooth Hands-Free Profile (HFP/SCO) negotiates 8kHz/16kHz natively — omit sampleRate lock for earbuds!
    ...(isTargetBluetooth ? {} : { sampleRate: { ideal: 48000 } }),
  };

  const inspectAcquiredTrack = (stream: MediaStream, fallbackId = ''): AcquiredMicResult => {
    const track = stream.getAudioTracks()[0];
    const actualId = track?.getSettings?.().deviceId || fallbackId;
    const actualLabel = track?.label || targetDeviceObj?.label || '';
    const isBt =
      BLUETOOTH_DEVICE_PATTERN.test(actualLabel) ||
      isBluetoothAudioDevice(knownMics.find((d) => d.deviceId === actualId));
    return {
      stream,
      usedFallbackConstraints: false,
      actualDeviceId: actualId,
      actualLabel,
      isBluetooth: isBt,
    };
  };

  // Attempt 1: Specific deviceId (including Bluetooth Earbuds) + adaptive audio processing
  if (targetId) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...baseDspConstraints,
          deviceId: { exact: targetId },
        },
      });
      return inspectAcquiredTrack(stream, targetId);
    } catch (err: any) {
      lastError = err;
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        throw err;
      }
      // Retry targeted Bluetooth mic with minimal constraint (some Android Bluetooth drivers reject DSP toggles with exact deviceId)
      try {
        const minStream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: { exact: targetId } },
        });
        const res = inspectAcquiredTrack(minStream, targetId);
        return { ...res, usedFallbackConstraints: true };
      } catch (err2: any) {
        lastError = err2;
      }
    }
  }

  // Attempt 2: Default device + audio processing
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: baseDspConstraints,
    });
    const res = inspectAcquiredTrack(stream);
    return { ...res, usedFallbackConstraints: !!targetId };
  } catch (err: any) {
    lastError = err;
    if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
      throw err;
    }
  }

  // Attempt 3: Plain { audio: true }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const res = inspectAcquiredTrack(stream);
    return { ...res, usedFallbackConstraints: true };
  } catch (err: any) {
    lastError = err;
  }

  // Attempt 4: On Android devices already holding mic in an active WebRTC call, clone live call track
  if (fallbackCloneStream) {
    const liveTrack = fallbackCloneStream
      .getAudioTracks()
      .find((t) => t.readyState === 'live');
    if (liveTrack) {
      const clonedTrack = liveTrack.clone();
      clonedTrack.enabled = true;
      const clonedStream = new MediaStream([clonedTrack]);
      return {
        stream: clonedStream,
        usedFallbackConstraints: true,
        actualDeviceId: clonedTrack.getSettings?.().deviceId || '',
        actualLabel: clonedTrack.label || '',
        isBluetooth: BLUETOOTH_DEVICE_PATTERN.test(clonedTrack.label || ''),
      };
    }
  }

  throw lastError || new Error('Unable to access microphone');
}

export interface ProcessedMicPipeline {
  processedStream: MediaStream;
  analyser: AnalyserNode | null;
  audioContext: AudioContext | null;
  isPassThrough: boolean;
  setGain: (gain: number) => void;
  setHighPass: (hz: number) => void;
  resume: () => Promise<boolean>;
  cleanup: () => void;
}

/**
 * Enhances raw microphone audio with Web Audio API voice clarity processing:
 * - Supports direct raw passthrough when dspEnabled=false (lowest latency & max WebView compatibility)
 * - 85Hz–120Hz high-pass filter (removes Android handling thumps, Bluetooth earbud wind & cheek-rub rumble)
 * - Gentle speech dynamics compressor (evens soft/loud voices without clipping)
 * - Adjustable GainNode (boosts quiet mobile/earbud microphones cleanly)
 */
export function createProcessedMicStream(
  rawStream: MediaStream,
  initialGain = getSavedMicSettings().micGain,
  highPassHz = 85,
  dspEnabled = getSavedMicSettings().dspEnabled
): ProcessedMicPipeline {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx || rawStream.getAudioTracks().length === 0) {
      return {
        processedStream: rawStream,
        analyser: null,
        audioContext: null,
        isPassThrough: true,
        setGain: () => {},
        setHighPass: () => {},
        resume: async () => false,
        cleanup: () => {},
      };
    }

    const ctx: AudioContext = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const source = ctx.createMediaStreamSource(rawStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;

    // Direct raw passthrough mode: keep WebRTC track untouched & only tap into AnalyserNode for visual level
    if (!dspEnabled) {
      source.connect(analyser);
      return {
        processedStream: rawStream,
        analyser,
        audioContext: ctx,
        isPassThrough: true,
        setGain: () => {},
        setHighPass: () => {},
        resume: async () => {
          try {
            if (ctx.state === 'suspended') await ctx.resume();
            return ctx.state === 'running';
          } catch {
            return false;
          }
        },
        cleanup: () => {
          try {
            source.disconnect();
          } catch {}
          ctx.close().catch(() => {});
        },
      };
    }

    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = highPassHz;
    highPass.Q.value = 0.7;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;

    const gainNode = ctx.createGain();
    gainNode.gain.value = Math.min(2.5, Math.max(0.5, initialGain));

    const destination = ctx.createMediaStreamDestination();

    source.connect(highPass);
    highPass.connect(compressor);
    compressor.connect(gainNode);
    gainNode.connect(analyser);
    gainNode.connect(destination);

    // Preserve track enabled state synchronization between destination track and raw track
    const processedTrack = destination.stream.getAudioTracks()[0];
    const rawTrack = rawStream.getAudioTracks()[0];
    if (processedTrack && rawTrack) {
      processedTrack.enabled = rawTrack.enabled;
    }

    return {
      processedStream: destination.stream,
      analyser,
      audioContext: ctx,
      isPassThrough: false,
      setGain: (nextGain: number) => {
        const clamped = Math.min(2.5, Math.max(0.5, nextGain));
        try {
          gainNode.gain.setTargetAtTime(clamped, ctx.currentTime, 0.03);
        } catch {
          gainNode.gain.value = clamped;
        }
      },
      setHighPass: (nextHz: number) => {
        const clamped = Math.min(200, Math.max(20, nextHz));
        try {
          highPass.frequency.setTargetAtTime(clamped, ctx.currentTime, 0.03);
        } catch {
          highPass.frequency.value = clamped;
        }
      },
      resume: async () => {
        try {
          if (ctx.state === 'suspended') await ctx.resume();
          return ctx.state === 'running';
        } catch {
          return false;
        }
      },
      cleanup: () => {
        try {
          source.disconnect();
          highPass.disconnect();
          compressor.disconnect();
          gainNode.disconnect();
        } catch {}
        ctx.close().catch(() => {});
      },
    };
  } catch {
    return {
      processedStream: rawStream,
      analyser: null,
      audioContext: null,
      isPassThrough: true,
      setGain: () => {},
      setHighPass: () => {},
      resume: async () => false,
      cleanup: () => {},
    };
  }
}

export function createSafeMediaRecorder(stream: MediaStream): {
  recorder: MediaRecorder;
  mimeType: string;
} {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];

  let chosenMimeType = '';
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const candidate of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(candidate)) {
          chosenMimeType = candidate;
          break;
        }
      } catch {
        // Ignore invalid mime check
      }
    }
  }

  if (chosenMimeType) {
    try {
      const recorder = new MediaRecorder(stream, { mimeType: chosenMimeType });
      return { recorder, mimeType: recorder.mimeType || chosenMimeType };
    } catch {
      // Fallback below without options
    }
  }

  const recorder = new MediaRecorder(stream);
  return { recorder, mimeType: recorder.mimeType || 'audio/webm' };
}
