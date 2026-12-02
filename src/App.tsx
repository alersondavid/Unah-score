import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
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
import { AuthView } from './components/AuthView';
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
import { UnahLinkModal, type SyncCoursePayload } from './components/UnahLinkModal';
import { resolveCareerVisualIdentity } from './data/careerLogos';
import type { SampleCourseSeed } from './data/samplePensums';
import { auth } from './firebase';
import { useTheme } from './hooks/useTheme';
import {
  claimUniversityAccount,
  createSingleStudyPeriod,
  deleteAllStudyPlans,
  deleteCourse,
  deleteStudyPeriod,
  enrollCourseInProgress,
  ensureUserProfile,
  importCampusGrades,
  importInProgressGrades,
  importPensumCourses,
  normalizeUniversityAccountNumber,
  promoteInProgressToOfficial,
  recordCourseGrade,
  releaseUniversityAccountClaim,
  saveGeneratedStudyPlan,
  subscribeToCourses,
  subscribeToPlans,
  subscribeToUserProfile,
  updateCourseCampusInfo,
  updateCourseDifficulty,
  updateStudyPeriod,
  updateUserArt140Hours,
  updateUserCareer,
  updateUserFacultyProfile,
  updateUserQrProfile,
  updateUserTrayectoriaAvatar,
  updateUserUnahLinkMetadata,
  upsertCourse,
} from './services/firestoreService';
import {
  computeAcademicStats,
  isCourseInProgress,
  type Art140Areas,
  type CourseRecord,
  type CourseType,
  type DifficultyLevel,
  type StudyPlanPeriod,
  type TrayectoriaAvatarMode,
  type UserProfile,
} from './types/academic';
import type { GeneratedPeriodDraft } from './utils/studyPlanGenerator';
import { compressImageSourceToDataUrl } from './utils/imageCompression';
import { AyudaView } from './views/AyudaView';
import { GradesView } from './views/GradesView';
import { InProgressView } from './views/InProgressView';
import { OverviewView, type OverviewNavTab } from './views/OverviewView';
import { PensumChecklistView } from './views/PensumChecklistView';
import { StudyPlanView } from './views/StudyPlanView';
import { TrayectoriaView } from './views/TrayectoriaView';

type ActiveTab = OverviewNavTab;

function requiresEmailVerification(user: User | null): boolean {
  if (!user) return false;
  const isPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  return isPasswordProvider && !user.emailVerified;
}

