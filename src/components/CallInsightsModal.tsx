import { useState } from 'react';
import {
  X,
  Sparkles,
  CheckCircle2,
  Circle,
  ListChecks,
  Lightbulb,
  FileText,
  Copy,
  Check,
  Send,
  RefreshCw,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Volume2,
} from 'lucide-react';
import { CallInsights } from '../types/chat.ts';

interface CallInsightsModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomName: string;
  callType?: 'audio' | 'video';
  durationSeconds?: number;
  insights: CallInsights | null;
  isLoading: boolean;
  error: string | null;
  audioUrl?: string;
  onToggleActionItem?: (index: number) => void;
  onRegenerate?: () => void;
  onPostToChat?: (formattedSummary: string) => void;
}

function formatDurationBadge(seconds?: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function CallInsightsModal({
  isOpen,
  onClose,
  roomName,
  callType = 'audio',
  durationSeconds = 0,
  insights,
  isLoading,
  error,
  audioUrl,
  onToggleActionItem,
  onRegenerate,
  onPostToChat,
}: CallInsightsModalProps) {
  const [copied, setCopied] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  if (!isOpen) return null;

  const buildShareText = (data: CallInsights) => {
    const lines: string[] = [
      `📞 Call Summary: ${data.title}`,
      `Room: ${roomName} (${callType === 'video' ? 'Video' : 'Voice'} · ${formatDurationBadge(durationSeconds)})`,
      '',
      data.summary,
    ];
    if (data.actionItems.length > 0) {
      lines.push('', '✅ Action Items:');
      data.actionItems.forEach((item) => {
        const ownerTag = item.owner ? ` [${item.owner}]` : '';
        lines.push(`• ${item.task}${ownerTag}`);
      });
    }
    if (data.decisions.length > 0) {
      lines.push('', '💡 Key Decisions:');
      data.decisions.forEach((d) => lines.push(`• ${d}`));
    }
    return lines.join('\n');
  };

  const handleCopy = () => {
    if (!insights) return;
    navigator.clipboard.writeText(buildShareText(insights)).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  const sentimentStyle =
    insights?.sentiment === 'positive'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
      : insights?.sentiment === 'urgent'
      ? 'bg-rose-500/15 text-rose-300 border-rose-400/30'
      : insights?.sentiment === 'mixed'
      ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
      : 'bg-sky-500/15 text-sky-300 border-sky-400/30';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] bg-[#111b21] border border-[#222e35] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#182229] border-b border-[#222e35] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#00a884]/20 border border-[#00a884]/35 text-[#00a884] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                Gemini Call Summary &amp; Insights
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {roomName} · {callType === 'video' ? 'Video' : 'Voice'} Call
                {durationSeconds > 0 ? ` · ${formatDurationBadge(durationSeconds)}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-[#202c33] transition"
            aria-label="Close call insights"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {audioUrl && (
            <div className="p-3 rounded-2xl bg-[#182229] border border-[#222e35] flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300 shrink-0">
                <Volume2 className="w-4 h-4 text-[#00a884]" />
                <span>Call Recording</span>
              </div>
              <audio controls src={audioUrl} className="w-full h-8 flex-1" />
              <a
                href={audioUrl}
                download={`call-${roomName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webm`}
                className="px-2.5 py-1.5 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5 shrink-0 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save</span>
              </a>
            </div>
          )}

          {isLoading ? (
            <div className="py-12 px-4 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#00a884]/15 border border-[#00a884]/30 text-[#00a884] flex items-center justify-center mx-auto">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">
                  Analyzing conversation with Gemini AI...
                </p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Transcribing recorded audio &amp; captions and extracting key summary points, decisions, and actionable next steps.
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="p-4 rounded-2xl bg-rose-950/35 border border-rose-500/35 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-rose-200">
                    Could not generate call insights
                  </p>
                  <p className="text-xs text-rose-200/85 leading-relaxed">{error}</p>
                </div>
              </div>
              {onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Try Again</span>
                </button>
              )}
            </div>
          ) : insights ? (
            <>
              {/* Title + Summary Card */}
              <div className="p-4 rounded-2xl bg-[#182229] border border-[#222e35] space-y-2.5">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <h4 className="text-sm font-bold text-white leading-snug">
                    {insights.title}
                  </h4>
                  <div className="flex items-center gap-1.5">
                    {insights.sentiment && (
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${sentimentStyle}`}
                      >
                        {insights.sentiment}
                      </span>
                    )}
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#202c33] text-slate-300 border border-[#2a3942]">
                      {insights.source === 'both'
                        ? 'Recording + Captions'
                        : insights.source === 'recording'
                        ? 'From Recording'
                        : 'From Transcription'}
                    </span>
                  </div>
                </div>
                <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                  {insights.summary}
                </p>

                {insights.keyTopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {insights.keyTopics.map((topic, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] px-2.5 py-0.5 rounded-lg bg-[#202c33] text-emerald-300 border border-[#2a3942]"
                      >
                        # {topic}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Actionable Insights / Action Items */}
              <div className="p-4 rounded-2xl bg-[#182229] border border-[#222e35] space-y-2.5">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <ListChecks className="w-4 h-4" />
                    <span>Actionable Insights ({insights.actionItems.length})</span>
                  </h5>
                </div>

                {insights.actionItems.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No explicit follow-up tasks were mentioned in this conversation.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {insights.actionItems.map((item, idx) => {
                      const priorityColor =
                        item.priority === 'high'
                          ? 'text-rose-300 bg-rose-500/15 border-rose-400/30'
                          : item.priority === 'low'
                          ? 'text-slate-300 bg-slate-500/15 border-slate-500/30'
                          : 'text-amber-300 bg-amber-500/15 border-amber-400/30';

                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onToggleActionItem?.(idx)}
                          className={`w-full text-left p-2.5 rounded-xl border flex items-start gap-2.5 transition ${
                            item.completed
                              ? 'bg-[#111b21]/60 border-[#222e35] opacity-65'
                              : 'bg-[#111b21] border-[#2a3942] hover:border-[#00a884]/50'
                          }`}
                        >
                          {item.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-[#00a884] shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <div className="flex-1 min-w-0 space-y-1">
                            <p
                              className={`text-xs leading-snug ${
                                item.completed
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-100 font-medium'
                              }`}
                            >
                              {item.task}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                              {item.owner && (
                                <span className="px-2 py-0.5 rounded-md bg-[#202c33] text-slate-300">
                                  Owner: {item.owner}
                                </span>
                              )}
                              {item.priority && (
                                <span
                                  className={`px-2 py-0.5 rounded-md border uppercase font-semibold ${priorityColor}`}
                                >
                                  {item.priority}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Key Decisions */}
              {insights.decisions.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#182229] border border-[#222e35] space-y-2">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                    <Lightbulb className="w-4 h-4" />
                    <span>Key Decisions &amp; Takeaways</span>
                  </h5>
                  <ul className="space-y-1.5 text-xs text-slate-200 list-disc list-inside">
                    {insights.decisions.map((decision, idx) => (
                      <li key={idx} className="leading-snug">
                        {decision}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Collapsible Full Transcript */}
              {insights.transcript && (
                <div className="rounded-2xl bg-[#182229] border border-[#222e35] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowTranscript((prev) => !prev)}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-[#202c33] transition"
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-slate-400" />
                      <span>Conversation Transcript</span>
                    </span>
                    {showTranscript ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                  {showTranscript && (
                    <div className="px-4 pb-3.5 pt-1 border-t border-[#222e35]">
                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-300 leading-relaxed max-h-52 overflow-y-auto">
                        {insights.transcript}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">
              Record a call or enable live transcription to generate Gemini AI insights.
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {insights && !isLoading && (
          <div className="px-5 py-3.5 bg-[#182229] border-t border-[#222e35] flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 transition"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#00a884]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Summary</span>
                  </>
                )}
              </button>

              {onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="px-3 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5 transition"
                  title="Regenerate insights with Gemini"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Regenerate</span>
                </button>
              )}
            </div>

            {onPostToChat && (
              <button
                type="button"
                onClick={() => {
                  onPostToChat(buildShareText(insights));
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Share to Chat</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
