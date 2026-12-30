import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  HeartHandshake,
  Lock,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  BLOOD_TYPES,
  BloodType,
  DonorPledge,
  HLA_PRESET_MARKERS,
  HospitalCenter,
  ORGAN_TYPES,
  OrganType,
  RecipientCase,
  UserPrivatePII,
} from '../types/clinical';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  registerSelfWaitlistCase,
  saveDonorPledge,
  updateSelfWaitlistCase,
  updateUserPrivateDetails,
  withdrawSelfWaitlistCase,
} from '../lib/clinicalService';

type RegistrationTab = 'donate' | 'waiting';

interface DonorPortalProps {
  user: User;
  existingPledge: DonorPledge | null;
  myWaitingCases: RecipientCase[];
  hospitals: HospitalCenter[];
  initialTab?: RegistrationTab;
}

export function DonorPortal({
  user,
  existingPledge,
  myWaitingCases,
  hospitals,
  initialTab = 'donate',
}: DonorPortalProps) {
  const [activeTab, setActiveTab] = useState<RegistrationTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Organ Donation Pledge State
  const [bloodType, setBloodType] = useState<BloodType>(
    existingPledge?.bloodType || 'O+'
  );
  const [organsPledged, setOrgansPledged] = useState<OrganType[]>(
    existingPledge?.organsPledged || ['Kidney', 'Liver']
  );
  const [hlaMarkers, setHlaMarkers] = useState<string[]>(
    existingPledge?.hlaMarkers || ['A2', 'B7', 'DR4']
  );
  const [age, setAge] = useState<number>(existingPledge?.age || 34);
  const [city, setCity] = useState<string>(existingPledge?.city || 'Boston, MA');
  const [region, setRegion] = useState<string>(
    existingPledge?.region || 'Northeast'
  );
  const [consentStatus, setConsentStatus] = useState<
    'active' | 'pending_review' | 'suspended'
  >(existingPledge?.consentStatus || 'active');

  // Organ Waiting Registration State
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [waitOrgan, setWaitOrgan] = useState<OrganType>('Kidney');
  const [waitBlood, setWaitBlood] = useState<BloodType>('O+');
  const [waitHospitalId, setWaitHospitalId] = useState<string>('');
  const [waitCity, setWaitCity] = useState<string>('Boston, MA');
  const [waitHla, setWaitHla] = useState<string[]>(['A2', 'B7', 'DR4']);
  const [savingWait, setSavingWait] = useState(false);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

  // Private isolated PII state
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [savingPledge, setSavingPledge] = useState(false);
  const [savingPii, setSavingPii] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (existingPledge) {
      setBloodType(existingPledge.bloodType);
      setOrgansPledged(existingPledge.organsPledged);
      setHlaMarkers(existingPledge.hlaMarkers);
      setAge(existingPledge.age);
      setCity(existingPledge.city);
      setRegion(existingPledge.region);
      setConsentStatus(existingPledge.consentStatus);
    }
  }, [existingPledge]);

  useEffect(() => {
    let active = true;
    async function loadPrivate() {
      try {
        const snap = await getDoc(doc(db, 'userPrivate', user.uid));
        if (active && snap.exists()) {
          const data = snap.data() as UserPrivatePII;
          setPhone(data.phone || '');
          setEmergencyContact(data.emergencyContact || '');
          if (data.city) {
            setWaitCity((prev) => (prev === 'Boston, MA' ? data.city : prev));
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `userPrivate/${user.uid}`);
      }
    }
    loadPrivate();
    return () => {
      active = false;
    };
  }, [user.uid]);

  const toggleOrgan = (organ: OrganType) => {
    if (organsPledged.includes(organ)) {
      if (organsPledged.length > 1) {
        setOrgansPledged(organsPledged.filter((o) => o !== organ));
      }
    } else if (organsPledged.length < 6) {
      setOrgansPledged([...organsPledged, organ]);
    }
  };

  const toggleHla = (
    marker: string,
    current: string[],
    setter: (next: string[]) => void
  ) => {
    if (current.includes(marker)) {
      if (current.length > 1) {
        setter(current.filter((m) => m !== marker));
      }
    } else if (current.length < 6) {
      setter([...current, marker]);
    }
  };

  const handleSavePledge = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPledge(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await saveDonorPledge(user.uid, existingPledge, {
        bloodType,
        hlaMarkers,
        organsPledged,
        age,
        city,
        region,
        consentStatus,
      });
      setFeedback('Organ donation pledge saved under your anonymized donor code.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save donor pledge.'
      );
    } finally {
      setSavingPledge(false);
    }
  };

  const handleStartEditCase = (c: RecipientCase) => {
    setEditingCaseId(c.id);
    setWaitOrgan(c.organNeeded);
    setWaitBlood(c.bloodType);
    setWaitHospitalId(c.hospitalId === 'self_registered' ? '' : c.hospitalId);
    setWaitCity(c.city);
    setWaitHla(c.hlaMarkers);
    setActiveTab('waiting');
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleCancelEditCase = () => {
    setEditingCaseId(null);
    setWaitOrgan('Kidney');
    setWaitBlood('O+');
    setWaitHospitalId('');
    setWaitHla(['A2', 'B7', 'DR4']);
  };

  const handleSaveWaitingCase = async (e: FormEvent) => {
    e.preventDefault();
    setSavingWait(true);
    setFeedback(null);
    setErrorMsg(null);
    const chosenHospital =
      hospitals.find((h) => h.id === waitHospitalId) || null;
    try {
      if (editingCaseId) {
        await updateSelfWaitlistCase(editingCaseId, {
          organNeeded: waitOrgan,
          bloodType: waitBlood,
          hlaMarkers: waitHla,
          city: waitCity,
          hospital: chosenHospital,
        });
        setFeedback('Organ waiting registration updated.');
        setEditingCaseId(null);
      } else {
        await registerSelfWaitlistCase(user.uid, {
          organNeeded: waitOrgan,
          bloodType: waitBlood,
          hlaMarkers: waitHla,
          city: waitCity,
          hospital: chosenHospital,
        });
        setFeedback(
          'Registered for the organ waiting list. A transplant coordinator will review clinical urgency.'
        );
      }
      setWaitHospitalId('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save organ waiting registration.'
      );
    } finally {
      setSavingWait(false);
    }
  };

  const handleWithdrawCase = async (caseId: string, caseCode: string) => {
    setWithdrawingId(caseId);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await withdrawSelfWaitlistCase(caseId);
      if (editingCaseId === caseId) {
        handleCancelEditCase();
      }
      setFeedback(`Withdrew waiting list request ${caseCode}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to withdraw waiting list request.'
      );
    } finally {
      setWithdrawingId(null);
    }
  };

  const handleSavePrivate = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPii(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateUserPrivateDetails(user.uid, {
        phone,
        emergencyContact,
        city: activeTab === 'waiting' ? waitCity : city,
      });
      setFeedback('Private next-of-kin contact details updated securely.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save private details.'
      );
    } finally {
      setSavingPii(false);
    }
  };

  const activeWaitingCount = myWaitingCases.filter(
    (c) => c.status === 'waiting'
  ).length;

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-md flex items-center justify-between gap-4 text-sm text-teal-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-teal-800 hover:underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-md flex items-center justify-between gap-4 text-sm text-rose-800">
          <span className="break-words">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs font-medium text-rose-900 hover:underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary & Registration Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">
              Organ Donation &amp; Waiting List Registration
            </h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Enroll as an organ donor, register on the anonymized organ waiting
              list, or manage both records under your verified account. Contact
              details stay isolated from hospital registries.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Registration type"
            className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'donate'}
              onClick={() => setActiveTab('donate')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'donate'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              Organ Donation
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'waiting'}
              onClick={() => setActiveTab('waiting')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'waiting'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Organ Waiting
            </button>
          </div>
        </div>

        {/* Status Summary Strip */}
        <div className="mt-5 pt-4 border-t border-slate-200 grid sm:grid-cols-2 gap-6 text-sm">
          <div>
            <div className="text-xs text-slate-500">Organ Donation Status</div>
            <div className="mt-0.5 font-medium text-slate-900">
              {existingPledge ? (
                <span>
                  <span className="font-mono font-semibold text-teal-800">
                    {existingPledge.donorCode}
                  </span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span>{existingPledge.bloodType}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span>
                    {existingPledge.organsPledged.length} organ
                    {existingPledge.organsPledged.length === 1 ? '' : 's'} pledged
                  </span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-xs font-medium text-slate-600">
                    {existingPledge.consentStatus.replace('_', ' ')}
                  </span>
                </span>
              ) : (
                <span className="text-slate-600">Not registered yet</span>
              )}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Organ Waiting List Status</div>
            <div className="mt-0.5 font-medium text-slate-900">
              {myWaitingCases.length > 0 ? (
                <span className="tabular-nums">
                  {activeWaitingCount} active waiting request
                  {activeWaitingCount === 1 ? '' : 's'}
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="font-mono text-xs text-teal-800">
                    {myWaitingCases.map((c) => c.caseCode).join(', ')}
                  </span>
                </span>
              ) : (
                <span className="text-slate-600">No waiting list requests</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Form Area */}
        <div className="lg:col-span-7 space-y-6">
          {activeTab === 'donate' && (
            <form
              onSubmit={handleSavePledge}
              className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
            >
              <div className="border-b border-slate-200 pb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {existingPledge
                    ? `Update Organ Donation Pledge (${existingPledge.donorCode})`
                    : 'Register for Organ Donation'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Stored under an anonymized donor code. Medical clearance is
                  reviewed by transplant coordinators.
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <label className="block text-xs font-medium text-slate-700">
                  Blood Type (ABO/Rh)
                  <select
                    value={bloodType}
                    onChange={(e) => setBloodType(e.target.value as BloodType)}
                    className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  >
                    {BLOOD_TYPES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Donor Age (18-85)
                  <input
                    type="number"
                    min={18}
                    max={85}
                    value={age}
                    onChange={(e) => setAge(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Consent Status
                  <select
                    value={consentStatus}
                    onChange={(e) =>
                      setConsentStatus(
                        e.target.value as
                          | 'active'
                          | 'pending_review'
                          | 'suspended'
                      )
                    }
                    className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  >
                    <option value="active">Active Registry Pledge</option>
                    <option value="pending_review">Pending Family Review</option>
                    <option value="suspended">Temporarily Suspended</option>
                  </select>
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block text-xs font-medium text-slate-700">
                  City
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Region
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">
                  Organs Pledged for Donation
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ORGAN_TYPES.map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => toggleOrgan(o)}
                      className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                        organsPledged.includes(o)
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">
                  Known HLA Tissue Typing Markers (1 to 6)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {HLA_PRESET_MARKERS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleHla(m, hlaMarkers, setHlaMarkers)}
                      className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                        hlaMarkers.includes(m)
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingPledge}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0"
                >
                  {savingPledge
                    ? 'Saving Pledge...'
                    : existingPledge
                    ? 'Update Donor Pledge'
                    : 'Register Organ Donation'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'waiting' && (
            <>
              <form
                onSubmit={handleSaveWaitingCase}
                className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
              >
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {editingCaseId
                        ? 'Edit Organ Waiting Registration'
                        : 'Register for the Organ Waiting List'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      New requests start at Standard urgency (score 40) until
                      verified and prioritized by an authorized transplant team.
                    </p>
                  </div>
                  {editingCaseId && (
                    <button
                      type="button"
                      onClick={handleCancelEditCase}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block text-xs font-medium text-slate-700">
                    Organ Needed
                    <select
                      value={waitOrgan}
                      onChange={(e) => setWaitOrgan(e.target.value as OrganType)}
                      className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    >
                      {ORGAN_TYPES.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Blood Type (ABO/Rh)
                    <select
                      value={waitBlood}
                      onChange={(e) => setWaitBlood(e.target.value as BloodType)}
                      className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    >
                      {BLOOD_TYPES.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block text-xs font-medium text-slate-700">
                    Preferred Transplant Center (Optional)
                    <select
                      value={waitHospitalId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setWaitHospitalId(id);
                        const match = hospitals.find((h) => h.id === id);
                        if (match) setWaitCity(match.city);
                      }}
                      className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    >
                      <option value="">Assign Later (Pending Review)</option>
                      {hospitals.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} ({h.code})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-medium text-slate-700">
                    Patient City
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      disabled={Boolean(waitHospitalId)}
                      value={waitCity}
                      onChange={(e) => setWaitCity(e.target.value)}
                      placeholder="City, State"
                      className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </label>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    Known HLA Tissue Typing Markers (1 to 6)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {HLA_PRESET_MARKERS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => toggleHla(m, waitHla, setWaitHla)}
                        className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                          waitHla.includes(m)
                            ? 'bg-slate-800 text-white border-slate-800'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={savingWait}
                    className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0"
                  >
                    {savingWait
                      ? 'Submitting...'
                      : editingCaseId
                      ? 'Save Changes'
                      : 'Register for Organ Waiting'}
                  </button>
                </div>
              </form>

              {/* My Submitted Waiting List Cases */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Your Waiting List Registrations
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {myWaitingCases.length} total
                  </span>
                </div>

                {myWaitingCases.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    You have not registered any organ waiting requests yet. Use
                    the form above to enroll.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {myWaitingCases.map((c) => (
                      <div
                        key={c.id}
                        className="px-5 py-4 flex flex-wrap items-start justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-mono font-semibold text-slate-900">
                              {c.caseCode}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-medium text-slate-800">
                              {c.organNeeded}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono text-teal-800 font-medium">
                              {c.bloodType}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span
                              className={`text-xs font-semibold ${
                                c.status === 'transplanted'
                                  ? 'text-emerald-700'
                                  : c.status === 'matched'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {c.status.toUpperCase()}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600">
                            {c.hospitalName} · {c.city}
                          </div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            Urgency: {c.urgencyTier} ({c.urgencyScore}/100) ·
                            HLA: {c.hlaMarkers.join(', ')}
                          </div>
                        </div>

                        {c.status === 'waiting' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditCase(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 bg-white hover:bg-slate-50 rounded transition-colors whitespace-nowrap shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={withdrawingId === c.id}
                              onClick={() =>
                                handleWithdrawCase(c.id, c.caseCode)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-60 rounded transition-colors whitespace-nowrap shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {withdrawingId === c.id
                                ? 'Removing...'
                                : 'Withdraw'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Right Side: Isolated Private PII Form + Accredited Centers */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleSavePrivate}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Lock className="w-4 h-4 text-slate-700 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Private Emergency Contact (Isolated PII)
                </h3>
                <p className="text-xs text-slate-500">
                  Strictly restricted to your account and lead oversight.
                </p>
              </div>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Primary Phone
              <input
                type="text"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 234-5678"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Next-of-Kin / Legal Proxy Contact
              <input
                type="text"
                maxLength={160}
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="Name · Relationship · Phone"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPii}
                className="px-4 py-2 text-sm font-medium text-slate-800 border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0"
              >
                {savingPii ? 'Saving...' : 'Save Private Details'}
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center gap-2 mb-3">
              <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900">
                Accredited Transplant Network Centers
              </h3>
            </div>
            {hospitals.length === 0 ? (
              <p className="text-xs text-slate-500">
                No accredited hospital centers published yet. You can still
                submit a waiting registration with center assignment pending.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 text-xs">
                {hospitals.map((h) => (
                  <li key={h.id} className="py-2.5">
                    <div className="font-medium text-slate-900">{h.name}</div>
                    <div className="text-slate-500 mt-0.5">
                      {h.city} · {h.programs.join(', ')}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
