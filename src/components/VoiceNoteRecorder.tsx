import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Mic,
  Trash2,
  Send,
  Loader2,
  RefreshCw,
  AlertCircle,
  X,
  SlidersHorizontal,
  Pause,
  Play,
  Square,
  Bluetooth,
} from 'lucide-react';
import {
  acquireMicrophoneStream,
  createProcessedMicStream,
  createSafeMediaRecorder,
  findBluetoothInputDevice,
  formatAudioInputLabel,
  formatMicrophoneError,
  getSavedMicDeviceId,
  getSavedMicSettings,
  isBluetoothAudioDevice,
  listAudioInputDevices,
  ProcessedMicPipeline,
  saveMicDeviceId,
} from '../utils/microphone.ts';

interface VoiceNoteRecorderProps {
  onSendVoiceNote: (base64Audio: string, durationSeconds: number) => void;
  onCancel: () => void;
  existingCallStream?: MediaStream | null;
  onOpenMicTest?: () => void;
}

export function VoiceNoteRecorder({
  onSendVoiceNote,
  onCancel,
  existingCallStream = null,
  onOpenMicTest,
}: VoiceNoteRecorderProps) {
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isStarting, setIsStarting] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [previewAudio, setPreviewAudio] = useState<{
    url: string;
    base64: string;
    duration: number;
  } | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [liveLevel, setLiveLevel] = useState(0);
  const [peakLevel, setPeakLevel] = useState(0);
  const [availableMics, setAvailableMics] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>(() => getSavedMicDeviceId());

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rawStreamRef = useRef<MediaStream | null>(null);
  const pipelineRef = useRef<ProcessedMicPipeline | null>(null);
  const animRef = useRef<number | null>(null);
  const recorderMimeTypeRef = useRef<string>('audio/webm');
  const isMountedRef = useRef(true);
  const isPausedRef = useRef(false);
  const previewUrlRef = useRef<string | null>(null);

  const stopResources = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animRef.current) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.onstop = null;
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
  }, []);

  const clearPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewAudio(null);
  }, []);

  const startRecording = useCallback(
    async (overrideDeviceId?: string) => {
      stopResources();
      clearPreview();
      if (!isMountedRef.current) return;

      setMicError(null);
      setIsStarting(true);
      setIsPaused(false);
      isPausedRef.current = false;
      setRecordingSeconds(0);
      setLiveLevel(0);
      setPeakLevel(0);

      const deviceIdToUse = overrideDeviceId !== undefined ? overrideDeviceId : selectedMicId;
      const micSettings = getSavedMicSettings();

      try {
        const { stream, actualDeviceId } = await acquireMicrophoneStream(
          deviceIdToUse || undefined,
          existingCallStream,
          micSettings
        );

        if (!isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        stream.getAudioTracks().forEach((track) => {
          track.enabled = true;
        });

        rawStreamRef.current = stream;
        if (actualDeviceId && actualDeviceId !== selectedMicId) {
          setSelectedMicId(actualDeviceId);
          saveMicDeviceId(actualDeviceId);
        }

        const mics = await listAudioInputDevices();
        if (isMountedRef.current) {
          setAvailableMics(mics);
        }

        const highPassHz =
          micSettings.preset === 'noisy_room'
            ? 120
            : micSettings.preset === 'studio'
            ? isBluetoothAudioDevice(mics.find((m) => m.deviceId === (actualDeviceId || deviceIdToUse)))
              ? 45
              : 40
            : isBluetoothAudioDevice(mics.find((m) => m.deviceId === (actualDeviceId || deviceIdToUse)))
            ? 105
            : 85;
        const pipeline = createProcessedMicStream(stream, micSettings.micGain, highPassHz);
        pipelineRef.current = pipeline;

        if (pipeline.analyser) {
          const analyser = pipeline.analyser;
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const updateLevel = () => {
            if (!isMountedRef.current) return;
            if (!isPausedRef.current) {
              analyser.getByteFrequencyData(dataArray);
              let sum = 0;
              for (let i = 0; i < dataArray.length; i++) {
                sum += dataArray[i];
              }
              const avg = sum / dataArray.length;
              const pct = Math.min(100, Math.round((avg / 96) * 100));
              setLiveLevel(pct);
              setPeakLevel((prev) => Math.max(prev, pct));
            } else {
              setLiveLevel(0);
            }
            animRef.current = requestAnimationFrame(updateLevel);
          };
          updateLevel();
        }

        const recordStream = pipeline.processedStream || stream;
        const { recorder, mimeType } = createSafeMediaRecorder(recordStream);
        recorderMimeTypeRef.current = mimeType;
        mediaRecorderRef.current = recorder;
        audioChunksRef.current = [];

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        recorder.onerror = () => {
          if (!isMountedRef.current) return;
          setMicError('Recording error occurred. Try switching microphone or retrying.');
          stopResources();
        };

        recorder.start(200);
        setIsStarting(false);

        timerRef.current = window.setInterval(() => {
          if (!isPausedRef.current) {
            setRecordingSeconds((prev) => prev + 1);
          }
        }, 1000);
      } catch (err: any) {
        console.error('Error starting voice recorder:', err);
        if (!isMountedRef.current) return;
        setIsStarting(false);
        setMicError(formatMicrophoneError(err));
        const mics = await listAudioInputDevices();
        if (isMountedRef.current) {
          setAvailableMics(mics);
        }
      }
    },
    [clearPreview, existingCallStream, selectedMicId, stopResources]
  );

  useEffect(() => {
    isMountedRef.current = true;
    startRecording();
    return () => {
      isMountedRef.current = false;
      stopResources();
      clearPreview();
    };
  }, []);

  const handleSelectMic = (deviceId: string) => {
    setSelectedMicId(deviceId);
    saveMicDeviceId(deviceId);
    startRecording(deviceId);
  };

  const handleTogglePause = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    try {
      if (recorder.state === 'recording' && typeof recorder.pause === 'function') {
        recorder.pause();
        isPausedRef.current = true;
        setIsPaused(true);
      } else if (recorder.state === 'paused' && typeof recorder.resume === 'function') {
        recorder.resume();
        isPausedRef.current = false;
        setIsPaused(false);
      }
    } catch {}
  };

  const finalizeRecording = (mode: 'send' | 'preview') => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    setIsProcessing(true);

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const duration = Math.max(1, recordingSeconds);

    recorder.onstop = () => {
      const mimeType = recorder.mimeType || recorderMimeTypeRef.current || 'audio/webm';
      const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });

      if (audioBlob.size === 0) {
        setIsProcessing(false);
        setMicError('Captured empty audio. Record for at least 1 second or switch mic.');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        stopResources();
        setIsProcessing(false);
        if (mode === 'send') {
          clearPreview();
          onSendVoiceNote(base64, duration);
        } else {
          const objectUrl = URL.createObjectURL(audioBlob);
          previewUrlRef.current = objectUrl;
          setPreviewAudio({ url: objectUrl, base64, duration });
        }
      };
      reader.readAsDataURL(audioBlob);
    };

    try {
      if (
        (recorder.state === 'recording' || recorder.state === 'paused') &&
        typeof recorder.requestData === 'function'
      ) {
        recorder.requestData();
      }
      recorder.stop();
    } catch {
      setIsProcessing(false);
      setMicError('Could not finalize audio recording. Please try again.');
    }
  };

  const handleCancel = () => {
    stopResources();
    clearPreview();
    onCancel();
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  if (micError) {
    return (
      <div className="bg-rose-950/75 border border-rose-500/40 rounded-2xl p-2.5 px-3 w-full space-y-2">
        <div className="flex items-start justify-between gap-2 text-xs text-rose-200">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="leading-snug">{micError}</span>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/50 shrink-0"
            title="Cancel voice note"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableMics.length > 1 && (
            <select
              value={selectedMicId}
              onChange={(e) => handleSelectMic(e.target.value)}
              className="min-h-[38px] bg-slate-900 border border-rose-500/30 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 outline-none max-w-[200px]"
            >
              <option value="">Default Microphone</option>
              {availableMics.map((mic, idx) => (
                <option key={mic.deviceId || idx} value={mic.deviceId}>
                  {formatAudioInputLabel(mic, idx)}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => startRecording()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Mic</span>
          </button>

          {onOpenMicTest && (
            <button
              type="button"
              onClick={() => {
                handleCancel();
                onOpenMicTest();
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
              <span>Mic Studio</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Pre-Send Draft Review Mode
  if (previewAudio) {
    return (
      <div className="flex items-center gap-2 sm:gap-3 bg-[#1f2c34] border border-[#00a884]/40 rounded-2xl p-2 px-3 w-full">
        <button
          type="button"
          onClick={handleCancel}
          className="min-h-[40px] min-w-[40px] rounded-full text-slate-400 hover:text-rose-400 hover:bg-rose-900/30 flex items-center justify-center transition shrink-0"
          title="Discard voice note"
        >
          <Trash2 className="w-4 h-4" />
        </button>

        <audio
          src={previewAudio.url}
          controls
          className="flex-1 h-9 min-w-0"
        />

        <span className="text-[11px] font-mono text-emerald-300 shrink-0 hidden sm:inline">
          {formatTime(previewAudio.duration)}
        </span>

        <button
          type="button"
          onClick={() => startRecording()}
          className="min-h-[40px] px-2.5 rounded-xl bg-[#2a3942] hover:bg-[#374854] text-slate-200 text-xs font-semibold flex items-center gap-1 transition shrink-0"
          title="Re-record"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Redo</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const payload = previewAudio;
            clearPreview();
            onSendVoiceNote(payload.base64, payload.duration);
          }}
          className="min-h-[42px] px-3.5 rounded-full bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] font-bold text-xs flex items-center gap-1.5 shadow-lg transition shrink-0"
          title="Send voice note"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send</span>
        </button>
      </div>
    );
  }

  const showSilentMicHint = !isStarting && !isPaused && recordingSeconds >= 2 && peakLevel < 2;
  const connectedBluetoothMic = findBluetoothInputDevice(availableMics);
  const activeMicObj = availableMics.find((m) => m.deviceId === selectedMicId);
  const isUsingBluetooth = isBluetoothAudioDevice(activeMicObj);

  return (
    <div className="flex flex-col gap-1.5 w-full">
      {showSilentMicHint && (
        <div className="flex items-center justify-between gap-2 px-3 py-1 rounded-xl bg-amber-950/70 border border-amber-500/30 text-[11px] text-amber-200">
          <span>No audio detected yet — check mute or tune mic boost:</span>
          {availableMics.length > 1 ? (
            <select
              value={selectedMicId}
              onChange={(e) => handleSelectMic(e.target.value)}
              className="bg-slate-900 border border-amber-500/40 rounded-lg px-2 py-0.5 text-[11px] text-amber-100 outline-none max-w-[170px]"
            >
              <option value="">Default Mic</option>
              {availableMics.map((mic, idx) => (
                <option key={mic.deviceId || idx} value={mic.deviceId}>
                  {formatAudioInputLabel(mic, idx)}
                </option>
              ))}
            </select>
          ) : (
            onOpenMicTest && (
              <button
                type="button"
                onClick={() => {
                  handleCancel();
                  onOpenMicTest();
                }}
                className="underline font-semibold hover:text-white shrink-0"
              >
                Mic Studio
              </button>
            )
          )}
        </div>
      )}

      <div className="flex items-center gap-1.5 sm:gap-2.5 bg-rose-950/60 border border-rose-500/30 rounded-2xl p-1.5 sm:p-2 px-2.5 sm:px-3 w-full">
        <div className="flex items-center gap-1.5 text-rose-400 font-mono text-sm shrink-0">
          <span
            className={`w-2.5 h-2.5 rounded-full inline-block ${
              isPaused ? 'bg-amber-400' : 'bg-rose-500 animate-ping'
            }`}
          />
          {isUsingBluetooth ? (
            <Bluetooth className="w-4 h-4 text-sky-400" />
          ) : (
            <Mic className="w-4 h-4 text-rose-400" />
          )}
          <span className="font-semibold tabular-nums text-xs sm:text-sm">
            {isStarting ? '...' : formatTime(recordingSeconds)}
          </span>
        </div>

        {/* Live Microphone Amplitude Bars */}
        <div className="flex-1 flex items-center justify-center gap-1 overflow-hidden h-6">
          {[...Array(18)].map((_, i) => {
            const distanceFromCenter = Math.abs(i - 8.5) / 8.5;
            const dynamicBar =
              !isPaused && liveLevel > 2
                ? Math.max(18, Math.min(100, liveLevel * (1 - distanceFromCenter * 0.45) + ((i * 11) % 18)))
                : 16;
            return (
              <span
                key={i}
                className={`w-1 rounded-full transition-all duration-75 ${
                  isPaused
                    ? 'bg-amber-400/50'
                    : liveLevel > 5
                    ? 'bg-emerald-400'
                    : 'bg-rose-400/50'
                }`}
                style={{ height: `${dynamicBar}%` }}
              />
            );
          })}
        </div>

        {!isPaused && liveLevel >= 92 && (
          <span className="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-500/50 text-[9px] font-extrabold text-rose-300 uppercase shrink-0">
            Clip
          </span>
        )}

        {isUsingBluetooth ? (
          <span
            title={`Recording via Bluetooth earbuds: ${activeMicObj?.label || 'Bluetooth Mic'}`}
            className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-[10px] font-bold text-sky-300 flex items-center gap-1 shrink-0"
          >
            <Bluetooth className="w-3 h-3" />
            <span className="hidden sm:inline">Earbuds</span>
          </span>
        ) : (
          connectedBluetoothMic && (
            <button
              type="button"
              onClick={() => handleSelectMic(connectedBluetoothMic.deviceId)}
              title={`Switch to Bluetooth earbuds (${connectedBluetoothMic.label})`}
              className="px-2 py-1 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-[10px] font-bold text-sky-200 flex items-center gap-1 shrink-0 transition"
            >
              <Bluetooth className="w-3 h-3" />
              <span className="hidden sm:inline">Use Earbuds</span>
            </button>
          )
        )}

        {availableMics.length > 1 && (
          <select
            value={selectedMicId}
            onChange={(e) => handleSelectMic(e.target.value)}
            aria-label="Select microphone input"
            title="Switch microphone / Bluetooth earbuds"
            className="hidden sm:block bg-slate-900/90 border border-rose-500/30 rounded-xl px-2 py-1 text-[11px] text-slate-200 outline-none max-w-[140px] truncate shrink-0"
          >
            <option value="">Default Mic</option>
            {availableMics.map((mic, idx) => (
              <option key={mic.deviceId || idx} value={mic.deviceId}>
                {formatAudioInputLabel(mic, idx)}
              </option>
            ))}
          </select>
        )}

        {onOpenMicTest && (
          <button
            type="button"
            onClick={() => {
              handleCancel();
              onOpenMicTest();
            }}
            className="hidden sm:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-slate-300 hover:text-[#00a884] hover:bg-black/25 transition shrink-0"
            title="Open Mic & Boost Studio"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[40px] min-w-[40px] rounded-full text-slate-400 hover:text-rose-400 hover:bg-rose-900/30 flex items-center justify-center transition"
            title="Discard recording"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleTogglePause}
            disabled={isStarting || isProcessing}
            className="min-h-[40px] min-w-[40px] rounded-full bg-black/30 hover:bg-black/45 text-slate-200 flex items-center justify-center transition disabled:opacity-40"
            title={isPaused ? 'Resume recording' : 'Pause recording'}
          >
            {isPaused ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => finalizeRecording('preview')}
            disabled={isStarting || isProcessing}
            className="min-h-[40px] min-w-[40px] rounded-full bg-black/30 hover:bg-black/45 text-amber-300 flex items-center justify-center transition disabled:opacity-40"
            title="Stop & listen before sending"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => finalizeRecording('send')}
            disabled={isProcessing || isStarting}
            className="min-h-[40px] px-3 sm:px-3.5 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-semibold text-xs flex items-center gap-1.5 shadow-lg shadow-rose-600/30 transition disabled:opacity-50"
            title="Send voice note"
          >
            {isProcessing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Send</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
