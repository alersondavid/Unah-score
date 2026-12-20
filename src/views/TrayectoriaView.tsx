import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flag,
  GraduationCap,
  IdCard,
  ImagePlus,
  Link2,
  ListChecks,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import campusDayImg from '../assets/images/trayectoria_campus_day_1796115412881.jpg';
import campusNightImg from '../assets/images/trayectoria_campus_night_1796115413479.jpg';
import { CourseSubjectIcon } from '../components/CourseSubjectIcon';
import { DifficultyText } from '../components/DifficultyText';
import { resolveCareerVisualIdentity } from '../data/careerLogos';
import type { SamplePensum } from '../data/samplePensums';
import { computeFacultyCoursesCoverage } from '../services/internalStorageService';
import {
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type TrayectoriaAvatarMode,
  type UserProfile,
} from '../types/academic';
import { compressImageFileToDataUrl } from '../utils/imageCompression';
import {
  computeCourseUnlockMap,
  getCourseUnmetPrerequisites,
  normalizeCodeKey,
} from '../utils/studyPlanGenerator';

interface TrayectoriaViewProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  activeFacultyPlan?: SamplePensum | null;
  isDark?: boolean;
  onOpenUploadPensum: () => void;
  onOpenFacultyModal?: () => void;
  onOpenUnahLink?: () => void;
  onLookupCampusCourse?: (course: CourseRecord) => void;
  onAutoSyncCarnet?: () => Promise<{ found: boolean; message: string }>;
  onSaveTrayectoriaAvatar?: (input: {
    trayectoriaAvatarMode: TrayectoriaAvatarMode;
    trayectoriaAvatarUrl?: string;
    carnetImageUrl?: string;
  }) => Promise<void>;
  onSyncMissingFacultyCourses?: () => void;
}

interface StationPoint {
  course: CourseRecord;
  index: number;
  x: number;
  y: number;
  row: number;
  status: 'approved' | 'in_progress' | 'unlocked' | 'locked';
  unmetPrereqs: string[];
}

const SVG_WIDTH = 900;
const ROW_X_SLOTS = [125, 342, 558, 775];
const ROW_SPACING = 148;
const TOP_PADDING = 92;
const BOTTOM_PADDING = 110;
const UNAH_FALLBACK_SHIELD = '/assets/aistudio/UNAH-escudo_0e4d8520.png';

function buildSegmentPath(
  from: { x: number; y: number; row: number },
  to: { x: number; y: number; row: number }
): string {
  if (from.row === to.row) {
    const midX = (from.x + to.x) / 2;
    const wave = from.row % 2 === 0 ? -18 : 18;
    return `M ${from.x} ${from.y} C ${midX} ${from.y + wave}, ${midX} ${to.y - wave}, ${to.x} ${to.y}`;
  }

  const turnRight = from.x > SVG_WIDTH / 2;
  const bulge = turnRight ? 78 : -78;
  return `M ${from.x} ${from.y} C ${from.x + bulge} ${from.y + 38}, ${to.x + bulge} ${to.y - 38}, ${to.x} ${to.y}`;
}

