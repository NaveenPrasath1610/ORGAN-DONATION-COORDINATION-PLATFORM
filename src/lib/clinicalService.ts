import { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AvailableOrgan,
  BloodType,
  ChannelType,
  DonorPledge,
  HospitalCenter,
  MatchCandidateResult,
  MatchStatus,
  MessagePriority,
  ORGAN_ISCHEMIA_DEFAULTS,
  OrganType,
  RecipientCase,
  UrgencyTier,
  UserProfile,
  UserRole,
  VALIDATION_LIMITS,
} from '../types/clinical';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';

function makeSafeId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isBootstrappedAdmin(user: User | null): boolean {
  return Boolean(
    user &&
      user.email === BOOTSTRAPPED_ADMIN_EMAIL &&
      user.emailVerified
  );
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const profileRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'userPrivate', user.uid);
  const adminBoot = isBootstrappedAdmin(user);

  try {
    const existingSnap = await getDoc(profileRef);
    if (existingSnap.exists()) {
      return existingSnap.data() as UserProfile;
    }

    const displayName = clampStr(
      user.displayName || user.email?.split('@')[0] || 'Clinical User',
      VALIDATION_LIMITS.MAX_NAME_LEN
    );

    const newProfile: Record<string, unknown> = {
      uid: user.uid,
      displayName,
      role: adminBoot ? 'coordinator' : 'donor',
      hospitalId: '',
      hospitalName: adminBoot ? 'Organ Platform Regional Command' : '',
      verified: adminBoot,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const privateData: Record<string, unknown> = {
      uid: user.uid,
      email: clampStr(user.email || 'unknown@organplatform.org', 200),
      phone: '',
      emergencyContact: '',
      city: '',
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(profileRef, newProfile);
    batch.set(privateRef, privateData);
    await batch.commit();

    return {
      uid: user.uid,
      displayName,
      role: adminBoot ? 'coordinator' : 'donor',
      hospitalId: '',
      hospitalName: adminBoot ? 'Organ Platform Regional Command' : '',
      verified: adminBoot,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateUserPrivateDetails(
  uid: string,
  payload: { phone: string; emergencyContact: string; city: string }
): Promise<void> {
  const path = `userPrivate/${uid}`;
  try {
    await updateDoc(doc(db, 'userPrivate', uid), {
      phone: clampStr(payload.phone, 40),
      emergencyContact: clampStr(payload.emergencyContact, 160),
      city: clampStr(payload.city, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserRoleAuthorization(
  targetUid: string,
  updates: {
    role: UserRole;
    verified: boolean;
    hospitalId: string;
    hospitalName: string;
  }
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: updates.role,
      verified: updates.verified,
      hospitalId: clampStr(updates.hospitalId, VALIDATION_LIMITS.MAX_ID_LEN),
      hospitalName: clampStr(updates.hospitalName, VALIDATION_LIMITS.MAX_HOSPITAL_NAME_LEN),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createHospitalCenter(
  uid: string,
  input: {
    name: string;
    code: string;
    city: string;
    region: string;
    lat: number;
    lng: number;
    programs: OrganType[];
  }
): Promise<string> {
  const hospitalId = makeSafeId('hosp');
  const path = `hospitals/${hospitalId}`;
  const cleanCode = input.code.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32) || 'CTR-01';
  try {
    await setDoc(doc(db, 'hospitals', hospitalId), {
      name: clampStr(input.name, VALIDATION_LIMITS.MAX_HOSPITAL_NAME_LEN),
      code: cleanCode,
      city: clampStr(input.city, VALIDATION_LIMITS.MAX_CITY_LEN),
      region: clampStr(input.region, VALIDATION_LIMITS.MAX_REGION_LEN),
      lat: Number(input.lat),
      lng: Number(input.lng),
      programs: input.programs.slice(0, 6),
      accredited: true,
      directorUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return hospitalId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveDonorPledge(
  uid: string,
  existingPledge: DonorPledge | null,
  input: {
    bloodType: BloodType;
    hlaMarkers: string[];
    organsPledged: OrganType[];
    age: number;
    city: string;
    region: string;
    consentStatus: 'active' | 'pending_review' | 'suspended';
  }
): Promise<void> {
  const pledgeId = existingPledge ? existingPledge.id : `pledge_${uid}`;
  const path = `donorPledges/${pledgeId}`;

  try {
    if (existingPledge) {
      await updateDoc(doc(db, 'donorPledges', pledgeId), {
        bloodType: input.bloodType,
        hlaMarkers: input.hlaMarkers.slice(0, 6),
        organsPledged: input.organsPledged.slice(0, 6),
        age: Math.min(85, Math.max(18, Math.round(input.age))),
        city: clampStr(input.city, VALIDATION_LIMITS.MAX_CITY_LEN),
        region: clampStr(input.region, VALIDATION_LIMITS.MAX_REGION_LEN),
        consentStatus: input.consentStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      const donorCode = `DNR-${Math.floor(1000 + Math.random() * 9000)}`;
      await setDoc(doc(db, 'donorPledges', pledgeId), {
        ownerUid: uid,
        donorCode,
        bloodType: input.bloodType,
        hlaMarkers: input.hlaMarkers.slice(0, 6),
        organsPledged: input.organsPledged.slice(0, 6),
        age: Math.min(85, Math.max(18, Math.round(input.age))),
        city: clampStr(input.city, VALIDATION_LIMITS.MAX_CITY_LEN),
        region: clampStr(input.region, VALIDATION_LIMITS.MAX_REGION_LEN),
        consentStatus: input.consentStatus,
        medicalClearance: 'evaluation',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDonorMedicalClearance(
  pledgeId: string,
  medicalClearance: 'cleared' | 'evaluation' | 'deferred'
): Promise<void> {
  const path = `donorPledges/${pledgeId}`;
  try {
    await updateDoc(doc(db, 'donorPledges', pledgeId), {
      medicalClearance,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function registerAvailableOrgan(
  uid: string,
  hospital: HospitalCenter,
  input: {
    organType: OrganType;
    bloodType: BloodType;
    hlaMarkers: string[];
    donorAge: number;
    coldIschemiaLimitHours?: number;
  }
): Promise<string> {
  const organId = makeSafeId('org');
  const organCode = `ORG-${Math.floor(1000 + Math.random() * 9000)}`;
  const path = `donorOrgans/${organId}`;

  try {
    await setDoc(doc(db, 'donorOrgans', organId), {
      organCode,
      organType: input.organType,
      bloodType: input.bloodType,
      hlaMarkers: input.hlaMarkers.slice(0, 6),
      donorAge: Math.min(90, Math.max(1, Math.round(input.donorAge))),
      procurementHospitalId: hospital.id,
      procurementHospitalName: clampStr(hospital.name, 160),
      procurementCity: clampStr(hospital.city, 120),
      lat: hospital.lat,
      lng: hospital.lng,
      coldIschemiaLimitHours:
        input.coldIschemiaLimitHours ?? ORGAN_ISCHEMIA_DEFAULTS[input.organType],
      harvestedAtMs: Date.now(),
      status: 'available',
      allocatedMatchId: '',
      registeredByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return organId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function registerRecipientCase(
  uid: string,
  hospital: HospitalCenter,
  input: {
    organNeeded: OrganType;
    bloodType: BloodType;
    hlaMarkers: string[];
    urgencyScore: number;
    urgencyTier: UrgencyTier;
    waitlistDays: number;
  }
): Promise<string> {
  const recipientId = makeSafeId('rec');
  const caseCode = `REC-${Math.floor(1000 + Math.random() * 9000)}`;
  const path = `recipients/${recipientId}`;

  try {
    await setDoc(doc(db, 'recipients', recipientId), {
      caseCode,
      organNeeded: input.organNeeded,
      bloodType: input.bloodType,
      hlaMarkers: input.hlaMarkers.slice(0, 6),
      urgencyScore: Math.min(100, Math.max(1, Math.round(input.urgencyScore))),
      urgencyTier: input.urgencyTier,
      hospitalId: hospital.id,
      hospitalName: clampStr(hospital.name, 160),
      city: clampStr(hospital.city, 120),
      lat: hospital.lat,
      lng: hospital.lng,
      waitlistDays: Math.max(0, Math.round(input.waitlistDays)),
      status: 'waiting',
      registeredByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return recipientId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function registerSelfWaitlistCase(
  uid: string,
  input: {
    organNeeded: OrganType;
    bloodType: BloodType;
    hlaMarkers: string[];
    city: string;
    hospital: HospitalCenter | null;
  }
): Promise<string> {
  const recipientId = makeSafeId('rec_self');
  const caseCode = `REC-${Math.floor(1000 + Math.random() * 9000)}`;
  const path = `recipients/${recipientId}`;
  const cleanCity = clampStr(input.hospital ? input.hospital.city : input.city, 120);
  const safeCity = cleanCity.length >= 2 ? cleanCity : 'Unspecified';

  try {
    await setDoc(doc(db, 'recipients', recipientId), {
      caseCode,
      organNeeded: input.organNeeded,
      bloodType: input.bloodType,
      hlaMarkers: input.hlaMarkers.slice(0, 6),
      urgencyScore: 40,
      urgencyTier: 'Standard',
      hospitalId: input.hospital ? input.hospital.id : 'self_registered',
      hospitalName: input.hospital
        ? clampStr(input.hospital.name, 160)
        : 'Pending Center Assignment',
      city: safeCity,
      lat: input.hospital ? input.hospital.lat : 39.8283,
      lng: input.hospital ? input.hospital.lng : -98.5795,
      waitlistDays: 0,
      status: 'waiting',
      registeredByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return recipientId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSelfWaitlistCase(
  recipientId: string,
  input: {
    organNeeded: OrganType;
    bloodType: BloodType;
    hlaMarkers: string[];
    city: string;
    hospital: HospitalCenter | null;
  }
): Promise<void> {
  const path = `recipients/${recipientId}`;
  const cleanCity = clampStr(input.hospital ? input.hospital.city : input.city, 120);
  const safeCity = cleanCity.length >= 2 ? cleanCity : 'Unspecified';

  try {
    await updateDoc(doc(db, 'recipients', recipientId), {
      organNeeded: input.organNeeded,
      bloodType: input.bloodType,
      hlaMarkers: input.hlaMarkers.slice(0, 6),
      hospitalId: input.hospital ? input.hospital.id : 'self_registered',
      hospitalName: input.hospital
        ? clampStr(input.hospital.name, 160)
        : 'Pending Center Assignment',
      city: safeCity,
      lat: input.hospital ? input.hospital.lat : 39.8283,
      lng: input.hospital ? input.hospital.lng : -98.5795,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function withdrawSelfWaitlistCase(
  recipientId: string
): Promise<void> {
  const path = `recipients/${recipientId}`;
  try {
    await deleteDoc(doc(db, 'recipients', recipientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateRecipientClinicalReview(
  recipientId: string,
  updates: { urgencyScore: number; urgencyTier: UrgencyTier }
): Promise<void> {
  const path = `recipients/${recipientId}`;
  try {
    await updateDoc(doc(db, 'recipients', recipientId), {
      urgencyScore: Math.min(100, Math.max(1, Math.round(updates.urgencyScore))),
      urgencyTier: updates.urgencyTier,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function allocateOrganToCandidate(
  user: User,
  profile: UserProfile,
  organ: AvailableOrgan,
  candidate: MatchCandidateResult
): Promise<{ matchId: string; channelId: string }> {
  const matchId = makeSafeId('match');
  const channelId = makeSafeId('chan');
  const memberId = user.uid;
  const msgId = makeSafeId('msg');

  const batch = writeBatch(db);

  const matchRef = doc(db, 'matches', matchId);
  batch.set(matchRef, {
    organId: organ.id,
    organCode: organ.organCode,
    organType: organ.organType,
    recipientId: candidate.recipient.id,
    recipientCaseCode: candidate.recipient.caseCode,
    procurementHospitalId: organ.procurementHospitalId,
    recipientHospitalId: candidate.recipient.hospitalId,
    compatibilityScore: candidate.compatibilityScore,
    aboMatchType: candidate.aboMatchType,
    hlaMatchedCount: candidate.hlaMatchedCount,
    distanceKm: candidate.distanceKm,
    estimatedTransportHours: candidate.estimatedTransportHours,
    coldIschemiaRemainingHours: candidate.coldIschemiaRemainingHours,
    status: 'proposed',
    channelId,
    createdByUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'donorOrgans', organ.id), {
    status: 'matched',
    allocatedMatchId: matchId,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'recipients', candidate.recipient.id), {
    status: 'matched',
    updatedAt: serverTimestamp(),
  });

  const channelTitle = clampStr(
    `${organ.organCode} -> ${candidate.recipient.caseCode} (${organ.organType})`,
    160
  );
  const initialMsg = clampStr(
    `Allocation proposed for ${organ.organType} ${organ.organCode} (${organ.bloodType}) to recipient ${candidate.recipient.caseCode} at ${candidate.recipient.hospitalName}. Compatibility score: ${candidate.compatibilityScore}/100, transport est. ${candidate.estimatedTransportHours}h.`,
    2000
  );

  batch.set(doc(db, 'channels', channelId), {
    title: channelTitle,
    channelType: 'allocation',
    matchId,
    organCode: organ.organCode,
    status: 'active',
    createdByUid: user.uid,
    lastMessagePreview: clampStr(initialMsg, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'channels', channelId, 'members', memberId), {
    uid: user.uid,
    displayName: clampStr(profile.displayName, 120),
    role: profile.role === 'hospital' ? 'hospital' : 'coordinator',
    hospitalName: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
    addedByUid: user.uid,
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'channels', channelId, 'messages', msgId), {
    senderUid: user.uid,
    senderName: clampStr(profile.displayName, 120),
    senderRole: profile.role,
    senderHospital: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
    body: initialMsg,
    priority: 'urgent',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { matchId, channelId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matches/${matchId}`);
  }
}

export async function advanceMatchWorkflow(
  match: {
    id: string;
    organId: string;
    recipientId: string;
    channelId: string;
  },
  nextStatus: MatchStatus,
  user: User,
  profile: UserProfile
): Promise<void> {
  const batch = writeBatch(db);

  batch.update(doc(db, 'matches', match.id), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });

  if (nextStatus === 'in_transit') {
    batch.update(doc(db, 'donorOrgans', match.organId), {
      status: 'in_transit',
      updatedAt: serverTimestamp(),
    });
  } else if (nextStatus === 'completed') {
    batch.update(doc(db, 'donorOrgans', match.organId), {
      status: 'transplanted',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'recipients', match.recipientId), {
      status: 'transplanted',
      updatedAt: serverTimestamp(),
    });
  } else if (nextStatus === 'declined') {
    batch.update(doc(db, 'donorOrgans', match.organId), {
      status: 'available',
      allocatedMatchId: '',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'recipients', match.recipientId), {
      status: 'waiting',
      updatedAt: serverTimestamp(),
    });
  }

  if (match.channelId) {
    const statusText = `Match status updated to ${nextStatus.replace('_', ' ').toUpperCase()} by ${profile.displayName}.`;
    batch.set(doc(db, 'channels', match.channelId, 'messages', makeSafeId('msg')), {
      senderUid: user.uid,
      senderName: clampStr(profile.displayName, 120),
      senderRole: profile.role,
      senderHospital: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
      body: clampStr(statusText, 2000),
      priority: nextStatus === 'in_transit' ? 'critical' : 'urgent',
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'channels', match.channelId), {
      lastMessagePreview: clampStr(statusText, 200),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${match.id}`);
  }
}

export async function createCoordinationChannel(
  user: User,
  profile: UserProfile,
  input: {
    title: string;
    channelType: ChannelType;
    organCode?: string;
    initialMessage: string;
  }
): Promise<string> {
  const channelId = makeSafeId('chan');
  const msgId = makeSafeId('msg');
  const batch = writeBatch(db);

  batch.set(doc(db, 'channels', channelId), {
    title: clampStr(input.title, 160),
    channelType: input.channelType,
    matchId: '',
    organCode: clampStr(input.organCode || '', 64),
    status: 'active',
    createdByUid: user.uid,
    lastMessagePreview: clampStr(input.initialMessage, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'channels', channelId, 'members', user.uid), {
    uid: user.uid,
    displayName: clampStr(profile.displayName, 120),
    role: profile.role === 'hospital' ? 'hospital' : 'coordinator',
    hospitalName: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
    addedByUid: user.uid,
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'channels', channelId, 'messages', msgId), {
    senderUid: user.uid,
    senderName: clampStr(profile.displayName, 120),
    senderRole: profile.role,
    senderHospital: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
    body: clampStr(input.initialMessage, 2000),
    priority: 'routine',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return channelId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `channels/${channelId}`);
  }
}

export async function joinChannelIfNeeded(
  channelId: string,
  user: User,
  profile: UserProfile
): Promise<void> {
  const memberRef = doc(db, 'channels', channelId, 'members', user.uid);
  try {
    const snap = await getDoc(memberRef);
    if (!snap.exists()) {
      await setDoc(memberRef, {
        uid: user.uid,
        displayName: clampStr(profile.displayName, 120),
        role: profile.role === 'hospital' ? 'hospital' : 'coordinator',
        hospitalName: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
        addedByUid: user.uid,
        joinedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `channels/${channelId}/members/${user.uid}`);
  }
}

export async function sendChannelMessage(
  channelId: string,
  user: User,
  profile: UserProfile,
  body: string,
  priority: MessagePriority
): Promise<void> {
  const cleanBody = clampStr(body, VALIDATION_LIMITS.MAX_MESSAGE_LEN);
  if (!cleanBody) return;

  await joinChannelIfNeeded(channelId, user, profile);

  const msgId = makeSafeId('msg');
  const batch = writeBatch(db);

  batch.set(doc(db, 'channels', channelId, 'messages', msgId), {
    senderUid: user.uid,
    senderName: clampStr(profile.displayName, 120),
    senderRole: profile.role,
    senderHospital: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
    body: cleanBody,
    priority,
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'channels', channelId), {
    lastMessagePreview: clampStr(cleanBody, 200),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `channels/${channelId}/messages/${msgId}`);
  }
}

export async function loadSampleClinicalRegistry(
  user: User,
  profile: UserProfile
): Promise<boolean> {
  const sentinelRef = doc(db, 'system', 'seedStatus');
  try {
    const sentinel = await getDoc(sentinelRef);
    if (sentinel.exists() && sentinel.data()?.seeded === true) {
      return false;
    }

    const now = Date.now();
    const batch = writeBatch(db);

    // 3 Authorized Hospitals (<= 10 total docs in batch!)
    batch.set(doc(db, 'hospitals', 'hosp_mass_gen'), {
      name: 'Massachusetts General Transplant Center',
      code: 'MGH-BOS',
      city: 'Boston, MA',
      region: 'Northeast',
      lat: 42.3626,
      lng: -71.0686,
      programs: ['Heart', 'Kidney', 'Liver', 'Lungs'],
      accredited: true,
      directorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'hospitals', 'hosp_johns_hopkins'), {
      name: 'Johns Hopkins Comprehensive Transplant',
      code: 'JHH-BAL',
      city: 'Baltimore, MD',
      region: 'Mid-Atlantic',
      lat: 39.2964,
      lng: -76.5924,
      programs: ['Kidney', 'Liver', 'Pancreas', 'Heart'],
      accredited: true,
      directorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'hospitals', 'hosp_cleveland_clinic'), {
      name: 'Cleveland Clinic Organ Institute',
      code: 'CCF-CLE',
      city: 'Cleveland, OH',
      region: 'Midwest',
      lat: 41.5017,
      lng: -81.6213,
      programs: ['Heart', 'Lungs', 'Liver', 'Kidney'],
      accredited: true,
      directorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2 Available Donor Organs
    batch.set(doc(db, 'donorOrgans', 'org_heart_9042'), {
      organCode: 'ORG-9042',
      organType: 'Heart',
      bloodType: 'O-',
      hlaMarkers: ['A2', 'A24', 'B7', 'B44', 'DR4', 'DR15'],
      donorAge: 34,
      procurementHospitalId: 'hosp_mass_gen',
      procurementHospitalName: 'Massachusetts General Transplant Center',
      procurementCity: 'Boston, MA',
      lat: 42.3626,
      lng: -71.0686,
      coldIschemiaLimitHours: 4,
      harvestedAtMs: now - 35 * 60 * 1000,
      status: 'available',
      allocatedMatchId: '',
      registeredByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'donorOrgans', 'org_kidney_8115'), {
      organCode: 'ORG-8115',
      organType: 'Kidney',
      bloodType: 'A+',
      hlaMarkers: ['A1', 'A3', 'B8', 'B35', 'DR3', 'DR7'],
      donorAge: 41,
      procurementHospitalId: 'hosp_johns_hopkins',
      procurementHospitalName: 'Johns Hopkins Comprehensive Transplant',
      procurementCity: 'Baltimore, MD',
      lat: 39.2964,
      lng: -76.5924,
      coldIschemiaLimitHours: 24,
      harvestedAtMs: now - 2.5 * 3600 * 1000,
      status: 'available',
      allocatedMatchId: '',
      registeredByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3 Recipient Waitlist Cases
    batch.set(doc(db, 'recipients', 'rec_heart_3108'), {
      caseCode: 'REC-3108',
      organNeeded: 'Heart',
      bloodType: 'O-',
      hlaMarkers: ['A2', 'A24', 'B7', 'B51', 'DR4', 'DR15'],
      urgencyScore: 96,
      urgencyTier: 'Status 1A',
      hospitalId: 'hosp_johns_hopkins',
      hospitalName: 'Johns Hopkins Comprehensive Transplant',
      city: 'Baltimore, MD',
      lat: 39.2964,
      lng: -76.5924,
      waitlistDays: 148,
      status: 'waiting',
      registeredByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'recipients', 'rec_heart_4219'), {
      caseCode: 'REC-4219',
      organNeeded: 'Heart',
      bloodType: 'A+',
      hlaMarkers: ['A2', 'A11', 'B7', 'B44', 'DR1', 'DR15'],
      urgencyScore: 84,
      urgencyTier: 'High Priority',
      hospitalId: 'hosp_cleveland_clinic',
      hospitalName: 'Cleveland Clinic Organ Institute',
      city: 'Cleveland, OH',
      lat: 41.5017,
      lng: -81.6213,
      waitlistDays: 92,
      status: 'waiting',
      registeredByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'recipients', 'rec_kidney_5502'), {
      caseCode: 'REC-5502',
      organNeeded: 'Kidney',
      bloodType: 'A+',
      hlaMarkers: ['A1', 'A3', 'B8', 'B35', 'DR3', 'DR7'],
      urgencyScore: 79,
      urgencyTier: 'High Priority',
      hospitalId: 'hosp_cleveland_clinic',
      hospitalName: 'Cleveland Clinic Organ Institute',
      city: 'Cleveland, OH',
      lat: 41.5017,
      lng: -81.6213,
      waitlistDays: 412,
      status: 'waiting',
      registeredByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 1 Regional Ops Channel + 1 Sentinel doc (Total = 10 docs)
    batch.set(doc(db, 'channels', 'chan_regional_ops'), {
      title: 'Northeast & Mid-Atlantic Procurement Desk',
      channelType: 'regional_ops',
      matchId: '',
      organCode: 'ORG-9042',
      status: 'active',
      createdByUid: user.uid,
      lastMessagePreview: 'Regional procurement flight readiness confirmed for Boston and Baltimore corridors.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(sentinelRef, {
      seeded: true,
      seededByUid: user.uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    // Add creator member + initial message in a second lightweight commit
    const msgBatch = writeBatch(db);
    msgBatch.set(doc(db, 'channels', 'chan_regional_ops', 'members', user.uid), {
      uid: user.uid,
      displayName: clampStr(profile.displayName, 120),
      role: 'coordinator',
      hospitalName: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
      addedByUid: user.uid,
      joinedAt: serverTimestamp(),
    });
    msgBatch.set(doc(db, 'channels', 'chan_regional_ops', 'messages', 'msg_init_ops'), {
      senderUid: user.uid,
      senderName: clampStr(profile.displayName, 120),
      senderRole: profile.role,
      senderHospital: clampStr(profile.hospitalName || 'Organ Platform Regional Command', 160),
      body: 'Regional procurement flight readiness confirmed for Boston and Baltimore corridors. Active organ offer ORG-9042 (Heart, O-) ready for real-time compatibility scoring.',
      priority: 'urgent',
      createdAt: serverTimestamp(),
    });
    await msgBatch.commit();

    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'system/seedStatus');
  }
}
