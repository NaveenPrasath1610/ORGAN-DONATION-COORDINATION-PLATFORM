import { FormEvent, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Building2,
  HeartPulse,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  AvailableOrgan,
  BLOOD_TYPES,
  BloodType,
  DonorPledge,
  HLA_PRESET_MARKERS,
  HospitalCenter,
  ORGAN_TYPES,
  OrganType,
  RecipientCase,
  URGENCY_TIERS,
  UrgencyTier,
  UserProfile,
  UserRole,
} from '../types/clinical';
import {
  createHospitalCenter,
  registerAvailableOrgan,
  registerRecipientCase,
  updateDonorMedicalClearance,
  updateRecipientClinicalReview,
  updateUserRoleAuthorization,
} from '../lib/clinicalService';

interface RegistryViewsProps {
  mode: 'recipients' | 'organs' | 'hospitals' | 'team';
  user: User;
  profile: UserProfile;
  hospitals: HospitalCenter[];
  organs: AvailableOrgan[];
  recipients: RecipientCase[];
  donorPledges: DonorPledge[];
  usersDirectory: UserProfile[];
}

export function RegistryViews({
  mode,
  user,
  profile,
  hospitals,
  organs,
  recipients,
  donorPledges,
  usersDirectory,
}: RegistryViewsProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Organ form state
  const [organType, setOrganType] = useState<OrganType>('Heart');
  const [organBlood, setOrganBlood] = useState<BloodType>('O-');
  const [donorAge, setDonorAge] = useState(32);
  const [organHla, setOrganHla] = useState<string[]>(['A2', 'A24', 'B7', 'B44', 'DR4', 'DR15']);
  const [organHospitalId, setOrganHospitalId] = useState('');

  // Recipient form state
  const [recOrgan, setRecOrgan] = useState<OrganType>('Heart');
  const [recBlood, setRecBlood] = useState<BloodType>('O-');
  const [recUrgency, setRecUrgency] = useState(88);
  const [recTier, setRecTier] = useState<UrgencyTier>('High Priority');
  const [recWaitDays, setRecWaitDays] = useState(45);
  const [recHla, setRecHla] = useState<string[]>(['A2', 'A24', 'B7', 'B51', 'DR4', 'DR15']);
  const [recHospitalId, setRecHospitalId] = useState('');

  // Coordinator clinical review state for waiting cases
  const [reviewingRecipientId, setReviewingRecipientId] = useState<string | null>(null);
  const [reviewScore, setReviewScore] = useState(40);
  const [reviewTier, setReviewTier] = useState<UrgencyTier>('Standard');
  const [savingReview, setSavingReview] = useState(false);

  const isVerifiedCoordinator =
    profile.role === 'coordinator' && profile.verified;

  // Hospital form state
  const [hospName, setHospName] = useState('');
  const [hospCode, setHospCode] = useState('');
  const [hospCity, setHospCity] = useState('');
  const [hospRegion, setHospRegion] = useState('Northeast');
  const [hospLat, setHospLat] = useState(40.7128);
  const [hospLng, setHospLng] = useState(-74.006);
  const [hospPrograms, setHospPrograms] = useState<OrganType[]>(['Heart', 'Kidney', 'Liver']);

  const toggleHla = (
    marker: string,
    current: string[],
    setter: (v: string[]) => void
  ) => {
    if (current.includes(marker)) {
      if (current.length > 1) setter(current.filter((m) => m !== marker));
    } else if (current.length < 6) {
      setter([...current, marker]);
    }
  };

  const toggleProgram = (program: OrganType) => {
    if (hospPrograms.includes(program)) {
      if (hospPrograms.length > 1) {
        setHospPrograms(hospPrograms.filter((p) => p !== program));
      }
    } else if (hospPrograms.length < 6) {
      setHospPrograms([...hospPrograms, program]);
    }
  };

  const defaultHospital = hospitals.find((h) => h.id === profile.hospitalId) || hospitals[0];

  const handleRegisterOrgan = async (e: FormEvent) => {
    e.preventDefault();
    const center = hospitals.find((h) => h.id === (organHospitalId || defaultHospital?.id));
    if (!center) return;
    setSubmitting(true);
    try {
      await registerAvailableOrgan(user.uid, center, {
        organType,
        bloodType: organBlood,
        hlaMarkers: organHla,
        donorAge,
      });
      setShowCreateForm(false);
      setStatusMessage(`Registered new ${organType} procurement offer from ${center.name}.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterRecipient = async (e: FormEvent) => {
    e.preventDefault();
    const center = hospitals.find((h) => h.id === (recHospitalId || defaultHospital?.id));
    if (!center) return;
    setSubmitting(true);
    try {
      await registerRecipientCase(user.uid, center, {
        organNeeded: recOrgan,
        bloodType: recBlood,
        hlaMarkers: recHla,
        urgencyScore: recUrgency,
        urgencyTier: recTier,
        waitlistDays: recWaitDays,
      });
      setShowCreateForm(false);
      setStatusMessage(`Registered anonymized recipient waitlist case at ${center.name}.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterHospital = async (e: FormEvent) => {
    e.preventDefault();
    if (!hospName.trim() || !hospCode.trim() || !hospCity.trim()) return;
    setSubmitting(true);
    try {
      await createHospitalCenter(user.uid, {
        name: hospName,
        code: hospCode,
        city: hospCity,
        region: hospRegion,
        lat: hospLat,
        lng: hospLng,
        programs: hospPrograms,
      });
      setHospName('');
      setHospCode('');
      setHospCity('');
      setShowCreateForm(false);
      setStatusMessage('Registered and accredited new transplant hospital center.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleUpdate = async (
    target: UserProfile,
    newRole: UserRole,
    verified: boolean
  ) => {
    const center = hospitals[0];
    await updateUserRoleAuthorization(target.uid, {
      role: newRole,
      verified,
      hospitalId: newRole === 'hospital' && center ? center.id : target.hospitalId,
      hospitalName:
        newRole === 'hospital' && center
          ? center.name
          : newRole === 'coordinator'
          ? 'Organ Platform Regional Command'
          : '',
    });
    setStatusMessage(`Updated authorization for ${target.displayName} (${newRole}).`);
  };

  const handleStartReview = (recipient: RecipientCase) => {
    setReviewingRecipientId(recipient.id);
    setReviewScore(recipient.urgencyScore);
    setReviewTier(recipient.urgencyTier);
  };

  const handleSaveReview = async (recipient: RecipientCase) => {
    setSavingReview(true);
    try {
      await updateRecipientClinicalReview(recipient.id, {
        urgencyScore: reviewScore,
        urgencyTier: reviewTier,
      });
      setReviewingRecipientId(null);
      setStatusMessage(
        `Updated clinical priority for ${recipient.caseCode} to ${reviewScore} (${reviewTier}).`
      );
    } finally {
      setSavingReview(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();

  return (
    <div className="space-y-6">
      {statusMessage && (
        <div className="p-3 bg-teal-50 border border-teal-200 rounded-md flex items-center justify-between text-sm text-teal-900">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-medium text-teal-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {mode === 'recipients' && 'Anonymized Recipient Waitlist'}
            {mode === 'organs' && 'Procurement Organ Registry'}
            {mode === 'hospitals' && 'Authorized Transplant Centers'}
            {mode === 'team' && 'Donor Clearances & Team Authorization'}
          </h2>
          <p className="text-sm text-slate-500">
            {mode === 'recipients' &&
              'Active transplant candidates ordered by clinical urgency score and wait duration.'}
            {mode === 'organs' &&
              'Available donor organs registered by procurement hospitals with preservation limits.'}
            {mode === 'hospitals' &&
              'Accredited medical centers participating in regional organ matching and dispatch.'}
            {mode === 'team' &&
              'Review anonymized donor medical clearances and authorize hospital or coordinator accounts.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter records..."
              className="pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          {mode !== 'team' && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              disabled={mode !== 'hospitals' && hospitals.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {mode === 'recipients' && 'Add Recipient Case'}
              {mode === 'organs' && 'Register Organ Offer'}
              {mode === 'hospitals' && 'Add Hospital Center'}
            </button>
          )}
        </div>
      </div>

      {/* Inline Creation Forms */}
      {showCreateForm && mode === 'organs' && (
        <form
          onSubmit={handleRegisterOrgan}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Register Available Procurement Organ
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Organ Type
              <select
                value={organType}
                onChange={(e) => setOrganType(e.target.value as OrganType)}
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
              Blood Type
              <select
                value={organBlood}
                onChange={(e) => setOrganBlood(e.target.value as BloodType)}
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
              Donor Age
              <input
                type="number"
                min={1}
                max={90}
                value={donorAge}
                onChange={(e) => setDonorAge(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Procurement Center
              <select
                value={organHospitalId || defaultHospital?.id || ''}
                onChange={(e) => setOrganHospitalId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.code})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">
              HLA Tissue Typing Loci (Select 1 to 6 antigens)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {HLA_PRESET_MARKERS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleHla(m, organHla, setOrganHla)}
                  className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                    organHla.includes(m)
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md"
            >
              {submitting ? 'Saving...' : 'Submit Organ Offer'}
            </button>
          </div>
        </form>
      )}

      {showCreateForm && mode === 'recipients' && (
        <form
          onSubmit={handleRegisterRecipient}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Register Anonymized Recipient Waitlist Case
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Organ Needed
              <select
                value={recOrgan}
                onChange={(e) => setRecOrgan(e.target.value as OrganType)}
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
              Blood Type
              <select
                value={recBlood}
                onChange={(e) => setRecBlood(e.target.value as BloodType)}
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
              Urgency Tier
              <select
                value={recTier}
                onChange={(e) => setRecTier(e.target.value as UrgencyTier)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                {URGENCY_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Urgency Score (1-100)
              <input
                type="number"
                min={1}
                max={100}
                value={recUrgency}
                onChange={(e) => setRecUrgency(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Waitlist Days
              <input
                type="number"
                min={0}
                max={5000}
                value={recWaitDays}
                onChange={(e) => setRecWaitDays(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 items-start">
            <label className="block text-xs font-medium text-slate-700">
              Transplant Center
              <select
                value={recHospitalId || defaultHospital?.id || ''}
                onChange={(e) => setRecHospitalId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.code})
                  </option>
                ))}
              </select>
            </label>
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">
                Recipient HLA Antigens (1 to 6)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {HLA_PRESET_MARKERS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleHla(m, recHla, setRecHla)}
                    className={`px-2 py-1 text-xs font-mono rounded border transition-colors ${
                      recHla.includes(m)
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md"
            >
              {submitting ? 'Registering...' : 'Add Waitlist Case'}
            </button>
          </div>
        </form>
      )}

      {showCreateForm && mode === 'hospitals' && (
        <form
          onSubmit={handleRegisterHospital}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Accredit &amp; Register Transplant Hospital Center
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Hospital Name
              <input
                type="text"
                required
                value={hospName}
                onChange={(e) => setHospName(e.target.value)}
                placeholder="e.g. Columbia Presbyterian Transplant"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Center Code (Uppercase)
              <input
                type="text"
                required
                value={hospCode}
                onChange={(e) => setHospCode(e.target.value.toUpperCase())}
                placeholder="e.g. NYP-COL"
                className="mt-1 w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              City
              <input
                type="text"
                required
                value={hospCity}
                onChange={(e) => setHospCity(e.target.value)}
                placeholder="New York, NY"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Region
              <input
                type="text"
                required
                value={hospRegion}
                onChange={(e) => setHospRegion(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Latitude
              <input
                type="number"
                step="0.0001"
                value={hospLat}
                onChange={(e) => setHospLat(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Longitude
              <input
                type="number"
                step="0.0001"
                value={hospLng}
                onChange={(e) => setHospLng(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </label>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">
              Authorized Transplant Programs
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ORGAN_TYPES.map((prog) => (
                <button
                  key={prog}
                  type="button"
                  onClick={() => toggleProgram(prog)}
                  className={`px-3 py-1 text-xs font-medium rounded border transition-colors ${
                    hospPrograms.includes(prog)
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {prog}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md"
            >
              {submitting ? 'Saving...' : 'Accredit Hospital'}
            </button>
          </div>
        </form>
      )}

      {/* Data Tables */}
      {mode === 'recipients' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 px-4">Case Code</th>
                  <th className="py-2.5 px-3">Organ</th>
                  <th className="py-2.5 px-3">Blood</th>
                  <th className="py-2.5 px-3">HLA Profile</th>
                  <th className="py-2.5 px-3">Hospital Center</th>
                  <th className="py-2.5 px-3 text-right">Urgency</th>
                  <th className="py-2.5 px-3 text-right">Waitlist</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {recipients
                  .filter(
                    (r) =>
                      !q ||
                      r.caseCode.toLowerCase().includes(q) ||
                      r.organNeeded.toLowerCase().includes(q) ||
                      r.hospitalName.toLowerCase().includes(q)
                  )
                  .map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {r.caseCode}
                      </td>
                      <td className="py-3 px-3 text-slate-800">{r.organNeeded}</td>
                      <td className="py-3 px-3 font-mono font-medium text-teal-800">
                        {r.bloodType}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600">
                        {r.hlaMarkers.join(', ')}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-900">{r.hospitalName}</div>
                        <div className="text-xs text-slate-500">
                          {r.city}
                          {r.hospitalId === 'self_registered' && (
                            <span className="text-amber-700"> · Pending clinical review</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {reviewingRecipientId === r.id ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={reviewScore}
                              onChange={(e) => setReviewScore(Number(e.target.value))}
                              aria-label="Urgency score"
                              className="w-16 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                            />
                            <select
                              value={reviewTier}
                              onChange={(e) => setReviewTier(e.target.value as UrgencyTier)}
                              aria-label="Urgency tier"
                              className="px-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-teal-700"
                            >
                              {URGENCY_TIERS.map((tier) => (
                                <option key={tier} value={tier}>
                                  {tier}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={savingReview}
                              onClick={() => handleSaveReview(r)}
                              className="px-2 py-1 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded whitespace-nowrap"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewingRecipientId(null)}
                              className="px-1.5 py-1 text-xs text-slate-500 hover:text-slate-800"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900">
                                {r.urgencyScore}
                              </span>
                              <span className="text-xs text-slate-500 ml-1.5">
                                ({r.urgencyTier})
                              </span>
                            </span>
                            {isVerifiedCoordinator && r.status === 'waiting' && (
                              <button
                                type="button"
                                onClick={() => handleStartReview(r)}
                                className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline whitespace-nowrap"
                              >
                                Review
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                        {r.waitlistDays}d
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-medium">
                        <span
                          className={
                            r.status === 'transplanted'
                              ? 'text-emerald-700'
                              : r.status === 'matched'
                              ? 'text-amber-700'
                              : 'text-slate-700'
                          }
                        >
                          {r.status.toUpperCase()}
                        </span>
                      </td>
                    </tr>
                  ))}
                {recipients.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      No recipient waitlist cases registered yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'organs' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 px-4">Organ Code</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Blood</th>
                  <th className="py-2.5 px-3">HLA Typing</th>
                  <th className="py-2.5 px-3">Procurement Center</th>
                  <th className="py-2.5 px-3 text-right">Cold Limit</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {organs
                  .filter(
                    (o) =>
                      !q ||
                      o.organCode.toLowerCase().includes(q) ||
                      o.organType.toLowerCase().includes(q) ||
                      o.procurementHospitalName.toLowerCase().includes(q)
                  )
                  .map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {o.organCode}
                      </td>
                      <td className="py-3 px-3 text-slate-800">{o.organType}</td>
                      <td className="py-3 px-3 font-mono font-medium text-teal-800">
                        {o.bloodType}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600">
                        {o.hlaMarkers.join(', ')}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-900">{o.procurementHospitalName}</div>
                        <div className="text-xs text-slate-500">{o.procurementCity}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {o.coldIschemiaLimitHours}h
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-medium">
                        <span
                          className={
                            o.status === 'transplanted'
                              ? 'text-emerald-700'
                              : o.status === 'available'
                              ? 'text-teal-700'
                              : 'text-amber-700'
                          }
                        >
                          {o.status.replace('_', ' ').toUpperCase()}
                        </span>
                      </td>
                    </tr>
                  ))}
                {organs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      No procurement organ offers registered yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'hospitals' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {hospitals
            .filter(
              (h) =>
                !q ||
                h.name.toLowerCase().includes(q) ||
                h.city.toLowerCase().includes(q) ||
                h.code.toLowerCase().includes(q)
            )
            .map((h) => (
              <div
                key={h.id}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                    <span className="font-mono font-medium text-slate-700">
                      {h.code}
                    </span>
                    <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5" />
                      {h.accredited ? 'Accredited' : 'Pending'}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mb-1">
                    {h.name}
                  </h3>
                  <p className="text-xs text-slate-500 mb-4">
                    {h.city} · {h.region}
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-200 text-xs text-slate-600">
                  Programs: {h.programs.join(' · ')}
                </div>
              </div>
            ))}
          {hospitals.length === 0 && (
            <div className="col-span-full bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
              No authorized hospital centers registered yet.
            </div>
          )}
        </div>
      )}

      {mode === 'team' && (
        <div className="space-y-8">
          {/* Anonymized Donor Pledges */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Registered Donor Pledges (Anonymized Clinical Registry)
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {donorPledges.length} pledges
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Donor Code</th>
                    <th className="py-2.5 px-3">Blood</th>
                    <th className="py-2.5 px-3">Pledged Organs</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3">Medical Clearance</th>
                    <th className="py-2.5 px-4 text-right">Coordinator Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {donorPledges.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {d.donorCode}
                      </td>
                      <td className="py-3 px-3 font-mono text-teal-800">
                        {d.bloodType}
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        {d.organsPledged.join(', ')}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {d.city}, {d.region} · Age {d.age}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium">
                        <span
                          className={
                            d.medicalClearance === 'cleared'
                              ? 'text-emerald-700'
                              : d.medicalClearance === 'deferred'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }
                        >
                          {d.medicalClearance.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {profile.role === 'coordinator' && profile.verified && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateDonorMedicalClearance(d.id, 'cleared')}
                              className="px-2.5 py-1 text-xs font-medium text-emerald-800 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 rounded"
                            >
                              Clear
                            </button>
                            <button
                              type="button"
                              onClick={() => updateDonorMedicalClearance(d.id, 'deferred')}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-100 rounded"
                            >
                              Defer
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {donorPledges.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                        No donor pledges submitted yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Coordinator Role Authorization */}
          {profile.role === 'coordinator' && profile.verified && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Clinical Access &amp; Role Authorization
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {usersDirectory.length} accounts
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Participant</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3">Affiliation</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Authorize</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {usersDirectory.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {u.displayName}
                        </td>
                        <td className="py-3 px-3 text-xs font-mono text-slate-700">
                          {u.role}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600">
                          {u.hospitalName || 'Unassigned'}
                        </td>
                        <td className="py-3 px-3 text-xs font-medium">
                          {u.verified ? (
                            <span className="text-emerald-700">VERIFIED</span>
                          ) : (
                            <span className="text-amber-700">PENDING</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleRoleUpdate(u, 'hospital', true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Authorize Hospital
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRoleUpdate(u, 'coordinator', true)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded"
                            >
                              Authorize Coordinator
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
