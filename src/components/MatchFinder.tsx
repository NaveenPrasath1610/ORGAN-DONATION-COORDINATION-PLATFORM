import { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Compass,
  GitCompareArrows,
  Search,
} from 'lucide-react';
import {
  AvailableOrgan,
  BLOOD_TYPES,
  BloodType,
  DonorPledge,
  HLA_PRESET_MARKERS,
  HospitalCenter,
  ORGAN_ISCHEMIA_DEFAULTS,
  ORGAN_TYPES,
  OrganType,
  RecipientCase,
  UserProfile,
} from '../types/clinical';
import {
  computeNetworkWideMatches,
  findMatchesForRecipient,
  findRecipientsByClinicalQuery,
} from '../lib/matchingEngine';
import {
  allocateOrganToCandidate,
  createCoordinationChannel,
} from '../lib/clinicalService';

type FinderMode = 'auto_scan' | 'by_recipient' | 'custom_query';

interface MatchFinderProps {
  user: User;
  profile: UserProfile;
  organs: AvailableOrgan[];
  recipients: RecipientCase[];
  donorPledges: DonorPledge[];
  hospitals: HospitalCenter[];
  onOpenChannel: (channelId: string) => void;
  onRequestSeed: () => void;
  seeding: boolean;
}

export function MatchFinder({
  user,
  profile,
  organs,
  recipients,
  donorPledges,
  hospitals,
  onOpenChannel,
  onRequestSeed,
  seeding,
}: MatchFinderProps) {
  const [mode, setMode] = useState<FinderMode>('auto_scan');
  const [minScore, setMinScore] = useState<number>(40);
  const [viableOnly, setViableOnly] = useState<boolean>(true);
  const [allocatingKey, setAllocatingKey] = useState<string | null>(null);

  // Recipient-centric lookup state
  const waitingRecipients = useMemo(
    () => recipients.filter((r) => r.status === 'waiting'),
    [recipients]
  );
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>('');

  const activeRecipient = useMemo(() => {
    if (waitingRecipients.length === 0) return null;
    return (
      waitingRecipients.find((r) => r.id === selectedRecipientId) ||
      waitingRecipients[0]
    );
  }, [waitingRecipients, selectedRecipientId]);

  // Custom clinical query state
  const [queryOrgan, setQueryOrgan] = useState<OrganType>('Heart');
  const [queryBlood, setQueryBlood] = useState<BloodType>('O-');
  const [queryHospitalId, setQueryHospitalId] = useState<string>('');
  const [queryHla, setQueryHla] = useState<string[]>([
    'A2',
    'A24',
    'B7',
    'B44',
    'DR4',
    'DR15',
  ]);
  const [queryMaxHours, setQueryMaxHours] = useState<number>(
    ORGAN_ISCHEMIA_DEFAULTS.Heart
  );

  const originHospital = useMemo(() => {
    if (hospitals.length === 0) return null;
    return hospitals.find((h) => h.id === queryHospitalId) || hospitals[0];
  }, [hospitals, queryHospitalId]);

  // 1. Network Auto-Scan results
  const networkPairs = useMemo(() => {
    const all = computeNetworkWideMatches(organs, recipients);
    return all.filter(
      (pair) =>
        pair.candidate.compatibilityScore >= minScore &&
        (!viableOnly || pair.candidate.isViableWindow)
    );
  }, [organs, recipients, minScore, viableOnly]);

  // 2. Recipient-centric bidirectional results
  const recipientMatches = useMemo(() => {
    if (!activeRecipient) return { organMatches: [], pledgeMatches: [] };
    return findMatchesForRecipient(activeRecipient, organs, donorPledges);
  }, [activeRecipient, organs, donorPledges]);

  // 3. Custom Clinical Search results
  const customQueryResults = useMemo(() => {
    const lat = originHospital?.lat ?? 42.3626;
    const lng = originHospital?.lng ?? -71.0686;
    return findRecipientsByClinicalQuery(
      {
        organType: queryOrgan,
        bloodType: queryBlood,
        hlaMarkers: queryHla,
        originLat: lat,
        originLng: lng,
        coldIschemiaLimitHours: queryMaxHours,
      },
      recipients
    ).filter(
      (c) =>
        c.compatibilityScore >= minScore && (!viableOnly || c.isViableWindow)
    );
  }, [
    originHospital,
    queryOrgan,
    queryBlood,
    queryHla,
    queryMaxHours,
    recipients,
    minScore,
    viableOnly,
  ]);

  const toggleQueryHla = (marker: string) => {
    if (queryHla.includes(marker)) {
      if (queryHla.length > 1) setQueryHla(queryHla.filter((m) => m !== marker));
    } else if (queryHla.length < 6) {
      setQueryHla([...queryHla, marker]);
    }
  };

  const handleAllocatePair = async (
    organ: AvailableOrgan,
    candidate: (typeof networkPairs)[number]['candidate']
  ) => {
    const key = `${organ.id}_${candidate.recipient.id}`;
    setAllocatingKey(key);
    try {
      const res = await allocateOrganToCandidate(user, profile, organ, candidate);
      onOpenChannel(res.channelId);
    } finally {
      setAllocatingKey(null);
    }
  };

  const handleOpenDonorInquiry = async (
    pledge: DonorPledge,
    recipient: RecipientCase
  ) => {
    const key = `pledge_${pledge.id}`;
    setAllocatingKey(key);
    try {
      const channelId = await createCoordinationChannel(user, profile, {
        title: `Clearance Review · ${pledge.donorCode} for ${recipient.caseCode}`,
        channelType: 'procurement',
        organCode: pledge.donorCode,
        initialMessage: `Initiating pre-procurement compatibility review between registered donor ${pledge.donorCode} (${pledge.bloodType}) and waiting recipient ${recipient.caseCode} (${recipient.organNeeded}, ${recipient.hospitalName}).`,
      });
      onOpenChannel(channelId);
    } finally {
      setAllocatingKey(null);
    }
  };

  if (organs.length === 0 && recipients.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <Compass className="w-8 h-8 text-teal-700 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-900 mb-2">
          Match Finding System Ready
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
          Add procurement organs and recipient waitlist cases, or load the
          sample clinical registry to run network-wide bidirectional match
          finding.
        </p>
        {profile.role === 'coordinator' && profile.verified && (
          <button
            type="button"
            onClick={onRequestSeed}
            disabled={seeding}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {seeding
              ? 'Loading Sample Registry...'
              : 'Load Sample Clinical Registry'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Mode Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Bidirectional Match Finding System
          </h2>
          <p className="text-sm text-slate-500">
            Discover optimal donor-recipient pairs across the network, query
            matches for a specific patient, or run custom HLA/ABO simulations.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
          <button
            type="button"
            onClick={() => setMode('auto_scan')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              mode === 'auto_scan'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Network Auto-Scan
          </button>
          <button
            type="button"
            onClick={() => setMode('by_recipient')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              mode === 'by_recipient'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Find for Recipient
          </button>
          <button
            type="button"
            onClick={() => setMode('custom_query')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              mode === 'custom_query'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Custom Clinical Search
          </button>
        </div>
      </div>

      {/* Global Threshold Controls */}
      {(mode === 'auto_scan' || mode === 'custom_query') && (
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700">
            <label className="flex items-center gap-3">
              <span className="font-medium">Min Compatibility Score:</span>
              <input
                type="range"
                min={0}
                max={90}
                step={5}
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="accent-teal-700"
              />
              <span className="font-mono tabular-nums font-semibold text-slate-900 w-10">
                {minScore}+
              </span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={viableOnly}
                onChange={(e) => setViableOnly(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span className="font-medium">
                Viable Cold Ischemia Window Only
              </span>
            </label>
          </div>

          <div className="text-xs font-mono tabular-nums text-slate-500">
            {mode === 'auto_scan'
              ? `${networkPairs.length} compatible pair(s) found`
              : `${customQueryResults.length} matching recipient(s)`}
          </div>
        </div>
      )}

      {/* Mode 1: Network Auto-Scan */}
      {mode === 'auto_scan' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitCompareArrows className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Cross-Network Optimal Match Pairs
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              All available organs matched against waiting recipients
            </span>
          </div>

          {networkPairs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No compatible organ-recipient pairs meet your current minimum score
              and ischemia window filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/40">
                    <th className="py-2.5 px-4">Organ Offer</th>
                    <th className="py-2.5 px-3">Recipient Case</th>
                    <th className="py-2.5 px-3">ABO &amp; HLA</th>
                    <th className="py-2.5 px-3 text-right">Route &amp; Margin</th>
                    <th className="py-2.5 px-3 text-right">Score</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {networkPairs.map(({ organ, candidate }) => {
                    const key = `${organ.id}_${candidate.recipient.id}`;
                    return (
                      <tr key={key} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-900">
                            {organ.organType} · {organ.organCode}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[200px]">
                            {organ.bloodType} · {organ.procurementHospitalName}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono font-semibold text-slate-900">
                            {candidate.recipient.caseCode}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[200px]">
                            {candidate.recipient.urgencyTier} ({candidate.recipient.urgencyScore}) ·{' '}
                            {candidate.recipient.hospitalName}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-xs font-mono text-slate-900">
                            {candidate.aboMatchType} ABO
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            {candidate.hlaMatchedCount}/6 HLA ({candidate.matchedAntigens.join(', ') || 'None'})
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="font-mono tabular-nums text-xs text-slate-900">
                            {candidate.distanceKm} km · {candidate.estimatedTransportHours}h
                          </div>
                          <div
                            className={`font-mono tabular-nums text-xs ${
                              candidate.isViableWindow
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {candidate.isViableWindow
                              ? `+${candidate.coldIschemiaRemainingHours.toFixed(1)}h margin`
                              : 'Window exceeded'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {candidate.compatibilityScore}/100
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={
                              !candidate.isViableWindow || allocatingKey === key
                            }
                            onClick={() => handleAllocatePair(organ, candidate)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded transition-colors whitespace-nowrap shrink-0"
                          >
                            {allocatingKey === key
                              ? 'Allocating...'
                              : 'Allocate Pair'}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Find Matches for a Specific Recipient */}
      {mode === 'by_recipient' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="px-4 py-3 bg-slate-50/70 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Waiting Recipients
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {waitingRecipients.length} waiting
              </span>
            </div>
            {waitingRecipients.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                No waiting recipients currently on the waitlist.
              </div>
            ) : (
              waitingRecipients.map((r) => {
                const isSelected = activeRecipient?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedRecipientId(r.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors block ${
                      isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {r.caseCode} · {r.organNeeded}
                      </span>
                      <span className="font-mono text-xs font-semibold text-teal-800">
                        {r.bloodType}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 truncate">
                      {r.hospitalName} · {r.city}
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-1">
                      {r.urgencyTier} ({r.urgencyScore}) · HLA:{' '}
                      {r.hlaMarkers.slice(0, 3).join(', ')}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-8 space-y-6">
            {/* Compatible Available Organs */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {activeRecipient
                    ? `Compatible Procurement Organs for ${activeRecipient.caseCode}`
                    : 'Compatible Procurement Organs'}
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {recipientMatches.organMatches.length} found
                </span>
              </div>
              {recipientMatches.organMatches.length === 0 ? (
                <div className="p-6 text-sm text-slate-500 text-center">
                  No available procurement organs currently match{' '}
                  {activeRecipient?.caseCode}.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {recipientMatches.organMatches.map(({ organ, candidate }) => {
                    const key = `${organ.id}_${candidate.recipient.id}`;
                    return (
                      <div
                        key={organ.id}
                        className="px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <div className="font-mono text-sm font-semibold text-slate-900">
                            {organ.organCode} · {organ.organType} ({organ.bloodType})
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            {organ.procurementHospitalName} · {candidate.distanceKm} km (
                            {candidate.estimatedTransportHours}h transit)
                          </div>
                          <div className="text-xs font-mono text-slate-500 mt-1">
                            {candidate.aboMatchType} ABO · {candidate.hlaMatchedCount}/6 HLA ·
                            Score {candidate.compatibilityScore}/100
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={
                            !candidate.isViableWindow || allocatingKey === key
                          }
                          onClick={() => handleAllocatePair(organ, candidate)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded transition-colors whitespace-nowrap shrink-0"
                        >
                          {allocatingKey === key
                            ? 'Allocating...'
                            : 'Allocate Organ'}
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Compatible Registered Donor Pledges */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Compatible Registered Donor Pledges (Pre-Procurement Registry)
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {recipientMatches.pledgeMatches.length} found
                </span>
              </div>
              {recipientMatches.pledgeMatches.length === 0 ? (
                <div className="p-6 text-sm text-slate-500 text-center">
                  No active donor pledges match {activeRecipient?.caseCode}{' '}
                  compatibility criteria.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {recipientMatches.pledgeMatches.map((pm) => (
                    <div
                      key={pm.pledge.id}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="font-mono text-sm font-semibold text-slate-900">
                          {pm.pledge.donorCode} · {pm.pledge.bloodType} ({pm.aboMatchType})
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {pm.pledge.city}, {pm.pledge.region} · Clearance:{' '}
                          {pm.pledge.medicalClearance.toUpperCase()}
                        </div>
                        <div className="text-xs font-mono text-slate-500 mt-1">
                          {pm.hlaMatchedCount}/6 HLA overlap · Est. Match{' '}
                          {pm.estimatedScore}/100
                        </div>
                      </div>
                      {activeRecipient && (
                        <button
                          type="button"
                          disabled={allocatingKey === `pledge_${pm.pledge.id}`}
                          onClick={() =>
                            handleOpenDonorInquiry(pm.pledge, activeRecipient)
                          }
                          className="px-3.5 py-1.5 text-xs font-medium text-teal-800 border border-teal-300 bg-teal-50 hover:bg-teal-100 rounded transition-colors whitespace-nowrap shrink-0"
                        >
                          Open Clearance Channel
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: Custom Clinical Match Search */}
      {mode === 'custom_query' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Search className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Clinical Donor Parameters
              </h3>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Organ Type
                <select
                  value={queryOrgan}
                  onChange={(e) => {
                    const next = e.target.value as OrganType;
                    setQueryOrgan(next);
                    setQueryMaxHours(ORGAN_ISCHEMIA_DEFAULTS[next]);
                  }}
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {ORGAN_TYPES.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Donor Blood Type
                <select
                  value={queryBlood}
                  onChange={(e) => setQueryBlood(e.target.value as BloodType)}
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {BLOOD_TYPES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Origin Procurement Center
                <select
                  value={originHospital?.id || ''}
                  onChange={(e) => setQueryHospitalId(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.code})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Preservation Limit (Hours)
                <input
                  type="number"
                  min={1}
                  max={96}
                  value={queryMaxHours}
                  onChange={(e) => setQueryMaxHours(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
                />
              </label>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">
                Donor HLA Loci (1 to 6 antigens)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {HLA_PRESET_MARKERS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleQueryHla(m)}
                    className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                      queryHla.includes(m)
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Matching Waitlist Candidates ({queryOrgan} · {queryBlood})
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {customQueryResults.length} candidates
              </span>
            </div>
            {customQueryResults.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No waiting recipients match the specified organ, ABO, and
                threshold parameters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/40">
                      <th className="py-2.5 px-4">Rank &amp; Case</th>
                      <th className="py-2.5 px-3">Hospital</th>
                      <th className="py-2.5 px-3">ABO / HLA</th>
                      <th className="py-2.5 px-3 text-right">Urgency</th>
                      <th className="py-2.5 px-3 text-right">Distance &amp; Transit</th>
                      <th className="py-2.5 px-4 text-right">Match Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {customQueryResults.map((cand, i) => (
                      <tr key={cand.recipient.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          #{i + 1} · {cand.recipient.caseCode}
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-slate-900">
                            {cand.recipient.hospitalName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {cand.recipient.city}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-700">
                          {cand.recipient.bloodType} ({cand.aboMatchType}) ·{' '}
                          {cand.hlaMatchedCount}/6 HLA
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          {cand.recipient.urgencyScore} ({cand.recipient.urgencyTier})
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700">
                          {cand.distanceKm} km · {cand.estimatedTransportHours}h
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-teal-800">
                          {cand.compatibilityScore}/100
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
