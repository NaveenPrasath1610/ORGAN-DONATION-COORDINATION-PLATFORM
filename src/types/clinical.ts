import { Timestamp } from 'firebase/firestore';

export type UserRole = 'donor' | 'hospital' | 'coordinator';
export type BloodType = 'O-' | 'O+' | 'A-' | 'A+' | 'B-' | 'B+' | 'AB-' | 'AB+';
export type OrganType = 'Heart' | 'Kidney' | 'Liver' | 'Lungs' | 'Pancreas' | 'Cornea';
export type UrgencyTier = 'Status 1A' | 'High Priority' | 'Standard';
export type OrganStatus = 'available' | 'matched' | 'in_transit' | 'transplanted' | 'expired';
export type RecipientStatus = 'waiting' | 'matched' | 'transplanted';
export type MatchStatus = 'proposed' | 'accepted' | 'in_transit' | 'completed' | 'declined';
export type ChannelType = 'allocation' | 'procurement' | 'regional_ops';
export type MessagePriority = 'routine' | 'urgent' | 'critical';

export const BLOOD_TYPES: BloodType[] = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
export const ORGAN_TYPES: OrganType[] = ['Heart', 'Kidney', 'Liver', 'Lungs', 'Pancreas', 'Cornea'];
export const URGENCY_TIERS: UrgencyTier[] = ['Status 1A', 'High Priority', 'Standard'];

export const ORGAN_ISCHEMIA_DEFAULTS: Record<OrganType, number> = {
  Heart: 4,
  Lungs: 6,
  Liver: 12,
  Pancreas: 12,
  Kidney: 24,
  Cornea: 96,
};

export const HLA_PRESET_MARKERS = [
  'A1', 'A2', 'A3', 'A11', 'A24',
  'B7', 'B8', 'B35', 'B44', 'B51',
  'DR1', 'DR3', 'DR4', 'DR7', 'DR15',
];

export const VALIDATION_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  CODE_REGEX: /^[A-Z0-9-]+$/,
  MAX_ID_LEN: 128,
  MAX_NAME_LEN: 120,
  MAX_HOSPITAL_NAME_LEN: 160,
  MAX_CITY_LEN: 120,
  MAX_REGION_LEN: 80,
  MAX_CODE_LEN: 32,
  MAX_HLA_COUNT: 6,
  MAX_ORGANS_COUNT: 6,
  MAX_MESSAGE_LEN: 2000,
  MAX_TITLE_LEN: 160,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  hospitalId: string;
  hospitalName: string;
  verified: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivatePII {
  uid: string;
  email: string;
  phone: string;
  emergencyContact: string;
  city: string;
  updatedAt?: Timestamp;
}

export interface HospitalCenter {
  id: string;
  name: string;
  code: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
  programs: OrganType[];
  accredited: boolean;
  directorUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DonorPledge {
  id: string;
  ownerUid: string;
  donorCode: string;
  bloodType: BloodType;
  hlaMarkers: string[];
  organsPledged: OrganType[];
  age: number;
  city: string;
  region: string;
  consentStatus: 'active' | 'pending_review' | 'suspended';
  medicalClearance: 'cleared' | 'evaluation' | 'deferred';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AvailableOrgan {
  id: string;
  organCode: string;
  organType: OrganType;
  bloodType: BloodType;
  hlaMarkers: string[];
  donorAge: number;
  procurementHospitalId: string;
  procurementHospitalName: string;
  procurementCity: string;
  lat: number;
  lng: number;
  coldIschemiaLimitHours: number;
  harvestedAtMs: number;
  status: OrganStatus;
  allocatedMatchId: string;
  registeredByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RecipientCase {
  id: string;
  caseCode: string;
  organNeeded: OrganType;
  bloodType: BloodType;
  hlaMarkers: string[];
  urgencyScore: number;
  urgencyTier: UrgencyTier;
  hospitalId: string;
  hospitalName: string;
  city: string;
  lat: number;
  lng: number;
  waitlistDays: number;
  status: RecipientStatus;
  registeredByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AllocationMatch {
  id: string;
  organId: string;
  organCode: string;
  organType: OrganType;
  recipientId: string;
  recipientCaseCode: string;
  procurementHospitalId: string;
  recipientHospitalId: string;
  compatibilityScore: number;
  aboMatchType: 'Identical' | 'Compatible';
  hlaMatchedCount: number;
  distanceKm: number;
  estimatedTransportHours: number;
  coldIschemiaRemainingHours: number;
  status: MatchStatus;
  channelId: string;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CoordinationChannel {
  id: string;
  title: string;
  channelType: ChannelType;
  matchId: string;
  organCode: string;
  status: 'active' | 'archived';
  createdByUid: string;
  lastMessagePreview: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChannelMember {
  uid: string;
  displayName: string;
  role: 'coordinator' | 'hospital' | 'surgeon';
  hospitalName: string;
  addedByUid: string;
  joinedAt?: Timestamp;
}

export interface ChannelMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: string;
  senderHospital: string;
  body: string;
  priority: MessagePriority;
  createdAt?: Timestamp;
}

export interface MatchCandidateResult {
  recipient: RecipientCase;
  compatibilityScore: number;
  aboMatchType: 'Identical' | 'Compatible';
  hlaMatchedCount: number;
  matchedAntigens: string[];
  distanceKm: number;
  estimatedTransportHours: number;
  coldIschemiaRemainingHours: number;
  isViableWindow: boolean;
  breakdown: {
    aboPoints: number;
    hlaPoints: number;
    urgencyPoints: number;
    logisticsPoints: number;
  };
}
