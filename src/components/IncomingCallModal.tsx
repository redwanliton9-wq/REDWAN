import { Phone, PhoneOff, Video, Radio, AlertTriangle, Wifi } from 'lucide-react';
import { ActiveCall, CallQualityMetrics } from '../types/chat.ts';

interface IncomingCallModalProps {
  activeCall: ActiveCall;
  callQuality?: CallQualityMetrics;
  onAcceptAudio: () => void;
  onAcceptVideo: () => void;
  onDecline: () => void;
}

export function IncomingCallModal({
  activeCall,
  callQuality,
  onAcceptAudio,
  onAcceptVideo,
  onDecline,
}: IncomingCallModalProps) {
  const isVideoCall = activeCall.callType === 'video';
  const hasNetworkWarning =
    callQuality &&
    (callQuality.level === 'poor' ||
      callQuality.level === 'offline' ||
      callQuality.level === 'fair');

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[94%] max-w-md bg-[#111b21]/95 border border-emerald-500/60 rounded-3xl p-4 sm:p-5 shadow-2xl shadow-black/70 backdrop-blur-xl animate-in slide-in-from-top-6 duration-300">
      <div className="flex items-center gap-3.5">
        <div className="relative shrink-0">
          <span className="absolute inset-0 rounded-full bg-emerald-500/35 animate-ping" />
          <div className="relative w-14 h-14 rounded-full bg-gradient-to-br from-[#25D366] to-[#128C7E] flex items-center justify-center text-white font-bold text-xl shadow-lg">
            {isVideoCall ? (
              <Video className="w-6 h-6 text-white" />
            ) : (
              <Radio className="w-6 h-6 text-white" />
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-emerald-400">
            {isVideoCall ? 'Incoming REDTEXT Video Call' : 'Incoming REDTEXT Voice Call'}
          </p>
          <h4 className="font-bold text-white text-base truncate">{activeCall.callerName}</h4>
          <p className="text-xs text-slate-400 truncate">
            {isVideoCall ? 'End-to-end encrypted video call' : 'End-to-end encrypted voice call'}
          </p>
        </div>
      </div>

      {callQuality && (
        <div
          className={`mt-3 px-3 py-2 rounded-2xl border text-[11px] flex items-center gap-2 ${
            callQuality.level === 'offline' || callQuality.level === 'poor'
              ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
              : callQuality.level === 'fair'
              ? 'bg-amber-950/55 border-amber-500/35 text-amber-200'
              : 'bg-[#182229] border-[#222e35] text-emerald-300'
          }`}
        >
          {hasNetworkWarning ? (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Wifi className="w-3.5 h-3.5 shrink-0 text-[#25d366]" />
          )}
          <span className="truncate">
            {hasNetworkWarning
              ? callQuality.warningMessage || `${callQuality.label} detected before answering`
              : `Network: ${callQuality.label}${
                  callQuality.latencyMs !== null ? ` · ${callQuality.latencyMs} ms` : ''
                }`}
          </span>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2.5">
        <button
          type="button"
          onClick={onDecline}
          className="min-h-[44px] flex-1 py-2.5 px-3 rounded-full bg-rose-600/20 hover:bg-rose-600/30 active:scale-95 text-rose-300 font-semibold text-xs flex items-center justify-center gap-1.5 border border-rose-500/40 transition"
        >
          <PhoneOff className="w-4 h-4" />
          <span>Decline</span>
        </button>

        {isVideoCall ? (
          <>
            <button
              type="button"
              onClick={onAcceptAudio}
              className="min-h-[44px] py-2.5 px-3.5 rounded-full bg-[#202c33] hover:bg-[#2a3942] active:scale-95 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 border border-[#2a3942] transition"
              title="Answer with audio only"
            >
              <Phone className="w-4 h-4 text-emerald-400" />
              <span>Audio</span>
            </button>
            <button
              type="button"
              onClick={onAcceptVideo}
              className="min-h-[44px] flex-1 py-2.5 px-4 rounded-full bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg transition"
            >
              <Video className="w-4 h-4" />
              <span>Answer Video</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onAcceptAudio}
            className="min-h-[44px] flex-1 py-2.5 px-4 rounded-full bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg transition"
          >
            <Phone className="w-4 h-4" />
            <span>Answer</span>
          </button>
        )}
      </div>
    </div>
  );
}
