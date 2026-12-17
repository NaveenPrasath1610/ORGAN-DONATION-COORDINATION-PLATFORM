import {
  AvailableOrgan,
  BloodType,
  DonorPledge,
  MatchCandidateResult,
  ORGAN_ISCHEMIA_DEFAULTS,
  OrganType,
  RecipientCase,
} from '../types/clinical';

function parseBlood(bt: BloodType): { abo: 'O' | 'A' | 'B' | 'AB'; rh: '+' | '-' } {
  const rh = bt.endsWith('+') ? '+' : '-';
  const abo = bt.slice(0, -1) as 'O' | 'A' | 'B' | 'AB';
  return { abo, rh };
}

export function checkAboCompatibility(
  donorBlood: BloodType,
  recipientBlood: BloodType
): { compatible: boolean; matchType: 'Identical' | 'Compatible' } {
  if (donorBlood === recipientBlood) {
    return { compatible: true, matchType: 'Identical' };
  }

  const d = parseBlood(donorBlood);
  const r = parseBlood(recipientBlood);

  // ABO rules: O -> any; A -> A, AB; B -> B, AB; AB -> AB
  const aboCompatible =
    d.abo === 'O' ||
    (d.abo === 'A' && (r.abo === 'A' || r.abo === 'AB')) ||
    (d.abo === 'B' && (r.abo === 'B' || r.abo === 'AB')) ||
    (d.abo === 'AB' && r.abo === 'AB');

  if (!aboCompatible) {
    return { compatible: false, matchType: 'Compatible' };
  }

  // Rh compatibility: Rh- compatible with both Rh- and Rh+; Rh+ strictly to Rh+
  const rhCompatible = d.rh === '-' || r.rh === '+';
  if (!rhCompatible) {
    return { compatible: false, matchType: 'Compatible' };
  }

  return { compatible: true, matchType: 'Compatible' };
}

