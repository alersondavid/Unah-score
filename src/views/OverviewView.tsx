import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  Compass,
  Download,
  FileDown,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  ImagePlus,
  Layers,
  Link2,
  ListTodo,
  Loader2,
  Maximize2,
  RefreshCw,
  Share2,
  ShieldCheck,
  Target,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type {
  SyncVoaeInput,
  SyncVoaeResponse,
  VoaeActivitySummary,
} from '../components/Art140Card';
import { DifficultyText } from '../components/DifficultyText';
import { FacultyEmblem } from '../components/FacultyEmblem';
import { LempiraBillIcon } from '../components/LempiraBillIcon';
import { OfficialPortalLogo } from '../components/OfficialPortalLogo';
import { PeriodIndexChart } from '../components/PeriodIndexChart';
import { PeriodProjectionCard } from '../components/PeriodProjectionCard';
import { UnahDigitalCarnet } from '../components/UnahDigitalCarnet';
import { UvCircularProgress } from '../components/UvCircularProgress';
import { useInViewScroll, useScrollAnimatedNumber } from '../hooks/useInViewScroll';
import { filterCompletedVoaeActivities } from '../utils/voaeFilter';
import { resolveCareerVisualIdentity } from '../data/careerLogos';
import {
  formatHonduranIdentityNumber,
  isPlaceholderStudentName,
  resolveStudentDisplayName,
  sanitizeInstitutionalEmail,
} from '../services/internalStorageService';
import {
  analyzePensumImportance,
  buildStudyFocusRecommendations,
  getCourseTypeLabel,
  isCourseInProgress,
  type AcademicStats,
  type AccountStatementEntry,
  type Art140Areas,
  type CourseRecord,
  type StudyPlanPeriod,
  type UserProfile,
} from '../types/academic';
import {
  downloadCarnetPdf,
  downloadCarnetPng,
  renderCarnetThumbnailPngDataUrl,
  shareCarnetPng,
  type CarnetExportData,
} from '../utils/carnetExport';
import {
  getCourseUnmetPrerequisites,
  getDefaultNextPeriodFromCourses,
  getPendingCoursesForPlan,
  normalizeCodeKey,
} from '../utils/studyPlanGenerator';

export type OverviewNavTab =
  | 'overview'
  | 'grades'
  | 'in_progress'
  | 'remaining'
  | 'pensum'
  | 'trayectoria'
  | 'plan'
  | 'account_statement'
  | 'art140'
  | 'difficulty'
  | 'ayuda';

interface OverviewViewProps {
  profile: UserProfile | null;
  fallbackDisplayName?: string;
  courses: CourseRecord[];
  pensumCourses?: CourseRecord[];
  plans: StudyPlanPeriod[];
  stats: AcademicStats;
  isDark: boolean;
  onOpenUploadPensum: () => void;
  onOpenCampusImport: () => void;
  onOpenUnahLink: () => void;
  onSyncUnahNow?: () => Promise<void>;
  onOpenFacultyModal: () => void;
  onOpenCarnetModal?: () => void;
  onNavigate: (tab: OverviewNavTab) => void;
  onOpenGradeModal: (course: CourseRecord) => void;
  onPromoteInProgress: (inProgressCourses: CourseRecord[]) => Promise<void>;
  onAutoSyncCarnet?: () => Promise<{ found: boolean; message: string }>;
  onUploadCarnetImage?: (
    carnetDataUrl: string
  ) => Promise<{
    studentName?: string;
    identityNumber?: string;
    institutionalEmail?: string;
  } | void>;
  onSaveArt140: (
    hours: Art140Areas,
    options?: { voaeLinked?: boolean; art140LastSyncAt?: string }
  ) => Promise<void>;
  onSyncVoae: (input?: SyncVoaeInput) => Promise<SyncVoaeResponse>;
  voaeActivities?: VoaeActivitySummary[];
  accountStatementEntries?: AccountStatementEntry[];
  getAuthHeaders?: () => Promise<Record<string, string>>;
}

