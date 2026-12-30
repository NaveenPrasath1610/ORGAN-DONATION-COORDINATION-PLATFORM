import { FormEvent, useState } from 'react';
import { Bot, Send, Trash2, X } from 'lucide-react';
import {
  AllocationMatch,
  AvailableOrgan,
  HospitalCenter,
  RecipientCase,
  UserProfile,
} from '../types/clinical';
import { computeRemainingColdIschemiaHours } from '../lib/matchingEngine';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface CoordinationBotProps {
  profile: UserProfile;
  organs: AvailableOrgan[];
  recipients: RecipientCase[];
  matches: AllocationMatch[];
  hospitals: HospitalCenter[];
  compactDrawer?: boolean;
  onCloseDrawer?: () => void;
}

const SUGGESTED_PROMPTS = [
  'Summarize urgent cold-ischemia windows across active organs',
  'Explain how ABO, HLA, urgency, and transit weights are scored',
  'Draft a procurement & OR readiness checklist for the top match',
  'How are registered donor personal details isolated from hospitals?',
];

export function CoordinationBot({
  profile,
  organs,
  recipients,
  matches,
  hospitals,
  compactDrawer = false,
  onCloseDrawer,
}: CoordinationBotProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Organ Platform Assistant is ready. Ask about active cold-ischemia windows, ABO/HLA compatibility scoring, procurement checklists, or donor privacy controls.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setInput('');
    setLoading(true);
    setErrorMsg(null);

    try {
      const nowMs = Date.now();
      const contextPayload = {
        userRole: profile.role,
        availableOrgans: organs
          .filter((o) => o.status === 'available')
          .map((o) => ({
            code: o.organCode,
            type: o.organType,
            bloodType: o.bloodType,
            city: o.procurementCity,
            remainingHours: computeRemainingColdIschemiaHours(o, nowMs),
          })),
        waitingRecipientsCount: recipients.filter((r) => r.status === 'waiting')
          .length,
        topRecipients: recipients
          .filter((r) => r.status === 'waiting')
          .slice(0, 6)
          .map((r) => ({
            caseCode: r.caseCode,
            organNeeded: r.organNeeded,
            bloodType: r.bloodType,
            urgencyTier: r.urgencyTier,
            urgencyScore: r.urgencyScore,
          })),
        activeMatchesCount: matches.filter(
          (m) => m.status !== 'completed' && m.status !== 'declined'
        ).length,
        hospitalsCount: hospitals.length,
      };

      const res = await fetch('/api/bot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: turns
            .filter((t) => t.id !== 'welcome')
            .map((t) => ({ role: t.role, text: t.text })),
          context: contextPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
      }

      setTurns((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}`,
          role: 'model',
          text: data.reply,
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to reach the coordination assistant.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  const handleClear = () => {
    setTurns([
      {
        id: 'welcome',
        role: 'model',
        text: 'Session cleared. Ask a question about active organ offers, match scoring, or surgical coordination.',
      },
    ]);
    setErrorMsg(null);
  };

  return (
    <div
      className={`bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden ${
        compactDrawer ? 'h-full border-0 rounded-none' : 'min-h-[600px]'
      }`}
    >
      {/* Header */}
      <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Bot className="w-4 h-4 text-teal-700 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Organ Platform Bot
            </h2>
            <p className="text-xs text-slate-500">
              Anonymized clinical context · Allocation &amp; protocol guidance
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleClear}
            title="Clear conversation"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              title="Close assistant"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex flex-wrap gap-1.5">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => sendPrompt(prompt)}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-50 rounded transition-colors text-left"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Conversation History */}
      <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`p-3.5 rounded-md border text-sm leading-relaxed whitespace-pre-wrap ${
              turn.role === 'user'
                ? 'bg-teal-50/50 border-teal-200/80 text-slate-900 ml-8'
                : 'bg-slate-50 border-slate-200 text-slate-800 mr-8'
            }`}
          >
            <div className="text-xs font-medium text-slate-500 mb-1">
              {turn.role === 'user' ? profile.displayName : 'Organ Platform Bot'}
            </div>
            {turn.text}
          </div>
        ))}

        {loading && (
          <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-500 mr-8">
            Analyzing active clinical registry...
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Input Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-4 border-t border-slate-200 bg-slate-50/40 flex items-center gap-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          placeholder="Ask about compatibility scores, ischemia windows, or surgical checklists..."
          className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          Ask
        </button>
      </form>
    </div>
  );
}
