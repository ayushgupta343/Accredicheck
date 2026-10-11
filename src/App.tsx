import React, { useState, useEffect, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  INITIAL_DISCREPANCIES,
  INITIAL_VERIFICATION_QUEUE,
  SUBMISSIONS_RECORDS,
  DiscrepancyItem,
  FrameworkType,
  PriorityLevel,
  VerificationQueueItem,
} from './data/mockData';
import LoginOnboardingPage from './components/LoginOnboardingPage';

type ScreenPath =
  | 'login-onboarding'
  | 'dashboard'
  | 'college-overview'
  | 'submissions-my-records'
  | 'verification-queue'
  | 'gaps-and-requirements'
  | 'accreditation-pathways'
  | 'reports-and-export'
  | 'institutional-profile'
  | 'platform-settings'
  | 'compliance-help-desk';

export interface InstitutionalProfileData {
  displayName: string;
  email: string;
  employeeOrStudentId: string;
  instituteName: string;
  state: string;
  aisheCode: string;
  department: string;
  designation: string;
}

export interface ChatThreadMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed: string;
  createdAt?: unknown;
}

export default function App() {
  // Navigation state - defaults to 'login-onboarding' so new users immediately see the login/registration screen
  const [activeScreen, setActiveScreen] = useState<ScreenPath>('login-onboarding');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [selectedRole, setSelectedRole] = useState<string>('Principal - Dr. Kavita Rao');

  // Firebase Auth & Profile state
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [profileData, setProfileData] = useState<InstitutionalProfileData>({
    displayName: 'Dr. Kavita Rao',
    email: 'ayush.gupta@klh.edu.in',
    employeeOrStudentId: 'EMP-NITK-2026-084',
    instituteName: 'National Institute of Technology, Karnataka',
    state: 'Karnataka',
    aisheCode: 'C-12894',
    department: 'Computer Science & Engineering',
    designation: 'Principal & IQAC Chairperson',
  });

  // Gaps & Requirements state
  const [framework, setFramework] = useState<FrameworkType>('naac');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | PriorityLevel>('ALL');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [discrepancies, setDiscrepancies] = useState<DiscrepancyItem[]>(INITIAL_DISCREPANCIES);

  // Slide-over Evidence Drawer & Document Preview Modal state
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [selectedItem, setSelectedItem] = useState<DiscrepancyItem | null>(null);
  const [justificationText, setJustificationText] = useState<string>('');
  const [uploadedFile, setUploadedFile] = useState<string | null>(null);
  const [uploadedFileUrl, setUploadedFileUrl] = useState<string | null>(null);
  const [uploadedFileSize, setUploadedFileSize] = useState<string>('1.8 MB');
  const [uploadedFileType, setUploadedFileType] = useState<'pdf' | 'zip'>('pdf');
  const [docPreviewModalOpen, setDocPreviewModalOpen] = useState<boolean>(false);

  // Modals & Popovers
  const [velocityModalOpen, setVelocityModalOpen] = useState<boolean>(false);
  const [notifyModalOpen, setNotifyModalOpen] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);

  // Multi-turn Gemini Compliance Chatbot state
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [chatModelMode, setChatModelMode] = useState<'fast' | 'general' | 'complex'>('general');
  const [chatPersona, setChatPersona] = useState<string>('NAAC DVV & NBA SAR Auditor');
  const [chatInput, setChatInput] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<ChatThreadMessage[]>([
    {
      id: 'welcome-msg',
      role: 'model',
      text: 'Welcome to the AccrediCheck AI Compliance Assistant. Ask me to audit Criterion 2.4.2 faculty ratios, draft an IQAC justification note for DVV, or verify NBA CO-PO attainment thresholds.',
      modelUsed: 'gemini-3.8-flash',
    },
  ]);

  // Verification Queue state
  const [verificationQueue, setVerificationQueue] = useState<VerificationQueueItem[]>(
    INITIAL_VERIFICATION_QUEUE
  );

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const drawerFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
    if (toastTimeoutRef.current) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    toastTimeoutRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Scroll chat to bottom when new message arrives
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen, chatLoading]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthReady(true);

      if (user) {
        const userDocPath = `users/${user.uid}`;
        try {
          const snap = await getDoc(doc(db, 'users', user.uid));
          if (snap.exists()) {
            const data = snap.data();
            setProfileData({
              displayName: String(data.displayName || user.displayName || 'Dr. Kavita Rao'),
              email: String(data.email || user.email || 'ayush.gupta@klh.edu.in'),
              employeeOrStudentId: String(data.employeeOrStudentId || 'EMP-NITK-2026-084'),
              instituteName: String(
                data.instituteName || 'National Institute of Technology, Karnataka'
              ),
              state: String(data.state || 'Karnataka'),
              aisheCode: String(data.aisheCode || 'C-12894'),
              department: String(data.department || 'Computer Science & Engineering'),
              designation: String(data.designation || 'Principal & IQAC Chairperson'),
            });
          } else {
            // Bootstrap initial user profile document in Firestore
            const initialProfile = {
              uid: user.uid,
              displayName: (user.displayName || 'Dr. Kavita Rao').slice(0, 100),
              email: (user.email || 'ayush.gupta@klh.edu.in').slice(0, 150),
              employeeOrStudentId: 'EMP-NITK-2026-084',
              instituteName: 'National Institute of Technology, Karnataka',
              state: 'Karnataka',
              aisheCode: 'C-12894',
              department: 'Computer Science & Engineering',
              designation: 'Principal & IQAC Chairperson',
              updatedAt: serverTimestamp(),
            };
            await setDoc(doc(db, 'users', user.uid), initialProfile);
            setProfileData({
              displayName: initialProfile.displayName,
              email: initialProfile.email,
              employeeOrStudentId: initialProfile.employeeOrStudentId,
              instituteName: initialProfile.instituteName,
              state: initialProfile.state,
              aisheCode: initialProfile.aisheCode,
              department: initialProfile.department,
              designation: initialProfile.designation,
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, userDocPath);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  // Listen to user's Firestore submissions & chat history when authenticated
  useEffect(() => {
    if (!authReady || !currentUser) return;

    const submissionsPath = `users/${currentUser.uid}/submissions`;
    const unsubSubmissions = onSnapshot(
      collection(db, 'users', currentUser.uid, 'submissions'),
      (snapshot) => {
        const subMap = new Map<
          string,
          { uploadedFileName: string; justificationNote: string; status: 'open' | 'pending_review' | 'resolved' }
        >();
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          if (d.discrepancyId) {
            subMap.set(String(d.discrepancyId), {
              uploadedFileName: String(d.uploadedFileName || ''),
              justificationNote: String(d.justificationNote || ''),
              status: (d.status as 'open' | 'pending_review' | 'resolved') || 'pending_review',
            });
          }
        });

        if (subMap.size > 0) {
          setDiscrepancies((prev) =>
            prev.map((item) => {
              const saved = subMap.get(item.id);
              if (!saved) return item;
              return {
                ...item,
                status: saved.status,
                uploadedFileName: saved.uploadedFileName,
                justificationNote: saved.justificationNote,
                findingNote:
                  saved.status === 'pending_review'
                    ? 'Replacement evidence uploaded; queued for IQAC sign-off'
                    : item.findingNote,
                findingStyle: saved.status === 'pending_review' ? 'tertiary' : item.findingStyle,
              };
            })
          );
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, submissionsPath);
      }
    );

    const chatPath = `users/${currentUser.uid}/chatMessages`;
    const chatQ = query(
      collection(db, 'users', currentUser.uid, 'chatMessages'),
      orderBy('createdAt', 'asc')
    );
    const unsubChat = onSnapshot(
      chatQ,
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: ChatThreadMessage[] = [];
          snapshot.forEach((docSnap) => {
            const d = docSnap.data();
            loaded.push({
              id: docSnap.id,
              role: d.role === 'model' ? 'model' : 'user',
              text: String(d.text || ''),
              modelUsed: String(d.modelUsed || 'gemini-3.8-flash'),
              createdAt: d.createdAt,
            });
          });
          setChatMessages(loaded);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, chatPath);
      }
    );

    return () => {
      unsubSubmissions();
      unsubChat();
    };
  }, [authReady, currentUser]);

  // Google Sign-In Handler
  const handleGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google — syncing institutional Firestore records.');
    } catch (err) {
      showToast(
        err instanceof Error ? `Sign-in notice: ${err.message}` : 'Google Sign-In cancelled.'
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      showToast('Signed out of Firebase session.');
    } catch (err) {
      console.error(err);
    }
  };

  // Save Institutional Profile to Firestore
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      const sanitized: InstitutionalProfileData = {
        displayName: profileData.displayName.trim().slice(0, 100) || 'Dr. Kavita Rao',
        email: profileData.email.trim().slice(0, 150) || 'ayush.gupta@klh.edu.in',
        employeeOrStudentId:
          profileData.employeeOrStudentId.trim().slice(0, 64) || 'EMP-NITK-2026-084',
        instituteName:
          profileData.instituteName.trim().slice(0, 200) ||
          'National Institute of Technology, Karnataka',
        state: profileData.state.trim().slice(0, 100) || 'Karnataka',
        aisheCode: profileData.aisheCode.trim().slice(0, 32) || 'C-12894',
        department:
          profileData.department.trim().slice(0, 120) || 'Computer Science & Engineering',
        designation:
          profileData.designation.trim().slice(0, 100) || 'Principal & IQAC Chairperson',
      };
      setProfileData(sanitized);

      if (currentUser) {
        const userDocPath = `users/${currentUser.uid}`;
        try {
          await setDoc(doc(db, 'users', currentUser.uid), {
            uid: currentUser.uid,
            ...sanitized,
            updatedAt: serverTimestamp(),
          });
          showToast('Institutional profile saved to Firestore.');
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, userDocPath);
        }
      } else {
        showToast('Profile updated locally. Sign in with Google to persist across devices.');
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Filtered rows for Gaps & Requirements
  const frameworkItems = discrepancies.filter((item) => item.framework === framework);
  const filteredItems = frameworkItems.filter((item) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      item.area.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q) ||
      item.department.toLowerCase().includes(q) ||
      item.leadName.toLowerCase().includes(q);
    const matchesPriority = priorityFilter === 'ALL' || item.priority === priorityFilter;
    return matchesSearch && matchesPriority;
  });

  const itemsPerPage = 5;
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedItems = filteredItems.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  );

  // Priority counts within visible page
  const highCount = paginatedItems.filter((i) => i.priority === 'High').length;
  const mediumCount = paginatedItems.filter((i) => i.priority === 'Medium').length;
  const lowCount = paginatedItems.filter((i) => i.priority === 'Low').length;

  const handleSwitchFramework = (fw: FrameworkType) => {
    setFramework(fw);
    setCurrentPage(1);
    if (fw === 'naac') {
      showToast('Switched view to NAAC Cycle 3 Deficiencies (12 items)');
    } else {
      showToast('Switched view to NBA Tier-I SAR Deficiencies (18 items)');
    }
  };

  const openEvidenceDrawer = (item: DiscrepancyItem) => {
    setSelectedItem(item);
    setJustificationText(item.justificationNote || '');
    setUploadedFile(item.uploadedFileName || null);
    setUploadedFileUrl(null);
    setUploadedFileType(
      item.uploadedFileName?.toLowerCase().endsWith('.zip') ? 'zip' : 'pdf'
    );
    setDrawerOpen(true);
  };

  const closeEvidenceDrawer = () => {
    setDrawerOpen(false);
  };

  const resolveRequirement = async () => {
    if (selectedItem) {
      const finalFileName = (
        uploadedFile || `NITK_${selectedItem.code.replace(/\s+/g, '_')}_Signed_DVV.pdf`
      ).slice(0, 255);
      const finalNote = justificationText.trim().slice(0, 2000);

      setDiscrepancies((prev) =>
        prev.map((d) =>
          d.id === selectedItem.id
            ? {
                ...d,
                status: 'pending_review',
                uploadedFileName: finalFileName,
                justificationNote: finalNote,
                findingNote: 'Replacement evidence uploaded; queued for IQAC sign-off',
                findingStyle: 'tertiary',
              }
            : d
        )
      );

      if (currentUser) {
        const subDocPath = `users/${currentUser.uid}/submissions/${selectedItem.id}`;
        try {
          await setDoc(doc(db, 'users', currentUser.uid, 'submissions', selectedItem.id), {
            discrepancyId: selectedItem.id,
            userId: currentUser.uid,
            criteriaCode: selectedItem.code.slice(0, 32),
            uploadedFileName: finalFileName,
            justificationNote: finalNote,
            status: 'pending_review',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, subDocPath);
        }
      }
    }
    closeEvidenceDrawer();
    showToast('Evidence package queued for Dean Verification.');
  };

  const handleExportGapAudit = () => {
    showToast('Exporting comprehensive Gap Analysis Report (PDF/Excel)...');
    const csvRows = [
      [
        'Requirement Area',
        'Criteria Code',
        'Missing Documents',
        'Audit Finding',
        'Assigned Lead',
        'Department',
        'Priority',
        'Status',
      ],
      ...filteredItems.map((i) => [
        `"${i.area}"`,
        i.code,
        `${i.docCount} ${i.docUnit}`,
        `"${i.findingNote}"`,
        `"${i.leadName}"`,
        `"${i.department}"`,
        i.priority,
        i.status,
      ]),
    ]
      .map((r) => r.join(','))
      .join('\n');

    const blob = new Blob([csvRows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `AccrediCheck_${framework.toUpperCase()}_Gap_Audit_2026.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleBatchUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      showToast(
        `Uploaded "${files[0].name}" — AI mapped ${files.length} archive(s) to DVV criteria tags.`
      );
      e.target.value = '';
    }
  };

  const handleDrawerFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const file = files[0];
      setUploadedFile(file.name);
      const sizeInMB = (file.size / (1024 * 1024)).toFixed(2);
      setUploadedFileSize(`${sizeInMB === '0.00' ? '0.45' : sizeInMB} MB`);
      const isZip = file.name.toLowerCase().endsWith('.zip');
      setUploadedFileType(isZip ? 'zip' : 'pdf');

      if (uploadedFileUrl) {
        URL.revokeObjectURL(uploadedFileUrl);
      }
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        setUploadedFileUrl(URL.createObjectURL(file));
      } else {
        setUploadedFileUrl(null);
      }
      showToast(`Attached "${file.name}" for Criterion ${selectedItem?.code}`);
    }
  };

  const handleAttachSampleEvidence = () => {
    const sampleName = `NITK_${selectedItem?.code.replace(/\s+/g, '_') || '2_4_2'}_Signed_DVV_Annexure.pdf`;
    setUploadedFile(sampleName);
    setUploadedFileSize('2.48 MB');
    setUploadedFileType('pdf');
    setUploadedFileUrl(null);
    showToast(`Attached sample signed DVV PDF "${sampleName}"`);
  };

  // Multi-turn Gemini Chat Send Handler
  const handleSendChatMessage = async (customPrompt?: string) => {
    const textToSend = (customPrompt ?? chatInput).trim();
    if (!textToSend || chatLoading) return;

    const userMsg: ChatThreadMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: textToSend.slice(0, 8000),
      modelUsed:
        chatModelMode === 'fast'
          ? 'gemini-3.1-flash-lite'
          : chatModelMode === 'complex'
          ? 'gemini-3.1-pro-preview'
          : 'gemini-3.8-flash',
    };

    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    if (!customPrompt) setChatInput('');
    setChatLoading(true);

    if (currentUser) {
      const chatPath = `users/${currentUser.uid}/chatMessages`;
      try {
        await addDoc(collection(db, 'users', currentUser.uid, 'chatMessages'), {
          userId: currentUser.uid,
          role: 'user',
          text: userMsg.text,
          modelUsed: userMsg.modelUsed,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, chatPath);
      }
    }

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          modelMode: chatModelMode,
          personaRole: chatPersona,
          userProfileContext: profileData,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate compliance response.');
      }

      const botMsg: ChatThreadMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: String(data.reply || '').slice(0, 8000),
        modelUsed: String(data.modelUsed || 'gemini-3.8-flash'),
      };

      setChatMessages((prev) => [...prev, botMsg]);

      if (currentUser) {
        const chatPath = `users/${currentUser.uid}/chatMessages`;
        try {
          await addDoc(collection(db, 'users', currentUser.uid, 'chatMessages'), {
            userId: currentUser.uid,
            role: 'model',
            text: botMsg.text,
            modelUsed: botMsg.modelUsed,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, chatPath);
        }
      }
    } catch (err) {
      const errText =
        err instanceof Error
          ? err.message
          : 'Unable to reach the Gemini Compliance Assistant right now.';
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text: `Compliance Assistant Notice: ${errText}`,
          modelUsed: 'system',
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const pendingQueueCount = verificationQueue.filter((q) => q.status === 'Pending').length;

  const handleCompleteOnboarding = async (newData: InstitutionalProfileData) => {
    const sanitized: InstitutionalProfileData = {
      displayName: newData.displayName.trim().slice(0, 100) || 'Dr. Kavita Rao',
      email: newData.email.trim().slice(0, 150) || 'ayush.gupta@klh.edu.in',
      employeeOrStudentId:
        newData.employeeOrStudentId.trim().slice(0, 64) || 'EMP-NITK-2026-084',
      instituteName:
        newData.instituteName.trim().slice(0, 200) ||
        'National Institute of Technology, Karnataka',
      state: newData.state.trim().slice(0, 100) || 'Karnataka',
      aisheCode: newData.aisheCode.trim().slice(0, 32) || 'C-12894',
      department:
        newData.department.trim().slice(0, 120) || 'Computer Science & Engineering',
      designation:
        newData.designation.trim().slice(0, 100) || 'Principal & IQAC Chairperson',
    };

    setProfileData(sanitized);

    if (currentUser) {
      const userDocPath = `users/${currentUser.uid}`;
      try {
        await setDoc(doc(db, 'users', currentUser.uid), {
          uid: currentUser.uid,
          ...sanitized,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, userDocPath);
      }
    }

    setActiveScreen('gaps-and-requirements');
    showToast(`Welcome ${sanitized.displayName} — Institutional profile registered.`);
  };

  if (activeScreen === 'login-onboarding') {
    return (
      <>
        <LoginOnboardingPage
          currentUser={currentUser}
          profileData={profileData}
          setProfileData={setProfileData}
          onGoogleSignIn={handleGoogleSignIn}
          onCompleteOnboarding={handleCompleteOnboarding}
          onSkipToWorkspace={() => setActiveScreen('gaps-and-requirements')}
        />
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-surface-container-highest text-on-surface shadow-xl rounded px-space-md py-3 flex items-center gap-space-sm transition-all border border-outline-variant">
            <span className="material-symbols-outlined text-tertiary">check_circle</span>
            <span className="font-body-sm text-body-sm font-semibold">{toastMessage}</span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="bg-background font-body-md text-on-surface min-h-screen">
      {/* Hidden File Inputs for Real Upload Interaction */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,.pdf"
        multiple
        className="hidden"
        onChange={handleBatchUploadChange}
      />
      <input
        ref={drawerFileInputRef}
        type="file"
        accept=".pdf,.zip"
        className="hidden"
        onChange={handleDrawerFileChange}
      />

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed left-0 top-0 h-full w-64 bg-primary text-on-primary z-50 flex flex-col justify-between shadow-[0_1px_8px_rgba(0,0,0,0.04)] transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-64'
        }`}
      >
        <div className="flex flex-col">
          {/* Brand Header */}
          <div className="h-16 px-space-lg flex items-center justify-between border-b border-primary-container">
            <div
              className="flex items-center gap-space-sm cursor-pointer"
              onClick={() => setActiveScreen('gaps-and-requirements')}
            >
              <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center text-on-secondary">
                <span className="material-symbols-outlined text-[20px]">verified_user</span>
              </div>
              <div className="flex flex-col">
                <span className="font-title-md text-title-md font-bold tracking-tight text-on-primary leading-tight">
                  AccrediCheck
                </span>
                <span className="font-label-sm text-label-sm text-primary-fixed-dim uppercase tracking-wider">
                  NAAC &amp; NBA AI
                </span>
              </div>
            </div>
          </div>

          {/* Pathway Pill Banner */}
          <div className="px-space-md py-space-sm">
            <div
              onClick={() => setActiveScreen('accreditation-pathways')}
              className="bg-primary-container/60 hover:bg-primary-container rounded-lg p-space-sm flex items-center justify-between cursor-pointer transition-colors"
            >
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-fixed-dim">
                Pathway
              </span>
              <span className="font-label-sm text-label-sm bg-secondary px-space-xs py-0.5 rounded text-on-secondary font-semibold">
                {framework === 'naac' ? 'NAAC Cycle 3' : 'NBA Tier-I SAR'}
              </span>
            </div>
          </div>

          {/* Primary Navigation Links */}
          <nav className="flex flex-col gap-1 px-space-md mt-space-xs">
            <button
              onClick={() => setActiveScreen('dashboard')}
              className={`w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'dashboard'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">grid_view</span>
              <span>Dashboard</span>
            </button>

            <button
              onClick={() => setActiveScreen('college-overview')}
              className={`w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'college-overview'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">account_balance</span>
              <span>College Overview</span>
            </button>

            <button
              onClick={() => setActiveScreen('submissions-my-records')}
              className={`w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'submissions-my-records'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">folder_shared</span>
              <span>Submissions &amp; Records</span>
            </button>

            <button
              onClick={() => setActiveScreen('verification-queue')}
              className={`w-full flex items-center justify-between px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'verification-queue'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-[18px]">fact_check</span>
                <span>Verification Queue</span>
              </div>
              <span className="font-label-sm text-label-sm bg-secondary-container text-on-secondary-container px-1.5 py-0.5 rounded font-bold">
                {pendingQueueCount > 0 ? 14 : 0}
              </span>
            </button>

            <button
              onClick={() => setActiveScreen('gaps-and-requirements')}
              className={`w-full flex items-center justify-between px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'gaps-and-requirements'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-[18px]">warning_amber</span>
                <span>Gaps &amp; Requirements</span>
              </div>
              <span className="font-label-sm text-label-sm bg-error text-on-error px-1.5 py-0.5 rounded font-bold">
                3
              </span>
            </button>

            <button
              onClick={() => setActiveScreen('accreditation-pathways')}
              className={`w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'accreditation-pathways'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">alt_route</span>
              <span>Accreditation Pathway</span>
            </button>

            <button
              onClick={() => setActiveScreen('reports-and-export')}
              className={`w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'reports-and-export'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">description</span>
              <span>Reports &amp; Export</span>
            </button>

            {/* NEW PROFILE TAB IN SIDEBAR */}
            <button
              onClick={() => setActiveScreen('institutional-profile')}
              className={`w-full flex items-center justify-between px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'institutional-profile'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-[18px]">badge</span>
                <span>Profile &amp; Identity</span>
              </div>
              <span className="font-label-sm text-label-sm bg-primary-container/80 text-primary-fixed px-1.5 py-0.5 rounded">
                ID
              </span>
            </button>
          </nav>
        </div>

        {/* Bottom Sidebar Footer */}
        <div className="p-space-md flex flex-col gap-1 border-t border-primary-container">
          <nav className="flex flex-col gap-1">
            <button
              onClick={() => setActiveScreen('login-onboarding')}
              className="w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer text-primary-fixed hover:bg-primary-container hover:text-on-primary"
            >
              <span className="material-symbols-outlined text-[18px]">person_add</span>
              <span>New User Login / Register</span>
            </button>

            <button
              onClick={() => setActiveScreen('platform-settings')}
              className={`w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'platform-settings'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">settings</span>
              <span>Settings</span>
            </button>

            <button
              onClick={() => setActiveScreen('compliance-help-desk')}
              className={`w-full flex items-center gap-space-sm px-space-sm py-2 rounded transition-colors font-body-sm text-body-sm text-left cursor-pointer ${
                activeScreen === 'compliance-help-desk'
                  ? 'bg-primary-container text-on-primary font-semibold'
                  : 'text-primary-fixed hover:bg-primary-container hover:text-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">help_outline</span>
              <span>Help &amp; Manuals</span>
            </button>
          </nav>

          <div
            onClick={() => setActiveScreen('dashboard')}
            className="mt-space-sm p-space-sm bg-primary-container/40 hover:bg-primary-container/70 rounded flex items-center justify-between cursor-pointer transition-colors"
          >
            <div className="flex flex-col">
              <span className="font-label-sm text-label-sm text-primary-fixed-dim">
                Institutional Score
              </span>
              <span className="font-label-md text-label-md font-semibold text-tertiary-fixed">
                A++ (3.64 / 4.0)
              </span>
            </div>
            <span className="material-symbols-outlined text-tertiary-fixed text-[20px]">
              trending_up
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className={`transition-all duration-200 ${sidebarOpen ? 'pl-64' : 'pl-0'}`}>
        {/* Top Header */}
        <header
          className={`fixed top-0 right-0 h-16 bg-surface-container-lowest/95 backdrop-blur-xl z-40 border-b border-surface-container shadow-[0_1px_8px_rgba(0,0,0,0.04)] transition-all duration-200 ${
            sidebarOpen ? 'left-64' : 'left-0'
          }`}
        >
          <div className="h-16 w-full px-space-lg flex items-center justify-between">
            <div className="flex items-center gap-space-md">
              <button
                aria-label="Toggle sidebar"
                onClick={() => setSidebarOpen((prev) => !prev)}
                className="w-9 h-9 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">menu</span>
              </button>

              <div className="flex items-center gap-space-xs font-body-sm text-body-sm text-on-surface-variant">
                <span
                  onClick={() => setActiveScreen('institutional-profile')}
                  className="flex items-center gap-1 font-label-md text-label-md text-on-surface font-semibold cursor-pointer hover:text-primary transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px] text-primary">domain</span>
                  {profileData.instituteName}
                </span>
                <span className="text-outline-variant">/</span>
                <span className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-medium">
                  AISHE: {profileData.aisheCode}
                </span>
                <span className="hidden md:inline text-outline-variant">·</span>
                <span className="hidden md:inline font-label-sm text-label-sm text-on-surface-variant">
                  {profileData.state}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-space-md relative">
              {/* Role Switcher */}
              <div className="hidden sm:flex items-center bg-surface-container-low px-space-sm py-1 rounded border border-surface-container">
                <span className="font-label-sm text-label-sm text-on-surface-variant mr-space-xs uppercase tracking-wide">
                  Role
                </span>
                <select
                  value={selectedRole}
                  onChange={(e) => {
                    setSelectedRole(e.target.value);
                    showToast(`Switched active session role to ${e.target.value}`);
                  }}
                  className="bg-transparent font-label-md text-label-md font-semibold text-primary focus:outline-none cursor-pointer"
                >
                  <option value="Principal - Dr. Kavita Rao">Principal - Dr. Kavita Rao</option>
                  <option value="IQAC Director - Dr. S. Nair">IQAC Director - Dr. S. Nair</option>
                  <option value="Faculty Lead - Dr. Meera Iyer">
                    Faculty Lead - Dr. Meera Iyer
                  </option>
                  <option value="Student Rep - Rahul Sharma">Student Rep - Rahul Sharma</option>
                </select>
              </div>

              {/* AI Compliance Assistant Trigger Button */}
              <button
                onClick={() => setChatOpen((prev) => !prev)}
                className="h-9 px-space-sm rounded bg-secondary/10 hover:bg-secondary/20 text-secondary font-label-md text-label-md font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">voice_chat</span>
                <span className="hidden xl:inline">Compliance AI</span>
              </button>

              {/* Notifications Button */}
              <div className="relative">
                <button
                  aria-label="Notifications"
                  onClick={() => {
                    setNotificationsOpen((prev) => !prev);
                    setProfileMenuOpen(false);
                  }}
                  className="relative w-9 h-9 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">notifications</span>
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-error ring-2 ring-surface-container-lowest"></span>
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-surface-container-lowest rounded-lg shadow-xl border border-surface-container p-space-md z-50">
                    <div className="flex items-center justify-between pb-2 border-b border-surface-container">
                      <span className="font-label-md text-label-md font-bold text-on-surface">
                        Compliance Alerts (3)
                      </span>
                      <button
                        onClick={() => {
                          setNotificationsOpen(false);
                          showToast('All compliance notifications marked as read.');
                        }}
                        className="text-secondary font-label-sm text-label-sm hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="divide-y divide-surface-container mt-1">
                      <div
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveScreen('gaps-and-requirements');
                        }}
                        className="py-2.5 cursor-pointer hover:bg-surface-container-low px-1.5 rounded transition-colors"
                      >
                        <p className="font-label-md text-label-md font-semibold text-error">
                          Criterion 2.4.2 Action Required
                        </p>
                        <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                          Missing Dean counter-signature on 2 CSE PhD appointment records.
                        </p>
                      </div>
                      <div
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveScreen('verification-queue');
                        }}
                        className="py-2.5 cursor-pointer hover:bg-surface-container-low px-1.5 rounded transition-colors"
                      >
                        <p className="font-label-md text-label-md font-semibold text-on-surface">
                          DVV Pre-Audit Flagged (4.1.3)
                        </p>
                        <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                          IoT Lab geo-tagged photos missing EXIF altitude metadata.
                        </p>
                      </div>
                      <div
                        onClick={() => {
                          setNotificationsOpen(false);
                          setActiveScreen('institutional-profile');
                        }}
                        className="py-2.5 cursor-pointer hover:bg-surface-container-low px-1.5 rounded transition-colors"
                      >
                        <p className="font-label-md text-label-md font-semibold text-tertiary">
                          Institutional Profile Verified
                        </p>
                        <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                          ID {profileData.employeeOrStudentId} linked to {profileData.email}.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="h-6 w-px bg-surface-container"></div>

              {/* User Profile Dropdown */}
              <div className="relative">
                <div
                  onClick={() => {
                    setProfileMenuOpen((prev) => !prev);
                    setNotificationsOpen(false);
                  }}
                  className="flex items-center gap-space-sm cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                    <span className="material-symbols-outlined text-on-primary text-[18px]">
                      person
                    </span>
                  </div>
                  <div className="hidden lg:flex flex-col text-left">
                    <span className="font-label-md text-label-md font-semibold text-on-surface leading-tight">
                      {profileData.displayName}
                    </span>
                    <span className="font-label-sm text-label-sm text-on-surface-variant leading-none">
                      {profileData.employeeOrStudentId}
                    </span>
                  </div>
                  <span className="material-symbols-outlined text-[16px] text-on-surface-variant">
                    expand_more
                  </span>
                </div>

                {profileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-surface-container-lowest rounded-lg shadow-xl border border-surface-container py-1.5 z-50">
                    <div className="px-3 py-2 border-b border-surface-container">
                      <p className="font-label-md text-label-md font-semibold text-on-surface">
                        {profileData.displayName}
                      </p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant truncate">
                        {profileData.email}
                      </p>
                      <p className="font-label-sm text-label-sm text-primary font-mono mt-0.5">
                        ID: {profileData.employeeOrStudentId} · {profileData.state}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActiveScreen('institutional-profile');
                      }}
                      className="w-full text-left px-3 py-2 font-body-sm text-body-sm text-on-surface hover:bg-surface-container-low flex items-center gap-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">badge</span>
                      <span>View Institutional Profile Tab</span>
                    </button>
                    {currentUser ? (
                      <button
                        onClick={() => {
                          setProfileMenuOpen(false);
                          handleSignOut();
                        }}
                        className="w-full text-left px-3 py-2 font-body-sm text-body-sm text-error hover:bg-surface-container-low flex items-center gap-2 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">logout</span>
                        <span>Sign Out ({currentUser.email})</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          setProfileMenuOpen(false);
                          handleGoogleSignIn();
                        }}
                        className="w-full text-left px-3 py-2 font-body-sm text-body-sm text-primary font-semibold hover:bg-surface-container-low flex items-center gap-2 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">login</span>
                        <span>Sign in with Google (Firebase)</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="relative pt-16 bg-surface min-h-screen">
          <div className="w-full px-space-lg py-space-lg">
            {/* ===================================================================== */}
            {/* SCREEN 1: GAPS & REQUIREMENTS                                         */}
            {/* ===================================================================== */}
            {activeScreen === 'gaps-and-requirements' && (
              <div className="flex flex-col w-full">
                {/* Top Breadcrumb & Status Tracker Strip */}
                <div className="flex flex-wrap items-center justify-between gap-space-sm mb-space-md">
                  <div className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface-variant">
                    <span
                      onClick={() => setActiveScreen('dashboard')}
                      className="hover:text-primary cursor-pointer transition-colors"
                    >
                      Compliance Engine
                    </span>
                    <span className="text-outline-variant">/</span>
                    <span
                      onClick={() => setActiveScreen('verification-queue')}
                      className="hover:text-primary cursor-pointer transition-colors"
                    >
                      Quality Audits
                    </span>
                    <span className="text-outline-variant">/</span>
                    <span className="text-primary font-semibold">Gaps &amp; Deficiencies</span>
                  </div>
                  <div className="flex items-center gap-space-sm">
                    <div className="flex items-center gap-1.5 px-space-sm py-1 rounded bg-error-container text-on-error-container font-label-sm text-label-sm">
                      <span className="w-2 h-2 rounded-full bg-error animate-pulse"></span>
                      <span className="font-bold">12 Criteria At Risk</span>
                    </div>
                    <button
                      onClick={() => showToast('Synchronized with ERP & AISHE portal just now.')}
                      className="hidden sm:flex items-center gap-1 text-on-surface-variant hover:text-primary font-label-sm text-label-sm cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px]">sync</span>
                      <span>Auto-synced 4 mins ago</span>
                    </button>
                  </div>
                </div>

                {/* Header Banner Section with Hero Metric Stack */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg mb-space-xl">
                  <div className="lg:col-span-8 flex flex-col justify-center">
                    <div className="inline-flex items-center gap-space-xs px-2.5 py-1 rounded-full bg-primary/10 text-primary font-label-sm text-label-sm w-fit mb-space-xs">
                      <span className="material-symbols-outlined text-[15px]">report_problem</span>
                      <span>Actionable Regulatory Deficiencies</span>
                    </div>
                    <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
                      Missing Requirements
                    </h1>
                    <p className="font-body-md text-body-md text-on-surface-variant mt-1 max-w-2xl">
                      Review the items below and take action to complete your accreditation data
                      before the peer team inspection window closes.
                    </p>
                  </div>

                  {/* Quick Metric Cards Stack */}
                  <div className="lg:col-span-4 grid grid-cols-2 gap-gutter-sm">
                    <div className="p-space-md rounded bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                      <div className="flex items-center justify-between text-on-surface-variant">
                        <span className="font-label-sm text-label-sm uppercase tracking-wider">
                          High Priority
                        </span>
                        <span className="material-symbols-outlined text-[18px] text-error">
                          priority_high
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="font-metric-num text-metric-num text-error font-bold">
                          05
                        </span>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          Mandatory
                        </span>
                      </div>
                      <div className="mt-2 w-full bg-surface-container h-1 rounded-full overflow-hidden">
                        <div
                          className="bg-error h-full rounded-full"
                          style={{ width: '42%' }}
                        ></div>
                      </div>
                    </div>

                    <div className="p-space-md rounded bg-surface-container-lowest shadow-sm flex flex-col justify-between">
                      <div className="flex items-center justify-between text-on-surface-variant">
                        <span className="font-label-sm text-label-sm uppercase tracking-wider">
                          Est. Penalty
                        </span>
                        <span className="material-symbols-outlined text-[18px] text-secondary">
                          trending_down
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="font-metric-num text-metric-num text-primary font-bold">
                          -0.24
                        </span>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          CGPA impact
                        </span>
                      </div>
                      <div className="mt-2 text-on-surface-variant font-label-sm text-label-sm flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px] text-tertiary">
                          check_circle
                        </span>
                        <span>Target: &gt; 3.70</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Primary Working Container */}
                <div className="w-full bg-surface-container-lowest rounded shadow-sm overflow-hidden flex flex-col">
                  {/* Framework Toggle & Search/Filter Strip */}
                  <div className="p-space-md sm:p-space-lg bg-surface-container-low/60 flex flex-col md:flex-row md:items-center justify-between gap-space-md">
                    {/* Framework Tabs */}
                    <div className="flex items-center gap-space-xs bg-surface-container p-1 rounded w-fit">
                      <button
                        onClick={() => handleSwitchFramework('naac')}
                        className={
                          framework === 'naac'
                            ? 'px-space-md py-1.5 rounded font-label-md text-label-md font-semibold bg-primary text-on-primary shadow-sm transition-all flex items-center gap-1.5 cursor-pointer'
                            : 'px-space-md py-1.5 rounded font-label-md text-label-md font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all flex items-center gap-1.5 cursor-pointer'
                        }
                      >
                        <span className="material-symbols-outlined text-[16px]">verified</span>
                        <span>NAAC (12)</span>
                      </button>
                      <button
                        onClick={() => handleSwitchFramework('nba')}
                        className={
                          framework === 'nba'
                            ? 'px-space-md py-1.5 rounded font-label-md text-label-md font-semibold bg-primary text-on-primary shadow-sm transition-all flex items-center gap-1.5 cursor-pointer'
                            : 'px-space-md py-1.5 rounded font-label-md text-label-md font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all flex items-center gap-1.5 cursor-pointer'
                        }
                      >
                        <span className="material-symbols-outlined text-[16px]">account_tree</span>
                        <span>NBA (18)</span>
                      </button>
                    </div>

                    {/* Action Utilities: Filters + Export */}
                    <div className="flex flex-wrap items-center gap-space-sm">
                      <div className="relative flex-1 sm:w-64">
                        <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-outline">
                          search
                        </span>
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setCurrentPage(1);
                          }}
                          placeholder="Search criteria, department..."
                          className="w-full pl-9 pr-3 py-1.5 h-[38px] rounded bg-surface-container-lowest text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary placeholder:text-outline"
                        />
                      </div>

                      <select
                        value={priorityFilter}
                        onChange={(e) => {
                          setPriorityFilter(e.target.value as 'ALL' | PriorityLevel);
                          setCurrentPage(1);
                        }}
                        className="h-[38px] px-3 rounded bg-surface-container-lowest font-body-sm text-body-sm text-on-surface focus:outline-none focus:ring-1 focus:ring-secondary cursor-pointer"
                      >
                        <option value="ALL">All Priorities</option>
                        <option value="High">High Priority</option>
                        <option value="Medium">Medium Priority</option>
                        <option value="Low">Low Priority</option>
                      </select>

                      <button
                        onClick={handleExportGapAudit}
                        className="h-[38px] px-space-md rounded bg-surface-container hover:bg-surface-container-high text-primary font-label-md text-label-md font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">file_download</span>
                        <span>Export Gap Audit</span>
                      </button>

                      <button
                        onClick={() => setNotifyModalOpen(true)}
                        className="h-[38px] px-space-md rounded bg-primary-container hover:bg-primary text-on-primary font-label-md text-label-md font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">send</span>
                        <span>Notify HODs</span>
                      </button>
                    </div>
                  </div>

                  {/* Active Filter Ribbon (Dynamic Counters) */}
                  <div className="px-space-md sm:px-space-lg py-2 bg-surface-container-lowest flex items-center justify-between text-on-surface-variant font-label-sm text-label-sm">
                    <div className="flex items-center gap-space-md">
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-error"></span>
                        <span>
                          High Priority: <strong>{highCount}</strong>
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-secondary-container"></span>
                        <span>
                          Medium: <strong>{mediumCount}</strong>
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-tertiary-fixed-dim"></span>
                        <span>
                          Low: <strong>{lowCount}</strong>
                        </span>
                      </span>
                    </div>
                    <div className="hidden sm:block text-outline font-body-sm text-body-sm">
                      Showing {paginatedItems.length} critical requirement clusters
                    </div>
                  </div>

                  {/* The Missing Requirements Table */}
                  <div className="overflow-x-auto w-full">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                          <th className="py-3.5 px-space-md sm:px-space-lg">Requirement Area</th>
                          <th className="py-3.5 px-space-md">Criteria Code</th>
                          <th className="py-3.5 px-space-md">Missing Evidence</th>
                          <th className="py-3.5 px-space-md">Assigned Dept / Lead</th>
                          <th className="py-3.5 px-space-md">Priority</th>
                          <th className="py-3.5 px-space-md text-right pr-space-md sm:pr-space-lg">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="font-body-md text-body-md text-on-surface">
                        {paginatedItems.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-on-surface-variant">
                              <div className="flex flex-col items-center gap-2">
                                <span className="material-symbols-outlined text-[32px] text-outline">
                                  fact_check
                                </span>
                                <span className="font-title-md text-title-md font-semibold text-on-surface">
                                  No matching regulatory discrepancies
                                </span>
                                <span className="font-body-sm text-body-sm">
                                  Try clearing your search query or switching the priority filter.
                                </span>
                                <button
                                  onClick={() => {
                                    setSearchQuery('');
                                    setPriorityFilter('ALL');
                                  }}
                                  className="mt-1 px-space-md py-1.5 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer"
                                >
                                  Reset Filters
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          paginatedItems.map((item) => (
                            <tr
                              key={item.id}
                              className="hover:bg-surface-container-low/70 transition-colors"
                            >
                              <td className="py-4 px-space-md sm:px-space-lg">
                                <div className="flex items-center gap-space-sm">
                                  <div
                                    className={`w-9 h-9 rounded flex items-center justify-center shrink-0 ${
                                      item.iconStyle === 'error'
                                        ? 'bg-error-container text-on-error-container'
                                        : item.iconStyle === 'neutral'
                                        ? 'bg-surface-container-high text-on-surface'
                                        : 'bg-surface-container text-on-surface-variant'
                                    }`}
                                  >
                                    <span className="material-symbols-outlined text-[20px]">
                                      {item.icon}
                                    </span>
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="font-title-md text-title-md font-semibold text-on-surface">
                                      {item.area}
                                    </span>
                                    <span className="font-body-sm text-body-sm text-on-surface-variant">
                                      {item.subtitle}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              <td className="py-4 px-space-md">
                                <span className="font-label-md text-label-md px-2 py-0.5 rounded bg-surface-container text-on-surface font-mono">
                                  {item.code}
                                </span>
                              </td>

                              <td className="py-4 px-space-md">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-title-md text-title-md font-bold text-on-surface">
                                    {item.docCount}
                                  </span>
                                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                                    {item.docUnit}
                                  </span>
                                </div>
                                <span
                                  className={`font-label-sm text-label-sm ${
                                    item.findingStyle === 'error'
                                      ? 'text-error'
                                      : item.findingStyle === 'tertiary'
                                      ? 'text-tertiary'
                                      : 'text-on-surface-variant'
                                  }`}
                                >
                                  {item.findingNote}
                                </span>
                              </td>

                              <td className="py-4 px-space-md">
                                <div className="flex flex-col">
                                  <span className="font-label-md text-label-md font-medium text-on-surface">
                                    {item.leadName}
                                  </span>
                                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                                    {item.department}
                                  </span>
                                </div>
                              </td>

                              <td className="py-4 px-space-md">
                                {item.priority === 'High' && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded font-label-sm text-label-sm font-semibold bg-error-container text-on-error-container">
                                    <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                                    High
                                  </span>
                                )}
                                {item.priority === 'Medium' && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded font-label-sm text-label-sm font-semibold bg-surface-container-high text-on-surface">
                                    <span className="w-1.5 h-1.5 rounded-full bg-secondary-container"></span>
                                    Medium
                                  </span>
                                )}
                                {item.priority === 'Low' && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded font-label-sm text-label-sm font-semibold bg-surface-container text-on-surface-variant">
                                    <span className="w-1.5 h-1.5 rounded-full bg-outline"></span>
                                    Low
                                  </span>
                                )}
                              </td>

                              <td className="py-4 px-space-md text-right pr-space-md sm:pr-space-lg">
                                <button
                                  onClick={() => openEvidenceDrawer(item)}
                                  className="px-space-md py-1.5 rounded bg-surface-container hover:bg-primary hover:text-on-primary text-primary font-label-md text-label-md font-semibold transition-all cursor-pointer"
                                >
                                  {item.status === 'pending_review' ? 'Review' : 'View'}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Table Pagination & Footer Status */}
                  <div className="p-space-md sm:p-space-lg bg-surface-container-low/40 flex flex-col sm:flex-row items-center justify-between gap-space-md">
                    <div className="font-body-sm text-body-sm text-on-surface-variant">
                      Showing{' '}
                      <span className="font-semibold text-on-surface">
                        {filteredItems.length === 0 ? 0 : (safePage - 1) * itemsPerPage + 1}
                      </span>{' '}
                      to{' '}
                      <span className="font-semibold text-on-surface">
                        {Math.min(safePage * itemsPerPage, filteredItems.length)}
                      </span>{' '}
                      of{' '}
                      <span className="font-semibold text-on-surface">
                        {framework === 'naac' ? 12 : 18}
                      </span>{' '}
                      {framework.toUpperCase()} discrepancies
                    </div>

                    <div className="flex items-center gap-space-xs">
                      <button
                        disabled={safePage === 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1 rounded bg-surface-container text-on-surface-variant hover:text-on-surface text-label-md font-label-md disabled:opacity-50 cursor-pointer"
                      >
                        Previous
                      </button>

                      {[1, 2, 3].map((pageNum) => (
                        <button
                          key={pageNum}
                          onClick={() => {
                            setCurrentPage(pageNum);
                            showToast(
                              `Viewing page ${pageNum} of ${framework.toUpperCase()} discrepancies`
                            );
                          }}
                          className={
                            safePage === pageNum
                              ? 'w-8 h-8 rounded bg-primary text-on-primary font-label-md text-label-md font-bold cursor-pointer'
                              : 'w-8 h-8 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md cursor-pointer'
                          }
                        >
                          {pageNum}
                        </button>
                      ))}

                      <button
                        disabled={safePage >= totalPages}
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        className="px-3 py-1 rounded bg-surface-container hover:bg-surface-container-high text-on-surface text-label-md font-label-md disabled:opacity-50 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </div>

                {/* Auxiliary Operational Bento: Verification Velocity & Compliance Checklist */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg mt-space-xl">
                  {/* Audit Completion Velocity */}
                  <div className="lg:col-span-7 bg-surface-container-lowest p-space-lg rounded shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-space-xs">
                        <div className="flex items-center gap-space-sm">
                          <span className="material-symbols-outlined text-secondary">
                            donut_large
                          </span>
                          <h2 className="font-title-md text-title-md font-bold text-on-surface">
                            Evidence Resolution Velocity
                          </h2>
                        </div>
                        <span className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-mono">
                          Cycle 3 Tracker
                        </span>
                      </div>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Weekly rate of evidence submission, faculty endorsement, and IQAC
                        verification across all 7 criteria.
                      </p>

                      {/* Inline SVG Mini Velocity Chart */}
                      <div className="mt-space-md h-36 w-full flex items-end gap-3 pt-6 px-2 bg-surface-container-low/50 rounded">
                        <div
                          onClick={() =>
                            showToast('Week 1: 5 evidence files verified across Criteria 1 & 2')
                          }
                          className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                        >
                          <div
                            className="w-full bg-primary/20 group-hover:bg-primary/40 transition-colors rounded-t"
                            style={{ height: '35%' }}
                          ></div>
                          <span className="font-label-sm text-label-sm text-outline">W1</span>
                        </div>
                        <div
                          onClick={() =>
                            showToast('Week 2: 8 evidence files verified across Criteria 3 & 4')
                          }
                          className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                        >
                          <div
                            className="w-full bg-primary/30 group-hover:bg-primary/50 transition-colors rounded-t"
                            style={{ height: '52%' }}
                          ></div>
                          <span className="font-label-sm text-label-sm text-outline">W2</span>
                        </div>
                        <div
                          onClick={() =>
                            showToast('Week 3: 6 evidence files verified across Criterion 5')
                          }
                          className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                        >
                          <div
                            className="w-full bg-primary/50 group-hover:bg-primary/70 transition-colors rounded-t"
                            style={{ height: '44%' }}
                          ></div>
                          <span className="font-label-sm text-label-sm text-outline">W3</span>
                        </div>
                        <div
                          onClick={() =>
                            showToast('Week 4: 11 evidence files verified across Criteria 6 & 7')
                          }
                          className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                        >
                          <div
                            className="w-full bg-primary/70 group-hover:bg-primary/85 transition-colors rounded-t"
                            style={{ height: '68%' }}
                          ></div>
                          <span className="font-label-sm text-label-sm text-outline">W4</span>
                        </div>
                        <div
                          onClick={() =>
                            showToast(
                              'Week 5 (Current): 14 evidence files verified (82% target velocity)'
                            )
                          }
                          className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer group"
                        >
                          <div
                            className="w-full bg-secondary group-hover:bg-primary transition-colors rounded-t"
                            style={{ height: '82%' }}
                          ></div>
                          <span className="font-label-sm text-label-sm text-primary font-bold">
                            W5 (Current)
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-space-md pt-space-sm flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant">
                      <span className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-[16px] text-tertiary">
                          check_circle
                        </span>
                        Resolved this month: <strong>26 files</strong>
                      </span>
                      <button
                        onClick={() => setVelocityModalOpen(true)}
                        className="text-secondary hover:underline font-semibold flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>Detailed velocity log</span>
                        <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Action / Direct Upload Dropzone Notice */}
                  <div className="lg:col-span-5 bg-primary text-on-primary p-space-lg rounded shadow-sm flex flex-col justify-between relative overflow-hidden">
                    <div className="absolute -right-10 -bottom-10 w-44 h-44 rounded-full bg-white/5 pointer-events-none"></div>
                    <div>
                      <div className="flex items-center justify-between mb-space-sm">
                        <span className="font-label-sm text-label-sm bg-secondary px-2.5 py-0.5 rounded text-on-secondary font-bold uppercase tracking-wider">
                          Urgent Action
                        </span>
                        <span className="material-symbols-outlined text-primary-fixed-dim">
                          drive_folder_upload
                        </span>
                      </div>
                      <h2 className="font-headline-sm text-headline-sm font-bold tracking-tight text-on-primary">
                        Batch Evidence Uploader
                      </h2>
                      <p className="font-body-sm text-body-sm text-primary-fixed-dim mt-2 leading-relaxed">
                        Need to close multiple deficiencies at once? Upload signed ZIP packages
                        conforming to NAAC DVV nomenclature guidelines.
                      </p>
                    </div>

                    <div className="mt-space-lg flex flex-col gap-space-sm">
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className="p-space-md rounded bg-primary-container/80 flex items-center justify-between cursor-pointer hover:bg-primary-container transition-colors"
                      >
                        <div className="flex items-center gap-space-sm">
                          <span className="material-symbols-outlined text-on-primary">
                            cloud_upload
                          </span>
                          <div className="flex flex-col">
                            <span className="font-label-md text-label-md font-semibold text-on-primary">
                              Select ZIP / PDF Archives
                            </span>
                            <span className="font-label-sm text-label-sm text-primary-fixed-dim">
                              Max 50MB per file
                            </span>
                          </div>
                        </div>
                        <span className="material-symbols-outlined text-primary-fixed-dim">
                          add
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-primary-fixed-dim font-label-sm text-label-sm px-1">
                        <span>AI will automatically map documents to criteria tags</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 2: INSTITUTIONAL PROFILE TAB (NEW REQUIREMENT)                 */}
            {/* ===================================================================== */}
            {activeScreen === 'institutional-profile' && (
              <div className="flex flex-col w-full gap-space-xl">
                {/* Breadcrumb & Auth Status */}
                <div className="flex flex-wrap items-center justify-between gap-space-md">
                  <div>
                    <div className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface-variant mb-1">
                      <span>Compliance Engine</span>
                      <span>/</span>
                      <span className="text-primary font-semibold">
                        Institutional Profile &amp; Identity
                      </span>
                    </div>
                    <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                      Institutional Officer &amp; University Profile
                    </h1>
                    <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                      Verified university email, Employee / Student ID, Institute Name, and State
                      jurisdiction for NAAC DVV &amp; NBA SAR counter-signing.
                    </p>
                  </div>

                  <div className="flex items-center gap-space-sm">
                    {currentUser ? (
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1.5 rounded bg-tertiary-fixed text-on-tertiary-fixed font-label-md text-label-md font-semibold flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px]">verified</span>
                          <span>Firebase Auth Synced</span>
                        </span>
                        <button
                          onClick={handleSignOut}
                          className="h-9 px-space-md rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-medium cursor-pointer"
                        >
                          Sign Out
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={handleGoogleSignIn}
                        className="h-10 px-space-md rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold flex items-center gap-2 shadow-xs cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">login</span>
                        <span>Sign in with Google to Sync Profile</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Key Institutional Identity Readout Cards (Explicitly showing the 4 requested fields) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter">
                  {/* 1. College / University Email */}
                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs flex flex-col justify-between">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        College / University Email
                      </span>
                      <span className="material-symbols-outlined text-secondary text-[20px]">
                        mail
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="font-title-md text-title-md font-bold text-on-surface break-all">
                        {profileData.email}
                      </div>
                      <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-tertiary mt-1">
                        <span className="material-symbols-outlined text-[14px]">check_circle</span>
                        Official Institutional Domain
                      </span>
                    </div>
                  </div>

                  {/* 2. Employee / Student ID */}
                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs flex flex-col justify-between">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        Employee / Student ID
                      </span>
                      <span className="material-symbols-outlined text-primary text-[20px]">
                        badge
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="font-metric-num text-metric-num font-mono font-bold text-primary">
                        {profileData.employeeOrStudentId}
                      </div>
                      <span className="font-body-sm text-body-sm text-on-surface-variant mt-1 block">
                        Samarth ERP &amp; Biometric Linked
                      </span>
                    </div>
                  </div>

                  {/* 3. Institute Name */}
                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs flex flex-col justify-between">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        Institute Name
                      </span>
                      <span className="material-symbols-outlined text-primary text-[20px]">
                        account_balance
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="font-title-md text-title-md font-bold text-on-surface">
                        {profileData.instituteName}
                      </div>
                      <span className="font-body-sm text-body-sm text-on-surface-variant mt-1 block">
                        AISHE Code: {profileData.aisheCode}
                      </span>
                    </div>
                  </div>

                  {/* 4. State Where Institute is Situated */}
                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs flex flex-col justify-between">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        State Situated In
                      </span>
                      <span className="material-symbols-outlined text-tertiary text-[20px]">
                        location_on
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="font-metric-num text-metric-num font-bold text-on-surface">
                        {profileData.state}
                      </div>
                      <span className="font-body-sm text-body-sm text-on-surface-variant mt-1 block">
                        Southern Regional Office (NAAC HQ)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Detailed Profile Editor & Digital Credential Card */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
                  <form
                    onSubmit={handleSaveProfile}
                    className="lg:col-span-8 bg-surface-container-lowest p-space-lg rounded-lg border border-surface-container shadow-xs flex flex-col gap-space-md"
                  >
                    <div className="flex items-center justify-between border-b border-surface-container pb-3">
                      <div>
                        <h2 className="font-title-md text-title-md font-bold text-on-surface">
                          Edit Institutional Identity &amp; Affiliation Details
                        </h2>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Changes are persisted to Firestore and embedded on all DVV submissions.
                        </p>
                      </div>
                      <span className="font-label-sm text-label-sm px-2.5 py-1 rounded bg-surface-container text-primary font-mono">
                        AISHE: {profileData.aisheCode}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          Full Name &amp; Title
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={profileData.displayName}
                          onChange={(e) =>
                            setProfileData({ ...profileData, displayName: e.target.value })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          College / University Email Address
                        </label>
                        <input
                          type="email"
                          required
                          maxLength={150}
                          value={profileData.email}
                          onChange={(e) =>
                            setProfileData({ ...profileData, email: e.target.value })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          Employee ID / Student Roll Number
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={64}
                          value={profileData.employeeOrStudentId}
                          onChange={(e) =>
                            setProfileData({
                              ...profileData,
                              employeeOrStudentId: e.target.value,
                            })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-mono font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          Institute / University Name
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={200}
                          value={profileData.instituteName}
                          onChange={(e) =>
                            setProfileData({ ...profileData, instituteName: e.target.value })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          State (Where Institute is Situated)
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={profileData.state}
                          onChange={(e) =>
                            setProfileData({ ...profileData, state: e.target.value })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          AISHE Registration Code
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={32}
                          value={profileData.aisheCode}
                          onChange={(e) =>
                            setProfileData({ ...profileData, aisheCode: e.target.value })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-mono font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          Department / School
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          value={profileData.department}
                          onChange={(e) =>
                            setProfileData({ ...profileData, department: e.target.value })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="font-label-md text-label-md font-semibold text-on-surface">
                          Institutional Designation
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={profileData.designation}
                          onChange={(e) =>
                            setProfileData({ ...profileData, designation: e.target.value })
                          }
                          className="h-[38px] px-3 rounded bg-surface-container-low border border-outline-variant text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-end gap-space-sm">
                      <button
                        type="submit"
                        disabled={isSavingProfile}
                        className="px-space-lg py-2 rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        {isSavingProfile ? 'Saving Profile...' : 'Save Institutional Profile'}
                      </button>
                    </div>
                  </form>

                  {/* Official Institutional Credential Card Preview */}
                  <div className="lg:col-span-4 bg-primary text-on-primary p-space-lg rounded-lg shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between border-b border-primary-container pb-3">
                        <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-fixed-dim">
                          Digital Audit Credential
                        </span>
                        <span className="material-symbols-outlined text-tertiary-fixed">
                          verified_user
                        </span>
                      </div>

                      <div className="mt-4 flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center text-on-secondary font-headline-sm font-bold">
                          {profileData.displayName.charAt(0)}
                        </div>
                        <div>
                          <div className="font-title-md text-title-md font-bold text-on-primary">
                            {profileData.displayName}
                          </div>
                          <div className="font-body-sm text-body-sm text-primary-fixed-dim">
                            {profileData.designation}
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 space-y-2.5 bg-primary-container/60 p-space-md rounded">
                        <div className="flex flex-col">
                          <span className="font-label-sm text-label-sm text-primary-fixed-dim uppercase">
                            University Email
                          </span>
                          <span className="font-label-md text-label-md font-mono text-on-primary break-all">
                            {profileData.email}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="font-label-sm text-label-sm text-primary-fixed-dim uppercase">
                            Employee / Student ID
                          </span>
                          <span className="font-label-md text-label-md font-mono font-bold text-tertiary-fixed">
                            {profileData.employeeOrStudentId}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="font-label-sm text-label-sm text-primary-fixed-dim uppercase">
                            Institute Name
                          </span>
                          <span className="font-label-md text-label-md text-on-primary">
                            {profileData.instituteName}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="font-label-sm text-label-sm text-primary-fixed-dim uppercase">
                            State Situated
                          </span>
                          <span className="font-label-md text-label-md text-on-primary">
                            {profileData.state} (AISHE: {profileData.aisheCode})
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-primary-container flex items-center justify-between font-label-sm text-label-sm text-primary-fixed-dim">
                      <span>Class-III e-Mudhra DSC</span>
                      <span className="text-tertiary-fixed font-semibold">Valid thru 2027</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 3: EXECUTIVE DASHBOARD                                         */}
            {/* ===================================================================== */}
            {activeScreen === 'dashboard' && (
              <div className="flex flex-col w-full gap-space-xl">
                <div className="flex flex-wrap items-center justify-between gap-space-md">
                  <div>
                    <div className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface-variant mb-1">
                      <span>Compliance Engine</span>
                      <span>/</span>
                      <span className="text-primary font-semibold">Executive Dashboard</span>
                    </div>
                    <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                      Institutional Accreditation Command Center
                    </h1>
                    <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                      Real-time SSR readiness, criterion-wise CGPA simulation, and DVV verification
                      metrics for {profileData.instituteName} ({profileData.state}).
                    </p>
                  </div>
                  <div className="flex items-center gap-space-sm">
                    <button
                      onClick={() => setActiveScreen('reports-and-export')}
                      className="h-10 px-space-md rounded bg-surface-container hover:bg-surface-container-high text-primary font-label-md text-label-md font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">download</span>
                      <span>Download SSR Snapshot</span>
                    </button>
                    <button
                      onClick={() => setActiveScreen('gaps-and-requirements')}
                      className="h-10 px-space-md rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">warning_amber</span>
                      <span>Resolve 12 Critical Gaps</span>
                    </button>
                  </div>
                </div>

                {/* 4 Executive KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter">
                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        Projected NAAC CGPA
                      </span>
                      <span className="material-symbols-outlined text-tertiary text-[20px]">
                        verified
                      </span>
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-metric-num text-metric-num text-primary font-bold">
                        3.64
                      </span>
                      <span className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed font-bold">
                        Grade A++
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant mt-2">
                      +0.12 above Cycle 2 score (3.52)
                    </p>
                  </div>

                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        QIF Metrics Verified
                      </span>
                      <span className="material-symbols-outlined text-secondary text-[20px]">
                        fact_check
                      </span>
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-metric-num text-metric-num text-on-surface font-bold">
                        103 / 115
                      </span>
                      <span className="font-body-sm text-body-sm text-tertiary font-semibold">
                        89.5%
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant mt-2">
                      12 metrics pending DVV counter-signatures
                    </p>
                  </div>

                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        NBA Tier-I Programs
                      </span>
                      <span className="material-symbols-outlined text-primary text-[20px]">
                        account_tree
                      </span>
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-metric-num text-metric-num text-on-surface font-bold">
                        09 / 11
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant">
                        6-Yr Accredited
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant mt-2">
                      CSE &amp; ECE SAR renewal due Nov 30
                    </p>
                  </div>

                  <div className="p-space-lg rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs">
                    <div className="flex items-center justify-between text-on-surface-variant">
                      <span className="font-label-sm text-label-sm uppercase tracking-wider">
                        Peer Team Window
                      </span>
                      <span className="material-symbols-outlined text-error text-[20px]">
                        schedule
                      </span>
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-metric-num text-metric-num text-error font-bold">
                        18 Days
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant">
                        Remaining
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant mt-2">
                      IIQA locked · DVV freezing on Oct 29
                    </p>
                  </div>
                </div>

                {/* 7 Criteria Readiness Matrix */}
                <div className="bg-surface-container-lowest rounded-lg border border-surface-container shadow-xs overflow-hidden">
                  <div className="p-space-lg border-b border-surface-container flex items-center justify-between">
                    <div>
                      <h2 className="font-title-md text-title-md font-bold text-on-surface">
                        NAAC 7-Criteria Weighted Readiness Breakdown
                      </h2>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Click any criterion row to inspect evidentiary folders or remediate gaps.
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveScreen('submissions-my-records')}
                      className="px-space-md py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-primary font-label-md text-label-md font-semibold cursor-pointer"
                    >
                      Open Full Repository
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                          <th className="py-3 px-space-lg">Criterion</th>
                          <th className="py-3 px-space-md">Lead Owner</th>
                          <th className="py-3 px-space-md">Weightage</th>
                          <th className="py-3 px-space-md">Verified Files</th>
                          <th className="py-3 px-space-md">Simulated GPA</th>
                          <th className="py-3 px-space-md">Status</th>
                          <th className="py-3 px-space-lg text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container font-body-md text-body-md">
                        {SUBMISSIONS_RECORDS.map((rec) => (
                          <tr
                            key={rec.id}
                            className="hover:bg-surface-container-low/60 transition-colors"
                          >
                            <td className="py-3.5 px-space-lg">
                              <div className="font-semibold text-on-surface">{rec.criterion}</div>
                              <div className="font-body-sm text-body-sm text-on-surface-variant">
                                {rec.title}
                              </div>
                            </td>
                            <td className="py-3.5 px-space-md">
                              <div className="font-label-md text-label-md text-on-surface">
                                {rec.owner}
                              </div>
                              <div className="font-body-sm text-body-sm text-on-surface-variant">
                                {rec.department}
                              </div>
                            </td>
                            <td className="py-3.5 px-space-md font-mono font-semibold">
                              {rec.weightage} pts
                            </td>
                            <td className="py-3.5 px-space-md font-mono">{rec.filesCount} PDFs</td>
                            <td className="py-3.5 px-space-md font-mono font-bold text-primary">
                              {rec.currentScore.toFixed(2)} / {rec.maxScore.toFixed(1)}
                            </td>
                            <td className="py-3.5 px-space-md">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded font-label-sm text-label-sm font-semibold ${
                                  rec.status === 'Verified'
                                    ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                                    : rec.status === 'Action Needed'
                                    ? 'bg-error-container text-on-error-container'
                                    : 'bg-secondary-fixed text-on-secondary-fixed'
                                }`}
                              >
                                {rec.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-space-lg text-right">
                              <button
                                onClick={() => setActiveScreen('gaps-and-requirements')}
                                className="px-3 py-1 rounded bg-surface-container hover:bg-primary hover:text-on-primary text-primary font-label-md text-label-md font-semibold transition-colors cursor-pointer"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 4: COLLEGE OVERVIEW                                            */}
            {/* ===================================================================== */}
            {activeScreen === 'college-overview' && (
              <div className="flex flex-col w-full gap-space-xl">
                <div>
                  <div className="flex items-center gap-space-xs font-label-md text-label-md text-on-surface-variant mb-1">
                    <span>Institution Profile</span>
                    <span>/</span>
                    <span className="text-primary font-semibold">IIQA &amp; AISHE Master Data</span>
                  </div>
                  <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                    {profileData.instituteName} ({profileData.state})
                  </h1>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    Institute of National Importance · AISHE Code: {profileData.aisheCode} · UGC
                    2(f) &amp; 12(B) Recognized
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
                  <div className="lg:col-span-2 bg-surface-container-lowest p-space-lg rounded-lg border border-surface-container flex flex-col gap-space-md">
                    <h2 className="font-title-md text-title-md font-bold text-on-surface border-b border-surface-container pb-2">
                      Statutory &amp; Academic Enrolment Baseline (AY 2025-26)
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-space-md">
                      <div className="p-space-md rounded bg-surface-container-low">
                        <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                          Sanctioned Faculty
                        </span>
                        <div className="font-metric-num text-metric-num font-bold text-primary mt-1">
                          392
                        </div>
                        <span className="font-body-sm text-body-sm text-tertiary">
                          368 in-position (93.8%)
                        </span>
                      </div>
                      <div className="p-space-md rounded bg-surface-container-low">
                        <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                          Full-Time PhD Faculty
                        </span>
                        <div className="font-metric-num text-metric-num font-bold text-primary mt-1">
                          354
                        </div>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          96.2% Doctorate Cadre
                        </span>
                      </div>
                      <div className="p-space-md rounded bg-surface-container-low">
                        <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                          Total Enrolment
                        </span>
                        <div className="font-metric-num text-metric-num font-bold text-primary mt-1">
                          6,840
                        </div>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          UG: 4,210 · PG: 1,680 · PhD: 950
                        </span>
                      </div>
                      <div className="p-space-md rounded bg-surface-container-low">
                        <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                          Campus Built-up Area
                        </span>
                        <div className="font-metric-num text-metric-num font-bold text-on-surface mt-1">
                          295.3 Ac
                        </div>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          100% Wi-Fi 6 &amp; 10Gbps NKN
                        </span>
                      </div>
                      <div className="p-space-md rounded bg-surface-container-low">
                        <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                          Extramural R&amp;D Grants
                        </span>
                        <div className="font-metric-num text-metric-num font-bold text-on-surface mt-1">
                          ₹84.6 Cr
                        </div>
                        <span className="font-body-sm text-body-sm text-tertiary">
                          148 Active Sponsored Projects
                        </span>
                      </div>
                      <div className="p-space-md rounded bg-surface-container-low">
                        <span className="font-label-sm text-label-sm uppercase text-on-surface-variant">
                          Scopus / WoS Indexed
                        </span>
                        <div className="font-metric-num text-metric-num font-bold text-on-surface mt-1">
                          4,912
                        </div>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          Last 5 Assessment Years
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-surface-container-lowest p-space-lg rounded-lg border border-surface-container flex flex-col justify-between">
                    <div>
                      <h2 className="font-title-md text-title-md font-bold text-on-surface border-b border-surface-container pb-2">
                        IQAC Steering Committee
                      </h2>
                      <div className="divide-y divide-surface-container mt-2">
                        <div className="py-2.5 flex items-center justify-between">
                          <div>
                            <div className="font-label-md text-label-md font-semibold">
                              {profileData.displayName}
                            </div>
                            <div className="font-body-sm text-body-sm text-on-surface-variant">
                              {profileData.designation}
                            </div>
                          </div>
                          <span className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed">
                            DSC Active
                          </span>
                        </div>
                        <div className="py-2.5 flex items-center justify-between">
                          <div>
                            <div className="font-label-md text-label-md font-semibold">
                              Dr. S. Nair
                            </div>
                            <div className="font-body-sm text-body-sm text-on-surface-variant">
                              IQAC Coordinator
                            </div>
                          </div>
                          <span className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed">
                            DSC Active
                          </span>
                        </div>
                        <div className="py-2.5 flex items-center justify-between">
                          <div>
                            <div className="font-label-md text-label-md font-semibold">
                              Dr. Meera Iyer
                            </div>
                            <div className="font-body-sm text-body-sm text-on-surface-variant">
                              NAAC DVV Nodal Officer
                            </div>
                          </div>
                          <span className="font-label-sm text-label-sm px-2 py-0.5 rounded bg-secondary-fixed text-on-secondary-fixed">
                            Lead Auditor
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => setActiveScreen('institutional-profile')}
                      className="mt-4 w-full py-2 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer hover:bg-primary-container transition-colors"
                    >
                      Manage Institutional Profile
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 5: SUBMISSIONS & RECORDS                                       */}
            {/* ===================================================================== */}
            {activeScreen === 'submissions-my-records' && (
              <div className="flex flex-col w-full gap-space-xl">
                <div className="flex flex-wrap items-center justify-between gap-space-md">
                  <div>
                    <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                      Submissions &amp; Evidentiary Records
                    </h1>
                    <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                      Central repository of 617 digitally signed SSR annexures, ERP ledgers, and
                      geo-tagged media files.
                    </p>
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="h-10 px-space-md rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">upload_file</span>
                    <span>Upload New Evidence Bundle</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
                  {SUBMISSIONS_RECORDS.map((rec) => (
                    <div
                      key={rec.id}
                      className="bg-surface-container-lowest p-space-lg rounded-lg border border-surface-container flex flex-col justify-between hover:shadow-md transition-shadow"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-label-sm text-label-sm font-mono px-2 py-0.5 rounded bg-surface-container text-primary font-bold">
                            Key Indicators {rec.code}
                          </span>
                          <span
                            className={`font-label-sm text-label-sm px-2 py-0.5 rounded font-semibold ${
                              rec.status === 'Verified'
                                ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                                : rec.status === 'Action Needed'
                                ? 'bg-error-container text-on-error-container'
                                : 'bg-secondary-fixed text-on-secondary-fixed'
                            }`}
                          >
                            {rec.status}
                          </span>
                        </div>
                        <h3 className="font-title-md text-title-md font-bold text-on-surface">
                          {rec.criterion}
                        </h3>
                        <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                          {rec.title}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-surface-container flex items-center justify-between font-body-sm text-body-sm">
                        <div>
                          <span className="text-on-surface-variant">Owner: </span>
                          <span className="font-semibold text-on-surface">{rec.owner}</span>
                        </div>
                        <button
                          onClick={() => {
                            showToast(`Opened ${rec.filesCount} verified files in ${rec.criterion}`);
                            setActiveScreen('gaps-and-requirements');
                          }}
                          className="text-secondary font-semibold hover:underline cursor-pointer"
                        >
                          {rec.filesCount} Files →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 6: VERIFICATION QUEUE                                          */}
            {/* ===================================================================== */}
            {activeScreen === 'verification-queue' && (
              <div className="flex flex-col w-full gap-space-xl">
                <div className="flex flex-wrap items-center justify-between gap-space-md">
                  <div>
                    <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                      IQAC &amp; Dean Verification Queue
                    </h1>
                    <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                      Automated AI DVV pre-screening and digital counter-signature workflow.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setVerificationQueue((prev) =>
                        prev.map((item) =>
                          item.dvvCheck === 'Passed' ? { ...item, status: 'Approved' } : item
                        )
                      );
                      showToast(
                        'Batch-approved all DVV Passed evidence packages with Principal DSC.'
                      );
                    }}
                    className="h-10 px-space-md rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">done_all</span>
                    <span>Approve All DVV-Passed Items</span>
                  </button>
                </div>

                <div className="bg-surface-container-lowest rounded-lg border border-surface-container overflow-hidden">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm uppercase tracking-wider">
                        <th className="py-3.5 px-space-lg">Criterion &amp; Document</th>
                        <th className="py-3.5 px-space-md">Department</th>
                        <th className="py-3.5 px-space-md">AI DVV Pre-Check</th>
                        <th className="py-3.5 px-space-md">Status</th>
                        <th className="py-3.5 px-space-lg text-right">Sign-Off Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container">
                      {verificationQueue.map((vq) => (
                        <tr key={vq.id} className="hover:bg-surface-container-low/60">
                          <td className="py-4 px-space-lg">
                            <div className="flex items-center gap-2">
                              <span className="font-label-sm text-label-sm font-mono px-2 py-0.5 rounded bg-surface-container text-primary font-bold">
                                {vq.code}
                              </span>
                              <span className="font-title-md text-title-md font-semibold text-on-surface">
                                {vq.title}
                              </span>
                            </div>
                            <div className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                              {vq.fileName} ({vq.fileSize}) · Submitted {vq.submittedAt} by{' '}
                              {vq.submittedBy}
                            </div>
                            {vq.flagReason && (
                              <div className="font-label-sm text-label-sm text-error mt-1">
                                DVV Alert: {vq.flagReason}
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-space-md font-body-sm text-body-sm">
                            {vq.department}
                          </td>
                          <td className="py-4 px-space-md">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded font-label-sm text-label-sm font-semibold ${
                                vq.dvvCheck === 'Passed'
                                  ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                                  : 'bg-error-container text-on-error-container'
                              }`}
                            >
                              {vq.dvvCheck} ({vq.aiConfidence}% match)
                            </span>
                          </td>
                          <td className="py-4 px-space-md font-label-md text-label-md font-semibold">
                            {vq.status}
                          </td>
                          <td className="py-4 px-space-lg text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => {
                                  setVerificationQueue((prev) =>
                                    prev.map((item) =>
                                      item.id === vq.id ? { ...item, status: 'Approved' } : item
                                    )
                                  );
                                  showToast(`Signed & approved ${vq.code} (${vq.fileName})`);
                                }}
                                className="px-3 py-1 rounded bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container cursor-pointer"
                              >
                                Counter-Sign
                              </button>
                              <button
                                onClick={() => {
                                  setVerificationQueue((prev) =>
                                    prev.map((item) =>
                                      item.id === vq.id ? { ...item, status: 'Rejected' } : item
                                    )
                                  );
                                  showToast(
                                    `Returned ${vq.code} to ${vq.submittedBy} for revision.`
                                  );
                                }}
                                className="px-3 py-1 rounded bg-surface-container text-error font-label-sm text-label-sm font-semibold hover:bg-error-container cursor-pointer"
                              >
                                Return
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

            {/* ===================================================================== */}
            {/* SCREEN 7: ACCREDITATION PATHWAY                                       */}
            {/* ===================================================================== */}
            {activeScreen === 'accreditation-pathways' && (
              <div className="flex flex-col w-full gap-space-xl">
                <div>
                  <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                    NAAC Cycle 3 &amp; NBA Tier-I Accreditation Pathway
                  </h1>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    End-to-end milestone tracker from IIQA submission to Peer Team Visit.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter">
                  {[
                    {
                      step: 'Stage 01 · Completed',
                      title: 'IIQA & AISHE Sync',
                      desc: 'Institutional Information for Quality Assessment approved by NAAC portal.',
                      date: 'Aug 14, 2026',
                      done: true,
                    },
                    {
                      step: 'Stage 02 · Completed',
                      title: 'SSR Quantitative Locking',
                      desc: '103 of 115 QIF indicators populated with ERP & audited financial statements.',
                      date: 'Sep 28, 2026',
                      done: true,
                    },
                    {
                      step: 'Stage 03 · Active Stage',
                      title: 'DVV Clarification Window',
                      desc: 'Closing 12 missing evidentiary requirements and geo-tagged laboratory checks.',
                      date: 'Due Oct 29, 2026',
                      done: false,
                    },
                    {
                      step: 'Stage 04 · Upcoming',
                      title: 'Peer Team Onsite Visit',
                      desc: '3-day physical inspection & SSS live validation across 14 departments.',
                      date: 'Nov 18–20, 2026',
                      done: false,
                    },
                  ].map((st, idx) => (
                    <div
                      key={idx}
                      className={`p-space-lg rounded-lg border flex flex-col justify-between ${
                        st.done
                          ? 'bg-surface-container-lowest border-surface-container'
                          : idx === 2
                          ? 'bg-primary text-on-primary border-primary'
                          : 'bg-surface-container-low border-surface-container'
                      }`}
                    >
                      <div>
                        <span
                          className={`font-label-sm text-label-sm uppercase tracking-wider ${
                            idx === 2 ? 'text-tertiary-fixed' : 'text-secondary font-bold'
                          }`}
                        >
                          {st.step}
                        </span>
                        <h3 className="font-title-md text-title-md font-bold mt-2">{st.title}</h3>
                        <p
                          className={`font-body-sm text-body-sm mt-2 ${
                            idx === 2 ? 'text-primary-fixed' : 'text-on-surface-variant'
                          }`}
                        >
                          {st.desc}
                        </p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between font-label-sm text-label-sm">
                        <span>{st.date}</span>
                        <button
                          onClick={() => setActiveScreen('gaps-and-requirements')}
                          className="underline cursor-pointer"
                        >
                          View Checklist
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 8: REPORTS & EXPORT                                            */}
            {/* ===================================================================== */}
            {activeScreen === 'reports-and-export' && (
              <div className="flex flex-col w-full gap-space-xl">
                <div>
                  <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                    Regulatory Reports &amp; DVV Export Packages
                  </h1>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    Generate compliant NAAC SSR PDFs, NBA SAR tables, and DVV clarification
                    archives.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter">
                  {[
                    {
                      title: 'Complete Self-Study Report (SSR v4.2)',
                      meta: 'PDF · 418 Pages · Digitally Signed',
                      desc: 'Includes Executive Summary, SWOC analysis, QlM essays, and QnM data templates across all 7 criteria.',
                    },
                    {
                      title: 'NAAC DVV Gap & Deficiency Audit',
                      meta: 'CSV / XLSX · 12 Open Discrepancies',
                      desc: 'Department-wise breakdown of missing counter-signatures, geo-tagged photo alerts, and CGPA penalty weights.',
                    },
                    {
                      title: 'NBA Tier-I SAR Attainment Dossier',
                      meta: 'ZIP Bundle · CO-PO-PSO Matrices',
                      desc: 'Contains 3-year SFR calculations, faculty retention logs, and direct/indirect attainment sheets.',
                    },
                  ].map((rep, idx) => (
                    <div
                      key={idx}
                      className="bg-surface-container-lowest p-space-lg rounded-lg border border-surface-container flex flex-col justify-between"
                    >
                      <div>
                        <span className="font-label-sm text-label-sm text-secondary uppercase font-bold">
                          {rep.meta}
                        </span>
                        <h3 className="font-title-md text-title-md font-bold text-on-surface mt-1">
                          {rep.title}
                        </h3>
                        <p className="font-body-sm text-body-sm text-on-surface-variant mt-2">
                          {rep.desc}
                        </p>
                      </div>
                      <button
                        onClick={handleExportGapAudit}
                        className="mt-4 w-full py-2 rounded bg-surface-container hover:bg-primary hover:text-on-primary text-primary font-label-md text-label-md font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">file_download</span>
                        <span>Download Package</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 9: SETTINGS                                                    */}
            {/* ===================================================================== */}
            {activeScreen === 'platform-settings' && (
              <div className="flex flex-col w-full gap-space-xl max-w-3xl">
                <div>
                  <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                    Platform &amp; Compliance Engine Settings
                  </h1>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    Configure ERP auto-sync intervals, DSC e-mudhra signature tokens, and DVV
                    threshold alerts.
                  </p>
                </div>

                <div className="bg-surface-container-lowest p-space-lg rounded-lg border border-surface-container flex flex-col gap-space-md">
                  <div className="flex items-center justify-between py-2 border-b border-surface-container">
                    <div>
                      <div className="font-title-md text-title-md font-semibold">
                        Samarth ERP &amp; IRINS Auto-Sync
                      </div>
                      <div className="font-body-sm text-body-sm text-on-surface-variant">
                        Automatically pull faculty Scopus publications and sanctioned post ratios
                        every 15 minutes.
                      </div>
                    </div>
                    <button
                      onClick={() => showToast('ERP Auto-Sync configuration saved.')}
                      className="px-space-md py-1.5 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer"
                    >
                      Enabled
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-2 border-b border-surface-container">
                    <div>
                      <div className="font-title-md text-title-md font-semibold">
                        Strict EXIF Geo-Tag Validation
                      </div>
                      <div className="font-body-sm text-body-sm text-on-surface-variant">
                        Reject Criterion 4 infrastructure photographs lacking embedded GPS
                        latitude/longitude coordinates.
                      </div>
                    </div>
                    <button
                      onClick={() => showToast('EXIF Geo-Tag strict rule updated.')}
                      className="px-space-md py-1.5 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer"
                    >
                      Enforced
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* SCREEN 10: HELP & MANUALS                                             */}
            {/* ===================================================================== */}
            {activeScreen === 'compliance-help-desk' && (
              <div className="flex flex-col w-full gap-space-xl max-w-3xl">
                <div>
                  <h1 className="font-headline-lg text-headline-lg font-bold text-on-surface">
                    NAAC &amp; NBA Standard Operating Manuals
                  </h1>
                  <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    Official DVV SOP guidelines, file naming conventions, and IQAC audit checklists.
                  </p>
                </div>

                <div className="bg-surface-container-lowest p-space-lg rounded-lg border border-surface-container flex flex-col gap-space-md">
                  <h3 className="font-title-md text-title-md font-bold text-on-surface">
                    Mandatory DVV Nomenclature Standard
                  </h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    All uploaded PDFs must follow the pattern:{' '}
                    <code className="font-mono bg-surface-container px-1.5 py-0.5 rounded text-primary">
                      [AISHE_CODE]_[FRAMEWORK]_[CRITERIA_CODE]_[DEPT]_[AY].pdf
                    </code>{' '}
                    and carry a valid Registrar or Principal counter-signature on every page.
                  </p>
                  <div>
                    <button
                      onClick={handleExportGapAudit}
                      className="px-space-md py-2 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer"
                    >
                      Download Complete NAAC Cycle 3 SOP Handbook
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* DETAIL SLIDE-OVER / EVIDENCE DRAWER WITH ATTACHED PREVIEW TRIGGER     */}
            {/* ===================================================================== */}
            <div
              className={`fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs transition-opacity duration-300 ${
                drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              }`}
              onClick={closeEvidenceDrawer}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-lg bg-surface-container-lowest h-full shadow-2xl p-space-lg flex flex-col justify-between overflow-y-auto transform transition-transform duration-300 ${
                  drawerOpen ? 'translate-x-0' : 'translate-x-full'
                }`}
              >
                <div className="flex flex-col">
                  {/* Drawer Header */}
                  <div className="flex items-center justify-between pb-space-md mb-space-md">
                    <div className="flex items-center gap-space-sm">
                      <div className="w-8 h-8 rounded bg-primary text-on-primary flex items-center justify-center">
                        <span className="material-symbols-outlined text-[18px]">rule</span>
                      </div>
                      <div>
                        <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">
                          Discrepancy Remediation
                        </span>
                        <h2 className="font-title-md text-title-md font-bold text-on-surface">
                          {selectedItem?.area || 'Faculty Records'}
                        </h2>
                      </div>
                    </div>
                    <button
                      onClick={closeEvidenceDrawer}
                      className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                  </div>

                  {/* Criterion Tag */}
                  <div className="flex items-center justify-between mb-space-md">
                    <div className="flex items-center gap-space-sm">
                      <span className="font-label-sm text-label-sm text-on-surface-variant">
                        Criteria Reference:
                      </span>
                      <span className="font-label-md text-label-md font-mono bg-surface-container px-2 py-0.5 rounded text-primary font-bold">
                        {selectedItem?.code || '2.4.2'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChatOpen(true);
                        handleSendChatMessage(
                          `Draft a formal NAAC DVV IQAC Justification Note for Criterion ${
                            selectedItem?.code || '2.4.2'
                          } (${selectedItem?.area || 'Faculty Records'}): ${
                            selectedItem?.drawerDesc || ''
                          }`
                        );
                      }}
                      className="font-label-sm text-label-sm text-secondary hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">voice_chat</span>
                      <span>Ask AI to Draft Note</span>
                    </button>
                  </div>

                  {/* Issue Description */}
                  <div className="p-space-md rounded bg-error-container/30 mb-space-md">
                    <span className="font-label-sm text-label-sm text-error font-bold uppercase tracking-wider block mb-1">
                      Audit Finding
                    </span>
                    <p className="font-body-sm text-body-sm text-on-surface">
                      {selectedItem?.drawerDesc ||
                        'Evidence documents require direct endorsement by the Principal and HOD before upload to DVV portal.'}
                    </p>
                  </div>

                  {/* Required Document Upload Form */}
                  <div className="flex flex-col gap-space-sm mb-space-md">
                    <div className="flex items-center justify-between">
                      <label className="font-label-md text-label-md font-semibold text-on-surface">
                        Upload Replacement Evidence (PDF)
                      </label>
                      {!uploadedFile && (
                        <button
                          type="button"
                          onClick={handleAttachSampleEvidence}
                          className="font-label-sm text-label-sm text-secondary hover:underline cursor-pointer"
                        >
                          + Attach Sample Signed PDF
                        </button>
                      )}
                    </div>

                    <div
                      onClick={() => drawerFileInputRef.current?.click()}
                      className="p-space-lg rounded bg-surface-container-low flex flex-col items-center justify-center text-center cursor-pointer hover:bg-surface-container transition-colors border border-dashed border-outline-variant"
                    >
                      <span className="material-symbols-outlined text-primary text-[32px] mb-1">
                        upload_file
                      </span>
                      <span className="font-label-md text-label-md font-semibold text-on-surface">
                        {uploadedFile ? 'Replace attached evidence file' : 'Drop completed evidence file here'}
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                        Supports signed PDF or ZIP, max 15MB
                      </span>
                    </div>

                    {/* Attached Evidence Card with Thumbnail / Placeholder Icon & Preview Modal Trigger */}
                    {uploadedFile && (
                      <div className="mt-1 p-space-md rounded-lg bg-surface-container-lowest border border-surface-container shadow-xs flex items-center justify-between gap-space-sm">
                        <div className="flex items-center gap-space-sm min-w-0">
                          {/* Mini PDF Thumbnail / Placeholder Icon */}
                          <div
                            onClick={() => setDocPreviewModalOpen(true)}
                            className="w-12 h-14 rounded bg-surface-container-low border border-outline-variant flex flex-col items-center justify-center shrink-0 cursor-pointer hover:border-secondary transition-colors relative overflow-hidden"
                          >
                            <div className="w-full h-2 bg-primary top-0 absolute"></div>
                            <span
                              className={`material-symbols-outlined text-[22px] ${
                                uploadedFileType === 'pdf' ? 'text-error' : 'text-secondary'
                              }`}
                            >
                              {uploadedFileType === 'pdf' ? 'picture_as_pdf' : 'folder_zip'}
                            </span>
                            <span className="font-label-sm text-[9px] font-mono uppercase text-on-surface-variant">
                              {uploadedFileType}
                            </span>
                          </div>

                          <div className="flex flex-col min-w-0">
                            <span className="font-label-md text-label-md font-semibold text-on-surface truncate">
                              {uploadedFile}
                            </span>
                            <div className="flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant">
                              <span>{uploadedFileSize}</span>
                              <span>·</span>
                              <span className="text-tertiary font-medium">DVV Nomenclature OK</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setDocPreviewModalOpen(true)}
                            className="px-3 py-1.5 rounded bg-secondary/10 hover:bg-secondary text-secondary hover:text-on-secondary font-label-sm text-label-sm font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">visibility</span>
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setUploadedFile(null);
                              setUploadedFileUrl(null);
                            }}
                            aria-label="Remove attached file"
                            className="w-8 h-8 rounded bg-surface-container hover:bg-error-container text-on-surface-variant hover:text-error flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">delete</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Compliance Notes Input */}
                  <div className="flex flex-col gap-space-xs mb-space-md">
                    <label className="font-label-md text-label-md font-semibold text-on-surface">
                      IQAC Justification Note
                    </label>
                    <textarea
                      rows={3}
                      value={justificationText}
                      onChange={(e) => setJustificationText(e.target.value)}
                      placeholder="Enter explanation for DVV peer evaluators..."
                      className="w-full p-2.5 rounded bg-surface-container-low text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary placeholder:text-outline"
                    ></textarea>
                  </div>
                </div>

                {/* Drawer Bottom Actions */}
                <div className="pt-space-md flex items-center justify-end gap-space-sm">
                  <button
                    onClick={closeEvidenceDrawer}
                    className="px-space-md py-2 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={resolveRequirement}
                    className="px-space-lg py-2 rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-bold shadow-sm transition-all cursor-pointer"
                  >
                    Submit for IQAC Sign-off
                  </button>
                </div>
              </div>
            </div>

            {/* ===================================================================== */}
            {/* DOCUMENT PREVIEW MODAL (DISPLAYS PDF THUMBNAIL OR PLACEHOLDER ICON)   */}
            {/* ===================================================================== */}
            {docPreviewModalOpen && uploadedFile && (
              <div
                onClick={() => setDocPreviewModalOpen(false)}
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-surface-container-lowest rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden border border-surface-container flex flex-col"
                >
                  {/* Modal Header */}
                  <div className="px-space-lg py-space-md bg-primary text-on-primary flex items-center justify-between">
                    <div className="flex items-center gap-space-sm">
                      <span className="material-symbols-outlined text-[20px] text-tertiary-fixed">
                        {uploadedFileType === 'pdf' ? 'picture_as_pdf' : 'folder_zip'}
                      </span>
                      <div>
                        <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-fixed-dim block">
                          Evidentiary Document Inspection · Criterion {selectedItem?.code || '2.4.2'}
                        </span>
                        <h3 className="font-title-md text-title-md font-bold text-on-primary truncate max-w-md">
                          {uploadedFile}
                        </h3>
                      </div>
                    </div>
                    <button
                      onClick={() => setDocPreviewModalOpen(false)}
                      className="w-8 h-8 rounded-full bg-primary-container hover:bg-secondary flex items-center justify-center text-on-primary cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                  </div>

                  {/* Modal Body: Live PDF Object or High-Resolution Institutional PDF Sheet Thumbnail + Placeholder Icon */}
                  <div className="p-space-lg bg-surface-container-low flex flex-col items-center justify-center min-h-[380px]">
                    {uploadedFileUrl ? (
                      <iframe
                        src={uploadedFileUrl}
                        title="Evidence PDF Preview"
                        className="w-full h-[380px] rounded border border-outline-variant bg-white"
                      />
                    ) : (
                      /* Realistic A4 PDF Document Thumbnail Sheet with Placeholder Icon & Institutional Seal */
                      <div className="w-full max-w-md bg-surface-container-lowest rounded-lg shadow-md border border-outline-variant p-space-lg flex flex-col justify-between relative">
                        {/* Top Institutional Letterhead Simulation */}
                        <div className="border-b border-surface-container pb-3 flex items-start justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded bg-error-container text-on-error-container flex items-center justify-center shrink-0">
                              <span className="material-symbols-outlined text-[24px]">
                                {uploadedFileType === 'pdf' ? 'picture_as_pdf' : 'folder_zip'}
                              </span>
                            </div>
                            <div>
                              <div className="font-label-md text-label-md font-bold text-primary">
                                {profileData.instituteName}
                              </div>
                              <div className="font-label-sm text-label-sm text-on-surface-variant">
                                AISHE: {profileData.aisheCode} · {profileData.state}
                              </div>
                            </div>
                          </div>
                          <span className="font-label-sm text-label-sm font-mono px-2 py-0.5 rounded bg-surface-container text-on-surface font-bold">
                            {selectedItem?.code || '2.4.2'}
                          </span>
                        </div>

                        {/* Center PDF Thumbnail Content & Placeholder Icon */}
                        <div className="my-5 p-space-md rounded bg-surface-container-low/70 border border-dashed border-outline-variant flex flex-col items-center text-center">
                          <div className="w-14 h-14 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-2">
                            <span className="material-symbols-outlined text-[32px]">
                              {uploadedFileType === 'pdf' ? 'description' : 'inventory_2'}
                            </span>
                          </div>
                          <span className="font-label-md text-label-md font-bold text-on-surface">
                            {uploadedFile}
                          </span>
                          <span className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                            {selectedItem?.area || 'Faculty Records'} — Statutory DVV Annexure
                          </span>

                          {/* Simulated Document Lines */}
                          <div className="w-full mt-4 space-y-2 text-left">
                            <div className="h-2 w-full bg-surface-container-highest rounded"></div>
                            <div className="h-2 w-5/6 bg-surface-container-highest rounded"></div>
                            <div className="h-2 w-4/6 bg-surface-container-highest rounded"></div>
                          </div>
                        </div>

                        {/* Bottom Digital Signature Stamp */}
                        <div className="pt-3 border-t border-surface-container flex items-center justify-between text-label-sm font-label-sm">
                          <div className="flex flex-col">
                            <span className="text-on-surface-variant">Uploaded By:</span>
                            <span className="font-semibold text-on-surface">
                              {profileData.displayName} ({profileData.employeeOrStudentId})
                            </span>
                          </div>
                          <div className="px-2.5 py-1 rounded bg-tertiary-fixed text-on-tertiary-fixed flex items-center gap-1 font-bold">
                            <span className="material-symbols-outlined text-[14px]">verified</span>
                            <span>e-Sign Ready</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Modal Footer */}
                  <div className="px-space-lg py-space-md bg-surface-container-lowest border-t border-surface-container flex items-center justify-between">
                    <div className="font-body-sm text-body-sm text-on-surface-variant">
                      File size: <strong>{uploadedFileSize}</strong> · Format:{' '}
                      <strong className="uppercase">{uploadedFileType}</strong>
                    </div>
                    <div className="flex items-center gap-space-sm">
                      <button
                        onClick={() => drawerFileInputRef.current?.click()}
                        className="px-space-md py-1.5 rounded bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-medium cursor-pointer"
                      >
                        Replace File
                      </button>
                      <button
                        onClick={() => setDocPreviewModalOpen(false)}
                        className="px-space-md py-1.5 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer"
                      >
                        Done Inspecting
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* MULTI-TURN GEMINI COMPLIANCE CHATBOT WIDGET                           */}
            {/* ===================================================================== */}
            <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end">
              {chatOpen && (
                <div className="mb-3 w-[380px] sm:w-[420px] h-[520px] bg-surface-container-lowest rounded-xl shadow-2xl border border-surface-container flex flex-col overflow-hidden">
                  {/* Chatbot Header */}
                  <div className="p-space-md bg-primary text-on-primary flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded bg-secondary flex items-center justify-center text-on-secondary">
                          <span className="material-symbols-outlined text-[16px]">voice_chat</span>
                        </div>
                        <div>
                          <h3 className="font-label-md text-label-md font-bold text-on-primary leading-tight">
                            AccrediCheck Gemini Advisor
                          </h3>
                          <span className="font-label-sm text-[10px] text-primary-fixed-dim block">
                            Multi-Turn NAAC &amp; NBA Compliance Assistant
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => setChatOpen(false)}
                        className="w-7 h-7 rounded hover:bg-primary-container flex items-center justify-center text-primary-fixed cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    </div>

                    {/* Model Tier & Role Selector Bar */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-primary-container">
                      <div className="flex items-center gap-1 bg-primary-container/70 p-0.5 rounded">
                        <button
                          type="button"
                          onClick={() => setChatModelMode('fast')}
                          className={`px-2 py-0.5 rounded font-label-sm text-[10px] cursor-pointer transition-colors ${
                            chatModelMode === 'fast'
                              ? 'bg-secondary text-on-secondary font-bold'
                              : 'text-primary-fixed hover:text-white'
                          }`}
                          title="gemini-3.1-flash-lite (Fast responses)"
                        >
                          Fast (Lite)
                        </button>
                        <button
                          type="button"
                          onClick={() => setChatModelMode('general')}
                          className={`px-2 py-0.5 rounded font-label-sm text-[10px] cursor-pointer transition-colors ${
                            chatModelMode === 'general'
                              ? 'bg-secondary text-on-secondary font-bold'
                              : 'text-primary-fixed hover:text-white'
                          }`}
                          title="gemini-3.8-flash (General compliance tasks)"
                        >
                          General (Flash)
                        </button>
                        <button
                          type="button"
                          onClick={() => setChatModelMode('complex')}
                          className={`px-2 py-0.5 rounded font-label-sm text-[10px] cursor-pointer transition-colors ${
                            chatModelMode === 'complex'
                              ? 'bg-secondary text-on-secondary font-bold'
                              : 'text-primary-fixed hover:text-white'
                          }`}
                          title="gemini-3.1-pro-preview (Complex SAR/SSR reasoning)"
                        >
                          Deep (Pro 3.1)
                        </button>
                      </div>

                      <select
                        value={chatPersona}
                        onChange={(e) => setChatPersona(e.target.value)}
                        className="bg-primary-container text-primary-fixed font-label-sm text-[10px] px-1.5 py-1 rounded focus:outline-none cursor-pointer"
                      >
                        <option value="NAAC DVV & NBA SAR Auditor">Role: DVV Auditor</option>
                        <option value="IQAC Justification Writer">Role: IQAC Writer</option>
                        <option value="NBA CO-PO Attainment Analyst">Role: NBA SAR Analyst</option>
                      </select>
                    </div>
                  </div>

                  {/* Scrollable Multi-Turn Message Thread */}
                  <div
                    ref={chatScrollRef}
                    className="flex-1 p-space-md overflow-y-auto space-y-3 bg-surface"
                  >
                    {chatMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.role === 'user' ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-lg px-3 py-2 font-body-sm text-body-sm whitespace-pre-wrap ${
                            msg.role === 'user'
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface-container-lowest text-on-surface border border-surface-container shadow-2xs'
                          }`}
                        >
                          {msg.text}
                        </div>
                        <span className="font-label-sm text-[10px] text-outline mt-0.5 px-1">
                          {msg.role === 'user' ? 'You' : `Advisor · ${msg.modelUsed}`}
                        </span>
                      </div>
                    ))}
                    {chatLoading && (
                      <div className="flex items-center gap-2 text-on-surface-variant font-body-sm text-body-sm">
                        <span className="w-2 h-2 rounded-full bg-secondary animate-ping"></span>
                        <span>Analyzing regulatory criteria...</span>
                      </div>
                    )}
                  </div>

                  {/* Quick Prompt Starters */}
                  <div className="px-space-md py-1.5 bg-surface-container-low border-t border-surface-container flex items-center gap-1.5 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() =>
                        handleSendChatMessage(
                          'How do we resolve Criterion 2.4.2 missing Dean counter-signatures?'
                        )
                      }
                      className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant font-label-sm text-[10px] text-on-surface-variant hover:text-primary whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Fix 2.4.2 Gap
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSendChatMessage(
                          'Draft a DVV justification note for Criterion 4.1.3 IoT Lab geo-tagged photos.'
                        )
                      }
                      className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant font-label-sm text-[10px] text-on-surface-variant hover:text-primary whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Draft 4.1.3 Note
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSendChatMessage(
                          'How can we recover the -0.24 CGPA penalty before the peer visit?'
                        )
                      }
                      className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant font-label-sm text-[10px] text-on-surface-variant hover:text-primary whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Recover -0.24 CGPA
                    </button>
                  </div>

                  {/* Chat Input Bar */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendChatMessage();
                    }}
                    className="p-space-sm bg-surface-container-lowest border-t border-surface-container flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask about NAAC/NBA criteria or DVV..."
                      className="flex-1 h-9 px-3 rounded bg-surface-container-low text-on-surface font-body-sm text-body-sm focus:outline-none focus:ring-1 focus:ring-secondary"
                    />
                    <button
                      type="submit"
                      disabled={chatLoading || !chatInput.trim()}
                      className="h-9 px-3 rounded bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold flex items-center justify-center disabled:opacity-50 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">send</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Floating Launcher Button */}
              <button
                onClick={() => setChatOpen((prev) => !prev)}
                className="h-12 px-4 rounded-full bg-primary hover:bg-primary-container text-on-primary shadow-xl flex items-center gap-2 font-label-md text-label-md font-bold cursor-pointer transition-transform active:scale-95"
              >
                <span className="material-symbols-outlined text-[20px]">voice_chat</span>
                <span>{chatOpen ? 'Hide AI Advisor' : 'AI Compliance Chat'}</span>
              </button>
            </div>

            {/* ===================================================================== */}
            {/* NOTIFY HODs MODAL                                                     */}
            {/* ===================================================================== */}
            {notifyModalOpen && (
              <div
                onClick={() => setNotifyModalOpen(false)}
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-surface-container-lowest rounded-lg shadow-2xl max-w-md w-full p-space-lg border border-surface-container"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary">send</span>
                      <h3 className="font-title-md text-title-md font-bold text-on-surface">
                        Dispatch Compliance Alerts to HODs
                      </h3>
                    </div>
                    <button
                      onClick={() => setNotifyModalOpen(false)}
                      className="text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                  </div>

                  <p className="font-body-sm text-body-sm text-on-surface-variant mt-3">
                    Send priority DVV deficiency reminders via institutional email and SMS to
                    assigned Department Leads:
                  </p>

                  <div className="mt-3 space-y-2 max-h-48 overflow-y-auto bg-surface-container-low p-2.5 rounded">
                    <div className="flex items-center justify-between font-body-sm text-body-sm">
                      <span className="font-semibold">Dr. Meera Iyer (CSE)</span>
                      <span className="text-error font-mono">Criterion 2.4.2 (High)</span>
                    </div>
                    <div className="flex items-center justify-between font-body-sm text-body-sm">
                      <span className="font-semibold">Prof. Arjun Nair (Estate)</span>
                      <span className="text-error font-mono">Criterion 4.1.3 (High)</span>
                    </div>
                    <div className="flex items-center justify-between font-body-sm text-body-sm">
                      <span className="font-semibold">Dr. S. Kulkarni (T&amp;P)</span>
                      <span className="text-secondary font-mono">Criterion 5.1.4 (Medium)</span>
                    </div>
                    <div className="flex items-center justify-between font-body-sm text-body-sm">
                      <span className="font-semibold">Dr. Anand Verma (R&amp;D)</span>
                      <span className="text-secondary font-mono">Criterion 3.4.5 (Medium)</span>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-end gap-2">
                    <button
                      onClick={() => setNotifyModalOpen(false)}
                      className="px-space-md py-1.5 rounded bg-surface-container text-on-surface font-label-md text-label-md cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        setNotifyModalOpen(false);
                        showToast('Direct compliance alerts sent to respective department heads.');
                      }}
                      className="px-space-md py-1.5 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer"
                    >
                      Send Priority Alerts
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ===================================================================== */}
            {/* DETAILED VELOCITY LOG MODAL                                           */}
            {/* ===================================================================== */}
            {velocityModalOpen && (
              <div
                onClick={() => setVelocityModalOpen(false)}
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-surface-container-lowest rounded-lg shadow-2xl max-w-lg w-full p-space-lg border border-surface-container"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-secondary">donut_large</span>
                      <h3 className="font-title-md text-title-md font-bold text-on-surface">
                        Cycle 3 Weekly Evidence Resolution Log
                      </h3>
                    </div>
                    <button
                      onClick={() => setVelocityModalOpen(false)}
                      className="text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                  </div>

                  <div className="mt-3 divide-y divide-surface-container font-body-sm text-body-sm">
                    <div className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-on-surface">Week 5 (Current)</span>
                        <p className="text-on-surface-variant">
                          82% target velocity · 9 files signed by Principal
                        </p>
                      </div>
                      <span className="font-mono font-bold text-tertiary">+9 Resolved</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-on-surface">Week 4</span>
                        <p className="text-on-surface-variant">
                          68% target velocity · Criterion 3 &amp; 6 annexures
                        </p>
                      </div>
                      <span className="font-mono font-bold text-primary">+7 Resolved</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-on-surface">Week 3</span>
                        <p className="text-on-surface-variant">
                          44% target velocity · Library ILMS &amp; Placement logs
                        </p>
                      </div>
                      <span className="font-mono font-bold text-primary">+4 Resolved</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-on-surface">Weeks 1–2</span>
                        <p className="text-on-surface-variant">
                          Initial IIQA baseline &amp; BoS curricular uploads
                        </p>
                      </div>
                      <span className="font-mono font-bold text-primary">+6 Resolved</span>
                    </div>
                  </div>

                  <div className="mt-4 flex justify-end">
                    <button
                      onClick={() => setVelocityModalOpen(false)}
                      className="px-space-md py-1.5 rounded bg-primary text-on-primary font-label-md text-label-md font-semibold cursor-pointer"
                    >
                      Close Log
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Notification Toast Simulation */}
            {toastMessage && (
              <div className="fixed bottom-20 right-6 z-50 bg-surface-container-highest text-on-surface shadow-xl rounded px-space-md py-3 flex items-center gap-space-sm transition-all border border-outline-variant">
                <span className="material-symbols-outlined text-tertiary">check_circle</span>
                <span className="font-body-sm text-body-sm font-semibold">{toastMessage}</span>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
