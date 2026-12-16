import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  GraduationCap,
  Layers,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trash2,
  User,
} from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import { QrEnrollmentPanel, type QrProfileExtractedInfo } from '../components/QrEnrollmentPanel';
import {
  PEDAGOGIA_PROFESIONALIZANTES,
  type PedagogiaCatalogCourse,
  type PedagogiaOrientation,
} from '../data/pedagogiaProfesionalizantes';
import type { SampleCourseSeed } from '../data/samplePensums';
import {
  analyzePensumImportance,
  buildStudyFocusRecommendations,
  computeProjectedPeriodStats,
  formatInstructorAsLic,
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type CourseType,
  type UserProfile,
} from '../types/academic';
import { getCourseUnmetPrerequisites } from '../utils/studyPlanGenerator';

interface InProgressViewProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  onRecordCourseGrade: (
    courseId: string,
    approved: boolean,
    grade: number,
    approvedPeriod: string
  ) => Promise<void>;
  onEnrollCourseInProgress: (
    courseSeed: SampleCourseSeed,
    periodLabel: string,
    initialGrade?: number
  ) => Promise<void>;
  onPromoteInProgress: (inProgressCourses: CourseRecord[]) => Promise<void>;
  onOpenGradeModal: (course: CourseRecord) => void;
  onOpenCourseForm: (course: CourseRecord | null) => void;
  onOpenCampusImport: () => void;
  onOpenUnahLink: () => void;
  onSyncUnahNow?: () => Promise<void>;
  onLookupCampusCourse: (course: CourseRecord) => void;
  onSaveQrProfileUrl: (url: string) => Promise<void>;
  onSyncQrCourses: (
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
  ) => Promise<void>;
  onCarnetDetected?: (carnetUrl: string) => Promise<void>;
  onQrProfileDataDetected?: (info: QrProfileExtractedInfo) => Promise<void>;
  onSwitchAccount?: () => Promise<void> | void;
  onNavigateToApproved: () => void;
  getAuthHeaders?: () => Promise<Record<string, string>>;
}

const PEDAGOGIA_ORIENTATIONS: Array<'all' | PedagogiaOrientation> = [
  'all',
  'Administración y Planeamiento de la Educación',
  'Orientación Educativa',
  'Educación de Adultos',
  'Educación Especial',
  'Práctica Profesional Supervisada',
];