export function OverviewView({
  profile,
  fallbackDisplayName,
  courses,
  pensumCourses,
  plans,
  stats,
  isDark,
  onOpenUploadPensum,
  onOpenCampusImport,
  onOpenUnahLink,
  onSyncUnahNow,
  onOpenFacultyModal,
  onOpenCarnetModal,
  onNavigate,
  onOpenGradeModal,
  onPromoteInProgress,
  onAutoSyncCarnet,
  voaeActivities,
  accountStatementEntries = [],
  getAuthHeaders,
}: OverviewViewProps) {
  const [syncingCarnet, setSyncingCarnet] = useState(false);
  const [carnetNote, setCarnetNote] = useState<{ found: boolean; text: string } | null>(null);
  const [carnetLightboxOpen, setCarnetLightboxOpen] = useState(false);
  const [carnetLightboxMode, setCarnetLightboxMode] = useState<'digital' | 'back' | 'original'>('digital');
  const [exportingCarnetAction, setExportingCarnetAction] = useState<
    null | 'png-front' | 'png-back' | 'pdf' | 'share' | 'apple-wallet'
  >(null);
  const [showWalletGuide, setShowWalletGuide] = useState(false);
  const [appleWalletConfigured, setAppleWalletConfigured] = useState<boolean | null>(null);
  const [carnetExportMessage, setCarnetExportMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!carnetLightboxOpen) return;
    let cancelled = false;
    void fetch('/api/carnet/apple-wallet-status', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (!cancelled && data && typeof data.configured === 'boolean') {
          setAppleWalletConfigured(data.configured);
        }
      })
      .catch(() => {
        if (!cancelled) setAppleWalletConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, [carnetLightboxOpen]);

  const currentPeriodLabel = useMemo(() => {
    const active = courses.find((c) => isCourseInProgress(c) && c.approvedPeriod?.trim());
    return active?.approvedPeriod?.trim() || '';
  }, [courses]);

  const resolvedStudentName = resolveStudentDisplayName(
    [profile?.displayName, fallbackDisplayName],
    profile?.institutionalEmail
  );
  const hasRealStudentName = !isPlaceholderStudentName(
    resolvedStudentName,
    profile?.institutionalEmail
  );

  const resolvedIdentityNumber = formatHonduranIdentityNumber(profile?.identityNumber);
  const resolvedInstitutionalEmail = sanitizeInstitutionalEmail(profile?.institutionalEmail);

  const openCarnetConfig = () => {
    if (onOpenCarnetModal) {
      onOpenCarnetModal();
    } else {
      onOpenFacultyModal();
    }
  };

  const handleSyncCarnetClick = async () => {
    if (!onAutoSyncCarnet) return;
    setSyncingCarnet(true);
    setCarnetNote(null);
    try {
      const res = await onAutoSyncCarnet();
      setCarnetNote({ found: res.found, text: res.message });
    } catch (err) {
      setCarnetNote({
        found: false,
        text: err instanceof Error ? err.message : 'No se pudo obtener el carnet automáticamente.',
      });
    } finally {
      setSyncingCarnet(false);
    }
  };
  const importanceMap = useMemo(
    () => analyzePensumImportance(courses, profile?.careerName),
    [courses, profile?.careerName]
  );

  const focusSummary = useMemo(
    () => buildStudyFocusRecommendations(courses, profile?.careerName),
    [courses, profile?.careerName]
  );

  const {
    ref: kpiSectionRef,
    inView: kpiInView,
    prefersReducedMotion: kpiReducedMotion,
  } = useInViewScroll<HTMLElement>({ threshold: 0.2, replayOnReenter: true });
  const {
    ref: art140SummaryRef,
    inView: art140InView,
    prefersReducedMotion: art140ReducedMotion,
  } = useInViewScroll<HTMLElement>({ threshold: 0.2, replayOnReenter: true });

  const animatedWeightedAvg = useScrollAnimatedNumber(
    stats.weightedAverage,
    kpiInView,
    850,
    kpiReducedMotion
  );
  const animatedApprovedCourses = Math.round(
    useScrollAnimatedNumber(stats.approvedCourses, kpiInView, 820, kpiReducedMotion)
  );
  const animatedApprovedUv = Math.round(
    useScrollAnimatedNumber(stats.approvedUv, kpiInView, 850, kpiReducedMotion)
  );
  const animatedProgressPercent = useScrollAnimatedNumber(
    stats.progressPercent,
    kpiInView,
    900,
    kpiReducedMotion
  );

  const overviewArt140Total =
    (profile?.art140Hours?.cientifico ?? 0) +
    (profile?.art140Hours?.cultural ?? 0) +
    (profile?.art140Hours?.deportivo ?? 0) +
    (profile?.art140Hours?.social ?? 0);
  const animatedOverviewArt140Total = Math.round(
    useScrollAnimatedNumber(overviewArt140Total, art140InView, 850, art140ReducedMotion)
  );

  const approvedCodes = new Set(
    courses.filter((c) => c.approved).map((c) => c.code.toUpperCase())
  );

  const eligiblePending = courses
    .filter(
      (c) =>
        !c.approved &&
        !isCourseInProgress(c) &&
        getCourseUnmetPrerequisites(c, approvedCodes).length === 0
    )
    .sort((a, b) => {
      const aImp = importanceMap.get(a.id)?.level === 'importante' ? 0 : 1;
      const bImp = importanceMap.get(b.id)?.level === 'importante' ? 0 : 1;
      if (aImp !== bImp) return aImp - bImp;
      return (importanceMap.get(b.id)?.priorityScore || 0) - (importanceMap.get(a.id)?.priorityScore || 0);
    })
    .slice(0, 6);

  const inProgressCount = courses.filter(isCourseInProgress).length;
  const remainingCoursesCount = useMemo(
    () => getPendingCoursesForPlan(courses).length,
    [courses]
  );
  const courseById = useMemo(() => {
    const map = new Map<string, CourseRecord>();
    if (pensumCourses) {
      for (const c of pensumCourses) {
        map.set(c.id, c);
      }
    }
    for (const c of courses) {
      map.set(c.id, c);
    }
    return map;
  }, [courses, pensumCourses]);

  const pendingCoursesForPlan = useMemo(
    () => getPendingCoursesForPlan(courses),
    [courses]
  );

  const pendingIdSet = useMemo(
    () => new Set(pendingCoursesForPlan.map((c) => c.id)),
    [pendingCoursesForPlan]
  );

  const pendingNormSet = useMemo(
    () => new Set(pendingCoursesForPlan.map((c) => normalizeCodeKey(c.code))),
    [pendingCoursesForPlan]
  );

  const nextPlanInfo = useMemo<{ period: StudyPlanPeriod; selectedCourses: CourseRecord[] } | null>(() => {
    if (plans.length === 0) return null;

    const getSortKey = (label: string): number | null => {
      const normalized = label.toUpperCase().replace(/\s+/g, ' ').trim();
      const yearMatch = normalized.match(/\b(20\d{2})\b/);
      if (!yearMatch) return null;
      const year = Number(yearMatch[1]);
      let pacNum = 1;
      if (/\bIII\s*PAC\b|\bPAC\s*III\b|\b3\s*PAC\b|\bPAC\s*3\b/.test(normalized)) {
        pacNum = 3;
      } else if (/\bII\s*PAC\b|\bPAC\s*II\b|\b2\s*PAC\b|\bPAC\s*2\b/.test(normalized)) {
        pacNum = 2;
      } else if (/\bI\s*PAC\b|\bPAC\s*I\b|\b1\s*PAC\b|\bPAC\s*1\b/.test(normalized)) {
        pacNum = 1;
      }
      return year * 10 + pacNum;
    };

    const getPeriodCourses = (period: StudyPlanPeriod): CourseRecord[] => {
      const seen = new Set<string>();
      const list: CourseRecord[] = [];
      for (const cid of period.courseIds) {
        const c = courseById.get(cid);
        if (!c) continue;
        if (c.approved || c.grade >= 65 || isCourseInProgress(c)) continue;
        const norm = normalizeCodeKey(c.code);
        if (!pendingIdSet.has(c.id) && !pendingNormSet.has(norm)) continue;
        if (seen.has(norm)) continue;
        seen.add(norm);
        list.push(c);
      }
      return list;
    };

    const sorted = [...plans].sort((a, b) => {
      const ka = getSortKey(a.label);
      const kb = getSortKey(b.label);
      if (ka !== null && kb !== null && ka !== kb) return ka - kb;
      return a.orderIndex - b.orderIndex;
    });

    const expectedNext = getDefaultNextPeriodFromCourses(courses);
    const expectedKey = expectedNext.year * 10 + expectedNext.pac;

    const enriched = sorted.map((period) => ({
      period,
      sortKey: getSortKey(period.label),
      selectedCourses: getPeriodCourses(period),
    }));

    const exactWithCourses = enriched.find(
      (item) => item.sortKey === expectedKey && item.selectedCourses.length > 0
    );
    if (exactWithCourses) {
      return {
        period: exactWithCourses.period,
        selectedCourses: exactWithCourses.selectedCourses,
      };
    }

    const upcomingWithCourses = enriched.find(
      (item) =>
        item.sortKey !== null &&
        item.sortKey >= expectedKey &&
        item.selectedCourses.length > 0
    );
    if (upcomingWithCourses) {
      return {
        period: upcomingWithCourses.period,
        selectedCourses: upcomingWithCourses.selectedCourses,
      };
    }

    const firstWithCourses = enriched.find((item) => item.selectedCourses.length > 0);
    if (firstWithCourses) {
      return {
        period: firstWithCourses.period,
        selectedCourses: firstWithCourses.selectedCourses,
      };
    }

    const exactEmpty = enriched.find((item) => item.sortKey === expectedKey);
    const fallback = exactEmpty ?? enriched[0];
    return fallback
      ? { period: fallback.period, selectedCourses: fallback.selectedCourses }
      : null;
  }, [plans, courses, courseById, pendingIdSet, pendingNormSet]);

  const visual = resolveCareerVisualIdentity(
    profile?.careerName,
    profile?.facultyName,
    profile?.facultyImageUrl,
    profile?.careerLogoUrl
  );

  const resolvedFacultyLogoUrl =
    profile?.careerLogoUrl || profile?.facultyImageUrl || visual.logoUrl;

  const carnetExportPayload: CarnetExportData = {
    studentName: resolvedStudentName,
    studentAccountNumber: profile?.studentAccountNumber,
    identityNumber: resolvedIdentityNumber,
    institutionalEmail: resolvedInstitutionalEmail,
    careerName: profile?.careerName,
    facultyName: profile?.facultyName || visual.facultyDefault,
    currentPeriodLabel,
    carnetImageUrl: profile?.carnetImageUrl,
    facultyLogoUrl: resolvedFacultyLogoUrl,
  };

  const handleAddToAppleWallet = async () => {
    setExportingCarnetAction('apple-wallet');
    setCarnetExportMessage(null);
    try {
      const authHeaders = getAuthHeaders ? await getAuthHeaders() : {};
      const thumbnailPngDataUrl = await renderCarnetThumbnailPngDataUrl(
        carnetExportPayload.carnetImageUrl
      );
      const resp = await fetch('/api/carnet/apple-wallet-ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          studentName: carnetExportPayload.studentName,
          studentAccountNumber: carnetExportPayload.studentAccountNumber,
          identityNumber: carnetExportPayload.identityNumber,
          institutionalEmail: carnetExportPayload.institutionalEmail,
          careerName: carnetExportPayload.careerName,
          facultyName: carnetExportPayload.facultyName,
          currentPeriodLabel: carnetExportPayload.currentPeriodLabel,
          thumbnailPngDataUrl,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        configured?: boolean;
        downloadUrl?: string;
        error?: string;
      };

      if (!resp.ok || !data.downloadUrl) {
        if (resp.status === 503 || data.configured === false) {
          setAppleWalletConfigured(false);
          setShowWalletGuide(true);
        }
        throw new Error(
          data.error ||
            'El servidor aún no tiene certificados oficiales de Apple Developer para emitir pases .pkpass.'
        );
      }

      setAppleWalletConfigured(true);
      setCarnetExportMessage({
        ok: true,
        text: 'Abriendo tu carné firmado (.pkpass) para agregarlo a Apple Wallet...',
      });
      window.location.assign(data.downloadUrl);
    } catch (err) {
      setCarnetExportMessage({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo generar el pase para Apple Wallet.',
      });
    } finally {
      setExportingCarnetAction(null);
    }
  };

  const handleExportCarnet = async (action: 'png-front' | 'png-back' | 'pdf' | 'share') => {
    setExportingCarnetAction(action);
    setCarnetExportMessage(null);
    try {
      if (action === 'png-front') {
        await downloadCarnetPng(carnetExportPayload, 'front');
        setCarnetExportMessage({
          ok: true,
          text: 'Imagen PNG del frente descargada en alta resolución.',
        });
      } else if (action === 'png-back') {
        await downloadCarnetPng(carnetExportPayload, 'back');
        setCarnetExportMessage({
          ok: true,
          text: 'Imagen PNG del reverso descargada en alta resolución.',
        });
      } else if (action === 'pdf') {
        await downloadCarnetPdf(carnetExportPayload);
        setCarnetExportMessage({
          ok: true,
          text: 'PDF tamaño carné (frente y reverso) descargado correctamente.',
        });
      } else {
        const res = await shareCarnetPng(carnetExportPayload);
        setCarnetExportMessage({
          ok: true,
          text:
            res === 'shared'
              ? 'Carné listo para guardar en Fotos, Archivos o Google Wallet.'
              : 'Carné descargado en PNG listo para guardar en tu billetera virtual.',
        });
      }
    } catch (err) {
      setCarnetExportMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo exportar el carné digital.',
      });
    } finally {
      setExportingCarnetAction(null);
    }
  };

  const carnetLightbox = carnetLightboxOpen ? (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 dark:bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Vista ampliada de credencial estudiantil"
      onClick={() => setCarnetLightboxOpen(false)}
    >
      <div
        className="dash-scale-in bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Credencial Estudiantil UNAH — Carnet Digital
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {resolvedStudentName}
              {resolvedIdentityNumber ? ` · Identidad ${resolvedIdentityNumber}` : ''}
              {profile?.studentAccountNumber ? ` · Cuenta ${profile.studentAccountNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCarnetLightboxOpen(false)}
            aria-label="Cerrar vista ampliada"
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setCarnetLightboxMode('digital')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              carnetLightboxMode === 'digital'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Frente Oficial
          </button>
          <button
            type="button"
            onClick={() => setCarnetLightboxMode('back')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              carnetLightboxMode === 'back'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Reverso
          </button>
          {profile?.carnetImageUrl && (
            <button
              type="button"
              onClick={() => setCarnetLightboxMode('original')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                carnetLightboxMode === 'original'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Imagen Original
            </button>
          )}
        </div>

        {carnetLightboxMode === 'original' && profile?.carnetImageUrl ? (
          <div className="bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3 flex items-center justify-center">
            <img
              src={profile.carnetImageUrl}
              alt="Credencial Universitaria UNAH ampliada"
              referrerPolicy="no-referrer"
              className="max-h-[70vh] w-auto object-contain rounded-lg"
            />
          </div>
        ) : (
          <div className="py-1">
            <UnahDigitalCarnet
              studentName={resolvedStudentName}
              studentAccountNumber={profile?.studentAccountNumber}
              identityNumber={resolvedIdentityNumber}
              institutionalEmail={resolvedInstitutionalEmail}
              careerName={profile?.careerName}
              facultyName={profile?.facultyName || visual.facultyDefault}
              currentPeriodLabel={currentPeriodLabel}
              carnetImageUrl={profile?.carnetImageUrl}
              facultyLogoUrl={resolvedFacultyLogoUrl}
              isLinked={Boolean(profile?.unahLinked)}
              isRegistroLinked={Boolean(profile?.registroLinked)}
              size="expanded"
              side={carnetLightboxMode === 'back' ? 'back' : 'front'}
            />
          </div>
        )}

        {/* Download & Virtual Wallet Section */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Descargar y Billetera Virtual
            </p>
            <button
              type="button"
              onClick={() => setShowWalletGuide((v) => !v)}
              className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              {showWalletGuide ? 'Ocultar guía de billetera' : '¿Cómo llevarlo en Apple / Google Wallet?'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingCarnetAction !== null}
              onClick={() => void handleAddToAppleWallet()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-black hover:bg-neutral-800 dark:bg-black dark:border dark:border-white/25 dark:hover:bg-neutral-900 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {exportingCarnetAction === 'apple-wallet' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wallet className="w-3.5 h-3.5 text-[#ffd200]" />
              )}
              Agregar a Apple Wallet
            </button>

            <button
              type="button"
              disabled={exportingCarnetAction !== null}
              onClick={() => void handleExportCarnet('png-front')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {exportingCarnetAction === 'png-front' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Descargar Frente (PNG)
            </button>

            <button
              type="button"
              disabled={exportingCarnetAction !== null}
              onClick={() => void handleExportCarnet('png-back')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {exportingCarnetAction === 'png-back' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Descargar Reverso (PNG)
            </button>

            <button
              type="button"
              disabled={exportingCarnetAction !== null}
              onClick={() => void handleExportCarnet('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {exportingCarnetAction === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              Descargar PDF (Frente y Reverso)
            </button>

            <button
              type="button"
              disabled={exportingCarnetAction !== null}
              onClick={() => void handleExportCarnet('share')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 hover:bg-sky-100/70 dark:hover:bg-sky-950/60 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {exportingCarnetAction === 'share' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              Guardar / Compartir
            </button>
          </div>

          {carnetExportMessage && (
            <p
              className={`text-[11px] font-medium ${
                carnetExportMessage.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {carnetExportMessage.text}
            </p>
          )}

          {showWalletGuide && (
            <div className="rounded-lg border border-sky-200/80 dark:border-sky-800/60 bg-white dark:bg-slate-900 p-3 space-y-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                <strong className="text-slate-900 dark:text-slate-100">iPhone / Apple Wallet:</strong>{' '}
                {appleWalletConfigured ? (
                  <>
                    toca <strong>Agregar a Apple Wallet</strong> desde Safari en tu iPhone para abrir la hoja oficial y guardar tu carné firmado (<code className="font-mono text-[10px]">.pkpass</code>) directamente en la app Wallet.
                  </>
                ) : (
                  <>
                    la app ya está preparada en el servidor para emitir pases reales <code className="font-mono text-[10px]">.pkpass</code>, pero Apple bloquea cualquier pase que no esté firmado con el certificado oficial de <strong>Apple Developer (Pass Type ID + WWDR)</strong>. Mientras el administrador o la UNAH configuran esos certificados en el servidor, usa <strong>Guardar / Compartir</strong> o <strong>Descargar PDF</strong> para guardarlo en <strong>Fotos</strong> o <strong>Archivos</strong> en tu iPhone.
                  </>
                )}
              </p>
              <p>
                <strong className="text-slate-900 dark:text-slate-100">Google Wallet (Android):</strong>{' '}
                descarga el frente en <strong>PNG</strong>, abre la app <strong>Google Wallet</strong> y selecciona{' '}
                <em>Agregar a Wallet → Todo lo demás → Foto</em> para llevarlo como pase digital en tu teléfono.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setCarnetLightboxOpen(false);
              openCarnetConfig();
            }}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
          >
            Facultad / Carnet
          </button>
          <button
            type="button"
            onClick={() => setCarnetLightboxOpen(false)}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (courses.length === 0) {
    return (
      <div className="space-y-6 max-w-3xl mx-auto my-6">
        <div className="dash-enter dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-5">
          <img
            src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
            alt="Escudo UNAH"
            className="w-16 h-16 mx-auto rounded-xl object-contain bg-white p-1.5 border border-slate-200 dark:border-slate-700"
          />
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Bienvenido a UNAH Score{hasRealStudentName ? `, ${resolvedStudentName.split(' ')[0]}` : ''}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
              Vincula tu cuenta UNAH una sola vez para sincronizar automáticamente tus notas aprobadas, carnet universitario y puntajes en curso, o sube el pensum PDF/web de tu facultad.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onOpenUnahLink}
              className="group inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors cursor-pointer"
            >
              <Link2 className="w-4 h-4 transition-transform duration-200 group-hover:rotate-12" />
              {profile?.unahLinked ? 'Sincronizar Cuenta UNAH' : 'Vincular Cuenta UNAH'}
            </button>
            <button
              type="button"
              onClick={onOpenUploadPensum}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <Upload className="w-4 h-4" />
              Subir Pensum (PDF / Web)
            </button>
            <button
              type="button"
              onClick={onOpenFacultyModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              Facultad y Credencial
            </button>
            <button
              type="button"
              onClick={() => onNavigate('account_statement')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              <LempiraBillIcon className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              Estado de Cuenta
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ayuda')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              <HelpCircle className="w-4 h-4" />
              Ver Guía de Ayuda
            </button>
          </div>
        </div>

        {/* Credencial Estudiantil con Carnet Digital UNAH */}
        <div className="dash-enter dash-delay-2 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Credencial Estudiantil — Carnet Digital
            </p>
            <button
              type="button"
              onClick={() => {
                setCarnetLightboxMode('digital');
                setCarnetLightboxOpen(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              <Maximize2 className="w-3 h-3" />
              Ampliar
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCarnetLightboxMode('digital');
              setCarnetLightboxOpen(true);
            }}
            aria-label="Ampliar carnet estudiantil digital UNAH"
            className="w-full max-w-[360px] mx-auto text-left hover:opacity-95 transition-opacity focus:outline-none focus:ring-2 focus:ring-sky-500 rounded-xl"
          >
            <UnahDigitalCarnet
              studentName={resolvedStudentName}
              studentAccountNumber={profile?.studentAccountNumber}
              identityNumber={resolvedIdentityNumber}
              institutionalEmail={resolvedInstitutionalEmail}
              careerName={profile?.careerName}
              facultyName={profile?.facultyName || visual.facultyDefault}
              currentPeriodLabel={currentPeriodLabel}
              carnetImageUrl={profile?.carnetImageUrl}
              facultyLogoUrl={resolvedFacultyLogoUrl}
              isLinked={Boolean(profile?.unahLinked)}
              isRegistroLinked={Boolean(profile?.registroLinked)}
            />
          </button>

          <div className="flex-1 min-w-0 space-y-2 text-center w-full">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Tu carné digital y fotografía se integran automáticamente al vincular tu cuenta desde Sincronización UNAH.
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              {onAutoSyncCarnet && (profile?.unahLinked || profile?.qrProfileUrl) ? (
                <button
                  type="button"
                  disabled={syncingCarnet}
                  onClick={handleSyncCarnetClick}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-lg disabled:opacity-60"
                >
                  {syncingCarnet ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Obtener automático
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenUnahLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Vincular UNAH
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setCarnetExportMessage(null);
                  setShowWalletGuide(true);
                  setCarnetLightboxMode('digital');
                  setCarnetLightboxOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/70 dark:hover:bg-sky-950/50 rounded-lg cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                Descargar / Wallet
              </button>

              <button
                type="button"
                onClick={openCarnetConfig}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline-offset-2 hover:underline"
              >
                Opciones
              </button>
            </div>
            {carnetNote && (
              <p
                className={`text-xs leading-snug ${
                  carnetNote.found
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {carnetNote.text}
              </p>
            )}
          </div>
        </div>
        {carnetLightbox}
      </div>
    );
  }

  const clampedCareerProgress = Math.min(100, Math.max(0, stats.progressPercent));

  return (
    <div>
      {/* Barra fina de progreso de carrera */}
      <div
        className="w-full -mt-1 mb-4 print:hidden"
        role="progressbar"
        aria-label="Progreso de la carrera"
        aria-valuenow={Math.round(clampedCareerProgress)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            Progreso de carrera
          </span>
          <span className="text-[11px] font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
            {clampedCareerProgress.toFixed(1)}% · {stats.approvedCourses}/{stats.totalCourses} clases
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 dark:bg-emerald-400 transition-[width] duration-700 ease-out"
            style={{ width: `${clampedCareerProgress}%` }}
          />
        </div>
      </div>

      <div className="space-y-8">
      {/* Faculty & Student Credential (Carnet) Split Identity Header */}
      <section className="dash-enter grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Facultad + Carrera */}
        <div className="dash-card-hover lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-center">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <FacultyEmblem
                  imageUrl={profile?.careerLogoUrl || profile?.facultyImageUrl || visual.logoUrl}
                  facultyName={profile?.facultyName}
                  careerName={profile?.careerName}
                  sizeClass="w-11 h-11 sm:w-12 sm:h-12 rounded-xl"
                  iconClass="w-6 h-6"
                />
                <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  {profile?.careerName || 'Carrera UNAH'}
                </h1>
              </div>
              {profile?.registroLinked ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Cuenta UNAH vinculada
                </span>
              ) : profile?.unahLinked ? (
                <button
                  type="button"
                  onClick={onOpenUnahLink}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  Registro pendiente de verificar
                </button>
              ) : null}
            </div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {resolvedStudentName}
                </p>
                {!hasRealStudentName && (
                  <button
                    type="button"
                    onClick={onOpenUnahLink}
                    className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Extraer nombre desde Registro UNAH →
                  </button>
                )}
              </div>
              {(resolvedIdentityNumber || resolvedInstitutionalEmail) && (
                <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
                  {resolvedIdentityNumber ? `Identidad: ${resolvedIdentityNumber}` : ''}
                  {resolvedIdentityNumber && resolvedInstitutionalEmail ? ' · ' : ''}
                  {resolvedInstitutionalEmail || ''}
                </p>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {profile?.facultyName || visual.facultyDefault || 'Agrega el nombre e imagen de tu facultad UNAH'}
              </p>
              {(profile?.registroLinked || profile?.campusLinked || profile?.voaeLinked) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {profile?.registroLinked && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                      <OfficialPortalLogo portal="registro" size="xs" />
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      Registro
                    </span>
                  )}
                  {profile?.campusLinked && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                      <OfficialPortalLogo portal="campus" size="xs" />
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      Campus Virtual
                    </span>
                  )}
                  {profile?.voaeLinked && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                      <OfficialPortalLogo portal="voae" size="xs" />
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      Art. 140 VOAE
                    </span>
                  )}
                  {profile?.unahLastSyncAt && (
                    <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                      · {new Date(profile.unahLastSyncAt).toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('account_statement')}
                  className="group inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/70 rounded-lg transition-all active:scale-[0.985] whitespace-nowrap cursor-pointer"
                >
                  <LempiraBillIcon className="w-5 h-5 transition-transform duration-200 group-hover:scale-110" />
                  Estado de Cuenta
                </button>
                <button
                  type="button"
                  onClick={onOpenUnahLink}
                  className="group inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180" />
                  {profile?.unahLinked ? 'Sincronizar UNAH' : 'Vincular Cuenta UNAH'}
                </button>
                <button
                  type="button"
                  onClick={onOpenCampusImport}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Importar Reporte
                </button>
                <button
                  type="button"
                  onClick={onOpenFacultyModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  Facultad / Carnet
                </button>
              </div>
          </div>
        </div>

        {/* Credencial Estudiantil — Carnet Digital UNAH right next to Facultad */}
        <div className="dash-card-hover lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Credencial Estudiantil
            </p>
            <button
              type="button"
              onClick={() => {
                setCarnetLightboxMode('digital');
                setCarnetLightboxOpen(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              <Maximize2 className="w-3 h-3" />
              Ampliar carnet
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCarnetLightboxMode('digital');
              setCarnetLightboxOpen(true);
            }}
            aria-label="Ampliar carnet estudiantil digital UNAH"
            className="w-full max-w-[360px] mx-auto text-left hover:opacity-95 transition-opacity focus:outline-none focus:ring-2 focus:ring-sky-500 rounded-xl"
          >
            <UnahDigitalCarnet
              studentName={resolvedStudentName}
              studentAccountNumber={profile?.studentAccountNumber}
              identityNumber={resolvedIdentityNumber}
              institutionalEmail={resolvedInstitutionalEmail}
              careerName={profile?.careerName}
              facultyName={profile?.facultyName || visual.facultyDefault}
              currentPeriodLabel={currentPeriodLabel}
              carnetImageUrl={profile?.carnetImageUrl}
              facultyLogoUrl={resolvedFacultyLogoUrl}
              isLinked={Boolean(profile?.unahLinked)}
              isRegistroLinked={Boolean(profile?.registroLinked)}
            />
          </button>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {onAutoSyncCarnet && (profile?.unahLinked || profile?.qrProfileUrl) ? (
                <button
                  type="button"
                  disabled={syncingCarnet}
                  onClick={handleSyncCarnetClick}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-lg disabled:opacity-60"
                >
                  {syncingCarnet ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Auto UNAH
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenUnahLink}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Vincular UNAH
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setCarnetExportMessage(null);
                  setShowWalletGuide(true);
                  setCarnetLightboxMode('digital');
                  setCarnetLightboxOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 hover:bg-sky-100/70 dark:hover:bg-sky-950/50 rounded-lg cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                Descargar / Wallet
              </button>

              <button
                type="button"
                onClick={openCarnetConfig}
                className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:underline px-1"
              >
                Opciones
              </button>
            </div>
            {carnetNote && (
              <p
                className={`text-[11px] leading-snug ${
                  carnetNote.found
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {carnetNote.text}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Quick Workspace Shortcuts */}
      <section className="dash-enter dash-delay-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('pensum')}
          className="group dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-3.5 text-left flex items-center gap-3 active:scale-[0.985] cursor-pointer"
        >
          <FileSpreadsheet className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              Control de Pensum ({courses.length})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Clases, talleres y prácticas</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('trayectoria')}
          className="group dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-3.5 text-left flex items-center gap-3 active:scale-[0.985] cursor-pointer"
        >
          <Compass className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-45" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              Trayectoria ({stats.approvedCourses + inProgressCount})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Aprobadas y en curso</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('in_progress')}
          className="group dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-3.5 text-left flex items-center gap-3 active:scale-[0.985] cursor-pointer"
        >
          <GraduationCap className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              Clases en Curso ({inProgressCount})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Puntajes del Campus Virtual</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('remaining')}
          className="group dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-3.5 text-left flex items-center gap-3 active:scale-[0.985] cursor-pointer"
        >
          <ListTodo className="w-5 h-5 text-slate-700 dark:text-sky-400 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              Clases Restantes ({remainingCoursesCount})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Código y nombre por cursar</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ayuda')}
          className="group dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-3.5 text-left flex items-center gap-3 active:scale-[0.985] cursor-pointer"
        >
          <HelpCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-12" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              Ayuda Guiada (4)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Cómo usar la app paso a paso</p>
          </div>
        </button>
      </section>

      {/* 4-Column Academic KPI Strip */}
      <section
        ref={kpiSectionRef}
        aria-label="Resumen Académico UNAH"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="dash-enter dash-delay-1 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Índice Global UNAH</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.globalEvaluatedUv > 0 ? `${animatedWeightedAvg.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.globalEvaluatedUv > 0
              ? `Σ(Nota×UV) ÷ ΣUV · ${stats.globalWeightedPoints.toLocaleString('es-HN')} ÷ ${stats.globalEvaluatedUv} UV`
              : 'Fórmula UNAH: Σ(Nota × UV) ÷ ΣUV · Mín. 65%'}
          </p>
        </div>

        <div className="dash-enter dash-delay-2 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Unidades Aprobadas</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {animatedApprovedCourses}
            <span className="text-base font-normal text-slate-400 dark:text-slate-500"> / {stats.totalCourses}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.pendingCourses} pendientes · incluye talleres y prácticas
          </p>
        </div>

        <div className="dash-enter dash-delay-3 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Unidades Valorativas (UV)</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {animatedApprovedUv}
            <span className="text-base font-normal text-slate-400 dark:text-slate-500"> / {stats.totalUv}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.totalUv - stats.approvedUv} UV restantes en pensum
          </p>
        </div>

        <div className="dash-enter dash-delay-4 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avance de Carrera</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {animatedProgressPercent.toFixed(1)}%
          </p>
          <div className="mt-2.5 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full transition-[width] duration-900 ease-out"
              style={{
                width: `${kpiInView || kpiReducedMotion ? Math.min(100, stats.progressPercent) : 0}%`,
              }}
            />
          </div>
        </div>
      </section>

      {/* Anticipated Period & Projected General Index Calculator (Read-Only Campus Scores) */}
      <PeriodProjectionCard
        courses={courses}
        failedAttempts={profile?.historicalFailedAttempts}
        unahLinked={Boolean(profile?.unahLinked)}
        onSyncUnahNow={onSyncUnahNow}
        onPromoteInProgress={onPromoteInProgress}
        onOpenCampusImport={onOpenCampusImport}
        onOpenUnahLink={onOpenUnahLink}
        onNavigateToInProgress={() => onNavigate('in_progress')}
      />

      {/* Circular UV Progress Bar */}
      <UvCircularProgress
        approvedUv={stats.approvedUv}
        totalUv={stats.totalUv}
        courses={courses}
        careerName={profile?.careerName}
      />

      {/* Artículo 140 VOAE Summary Shortcut (Dedicated Menu) */}
      {(() => {
        const hrs = profile?.art140Hours ?? {
          cientifico: 0,
          cultural: 0,
          deportivo: 0,
          social: 0,
        };
        const totalArt = hrs.cientifico + hrs.cultural + hrs.deportivo + hrs.social;
        const pctArt = Math.min(100, (totalArt / 60) * 100);
        return (
          <section
            ref={art140SummaryRef}
            className="dash-enter dash-delay-3 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <OfficialPortalLogo portal="voae" size="lg" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Horas Artículo 140 VOAE
                  </h2>
                  <span className="font-mono text-xs font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {animatedOverviewArt140Total} / 60 hrs
                  </span>
                  {profile?.voaeLinked && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Vinculado automáticamente
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full max-w-md bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-900 ease-out ${
                      totalArt >= 60 ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                    style={{ width: `${art140InView || art140ReducedMotion ? pctArt : 0}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Científico: {hrs.cientifico}h · Cultural: {hrs.cultural}h · Deportivo: {hrs.deportivo}h · Social: {hrs.social}h
                  {(() => {
                    const completedCount = filterCompletedVoaeActivities(voaeActivities).length;
                    return completedCount > 0 ? ` · ${completedCount} actividades realizadas` : '';
                  })()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('art140')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4" />
              Abrir Menú Artículo 140
            </button>
          </section>
        );
      })()}

      {/* Estado de Cuenta & Matrículas Summary Card */}
      {(() => {
        const relevantEntries = accountStatementEntries.filter(
          (e) =>
            e.movementType === 'matricula' ||
            e.movementType === 'reposicion' ||
            e.movementType === 'reposicion_actividad'
        );
        const totalPaid = relevantEntries
          .filter((e) => e.status === 'pagado')
          .reduce((acc, e) => acc + e.amount, 0);
        const totalPending = relevantEntries
          .filter((e) => e.status === 'pendiente')
          .reduce((acc, e) => acc + e.amount, 0);
        const totalMovements = relevantEntries.length;
        const periodsCount = new Set(relevantEntries.map((e) => e.period.trim())).size;
        return (
          <section className="dash-enter dash-delay-3 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 flex items-center justify-center shrink-0">
                <LempiraBillIcon className="w-6 h-6 text-sky-600 dark:text-sky-400" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Estado de Cuenta y Matrículas
                  </h2>
                  {totalMovements > 0 && (
                    <span className="font-mono text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      L {totalPaid.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pagados
                    </span>
                  )}
                  {totalPending > 0 && (
                    <span className="font-mono text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      · L {totalPending.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pendiente
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {totalMovements > 0
                    ? `${totalMovements} ${totalMovements === 1 ? 'registro' : 'registros'} · ${periodsCount} ${periodsCount === 1 ? 'período PAC' : 'períodos PAC'} · Períodos matriculados y reposiciones`
                    : 'Registra tus boletas de períodos matriculados y reposiciones de exámenes o actividades.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('account_statement')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LempiraBillIcon className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              Abrir Estado de Cuenta
            </button>
          </section>
        );
      })()}

      {/* Period Academic Index Evolution Bar Chart */}
      <PeriodIndexChart
        courses={courses}
        failedAttempts={profile?.historicalFailedAttempts}
        overallAverage={stats.weightedAverage}
        isDark={isDark}
        onNavigateToGrades={() => onNavigate('grades')}
      />

      {/* Career Importance & Study Focus Overview */}
      {courses.length > 0 && (
        <section className="dash-enter dash-delay-5 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Enfoque de Estudio: Importantes vs. Relleno
                </h2>
                <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 mt-0.5">
                  {focusSummary.headline}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {focusSummary.recommendation}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('difficulty')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Target className="w-3.5 h-3.5" />
              Ver Análisis Completo
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 rounded-lg p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <Target className="w-3.5 h-3.5" />
                  Importantes de la Carrera (Prioridad Alta)
                </span>
                <span className="font-mono text-xs font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
                  {focusSummary.importantTotal} clases · {focusSummary.importantUv} UV
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {focusSummary.importantPending} por aprobar
                {focusSummary.importantInProgress > 0
                  ? ` (${focusSummary.importantInProgress} en curso)`
                  : ''}{' '}
                · Sugerido: <strong>75–80%</strong> de tus horas semanales de estudio.
              </p>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 rounded-lg p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <Layers className="w-3.5 h-3.5" />
                  De Relleno / Generales (Trámite Ágil)
                </span>
                <span className="font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-slate-300">
                  {focusSummary.fillerTotal} clases · {focusSummary.fillerUv} UV
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {focusSummary.fillerPending} por aprobar
                {focusSummary.fillerInProgress > 0
                  ? ` (${focusSummary.fillerInProgress} en curso)`
                  : ''}{' '}
                · Sugerido: <strong>20–25%</strong> del tiempo, sin desplazar troncales.
              </p>
            </div>
          </div>

          {focusSummary.topFocusCourses.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {focusSummary.importantInProgress > 0
                  ? 'Prioridad inmediata en curso'
                  : 'Próximas troncales recomendadas para enfocar'}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {focusSummary.topFocusCourses.slice(0, 4).map(({ course, analysis, inProgress }) => (
                  <div
                    key={`ov-focus-${course.id}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {course.code}
                      </span>{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {course.name}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-indigo-700 dark:text-indigo-300 whitespace-nowrap shrink-0">
                      {inProgress && course.grade > 0
                        ? `${course.grade}% · ${course.uv} UV`
                        : analysis.unlockedCount > 0
                          ? `Abre ${analysis.unlockedCount} · ${course.uv} UV`
                          : `${course.uv} UV`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Difficulty Classification Overview */}
      <section className="dash-enter dash-delay-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Clasificación de Dificultad de tu Pensum
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {profile?.careerName || 'Carrera UNAH'} · Distribución entre unidades fáciles, medias y difíciles
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('difficulty')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-all active:scale-[0.985] whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Dificultad de Clase
            </button>
            <button
              type="button"
              onClick={() => onNavigate('plan')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-all active:scale-[0.985] whitespace-nowrap"
            >
              <CalendarRange className="w-4 h-4" />
              Planificar Períodos
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div className="dash-card-hover border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <DifficultyText difficulty="facil" />
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {stats.easyApproved + stats.easyPending} total
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.easyPending}{' '}
              <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">por cursar</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {stats.easyApproved} aprobadas · Ideales para equilibrar carga académica
            </p>
          </div>

          <div className="dash-card-hover border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <DifficultyText difficulty="media" />
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {stats.mediumApproved + stats.mediumPending} total
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.mediumPending}{' '}
              <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">por cursar</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {stats.mediumApproved} aprobadas · Carga disciplinar intermedia
            </p>
          </div>

          <div className="dash-card-hover border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <DifficultyText difficulty="dificil" />
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {stats.hardApproved + stats.hardPending} total
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.hardPending}{' '}
              <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">por cursar</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {stats.hardApproved} aprobadas · Requieren mayor dedicación semanal
            </p>
          </div>
        </div>
      </section>

      {/* Two-Column Split: Eligible Next Courses + Next Planned Period */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="dash-enter dash-delay-6 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Clases Habilitadas para Cursar
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Asignaturas, talleres y prácticas cuyos requisitos ya aprobaste
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('pensum')}
                className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
              >
                Control Pensum
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {eligiblePending.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
                Todas las asignaturas habilitadas han sido cursadas o aprobadas.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {eligiblePending.map((course) => {
                  const imp = importanceMap.get(course.id);
                  const isImportant = !imp || imp.level === 'importante';
                  return (
                    <div
                      key={course.id}
                      className="py-3 px-2 -mx-2 rounded-lg hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs flex-wrap">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {course.code}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span
                            className={`font-semibold ${
                              isImportant
                                ? 'text-indigo-700 dark:text-indigo-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {isImportant ? 'Importante' : 'Relleno'}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {course.uv} UV
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {getCourseTypeLabel(course.courseType)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <DifficultyText difficulty={course.difficulty} showIcon={false} />
                        </div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                          {course.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenGradeModal(course)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Ver ficha
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {(() => {
          const nextPlan = nextPlanInfo?.period ?? null;
          const selectedCourses = nextPlanInfo?.selectedCourses ?? [];
          const totalPlanUv = selectedCourses.reduce((sum, c) => sum + (c.uv || 0), 0);

          return (
            <section
              aria-label="Plan académico del próximo período"
              className="dash-enter dash-delay-6 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {nextPlan
                        ? `Plan del Próximo Período: ${nextPlan.label}`
                        : 'Plan del Próximo Período'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {nextPlan
                        ? `${selectedCourses.length} ${selectedCourses.length === 1 ? 'clase seleccionada' : 'clases seleccionadas'} · ${totalPlanUv} UV${nextPlan.creationMode === 'manual' ? ' · Selección manual' : ''}`
                        : 'Se actualizará automáticamente cuando elabores un nuevo plan'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('plan')}
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {nextPlan ? 'Editar plan' : 'Elaborar plan'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {nextPlan ? (
                  selectedCourses.length > 0 ? (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedCourses.map((c) => (
                        <li
                          key={`${nextPlan.id}-${c.id}`}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                              {c.code}
                            </span>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                              {c.name}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                              {c.uv} UV
                            </span>
                            <DifficultyText difficulty={c.difficulty} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      <BookOpen className="w-6 h-6 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
                      Aún no hay clases pendientes seleccionadas para este período.
                    </div>
                  )
                ) : (
                  <div className="py-8 text-center space-y-3">
                    <BookOpen className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Aún no has creado un plan académico
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                        Elabora tu plan del próximo período para ver aquí tus clases con su dificultad y UV.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('plan')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg cursor-pointer"
                    >
                      <CalendarRange className="w-4 h-4" />
                      Ir al Planificador
                    </button>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onOpenUnahLink}
                  className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sincronizar Automáticamente desde Registro / Campus UNAH
                </button>
              </div>
            </section>
          );
        })()}
      </div>
      </div>
      {carnetLightbox}
    </div>
  );
}
