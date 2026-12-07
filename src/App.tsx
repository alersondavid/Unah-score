import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookCheck,
  CalendarRange,
  Check,
  Clock,
  Compass,
  FileSpreadsheet,
  HelpCircle,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Moon,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { AppLoadingSplash } from './components/AppLoadingSplash';
import type {
  SyncVoaeInput,
  SyncVoaeResponse,
  VoaeActivitySummary,
} from './components/Art140Card';
import {
  AuthView,
  type InstitutionalLoginResult,
  type InternalAuthLoginResult,
  type UnifiedUnahExtractionPayload,
} from './components/AuthView';
import { CampusImportModal } from './components/CampusImportModal';
import { CampusLookupModal } from './components/CampusLookupModal';
import { CourseFormModal } from './components/CourseFormModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FacultyEmblem } from './components/FacultyEmblem';
import { FacultyImageModal } from './components/FacultyImageModal';
import { GradeModal } from './components/GradeModal';
import { PensumUploadModal } from './components/PensumUploadModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import type { QrProfileExtractedInfo } from './components/QrEnrollmentPanel';
import {
  UnahLinkModal,
  type UnifiedSyncCompletedPayload,
} from './components/UnahLinkModal';
import { resolveCareerVisualIdentity } from './data/careerLogos';
import {
  resolveBuiltInFacultyPlan,
  SAMPLE_PENSUMS,
  type SampleCourseSeed,
} from './data/samplePensums';
import { useTheme } from './hooks/useTheme';
import {
  computeFacultyCoursesCoverage,
  createDefaultProfile,
  fetchServerInternalWorkspace,
  loadLocalWorkspaceSnapshot,
  mergeFacultyPlanIntoCourses,
  mergeSyncCoursesIntoList,
  normalizeUniversityAccountNumber,
  normalizeWorkspaceSnapshot,
  saveLocalWorkspaceSnapshot,
  saveServerInternalWorkspace,
  type ImportGradesSummary,
  type InternalWorkspaceSnapshot,
} from './services/internalStorageService';
import {
  computeAcademicStats,
  EMPTY_ART140_HOURS,
  inferCourseType,
  isCourseInProgress,
  sanitizeDocId,
  type Art140Areas,
  type CourseRecord,
  type CourseType,
  type DifficultyLevel,
  type StudyPlanPeriod,
  type TrayectoriaAvatarMode,
  type UserProfile,
  type VoaeActivityRecord,
} from './types/academic';
import {
  reconcileStudyPlanWithCourses,
  type GeneratedPeriodDraft,
} from './utils/studyPlanGenerator';
import { compressImageSourceToDataUrl } from './utils/imageCompression';
import { Art140View } from './views/Art140View';
import { AyudaView } from './views/AyudaView';
import { CourseDifficultyView } from './views/CourseDifficultyView';
import { GradesView } from './views/GradesView';
import { InProgressView } from './views/InProgressView';
import { OverviewView, type OverviewNavTab } from './views/OverviewView';
import { PensumChecklistView } from './views/PensumChecklistView';
import { StudyPlanView } from './views/StudyPlanView';
import { TrayectoriaView } from './views/TrayectoriaView';

type ActiveTab = OverviewNavTab;

interface InternalSession {
  uid: string;
  email: string;
  accountNumber?: string;
  displayName: string;
  authToken?: string;
}

function buildSyncSummaryText(payload: {
  registroSync?: { status: string; message: string };
  campusSync?: { status: string; message: string };
  voaeSync?: { status: string; message: string };
  qrSync?: { status: string; message: string };
}): string {
  const parts: string[] = [];
  if (payload.registroSync?.status === 'synced') parts.push('Registro OK');
  if (payload.campusSync?.status === 'synced') parts.push('Campus OK');
  if (payload.voaeSync?.status === 'synced') parts.push('Art. 140 OK');
  if (payload.qrSync?.status === 'synced') parts.push('QR OK');
  return parts.join(' · ') || 'Sincronización completada';
}