function normalizeCodeKey(code: string): string {
  return code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

export function InProgressView({
  profile,
  courses,
  onRecordCourseGrade,
  onEnrollCourseInProgress,
  onPromoteInProgress,
  onOpenGradeModal,
  onOpenCourseForm,
  onOpenCampusImport,
  onOpenUnahLink,
  onSyncUnahNow,
  onLookupCampusCourse,
  onSaveQrProfileUrl,
  onSyncQrCourses,
  onCarnetDetected,
  onQrProfileDataDetected,
  onSwitchAccount,
  onNavigateToApproved,
  getAuthHeaders,
}: InProgressViewProps) {
  const projected = useMemo(() => computeProjectedPeriodStats(courses), [courses]);
  const importanceMap = useMemo(
    () => analyzePensumImportance(courses, profile?.careerName),
    [courses, profile?.careerName]
  );
  const focusSummary = useMemo(
    () => buildStudyFocusRecommendations(courses, profile?.careerName),
    [courses, profile?.careerName]
  );

  const [activePeriodInput, setActivePeriodInput] = useState(
    projected.activePeriodLabel !== 'Período en curso'
      ? projected.activePeriodLabel
      : '2026 - III PAC'
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [promoting, setPromoting] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Enrollment catalog tabs
  const [catalogTab, setCatalogTab] = useState<'pensum' | 'pedagogia'>(() => {
    const careerLower = (profile?.careerName || '').toLowerCase();
    return careerLower.includes('pedagog') ? 'pedagogia' : 'pensum';
  });
  const [pensumSearch, setPensumSearch] = useState('');
  const [pedagogiaOrientation, setPedagogiaOrientation] = useState<'all' | PedagogiaOrientation>(
    'all'
  );
  const [pedagogiaSearch, setPedagogiaSearch] = useState('');

  const approvedCodes = useMemo(
    () => new Set(courses.filter((c) => c.approved).map((c) => c.code.toUpperCase())),
    [courses]
  );

  const courseByNormCode = useMemo(() => {
    const map = new Map<string, CourseRecord>();
    for (const c of courses) {
      map.set(normalizeCodeKey(c.code), c);
    }
    return map;
  }, [courses]);

  const availablePending = useMemo(() => {
    const q = pensumSearch.trim().toLowerCase();
    return courses
      .filter((c) => !c.approved && !isCourseInProgress(c))
      .filter(
        (c) =>
          !q ||
          c.code.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q)
      )
      .sort((a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code));
  }, [courses, pensumSearch]);

  const filteredPedagogia = useMemo(() => {
    const q = pedagogiaSearch.trim().toLowerCase();
    return PEDAGOGIA_PROFESIONALIZANTES.filter((c) => {
      if (pedagogiaOrientation !== 'all' && c.orientation !== pedagogiaOrientation) {
        return false;
      }
      if (
        q &&
        !c.code.toLowerCase().includes(q) &&
        !c.name.toLowerCase().includes(q) &&
        !c.orientation.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [pedagogiaOrientation, pedagogiaSearch]);

  const currentPeriod = activePeriodInput.trim() || '2026 - III PAC';

  const handleEnrollPending = async (course: CourseRecord) => {
    setBusyKey(course.id);
    setError(null);
    try {
      await onRecordCourseGrade(course.id, false, 0, currentPeriod);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo inscribir la clase en curso.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleEnrollPedagogia = async (item: PedagogiaCatalogCourse) => {
    setBusyKey(`ped-${item.code}`);
    setError(null);
    try {
      const { orientation: _o, ...seed } = item;
      await onEnrollCourseInProgress(seed, currentPeriod, 0);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo agregar la asignatura de Pedagogía a Clases en Curso.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleApproveSingle = async (course: CourseRecord) => {
    if (course.grade < 65) {
      onOpenGradeModal(course);
      return;
    }
    setBusyKey(course.id);
    setError(null);
    try {
      await onRecordCourseGrade(
        course.id,
        true,
        course.grade,
        course.approvedPeriod || currentPeriod
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aprobar la clase.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveFromInProgress = async (course: CourseRecord) => {
    setBusyKey(course.id);
    setError(null);
    try {
      await onRecordCourseGrade(course.id, false, 0, '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo quitar la clase.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePromoteAll = async () => {
    if (projected.inProgressCourses.length === 0) return;
    setPromoting(true);
    setError(null);
    try {
      await onPromoteInProgress(projected.inProgressCourses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cerrar el período.');
    } finally {
      setPromoting(false);
    }
  };

  const delta = projected.generalIndexDelta;
  const deltaFormatted = `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}%`;

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Clases en Curso · Campus Virtual UNAH
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Aquí se muestran las clases que estás cursando en el Campus Virtual con sus puntos acumulados. Permanecen siempre visibles en este apartado esperando la aprobación a partir del 65% hasta pasar oficialmente al portal de Registro UNAH.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 mr-1">
            <label
              htmlFor="inprogress-active-pac"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              Período actual:
            </label>
            <input
              id="inprogress-active-pac"
              type="text"
              value={activePeriodInput}
              onChange={(e) => setActivePeriodInput(e.target.value)}
              placeholder="2026 - III PAC"
              className="w-32 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
            />
          </div>
          <button
            type="button"
            disabled={syncingNow}
            onClick={() => {
              if (profile?.unahLinked && onSyncUnahNow) {
                setSyncingNow(true);
                setError(null);
                void onSyncUnahNow()
                  .catch((err) => {
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'No se pudo actualizar tus clases desde Campus Virtual.'
                    );
                  })
                  .finally(() => setSyncingNow(false));
              } else {
                onOpenUnahLink();
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {syncingNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
            {syncingNow
              ? 'Sincronizando Campus...'
              : profile?.unahLinked
                ? 'Sincronizar Campus UNAH'
                : 'Vincular Cuenta UNAH'}
          </button>
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Importar Reporte Campus
          </button>
          <button
            type="button"
            onClick={() => onOpenCourseForm(null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva Unidad
          </button>
        </div>
      </section>

      {/* QR Code Enrollment + Guided Access Panel */}
      <QrEnrollmentPanel
        qrProfileUrl={profile?.qrProfileUrl}
        boundAccountNumber={profile?.studentAccountNumber}
        currentCarnetImageUrl={profile?.carnetImageUrl}
        studentName={profile?.displayName}
        identityNumber={profile?.identityNumber}
        institutionalEmail={profile?.institutionalEmail}
        careerName={profile?.careerName}
        facultyName={profile?.facultyName}
        existingCourses={courses}
        currentPeriodLabel={currentPeriod}
        getAuthHeaders={getAuthHeaders}
        onSaveQrProfileUrl={onSaveQrProfileUrl}
        onSyncQrCourses={onSyncQrCourses}
        onCarnetDetected={onCarnetDetected}
        onQrProfileDataDetected={onQrProfileDataDetected}
        onSwitchAccount={onSwitchAccount}
      />

      {/* 3-Card Live Summary */}
      <section aria-label="Resumen del período en curso" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Clases en Campus Virtual</p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {projected.inProgressCourses.length}
            <span className="text-sm font-sans font-normal text-slate-500 dark:text-slate-400 ml-2">
              ({projected.enrolledUv} UV)
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {projected.passingCount} con ≥65% esperando Registro · {projected.atRiskCount} acumulando (&lt;65%) · {projected.ungradedCount} sin puntaje
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Promedio Acumulado Campus · {projected.activePeriodLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
            {projected.inProgressUv > 0 ? `${projected.currentPeriodIndex.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {projected.inProgressUv > 0
              ? `Promedio sobre ${projected.inProgressUv} UV con puntos acumulados en Campus`
              : 'Sincroniza tu cuenta o importa tus puntos acumulados de Campus Virtual'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Índice General Proyectado
          </p>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {projected.projectedGeneralIndex > 0
                ? `${projected.projectedGeneralIndex.toFixed(2)}%`
                : '—'}
            </span>
            {projected.officialGeneralIndex > 0 && projected.inProgressUv > 0 && (
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  delta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {deltaFormatted}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Oficial: {projected.officialGeneralIndex > 0 ? `${projected.officialGeneralIndex.toFixed(2)}%` : '—'}
            </span>
            <button
              type="button"
              onClick={onNavigateToApproved}
              className="font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
            >
              Ver aprobadas
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-4 py-2.5">
          {error}
        </div>
      )}

      {/* Study Focus Suggestion for Current Period */}
      {projected.inProgressCourses.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {focusSummary.headline}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                {focusSummary.recommendation}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums shrink-0 pl-12 sm:pl-0">
            <span className="inline-flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300">
              <Target className="w-3.5 h-3.5" />
              {focusSummary.importantInProgress} importantes
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400">
              <Layers className="w-3.5 h-3.5" />
              {focusSummary.fillerInProgress} de relleno
            </span>
          </div>
        </section>
      )}

      {/* Current In-Progress Courses List (Read-only Campus Virtual scores) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Clases Activas en Campus Virtual ({projected.inProgressCourses.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3 h-3 shrink-0" />
              Siempre visibles aquí con sus puntos acumulados esperando la aprobación a partir del 65%. Al aprobarse en el portal de Registro UNAH pasarán a Clases Aprobadas.
            </p>
          </div>

          {projected.inProgressCourses.length > 0 && (
            <button
              type="button"
              disabled={promoting || projected.passingCount === 0}
              onClick={() => void handlePromoteAll()}
              title="Usar únicamente cuando Registro UNAH ya haya cerrado y aprobado estas clases"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
            >
              {promoting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Pasar a Registro (≥65% ya aprobadas)
            </button>
          )}
        </div>

        {projected.inProgressCourses.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <BookOpen className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No tienes clases activas en Campus Virtual en este momento
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Usa tu código QR arriba, sincroniza tu cuenta vinculada UNAH, importa tus puntos acumulados desde Campus Virtual o selecciona clases pendientes de tu pensum abajo.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">Asignatura / Unidad</th>
                  <th className="py-3 px-4">Nota / Puntos (Meta 65%)</th>
                  <th className="py-3 px-4 text-right">UV</th>
                  <th className="py-3 px-4">Dificultad</th>
                  <th className="py-3 px-4">Período</th>
                  <th className="py-3 px-4">Estado de Aprobación</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {projected.inProgressCourses.map((course) => {
                  const hasGrade = course.grade > 0;
                  const isPassing = course.grade >= 65;

                  return (
                    <tr
                      key={course.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {course.code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {course.name}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <User className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                            {course.instructorName?.trim() ? (
                              <strong className="font-semibold text-slate-800 dark:text-slate-100">
                                {formatInstructorAsLic(course.instructorName)}
                              </strong>
                            ) : (
                              <>
                                <span>
                                  Docente:{' '}
                                  <strong className="font-semibold text-slate-700 dark:text-slate-200">
                                    Por sincronizar
                                  </strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onOpenCourseForm(course)}
                                  className="ml-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                                >
                                  (Ingresar)
                                </button>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          {(() => {
                            const imp = importanceMap.get(course.id);
                            const isImportant = !imp || imp.level === 'importante';
                            return (
                              <span
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  isImportant
                                    ? 'text-indigo-700 dark:text-indigo-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                                title={imp?.focusTip}
                              >
                                {isImportant ? (
                                  <Target className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Layers className="w-3 h-3 shrink-0" />
                                )}
                                {isImportant ? 'Importante · Mayor enfoque' : 'De relleno / General'}
                              </span>
                            );
                          })()}
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span>{getCourseTypeLabel(course.courseType)}</span>
                          {course.prerequisites.length > 0 && (
                            <span className="font-mono"> · Req: {course.prerequisites.join(', ')}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap min-w-[175px]">
                        {hasGrade ? (
                          <div className="space-y-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  isPassing
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-indigo-700 dark:text-indigo-300'
                                }`}
                              >
                                {course.grade} / 100 pts
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {course.grade}%
                              </span>
                            </div>
                            <svg
                              viewBox="0 0 100 10"
                              className="w-full h-2.5 overflow-visible"
                              role="img"
                              aria-label={`${course.grade} puntos acumulados de 100, meta de aprobación 65%`}
                            >
                              <rect
                                x="0"
                                y="2"
                                width="100"
                                height="6"
                                rx="3"
                                className="fill-slate-200 dark:fill-slate-700"
                              />
                              <rect
                                x="0"
                                y="2"
                                width={Math.min(100, Math.max(0, course.grade))}
                                height="6"
                                rx="3"
                                className={
                                  isPassing
                                    ? 'fill-emerald-500 dark:fill-emerald-400'
                                    : 'fill-indigo-500 dark:fill-indigo-400'
                                }
                              />
                              <line
                                x1="65"
                                y1="0"
                                x2="65"
                                y2="10"
                                strokeWidth="1.8"
                                className="stroke-amber-600 dark:stroke-amber-400"
                              />
                            </svg>
                            <p className="text-[10px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                              {isPassing
                                ? 'Meta ≥65% alcanzada'
                                : `Faltan ${65 - course.grade} pts para 65%`}
                            </p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onLookupCampusCourse(course)}
                            className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                          >
                            0 / 100 pts · Consultar Campus
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {course.uv}
                      </td>
                      <td className="py-3 px-4">
                        <DifficultyText difficulty={course.difficulty} showIcon={false} />
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {course.approvedPeriod || currentPeriod}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        {!hasGrade ? (
                          <span className="text-slate-500 dark:text-slate-400">
                            En Campus · Esperando puntos (≥65%)
                          </span>
                        ) : isPassing ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            ≥65% logrado · Esperando Registro
                          </span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">
                            Acumulando hacia 65% ({course.grade}%)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onLookupCampusCourse(course)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md transition-colors cursor-pointer"
                          >
                            <Search className="w-3 h-3" />
                            Ver Campus
                          </button>
                          {course.grade >= 65 && (
                            <button
                              type="button"
                              disabled={busyKey === course.id}
                              onClick={() => void handleApproveSingle(course)}
                              title="Marcar aprobada solo si ya aparece en el portal de Registro UNAH"
                              className="px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-md transition-colors"
                            >
                              Ya en Registro
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenGradeModal(course)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            Detalle
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === course.id}
                            onClick={() => void handleRemoveFromInProgress(course)}
                            aria-label={`Quitar ${course.code} de clases en curso`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md"
                          >
                            {busyKey === course.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Courses to "En Curso" (From Pensum OR Pedagogia UNAH-Cortes Profesionalizantes) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Inscribir Unidades Matriculadas en Curso
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Marca clases pendientes, talleres o prácticas que cursas este período; luego sincroniza Campus Virtual para traer tus puntajes automáticamente.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setCatalogTab('pensum')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                catalogTab === 'pensum'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              De Mi Pensum ({availablePending.length})
            </button>
            <button
              type="button"
              onClick={() => setCatalogTab('pedagogia')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                catalogTab === 'pedagogia'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              Profesionalizantes Pedagogía UNAH-Cortés ({PEDAGOGIA_PROFESIONALIZANTES.length})
            </button>
          </div>
        </div>

        {catalogTab === 'pensum' ? (
          <div className="space-y-3">
            <div className="relative max-w-sm">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={pensumSearch}
                onChange={(e) => setPensumSearch(e.target.value)}
                placeholder="Buscar clase, taller o práctica por código o nombre..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
              />
            </div>

            {availablePending.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No hay asignaturas pendientes disponibles en tu pensum con ese filtro.
              </p>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Código</th>
                      <th className="py-2.5 px-3">Unidad Académica</th>
                      <th className="py-2.5 px-3 text-right">UV</th>
                      <th className="py-2.5 px-3">Requisitos</th>
                      <th className="py-2.5 px-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {availablePending.map((c) => {
                      const unmet = getCourseUnmetPrerequisites(c, approvedCodes);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {c.code}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{c.name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Bloque {c.blockOrder} · {getCourseTypeLabel(c.courseType)} ·{' '}
                              <DifficultyText difficulty={c.difficulty} showIcon={false} />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {c.uv}
                          </td>
                          <td className="py-2.5 px-3 text-[11px]">
                            {unmet.length === 0 ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                Habilitada
                              </span>
                            ) : (
                              <span className="font-mono text-amber-700 dark:text-amber-400">
                                Req: {unmet.join(', ')}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              disabled={busyKey === c.id}
                              onClick={() => void handleEnrollPending(c)}
                              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-md whitespace-nowrap"
                            >
                              {busyKey === c.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                              Cursar ahora
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[230px]">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={pedagogiaSearch}
                    onChange={(e) => setPedagogiaSearch(e.target.value)}
                    placeholder="Buscar código PA- o nombre..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                  />
                </div>

                <select
                  value={pedagogiaOrientation}
                  onChange={(e) =>
                    setPedagogiaOrientation(e.target.value as 'all' | PedagogiaOrientation)
                  }
                  aria-label="Filtrar orientación de Pedagogía"
                  className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                >
                  {PEDAGOGIA_ORIENTATIONS.map((ori) => (
                    <option key={ori} value={ori}>
                      {ori === 'all' ? 'Todas las orientaciones de Pedagogía' : ori}
                    </option>
                  ))}
                </select>
              </div>

              <a
                href="https://pedagogia.unah.edu.hn/unahcortes/oferta/licenciatura/plan-de-estudio/asignaturas-profesionalizantes/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                <span>Plan oficial UNAH-Cortés</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Código</th>
                    <th className="py-2.5 px-3">Asignatura Profesionalizante</th>
                    <th className="py-2.5 px-3">Orientación</th>
                    <th className="py-2.5 px-3 text-right">UV</th>
                    <th className="py-2.5 px-3">Requisito</th>
                    <th className="py-2.5 px-3 text-right">Estado / Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredPedagogia.map((item) => {
                    const existing = courseByNormCode.get(normalizeCodeKey(item.code));
                    const alreadyApproved = existing?.approved ?? false;
                    const alreadyInProgress = existing ? isCourseInProgress(existing) : false;
                    const rowBusy = busyKey === `ped-${item.code}`;

                    return (
                      <tr key={`${item.orientation}-${item.code}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {item.code}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{item.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Período sugerido {item.blockOrder} ·{' '}
                            <DifficultyText difficulty={item.difficulty} showIcon={false} />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-400">
                          {item.orientation}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {item.uv}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {item.prerequisites.length > 0 ? item.prerequisites.join(', ') : 'Ninguno'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {alreadyApproved ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                              Aprobada ({existing?.grade}%)
                            </span>
                          ) : alreadyInProgress ? (
                            <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                              Ya en curso
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => void handleEnrollPedagogia(item)}
                              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-md whitespace-nowrap"
                            >
                              {rowBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                              Agregar a En Curso
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
