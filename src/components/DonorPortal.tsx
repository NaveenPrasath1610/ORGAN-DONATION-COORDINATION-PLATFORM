import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { Building2, CheckCircle2, HeartHandshake, Lock } from 'lucide-react';
import {
  BLOOD_TYPES,
  BloodType,
  DonorPledge,
  HLA_PRESET_MARKERS,
  HospitalCenter,
  ORGAN_TYPES,
  OrganType,
  UserPrivatePII,
} from '../types/clinical';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { saveDonorPledge, updateUserPrivateDetails } from '../lib/clinicalService';

interface DonorPortalProps {
  user: User;
  existingPledge: DonorPledge | null;
  hospitals: HospitalCenter[];
}

export function DonorPortal({
  user,
  existingPledge,
  hospitals,
}: DonorPortalProps) {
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
  const [region, setRegion] = useState<string>(existingPledge?.region || 'Northeast');
  const [consentStatus, setConsentStatus] = useState<
    'active' | 'pending_review' | 'suspended'
  >(existingPledge?.consentStatus || 'active');

  // Private isolated PII state
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [savingPledge, setSavingPledge] = useState(false);
  const [savingPii, setSavingPii] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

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

  const toggleHla = (marker: string) => {
    if (hlaMarkers.includes(marker)) {
      if (hlaMarkers.length > 1) {
        setHlaMarkers(hlaMarkers.filter((m) => m !== marker));
      }
    } else if (hlaMarkers.length < 6) {
      setHlaMarkers([...hlaMarkers, marker]);
    }
  };

  const handleSavePledge = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPledge(true);
    setFeedback(null);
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
      setFeedback('Donor registry pledge saved with anonymized clinical code.');
    } finally {
      setSavingPledge(false);
    }
  };

  const handleSavePrivate = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPii(true);
    setFeedback(null);
    try {
      await updateUserPrivateDetails(user.uid, {
        phone,
        emergencyContact,
        city,
      });
      setFeedback('Private next-of-kin contact details updated securely.');
    } finally {
      setSavingPii(false);
    }
  };

  return (
    <div className="space-y-8">
      {feedback && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-md flex items-center justify-between text-sm text-teal-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-teal-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Donor Verification Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <HeartHandshake className="w-6 h-6 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {existingPledge
                ? `Registered Donor Record · ${existingPledge.donorCode}`
                : 'Complete Your Organ Donor Registry Pledge'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {existingPledge
                ? `Consent: ${existingPledge.consentStatus.toUpperCase()} · Clinical Clearance: ${existingPledge.medicalClearance.toUpperCase()}`
                : 'Your clinical HLA/ABO profile is stored under an anonymized donor code, separate from your private contact details.'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Anonymized Clinical Pledge Form */}
        <form
          onSubmit={handleSavePledge}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div className="border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Clinical Pledge Profile (Anonymized)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Visible to authorized transplant teams solely by donor code.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Blood Type (ABO/Rh)
              <select
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value as BloodType)}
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
              Donor Age (18-85)
              <input
                type="number"
                min={18}
                max={85}
                value={age}
                onChange={(e) => setAge(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Consent Status
              <select
                value={consentStatus}
                onChange={(e) =>
                  setConsentStatus(
                    e.target.value as 'active' | 'pending_review' | 'suspended'
                  )
                }
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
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
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Region
              <input
                type="text"
                required
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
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
              Known HLA Tissue Typing Markers (up to 6)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {HLA_PRESET_MARKERS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleHla(m)}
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
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-md"
            >
              {savingPledge
                ? 'Saving Pledge...'
                : existingPledge
                ? 'Update Donor Pledge'
                : 'Register Donor Pledge'}
            </button>
          </div>
        </form>

        {/* Private Isolated PII Form + Accredited Centers */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleSavePrivate}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Lock className="w-4 h-4 text-slate-700" />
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
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 234-5678"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Next-of-Kin / Legal Proxy Contact
              <input
                type="text"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="Name · Relationship · Phone"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPii}
                className="px-4 py-2 text-sm font-medium text-slate-800 border border-slate-300 bg-white hover:bg-slate-50 rounded-md"
              >
                {savingPii ? 'Saving...' : 'Save Private Details'}
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center gap-2 mb-3">
              <Building2 className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Accredited Transplant Network Centers
              </h3>
            </div>
            {hospitals.length === 0 ? (
              <p className="text-xs text-slate-500">
                No accredited hospital centers published yet.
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
