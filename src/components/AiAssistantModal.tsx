import { useState } from 'react';
import {
  X,
  Sparkles,
  Bot,
  FileText,
  Wand2,
  Send,
  Loader2,
  Copy,
  Check,
  RefreshCw,
  Lightbulb,
} from 'lucide-react';
import { ChatMessage } from '../types/chat.ts';

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomName: string;
  messages: ChatMessage[];
  onInsertText: (text: string) => void;
  onSendMessage: (text: string) => void;
}

export function AiAssistantModal({
  isOpen,
  onClose,
  roomName,
  messages,
  onInsertText,
  onSendMessage,
}: AiAssistantModalProps) {
  const [activeTab, setActiveTab] = useState<'summarize' | 'polish' | 'ask'>('summarize');

  // Summary state
  const [summaryData, setSummaryData] = useState<{ summary: string; bulletPoints: string[] } | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);

  // Polish state
  const [draftText, setDraftText] = useState('');
  const [selectedTone, setSelectedTone] = useState<'friendly' | 'professional' | 'concise' | 'humorous'>('friendly');
  const [polishedResult, setPolishedResult] = useState('');
  const [isPolishing, setIsPolishing] = useState(false);

  // Ask AI state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [isAsking, setIsAsking] = useState(false);

  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleSummarize = async () => {
    setIsSummarizing(true);
    try {
      const res = await fetch('/api/ai/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName,
          messages: messages.slice(-40),
        }),
      });
      const data = await res.json();
      setSummaryData({
        summary: data.summary || 'Summary completed.',
        bulletPoints: data.bulletPoints || [],
      });
    } catch (err) {
      console.error('Summary error:', err);
    } finally {
      setIsSummarizing(false);
    }
  };

  const handlePolish = async () => {
    if (!draftText.trim()) return;
    setIsPolishing(true);
    try {
      const res = await fetch('/api/ai/polish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: draftText,
          tone: selectedTone,
        }),
      });
      const data = await res.json();
      setPolishedResult(data.polished || draftText);
    } catch (err) {
      console.error('Polish error:', err);
      setPolishedResult(draftText);
    } finally {
      setIsPolishing(false);
    }
  };

  const handleAskAi = async () => {
    if (!aiQuestion.trim()) return;
    setIsAsking(true);
    try {
      const res = await fetch('/api/ai/smart-replies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ userName: 'User', content: aiQuestion }],
        }),
      });
      const data = await res.json();
      setAiAnswer(
        Array.isArray(data.replies)
          ? `Gemini Suggestion: "${data.replies[0]}"`
          : 'Gemini received your inquiry and is ready to assist.'
      );
    } catch (err) {
      console.error('Ask AI error:', err);
      setAiAnswer('Could not reach Gemini service at the moment.');
    } finally {
      setIsAsking(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg p-5 sm:p-6 shadow-2xl relative animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-slate-950 flex items-center justify-center font-bold shadow-lg shadow-emerald-500/20">
              <Sparkles className="w-5 h-5 fill-current" />
            </div>
            <div>
              <h3 className="font-bold text-slate-100 text-base flex items-center gap-2">
                <span>EchoLive Gemini AI</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono border border-emerald-500/30">
                  Updated
                </span>
              </h3>
              <p className="text-xs text-slate-400">Smart summarizer, tone polish, and quick replies</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950/90 border border-slate-800/80 rounded-2xl my-3 shrink-0 text-xs font-semibold">
          <button
            onClick={() => {
              setActiveTab('summarize');
              if (!summaryData) handleSummarize();
            }}
            className={`py-1.5 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
              activeTab === 'summarize'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Catch-up TL;DR</span>
          </button>

          <button
            onClick={() => setActiveTab('polish')}
            className={`py-1.5 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
              activeTab === 'polish'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Tone Polish</span>
          </button>

          <button
            onClick={() => setActiveTab('ask')}
            className={`py-1.5 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
              activeTab === 'ask'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Ask Assistant</span>
          </button>
        </div>

        {/* Tab 1: Summarize */}
        {activeTab === 'summarize' && (
          <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 animate-in fade-in duration-150">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="font-semibold">Room Conversation Catch-up</span>
              <button
                onClick={handleSummarize}
                disabled={isSummarizing}
                className="flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isSummarizing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {isSummarizing ? (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <Loader2 className="w-7 h-7 mx-auto animate-spin text-emerald-400" />
                <p className="text-xs">Analyzing recent room conversation with Gemini...</p>
              </div>
            ) : summaryData ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 text-xs leading-relaxed text-slate-200">
                  <p className="font-semibold text-emerald-400 mb-1 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Executive Summary</span>
                  </p>
                  <p>{summaryData.summary}</p>
                </div>

                {summaryData.bulletPoints.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                      Key Highlights & Takeaways
                    </span>
                    <ul className="space-y-1 text-slate-300 list-disc list-inside">
                      {summaryData.bulletPoints.map((point, idx) => (
                        <li key={idx} className="leading-snug">
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      onInsertText(summaryData.summary);
                      onClose();
                    }}
                    className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
                  >
                    Insert to Chat
                  </button>

                  <button
                    onClick={() => copyToClipboard(summaryData.summary)}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                    title="Copy summary"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-slate-400">
                <button
                  onClick={handleSummarize}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Generate Room Summary
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Polish Message */}
        {activeTab === 'polish' && (
          <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 animate-in fade-in duration-150">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Your Draft Message
              </label>
              <textarea
                rows={3}
                placeholder="Type your rough thought or draft here..."
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-500 resize-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Target Tone
              </label>
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                {(['friendly', 'professional', 'concise', 'humorous'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSelectedTone(t)}
                    className={`py-1.5 px-2 rounded-xl border capitalize transition ${
                      selectedTone === t
                        ? 'bg-emerald-950 border-emerald-500 text-emerald-300 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handlePolish}
              disabled={isPolishing || !draftText.trim()}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-semibold text-xs shadow-lg shadow-emerald-600/30 transition flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              {isPolishing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Rewrite with Gemini</span>
                </>
              )}
            </button>

            {polishedResult && (
              <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2">
                <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block">
                  Polished Result
                </span>
                <p className="text-xs text-slate-100 leading-relaxed font-sans">{polishedResult}</p>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    onClick={() => {
                      onInsertText(polishedResult);
                      onClose();
                    }}
                    className="flex-1 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                  >
                    Use in Composer
                  </button>
                  <button
                    onClick={() => {
                      onSendMessage(polishedResult);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Now</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Ask Assistant */}
        {activeTab === 'ask' && (
          <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 animate-in fade-in duration-150">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Ask Gemini Anything
              </label>
              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-1.5 focus-within:border-emerald-500">
                <input
                  type="text"
                  placeholder="e.g. Suggest a fun icebreaker or translate this to Spanish..."
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAskAi();
                  }}
                  className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 outline-none px-2"
                />
                <button
                  onClick={handleAskAi}
                  disabled={isAsking || !aiQuestion.trim()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-40 transition"
                >
                  {isAsking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Ask'}
                </button>
              </div>
            </div>

            {/* Quick Prompts */}
            <div className="space-y-1.5">
              <span className="text-[10px] uppercase font-bold text-slate-400">Quick Prompts</span>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[
                  'Suggest an audio call agenda',
                  'Give 3 polite ways to follow up',
                  'Draft a quick status update',
                ].map((qp) => (
                  <button
                    key={qp}
                    onClick={() => {
                      setAiQuestion(qp);
                    }}
                    className="px-2.5 py-1 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 text-left"
                  >
                    💡 {qp}
                  </button>
                ))}
              </div>
            </div>

            {aiAnswer && (
              <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 text-xs space-y-2">
                <p className="text-slate-200 leading-relaxed font-sans">{aiAnswer}</p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      onInsertText(aiAnswer);
                      onClose();
                    }}
                    className="flex-1 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
                  >
                    Insert to Composer
                  </button>
                  <button
                    onClick={() => copyToClipboard(aiAnswer)}
                    className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="pt-3 border-t border-slate-800/80 shrink-0 mt-2">
          <p className="text-[11px] text-slate-500 text-center font-sans">
            Tip: You can also type <code className="text-emerald-400 font-mono">@ai your question</code> directly into chat!
          </p>
        </div>
      </div>
    </div>
  );
}
