import { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Activity,
  Bot,
  Building2,
  ClipboardList,
  Compass,
  HeartHandshake,
  HeartPulse,
  LogOut,
  MessageSquare,
  Users,
} from 'lucide-react';
import {
  AllocationMatch,
  AvailableOrgan,
  CoordinationChannel,
  DonorPledge,
  HospitalCenter,
  RecipientCase,
  UserProfile,
} from './types/clinical';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  ensureUserProfile,
  isBootstrappedAdmin,
  loadSampleClinicalRegistry,
} from './lib/clinicalService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPortal } from './components/LandingPortal';
import { MatchingConsole } from './components/MatchingConsole';
import { MatchFinder } from './components/MatchFinder';
import { RegistryViews } from './components/RegistryViews';
import { DonorPortal } from './components/DonorPortal';
import { SecureChannels } from './components/SecureChannels';
import { CoordinationBot } from './components/CoordinationBot';

type WorkspaceTab =
  | 'matching'
  | 'finder'
  | 'organs'
  | 'recipients'
  | 'channels'
  | 'hospitals'
  | 'team'
  | 'donor_portal'
  | 'bot';

function MeridianWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('matching');
  const [activeChannelId, setActiveChannelId] = useState<string>('');
  const [botDrawerOpen, setBotDrawerOpen] = useState(false);

  // Live Firestore collections
  const [hospitals, setHospitals] = useState<HospitalCenter[]>([]);
  const [organs, setOrgans] = useState<AvailableOrgan[]>([]);
  const [recipients, setRecipients] = useState<RecipientCase[]>([]);
  const [matches, setMatches] = useState<AllocationMatch[]>([]);
  const [channels, setChannels] = useState<CoordinationChannel[]>([]);
  const [donorPledges, setDonorPledges] = useState<DonorPledge[]>([]);
  const [myWaitingCases, setMyWaitingCases] = useState<RecipientCase[]>([]);
  const [usersDirectory, setUsersDirectory] = useState<UserProfile[]>([]);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const prof = await ensureUserProfile(firebaseUser);
          setProfile(prof);
          const isClinical =
            isBootstrappedAdmin(firebaseUser) ||
            ((prof.role === 'coordinator' || prof.role === 'hospital') &&
              prof.verified);
          setActiveTab(isClinical ? 'matching' : 'donor_portal');
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Unable to load profile.'
          );
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Subscribe to profile live updates via single-doc get
  useEffect(() => {
    if (!authReady || !user) return;
    const path = `users/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
    return unsub;
  }, [authReady, user?.uid]);

  const isClinicalTeam = Boolean(
    user &&
      profile &&
      (isBootstrappedAdmin(user) ||
        ((profile.role === 'coordinator' || profile.role === 'hospital') &&
          profile.verified))
  );

  const isCoordinator = Boolean(
    user &&
      profile &&
      (isBootstrappedAdmin(user) ||
        (profile.role === 'coordinator' && profile.verified))
  );

  // Accredited hospitals (readable by any signed-in user)
  useEffect(() => {
    if (!authReady || !user) return;
    const q = query(collection(db, 'hospitals'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setHospitals(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<HospitalCenter, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'hospitals')
    );
    return unsub;
  }, [authReady, user?.uid]);

  // Donor's own pledge (scoped by ownerUid)
  useEffect(() => {
    if (!authReady || !user) return;
    const q = isClinicalTeam
      ? query(collection(db, 'donorPledges'), limit(50))
      : query(
          collection(db, 'donorPledges'),
          where('ownerUid', '==', user.uid),
          limit(10)
        );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setDonorPledges(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonorPledge, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'donorPledges')
    );
    return unsub;
  }, [authReady, user?.uid, isClinicalTeam]);

  // Signed-in user's own organ waiting cases (when not clinical team)
  useEffect(() => {
    if (!authReady || !user || isClinicalTeam) {
      setMyWaitingCases([]);
      return;
    }
    const q = query(
      collection(db, 'recipients'),
      where('registeredByUid', '==', user.uid),
      limit(10)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RecipientCase, 'id'>),
        }));
        setMyWaitingCases(
          list.sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
          )
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'recipients')
    );
    return unsub;
  }, [authReady, user?.uid, isClinicalTeam]);

  // Clinical team collections (organs, recipients, matches, channels)
  useEffect(() => {
    if (!authReady || !user || !isClinicalTeam) {
      setOrgans([]);
      setRecipients([]);
      setMatches([]);
      setChannels([]);
      return;
    }

    const unsubOrgans = onSnapshot(
      query(collection(db, 'donorOrgans'), limit(50)),
      (snap) => {
        setOrgans(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AvailableOrgan, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'donorOrgans')
    );

    const unsubRecipients = onSnapshot(
      query(collection(db, 'recipients'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RecipientCase, 'id'>),
        }));
        setRecipients(list.sort((a, b) => b.urgencyScore - a.urgencyScore));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'recipients')
    );

    const unsubMatches = onSnapshot(
      query(collection(db, 'matches'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setMatches(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AllocationMatch, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'matches')
    );

    const unsubChannels = onSnapshot(
      query(collection(db, 'channels'), orderBy('updatedAt', 'desc'), limit(50)),
      (snap) => {
        setChannels(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CoordinationChannel, 'id'>),
          }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'channels')
    );

    return () => {
      unsubOrgans();
      unsubRecipients();
      unsubMatches();
      unsubChannels();
    };
  }, [authReady, user?.uid, isClinicalTeam]);

  // Coordinator user directory
  useEffect(() => {
    if (!authReady || !user || !isCoordinator) {
      setUsersDirectory([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'users'), limit(50)),
      (snap) => {
        setUsersDirectory(snap.docs.map((d) => d.data() as UserProfile));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users')
    );
    return unsub;
  }, [authReady, user?.uid, isCoordinator]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'Google sign-in failed.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSeedRegistry = async () => {
    if (!user || !profile) return;
    setSeeding(true);
    try {
      await loadSampleClinicalRegistry(user, profile);
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">
          Verifying clinical session...
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <LandingPortal
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  const myDonorPledge =
    donorPledges.find((d) => d.ownerUid === user.uid) || null;
  const userWaitingCases = isClinicalTeam
    ? recipients
        .filter((r) => r.registeredByUid === user.uid)
        .sort(
          (a, b) =>
            (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        )
    : myWaitingCases;

  const navItems: {
    id: WorkspaceTab;
    label: string;
    icon: typeof Activity;
    show: boolean;
  }[] = [
    {
      id: 'matching',
      label: 'Matching Engine',
      icon: Activity,
      show: isClinicalTeam,
    },
    {
      id: 'finder',
      label: 'Match Finder',
      icon: Compass,
      show: isClinicalTeam,
    },
    {
      id: 'organs',
      label: 'Procurement Organs',
      icon: HeartPulse,
      show: isClinicalTeam,
    },
    {
      id: 'recipients',
      label: 'Recipient Waitlist',
      icon: ClipboardList,
      show: isClinicalTeam,
    },
    {
      id: 'channels',
      label: 'Secure Channels',
      icon: MessageSquare,
      show: isClinicalTeam,
    },
    {
      id: 'hospitals',
      label: 'Hospital Centers',
      icon: Building2,
      show: isClinicalTeam,
    },
    {
      id: 'team',
      label: 'Clearances & Access',
      icon: Users,
      show: isClinicalTeam,
    },
    {
      id: 'donor_portal',
      label: 'Donation & Waiting',
      icon: HeartHandshake,
      show: true,
    },
    {
      id: 'bot',
      label: 'Coordination Bot',
      icon: Bot,
      show: true,
    },
  ];

  const activeNavLabel =
    navItems.find((n) => n.id === activeTab)?.label || 'Workspace';

  const availableOrganCount = organs.filter((o) => o.status === 'available').length;
  const waitingRecipientCount = recipients.filter((r) => r.status === 'waiting').length;
  const activeMatchCount = matches.filter(
    (m) => m.status !== 'completed' && m.status !== 'declined'
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Workspace Sidebar (248px) */}
      <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-slate-200">
          <div className="text-base font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
            Organ Platform
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            {profile.hospitalName || 'Registered Donor Account'}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-x-auto flex lg:flex-col gap-1 lg:gap-0">
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 lg:w-full text-left ${
                    isActive
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {profile.displayName}
            </div>
            <div className="text-xs text-slate-500 truncate">
              {isBootstrappedAdmin(user)
                ? 'Lead Coordinator'
                : `${profile.role} · ${profile.verified ? 'Verified' : 'Standard'}`}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Sign Out"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Workspace Top Bar with Contextual Breadcrumb & Primary Action */}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-slate-500 flex items-center gap-2">
            <span>Organ Platform</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900">{activeNavLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isCoordinator && organs.length === 0 && (
              <button
                type="button"
                onClick={handleSeedRegistry}
                disabled={seeding}
                className="px-3.5 py-1.5 text-xs font-medium text-teal-800 border border-teal-300 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {seeding ? 'Loading Sample Data...' : 'Load Sample Clinical Registry'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setBotDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 bg-white hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Bot className="w-3.5 h-3.5 text-teal-700" />
              Coordination Bot
            </button>
            {isClinicalTeam && (
              <button
                type="button"
                onClick={() => setActiveTab('channels')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Open Dispatch Desk ({channels.length})
              </button>
            )}
          </div>
        </header>

        {/* Summary KPI Strip for Clinical Team */}
        {isClinicalTeam && activeTab !== 'donor_portal' && (
          <div className="bg-white border-b border-slate-200 px-6 py-3 grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <div className="text-xs text-slate-500">Available Organs</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {availableOrganCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Waiting Recipients</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {waitingRecipientCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Active Allocations</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-teal-800">
                {activeMatchCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Authorized Centers</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {hospitals.length}
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'matching' && isClinicalTeam && (
            <MatchingConsole
              user={user}
              profile={profile}
              organs={organs}
              recipients={recipients}
              matches={matches}
              onOpenChannel={(channelId) => {
                setActiveChannelId(channelId);
                setActiveTab('channels');
              }}
              onRequestSeed={handleSeedRegistry}
              seeding={seeding}
            />
          )}

          {activeTab === 'finder' && isClinicalTeam && (
            <MatchFinder
              user={user}
              profile={profile}
              organs={organs}
              recipients={recipients}
              donorPledges={donorPledges}
              hospitals={hospitals}
              onOpenChannel={(channelId) => {
                setActiveChannelId(channelId);
                setActiveTab('channels');
              }}
              onRequestSeed={handleSeedRegistry}
              seeding={seeding}
            />
          )}

          {(activeTab === 'organs' ||
            activeTab === 'recipients' ||
            activeTab === 'hospitals' ||
            activeTab === 'team') &&
            isClinicalTeam && (
              <RegistryViews
                mode={activeTab}
                user={user}
                profile={profile}
                hospitals={hospitals}
                organs={organs}
                recipients={recipients}
                donorPledges={donorPledges}
                usersDirectory={usersDirectory}
              />
            )}

          {activeTab === 'channels' && isClinicalTeam && (
            <SecureChannels
              user={user}
              profile={profile}
              channels={channels}
              activeChannelId={activeChannelId}
              onSelectChannel={setActiveChannelId}
            />
          )}

          {activeTab === 'donor_portal' && (
            <DonorPortal
              user={user}
              existingPledge={myDonorPledge}
              myWaitingCases={userWaitingCases}
              hospitals={hospitals}
            />
          )}

          {activeTab === 'bot' && (
            <CoordinationBot
              profile={profile}
              organs={organs}
              recipients={recipients}
              matches={matches}
              hospitals={hospitals}
            />
          )}
        </main>
      </div>

      {botDrawerOpen && (
        <div className="fixed inset-y-0 right-0 w-full max-w-md z-40 border-l border-slate-200 bg-white shadow-xl">
          <CoordinationBot
            profile={profile}
            organs={organs}
            recipients={recipients}
            matches={matches}
            hospitals={hospitals}
            compactDrawer
            onCloseDrawer={() => setBotDrawerOpen(false)}
          />
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MeridianWorkspace />
    </ErrorBoundary>
  );
}
