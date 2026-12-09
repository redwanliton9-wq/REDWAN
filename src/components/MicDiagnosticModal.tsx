import { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Sliders,
  Volume2,
  Waves,
  Sparkles,
  Bluetooth,
  Headphones,
  Speaker,
  ShieldCheck,
} from 'lucide-react';
import {
  acquireMicrophoneStream,
  createProcessedMicStream,
  createSafeMediaRecorder,
  findBluetoothInputDevice,
  formatAudioInputLabel,
  formatAudioOutputLabel,
  formatMicrophoneError,
  getSavedMicDeviceId,
  getSavedMicSettings,
  getSavedSpeakerOutputId,
  isBluetoothAudioDevice,
  listAudioInputDevices,
  listAudioOutputDevices,
  MicSettings,
  ProcessedMicPipeline,
  saveMicDeviceId,
  saveMicSettings,
  saveSpeakerOutputId,
  VoiceProfilePreset,
} from '../utils/microphone.ts';

interface MicDiagnosticModalProps {
  isOpen: boolean;
  onClose: () => void;
  onMicSelected?: (deviceId: string) => void;
  onSpeakerSelected?: (deviceId: string) => void;
  onSettingsUpdated?: (settings: MicSettings) => void;
}

export function MicDiagnosticModal({
  isOpen,
  onClose,
  onMicSelected,
  onSpeakerSelected,
  onSettingsUpdated,
}: MicDiagnosticModalProps) {
  const [micLevel, setMicLevel] = useState(0);
  const [peakLevel, setPeakLevel] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [recordedClip, setRecordedClip] = useState<string | null>(null);
  const [isRecordingTest, setIsRecordingTest] = useState(false);
  const [isPlayingSpeakerTest, setIsPlayingSpeakerTest] = useState(false);
  const [testCountdown, setTestCountdown] = useState(0);
  const [availableMics, setAvailableMics] = useState<MediaDeviceInfo[]>([]);
  const [availableSpeakers, setAvailableSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>(() => getSavedMicDeviceId());
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>(() => getSavedSpeakerOutputId());
  const [micSettings, setMicSettings] = useState<MicSettings>(() => getSavedMicSettings());

  const rawStreamRef = useRef<MediaStream | null>(null);
  const pipelineRef = useRef<ProcessedMicPipeline | null>(null);
  const animRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedClipRef = useRef<string | null>(null);
  const testTimerRef = useRef<number | null>(null);

  const cleanup = useCallback(() => {
    if (animRef.current) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    mediaRecorderRef.current = null;
    if (pipelineRef.current) {
      pipelineRef.current.cleanup();
      pipelineRef.current = null;
    }
    if (rawStreamRef.current) {
      rawStreamRef.current.getTracks().forEach((t) => t.stop());
      rawStreamRef.current = null;
    }
    if (recordedClipRef.current) {
      URL.revokeObjectURL(recordedClipRef.current);
      recordedClipRef.current = null;
    }
    if (testTimerRef.current) {
      clearInterval(testTimerRef.current);
      testTimerRef.current = null;
    }
    setRecordedClip(null);
    setIsRecordingTest(false);
    setTestCountdown(0);
    setIsCapturing(false);
    setMicLevel(0);
    setPeakLevel(0);
  }, []);

  const refreshDevices = useCallback(async () => {
    const [mics, speakers] = await Promise.all([
      listAudioInputDevices(),
      listAudioOutputDevices(),
    ]);
    setAvailableMics(mics);
    setAvailableSpeakers(speakers);
    return { mics, speakers };
  }, []);

  const startTestStream = useCallback(
    async (overrideDeviceId?: string, overrideSettings?: MicSettings) => {
      cleanup();
      setPermissionError(null);
      const targetId = overrideDeviceId !== undefined ? overrideDeviceId : selectedMicId;
      const activeSettings = overrideSettings || micSettings;

      try {
        const { stream, actualDeviceId } = await acquireMicrophoneStream(
          targetId || undefined,
          null,
          activeSettings
        );
        rawStreamRef.current = stream;
        setIsCapturing(true);

        if (actualDeviceId && actualDeviceId !== selectedMicId) {
          setSelectedMicId(actualDeviceId);
          saveMicDeviceId(actualDeviceId);
        }

        await refreshDevices();

        const highPassHz =
          activeSettings.preset === 'noisy_room'
            ? 120
            : activeSettings.preset === 'studio'
            ? 40
            : 85;
        const pipeline = createProcessedMicStream(
          stream,
          activeSettings.micGain,
          highPassHz,
          activeSettings.dspEnabled
        );
        pipelineRef.current = pipeline;
        await pipeline.resume().catch(() => false);

        if (pipeline.analyser) {
          const analyser = pipeline.analyser;
          const bufferLength = analyser.frequencyBinCount;
          const dataArray = new Uint8Array(bufferLength);

          const loop = () => {
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < bufferLength; i++) {
              sum += dataArray[i];
            }
            const avg = sum / bufferLength;
            const pct = Math.min(100, Math.round((avg / 96) * 100));
            setMicLevel(pct);
            setPeakLevel((prev) => Math.max(prev, pct));
            animRef.current = requestAnimationFrame(loop);
          };

          loop();
        }
      } catch (err: any) {
        console.error('Diagnostic mic error:', err);
        setPermissionError(formatMicrophoneError(err));
        await refreshDevices();
      }
    },
    [cleanup, micSettings, refreshDevices, selectedMicId]
  );

  useEffect(() => {
    if (!isOpen) {
      cleanup();
      return;
    }

    setMicSettings(getSavedMicSettings());
    setSelectedMicId(getSavedMicDeviceId());
    setSelectedSpeakerId(getSavedSpeakerOutputId());
    startTestStream();

    return () => {
      cleanup();
    };
  }, [isOpen]);

  const applySettingsUpdate = (next: MicSettings, restartHardwareStream: boolean) => {
    setMicSettings(next);
    saveMicSettings(next);
    onSettingsUpdated?.(next);
    try {
      window.dispatchEvent(new CustomEvent('redtext_mic_settings_updated', { detail: next }));
    } catch {}

    if (restartHardwareStream) {
      startTestStream(selectedMicId, next);
    } else if (pipelineRef.current) {
      pipelineRef.current.setGain(next.micGain);
    }
  };

  const handleSelectPreset = (preset: VoiceProfilePreset) => {
    if (preset === 'balanced') {
      applySettingsUpdate(
        {
          ...micSettings,
          preset,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          dspEnabled: true,
          micGain: 1.25,
        },
        true
      );
    } else if (preset === 'noisy_room') {
      applySettingsUpdate(
        {
          ...micSettings,
          preset,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          dspEnabled: true,
          micGain: 1.4,
        },
        true
      );
    } else {
      applySettingsUpdate(
        {
          ...micSettings,
          preset,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          dspEnabled: false,
          micGain: 1.0,
        },
        true
      );
    }
  };

  const handleSelectMic = (deviceId: string) => {
    setSelectedMicId(deviceId);
    saveMicDeviceId(deviceId);
    onMicSelected?.(deviceId);
    startTestStream(deviceId, micSettings);
  };

  const handleSelectSpeaker = (deviceId: string) => {
    setSelectedSpeakerId(deviceId);
    saveSpeakerOutputId(deviceId);
    onSpeakerSelected?.(deviceId);
  };

  const handlePlaySpeakerTest = async () => {
    if (isPlayingSpeakerTest) return;
    setIsPlayingSpeakerTest(true);
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        setIsPlayingSpeakerTest(false);
        return;
      }
      const ctx: AudioContext = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.exponentialRampToValueAtTime(0.28, now + 0.04);
      masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now); // C5
      osc1.frequency.setValueAtTime(659.25, now + 0.18); // E5

      osc1.connect(masterGain);

      if (typeof ctx.createMediaStreamDestination === 'function') {
        const dest = ctx.createMediaStreamDestination();
        masterGain.connect(dest);
        const testAudio = document.createElement('audio');
        testAudio.srcObject = dest.stream;
        testAudio.volume = Math.min(1, Math.max(0.1, micSettings.outputVolume));
        if (selectedSpeakerId && typeof (testAudio as any).setSinkId === 'function') {
          await (testAudio as any).setSinkId(selectedSpeakerId).catch(() => {});
        }
        await testAudio.play().catch(() => {
          masterGain.connect(ctx.destination);
        });
        osc1.start(now);
        osc1.stop(now + 0.56);
        window.setTimeout(() => {
          testAudio.srcObject = null;
          ctx.close().catch(() => {});
          setIsPlayingSpeakerTest(false);
        }, 620);
      } else {
        masterGain.connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.56);
        window.setTimeout(() => {
          ctx.close().catch(() => {});
          setIsPlayingSpeakerTest(false);
        }, 620);
      }
    } catch {
      setIsPlayingSpeakerTest(false);
    }
  };

  const handleConnectBluetoothEarbuds = async () => {
    const { mics } = await refreshDevices();
    const btMic = findBluetoothInputDevice(mics);
    if (btMic?.deviceId) {
      handleSelectMic(btMic.deviceId);
    } else {
      startTestStream(selectedMicId, micSettings);
    }
  };

  const recordThreeSecondTest = () => {
    const targetStream = pipelineRef.current?.processedStream || rawStreamRef.current;
    if (!targetStream) return;
    setIsRecordingTest(true);
    setTestCountdown(3);
    if (recordedClipRef.current) {
      URL.revokeObjectURL(recordedClipRef.current);
      recordedClipRef.current = null;
    }
    if (testTimerRef.current) {
      clearInterval(testTimerRef.current);
      testTimerRef.current = null;
    }
    setRecordedClip(null);

    const chunks: Blob[] = [];
    const { recorder, mimeType } = createSafeMediaRecorder(targetStream);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      if (testTimerRef.current) {
        clearInterval(testTimerRef.current);
        testTimerRef.current = null;
      }
      setTestCountdown(0);
      const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      recordedClipRef.current = url;
      setRecordedClip(url);
      setIsRecordingTest(false);
    };

    recorder.start(200);
    testTimerRef.current = window.setInterval(() => {
      setTestCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }, 3000);
  };

  if (!isOpen) return null;

  const isClipping = micLevel >= 92;
  const connectedBluetoothMic = findBluetoothInputDevice(availableMics);
  const selectedMicObj = availableMics.find((m) => m.deviceId === selectedMicId);
  const isUsingBluetooth = isBluetoothAudioDevice(selectedMicObj);
  const effectiveVolumePct = Math.round(Math.min(1, Math.max(0.25, micSettings.outputVolume)) * 100);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#111b21] border-t sm:border border-[#222e35] rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 sm:p-6 shadow-2xl relative animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200 max-h-[92dvh] overflow-y-auto pb-safe"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 min-h-[40px] min-w-[40px] rounded-full text-slate-400 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition"
          title="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4 pr-10">
          <div className="w-11 h-11 rounded-2xl bg-[#00a884]/15 border border-[#00a884]/40 flex items-center justify-center text-[#00a884] shrink-0">
            {isUsingBluetooth ? <Headphones className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="font-bold text-slate-100 text-base sm:text-lg">Call Audio &amp; Mic Studio</h3>
            <p className="text-xs text-slate-400">
              {isCapturing ? 'Mic active & ready to talk' : 'Bluetooth HFP, speaker output & DSP filter'}
            </p>
          </div>
        </div>

        {/* Dedicated Bluetooth Earbuds Quick Panel */}
        <div
          className={`mb-3.5 p-3 rounded-2xl border space-y-2.5 ${
            isUsingBluetooth
              ? 'bg-sky-950/35 border-sky-500/40'
              : 'bg-[#0b141a] border-[#222e35]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  isUsingBluetooth
                    ? 'bg-sky-500/20 text-sky-400'
                    : connectedBluetoothMic
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-[#182229] text-slate-400'
                }`}
              >
                <Bluetooth className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-100 truncate">
                  {isUsingBluetooth
                    ? `Earbuds Active: ${selectedMicObj?.label || 'Bluetooth Mic'}`
                    : connectedBluetoothMic
                    ? `Earbuds Ready: ${connectedBluetoothMic.label}`
                    : 'Bluetooth Earbuds Mic'}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {connectedBluetoothMic
                    ? 'Hands-Free (HFP/SCO) routing ready for live calls'
                    : 'Pair earbuds in Android Bluetooth, then tap Scan Devices'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConnectBluetoothEarbuds}
              className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold shrink-0 transition ${
                isUsingBluetooth
                  ? 'bg-sky-500/20 border border-sky-400/40 text-sky-300'
                  : 'bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a]'
              }`}
            >
              {isUsingBluetooth ? 'Active' : connectedBluetoothMic ? 'Use Earbuds' : 'Scan Earbuds'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/5 text-[11px]">
            <span className="text-slate-300">Auto-use Bluetooth earbuds when connected</span>
            <button
              type="button"
              role="switch"
              aria-checked={micSettings.preferBluetoothMic}
              onClick={() =>
                applySettingsUpdate(
                  { ...micSettings, preferBluetoothMic: !micSettings.preferBluetoothMic },
                  false
                )
              }
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                micSettings.preferBluetoothMic ? 'bg-[#00a884]' : 'bg-[#374248]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  micSettings.preferBluetoothMic ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Microphone Input & Speaker Output Device Selectors */}
        <div className="mb-3.5 space-y-2.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Microphone Input
              </label>
              <button
                type="button"
                onClick={refreshDevices}
                className="text-[11px] text-[#00a884] hover:underline font-semibold flex items-center gap-1"
                title="Scan for newly connected microphones or speakers"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Scan Devices</span>
              </button>
            </div>
            <select
              value={selectedMicId}
              onChange={(e) => handleSelectMic(e.target.value)}
              className="w-full min-h-[42px] bg-[#0b141a] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-slate-200 outline-none focus:border-[#00a884]"
            >
              <option value="">System Default Microphone</option>
              {availableMics.map((mic, idx) => (
                <option key={mic.deviceId || idx} value={mic.deviceId}>
                  {formatAudioInputLabel(mic, idx)}
                </option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-2xl bg-[#0b141a] border border-[#222e35] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Speaker className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Speaker / Earpiece Output</span>
              </label>
              <button
                type="button"
                onClick={handlePlaySpeakerTest}
                disabled={isPlayingSpeakerTest}
                className="px-2.5 py-1 rounded-lg bg-[#202c33] hover:bg-[#2a3942] border border-[#2a3942] text-[11px] font-semibold text-emerald-300 flex items-center gap-1 transition disabled:opacity-60"
              >
                <Volume2 className="w-3 h-3" />
                <span>{isPlayingSpeakerTest ? 'Playing...' : 'Test Speaker'}</span>
              </button>
            </div>

            {availableSpeakers.length > 0 ? (
              <select
                value={selectedSpeakerId}
                onChange={(e) => handleSelectSpeaker(e.target.value)}
                className="w-full min-h-[40px] bg-[#111b21] border border-[#2a3942] rounded-xl px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-[#00a884]"
              >
                <option value="">System Default Speaker</option>
                {availableSpeakers.map((spk, idx) => (
                  <option key={spk.deviceId || idx} value={spk.deviceId}>
                    {formatAudioOutputLabel(spk, idx)}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-[11px] text-slate-400">
                Using device default speaker/headset route.
              </p>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">Call Speaker Volume</span>
                <span className="font-mono font-bold text-[#00a884]">{effectiveVolumePct}%</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.0}
                step={0.05}
                value={Math.min(1, Math.max(0.25, micSettings.outputVolume))}
                onChange={(e) =>
                  applySettingsUpdate(
                    { ...micSettings, outputVolume: Number(e.target.value) },
                    false
                  )
                }
                className="w-full accent-[#00a884] cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Voice Profile Presets */}
        <div className="mb-3.5">
          <span className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
            Voice Processing Mode
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'balanced' as const, label: 'Voice Call', sub: 'Balanced' },
              { id: 'noisy_room' as const, label: 'Noisy Place', sub: 'Max Filter' },
              { id: 'studio' as const, label: 'Studio', sub: 'Raw Direct' },
            ].map((p) => {
              const active = micSettings.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  className={`py-2 px-2 rounded-xl border text-center transition ${
                    active
                      ? 'bg-[#00a884]/15 border-[#00a884] text-[#00a884]'
                      : 'bg-[#0b141a] border-[#222e35] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <p className="text-xs font-bold">{p.label}</p>
                  <p className="text-[10px] opacity-80">{p.sub}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mic Boost, DSP Passthrough & Start Muted Toggles */}
        <div className="mb-4 p-3.5 rounded-2xl bg-[#0b141a] border border-[#222e35] space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-200 font-semibold flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Mic Sensitivity Boost</span>
              </span>
              <span className="font-mono font-bold text-[#00a884]">
                {Math.round(micSettings.micGain * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.6}
              max={2.4}
              step={0.05}
              value={micSettings.micGain}
              disabled={!micSettings.dspEnabled}
              onChange={(e) =>
                applySettingsUpdate(
                  { ...micSettings, micGain: Number(e.target.value) },
                  false
                )
              }
              className="w-full accent-[#00a884] cursor-pointer disabled:opacity-45"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-1 text-[11px]">
            {[
              { key: 'echoCancellation' as const, label: 'Echo Cancel' },
              { key: 'noiseSuppression' as const, label: 'Noise Filter' },
              { key: 'autoGainControl' as const, label: 'Auto Level' },
            ].map((toggle) => {
              const on = micSettings[toggle.key];
              return (
                <button
                  key={toggle.key}
                  type="button"
                  onClick={() =>
                    applySettingsUpdate(
                      { ...micSettings, [toggle.key]: !on },
                      true
                    )
                  }
                  className={`py-2 px-2 rounded-xl border font-semibold transition flex items-center justify-center gap-1 ${
                    on
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#182229] border-[#2a3942] text-slate-400'
                  }`}
                >
                  <Sliders className="w-3 h-3" />
                  <span>{toggle.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/5 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Voice Clarity DSP (off = Direct Raw Mic)</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={micSettings.dspEnabled}
                onClick={() =>
                  applySettingsUpdate(
                    { ...micSettings, dspEnabled: !micSettings.dspEnabled },
                    true
                  )
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  micSettings.dspEnabled ? 'bg-[#00a884]' : 'bg-[#374248]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    micSettings.dspEnabled ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300 flex items-center gap-1.5">
                <MicOff className="w-3.5 h-3.5 text-slate-400" />
                <span>Start calls muted by default</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={micSettings.startMutedOnJoin}
                onClick={() =>
                  applySettingsUpdate(
                    { ...micSettings, startMutedOnJoin: !micSettings.startMutedOnJoin },
                    false
                  )
                }
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  micSettings.startMutedOnJoin ? 'bg-[#00a884]' : 'bg-[#374248]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    micSettings.startMutedOnJoin ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {permissionError ? (
          <div className="bg-rose-950/40 border border-rose-500/30 rounded-2xl p-4 text-xs text-rose-300 flex items-start gap-3 my-3">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            <div>
              <p className="font-semibold">{permissionError}</p>
              <p className="mt-1 text-slate-400 leading-relaxed">
                Check browser site permissions (lock icon in address bar), Android App Settings -&gt; Microphone, or switch input above.
              </p>
              <button
                type="button"
                onClick={() => startTestStream()}
                className="mt-3 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Mic Access</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 my-3">
            {/* Live Volume Meter with Clipping & Peak Hold */}
            <div className="bg-[#0b141a] rounded-2xl p-3.5 border border-[#222e35]">
              <div className="flex justify-between items-center text-xs mb-2 text-slate-300">
                <span className="flex items-center gap-1.5 font-medium">
                  <Waves className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>{micSettings.dspEnabled ? 'Processed Signal Level' : 'Direct Raw Signal Level'}</span>
                </span>
                <div className="flex items-center gap-2">
                  {isClipping && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/50 text-[10px] font-extrabold text-rose-300 uppercase tracking-wider animate-pulse">
                      Clipping
                    </span>
                  )}
                  <span
                    className={`font-mono font-bold flex items-center gap-1.5 ${
                      isClipping ? 'text-rose-400' : 'text-[#00a884]'
                    }`}
                  >
                    {peakLevel >= 5 && !isClipping && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00a884]" />
                    )}
                    {micLevel}%
                  </span>
                </div>
              </div>
              <div className="relative h-3.5 bg-[#202c33] rounded-full overflow-hidden p-0.5">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${
                    isClipping
                      ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                      : 'bg-gradient-to-r from-[#00a884] via-emerald-400 to-cyan-400'
                  }`}
                  style={{ width: `${micLevel}%` }}
                />
                {peakLevel > 4 && (
                  <span
                    className="absolute top-0 bottom-0 w-0.5 bg-white/80 transition-all duration-150"
                    style={{ left: `${Math.min(99, peakLevel)}%` }}
                    title={`Peak: ${peakLevel}%`}
                  />
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-2">
                {isClipping
                  ? 'Signal peaking — lower Mic Sensitivity Boost slightly to prevent audio distortion.'
                  : peakLevel >= 5
                  ? micSettings.dspEnabled
                    ? 'Voice detected cleanly with active rumble filter & speech compressor.'
                    : 'Voice detected cleanly on Direct Raw Mic passthrough.'
                  : 'Speak into your mic — if it stays at 0%, turn off Voice Clarity DSP or pick another input.'}
              </p>
            </div>

            {/* Loopback Test */}
            <div className="bg-[#0b141a] rounded-2xl p-3.5 border border-[#222e35] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#00a884]" />
                    <span>3-Second Loopback Test</span>
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Hear how the other caller hears your voice.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={recordThreeSecondTest}
                  disabled={isRecordingTest || !isCapturing}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] font-bold text-xs flex items-center gap-2 transition disabled:opacity-50"
                >
                  {isRecordingTest ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping" />
                      <span>Recording ({Math.max(1, testCountdown)}s)...</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>Record Sample</span>
                    </>
                  )}
                </button>

                {recordedClip && (
                  <button
                    type="button"
                    onClick={async () => {
                      const audio = new Audio(recordedClip);
                      audio.volume = Math.min(1, Math.max(0.1, micSettings.outputVolume));
                      if (selectedSpeakerId && typeof (audio as any).setSinkId === 'function') {
                        await (audio as any).setSinkId(selectedSpeakerId).catch(() => {});
                      }
                      audio.play().catch(() => {});
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] border border-[#00a884]/40 text-emerald-300 font-semibold text-xs flex items-center gap-2 transition"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Play Sample</span>
                  </button>
                )}
              </div>

              {recordedClip && (
                <audio src={recordedClip} controls className="w-full h-9 pt-1" />
              )}
            </div>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Settings auto-save &amp; apply live during calls
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-white text-xs font-bold transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