function AuthenticatedWorkspace({
  session,
  pendingExtraction,
  onClearPendingExtraction,
  onLogout,
  isDark,
  onToggleTheme,
}: {
  session: InternalSession;
  pendingExtraction: UnifiedUnahExtractionPayload | null;
  onClearPendingExtraction: () => void;
  onLogout: () => Promise<void>;
  isDark: boolean;
  onToggleTheme: () => void;
}) {
  const uid = session.uid;

  const [profileReady, setProfileReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [plans, setPlans] = useState<StudyPlanPeriod[]>([]);
  const [voaeActivities, setVoaeActivities] = useState<VoaeActivityRecord[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [campusImportOpen, setCampusImportOpen] = useState(false);
  const [unahLinkTab, setUnahLinkTab] = useState<'qr' | 'credentials' | null>(null);
  const [facultyModalTab, setFacultyModalTab] = useState<'unah' | 'carnet' | null>(null);
  const [gradeTarget, setGradeTarget] = useState<CourseRecord | null>(null);
  const [campusLookupTarget, setCampusLookupTarget] = useState<CourseRecord | null>(null);
  const [courseFormOpen, setCourseFormOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseRecord | null>(null);
  const [appSharedCopied, setAppSharedCopied] = useState(false);

  const autoSyncAttemptedUidRef = useRef<string | null>(null);
  const voaeAutoSyncedUidRef = useRef<string | null>(null);
  const lastSyncTimestampRef = useRef<number>(0);
  const extractionAppliedRef = useRef<boolean>(false);
  const facultyBackfilledUidRef = useRef<string | null>(null);

  const coursesRef = useRef<CourseRecord[]>([]);
  coursesRef.current = courses;
  const profileRef = useRef<UserProfile | null>(null);
  profileRef.current = profile;
  const plansRef = useRef<StudyPlanPeriod[]>([]);
  plansRef.current = plans;
  const voaeActivitiesRef = useRef<VoaeActivityRecord[]>([]);
  voaeActivitiesRef.current = voaeActivities;

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (session.authToken) {
      return { Authorization: `Institutional ${session.authToken}` };
    }
    return {};
  }, [session.authToken]);

  const commitWorkspace = useCallback(
    (updater: (prev: InternalWorkspaceSnapshot) => InternalWorkspaceSnapshot) => {
      const base: InternalWorkspaceSnapshot = {
        profile:
          profileRef.current ||
          createDefaultProfile(
            uid,
            session.email,
            session.displayName,
            session.accountNumber || ''
          ),
        courses: coursesRef.current,
        plans: plansRef.current,
        voaeActivities: voaeActivitiesRef.current,
      };
      const nextRaw = updater(base);

      const pendingSignature = (list: CourseRecord[]) =>
        list
          .filter((c) => !c.approved && !isCourseInProgress(c))
          .map((c) => `${c.id}:${c.code}`)
          .sort()
          .join('|');
      const pendingChanged =
        pendingSignature(base.courses) !== pendingSignature(nextRaw.courses);
      const plansUntouchedByCaller = nextRaw.plans === base.plans;
      const adjustedPlans =
        nextRaw.plans.length > 0
          ? reconcileStudyPlanWithCourses(uid, nextRaw.courses, nextRaw.plans, {
              forceRebuild: pendingChanged && plansUntouchedByCaller,
            })
          : nextRaw.plans;

      const next: InternalWorkspaceSnapshot = {
        ...nextRaw,
        plans: adjustedPlans,
        updatedAt: new Date().toISOString(),
      };
      profileRef.current = next.profile;
      coursesRef.current = next.courses;
      plansRef.current = next.plans;
      voaeActivitiesRef.current = next.voaeActivities;

      setProfile(next.profile);
      setCourses(next.courses);
      setPlans(next.plans);
      setVoaeActivities(next.voaeActivities);
      saveLocalWorkspaceSnapshot(uid, next);

      void getAuthHeaders().then((headers) => saveServerInternalWorkspace(headers, next));
    },
    [uid, session.email, session.displayName, session.accountNumber, getAuthHeaders]
  );

  // Hydrate internal workspace from local cache and internal server storage
  useEffect(() => {
    let cancelled = false;
    setInitError(null);
    setProfileReady(false);

    const localRaw = loadLocalWorkspaceSnapshot(
      uid,
      session.email,
      session.displayName,
      session.accountNumber || ''
    );
    const localSnap: InternalWorkspaceSnapshot = {
      ...localRaw,
      plans:
        localRaw.plans.length > 0
          ? reconcileStudyPlanWithCourses(uid, localRaw.courses, localRaw.plans)
          : localRaw.plans,
    };
    profileRef.current = localSnap.profile;
    coursesRef.current = localSnap.courses;
    plansRef.current = localSnap.plans;
    voaeActivitiesRef.current = localSnap.voaeActivities;

    setProfile(localSnap.profile);
    setCourses(localSnap.courses);
    setPlans(localSnap.plans);
    setVoaeActivities(localSnap.voaeActivities);

    (async () => {
      try {
        const headers = await getAuthHeaders();
        const serverRaw = await fetchServerInternalWorkspace(headers);
        if (cancelled) return;

        if (serverRaw && serverRaw.profile) {
          const normalizedServer = normalizeWorkspaceSnapshot(
            uid,
            serverRaw,
            session.email,
            session.displayName,
            session.accountNumber || ''
          );
          const serverSnap: InternalWorkspaceSnapshot = {
            ...normalizedServer,
            plans:
              normalizedServer.plans.length > 0
                ? reconcileStudyPlanWithCourses(
                    uid,
                    normalizedServer.courses,
                    normalizedServer.plans
                  )
                : normalizedServer.plans,
          };
          const localTime = localSnap.updatedAt ? Date.parse(localSnap.updatedAt) : 0;
          const serverTime = serverSnap.updatedAt ? Date.parse(serverSnap.updatedAt) : 0;
          const serverHasMore =
            serverSnap.courses.length > localSnap.courses.length ||
            serverTime > localTime ||
            (localSnap.courses.length === 0 && !localSnap.profile.unahLinked && serverSnap.profile.unahLinked);

          if (serverHasMore) {
            profileRef.current = serverSnap.profile;
            coursesRef.current = serverSnap.courses;
            plansRef.current = serverSnap.plans;
            voaeActivitiesRef.current = serverSnap.voaeActivities;

            setProfile(serverSnap.profile);
            setCourses(serverSnap.courses);
            setPlans(serverSnap.plans);
            setVoaeActivities(serverSnap.voaeActivities);
            saveLocalWorkspaceSnapshot(uid, serverSnap);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setInitError(
            err instanceof Error ? err.message : 'No se pudo cargar el almacenamiento interno.'
          );
        }
      } finally {
        if (!cancelled) {
          setProfileReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [uid, session.email, session.displayName, session.accountNumber, getAuthHeaders]);

  const handleSaveUnahSync = useCallback(
    async (payload: UnifiedSyncCompletedPayload) => {
      const currentCourses = coursesRef.current;
      const currentProfile = profileRef.current;

      const incomingAcct = normalizeUniversityAccountNumber(payload.accountNumber);
      const boundAcct = normalizeUniversityAccountNumber(currentProfile?.studentAccountNumber);
      if (incomingAcct && boundAcct && incomingAcct !== boundAcct) {
        throw new Error(
          `Esta cuenta (${session.email || 'actual'}) ya está asignada a la cuenta universitaria ${boundAcct}. Cada cuenta universitaria debe usar su propia sesión.`
        );
      }

      const nextCareer =
        payload.detectedCareer && payload.detectedCareer.trim().length >= 3
          ? payload.detectedCareer.trim()
          : currentProfile?.careerName || 'Carrera UNAH';

      const nextFaculty =
        payload.detectedFaculty && payload.detectedFaculty.trim().length >= 3
          ? payload.detectedFaculty.trim()
          : currentProfile?.facultyName;

      const resolvedVisual = resolveCareerVisualIdentity(
        nextCareer,
        nextFaculty,
        currentProfile?.facultyImageUrl,
        currentProfile?.careerLogoUrl
      );

      const compressedCarnet = payload.carnetImageUrl
        ? await compressImageSourceToDataUrl(payload.carnetImageUrl, 380)
        : '';

      const existingName = (currentProfile?.displayName || '').trim();
      const emailPrefix = (session.email.split('@')[0] || '').trim();
      const acctFallback = incomingAcct ? `Cuenta ${incomingAcct}` : '';
      const shouldUpdateName =
        Boolean(payload.studentName?.trim()) &&
        (!existingName ||
          existingName === 'Estudiante UNAH' ||
          existingName === emailPrefix ||
          existingName === acctFallback ||
          existingName === incomingAcct);

      const registroSynced =
        payload.registroSync?.status === 'synced' || payload.approvedCourses.length > 0;
      const campusSynced =
        payload.campusSync?.status === 'synced' || payload.inProgressCourses.length > 0;
      const syncSummary = buildSyncSummaryText(payload);

      const syncedMergedCourses = mergeSyncCoursesIntoList(
        uid,
        currentCourses,
        payload.approvedCourses || [],
        payload.inProgressCourses || []
      );
      const matchedFacultyPlan = resolveBuiltInFacultyPlan(
        nextCareer === 'Carrera UNAH' ? '' : nextCareer,
        nextFaculty,
        syncedMergedCourses
      );
      const mergedCourses = matchedFacultyPlan
        ? mergeFacultyPlanIntoCourses(uid, syncedMergedCourses, matchedFacultyPlan, {
            replaceNonSynced: false,
          }).courses
        : syncedMergedCourses;
      const finalCareerName =
        nextCareer === 'Carrera UNAH' && matchedFacultyPlan
          ? matchedFacultyPlan.careerName
          : nextCareer;
      const finalFacultyName =
        nextFaculty || matchedFacultyPlan?.faculty || resolvedVisual.facultyDefault || currentProfile?.facultyName || '';
      const finalVisual = resolveCareerVisualIdentity(
        finalCareerName,
        finalFacultyName,
        currentProfile?.facultyImageUrl,
        currentProfile?.careerLogoUrl
      );
      const voaeSyncedNow = Boolean(
        payload.voaeLinked || payload.voaeSync?.status === 'synced' || payload.art140Hours
      );
      const nextVoaeList: VoaeActivityRecord[] =
        Array.isArray(payload.voaeActivities) &&
        (payload.voaeActivities.length > 0 || voaeSyncedNow)
          ? payload.voaeActivities.map((act, idx) => ({
              id: sanitizeDocId(`${act.title}-${act.date}-${idx}`),
              ownerId: uid,
              title: act.title,
              ambit: act.ambit,
              hours: act.hours,
              status: act.status,
              date: act.date,
            }))
          : voaeActivitiesRef.current;

      commitWorkspace((prev) => ({
        ...prev,
        courses: mergedCourses,
        voaeActivities: nextVoaeList,
        profile: {
          ...prev.profile,
          unahLinked: true,
          registroLinked: Boolean(registroSynced || prev.profile.registroLinked),
          campusLinked: Boolean(campusSynced || prev.profile.campusLinked),
          ...(shouldUpdateName && payload.studentName
            ? { displayName: payload.studentName.trim() }
            : {}),
          studentAccountNumber:
            incomingAcct || prev.profile.studentAccountNumber || payload.accountNumber,
          institutionalEmail:
            payload.institutionalEmail || prev.profile.institutionalEmail || session.email,
          ...(compressedCarnet
            ? {
                carnetImageUrl: compressedCarnet,
                trayectoriaAvatarMode: prev.profile.trayectoriaAvatarMode || 'carnet',
              }
            : {}),
          ...(payload.qrProfileUrl ? { qrProfileUrl: payload.qrProfileUrl } : {}),
          careerName: finalCareerName,
          facultyName: finalFacultyName || finalVisual.matchedLabel || prev.profile.facultyName,
          ...(!prev.profile.facultyImageUrl && finalVisual.logoUrl
            ? { facultyImageUrl: finalVisual.logoUrl, careerLogoUrl: finalVisual.logoUrl }
            : {}),
          unahLastSyncAt: payload.syncedAt,
          ...(registroSynced ? { registroLastSyncAt: payload.syncedAt } : {}),
          ...(campusSynced ? { campusLastSyncAt: payload.syncedAt } : {}),
          ...(payload.art140Hours ? { art140Hours: payload.art140Hours } : {}),
          ...(voaeSyncedNow
            ? {
                voaeLinked: true,
                art140LastSyncAt: payload.syncedAt,
              }
            : {}),
          lastSyncSummary: syncSummary,
        },
      }));
      lastSyncTimestampRef.current = Date.now();
    },
    [session.email, uid, commitWorkspace]
  );

  // Apply initial UNAH portal extraction right after institutional login
  useEffect(() => {
    if (!profileReady || !pendingExtraction || extractionAppliedRef.current) return;
    extractionAppliedRef.current = true;

    const applyInitial = async () => {
      try {
        await handleSaveUnahSync({
          accountNumber: pendingExtraction.accountNumber || '',
          institutionalEmail: pendingExtraction.institutionalEmail,
          studentName: pendingExtraction.studentName,
          approvedCourses: pendingExtraction.approvedCourses || [],
          inProgressCourses: pendingExtraction.inProgressCourses || [],
          detectedCareer: pendingExtraction.detectedCareer,
          detectedFaculty: pendingExtraction.detectedFaculty,
          carnetImageUrl: pendingExtraction.carnetImageUrl,
          qrProfileUrl: pendingExtraction.qrProfileUrl,
          art140Hours: pendingExtraction.art140Hours ?? null,
          voaeActivities: pendingExtraction.voaeActivities,
          voaeLinked: pendingExtraction.voaeLinked,
          registroSync: pendingExtraction.registroSync,
          campusSync: pendingExtraction.campusSync,
          voaeSync: pendingExtraction.voaeSync,
          qrSync: pendingExtraction.qrSync,
          syncedAt: pendingExtraction.syncedAt || new Date().toISOString(),
        });
      } catch (err) {
        console.error('Initial extraction apply error:', err);
      } finally {
        onClearPendingExtraction();
      }
    };

    void applyInitial();
  }, [profileReady, pendingExtraction, handleSaveUnahSync, onClearPendingExtraction]);

  const executeUnifiedBackgroundSync = useCallback(
    async (force = false) => {
      const currentProfile = profileRef.current;
      if (!currentProfile || currentProfile.autoSyncEnabled === false) return;

      const hasAnyLink =
        Boolean(currentProfile.unahLinked) ||
        Boolean(currentProfile.voaeLinked) ||
        Boolean(currentProfile.qrProfileUrl);
      if (!hasAnyLink) return;

      const elapsed = Date.now() - lastSyncTimestampRef.current;
      if (!force && lastSyncTimestampRef.current > 0 && elapsed < 10 * 60 * 1000) {
        return;
      }

      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/unah/sync-all', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            ...headers,
          },
          body: JSON.stringify({
            qrProfileUrl: currentProfile.qrProfileUrl || '',
            existingCourses: coursesRef.current.map((c) => ({ code: c.code, name: c.name })),
          }),
        });
        if (!resp.ok) return;

        const data = (await resp.json()) as UnifiedUnahExtractionPayload;
        if (data.ok) {
          await handleSaveUnahSync({
            accountNumber: data.accountNumber || currentProfile.studentAccountNumber || '',
            institutionalEmail: data.institutionalEmail,
            studentName: data.studentName,
            approvedCourses: data.approvedCourses || [],
            inProgressCourses: data.inProgressCourses || [],
            detectedCareer: data.detectedCareer,
            detectedFaculty: data.detectedFaculty,
            carnetImageUrl: data.carnetImageUrl,
            qrProfileUrl: data.qrProfileUrl,
            art140Hours: data.art140Hours ?? null,
            voaeActivities: data.voaeActivities,
            voaeLinked: data.voaeLinked,
            registroSync: data.registroSync,
            campusSync: data.campusSync,
            voaeSync: data.voaeSync,
            qrSync: data.qrSync,
            syncedAt: data.syncedAt || new Date().toISOString(),
          });
        }
      } catch {
        // Silent background sync: never blocks UI if UNAH portals time out
      }
    },
    [getAuthHeaders, handleSaveUnahSync]
  );

  // Automatic initial + 15-minute periodic + tab-focus background sync
  useEffect(() => {
    if (!profileReady) return;
    if (autoSyncAttemptedUidRef.current !== uid) {
      autoSyncAttemptedUidRef.current = uid;
      if (pendingExtraction) {
        lastSyncTimestampRef.current = Date.now();
      } else {
        void executeUnifiedBackgroundSync(false);
      }
    }

    const intervalId = window.setInterval(() => {
      void executeUnifiedBackgroundSync(false);
    }, 15 * 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void executeUnifiedBackgroundSync(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [uid, profileReady, executeUnifiedBackgroundSync]);

  // One-time backfill per session so already-linked workspaces include all classes of their faculty
  useEffect(() => {
    if (!profileReady) return;
    if (facultyBackfilledUidRef.current === uid) return;
    facultyBackfilledUidRef.current = uid;

    const currentProfile = profileRef.current;
    const currentCourses = coursesRef.current;
    const plan = resolveBuiltInFacultyPlan(
      currentProfile?.careerName === 'Carrera UNAH' ? '' : currentProfile?.careerName,
      currentProfile?.facultyName,
      currentCourses
    );
    if (!plan) return;

    const cov = computeFacultyCoursesCoverage(uid, currentCourses, plan);
    if (cov.missingCount > 0) {
      commitWorkspace((prev) => ({
        ...prev,
        courses: mergeFacultyPlanIntoCourses(uid, prev.courses, plan, {
          replaceNonSynced: false,
        }).courses,
        profile: {
          ...prev.profile,
          careerName:
            prev.profile.careerName && prev.profile.careerName !== 'Carrera UNAH'
              ? prev.profile.careerName
              : plan.careerName,
          facultyName: prev.profile.facultyName || plan.faculty,
        },
      }));
    }
  }, [profileReady, uid, commitWorkspace]);

  const activeFacultyPlan = useMemo(
    () =>
      resolveBuiltInFacultyPlan(
        profile?.careerName === 'Carrera UNAH' ? '' : profile?.careerName,
        profile?.facultyName,
        courses
      ),
    [profile?.careerName, profile?.facultyName, courses]
  );

  const facultyCoverage = useMemo(
    () => computeFacultyCoursesCoverage(uid, courses, activeFacultyPlan),
    [uid, courses, activeFacultyPlan]
  );

  const handleSyncMissingFacultyCourses = useCallback(() => {
    if (!activeFacultyPlan) return;
    commitWorkspace((prev) => ({
      ...prev,
      courses: mergeFacultyPlanIntoCourses(uid, prev.courses, activeFacultyPlan, {
        replaceNonSynced: false,
      }).courses,
      profile: {
        ...prev.profile,
        careerName:
          prev.profile.careerName && prev.profile.careerName !== 'Carrera UNAH'
            ? prev.profile.careerName
            : activeFacultyPlan.careerName,
        facultyName: prev.profile.facultyName || activeFacultyPlan.faculty,
      },
    }));
  }, [activeFacultyPlan, uid, commitWorkspace]);

  const stats = useMemo(() => computeAcademicStats(courses), [courses]);
  const inProgressCount = useMemo(
    () => courses.filter(isCourseInProgress).length,
    [courses]
  );

  const visual = useMemo(
    () =>
      resolveCareerVisualIdentity(
        profile?.careerName,
        profile?.facultyName,
        profile?.facultyImageUrl,
        profile?.careerLogoUrl
      ),
    [profile?.careerName, profile?.facultyName, profile?.facultyImageUrl, profile?.careerLogoUrl]
  );

  const handleSignOut = async () => {
    await onLogout();
  };

  const handleUnlinkUnah = async () => {
    commitWorkspace((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        unahLinked: false,
        registroLinked: false,
        campusLinked: false,
        unahLastSyncAt: '',
        studentAccountNumber: '',
      },
    }));
  };

  const handleSaveImportedPensum = async (
    importedCourses: SampleCourseSeed[],
    detectedCareer: string,
    replaceExisting: boolean,
    facultyInfo?: {
      facultyName: string;
      facultyImageUrl: string;
      careerLogoUrl?: string;
    }
  ) => {
    const displayName = profile?.displayName || session.displayName || 'Estudiante UNAH';
    const nextCareer = detectedCareer.trim() || profile?.careerName || 'Carrera UNAH';
    const autoVisual = resolveCareerVisualIdentity(
      nextCareer,
      facultyInfo?.facultyName || profile?.facultyName,
      facultyInfo?.facultyImageUrl || profile?.facultyImageUrl,
      facultyInfo?.careerLogoUrl || profile?.careerLogoUrl
    );

    commitWorkspace((prev) => {
      const existingMap = new Map(prev.courses.map((c) => [c.id, c]));
      const nextCourses: CourseRecord[] = replaceExisting ? [] : [...prev.courses];
      for (const seed of importedCourses) {
        const id = sanitizeDocId(seed.code);
        const existing = !replaceExisting ? existingMap.get(id) : undefined;
        const record: CourseRecord = {
          id,
          ownerId: uid,
          code: seed.code.trim().toUpperCase().slice(0, 24),
          name: seed.name.trim().slice(0, 160),
          uv: Math.min(12, Math.max(1, Math.round(Number(seed.uv) || 4))),
          courseType: inferCourseType(seed.name, seed.courseType),
          difficulty: seed.difficulty,
          difficultyScore: seed.difficultyScore,
          difficultyReason: seed.difficultyReason,
          prerequisites: seed.prerequisites || [],
          blockOrder: seed.blockOrder ?? 1,
          approved: existing ? existing.approved : false,
          grade: existing ? existing.grade : 0,
          approvedPeriod: existing ? existing.approvedPeriod : '',
          campusSummary: existing?.campusSummary || '',
        };
        const idx = nextCourses.findIndex((c) => c.id === id);
        if (idx >= 0) {
          nextCourses[idx] = record;
        } else {
          nextCourses.push(record);
        }
      }
      nextCourses.sort((a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code));
      return {
        ...prev,
        courses: nextCourses,
        plans: replaceExisting ? [] : prev.plans,
        profile: {
          ...prev.profile,
          displayName,
          careerName: nextCareer,
          facultyName: facultyInfo?.facultyName?.trim() || prev.profile.facultyName,
          facultyImageUrl:
            facultyInfo?.facultyImageUrl?.trim() ||
            prev.profile.facultyImageUrl ||
            autoVisual.logoUrl ||
            '',
          careerLogoUrl:
            facultyInfo?.careerLogoUrl?.trim() ||
            prev.profile.careerLogoUrl ||
            autoVisual.logoUrl ||
            '',
        },
      };
    });
  };

  const handleSaveGrade = async (
    courseId: string,
    approved: boolean,
    grade: number,
    approvedPeriod: string
  ) => {
    commitWorkspace((prev) => ({
      ...prev,
      courses: prev.courses.map((c) =>
        c.id === courseId ? { ...c, approved, grade, approvedPeriod } : c
      ),
    }));
  };

  const handleSaveCampusGrades = async (
    items: Array<{
      code: string;
      name: string;
      grade: number;
      uv: number;
      courseType?: CourseType;
      period?: string;
      difficulty: DifficultyLevel;
      difficultyScore: number;
      difficultyReason: string;
      matchedExistingCode: string;
    }>,
    fallbackPeriodLabel: string,
    detectedCareer?: string
  ): Promise<ImportGradesSummary> => {
    const prevIds = new Set(coursesRef.current.map((c) => c.id));
    const merged = mergeSyncCoursesIntoList(
      uid,
      coursesRef.current,
      items.map((it) => ({
        ...it,
        period: it.period || fallbackPeriodLabel,
        observation: 'APR',
      })),
      []
    );
    const createdCount = merged.filter((c) => !prevIds.has(c.id)).length;
    const updatedCount = Math.max(0, items.length - createdCount);

    commitWorkspace((prev) => ({
      ...prev,
      courses: merged,
      profile: {
        ...prev.profile,
        ...(detectedCareer &&
        detectedCareer.trim().length >= 3 &&
        (!prev.profile.careerName || prev.courses.length === 0)
          ? { careerName: detectedCareer.trim() }
          : {}),
      },
    }));
    return {
      updatedCount,
      createdCount,
      totalSaved: items.length,
      totalUvSaved: items.reduce((acc, i) => acc + (i.uv || 4), 0),
    };
  };

  const handleSaveInProgressGrades = async (
    items: Array<{
      code: string;
      name: string;
      grade: number;
      uv: number;
      courseType?: CourseType;
      period?: string;
      difficulty: DifficultyLevel;
      difficultyScore: number;
      difficultyReason: string;
      matchedExistingCode: string;
    }>,
    fallbackPeriodLabel: string,
    detectedCareer?: string
  ): Promise<ImportGradesSummary> => {
    const prevIds = new Set(coursesRef.current.map((c) => c.id));
    const merged = mergeSyncCoursesIntoList(
      uid,
      coursesRef.current,
      [],
      items.map((it) => ({
        ...it,
        period: it.period || fallbackPeriodLabel,
        observation: 'CAMPUS',
      }))
    );
    const createdCount = merged.filter((c) => !prevIds.has(c.id)).length;
    const updatedCount = Math.max(0, items.length - createdCount);

    commitWorkspace((prev) => ({
      ...prev,
      courses: merged,
      profile: {
        ...prev.profile,
        ...(detectedCareer &&
        detectedCareer.trim().length >= 3 &&
        (!prev.profile.careerName || prev.courses.length === 0)
          ? { careerName: detectedCareer.trim() }
          : {}),
      },
    }));
    return {
      updatedCount,
      createdCount,
      totalSaved: items.length,
      totalUvSaved: items.reduce((acc, i) => acc + (i.uv || 4), 0),
    };
  };

  const handleSyncQrCourses = async (
    items: Array<{
      code: string;
      name: string;
      uv: number;
      period?: string;
      grade?: number;
      courseType?: CourseType;
    }>,
    periodLabel: string,
    detectedCareer?: string
  ) => {
    const mapped = items.map((item) => ({
      code: item.code,
      name: item.name,
      grade: item.grade ?? 0,
      uv: item.uv || 4,
      courseType: item.courseType,
      period: item.period || periodLabel,
      difficulty: 'media' as DifficultyLevel,
      difficultyScore: 5,
      difficultyReason: 'Sincronizada mediante código QR de matrícula UNAH.',
      matchedExistingCode: item.code,
    }));
    await handleSaveInProgressGrades(mapped, periodLabel, detectedCareer);
  };

  const handleSaveQrProfileUrl = async (url: string) => {
    commitWorkspace((prev) => ({
      ...prev,
      profile: { ...prev.profile, qrProfileUrl: url.trim() },
    }));
  };

  const handleCarnetDetectedFromQr = async (rawCarnetUrl: string) => {
    const compressed = await compressImageSourceToDataUrl(rawCarnetUrl, 640);
    if (!compressed) return;
    commitWorkspace((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        carnetImageUrl: compressed,
        trayectoriaAvatarMode: prev.profile.trayectoriaAvatarMode || 'carnet',
      },
    }));
  };

  const handleQrProfileDataDetected = async (info: QrProfileExtractedInfo) => {
    const currentProfile = profileRef.current;

    const incomingAcct = normalizeUniversityAccountNumber(info.studentAccountNumber);
    const boundAcct = normalizeUniversityAccountNumber(currentProfile?.studentAccountNumber);
    if (incomingAcct && boundAcct && incomingAcct !== boundAcct) {
      throw new Error(
        `Esta cuenta (${session.email || 'actual'}) ya está asignada a la cuenta universitaria ${boundAcct}. Cada cuenta universitaria debe usar su propia sesión.`
      );
    }

    const compressedCarnet = info.carnetImageUrl
      ? await compressImageSourceToDataUrl(info.carnetImageUrl, 640)
      : '';

    const nextCareer =
      info.detectedCareer && info.detectedCareer.trim().length >= 3
        ? info.detectedCareer.trim()
        : currentProfile?.careerName;

    const nextFaculty =
      info.detectedFaculty && info.detectedFaculty.trim().length >= 3
        ? info.detectedFaculty.trim()
        : currentProfile?.facultyName;

    const resolvedVisual = resolveCareerVisualIdentity(
      nextCareer,
      nextFaculty,
      currentProfile?.facultyImageUrl,
      currentProfile?.careerLogoUrl
    );

    const existingName = (currentProfile?.displayName || '').trim();
    const emailPrefix = (session.email.split('@')[0] || '').trim();
    const shouldUpdateName =
      Boolean(info.studentName?.trim()) &&
      (!existingName || existingName === 'Estudiante UNAH' || existingName === emailPrefix);

    const qrFacultyPlan = resolveBuiltInFacultyPlan(
      nextCareer === 'Carrera UNAH' ? '' : nextCareer,
      nextFaculty,
      coursesRef.current
    );

    const hasUpdates =
      Boolean(compressedCarnet) ||
      Boolean(incomingAcct) ||
      Boolean(info.detectedCareer?.trim()) ||
      Boolean(info.detectedFaculty?.trim()) ||
      Boolean(info.qrUrl?.trim()) ||
      Boolean(qrFacultyPlan) ||
      shouldUpdateName;

    if (!hasUpdates) return;

    commitWorkspace((prev) => ({
      ...prev,
      courses: qrFacultyPlan
        ? mergeFacultyPlanIntoCourses(uid, prev.courses, qrFacultyPlan, {
            replaceNonSynced: false,
          }).courses
        : prev.courses,
      profile: {
        ...prev.profile,
        ...(shouldUpdateName && info.studentName
          ? { displayName: info.studentName.trim() }
          : {}),
        ...(incomingAcct ? { studentAccountNumber: incomingAcct } : {}),
        ...(compressedCarnet
          ? {
              carnetImageUrl: compressedCarnet,
              trayectoriaAvatarMode: prev.profile.trayectoriaAvatarMode || 'carnet',
            }
          : {}),
        ...(nextCareer ? { careerName: nextCareer } : qrFacultyPlan ? { careerName: qrFacultyPlan.careerName } : {}),
        ...(nextFaculty || qrFacultyPlan?.faculty || resolvedVisual.matchedLabel
          ? { facultyName: nextFaculty || qrFacultyPlan?.faculty || resolvedVisual.matchedLabel }
          : {}),
        ...(!prev.profile.facultyImageUrl && resolvedVisual.logoUrl
          ? { facultyImageUrl: resolvedVisual.logoUrl, careerLogoUrl: resolvedVisual.logoUrl }
          : {}),
        ...(info.qrUrl && /^https?:\/\/.+/i.test(info.qrUrl.trim())
          ? { qrProfileUrl: info.qrUrl.trim() }
          : {}),
        unahLastSyncAt: new Date().toISOString(),
      },
    }));
  };

  const handleAutoSyncCarnet = async (): Promise<{ found: boolean; message: string }> => {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/unah/sync-carnet', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        qrProfileUrl: profile?.qrProfileUrl || '',
      }),
    });
    const data = (await resp.json()) as {
      found?: boolean;
      carnetImageUrl?: string;
      message?: string;
      error?: string;
    };
    if (!resp.ok) {
      return {
        found: false,
        message: data.error || 'No se pudo consultar tu carnet en los portales UNAH.',
      };
    }

    if (data.carnetImageUrl) {
      const compressed = await compressImageSourceToDataUrl(data.carnetImageUrl, 380);
      if (compressed) {
        commitWorkspace((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            trayectoriaAvatarMode: prev.profile.trayectoriaAvatarMode || 'carnet',
            carnetImageUrl: compressed,
          },
        }));
        return {
          found: true,
          message: data.message || 'Fotografía del carnet obtenida y guardada internamente.',
        };
      }
    }

    return {
      found: false,
      message:
        data.message ||
        'No se pudo extraer la foto automáticamente en este momento. Puedes subirla o usar tu código QR.',
    };
  };

  const handlePromoteInProgress = async (inProgressCourses: CourseRecord[]) => {
    const idSet = new Set(inProgressCourses.map((c) => c.id));
    commitWorkspace((prev) => ({
      ...prev,
      courses: prev.courses.map((c) =>
        idSet.has(c.id) && c.grade >= 65 ? { ...c, approved: true } : c
      ),
    }));
  };

  const handleEnrollCourseInProgress = async (
    courseSeed: SampleCourseSeed,
    periodLabel: string,
    initialGrade = 0
  ) => {
    const id = sanitizeDocId(courseSeed.code);
    commitWorkspace((prev) => {
      const exists = prev.courses.some((c) => c.id === id);
      const updated = exists
        ? prev.courses.map((c) =>
            c.id === id
              ? {
                  ...c,
                  approved: false,
                  grade: initialGrade,
                  approvedPeriod: periodLabel,
                }
              : c
          )
        : [
            ...prev.courses,
            {
              id,
              ownerId: uid,
              code: courseSeed.code.toUpperCase(),
              name: courseSeed.name,
              uv: courseSeed.uv || 4,
              courseType: inferCourseType(courseSeed.name, courseSeed.courseType),
              difficulty: courseSeed.difficulty,
              difficultyScore: courseSeed.difficultyScore,
              difficultyReason: courseSeed.difficultyReason,
              prerequisites: courseSeed.prerequisites || [],
              blockOrder: courseSeed.blockOrder ?? 1,
              approved: false,
              grade: initialGrade,
              approvedPeriod: periodLabel,
              campusSummary: '',
            },
          ];
      return { ...prev, courses: updated };
    });
  };

  const handleMarkCourseInProgress = async (course: CourseRecord) => {
    await handleSaveGrade(
      course.id,
      false,
      course.grade > 0 ? course.grade : 0,
      course.approvedPeriod || '2026 - III PAC'
    );
  };

  const handleSaveCourseForm = async (
    courseId: string | null,
    data: {
      code: string;
      name: string;
      uv: number;
      courseType: CourseType;
      difficulty: DifficultyLevel;
      difficultyScore: number;
      difficultyReason: string;
      prerequisites: string[];
      blockOrder: number;
      approved: boolean;
      grade: number;
      approvedPeriod: string;
    }
  ) => {
    const id = courseId ? sanitizeDocId(courseId) : sanitizeDocId(data.code);
    commitWorkspace((prev) => {
      const nextRec: CourseRecord = {
        id,
        ownerId: uid,
        ...data,
        code: data.code.trim().toUpperCase(),
        campusSummary: '',
      };
      const idx = prev.courses.findIndex((c) => c.id === id);
      const nextCourses = [...prev.courses];
      if (idx >= 0) nextCourses[idx] = { ...nextCourses[idx], ...nextRec };
      else nextCourses.push(nextRec);
      return { ...prev, courses: nextCourses };
    });
  };

  const handleChangeDifficulty = async (
    course: CourseRecord,
    difficulty: DifficultyLevel
  ) => {
    const defaultScore = difficulty === 'facil' ? 2 : difficulty === 'dificil' ? 8 : 5;
    commitWorkspace((prev) => ({
      ...prev,
      courses: prev.courses.map((c) =>
        c.id === course.id ? { ...c, difficulty, difficultyScore: defaultScore } : c
      ),
    }));
  };

  const handleDeleteCourse = async (courseId: string) => {
    commitWorkspace((prev) => ({
      ...prev,
      courses: prev.courses.filter((c) => c.id !== courseId),
    }));
  };

  const handleSaveGeneratedPlan = async (drafts: GeneratedPeriodDraft[]) => {
    commitWorkspace((prev) => ({
      ...prev,
      plans: drafts.map((d) => ({
        id: sanitizeDocId(d.id),
        ownerId: uid,
        label: d.label,
        orderIndex: d.orderIndex,
        targetTotal: d.targetTotal,
        targetEasy: d.targetEasy,
        targetMedium: d.targetMedium,
        targetHard: d.targetHard,
        courseIds: d.courseIds,
      })),
    }));
  };

  const handleCreatePeriod = async (draft: GeneratedPeriodDraft) => {
    commitWorkspace((prev) => ({
      ...prev,
      plans: [
        ...prev.plans,
        {
          id: sanitizeDocId(draft.id),
          ownerId: uid,
          label: draft.label,
          orderIndex: draft.orderIndex,
          targetTotal: draft.targetTotal,
          targetEasy: draft.targetEasy,
          targetMedium: draft.targetMedium,
          targetHard: draft.targetHard,
          courseIds: draft.courseIds,
        },
      ].sort((a, b) => a.orderIndex - b.orderIndex),
    }));
  };

  const handleUpdatePeriod = async (period: StudyPlanPeriod) => {
    commitWorkspace((prev) => ({
      ...prev,
      plans: prev.plans.map((p) => (p.id === period.id ? period : p)),
    }));
  };

  const handleDeletePeriod = async (planId: string) => {
    commitWorkspace((prev) => ({
      ...prev,
      plans: prev.plans.filter((p) => p.id !== planId),
    }));
  };

  const handleDeleteAllPlans = async () => {
    commitWorkspace((prev) => ({ ...prev, plans: [] }));
  };

  const handleSaveFacultyProfile = async (input: {
    careerName: string;
    facultyName: string;
    facultyImageUrl: string;
    careerLogoUrl?: string;
    carnetImageUrl?: string;
    selectedPlanId?: string;
    autoLinkPlan?: boolean;
  }) => {
    commitWorkspace((prev) => {
      const targetPlan =
        (input.selectedPlanId && SAMPLE_PENSUMS.find((p) => p.id === input.selectedPlanId)) ||
        resolveBuiltInFacultyPlan(
          input.careerName === 'Carrera UNAH' ? '' : input.careerName,
          input.facultyName,
          prev.courses
        );

      const shouldAutoLink = input.autoLinkPlan !== false && Boolean(targetPlan);
      const nextCourses =
        shouldAutoLink && targetPlan
          ? mergeFacultyPlanIntoCourses(uid, prev.courses, targetPlan, {
              replaceNonSynced: true,
            }).courses
          : prev.courses;

      const resolvedCareer =
        input.careerName.trim() && input.careerName.trim() !== 'Carrera UNAH'
          ? input.careerName.trim()
          : targetPlan?.careerName || 'Carrera UNAH';

      return {
        ...prev,
        courses: nextCourses,
        ...(shouldAutoLink ? { plans: [] } : {}),
        profile: {
          ...prev.profile,
          careerName: resolvedCareer,
          facultyName: input.facultyName.trim() || targetPlan?.faculty || prev.profile.facultyName,
          facultyImageUrl: input.facultyImageUrl,
          ...(input.careerLogoUrl !== undefined ? { careerLogoUrl: input.careerLogoUrl } : {}),
          ...(input.carnetImageUrl !== undefined ? { carnetImageUrl: input.carnetImageUrl } : {}),
        },
      };
    });
  };

  const handleSaveTrayectoriaAvatar = async (input: {
    trayectoriaAvatarMode: TrayectoriaAvatarMode;
    trayectoriaAvatarUrl?: string;
    carnetImageUrl?: string;
  }) => {
    commitWorkspace((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        trayectoriaAvatarMode: input.trayectoriaAvatarMode,
        ...(input.trayectoriaAvatarUrl !== undefined
          ? { trayectoriaAvatarUrl: input.trayectoriaAvatarUrl }
          : {}),
        ...(input.carnetImageUrl !== undefined ? { carnetImageUrl: input.carnetImageUrl } : {}),
      },
    }));
  };

  const handleUploadCarnetImage = async (carnetDataUrl: string) => {
    await handleSaveTrayectoriaAvatar({
      trayectoriaAvatarMode: profile?.trayectoriaAvatarMode || 'carnet',
      carnetImageUrl: carnetDataUrl,
    });
  };

  const handleSaveArt140 = async (
    hours: Art140Areas,
    options?: { voaeLinked?: boolean; art140LastSyncAt?: string }
  ) => {
    commitWorkspace((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        art140Hours: hours,
        ...(options?.voaeLinked !== undefined ? { voaeLinked: options.voaeLinked } : {}),
        ...(options?.art140LastSyncAt !== undefined
          ? { art140LastSyncAt: options.art140LastSyncAt }
          : {}),
      },
    }));
  };

  const handleSyncVoae = useCallback(
    async (input?: SyncVoaeInput): Promise<SyncVoaeResponse> => {
      const bodyPayload =
        typeof input === 'string'
          ? { rawText: input }
          : {
              rawText: input?.rawText || '',
              accountNumber: input?.accountNumber || '',
              voaePassword: input?.voaePassword || '',
            };

      const headers = await getAuthHeaders();
      const resp = await fetch('/api/unah/sync-voae', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        found?: boolean;
        voaeLinked?: boolean;
        art140Hours?: Art140Areas | null;
        activities?: VoaeActivitySummary[];
        requiresVoaeCredentials?: boolean;
        syncedAt?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(
          data.error || data.message || 'No se pudo consultar el portal Artículo 140 VOAE.'
        );
      }

      const nowIso = data.syncedAt || new Date().toISOString();
      const linkedSuccess = Boolean(data.voaeLinked || data.found);
      commitWorkspace((prev) => ({
        ...prev,
        ...(Array.isArray(data.activities) && (data.activities.length > 0 || linkedSuccess)
          ? {
              voaeActivities: data.activities.map((act, idx) => ({
                id: sanitizeDocId(`${act.title}-${act.date}-${idx}`),
                ownerId: uid,
                title: act.title,
                ambit: act.ambit,
                hours: act.hours,
                status: act.status,
                date: act.date,
              })),
            }
          : {}),
        profile: {
          ...prev.profile,
          ...(data.art140Hours ? { art140Hours: data.art140Hours } : {}),
          voaeLinked: Boolean(
            data.voaeLinked || (prev.profile.voaeLinked && !data.requiresVoaeCredentials)
          ),
          ...(linkedSuccess ? { art140LastSyncAt: nowIso } : {}),
        },
      }));

      return {
        found: Boolean(data.found),
        voaeLinked: Boolean(data.voaeLinked),
        art140Hours: data.art140Hours ?? null,
        activities: Array.isArray(data.activities) ? data.activities : undefined,
        requiresVoaeCredentials: Boolean(data.requiresVoaeCredentials),
        syncedAt: data.syncedAt,
        message: data.message || 'Consulta de Artículo 140 completada.',
      };
    },
    [commitWorkspace, getAuthHeaders, uid]
  );

  // Automatic Artículo 140 VOAE hours linking once UNAH account is linked
  useEffect(() => {
    if (!profileReady) return;
    if (voaeAutoSyncedUidRef.current === uid) return;
    const current = profileRef.current;
    if (!current) return;
    if (!current.unahLinked && !current.voaeLinked) return;
    const hrs = current.art140Hours ?? EMPTY_ART140_HOURS;
    const totalHrs = hrs.cientifico + hrs.cultural + hrs.deportivo + hrs.social;
    if (current.art140LastSyncAt && totalHrs > 0 && current.voaeLinked) {
      voaeAutoSyncedUidRef.current = uid;
      return;
    }
    voaeAutoSyncedUidRef.current = uid;
    void handleSyncVoae().catch(() => undefined);
  }, [profileReady, uid, handleSyncVoae]);

  const handleSaveCampusInfo = async (
    courseId: string,
    campusSummary: string,
    grade?: number,
    periodLabel?: string
  ) => {
    commitWorkspace((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => {
        if (c.id !== courseId) return c;
        const clamped =
          typeof grade === 'number' && !Number.isNaN(grade)
            ? Math.min(100, Math.max(0, Math.round(grade)))
            : c.grade;
        return {
          ...c,
          approved: false,
          campusSummary: campusSummary.trim(),
          grade: clamped,
          approvedPeriod: periodLabel?.trim() || c.approvedPeriod || 'En curso (Campus Virtual)',
        };
      }),
    }));
  };

  const handleShareApp = async () => {
    const shareUrl = 'https://ais-pre-zsmzjhfi4oontdgzrjyh73-559643833209.us-west2.run.app';
    try {
      await navigator.clipboard.writeText(shareUrl);
      setAppSharedCopied(true);
      window.setTimeout(() => setAppSharedCopied(false), 2500);
    } catch {
      setAppSharedCopied(false);
    }
  };

  const art140Hrs = profile?.art140Hours ?? EMPTY_ART140_HOURS;
  const totalArt140Hours =
    art140Hrs.cientifico + art140Hrs.cultural + art140Hrs.deportivo + art140Hrs.social;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof LayoutDashboard;
    count: number;
  }> = [
    {
      id: 'overview',
      label: 'Resumen Académico',
      icon: LayoutDashboard,
      count: stats.approvedCourses + inProgressCount,
    },
    {
      id: 'grades',
      label: 'Clases Aprobadas',
      icon: BookCheck,
      count: stats.approvedCourses,
    },
    {
      id: 'in_progress',
      label: 'Clases en Curso',
      icon: Clock,
      count: inProgressCount,
    },
    {
      id: 'pensum',
      label: 'Control de Pensum',
      icon: FileSpreadsheet,
      count: facultyCoverage.effectiveCourses.length,
    },
    {
      id: 'trayectoria',
      label: 'Trayectoria',
      icon: Compass,
      count: facultyCoverage.effectiveCourses.length,
    },
    {
      id: 'plan',
      label: 'Plan de Estudio',
      icon: CalendarRange,
      count: plans.length,
    },
    {
      id: 'art140',
      label: 'Artículo 140',
      icon: Award,
      count: totalArt140Hours,
    },
    {
      id: 'difficulty',
      label: 'Dificultad de Clase',
      icon: BarChart3,
      count: courses.length,
    },
    {
      id: 'ayuda',
      label: 'Ayuda',
      icon: HelpCircle,
      count: 4,
    },
  ];

  const tabTitle =
    activeTab === 'overview'
      ? 'Resumen Académico'
      : activeTab === 'grades'
        ? 'Clases Aprobadas'
        : activeTab === 'in_progress'
          ? 'Clases en Curso'
          : activeTab === 'pensum'
            ? 'Control de Pensum'
            : activeTab === 'trayectoria'
              ? 'Trayectoria Académica'
              : activeTab === 'plan'
                ? 'Planificador de Estudio por Período'
                : activeTab === 'art140'
                  ? 'Artículo 140 VOAE'
                  : activeTab === 'difficulty'
                    ? 'Dificultad de Clase'
                    : 'Centro de Ayuda';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight whitespace-nowrap block">
              UNAH Score
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate block">
              Control Académico Interno
            </span>
          </div>
          <img
            src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
            alt="Escudo UNAH"
            className="w-10 h-10 object-contain shrink-0 rounded-lg bg-white/95 p-0.5 border border-slate-200 dark:border-slate-700"
          />
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navegación principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`group w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 dark:bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    item.id === 'trayectoria'
                      ? 'group-hover:rotate-45 group-hover:scale-110'
                      : 'group-hover:scale-110 group-hover:-rotate-6'
                  }`}
                  aria-hidden="true"
                />
                <span className="flex-1 text-left">{item.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-slate-200' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <button
            type="button"
            onClick={() => setUnahLinkTab('credentials')}
            className={`group w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              profile?.unahLinked
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
                : 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/60 text-sky-800 dark:text-sky-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              {profile?.unahLinked ? (
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
              ) : (
                <Link2 className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-12" />
              )}
              <span className="truncate">
                {profile?.unahLinked ? 'UNAH Vinculada' : 'Vincular Cuenta UNAH'}
              </span>
            </span>
            <RefreshCw className="w-3 h-3 shrink-0 transition-transform duration-300 group-hover:rotate-180" />
          </button>

          <div className="flex items-center gap-3 min-w-0 pt-0.5">
            <button
              type="button"
              onClick={() => setFacultyModalTab('unah')}
              aria-label="Cambiar imagen de facultad y carnet"
              className="shrink-0 rounded-lg hover:opacity-90 transition-opacity"
            >
              <FacultyEmblem
                imageUrl={profile?.careerLogoUrl || profile?.facultyImageUrl || visual.logoUrl}
                facultyName={profile?.facultyName}
                careerName={profile?.careerName}
                sizeClass="w-10 h-10 rounded-lg"
                iconClass="w-4 h-4"
              />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {profile?.displayName || session.displayName || 'Estudiante UNAH'}
              </p>
              {session.email && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate" title={session.email}>
                  Cuenta: {session.email}
                </p>
              )}
              {profile?.studentAccountNumber && (
                <p className="text-[10px] font-mono text-sky-700 dark:text-sky-400 truncate">
                  UNAH: {profile.studentAccountNumber}
                </p>
              )}
              <button
                type="button"
                onClick={() => setFacultyModalTab('unah')}
                className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white truncate block max-w-full text-left mt-0.5"
              >
                {profile?.careerName || 'Definir carrera'} · Facultad
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="group w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            Cambiar / Cerrar Cuenta
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 dark:bg-slate-950/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 z-50">
            <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">UNAH Score</span>
              <div className="flex items-center gap-2">
                <img
                  src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
                  alt="Escudo UNAH"
                  className="w-8 h-8 object-contain rounded-md bg-white/95 p-0.5 border border-slate-200 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`group w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                        item.id === 'trayectoria'
                          ? 'group-hover:rotate-45 group-hover:scale-110'
                          : 'group-hover:scale-110 group-hover:-rotate-6'
                      }`}
                    />
                    <span className="flex-1 text-left">{item.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-75">
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              {(session.email || profile?.studentAccountNumber) && (
                <div className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Interna:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {session.email || `Cuenta ${profile?.studentAccountNumber}`}
                  </strong>
                  {session.email && profile?.studentAccountNumber
                    ? ` · ${profile.studentAccountNumber}`
                    : ''}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setUnahLinkTab('credentials');
                }}
                className="group w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg"
              >
                <Link2 className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
                {profile?.unahLinked ? 'Sincronizar UNAH' : 'Vincular Cuenta UNAH'}
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Cambiar / Cerrar Cuenta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              className="md:hidden p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                <span className="truncate">{profile?.careerName || 'UNAH'}</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{tabTitle}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              title={isDark ? 'Tema Claro' : 'Tema Oscuro'}
              className="group inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-amber-400 transition-transform duration-300 group-hover:rotate-45" />
              ) : (
                <Moon className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-rotate-12" />
              )}
              <span className="hidden sm:inline">{isDark ? 'Claro' : 'Oscuro'}</span>
            </button>

            <button
              type="button"
              onClick={() => setUnahLinkTab('qr')}
              title="Abrir escáner y lector de Código QR UNAH"
              className="group inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-6" />
              <span className="hidden sm:inline">Código QR</span>
            </button>

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={() => void handleShareApp()}
              title="Copiar enlace público de la app"
              className="group hidden md:inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {appSharedCopied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Share2 className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
              )}
              <span>{appSharedCopied ? 'Copiado' : 'Compartir'}</span>
            </button>

            <button
              type="button"
              onClick={() => setUnahLinkTab('credentials')}
              className="group inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180" />
              <span className="hidden sm:inline">
                {profile?.unahLinked ? 'Sincronizar UNAH' : 'Vincular UNAH'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="group inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-y-0.5" />
              Subir Pensum
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {profileReady && !profile?.unahLinked && (
            <div className="mb-5 rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-sky-900 dark:text-sky-200">
                  Conecta Registro UNAH y Campus Virtual
                </p>
                <p className="text-sky-800/90 dark:text-sky-300/80 text-[11px] mt-0.5">
                  Vincula tu número de cuenta UNAH y contraseña para extraer automáticamente tus clases aprobadas, clases en curso y horas del Artículo 140 en el almacenamiento interno.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnahLinkTab('credentials')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                Vincular Portales UNAH
              </button>
            </div>
          )}

          {initError && (
            <div className="mb-4 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-4 py-3">
              {initError}
            </div>
          )}

          {!profileReady ? (
            <AppLoadingSplash message="Cargando tu perfil académico UNAH..." />
          ) : activeTab === 'overview' ? (
            <OverviewView
              profile={profile}
              courses={courses}
              plans={plans}
              stats={stats}
              isDark={isDark}
              voaeActivities={voaeActivities}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onOpenUnahLink={() => setUnahLinkTab('credentials')}
              onOpenUnahQrLink={() => setUnahLinkTab('qr')}
              onOpenFacultyModal={() => setFacultyModalTab('unah')}
              onOpenCarnetModal={() => setFacultyModalTab('carnet')}
              onNavigate={setActiveTab}
              onOpenGradeModal={(c) => setGradeTarget(c)}
              onPromoteInProgress={handlePromoteInProgress}
              onAutoSyncCarnet={handleAutoSyncCarnet}
              onUploadCarnetImage={handleUploadCarnetImage}
              onSaveArt140={handleSaveArt140}
              onSyncVoae={handleSyncVoae}
            />
          ) : activeTab === 'grades' ? (
            <GradesView
              profile={profile}
              courses={courses}
              onOpenGradeModal={(c) => setGradeTarget(c)}
              onOpenCourseForm={(c) => {
                setEditingCourse(c);
                setCourseFormOpen(true);
              }}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onOpenUnahLink={() => setUnahLinkTab('credentials')}
              onNavigateToInProgress={() => setActiveTab('in_progress')}
              onMarkInProgress={handleMarkCourseInProgress}
              onChangeDifficulty={handleChangeDifficulty}
              onDeleteCourse={handleDeleteCourse}
            />
          ) : activeTab === 'in_progress' ? (
            <InProgressView
              profile={profile}
              courses={courses}
              getAuthHeaders={getAuthHeaders}
              onRecordCourseGrade={handleSaveGrade}
              onEnrollCourseInProgress={handleEnrollCourseInProgress}
              onPromoteInProgress={handlePromoteInProgress}
              onOpenGradeModal={(c) => setGradeTarget(c)}
              onOpenCourseForm={(c) => {
                setEditingCourse(c);
                setCourseFormOpen(true);
              }}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onOpenUnahLink={() => setUnahLinkTab('credentials')}
              onLookupCampusCourse={(c) => setCampusLookupTarget(c)}
              onSaveQrProfileUrl={handleSaveQrProfileUrl}
              onSyncQrCourses={handleSyncQrCourses}
              onCarnetDetected={handleCarnetDetectedFromQr}
              onQrProfileDataDetected={handleQrProfileDataDetected}
              onSwitchAccount={handleSignOut}
              onNavigateToApproved={() => setActiveTab('grades')}
            />
          ) : activeTab === 'pensum' ? (
            <PensumChecklistView
              profile={profile}
              courses={courses}
              activeFacultyPlan={activeFacultyPlan}
              onOpenGradeModal={(c) => setGradeTarget(c)}
              onOpenCourseForm={(c) => {
                setEditingCourse(c);
                setCourseFormOpen(true);
              }}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenFacultyModal={() => setFacultyModalTab('unah')}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onOpenUnahLink={() => setUnahLinkTab('credentials')}
              onSyncMissingFacultyCourses={handleSyncMissingFacultyCourses}
            />
          ) : activeTab === 'trayectoria' ? (
            <TrayectoriaView
              profile={profile}
              courses={courses}
              activeFacultyPlan={activeFacultyPlan}
              isDark={isDark}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenFacultyModal={() => setFacultyModalTab('unah')}
              onOpenUnahLink={() => setUnahLinkTab('qr')}
              onOpenUnahQrLink={() => setUnahLinkTab('qr')}
              onLookupCampusCourse={(c) => setCampusLookupTarget(c)}
              onAutoSyncCarnet={handleAutoSyncCarnet}
              onSaveTrayectoriaAvatar={handleSaveTrayectoriaAvatar}
              onSyncMissingFacultyCourses={handleSyncMissingFacultyCourses}
            />
          ) : activeTab === 'plan' ? (
            <StudyPlanView
              courses={courses}
              plans={plans}
              onSaveGeneratedPlan={handleSaveGeneratedPlan}
              onCreatePeriod={handleCreatePeriod}
              onUpdatePeriod={handleUpdatePeriod}
              onDeletePeriod={handleDeletePeriod}
              onDeleteAllPlans={handleDeleteAllPlans}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
            />
          ) : activeTab === 'art140' ? (
            <Art140View
              profile={profile}
              voaeActivities={voaeActivities}
              onSaveArt140={handleSaveArt140}
              onSyncVoae={handleSyncVoae}
              onOpenUnahLink={() => setUnahLinkTab('credentials')}
            />
          ) : activeTab === 'difficulty' ? (
            <CourseDifficultyView
              profile={profile}
              courses={courses}
              onChangeDifficulty={handleChangeDifficulty}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
            />
          ) : (
            <AyudaView
              onOpenUnahLink={() => setUnahLinkTab('credentials')}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onGoToInProgress={() => setActiveTab('in_progress')}
              onGoToTrayectoria={() => setActiveTab('trayectoria')}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <PensumUploadModal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        hasExistingCourses={courses.length > 0}
        initialCareerName={profile?.careerName}
        initialFacultyName={profile?.facultyName}
        initialFacultyImageUrl={profile?.careerLogoUrl || profile?.facultyImageUrl}
        onSaveCourses={handleSaveImportedPensum}
      />

      <CampusImportModal
        isOpen={campusImportOpen}
        onClose={() => setCampusImportOpen(false)}
        existingCourses={courses}
        defaultAccountNumber={profile?.studentAccountNumber}
        defaultInstitutionalEmail={profile?.institutionalEmail}
        getAuthHeaders={getAuthHeaders}
        onSyncCompleted={handleSaveUnahSync}
        onSaveCampusGrades={handleSaveCampusGrades}
        onSaveInProgressGrades={handleSaveInProgressGrades}
        onOpenUnahLink={() => {
          setCampusImportOpen(false);
          setUnahLinkTab('credentials');
        }}
      />

      {unahLinkTab && (
        <UnahLinkModal
          key={unahLinkTab}
          isOpen={Boolean(unahLinkTab)}
          initialTab={unahLinkTab}
          profile={profile}
          courses={courses}
          accountEmailLabel={session.email}
          getAuthHeaders={getAuthHeaders}
          onClose={() => setUnahLinkTab(null)}
          onSyncCompleted={handleSaveUnahSync}
          onUnlinked={handleUnlinkUnah}
          onSaveQrProfileUrl={handleSaveQrProfileUrl}
          onSyncQrCourses={handleSyncQrCourses}
          onQrProfileDataDetected={handleQrProfileDataDetected}
          onSwitchAccount={handleSignOut}
        />
      )}

      {facultyModalTab && (
        <FacultyImageModal
          key={facultyModalTab}
          isOpen={Boolean(facultyModalTab)}
          initialTab={facultyModalTab}
          profile={profile}
          onClose={() => setFacultyModalTab(null)}
          onSave={handleSaveFacultyProfile}
          onAutoSyncCarnet={handleAutoSyncCarnet}
          onOpenUnahLink={() => {
            setFacultyModalTab(null);
            setUnahLinkTab('credentials');
          }}
          onOpenQrAccess={() => {
            setFacultyModalTab(null);
            setUnahLinkTab('qr');
          }}
        />
      )}

      {gradeTarget && (
        <GradeModal
          key={gradeTarget.id}
          course={gradeTarget}
          onClose={() => setGradeTarget(null)}
          onOpenUnahSync={() => {
            setGradeTarget(null);
            setUnahLinkTab('credentials');
          }}
          onLookupCampusCourse={(c) => {
            setGradeTarget(null);
            setCampusLookupTarget(c);
          }}
        />
      )}

      {campusLookupTarget && (
        <CampusLookupModal
          key={campusLookupTarget.id}
          course={campusLookupTarget}
          unahLinked={Boolean(profile?.unahLinked)}
          getAuthHeaders={getAuthHeaders}
          onClose={() => setCampusLookupTarget(null)}
          onOpenUnahLink={() => {
            setCampusLookupTarget(null);
            setUnahLinkTab('credentials');
          }}
          onSaveCampusInfo={handleSaveCampusInfo}
        />
      )}

      {courseFormOpen && (
        <CourseFormModal
          key={editingCourse?.id ?? 'new'}
          isOpen={courseFormOpen}
          editingCourse={editingCourse}
          onClose={() => {
            setCourseFormOpen(false);
            setEditingCourse(null);
          }}
          onSave={handleSaveCourseForm}
        />
      )}
    </div>
  );
}

function UnahScoreApp() {
  const { isDark, toggleTheme } = useTheme();
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<InternalSession | null>(null);
  const [pendingExtraction, setPendingExtraction] =
    useState<UnifiedUnahExtractionPayload | null>(null);

  useEffect(() => {
    fetch('/api/unah/institutional-session', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { authenticated: false }))
      .then(
        (data: {
          authenticated?: boolean;
          instId?: string;
          authToken?: string;
          email?: string;
          displayName?: string;
          accountNumber?: string;
        }) => {
          if (data.authenticated && data.instId) {
            setSession({
              uid: data.instId,
              email: data.email || '',
              accountNumber: data.accountNumber || '',
              authToken: data.authToken || '',
              displayName:
                data.displayName ||
                (data.email ? data.email.split('@')[0] : '') ||
                (data.accountNumber ? `Cuenta ${data.accountNumber}` : '') ||
                'Estudiante UNAH',
            });
          }
        }
      )
      .catch(() => {
        // Ignore transient session check error
      })
      .finally(() => {
        setAuthReady(true);
      });
  }, []);

  const clearPendingExtraction = useCallback(() => {
    setPendingExtraction(null);
  }, []);

  const handleInstitutionalLoginSuccess = (result: InstitutionalLoginResult) => {
    setPendingExtraction(result.extraction);
    setSession({
      uid: result.instId,
      email: result.email,
      accountNumber: result.accountNumber,
      displayName:
        result.extraction.studentName ||
        (result.email ? result.email.split('@')[0] : '') ||
        (result.accountNumber ? `Cuenta ${result.accountNumber}` : '') ||
        'Estudiante UNAH',
      authToken: result.institutionalToken,
    });
  };

  const handleInternalLoginSuccess = (result: InternalAuthLoginResult) => {
    setPendingExtraction(null);
    setSession({
      uid: result.uid,
      email: result.email,
      accountNumber: result.accountNumber,
      displayName: result.displayName,
      authToken: result.authToken,
    });
  };

  const handleLogout = async () => {
    await fetch('/api/unah/institutional-logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {});
    setSession(null);
    setPendingExtraction(null);
  };

  if (!authReady) {
    return <AppLoadingSplash message="Iniciando sesión interna..." />;
  }

  if (!session) {
    return (
      <AuthView
        onInstitutionalLoginSuccess={handleInstitutionalLoginSuccess}
        onInternalLoginSuccess={handleInternalLoginSuccess}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      key={session.uid}
      session={session}
      pendingExtraction={pendingExtraction}
      onClearPendingExtraction={clearPendingExtraction}
      onLogout={handleLogout}
      isDark={isDark}
      onToggleTheme={toggleTheme}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UnahScoreApp />
    </ErrorBoundary>
  );
}