export function calculateHlaMatch(
  donorHla: string[],
  recipientHla: string[]
): { count: number; matchedAntigens: string[] } {
  const donorSet = new Set(donorHla.map((x) => x.trim().toUpperCase()));
  const matched: string[] = [];
  const seen = new Set<string>();

  for (const antigen of recipientHla) {
    const norm = antigen.trim().toUpperCase();
    if (donorSet.has(norm) && !seen.has(norm)) {
      seen.add(norm);
      matched.push(norm);
    }
  }

  return { count: Math.min(6, matched.length), matchedAntigens: matched.slice(0, 6) };
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function estimateTransportHours(distanceKm: number): number {
  if (distanceKm <= 20) return 0.5;
  if (distanceKm < 160) {
    // Dedicated ground ambulance courier (~80 km/h + 0.4h handoff)
    return Number((distanceKm / 80 + 0.4).toFixed(2));
  }
  // Charter medical flight (~640 km/h + 1.1h tarmac/surgical transfer)
  return Number((distanceKm / 640 + 1.1).toFixed(2));
}

export function computeRemainingColdIschemiaHours(
  organ: AvailableOrgan,
  nowMs: number = Date.now()
): number {
  const elapsedHours = Math.max(0, (nowMs - organ.harvestedAtMs) / 3_600_000);
  return Number((organ.coldIschemiaLimitHours - elapsedHours).toFixed(2));
}

export function computeOrganMatches(
  organ: AvailableOrgan,
  recipients: RecipientCase[],
  nowMs: number = Date.now()
): MatchCandidateResult[] {
  const baseRemainingHours = computeRemainingColdIschemiaHours(organ, nowMs);

  const candidates: MatchCandidateResult[] = [];

  for (const recipient of recipients) {
    if (recipient.status !== 'waiting') continue;
    if (recipient.organNeeded !== organ.organType) continue;

    const abo = checkAboCompatibility(organ.bloodType, recipient.bloodType);
    if (!abo.compatible) continue;

    const hla = calculateHlaMatch(organ.hlaMarkers, recipient.hlaMarkers);
    const distanceKm = haversineDistanceKm(
      organ.lat,
      organ.lng,
      recipient.lat,
      recipient.lng
    );
    const estimatedTransportHours = estimateTransportHours(distanceKm);
    const coldIschemiaRemainingHours = Number(
      (baseRemainingHours - estimatedTransportHours).toFixed(2)
    );
    const isViableWindow = coldIschemiaRemainingHours >= 0.5;

    // Weighted deterministic clinical match score (0 - 100)
    const aboPoints = abo.matchType === 'Identical' ? 20 : 12;
    const hlaPoints = Number(((hla.count / 6) * 35).toFixed(1));
    const urgencyPoints = Number(
      ((Math.min(100, Math.max(0, recipient.urgencyScore)) / 100) * 30).toFixed(1)
    );
    const rawLogisticsRatio =
      organ.coldIschemiaLimitHours > 0
        ? Math.max(0, Math.min(1, coldIschemiaRemainingHours / organ.coldIschemiaLimitHours))
        : 0;
    const logisticsPoints = isViableWindow
      ? Number((rawLogisticsRatio * 15).toFixed(1))
      : 0;

    const compatibilityScore = Math.min(
      100,
      Math.round(aboPoints + hlaPoints + urgencyPoints + logisticsPoints)
    );

    candidates.push({
      recipient,
      compatibilityScore,
      aboMatchType: abo.matchType,
      hlaMatchedCount: hla.count,
      matchedAntigens: hla.matchedAntigens,
      distanceKm,
      estimatedTransportHours,
      coldIschemiaRemainingHours,
      isViableWindow,
      breakdown: {
        aboPoints,
        hlaPoints,
        urgencyPoints,
        logisticsPoints,
      },
    });
  }

  return candidates.sort((a, b) => {
    if (a.isViableWindow !== b.isViableWindow) {
      return a.isViableWindow ? -1 : 1;
    }
    if (b.compatibilityScore !== a.compatibilityScore) {
      return b.compatibilityScore - a.compatibilityScore;
    }
    return b.recipient.urgencyScore - a.recipient.urgencyScore;
  });
}

export interface NetworkMatchPair {
  organ: AvailableOrgan;
  candidate: MatchCandidateResult;
}

export function computeNetworkWideMatches(
  organs: AvailableOrgan[],
  recipients: RecipientCase[],
  nowMs: number = Date.now()
): NetworkMatchPair[] {
  const pairs: NetworkMatchPair[] = [];
  for (const organ of organs) {
    if (organ.status !== 'available') continue;
    const matches = computeOrganMatches(organ, recipients, nowMs);
    for (const candidate of matches) {
      pairs.push({ organ, candidate });
    }
  }
  return pairs.sort((a, b) => {
    if (a.candidate.isViableWindow !== b.candidate.isViableWindow) {
      return a.candidate.isViableWindow ? -1 : 1;
    }
    if (b.candidate.compatibilityScore !== a.candidate.compatibilityScore) {
      return b.candidate.compatibilityScore - a.candidate.compatibilityScore;
    }
    return b.candidate.recipient.urgencyScore - a.candidate.recipient.urgencyScore;
  });
}

export interface RecipientOrganMatch {
  organ: AvailableOrgan;
  candidate: MatchCandidateResult;
}

export interface RecipientDonorPledgeMatch {
  pledge: DonorPledge;
  aboMatchType: 'Identical' | 'Compatible';
  hlaMatchedCount: number;
  matchedAntigens: string[];
  estimatedScore: number;
}

export function findMatchesForRecipient(
  recipient: RecipientCase,
  organs: AvailableOrgan[],
  donorPledges: DonorPledge[],
  nowMs: number = Date.now()
): {
  organMatches: RecipientOrganMatch[];
  pledgeMatches: RecipientDonorPledgeMatch[];
} {
  const organMatches: RecipientOrganMatch[] = [];

  for (const organ of organs) {
    if (organ.status !== 'available') continue;
    const results = computeOrganMatches(organ, [recipient], nowMs);
    if (results.length > 0) {
      organMatches.push({ organ, candidate: results[0] });
    }
  }

  organMatches.sort((a, b) => {
    if (a.candidate.isViableWindow !== b.candidate.isViableWindow) {
      return a.candidate.isViableWindow ? -1 : 1;
    }
    return b.candidate.compatibilityScore - a.candidate.compatibilityScore;
  });

  const pledgeMatches: RecipientDonorPledgeMatch[] = [];
  for (const pledge of donorPledges) {
    if (pledge.consentStatus !== 'active') continue;
    if (pledge.medicalClearance === 'deferred') continue;
    if (!pledge.organsPledged.includes(recipient.organNeeded)) continue;

    const abo = checkAboCompatibility(pledge.bloodType, recipient.bloodType);
    if (!abo.compatible) continue;

    const hla = calculateHlaMatch(pledge.hlaMarkers, recipient.hlaMarkers);
    const aboPoints = abo.matchType === 'Identical' ? 30 : 18;
    const hlaPoints = Math.round((hla.count / 6) * 50);
    const clearanceBonus = pledge.medicalClearance === 'cleared' ? 20 : 8;
    const estimatedScore = Math.min(100, aboPoints + hlaPoints + clearanceBonus);

    pledgeMatches.push({
      pledge,
      aboMatchType: abo.matchType,
      hlaMatchedCount: hla.count,
      matchedAntigens: hla.matchedAntigens,
      estimatedScore,
    });
  }

  pledgeMatches.sort((a, b) => b.estimatedScore - a.estimatedScore);

  return { organMatches, pledgeMatches };
}

export function findRecipientsByClinicalQuery(
  params: {
    organType: OrganType;
    bloodType: BloodType;
    hlaMarkers: string[];
    originLat: number;
    originLng: number;
    coldIschemiaLimitHours?: number;
  },
  recipients: RecipientCase[]
): MatchCandidateResult[] {
  const virtualOrgan: AvailableOrgan = {
    id: 'query_virtual_organ',
    organCode: 'QUERY-SIM',
    organType: params.organType,
    bloodType: params.bloodType,
    hlaMarkers: params.hlaMarkers,
    donorAge: 35,
    procurementHospitalId: 'query_center',
    procurementHospitalName: 'Query Origin Center',
    procurementCity: 'Origin',
    lat: params.originLat,
    lng: params.originLng,
    coldIschemiaLimitHours:
      params.coldIschemiaLimitHours ?? ORGAN_ISCHEMIA_DEFAULTS[params.organType],
    harvestedAtMs: Date.now(),
    status: 'available',
    allocatedMatchId: '',
    registeredByUid: 'query',
  };

  return computeOrganMatches(virtualOrgan, recipients, Date.now());
}

