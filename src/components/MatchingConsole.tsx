import { Fragment, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  MessageSquare,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AllocationMatch,
  AvailableOrgan,
  MatchCandidateResult,
  MatchStatus,
  OrganType,
  ORGAN_TYPES,
  RecipientCase,
  UserProfile,
} from '../types/clinical';
import {
  computeOrganMatches,
  computeRemainingColdIschemiaHours,
} from '../lib/matchingEngine';
import {
  advanceMatchWorkflow,
  allocateOrganToCandidate,
} from '../lib/clinicalService';

interface MatchingConsoleProps {
  user: User;
  profile: UserProfile;
  organs: AvailableOrgan[];
  recipients: RecipientCase[];
  matches: AllocationMatch[];
  onOpenChannel: (channelId: string) => void;
  onRequestSeed: () => void;
  seeding: boolean;
}

export function MatchingConsole({
  user,
  profile,
  organs,
  recipients,
  matches,
  onOpenChannel,
  onRequestSeed,
  seeding,
}: MatchingConsoleProps) {
  const [organFilter, setOrganFilter] = useState<'all' | OrganType>('all');
  const [selectedOrganId, setSelectedOrganId] = useState<string>('');
  const [expandedCandidateId, setExpandedCandidateId] = useState<string | null>(null);
  const [allocatingId, setAllocatingId] = useState<string | null>(null);
  const [updatingMatchId, setUpdatingMatchId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const availableOrgans = useMemo(() => {
    return organs.filter(
      (o) =>
        o.status === 'available' &&
        (organFilter === 'all' || o.organType === organFilter)
    );
  }, [organs, organFilter]);

  const activeOrgan = useMemo(() => {
    if (availableOrgans.length === 0) return null;
    return (
      availableOrgans.find((o) => o.id === selectedOrganId) ||
      availableOrgans[0]
    );
  }, [availableOrgans, selectedOrganId]);

  const rankedCandidates: MatchCandidateResult[] = useMemo(() => {
    if (!activeOrgan) return [];
    return computeOrganMatches(activeOrgan, recipients, nowMs);
  }, [activeOrgan, recipients, nowMs]);

  const handleAllocate = async (candidate: MatchCandidateResult) => {
    if (!activeOrgan) return;
    setAllocatingId(candidate.recipient.id);
    setActionFeedback(null);
    try {
      const result = await allocateOrganToCandidate(
        user,
        profile,
        activeOrgan,
        candidate
      );
      setActionFeedback(
        `Allocated ${activeOrgan.organCode} to ${candidate.recipient.caseCode} and opened secure coordination channel.`
      );
      onOpenChannel(result.channelId);
    } finally {
      setAllocatingId(null);
    }
  };

  const handleMatchTransition = async (
    match: AllocationMatch,
    nextStatus: MatchStatus
  ) => {
    setUpdatingMatchId(match.id);
    setActionFeedback(null);
    try {
      await advanceMatchWorkflow(match, nextStatus, user, profile);
      setActionFeedback(
        `Match ${match.organCode} -> ${match.recipientCaseCode} updated to ${nextStatus.replace('_', ' ')}.`
      );
    } finally {
      setUpdatingMatchId(null);
    }
  };

  if (organs.length === 0 && recipients.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <Activity className="w-8 h-8 text-teal-700 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-900 mb-2">
          No Active Organ Offers or Waitlist Cases
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
          Register an available procurement organ and recipient waitlist cases,
          or load the sample clinical registry to run the real-time compatibility
          matching engine.
        </p>
        {profile.role === 'coordinator' && profile.verified && (
          <button
            type="button"
            onClick={onRequestSeed}
            disabled={seeding}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {seeding ? 'Loading Sample Registry...' : 'Load Sample Clinical Registry'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {actionFeedback && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-md flex items-center justify-between gap-4 text-sm text-teal-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{actionFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-xs font-medium text-teal-800 hover:underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Real-Time Compatibility Matching Engine
          </h2>
          <p className="text-sm text-slate-500">
            Select an available donor organ offer to inspect deterministic ABO,
            6-antigen HLA, urgency, and ischemia-window rankings.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 overflow-x-auto">
          <button
            type="button"
            onClick={() => setOrganFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              organFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Organs
          </button>
          {ORGAN_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setOrganFilter(type)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                organFilter === type
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </div>

      {/* Organ Offer Selector + Ranked Candidates */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Available Organ Offers List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="px-4 py-3 bg-slate-50/70 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Available Procurement Offers
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {availableOrgans.length} active
            </span>
          </div>

          {availableOrgans.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 text-center">
              No unallocated organs match the selected organ filter.
            </div>
          ) : (
            availableOrgans.map((organ) => {
              const remHours = computeRemainingColdIschemiaHours(organ, nowMs);
              const isSelected = activeOrgan?.id === organ.id;
              const criticalWindow = remHours <= 2.5;
              return (
                <button
                  key={organ.id}
                  type="button"
                  onClick={() => setSelectedOrganId(organ.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors block ${
                    isSelected
                      ? 'bg-teal-50/60'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold text-slate-900">
                      {organ.organType} · {organ.organCode}
                    </span>
                    <span className="text-xs font-mono font-semibold text-teal-800">
                      {organ.bloodType}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mb-1.5 truncate">
                    {organ.procurementHospitalName} · {organ.procurementCity}
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono">
                      HLA: {organ.hlaMarkers.slice(0, 3).join(', ')}
                    </span>
                    <span
                      className={`font-mono tabular-nums inline-flex items-center gap-1 ${
                        criticalWindow ? 'text-rose-700 font-medium' : 'text-slate-600'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {remHours > 0 ? `${remHours.toFixed(1)}h left` : 'Expired'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Ranked Recipient Candidates Table */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {activeOrgan
                  ? `Ranked Recipients for ${activeOrgan.organCode} (${activeOrgan.organType}, ${activeOrgan.bloodType})`
                  : 'Select an Organ Offer'}
              </h3>
              {activeOrgan && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Donor Age {activeOrgan.donorAge} · HLA [{activeOrgan.hlaMarkers.join(', ')}] · Max Preservation {activeOrgan.coldIschemiaLimitHours}h
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>ABO 20% · HLA 35% · Urgency 30% · Transit 15%</span>
            </div>
          </div>

          {!activeOrgan ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Select an available organ offer on the left to compute compatible recipient matches.
            </div>
          ) : rankedCandidates.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No waiting recipients are currently ABO-compatible for{' '}
              {activeOrgan.organType} ({activeOrgan.bloodType}).
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/40">
                    <th className="py-2.5 px-4">Case</th>
                    <th className="py-2.5 px-3">Center</th>
                    <th className="py-2.5 px-3">ABO / HLA</th>
                    <th className="py-2.5 px-3 text-right">Urgency</th>
                    <th className="py-2.5 px-3 text-right">Transit</th>
                    <th className="py-2.5 px-3 text-right">Score</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {rankedCandidates.map((cand, idx) => {
                    const isExpanded = expandedCandidateId === cand.recipient.id;
                    return (
                      <Fragment key={cand.recipient.id}>
                        <tr
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCandidateId(
                                  isExpanded ? null : cand.recipient.id
                                )
                              }
                              className="text-left group"
                            >
                              <div className="font-mono font-semibold text-slate-900 group-hover:text-teal-700">
                                #{idx + 1} · {cand.recipient.caseCode}
                              </div>
                              <div className="text-xs text-slate-500">
                                {cand.recipient.urgencyTier} · {cand.recipient.waitlistDays}d wait
                              </div>
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-slate-900 font-medium truncate max-w-[180px]">
                              {cand.recipient.hospitalName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {cand.recipient.city}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-mono text-xs text-slate-900">
                              {cand.recipient.bloodType} ({cand.aboMatchType})
                            </div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums">
                              {cand.hlaMatchedCount}/6 HLA match
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                            {cand.recipient.urgencyScore}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="font-mono tabular-nums text-xs text-slate-900">
                              {cand.distanceKm} km · {cand.estimatedTransportHours}h
                            </div>
                            <div
                              className={`font-mono tabular-nums text-xs ${
                                cand.isViableWindow
                                  ? 'text-emerald-700'
                                  : 'text-rose-700 font-medium'
                              }`}
                            >
                              {cand.isViableWindow
                                ? `+${cand.coldIschemiaRemainingHours.toFixed(1)}h margin`
                                : 'Window exceeded'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {cand.compatibilityScore}
                            </span>
                            <span className="text-xs text-slate-400 font-mono">
                              /100
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleAllocate(cand)}
                              disabled={
                                !cand.isViableWindow ||
                                allocatingId === cand.recipient.id
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-500 rounded transition-colors whitespace-nowrap shrink-0"
                            >
                              {allocatingId === cand.recipient.id
                                ? 'Allocating...'
                                : 'Allocate'}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr key={`${cand.recipient.id}_detail`} className="bg-slate-50/70">
                            <td colSpan={7} className="px-4 py-3 text-xs text-slate-600">
                              <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="space-y-1">
                                  <div>
                                    <span className="font-medium text-slate-800">
                                      Matched HLA Antigens:
                                    </span>{' '}
                                    <span className="font-mono">
                                      {cand.matchedAntigens.length > 0
                                        ? cand.matchedAntigens.join(', ')
                                        : 'None'}
                                    </span>{' '}
                                    (Recipient loci:{' '}
                                    <span className="font-mono">
                                      {cand.recipient.hlaMarkers.join(', ')}
                                    </span>
                                    )
                                  </div>
                                  <div>
                                    <span className="font-medium text-slate-800">
                                      Score Breakdown:
                                    </span>{' '}
                                    <span className="font-mono tabular-nums">
                                      ABO {cand.breakdown.aboPoints} + HLA{' '}
                                      {cand.breakdown.hlaPoints} + Urgency{' '}
                                      {cand.breakdown.urgencyPoints} + Logistics{' '}
                                      {cand.breakdown.logisticsPoints} ={' '}
                                      {cand.compatibilityScore}/100
                                    </span>
                                  </div>
                                </div>
                                {!cand.isViableWindow && (
                                  <div className="flex items-center gap-1.5 text-rose-700 font-medium">
                                    <ShieldAlert className="w-4 h-4 shrink-0" />
                                    <span>
                                      Transport exceeds safe cold ischemia window
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Active Allocations & Logistics Pipeline */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Active Allocation &amp; Dispatch Pipeline
            </h3>
            <p className="text-xs text-slate-500">
              Track surgical acceptance, organ transit, and transplant completion
              across partner hospitals.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {matches.length} records
          </span>
        </div>

        {matches.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No organ allocations initiated yet. Select a compatible recipient
            above to create an allocation and open its surgical channel.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/40">
                  <th className="py-2.5 px-4">Organ / Recipient</th>
                  <th className="py-2.5 px-3">Compatibility</th>
                  <th className="py-2.5 px-3">Logistics</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Workflow &amp; Channel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {matches.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">
                        {m.organCode} &rarr; {m.recipientCaseCode}
                      </div>
                      <div className="text-xs text-slate-500">
                        {m.organType} · {m.aboMatchType} ABO
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-xs text-slate-700">
                      {m.compatibilityScore}/100 · {m.hlaMatchedCount}/6 HLA
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-xs text-slate-700">
                      {m.distanceKm} km · {m.estimatedTransportHours}h transit
                    </td>
                    <td className="py-3 px-3 text-xs font-medium">
                      <span
                        className={
                          m.status === 'completed'
                            ? 'text-emerald-700'
                            : m.status === 'declined'
                            ? 'text-rose-700'
                            : m.status === 'in_transit'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                        }
                      >
                        {m.status.replace('_', ' ').toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {m.status === 'proposed' && (
                          <>
                            <button
                              type="button"
                              disabled={updatingMatchId === m.id}
                              onClick={() => handleMatchTransition(m, 'accepted')}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded whitespace-nowrap shrink-0"
                            >
                              Accept Offer
                            </button>
                            <button
                              type="button"
                              disabled={updatingMatchId === m.id}
                              onClick={() => handleMatchTransition(m, 'declined')}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap shrink-0"
                            >
                              Decline
                            </button>
                          </>
                        )}
                        {m.status === 'accepted' && (
                          <button
                            type="button"
                            disabled={updatingMatchId === m.id}
                            onClick={() => handleMatchTransition(m, 'in_transit')}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded whitespace-nowrap shrink-0"
                          >
                            Dispatch Transit
                          </button>
                        )}
                        {m.status === 'in_transit' && (
                          <button
                            type="button"
                            disabled={updatingMatchId === m.id}
                            onClick={() => handleMatchTransition(m, 'completed')}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap shrink-0"
                          >
                            Confirm Transplant
                          </button>
                        )}
                        {m.channelId && (
                          <button
                            type="button"
                            onClick={() => onOpenChannel(m.channelId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 bg-white hover:bg-slate-50 rounded whitespace-nowrap shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Channel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
