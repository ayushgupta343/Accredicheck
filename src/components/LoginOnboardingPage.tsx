import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { InstitutionalProfileData } from '../App';

interface LoginOnboardingPageProps {
  currentUser: User | null;
  profileData: InstitutionalProfileData;
  setProfileData: React.Dispatch<React.SetStateAction<InstitutionalProfileData>>;
  onGoogleSignIn: () => Promise<void>;
  onCompleteOnboarding: (data: InstitutionalProfileData) => Promise<void>;
  onSkipToWorkspace: () => void;
}

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi (NCT)',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export default function LoginOnboardingPage({
  currentUser,
  profileData,
  setProfileData,
  onGoogleSignIn,
  onCompleteOnboarding,
  onSkipToWorkspace,
}: LoginOnboardingPageProps) {
  const [authTab, setAuthTab] = useState<'new-user' | 'existing-user'>('new-user');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await onCompleteOnboarding(profileData);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface font-body-md text-on-surface flex flex-col lg:flex-row">
      {/* Left Institutional Branding & Regulatory Trust Panel */}
      <div className="lg:w-5/12 bg-primary text-on-primary p-space-xl flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-20 -bottom-20 w-80 h-80 rounded-full bg-white/5 pointer-events-none"></div>

        {/* Top Brand Mark */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-space-sm">
            <div className="w-10 h-10 rounded-lg bg-secondary flex items-center justify-center text-on-secondary shadow-sm">
              <span className="material-symbols-outlined text-[24px]">verified_user</span>
            </div>
            <div className="flex flex-col">
              <span className="font-headline-sm text-headline-sm font-bold tracking-tight text-on-primary leading-tight">
                AccrediCheck
              </span>
              <span className="font-label-sm text-label-sm text-primary-fixed-dim uppercase tracking-wider">
                NAAC &amp; NBA Compliance AI
              </span>
            </div>
          </div>
          <span className="font-label-sm text-label-sm px-2.5 py-1 rounded bg-primary-container text-tertiary-fixed font-mono">
            Cycle 3 &amp; Tier-I SAR
          </span>
        </div>

        {/* Middle Value Proposition */}
        <div className="my-10">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-primary-container text-primary-fixed font-label-sm text-label-sm uppercase tracking-wider mb-space-md">
            <span className="material-symbols-outlined text-[15px] text-tertiary-fixed">
              account_balance
            </span>
            <span>Higher Education Institutional Portal</span>
          </div>
          <h1 className="font-display-lg text-display-lg font-bold tracking-tight text-on-primary">
            Unified Regulatory &amp; Evidentiary Audit Engine
          </h1>
          <p className="font-body-lg text-body-lg text-primary-fixed-dim mt-4 leading-relaxed">
            Onboard your college or university node to automate NAAC DVV pre-checks, track
            criterion-wise CGPA impact, and counter-sign NBA Course-Program Outcome matrices.
          </p>

          {/* Key Institutional Capabilities */}
          <div className="mt-8 space-y-4 border-t border-primary-container pt-6">
            <div className="flex items-start gap-space-sm">
              <span className="material-symbols-outlined text-tertiary-fixed text-[20px] mt-0.5">
                check_circle
              </span>
              <div>
                <div className="font-label-md text-label-md font-bold text-on-primary">
                  AISHE &amp; Samarth ERP Synchronization
                </div>
                <p className="font-body-sm text-body-sm text-primary-fixed-dim">
                  Maps faculty cadre ratios, PhD notifications, and student enrolment directly to
                  NAAC QnM templates.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-space-sm">
              <span className="material-symbols-outlined text-tertiary-fixed text-[20px] mt-0.5">
                check_circle
              </span>
              <div>
                <div className="font-label-md text-label-md font-bold text-on-primary">
                  Automated EXIF &amp; Digital Signature Verification
                </div>
                <p className="font-body-sm text-body-sm text-primary-fixed-dim">
                  Flags missing GPS coordinates on laboratory photos and unsealed statutory audit
                  annexures before DVV lock.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-space-sm">
              <span className="material-symbols-outlined text-tertiary-fixed text-[20px] mt-0.5">
                check_circle
              </span>
              <div>
                <div className="font-label-md text-label-md font-bold text-on-primary">
                  Role-Based IQAC &amp; Principal Sign-Off
                </div>
                <p className="font-body-sm text-body-sm text-primary-fixed-dim">
                  Dedicated workflows for Principals, IQAC Coordinators, Department HODs, and
                  Student Representatives.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Trust Footer */}
        <div className="pt-4 border-t border-primary-container flex flex-wrap items-center justify-between gap-2 font-label-sm text-label-sm text-primary-fixed-dim">
          <span>Zero-Trust Firestore Evidence Vault</span>
          <span>·</span>
          <span>Compliant with NAAC DVV SOP 2026</span>
        </div>
      </div>

      {/* Right Onboarding & Authentication Form Area */}
      <div className="lg:w-7/12 flex flex-col justify-between p-space-lg sm:p-space-2xl overflow-y-auto">
        {/* Top Utility Strip */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-1 bg-surface-container p-1 rounded">
            <button
              type="button"
              onClick={() => setAuthTab('new-user')}
              className={`px-space-md py-1.5 rounded font-label-md text-label-md transition-colors cursor-pointer ${
                authTab === 'new-user'
                  ? 'bg-primary text-on-primary font-semibold shadow-2xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              New User Registration
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('existing-user')}
              className={`px-space-md py-1.5 rounded font-label-md text-label-md transition-colors cursor-pointer ${
                authTab === 'existing-user'
                  ? 'bg-primary text-on-primary font-semibold shadow-2xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Existing Officer Sign-In
            </button>
          </div>

          <button
            type="button"
            onClick={onSkipToWorkspace}
            className="font-label-md text-label-md text-secondary hover:underline flex items-center gap-1 cursor-pointer font-semibold"
          >
            <span>Return to Compliance Workspace</span>
            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </button>
        </div>

        {/* Center Card Container */}
        <div className="max-w-2xl w-full mx-auto my-auto bg-surface-container-lowest rounded-lg border border-surface-container shadow-sm p-space-lg sm:p-space-xl">
          {authTab === 'new-user' ? (
            <div>
              <div className="mb-space-lg">
                <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-bold">
                  Step 1 of 1 · Institutional Onboarding
                </span>
                <h2 className="font-headline-md text-headline-md font-bold text-on-surface mt-1">
                  Create New Institutional Officer Account
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                  Link your Google account and register your university email, employee/student ID,
                  institute name, and state to access the compliance engine.
                </p>
              </div>

              {/* Step A: Google Identity Verification Banner */}
              <div className="p-space-md rounded bg-surface-container-low border border-surface-container mb-space-lg flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
                <div className="flex items-center gap-space-sm">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      currentUser
                        ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                        : 'bg-primary/10 text-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {currentUser ? 'verified' : 'lock'}
                    </span>
                  </div>
                  <div>
                    <div className="font-label-md text-label-md font-bold text-on-surface">
                      {currentUser
                        ? `Authenticated as ${currentUser.email}`
                        : '1. Authenticate with Google (Firebase Auth)'}
                    </div>
                    <div className="font-body-sm text-body-sm text-on-surface-variant">
                      {currentUser
                        ? 'Your Google session is verified. Complete your institutional fields below.'
                        : 'Required to persist your institutional profile and evidence in Firestore.'}
                    </div>
                  </div>
                </div>

                {!currentUser ? (
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    className="h-9 px-space-md rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">login</span>
                    <span>Connect Google</span>
                  </button>
                ) : (
                  <span className="font-label-sm text-label-sm px-2.5 py-1 rounded bg-tertiary-fixed text-on-tertiary-fixed font-bold shrink-0">
                    Connected
                  </span>
                )}
              </div>

              {/* Step B: New User Institutional Registration Form */}
              <form onSubmit={handleSubmit} className="space-y-space-md">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                  {/* Full Name */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      Full Name (with Salutation) *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      placeholder="e.g., Dr. Kavita Rao"
                      value={profileData.displayName}
                      onChange={(e) =>
                        setProfileData({ ...profileData, displayName: e.target.value })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                    />
                  </div>

                  {/* College / University Email */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      College / University Email *
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={150}
                      placeholder="e.g., officer@university.edu.in"
                      value={profileData.email}
                      onChange={(e) =>
                        setProfileData({ ...profileData, email: e.target.value })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                    />
                  </div>

                  {/* Employee / Student ID */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      Employee ID / Student ID *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={64}
                      placeholder="e.g., EMP-NITK-2026-084"
                      value={profileData.employeeOrStudentId}
                      onChange={(e) =>
                        setProfileData({
                          ...profileData,
                          employeeOrStudentId: e.target.value,
                        })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                    />
                  </div>

                  {/* Institute Name */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      Institute / University Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      placeholder="e.g., National Institute of Technology, Karnataka"
                      value={profileData.instituteName}
                      onChange={(e) =>
                        setProfileData({ ...profileData, instituteName: e.target.value })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                    />
                  </div>

                  {/* State Where Institute is Situated */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      State Where Institute is Situated *
                    </label>
                    <select
                      value={profileData.state}
                      onChange={(e) =>
                        setProfileData({ ...profileData, state: e.target.value })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary cursor-pointer"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* AISHE Code */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      AISHE Registration Code *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={32}
                      placeholder="e.g., C-12894"
                      value={profileData.aisheCode}
                      onChange={(e) =>
                        setProfileData({ ...profileData, aisheCode: e.target.value })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                    />
                  </div>

                  {/* Department */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      Department / Academic Wing *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      placeholder="e.g., Computer Science & Engineering"
                      value={profileData.department}
                      onChange={(e) =>
                        setProfileData({ ...profileData, department: e.target.value })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                    />
                  </div>

                  {/* Institutional Role / Designation */}
                  <div className="flex flex-col gap-1">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      Institutional Role / Designation *
                    </label>
                    <select
                      value={profileData.designation}
                      onChange={(e) =>
                        setProfileData({ ...profileData, designation: e.target.value })
                      }
                      className="h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary cursor-pointer"
                    >
                      <option value="Principal & IQAC Chairperson">
                        Principal &amp; IQAC Chairperson
                      </option>
                      <option value="IQAC Director / Coordinator">
                        IQAC Director / Coordinator
                      </option>
                      <option value="Head of Department (HOD)">Head of Department (HOD)</option>
                      <option value="NBA Criterion Lead / Faculty">
                        NBA Criterion Lead / Faculty
                      </option>
                      <option value="Student Quality Representative">
                        Student Quality Representative
                      </option>
                    </select>
                  </div>
                </div>

                {/* Submit & Action Buttons */}
                <div className="pt-4 border-t border-surface-container flex flex-col sm:flex-row items-center justify-between gap-space-sm">
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    All fields will be visible in your <strong>Profile &amp; Identity</strong> tab.
                  </span>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full sm:w-auto px-space-lg py-2.5 rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-bold shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">how_to_reg</span>
                    <span>
                      {isSubmitting
                        ? 'Registering Profile...'
                        : 'Complete Registration & Enter Portal'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Existing Officer Sign-In View */
            <div className="py-4">
              <div className="mb-space-lg">
                <span className="font-label-sm text-label-sm uppercase tracking-wider text-secondary font-bold">
                  Returning Officer Access
                </span>
                <h2 className="font-headline-md text-headline-md font-bold text-on-surface mt-1">
                  Sign In to AccrediCheck Enterprise
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                  Use your institutional Google account to restore your saved NAAC/NBA audit workspace
                  and profile credentials.
                </p>
              </div>

              <div className="space-y-space-md">
                <button
                  type="button"
                  onClick={async () => {
                    await onGoogleSignIn();
                    onSkipToWorkspace();
                  }}
                  className="w-full py-3 px-space-lg rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-bold shadow-sm flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px]">login</span>
                  <span>Sign in with Institutional Google Account</span>
                </button>

                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-surface-container"></div>
                  <span className="flex-shrink mx-4 font-label-sm text-label-sm text-outline uppercase">
                    Or Quick Role Preview
                  </span>
                  <div className="flex-grow border-t border-surface-container"></div>
                </div>

                <div className="p-space-md rounded bg-surface-container-low border border-surface-container flex items-center justify-between">
                  <div>
                    <div className="font-label-md text-label-md font-semibold text-on-surface">
                      Continue as {profileData.displayName} ({profileData.employeeOrStudentId})
                    </div>
                    <div className="font-body-sm text-body-sm text-on-surface-variant">
                      {profileData.instituteName} · {profileData.state}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onSkipToWorkspace}
                    className="px-space-md py-1.5 rounded bg-surface-container-lowest border border-outline-variant hover:bg-primary hover:text-on-primary text-primary font-label-md text-label-md font-semibold transition-colors cursor-pointer"
                  >
                    Launch Portal
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Help Strip */}
        <div className="mt-6 flex items-center justify-between text-on-surface-variant font-body-sm text-body-sm">
          <span>Need AISHE code lookup assistance? Contact IQAC Nodal Desk.</span>
          <span className="font-mono text-label-sm">v3.4 Enterprise</span>
        </div>
      </div>
    </div>
  );
}
