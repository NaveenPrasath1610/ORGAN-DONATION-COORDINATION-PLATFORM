import { ArrowRight, ShieldCheck } from 'lucide-react';

interface LandingPortalProps {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string | null;
}

export function LandingPortal({
  onSignIn,
  signingIn,
  authError,
}: LandingPortalProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#overview"
            className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            Organ Platform
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#overview"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#matching"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Matching Engine
            </a>
            <a
              href="#centers"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Hospital Centers
            </a>
            <a
              href="#donors"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Donation &amp; Waiting
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Signing In...' : 'Sign In with Google'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Hero Split */}
      <main id="overview" className="flex-1">
        <section className="max-w-7xl mx-auto px-6 py-14 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-xs font-medium text-teal-800 tracking-wide mb-3">
                  National Organ Allocation &amp; Clinical Coordination
                </p>
                <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance] mb-5">
                  Precision organ matching and real-time hospital coordination.
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                  Organ Platform connects registered organ donors, waiting list
                  patients, accredited transplant hospitals, and regional
                  coordinators inside one verified workspace. Sign in to submit
                  an organ donation pledge or register for the organ waiting
                  list with real-time ABO/HLA compatibility matching.
                </p>

                {authError && (
                  <div className="mb-6 p-3.5 bg-rose-50 border border-rose-200 rounded-md text-sm text-rose-800">
                    {authError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    {signingIn ? 'Connecting...' : 'Enter Clinical Workspace'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#matching"
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-300 bg-white rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    Inspect Matching Protocol
                  </a>
                </div>
              </div>

              <div className="pt-8 mt-8 border-t border-slate-200 flex items-center gap-3 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                <span>
                  Role-isolated Firestore access · Anonymized clinical codes ·
                  Verified center authorization
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[340px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100 relative">
                <img
                  src="/src/assets/images/hospital_transplant_center_1797505267720.jpg"
                  alt="University Medical Center Organ Transplant Pavilion"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-Column Capability Strip below Hero Split */}
          <div
            id="matching"
            className="mt-14 pt-10 border-t border-slate-200 grid sm:grid-cols-2 lg:grid-cols-4 gap-8"
          >
            <div>
              <p className="text-xs font-mono text-slate-500 mb-1.5">
                01 / Compatibility
              </p>
              <h2 className="text-base font-semibold text-slate-900 mb-1.5">
                ABO &amp; 6-Antigen HLA Scoring
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Ranks waiting recipients by blood compatibility, HLA-A/B/DR
                antigen overlap, and Status 1A / MELD clinical urgency.
              </p>
            </div>
            <div>
              <p className="text-xs font-mono text-slate-500 mb-1.5">
                02 / Viability
              </p>
              <h2 className="text-base font-semibold text-slate-900 mb-1.5">
                Cold Ischemia Window Guard
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Computes Haversine flight or ground transit duration against
                organ-specific preservation limits before allocation.
              </p>
            </div>
            <div id="centers">
              <p className="text-xs font-mono text-slate-500 mb-1.5">
                03 / Security
              </p>
              <h2 className="text-base font-semibold text-slate-900 mb-1.5">
                PII-Isolated Registries
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Donor contact records remain strictly segregated from anonymized
                clinical case codes across hospital teams.
              </p>
            </div>
            <div id="donors">
              <p className="text-xs font-mono text-slate-500 mb-1.5">
                04 / Registration
              </p>
              <h2 className="text-base font-semibold text-slate-900 mb-1.5">
                Donation &amp; Waiting Portal
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Register an organ donation pledge or submit a waiting list
                request directly, with clinical review and real-time dispatch
                channels.
              </p>
            </div>
          </div>

          {/* Clinical Oversight Attribution */}
          <div className="mt-14 pt-10 border-t border-slate-200 grid md:grid-cols-2 gap-8">
            <div className="bg-white border border-slate-200 rounded-lg p-6 flex items-start gap-5">
              <div className="w-16 h-16 rounded-md overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                <img
                  src="/src/assets/images/avatar_coordinator_lead_1797505266860.jpg"
                  alt="Evelyn Clark, RN — Senior Transplant Coordinator"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Evelyn Clark, RN
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 mb-2">
                  Director of Regional Allocation · Organ Platform Command Desk
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  &ldquo;Having real-time HLA scoring paired directly with
                  transport ischemia margins and an immediate surgical channel
                  eliminates phone-tree delays during critical four-hour heart
                  windows.&rdquo;
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-6 flex items-start gap-5">
              <div className="w-16 h-16 rounded-md overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                <img
                  src="/src/assets/images/avatar_surgeon_partner_1797505267844.jpg"
                  alt="David Chen, MD — Cardiothoracic Transplant Surgery"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  David Chen, MD
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 mb-2">
                  Chief of Cardiothoracic Transplantation · Partner Center
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  &ldquo;Receiving centers can audit the exact compatibility
                  breakdown before cross-clamp and confirm OR readiness in the
                  same immutable channel.&rdquo;
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-5">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Organ Platform · Clinical Coordination System</span>
          <span>Authorized Medical Centers &amp; Verified Donors Only</span>
        </div>
      </footer>
    </div>
  );
}