function AuthenticatedWorkspace({
  verifiedUser,
  isDark,
  onToggleTheme,
}: {
  verifiedUser: User;
  isDark: boolean;
  onToggleTheme: () => void;
}) {
  const uid = verifiedUser.uid;
  const [profileReady, setProfileReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [plans, setPlans] = useState<StudyPlanPeriod[]>([]);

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
  const coursesRef = useRef<CourseRecord[]>([]);
  coursesRef.current = courses;
  const profileRef = useRef<UserProfile | null>(null);
  profileRef.current = profile;

  useEffect(() => {
    let cancelled = false;
    setInitError(null);
    setProfileReady(false);

    ensureUserProfile(
      uid,
      verifiedUser.displayName || verifiedUser.email?.split('@')[0] || 'Estudiante UNAH'
    )
      .then((ensured) => {
        if (cancelled) return;
        setProfile(ensured);
        setProfileReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setInitError(
          err instanceof Error ? err.message : 'No se pudo inicializar tu perfil académico.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [uid, verifiedUser.displayName, verifiedUser.email]);

  useEffect(() => {
    if (!profileReady) return;

    const unsubProfile = subscribeToUserProfile(uid, (p) => {
      if (p) {
        setProfile(p);
      }
    });
    const unsubCourses = subscribeToCourses(uid, setCourses);
    const unsubPlans = subscribeToPlans(uid, setPlans);

    return () => {
      unsubProfile();
      unsubCourses();
      unsubPlans();
    };
  }, [uid, profileReady]);

  const handleSaveUnahSync = useCallback(
    async (payload: {
      accountNumber: string;
      approvedCourses: SyncCoursePayload[];
      inProgressCourses: SyncCoursePayload[];
      detectedCareer?: string;
      carnetImageUrl?: string;
      art140Hours?: Art140Areas | null;
      syncedAt: string;
    }) => {
      const activeUser = auth.currentUser;
      if (!activeUser) return;

      const currentCourses = coursesRef.current;
      const currentProfile = profileRef.current;

      const incomingAcct = normalizeUniversityAccountNumber(payload.accountNumber);
      const boundAcct = normalizeUniversityAccountNumber(currentProfile?.studentAccountNumber);
      if (incomingAcct && boundAcct && incomingAcct !== boundAcct) {
        throw new Error(
          `Esta cuenta de Firestore (${activeUser.email || 'actual'}) ya está asignada a la cuenta universitaria ${boundAcct}. Cada cuenta universitaria debe crear su propia cuenta de Firestore mediante correo electrónico o Gmail.`
        );
      }

      if (/^\d{8,15}$/.test(incomingAcct)) {
        await claimUniversityAccount(activeUser.uid, incomingAcct);
      }

      if (payload.approvedCourses.length > 0) {
        await importCampusGrades(
          activeUser.uid,
          currentCourses,
          payload.approvedCourses.map((c) => ({
            code: c.code,
            name: c.name,
            grade: c.grade,
            uv: c.uv,
            courseType: c.courseType,
            period: c.period,
            difficulty: c.difficulty,
            difficultyScore: c.difficultyScore,
            difficultyReason: c.difficultyReason,
            matchedExistingCode: c.matchedExistingCode,
          })),
          'Historial UNAH'
        );
      }

      if (payload.inProgressCourses.length > 0) {
        await importInProgressGrades(
          activeUser.uid,
          currentCourses,
          payload.inProgressCourses.map((c) => ({
            code: c.code,
            name: c.name,
            grade: c.grade,
            uv: c.uv,
            courseType: c.courseType,
            period: c.period,
            difficulty: c.difficulty,
            difficultyScore: c.difficultyScore,
            difficultyReason: c.difficultyReason,
            matchedExistingCode: c.matchedExistingCode,
            campusSummary: c.campusSummary,
          })),
          payload.inProgressCourses[0]?.period || 'Período Actual'
        );
      }

      const nextCareer =
        payload.detectedCareer && payload.detectedCareer.trim().length >= 3
          ? payload.detectedCareer.trim()
          : currentProfile?.careerName;

      const resolvedVisual = resolveCareerVisualIdentity(
        nextCareer,
        currentProfile?.facultyName,
        currentProfile?.facultyImageUrl,
        currentProfile?.careerLogoUrl
      );

      const compressedCarnet = payload.carnetImageUrl
        ? await compressImageSourceToDataUrl(payload.carnetImageUrl, 380)
        : '';

      await updateUserUnahLinkMetadata(activeUser.uid, {
        unahLinked: true,
        studentAccountNumber: incomingAcct || payload.accountNumber,
        ...(compressedCarnet ? { carnetImageUrl: compressedCarnet } : {}),
        unahLastSyncAt: payload.syncedAt,
        careerName: nextCareer,
        facultyName: currentProfile?.facultyName || resolvedVisual.matchedLabel,
      });

      if (payload.art140Hours) {
        await updateUserArt140Hours(activeUser.uid, {
          art140Hours: payload.art140Hours,
          voaeLinked: true,
          art140LastSyncAt: payload.syncedAt,
        });
      }
    },
    []
  );

  // Automatic background sync when student already linked UNAH, VOAE Art. 140, or QR once
  useEffect(() => {
    if (!verifiedUser || !profileReady) return;
    const hasLink = Boolean(profile?.unahLinked);
    const hasVoaeLink = Boolean(profile?.voaeLinked);
    const missingCarnetWithQr = !profile?.carnetImageUrl && Boolean(profile?.qrProfileUrl);
    if (!hasLink && !hasVoaeLink && !missingCarnetWithQr) return;
    if (autoSyncAttemptedUidRef.current === verifiedUser.uid) return;
    autoSyncAttemptedUidRef.current = verifiedUser.uid;

    let cancelled = false;
    const runAutoSync = async () => {
      try {
        const token = await verifiedUser.getIdToken();
        let obtainedCarnet = Boolean(profile?.carnetImageUrl);
        let syncedArt140InMain = false;

        if (hasLink) {
          const resp = await fetch('/api/unah/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              existingCourses: coursesRef.current.map((c) => ({ code: c.code, name: c.name })),
            }),
          });
          if (resp.ok && !cancelled) {
            const data = (await resp.json()) as {
              ok?: boolean;
              accountNumber?: string;
              approvedCourses?: SyncCoursePayload[];
              inProgressCourses?: SyncCoursePayload[];
              detectedCareer?: string;
              carnetImageUrl?: string;
              art140Hours?: Art140Areas | null;
              voaeActivities?: VoaeActivitySummary[];
              syncedAt?: string;
            };
            if (data.ok && !cancelled) {
              if (data.carnetImageUrl) obtainedCarnet = true;
              if (data.art140Hours) syncedArt140InMain = true;
              if (Array.isArray(data.voaeActivities) && data.voaeActivities.length > 0) {
                try {
                  localStorage.setItem(
                    `unah-voae-activities-${verifiedUser.uid}`,
                    JSON.stringify(data.voaeActivities)
                  );
                } catch {
                  // Ignore storage quota error
                }
              }
              await handleSaveUnahSync({
                accountNumber: data.accountNumber || profile?.studentAccountNumber || '',
                approvedCourses: data.approvedCourses || [],
                inProgressCourses: data.inProgressCourses || [],
                detectedCareer: data.detectedCareer,
                carnetImageUrl: data.carnetImageUrl,
                art140Hours: data.art140Hours ?? null,
                syncedAt: data.syncedAt || new Date().toISOString(),
              });
            }
          }
        }

        if (hasVoaeLink && !syncedArt140InMain && !cancelled) {
          const voaeResp = await fetch('/api/unah/sync-voae', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({}),
          });
          if (voaeResp.ok && !cancelled) {
            const voaeData = (await voaeResp.json()) as {
              ok?: boolean;
              found?: boolean;
              voaeLinked?: boolean;
              art140Hours?: Art140Areas | null;
              activities?: VoaeActivitySummary[];
              syncedAt?: string;
            };
            if (voaeData.ok && voaeData.art140Hours && !cancelled) {
              if (Array.isArray(voaeData.activities) && voaeData.activities.length > 0) {
                try {
                  localStorage.setItem(
                    `unah-voae-activities-${verifiedUser.uid}`,
                    JSON.stringify(voaeData.activities)
                  );
                } catch {
                  // Ignore storage error
                }
              }
              await updateUserArt140Hours(verifiedUser.uid, {
                art140Hours: voaeData.art140Hours,
                voaeLinked: Boolean(voaeData.voaeLinked),
                art140LastSyncAt: voaeData.syncedAt || new Date().toISOString(),
              });
            }
          }
        }

        if (!obtainedCarnet && profile?.qrProfileUrl && !cancelled) {
          const qrResp = await fetch('/api/unah/sync-carnet', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              qrProfileUrl: profile.qrProfileUrl,
            }),
          });
          if (qrResp.ok && !cancelled) {
            const qrData = (await qrResp.json()) as { carnetImageUrl?: string };
            if (qrData.carnetImageUrl && !cancelled) {
              const compressed = await compressImageSourceToDataUrl(qrData.carnetImageUrl, 380);
              if (compressed && !cancelled) {
                await updateUserTrayectoriaAvatar(verifiedUser.uid, {
                  trayectoriaAvatarMode: profile?.trayectoriaAvatarMode || 'carnet',
                  carnetImageUrl: compressed,
                });
              }
            }
          }
        }
      } catch {
        // Silent background sync: never blocks app load if UNAH portal times out
      }
    };

    void runAutoSync();
    return () => {
      cancelled = true;
    };
  }, [
    verifiedUser,
    profileReady,
    profile?.unahLinked,
    profile?.voaeLinked,
    profile?.studentAccountNumber,
    profile?.carnetImageUrl,
    profile?.qrProfileUrl,
    profile?.trayectoriaAvatarMode,
    handleSaveUnahSync,
  ]);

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
    await signOut(auth);
  };

  const handleUnlinkUnah = async () => {
    if (!verifiedUser) return;
    await releaseUniversityAccountClaim(verifiedUser.uid, profile?.studentAccountNumber);
    await updateUserUnahLinkMetadata(verifiedUser.uid, {
      unahLinked: false,
      unahLastSyncAt: '',
      ...(courses.length === 0 ? { studentAccountNumber: '' } : {}),
    });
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
    if (!verifiedUser) return;
    await importPensumCourses(
      verifiedUser.uid,
      courses,
      importedCourses,
      replaceExisting,
      plans
    );

    const displayName = profile?.displayName || verifiedUser.displayName || 'Estudiante UNAH';
    const nextCareer = detectedCareer.trim() || profile?.careerName || 'Carrera UNAH';
    const autoVisual = resolveCareerVisualIdentity(
      nextCareer,
      facultyInfo?.facultyName || profile?.facultyName,
      facultyInfo?.facultyImageUrl || profile?.facultyImageUrl,
      facultyInfo?.careerLogoUrl || profile?.careerLogoUrl
    );

    const hasFacultyUpdate =
      Boolean(facultyInfo?.facultyName?.trim()) ||
      Boolean(facultyInfo?.facultyImageUrl?.trim()) ||
      Boolean(facultyInfo?.careerLogoUrl?.trim()) ||
      Boolean(autoVisual.logoUrl);

    if (hasFacultyUpdate) {
      await updateUserFacultyProfile(verifiedUser.uid, displayName, {
        careerName: nextCareer,
        facultyName: facultyInfo?.facultyName?.trim() || profile?.facultyName || '',
        facultyImageUrl:
          facultyInfo?.facultyImageUrl?.trim() || profile?.facultyImageUrl || autoVisual.logoUrl || '',
        careerLogoUrl:
          facultyInfo?.careerLogoUrl?.trim() || profile?.careerLogoUrl || autoVisual.logoUrl || '',
      });
    } else if (detectedCareer.trim()) {
      await updateUserCareer(verifiedUser.uid, displayName, detectedCareer.trim());
    }
  };

  const handleSaveGrade = async (
    courseId: string,
    approved: boolean,
    grade: number,
    approvedPeriod: string
  ) => {
    if (!verifiedUser) return;
    await recordCourseGrade(verifiedUser.uid, courseId, approved, grade, approvedPeriod);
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
  ) => {
    if (!verifiedUser) {
      return { updatedCount: 0, createdCount: 0, totalSaved: 0, totalUvSaved: 0 };
    }
    const summary = await importCampusGrades(verifiedUser.uid, courses, items, fallbackPeriodLabel);
    if (
      detectedCareer &&
      detectedCareer.trim().length >= 3 &&
      (!profile?.careerName || courses.length === 0)
    ) {
      await updateUserCareer(
        verifiedUser.uid,
        profile?.displayName || verifiedUser.displayName || 'Estudiante UNAH',
        detectedCareer.trim()
      );
    }
    return summary;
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
  ) => {
    if (!verifiedUser) {
      return { updatedCount: 0, createdCount: 0, totalSaved: 0, totalUvSaved: 0 };
    }
    const summary = await importInProgressGrades(verifiedUser.uid, courses, items, fallbackPeriodLabel);
    if (
      detectedCareer &&
      detectedCareer.trim().length >= 3 &&
      (!profile?.careerName || courses.length === 0)
    ) {
      await updateUserCareer(
        verifiedUser.uid,
        profile?.displayName || verifiedUser.displayName || 'Estudiante UNAH',
        detectedCareer.trim()
      );
    }
    return summary;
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
    if (!verifiedUser) return;
    await importInProgressGrades(
      verifiedUser.uid,
      courses,
      items.map((item) => ({
        code: item.code,
        name: item.name,
        grade: item.grade ?? 0,
        uv: item.uv || 4,
        courseType: item.courseType,
        period: item.period || periodLabel,
        difficulty: 'media',
        difficultyScore: 5,
        difficultyReason: 'Sincronizada mediante código QR de matrícula UNAH.',
        matchedExistingCode: item.code,
      })),
      periodLabel
    );
    if (
      detectedCareer &&
      detectedCareer.trim().length >= 3 &&
      (!profile?.careerName || courses.length === 0)
    ) {
      await updateUserCareer(
        verifiedUser.uid,
        profile?.displayName || verifiedUser.displayName || 'Estudiante UNAH',
        detectedCareer.trim()
      );
    }
  };

  const handleSaveQrProfileUrl = async (url: string) => {
    if (!verifiedUser) return;
    await updateUserQrProfile(verifiedUser.uid, url);
  };

  const handleCarnetDetectedFromQr = async (rawCarnetUrl: string) => {
    if (!verifiedUser) return;
    const compressed = await compressImageSourceToDataUrl(rawCarnetUrl, 640);
    if (!compressed) return;
    await updateUserUnahLinkMetadata(verifiedUser.uid, {
      unahLinked: Boolean(profile?.unahLinked),
      carnetImageUrl: compressed,
    });
  };

  const handleQrProfileDataDetected = async (info: QrProfileExtractedInfo) => {
    if (!verifiedUser) return;
    const currentProfile = profileRef.current;

    const incomingAcct = normalizeUniversityAccountNumber(info.studentAccountNumber);
    const boundAcct = normalizeUniversityAccountNumber(currentProfile?.studentAccountNumber);
    if (incomingAcct && boundAcct && incomingAcct !== boundAcct) {
      throw new Error(
        `Esta cuenta de Firestore (${verifiedUser.email || 'actual'}) ya está asignada a la cuenta universitaria ${boundAcct}. Cada cuenta universitaria debe crear su propia cuenta de Firestore con correo electrónico o Gmail.`
      );
    }

    if (/^\d{8,15}$/.test(incomingAcct)) {
      await claimUniversityAccount(verifiedUser.uid, incomingAcct);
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
    const emailPrefix = (verifiedUser.email?.split('@')[0] || '').trim();
    const shouldUpdateName =
      Boolean(info.studentName?.trim()) &&
      (!existingName || existingName === 'Estudiante UNAH' || existingName === emailPrefix);

    const hasUpdates =
      Boolean(compressedCarnet) ||
      Boolean(incomingAcct) ||
      Boolean(info.detectedCareer?.trim()) ||
      Boolean(info.detectedFaculty?.trim()) ||
      Boolean(info.qrUrl?.trim()) ||
      shouldUpdateName;

    if (!hasUpdates) return;

    await updateUserUnahLinkMetadata(verifiedUser.uid, {
      unahLinked: Boolean(currentProfile?.unahLinked),
      ...(shouldUpdateName && info.studentName ? { displayName: info.studentName.trim() } : {}),
      ...(incomingAcct ? { studentAccountNumber: incomingAcct } : {}),
      ...(compressedCarnet ? { carnetImageUrl: compressedCarnet } : {}),
      ...(info.detectedCareer?.trim() ? { careerName: nextCareer } : {}),
      ...(nextFaculty || resolvedVisual.matchedLabel
        ? { facultyName: nextFaculty || resolvedVisual.matchedLabel }
        : {}),
      ...(!currentProfile?.facultyImageUrl && resolvedVisual.logoUrl
        ? {
            facultyImageUrl: resolvedVisual.logoUrl,
            careerLogoUrl: resolvedVisual.logoUrl,
          }
        : {}),
      ...(info.qrUrl && /^https?:\/\/.+/i.test(info.qrUrl.trim())
        ? { qrProfileUrl: info.qrUrl.trim() }
        : {}),
      unahLastSyncAt: new Date().toISOString(),
    });
  };

  const handleAutoSyncCarnet = async (): Promise<{ found: boolean; message: string }> => {
    if (!verifiedUser) {
      return { found: false, message: 'Inicia sesión primero para obtener tu carnet.' };
    }
    const token = await verifiedUser.getIdToken();
    const resp = await fetch('/api/unah/sync-carnet', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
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
        await updateUserTrayectoriaAvatar(verifiedUser.uid, {
          trayectoriaAvatarMode: profile?.trayectoriaAvatarMode || 'carnet',
          carnetImageUrl: compressed,
        });
        return {
          found: true,
          message: data.message || 'Fotografía del carnet obtenida y guardada automáticamente.',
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
    if (!verifiedUser) return;
    await promoteInProgressToOfficial(verifiedUser.uid, inProgressCourses);
  };

  const handleEnrollCourseInProgress = async (
    courseSeed: SampleCourseSeed,
    periodLabel: string,
    initialGrade = 0
  ) => {
    if (!verifiedUser) return;
    await enrollCourseInProgress(verifiedUser.uid, courses, courseSeed, periodLabel, initialGrade);
  };

  const handleMarkCourseInProgress = async (course: CourseRecord) => {
    if (!verifiedUser) return;
    await recordCourseGrade(
      verifiedUser.uid,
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
    if (!verifiedUser) return;
    await upsertCourse(verifiedUser.uid, courseId, data);
  };

  const handleChangeDifficulty = async (
    course: CourseRecord,
    difficulty: DifficultyLevel
  ) => {
    if (!verifiedUser) return;
    await updateCourseDifficulty(verifiedUser.uid, course.id, course, difficulty);
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (!verifiedUser) return;
    await deleteCourse(verifiedUser.uid, courseId);
  };

  const handleSaveGeneratedPlan = async (drafts: GeneratedPeriodDraft[]) => {
    if (!verifiedUser) return;
    await saveGeneratedStudyPlan(verifiedUser.uid, plans, drafts);
  };

  const handleCreatePeriod = async (draft: GeneratedPeriodDraft) => {
    if (!verifiedUser) return;
    await createSingleStudyPeriod(verifiedUser.uid, draft);
  };

  const handleUpdatePeriod = async (period: StudyPlanPeriod) => {
    if (!verifiedUser) return;
    await updateStudyPeriod(verifiedUser.uid, period);
  };

  const handleDeletePeriod = async (planId: string) => {
    if (!verifiedUser) return;
    await deleteStudyPeriod(verifiedUser.uid, planId);
  };

  const handleDeleteAllPlans = async () => {
    if (!verifiedUser) return;
    await deleteAllStudyPlans(verifiedUser.uid, plans);
  };

  const handleSaveFacultyProfile = async (input: {
    careerName: string;
    facultyName: string;
    facultyImageUrl: string;
    careerLogoUrl?: string;
    carnetImageUrl?: string;
  }) => {
    if (!verifiedUser) return;
    await updateUserFacultyProfile(
      verifiedUser.uid,
      profile?.displayName || verifiedUser.displayName || 'Estudiante UNAH',
      input
    );
  };

  const handleSaveTrayectoriaAvatar = async (input: {
    trayectoriaAvatarMode: TrayectoriaAvatarMode;
    trayectoriaAvatarUrl?: string;
    carnetImageUrl?: string;
  }) => {
    if (!verifiedUser) return;
    await updateUserTrayectoriaAvatar(verifiedUser.uid, input);
  };

  const handleUploadCarnetImage = async (carnetDataUrl: string) => {
    if (!verifiedUser) return;
    await updateUserTrayectoriaAvatar(verifiedUser.uid, {
      trayectoriaAvatarMode: profile?.trayectoriaAvatarMode || 'carnet',
      carnetImageUrl: carnetDataUrl,
    });
  };

  const handleSaveArt140 = async (
    hours: Art140Areas,
    options?: { voaeLinked?: boolean; art140LastSyncAt?: string }
  ) => {
    if (!verifiedUser) return;
    await updateUserArt140Hours(verifiedUser.uid, {
      art140Hours: hours,
      ...options,
    });
  };

  const handleSyncVoae = async (input?: SyncVoaeInput): Promise<SyncVoaeResponse> => {
    if (!verifiedUser) {
      return {
        found: false,
        voaeLinked: false,
        art140Hours: null,
        message: 'Inicia sesión primero para consultar tus horas del Artículo 140.',
      };
    }
    const bodyPayload =
      typeof input === 'string'
        ? { rawText: input }
        : {
            rawText: input?.rawText || '',
            accountNumber: input?.accountNumber || '',
            voaePassword: input?.voaePassword || '',
          };

    const token = await verifiedUser.getIdToken();
    const resp = await fetch('/api/unah/sync-voae', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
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
    if (data.art140Hours) {
      await updateUserArt140Hours(verifiedUser.uid, {
        art140Hours: data.art140Hours,
        voaeLinked: Boolean(data.voaeLinked),
        art140LastSyncAt: data.syncedAt || new Date().toISOString(),
      });
    }
    return {
      found: Boolean(data.found),
      voaeLinked: Boolean(data.voaeLinked),
      art140Hours: data.art140Hours ?? null,
      activities: Array.isArray(data.activities) ? data.activities : undefined,
      requiresVoaeCredentials: Boolean(data.requiresVoaeCredentials),
      syncedAt: data.syncedAt,
      message: data.message || 'Consulta de Artículo 140 completada.',
    };
  };

  const handleSaveCampusInfo = async (
    courseId: string,
    campusSummary: string,
    grade?: number,
    periodLabel?: string
  ) => {
    if (!verifiedUser) return;
    await updateCourseCampusInfo(verifiedUser.uid, courseId, campusSummary, grade, periodLabel);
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
      count: courses.length,
    },
    {
      id: 'trayectoria',
      label: 'Trayectoria',
      icon: Compass,
      count: stats.approvedCourses + inProgressCount,
    },
    {
      id: 'plan',
      label: 'Plan de Estudio',
      icon: CalendarRange,
      count: plans.length,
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
                : 'Centro de Ayuda';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        {/* Title + UNAH Shield at opposite end (justify-between) */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight whitespace-nowrap block">
              UNAH Score
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate block">
              Control Académico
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
          {/* UNAH Account Link Status Row */}
          <button
            type="button"
            onClick={() => setUnahLinkTab(profile?.unahLinked ? 'credentials' : 'qr')}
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
                imageUrl={profile?.facultyImageUrl || visual.logoUrl}
                facultyName={profile?.facultyName}
                careerName={profile?.careerName}
                sizeClass="w-10 h-10 rounded-lg"
                iconClass="w-4 h-4"
              />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {profile?.displayName || verifiedUser.displayName || 'Estudiante UNAH'}
              </p>
              {verifiedUser.email && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate" title={verifiedUser.email}>
                  {verifiedUser.providerData.some((p) => p.providerId === 'google.com')
                    ? 'Gmail: '
                    : 'Correo: '}
                  {verifiedUser.email}
                </p>
              )}
              {profile?.studentAccountNumber && (
                <p className="text-[10px] font-mono text-sky-700 dark:text-sky-400 truncate">
                  Cuenta UNAH: {profile.studentAccountNumber}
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
            onClick={handleSignOut}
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
              {verifiedUser.email && (
                <div className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Firestore: <strong className="text-slate-700 dark:text-slate-200">{verifiedUser.email}</strong>
                  {profile?.studentAccountNumber ? ` · UNAH ${profile.studentAccountNumber}` : ''}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setUnahLinkTab(profile?.unahLinked ? 'credentials' : 'qr');
                }}
                className="group w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg"
              >
                <Link2 className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
                {profile?.unahLinked ? 'Sincronizar UNAH' : 'Vincular Cuenta UNAH'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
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
              title="Copiar enlace público de la app (cada estudiante usa su propia cuenta en Firestore)"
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
              onClick={() => setUnahLinkTab(profile?.unahLinked ? 'credentials' : 'qr')}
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
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onOpenUnahLink={() => setUnahLinkTab(profile?.unahLinked ? 'credentials' : 'qr')}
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
              onSwitchFirestoreAccount={handleSignOut}
              onNavigateToApproved={() => setActiveTab('grades')}
            />
          ) : activeTab === 'pensum' ? (
            <PensumChecklistView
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
            />
          ) : activeTab === 'trayectoria' ? (
            <TrayectoriaView
              profile={profile}
              courses={courses}
              isDark={isDark}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenFacultyModal={() => setFacultyModalTab('carnet')}
              onOpenUnahLink={() => setUnahLinkTab('qr')}
              onOpenUnahQrLink={() => setUnahLinkTab('qr')}
              onLookupCampusCourse={(c) => setCampusLookupTarget(c)}
              onAutoSyncCarnet={handleAutoSyncCarnet}
              onSaveTrayectoriaAvatar={handleSaveTrayectoriaAvatar}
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
          ) : (
            <AyudaView
              onOpenUnahLink={() => setUnahLinkTab('qr')}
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
        initialFacultyImageUrl={profile?.facultyImageUrl}
        onSaveCourses={handleSaveImportedPensum}
      />

      <CampusImportModal
        isOpen={campusImportOpen}
        onClose={() => setCampusImportOpen(false)}
        existingCourses={courses}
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
          onClose={() => setUnahLinkTab(null)}
          onSyncCompleted={handleSaveUnahSync}
          onUnlinked={handleUnlinkUnah}
          onSaveQrProfileUrl={handleSaveQrProfileUrl}
          onSyncQrCourses={handleSyncQrCourses}
          onQrProfileDataDetected={handleQrProfileDataDetected}
          onSwitchFirestoreAccount={handleSignOut}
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
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [, setVerificationTick] = useState(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  if (!authReady) {
    return <AppLoadingSplash message="Iniciando sesión y verificando actualización..." />;
  }

  const verifiedUser = user && !requiresEmailVerification(user) ? user : null;

  if (!verifiedUser) {
    return (
      <AuthView
        pendingVerificationUser={user && requiresEmailVerification(user) ? user : null}
        onVerificationComplete={async () => {
          if (auth.currentUser && !requiresEmailVerification(auth.currentUser)) {
            setUser(auth.currentUser);
            setVerificationTick((t) => t + 1);
          }
        }}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      key={verifiedUser.uid}
      verifiedUser={verifiedUser}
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