export function TrayectoriaView({
  profile,
  courses,
  activeFacultyPlan = null,
  isDark = false,
  onOpenUploadPensum,
  onOpenFacultyModal,
  onOpenUnahLink,
  onLookupCampusCourse,
  onAutoSyncCarnet,
  onSaveTrayectoriaAvatar,
  onSyncMissingFacultyCourses,
}: TrayectoriaViewProps) {
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [blockFilter, setBlockFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'to_take' | 'approved' | 'in_progress' | 'unlocked' | 'locked'
  >('all');
  const [classSearch, setClassSearch] = useState('');
  const [showFacultyClassIndex, setShowFacultyClassIndex] = useState(false);
  const [expandFullMap, setExpandFullMap] = useState(false);
  const [mapBgError, setMapBgError] = useState(false);
  const [tokenImgError, setTokenImgError] = useState(false);
  const [facultyBadgeError, setFacultyBadgeError] = useState(false);
  const [isTourPlaying, setIsTourPlaying] = useState(false);
  const [tourIndex, setTourIndex] = useState<number | null>(null);

  const [avatarPanelOpen, setAvatarPanelOpen] = useState(false);
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarFeedback, setAvatarFeedback] = useState<string | null>(null);

  const customFileInputRef = useRef<HTMLInputElement | null>(null);
  const carnetFileInputRef = useRef<HTMLInputElement | null>(null);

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

  const facultyBadgeSrc = useMemo(() => {
    if (facultyBadgeError) return UNAH_FALLBACK_SHIELD;
    return (
      (profile?.careerLogoUrl || '').trim() ||
      (profile?.facultyImageUrl || '').trim() ||
      visual.logoUrl ||
      UNAH_FALLBACK_SHIELD
    );
  }, [facultyBadgeError, profile?.facultyImageUrl, profile?.careerLogoUrl, visual.logoUrl]);

  const avatarMode: TrayectoriaAvatarMode = profile?.trayectoriaAvatarMode || 'carnet';
  const carnetImg = (profile?.carnetImageUrl || '').trim();
  const customImg = (profile?.trayectoriaAvatarUrl || '').trim();

  const tokenDisplay = useMemo(() => {
    if (tokenImgError) {
      return {
        src: facultyBadgeSrc,
        isPortrait: false,
        kindLabel: 'Facultad',
        shortBadge: profile?.facultyName ? visual.badgeCode : 'UNAH',
        usesFallbackFromCarnet: false,
      };
    }

    if (avatarMode === 'custom' && customImg) {
      return {
        src: customImg,
        isPortrait: true,
        kindLabel: 'Foto de Usuario',
        shortBadge: (profile?.displayName || 'Estudiante').split(' ')[0] || 'Estudiante',
        usesFallbackFromCarnet: false,
      };
    }

    if (avatarMode === 'carnet') {
      if (carnetImg) {
        return {
          src: carnetImg,
          isPortrait: true,
          kindLabel: 'Carnet Universitario',
          shortBadge: profile?.studentAccountNumber ? `Carnet ${profile.studentAccountNumber}` : 'Carnet UNAH',
          usesFallbackFromCarnet: false,
        };
      }
      return {
        src: facultyBadgeSrc,
        isPortrait: false,
        kindLabel: 'Carnet (sin foto cargada · usando logo)',
        shortBadge: profile?.facultyName ? visual.badgeCode : 'CARNET',
        usesFallbackFromCarnet: true,
      };
    }

    return {
      src: facultyBadgeSrc,
      isPortrait: false,
      kindLabel: 'Logo de Facultad',
      shortBadge: profile?.facultyName ? visual.badgeCode : 'FACULTAD',
      usesFallbackFromCarnet: false,
    };
  }, [
    tokenImgError,
    avatarMode,
    customImg,
    carnetImg,
    facultyBadgeSrc,
    profile?.facultyName,
    profile?.displayName,
    profile?.studentAccountNumber,
    visual.badgeCode,
  ]);

  useEffect(() => {
    setTokenImgError(false);
    setFacultyBadgeError(false);
  }, [
    profile?.facultyImageUrl,
    profile?.careerLogoUrl,
    profile?.carnetImageUrl,
    profile?.trayectoriaAvatarUrl,
    profile?.trayectoriaAvatarMode,
    visual.logoUrl,
  ]);

  useEffect(() => {
    setAvatarUrlInput(
      profile?.trayectoriaAvatarUrl?.startsWith('https://') ? profile.trayectoriaAvatarUrl : ''
    );
  }, [profile?.trayectoriaAvatarUrl]);

  const handleSelectAvatarMode = async (nextMode: TrayectoriaAvatarMode) => {
    if (!onSaveTrayectoriaAvatar) return;
    setAvatarError(null);
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      await onSaveTrayectoriaAvatar({ trayectoriaAvatarMode: nextMode });
      setAvatarFeedback(
        nextMode === 'carnet'
          ? 'Mostrando fotografía del carnet universitario por defecto.'
          : nextMode === 'custom'
            ? 'Mostrando tu foto personalizada en la trayectoria.'
            : 'Mostrando el logo de tu facultad en la trayectoria.'
      );
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'No se pudo actualizar la imagen.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleUploadCustomAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onSaveTrayectoriaAvatar) return;
    setAvatarError(null);
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 360);
      await onSaveTrayectoriaAvatar({
        trayectoriaAvatarMode: 'custom',
        trayectoriaAvatarUrl: compressed,
      });
      setAvatarUrlInput('');
      setAvatarFeedback('Foto de usuario guardada para tu trayectoria.');
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Error al cargar la imagen.');
    } finally {
      setAvatarBusy(false);
      e.target.value = '';
    }
  };

  const handleUploadCarnetFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onSaveTrayectoriaAvatar) return;
    setAvatarError(null);
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 640);
      await onSaveTrayectoriaAvatar({
        trayectoriaAvatarMode: 'carnet',
        carnetImageUrl: compressed,
      });
      setAvatarFeedback('Fotografía de carnet universitario guardada.');
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Error al cargar el carnet.');
    } finally {
      setAvatarBusy(false);
      e.target.value = '';
    }
  };

  const handleAutoSyncCarnetClick = async () => {
    if (!onAutoSyncCarnet) return;
    setAvatarError(null);
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      const res = await onAutoSyncCarnet();
      if (res.found) {
        setAvatarFeedback(res.message);
      } else {
        setAvatarError(res.message);
      }
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : 'No se pudo obtener el carnet automáticamente.'
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleApplyAvatarUrl = async () => {
    if (!onSaveTrayectoriaAvatar) return;
    const cleaned = avatarUrlInput.trim();
    if (!cleaned.startsWith('https://')) {
      setAvatarError('La URL de imagen debe comenzar con https://');
      return;
    }
    setAvatarError(null);
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      await onSaveTrayectoriaAvatar({
        trayectoriaAvatarMode: 'custom',
        trayectoriaAvatarUrl: cleaned,
      });
      setAvatarFeedback('URL de foto de usuario guardada.');
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'No se pudo guardar la URL.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleClearCustomAvatar = async () => {
    if (!onSaveTrayectoriaAvatar) return;
    setAvatarError(null);
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      await onSaveTrayectoriaAvatar({
        trayectoriaAvatarMode: 'carnet',
        trayectoriaAvatarUrl: '',
      });
      setAvatarUrlInput('');
      setAvatarFeedback('Foto personalizada eliminada. Regresaste al carnet universitario por defecto.');
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'No se pudo restablecer.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const ownerId = profile?.uid || courses[0]?.ownerId || 'local';

  const coverage = useMemo(
    () => computeFacultyCoursesCoverage(ownerId, courses, activeFacultyPlan),
    [ownerId, courses, activeFacultyPlan]
  );

  const facultyCourses = coverage.effectiveCourses;

  const approvedCodes = useMemo(
    () => new Set(facultyCourses.filter((c) => c.approved).map((c) => c.code.toUpperCase())),
    [facultyCourses]
  );

  const courseUnlockMap = useMemo(
    () => computeCourseUnlockMap([...facultyCourses, ...courses]),
    [facultyCourses, courses]
  );

  const availableBlocks = useMemo(() => {
    const set = new Set<number>();
    facultyCourses.forEach((c) => set.add(Math.max(1, c.blockOrder || 1)));
    return Array.from(set).sort((a, b) => a - b);
  }, [facultyCourses]);

  const orderedCourses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    const base = facultyCourses.filter((c) => {
      if (blockFilter !== 'all' && Math.max(1, c.blockOrder || 1) !== blockFilter) {
        return false;
      }
      if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter !== 'all') {
        const inProg = isCourseInProgress(c);
        const unmet = getCourseUnmetPrerequisites(c, approvedCodes);
        if (statusFilter === 'to_take' && c.approved) return false;
        if (statusFilter === 'approved' && !c.approved) return false;
        if (statusFilter === 'in_progress' && !inProg) return false;
        if (statusFilter === 'unlocked' && (c.approved || inProg || unmet.length > 0)) return false;
        if (statusFilter === 'locked' && (c.approved || inProg || unmet.length === 0)) return false;
      }
      return true;
    });

    return [...base].sort((a, b) => {
      const ba = Math.max(1, a.blockOrder || 1);
      const bb = Math.max(1, b.blockOrder || 1);
      if (ba !== bb) return ba - bb;
      const rank = (c: CourseRecord) => (c.approved ? 0 : isCourseInProgress(c) ? 1 : 2);
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return a.code.localeCompare(b.code);
    });
  }, [facultyCourses, blockFilter, statusFilter, classSearch, approvedCodes]);

  const { stations, canvasHeight, segments } = useMemo(() => {
    const pts: StationPoint[] = orderedCourses.map((course, idx) => {
      const row = Math.floor(idx / 4);
      const posInRow = idx % 4;
      const col = row % 2 === 0 ? posInRow : 3 - posInRow;
      const x = ROW_X_SLOTS[col];
      const y = TOP_PADDING + row * ROW_SPACING;
      const unmet = getCourseUnmetPrerequisites(course, approvedCodes);

      let status: StationPoint['status'] = 'locked';
      if (course.approved) status = 'approved';
      else if (isCourseInProgress(course)) status = 'in_progress';
      else if (unmet.length === 0) status = 'unlocked';

      return {
        course,
        index: idx,
        x,
        y,
        row,
        status,
        unmetPrereqs: unmet,
      };
    });

    const totalRows = Math.max(1, Math.ceil(pts.length / 4));
    const height = TOP_PADDING + (totalRows - 1) * ROW_SPACING + BOTTOM_PADDING;

    const segs = pts.slice(0, -1).map((from, i) => ({
      id: `${from.course.id}-${pts[i + 1].course.id}`,
      d: buildSegmentPath(from, pts[i + 1]),
      fromIndex: i,
    }));

    return { stations: pts, canvasHeight: height, segments: segs };
  }, [orderedCourses, approvedCodes]);

  const realTravelerIndex = useMemo(() => {
    if (stations.length === 0) return 0;
    let lastInProgress = -1;
    let lastApproved = -1;
    stations.forEach((s, i) => {
      if (s.status === 'in_progress') lastInProgress = i;
      if (s.status === 'approved') lastApproved = i;
    });
    if (lastInProgress >= 0) return lastInProgress;
    if (lastApproved >= 0) {
      return Math.min(stations.length - 1, lastApproved);
    }
    return 0;
  }, [stations]);

  useEffect(() => {
    if (!isTourPlaying) return;
    if (tourIndex === null) {
      setTourIndex(0);
      return;
    }
    if (tourIndex >= realTravelerIndex) {
      setIsTourPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const nextIdx = Math.min(realTravelerIndex, tourIndex + 1);
      setTourIndex(nextIdx);
      if (stations[nextIdx]) {
        setSelectedCourseId(stations[nextIdx].course.id);
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [isTourPlaying, tourIndex, realTravelerIndex, stations]);

  const activeLogoIndex = tourIndex !== null ? tourIndex : realTravelerIndex;
  const activeLogoStation = stations[activeLogoIndex] ?? stations[0] ?? null;

  const selectedStation = useMemo(() => {
    if (selectedCourseId) {
      const found = stations.find((s) => s.course.id === selectedCourseId);
      if (found) return found;
    }
    return activeLogoStation;
  }, [selectedCourseId, stations, activeLogoStation]);

  const selectedUnlockInfo = useMemo(() => {
    if (!selectedStation) return null;
    return courseUnlockMap.get(normalizeCodeKey(selectedStation.course.code)) ?? null;
  }, [selectedStation, courseUnlockMap]);

  const summary = useMemo(() => {
    const approved = facultyCourses.filter((c) => c.approved).length;
    const inProgCourses = facultyCourses.filter(isCourseInProgress);
    const unlocked = facultyCourses.filter(
      (c) =>
        !c.approved &&
        !isCourseInProgress(c) &&
        getCourseUnmetPrerequisites(c, approvedCodes).length === 0
    ).length;
    const locked = Math.max(
      0,
      facultyCourses.length - approved - inProgCourses.length - unlocked
    );
    const toTake = Math.max(0, facultyCourses.length - approved);
    const pct =
      facultyCourses.length > 0 ? Math.round((approved / facultyCourses.length) * 100) : 0;
    return {
      approved,
      inProg: inProgCourses.length,
      inProgCourses,
      unlocked,
      locked,
      toTake,
      total: facultyCourses.length,
      pct,
    };
  }, [facultyCourses, approvedCodes]);

  const handleStepStation = (delta: -1 | 1) => {
    if (stations.length === 0) return;
    setIsTourPlaying(false);
    const currentIdx = selectedStation ? selectedStation.index : activeLogoIndex;
    const nextIdx = Math.max(0, Math.min(stations.length - 1, currentIdx + delta));
    const target = stations[nextIdx];
    if (target) {
      setSelectedCourseId(target.course.id);
      if (nextIdx <= realTravelerIndex) {
        setTourIndex(nextIdx);
      }
    }
  };

  const handleReturnToRealPosition = () => {
    setIsTourPlaying(false);
    setTourIndex(null);
    if (stations[realTravelerIndex]) {
      setSelectedCourseId(stations[realTravelerIndex].course.id);
    }
  };

  const handleStartTour = () => {
    if (stations.length === 0) return;
    setTourIndex(0);
    setSelectedCourseId(stations[0].course.id);
    setIsTourPlaying(true);
  };

  if (facultyCourses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <Compass className="w-10 h-10 text-sky-600 dark:text-sky-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Mapa Interactivo de Trayectoria Académica
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Selecciona tu facultad o carga el pensum oficial de tu carrera para desplegar todas las clases de la facultad estación por estación sin que se escape ninguna.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          {onOpenFacultyModal && (
            <button
              type="button"
              onClick={onOpenFacultyModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
            >
              <Building2 className="w-3.5 h-3.5" />
              Elegir Facultad y Su Plan
            </button>
          )}
          <button
            type="button"
            onClick={onOpenUploadPensum}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            Cargar Pensum para Iniciar Trayectoria
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Advancing Traveler Avatar Summary */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              <div
                className="w-14 h-14 rounded-xl border-2 bg-white dark:bg-slate-800 overflow-hidden flex items-center justify-center"
                style={{ borderColor: visual.accentColor }}
              >
                <img
                  src={tokenDisplay.src}
                  alt={`Avatar en trayectoria: ${tokenDisplay.kindLabel}`}
                  referrerPolicy="no-referrer"
                  onError={() => setTokenImgError(true)}
                  className={
                    tokenDisplay.isPortrait
                      ? 'w-full h-full object-cover'
                      : 'w-full h-full object-contain p-1'
                  }
                />
              </div>
              {tokenDisplay.isPortrait && (
                <div
                  className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 shadow-xs overflow-hidden"
                  title={profile?.facultyName || visual.matchedLabel}
                >
                  <img
                    src={facultyBadgeSrc}
                    alt="Escudo de facultad"
                    referrerPolicy="no-referrer"
                    onError={() => setFacultyBadgeError(true)}
                    className="w-full h-full object-contain rounded-full"
                  />
                </div>
              )}
            </div>

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                Trayectoria Visual ·{' '}
                {(profile?.careerName && profile.careerName !== 'Carrera UNAH'
                  ? profile.careerName
                  : activeFacultyPlan?.careerName) || 'Carrera UNAH'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                <span>
                  {profile?.facultyName || activeFacultyPlan?.faculty || visual.facultyDefault}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Estación:{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {stations.length > 0 ? activeLogoIndex + 1 : 0}/{stations.length}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">{summary.total}</strong> clases de la facultad ({summary.toTake} por cursar · {summary.approved} aprobadas · {summary.pct}%)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {coverage.missingCount > 0 && onSyncMissingFacultyCourses && (
              <button
                type="button"
                onClick={onSyncMissingFacultyCourses}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Guardar {coverage.missingCount} clases faltantes
              </button>
            )}

            {realTravelerIndex > 0 && (
              <button
                type="button"
                onClick={handleStartTour}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Reproducir Avance
              </button>
            )}

            {tourIndex !== null && (
              <button
                type="button"
                onClick={handleReturnToRealPosition}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ir a Mi Avance Real
              </button>
            )}

            {onSaveTrayectoriaAvatar && (
              <button
                type="button"
                onClick={() => setAvatarPanelOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  avatarPanelOpen
                    ? 'bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-500'
                    : 'text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                Imagen en Trayectoria
              </button>
            )}

            {onOpenFacultyModal && (
              <button
                type="button"
                onClick={onOpenFacultyModal}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Facultad y Carnet
              </button>
            )}
          </div>
        </div>

        {/* Inline Avatar Mode Switcher & Custom/Carnet Uploader */}
        {avatarPanelOpen && onSaveTrayectoriaAvatar && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  Imagen que avanza por las estaciones del campus
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Por defecto se muestra la fotografía de tu carnet universitario; también puedes colocar tu foto personal o el logo de la facultad.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAvatarPanelOpen(false)}
                aria-label="Cerrar selector de imagen"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {avatarError && (
              <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{avatarError}</span>
              </div>
            )}

            {avatarFeedback && (
              <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{avatarFeedback}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Option 1: Carnet Universitario (Default) */}
              <div
                className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                  avatarMode === 'carnet'
                    ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="w-full h-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900 overflow-hidden flex items-center justify-center p-1">
                    {carnetImg ? (
                      <img
                        src={carnetImg}
                        alt="Fotografía carnet universitario"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain rounded"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-slate-400">
                        <IdCard className="w-9 h-9" />
                        <span className="text-[11px]">Sin imagen de carnet</span>
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Carnet Universitario
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Opción por defecto · {carnetImg ? 'Imagen lista' : 'Sin foto de carnet aún'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {onAutoSyncCarnet && (profile?.unahLinked || profile?.qrProfileUrl) ? (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={handleAutoSyncCarnetClick}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-lg transition-colors"
                    >
                      {avatarBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      1 · Obtener Automático (UNAH)
                    </button>
                  ) : onOpenUnahLink ? (
                    <button
                      type="button"
                      onClick={onOpenUnahLink}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/60 hover:bg-sky-50 dark:hover:bg-sky-950/30 rounded-lg transition-colors"
                    >
                      <Link2 className="w-3 h-3" />
                      1 · Vincular UNAH (Automático)
                    </button>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => handleSelectAvatarMode('carnet')}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        avatarMode === 'carnet'
                          ? 'bg-sky-600 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {avatarMode === 'carnet' ? <Check className="w-3.5 h-3.5" /> : null}
                      {avatarMode === 'carnet' ? 'Activo (Por defecto)' : 'Usar Carnet'}
                    </button>
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => carnetFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 rounded-lg"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      2 · Cargar imagen
                    </button>
                    <input
                      ref={carnetFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadCarnetFile}
                      className="sr-only"
                    />
                  </div>
                </div>
              </div>

              {/* Option 2: Imagen del Usuario (Personalizada) */}
              <div
                className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                  avatarMode === 'custom'
                    ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0">
                    {customImg ? (
                      <img
                        src={customImg}
                        alt="Imagen personalizada del usuario"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserCheck className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Foto de Usuario
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {customImg ? 'Imagen personal cargada' : 'Sube tu foto o pega un enlace'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {customImg && (
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => handleSelectAvatarMode('custom')}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                          avatarMode === 'custom'
                            ? 'bg-sky-600 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {avatarMode === 'custom' ? <Check className="w-3.5 h-3.5" /> : null}
                        {avatarMode === 'custom' ? 'Activa' : 'Usar Foto'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => customFileInputRef.current?.click()}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
                    >
                      {avatarBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {customImg ? 'Cambiar Foto' : 'Subir Mi Foto'}
                    </button>
                    {customImg && (
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={handleClearCustomAvatar}
                        aria-label="Eliminar foto personalizada"
                        title="Eliminar foto personalizada"
                        className="p-1.5 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <input
                      ref={customFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadCustomAvatarFile}
                      className="sr-only"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Link2 className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="url"
                        value={avatarUrlInput}
                        onChange={(e) => setAvatarUrlInput(e.target.value)}
                        placeholder="https://... enlace de tu foto"
                        className="w-full pl-7 pr-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={avatarBusy || !avatarUrlInput.trim()}
                      onClick={handleApplyAvatarUrl}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-md"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              </div>

              {/* Option 3: Logo de la Facultad */}
              <div
                className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                  avatarMode === 'faculty'
                    ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 overflow-hidden flex items-center justify-center shrink-0">
                    <img
                      src={facultyBadgeSrc}
                      alt="Logo de facultad"
                      referrerPolicy="no-referrer"
                      onError={() => setFacultyBadgeError(true)}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Logo de Facultad
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {profile?.facultyName || visual.matchedLabel}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => handleSelectAvatarMode('faculty')}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    avatarMode === 'faculty'
                      ? 'bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {avatarMode === 'faculty' ? <Check className="w-3.5 h-3.5" /> : null}
                  {avatarMode === 'faculty' ? 'Activo' : 'Usar Logo Facultad'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Enrolled / In-Progress Courses Highlight Strip (including unscored classes) */}
      {summary.inProgCourses.length > 0 && (
        <section
          aria-label="Clases matriculadas en curso en la trayectoria"
          className="bg-sky-50/80 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-800/70 rounded-xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Clases Matriculadas en Curso ({summary.inProgCourses.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-600 dark:text-slate-400">
              Incluye clases sin puntaje aún · haz clic en Campus Virtual para visualizar su avance
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {summary.inProgCourses.map((course) => (
              <div
                key={course.id}
                className="rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 p-3 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    setBlockFilter('all');
                    setSelectedCourseId(course.id);
                  }}
                  className="min-w-0 text-left flex-1 cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-sky-700 dark:text-sky-400">
                    <span>{course.code}</span>
                    <span>·</span>
                    <span>{course.grade > 0 ? `${course.grade}%` : 'Sin puntaje'}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                    {course.name}
                  </p>
                </button>
                {onLookupCampusCourse && (
                  <button
                    type="button"
                    onClick={() => onLookupCampusCourse(course)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md shrink-0 cursor-pointer"
                  >
                    <Search className="w-3 h-3" />
                    Campus
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Block Filter, Faculty Completeness Controls & Map Legend */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
            <button
              type="button"
              onClick={() => {
                setIsTourPlaying(false);
                setTourIndex(null);
                setBlockFilter('all');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                blockFilter === 'all'
                  ? 'bg-slate-900 dark:bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Camino Completo ({facultyCourses.length})
            </button>
            {availableBlocks.map((b) => {
              const countInBlock = facultyCourses.filter(
                (c) => Math.max(1, c.blockOrder || 1) === b
              ).length;
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => {
                    setIsTourPlaying(false);
                    setTourIndex(null);
                    setBlockFilter(b);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    blockFilter === b
                      ? 'bg-slate-900 dark:bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  Bloque {b} ({countInBlock})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={classSearch}
                onChange={(e) => setClassSearch(e.target.value)}
                placeholder="Buscar clase en ruta..."
                aria-label="Buscar clase en la trayectoria"
                className="pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg w-44 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setIsTourPlaying(false);
                setTourIndex(null);
                setStatusFilter(
                  e.target.value as
                    | 'all'
                    | 'to_take'
                    | 'approved'
                    | 'in_progress'
                    | 'unlocked'
                    | 'locked'
                );
              }}
              aria-label="Filtrar clases en trayectoria"
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg"
            >
              <option value="all">Todas ({summary.total})</option>
              <option value="to_take">Por cursar ({summary.toTake})</option>
              <option value="approved">Aprobadas ({summary.approved})</option>
              <option value="in_progress">En curso ({summary.inProg})</option>
              <option value="unlocked">Habilitadas ({summary.unlocked})</option>
              <option value="locked">Pendientes ({summary.locked})</option>
            </select>

            <button
              type="button"
              onClick={() => setShowFacultyClassIndex((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                showFacultyClassIndex
                  ? 'bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-500'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              Lista de Clases ({orderedCourses.length})
            </button>

            <button
              type="button"
              onClick={() => setExpandFullMap((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              {expandFullMap ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  Compactar Mapa
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  Ver Mapa Completo
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Aprobadas ({summary.approved})
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              En Curso ({summary.inProg})
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1">
              <Flag className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Habilitadas ({summary.unlocked})
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              Pendientes ({summary.locked})
            </span>
          </div>
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            Total por cursar: {summary.toTake} de {summary.total} clases de la facultad
          </span>
        </div>

        {showFacultyClassIndex && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
              {stations.map((st) => {
                const active = selectedStation?.course.id === st.course.id;
                return (
                  <button
                    key={st.course.id}
                    type="button"
                    onClick={() => {
                      setIsTourPlaying(false);
                      setSelectedCourseId(st.course.id);
                    }}
                    className={`text-left px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CourseSubjectIcon
                        code={st.course.code}
                        name={st.course.name}
                        courseType={st.course.courseType}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-[11px] text-slate-700 dark:text-slate-300">
                          #{st.index + 1} · {st.course.code} · Bloque {st.course.blockOrder || 1}
                        </p>
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {st.course.name}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold shrink-0 ${
                        st.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : st.status === 'in_progress'
                            ? 'text-sky-700 dark:text-sky-400'
                            : st.status === 'unlocked'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {st.status === 'approved'
                        ? `${st.course.grade}%`
                        : st.status === 'in_progress'
                          ? 'En curso'
                          : st.status === 'unlocked'
                            ? 'Habilitada'
                            : 'Pendiente'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Split: Interactive Visual Map Canvas + Station Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Mapa visual interactivo de trayectoria universitaria"
          className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
        >
          <div
            className={`relative bg-slate-100 dark:bg-slate-950 ${
              expandFullMap ? '' : 'max-h-[640px] overflow-y-auto'
            }`}
          >
            {/* Sticky Illustrated Campus Backdrop */}
            <div className="sticky top-0 h-[620px] -mb-[620px] w-full pointer-events-none select-none overflow-hidden">
              {!mapBgError ? (
                <img
                  src={isDark ? campusNightImg : campusDayImg}
                  alt="Mapa ilustrado del campus universitario UNAH"
                  referrerPolicy="no-referrer"
                  onError={() => setMapBgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-linear-to-br from-emerald-50 via-sky-50 to-amber-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950" />
              )}
              <div
                className={
                  isDark
                    ? 'absolute inset-0 bg-slate-950/62 backdrop-blur-[1px]'
                    : 'absolute inset-0 bg-white/52 backdrop-blur-[0.5px]'
                }
              />
            </div>

            {/* Interactive SVG Winding Trail & Positioned Station Nodes */}
            <div
              className="relative w-full"
              style={{ aspectRatio: `${SVG_WIDTH} / ${canvasHeight}` }}
            >
              <svg
                viewBox={`0 0 ${SVG_WIDTH} ${canvasHeight}`}
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                {segments.map((seg) => (
                  <path
                    key={`curb-${seg.id}`}
                    d={seg.d}
                    fill="none"
                    stroke={isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)'}
                    strokeWidth={22}
                    strokeLinecap="round"
                  />
                ))}

                {segments.map((seg) => {
                  const isTraversed = seg.fromIndex < activeLogoIndex;
                  if (isTraversed) return null;
                  return (
                    <path
                      key={`future-${seg.id}`}
                      d={seg.d}
                      fill="none"
                      stroke={isDark ? '#334155' : '#cbd5e1'}
                      strokeWidth={11}
                      strokeDasharray="14 10"
                      strokeLinecap="round"
                    />
                  );
                })}

                {segments.map((seg) => {
                  const isTraversed = seg.fromIndex < activeLogoIndex;
                  if (!isTraversed) return null;
                  return (
                    <path
                      key={`done-${seg.id}`}
                      d={seg.d}
                      fill="none"
                      stroke={isDark ? '#0ea5e9' : '#059669'}
                      strokeWidth={12}
                      strokeLinecap="round"
                    />
                  );
                })}
              </svg>

              {/* Interactive Course Station Nodes */}
              {stations.map((station) => {
                const { course, index, x, y, status } = station;
                const leftPct = (x / SVG_WIDTH) * 100;
                const topPct = (y / canvasHeight) * 100;
                const isSelected = selectedStation?.course.id === course.id;
                const isTravelerHere = activeLogoStation?.course.id === course.id;

                const nodeStyle =
                  status === 'approved'
                    ? 'bg-emerald-600 text-white border-white dark:border-slate-900 shadow-md'
                    : status === 'in_progress'
                      ? 'bg-sky-600 text-white border-white dark:border-slate-900 shadow-md'
                      : status === 'unlocked'
                        ? 'bg-amber-500 text-white border-white dark:border-slate-900 shadow-md'
                        : 'bg-white/95 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600 shadow-sm';

                return (
                  <div
                    key={course.id}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      zIndex: isTravelerHere ? 30 : isSelected ? 25 : 15,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIsTourPlaying(false);
                        setSelectedCourseId(course.id);
                      }}
                      title={`${course.code} — ${course.name}`}
                      aria-label={`Estación ${index + 1}: ${course.code} ${course.name}`}
                      className={`group relative w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 flex items-center justify-center transition-transform duration-200 hover:scale-110 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-sky-400 ${nodeStyle} ${
                        isSelected
                          ? 'ring-4 ring-slate-900/80 dark:ring-amber-400 scale-110'
                          : ''
                      }`}
                    >
                      {status === 'approved' ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : status === 'in_progress' ? (
                        <Clock className="w-5 h-5" />
                      ) : status === 'unlocked' ? (
                        <Flag className="w-4 h-4" />
                      ) : (
                        <Lock className="w-4 h-4" />
                      )}

                      <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[10px] font-mono font-bold flex items-center justify-center shadow-xs">
                        {index + 1}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsTourPlaying(false);
                        setSelectedCourseId(course.id);
                      }}
                      title={course.name}
                      className={`mt-1.5 px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-mono font-bold tracking-tight whitespace-nowrap shadow-xs border transition-colors ${
                        isSelected
                          ? 'bg-slate-900 dark:bg-sky-500 text-white border-slate-900 dark:border-sky-400'
                          : 'bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {course.code}
                      {course.grade > 0 ? ` · ${course.grade}%` : ''}
                    </button>
                  </div>
                );
              })}

              {/* Advancing Traveler Token (Carnet Foto by default, User Photo, or Faculty Logo) */}
              {activeLogoStation && (
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-all duration-500 ease-out"
                  style={{
                    left: `${(activeLogoStation.x / SVG_WIDTH) * 100}%`,
                    top: `${(activeLogoStation.y / canvasHeight) * 100}%`,
                    zIndex: 40,
                  }}
                >
                  <div className="relative -translate-y-11 sm:-translate-y-12 flex flex-col items-center">
                    <div className="relative">
                      <div
                        className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white dark:bg-slate-900 border-[3px] shadow-xl overflow-hidden flex items-center justify-center ${
                          tokenDisplay.isPortrait ? '' : 'p-1'
                        }`}
                        style={{ borderColor: visual.accentColor }}
                      >
                        <img
                          src={tokenDisplay.src}
                          alt={`${tokenDisplay.kindLabel} en camino de trayectoria`}
                          referrerPolicy="no-referrer"
                          onError={() => setTokenImgError(true)}
                          className={
                            tokenDisplay.isPortrait
                              ? 'w-full h-full object-cover'
                              : 'w-full h-full object-contain rounded-full'
                          }
                        />
                      </div>

                      {tokenDisplay.isPortrait && (
                        <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 shadow-md overflow-hidden">
                          <img
                            src={facultyBadgeSrc}
                            alt="Facultad"
                            referrerPolicy="no-referrer"
                            onError={() => setFacultyBadgeError(true)}
                            className="w-full h-full object-contain rounded-full"
                          />
                        </div>
                      )}
                    </div>

                    <div
                      className="mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold text-white shadow-md whitespace-nowrap"
                      style={{ backgroundColor: visual.accentColor }}
                    >
                      {tokenDisplay.shortBadge} · Est. {activeLogoStation.index + 1}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Step Controls Footer under the Interactive Map */}
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <GraduationCap className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                Haz clic en cualquier estación del camino para consultar los detalles de esa clase, taller o práctica.
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!selectedStation || selectedStation.index === 0}
                onClick={() => handleStepStation(-1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={!selectedStation || selectedStation.index >= stations.length - 1}
                onClick={() => handleStepStation(1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg"
              >
                Siguiente
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Station Detail Inspector Drawer */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            {selectedStation ? (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <p className="text-[11px] font-mono font-bold text-sky-700 dark:text-sky-400">
                      Estación {selectedStation.index + 1} de {stations.length} ·{' '}
                      {selectedStation.course.code}
                    </p>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedStation.course.name}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {getCourseTypeLabel(selectedStation.course.courseType)} · Bloque{' '}
                      {selectedStation.course.blockOrder || 1}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCourseId(null)}
                    aria-label="Restablecer estación"
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <dt className="text-slate-500 dark:text-slate-400">Nota / Puntaje</dt>
                    <dd className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedStation.course.grade > 0
                        ? `${selectedStation.course.grade}%`
                        : selectedStation.status === 'in_progress'
                          ? 'En Campus'
                          : '—'}
                    </dd>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                    <dt className="text-slate-500 dark:text-slate-400">Valor Académico</dt>
                    <dd className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {selectedStation.course.uv} UV
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Estado en Trayectoria</span>
                    {selectedStation.status === 'approved' ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Aprobada (Registro UNAH)
                      </span>
                    ) : selectedStation.status === 'in_progress' ? (
                      <span className="font-semibold text-sky-700 dark:text-sky-400 inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        En Curso (Campus Virtual)
                      </span>
                    ) : selectedStation.status === 'unlocked' ? (
                      <span className="font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                        <Flag className="w-3.5 h-3.5" />
                        Habilitada por cursar
                      </span>
                    ) : (
                      <span className="font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5" />
                        Bloqueada (Pendiente)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Período</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {selectedStation.course.approvedPeriod ||
                        (selectedStation.status === 'in_progress' ? 'Período actual' : 'Por cursar')}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Dificultad</span>
                    <DifficultyText difficulty={selectedStation.course.difficulty} />
                  </div>
                </div>

                {selectedStation.course.prerequisites.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Requisitos de la clase
                    </p>
                    <p className="text-xs font-mono text-slate-800 dark:text-slate-200">
                      {selectedStation.course.prerequisites.join(', ')}
                    </p>
                    {selectedStation.unmetPrereqs.length > 0 && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400">
                        Falta aprobar: {selectedStation.unmetPrereqs.join(', ')}
                      </p>
                    )}
                  </div>
                )}

                {selectedUnlockInfo && selectedUnlockInfo.directCourses.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                        <Unlock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        {selectedStation.status === 'approved'
                          ? 'Clases que ha desbloqueado'
                          : 'Clases que desbloquea'}
                      </p>
                      <span className="text-[10px] font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-1.5 py-0.5 rounded">
                        {selectedUnlockInfo.directCourses.length} directa
                        {selectedUnlockInfo.directCourses.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <ul className="space-y-1.5">
                      {selectedUnlockInfo.directCourses.map((unlockedCourse) => {
                        const targetStation = stations.find(
                          (s) =>
                            normalizeCodeKey(s.course.code) ===
                            normalizeCodeKey(unlockedCourse.code)
                        );
                        const isApprovedTarget = unlockedCourse.approved;
                        const isInProgTarget = isCourseInProgress(unlockedCourse);
                        const isEnabledTarget =
                          !isApprovedTarget &&
                          !isInProgTarget &&
                          getCourseUnmetPrerequisites(unlockedCourse, approvedCodes).length === 0;

                        const badgeClass = isApprovedTarget
                          ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                          : isInProgTarget
                            ? 'text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40'
                            : isEnabledTarget
                              ? 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                              : 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800';
                        const badgeLabel = isApprovedTarget
                          ? 'Aprobada'
                          : isInProgTarget
                            ? 'En curso'
                            : isEnabledTarget
                              ? 'Habilitada'
                              : 'Pendiente';

                        return (
                          <li key={unlockedCourse.code}>
                            {targetStation ? (
                              <button
                                type="button"
                                onClick={() => setSelectedCourseId(targetStation.course.id)}
                                className="w-full text-left flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/50 hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="text-[11px] font-mono font-bold text-slate-900 dark:text-slate-100">
                                    {unlockedCourse.code}
                                  </p>
                                  <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                                    {unlockedCourse.name}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${badgeClass}`}
                                >
                                  {badgeLabel}
                                </span>
                              </button>
                            ) : (
                              <div className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/50">
                                <div className="min-w-0">
                                  <p className="text-[11px] font-mono font-bold text-slate-900 dark:text-slate-100">
                                    {unlockedCourse.code}
                                  </p>
                                  <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                                    {unlockedCourse.name}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded ${badgeClass}`}
                                >
                                  {badgeLabel}
                                </span>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    {selectedUnlockInfo.indirectCourses.length > 0 && (
                      <div className="pt-1 text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          En cadena ({selectedUnlockInfo.indirectCourses.length}):
                        </span>{' '}
                        {selectedUnlockInfo.indirectCourses
                          .map((c) => `${c.code} ${c.name}`)
                          .join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {selectedStation.course.campusSummary && (
                  <p className="text-xs text-indigo-800 dark:text-indigo-200 bg-indigo-50/80 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800/60 rounded-lg p-3 leading-relaxed">
                    {selectedStation.course.campusSummary}
                  </p>
                )}

                {selectedStation.status === 'in_progress' && onLookupCampusCourse && (
                  <button
                    type="button"
                    onClick={() => onLookupCampusCourse(selectedStation.course)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Buscar Clase y Puntaje en Campus Virtual
                  </button>
                )}

                {selectedStation.course.difficultyReason && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-lg p-3 leading-relaxed">
                    {selectedStation.course.difficultyReason}
                  </p>
                )}
              </>
            ) : (
              <div className="text-center py-6 space-y-2">
                <Award className="w-8 h-8 text-sky-600 dark:text-sky-400 mx-auto" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Explora cada estación del camino
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Selecciona cualquier estación del mapa visual para consultar código, UV, requisitos, dificultad y estado oficial de la asignatura.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
