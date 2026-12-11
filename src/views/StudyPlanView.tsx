import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  CalendarPlus,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import {
  formatInstructorAsLic,
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type DifficultyLevel,
  type StudyPlanPeriod,
} from '../types/academic';
import {
  DEFAULT_UNAH_MAX_UV_PER_PERIOD,
  formatPacLabel,
  generateStudyPlan,
  getCompletedCodesBeforePeriod,
  getCourseUnmetPrerequisites,
  getCoveredPendingNormCodes,
  getDefaultNextPeriodFromCourses,
  getInProgressPlanImpacts,
  getPendingCoursesForPlan,
  nextPac,
  normalizeCodeKey,
  refreshStudyPlanKeepingStructure,
  selectCoursesForPeriod,
  type GeneratedPeriodDraft,
} from '../utils/studyPlanGenerator';

interface StudyPlanViewProps {
  courses: CourseRecord[];
  plans: StudyPlanPeriod[];
  onSaveGeneratedPlan: (periods: GeneratedPeriodDraft[]) => Promise<void>;
  onCreatePeriod: (period: GeneratedPeriodDraft) => Promise<void>;
  onUpdatePeriod: (period: StudyPlanPeriod) => Promise<void>;
  onDeletePeriod: (planId: string) => Promise<void>;
  onDeleteAllPlans: () => Promise<void>;
  onOpenUploadPensum: () => void;
}

const UV_LIMIT_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 18, label: '18 UV (Carga moderada)' },
  { value: 20, label: '20 UV (Carga estándar)' },
  { value: 22, label: '22 UV (Máx. estándar UNAH)' },
  { value: 24, label: '24 UV (Excelencia académica)' },
];

function parsePeriodLabel(label: string): { year: number; pac: 1 | 2 | 3 } | null {
  const yMatch = label.match(/(20\d{2})/);
  if (!yMatch) return null;
  const year = Number(yMatch[1]);
  let pac: 1 | 2 | 3 = 1;
  if (/III/i.test(label)) pac = 3;
  else if (/II/i.test(label)) pac = 2;
  return { year, pac };
}

export function StudyPlanView({
  courses,
  plans,
  onSaveGeneratedPlan,
  onCreatePeriod,
  onUpdatePeriod,
  onDeletePeriod,
  onDeleteAllPlans,
  onOpenUploadPensum,
}: StudyPlanViewProps) {
  const defaultNextPeriod = useMemo(
    () => getDefaultNextPeriodFromCourses(courses),
    [courses]
  );
  const userEditedStartRef = useRef(false);

  const [startYear, setStartYear] = useState(defaultNextPeriod.year);
  const [startPac, setStartPac] = useState<1 | 2 | 3>(defaultNextPeriod.pac);
  const [maxUvPerPeriod, setMaxUvPerPeriod] = useState<number>(DEFAULT_UNAH_MAX_UV_PER_PERIOD);
  const [targetEasy, setTargetEasy] = useState(2);
  const [targetMedium, setTargetMedium] = useState(1);
  const [targetHard, setTargetHard] = useState(1);
  const [respectPrerequisites, setRespectPrerequisites] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [updatingPlan, setUpdatingPlan] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  const [pickerPlanId, setPickerPlanId] = useState<string | null>(null);
  const [pickerDiffFilter, setPickerDiffFilter] = useState<'all' | DifficultyLevel>('all');

  useEffect(() => {
    if (!userEditedStartRef.current) {
      setStartYear(defaultNextPeriod.year);
      setStartPac(defaultNextPeriod.pac);
    }
  }, [defaultNextPeriod.year, defaultNextPeriod.pac]);

  const defaultTotal = Math.max(1, targetEasy + targetMedium + targetHard);

  const pendingCourses = useMemo(() => getPendingCoursesForPlan(courses), [courses]);
  const inProgressImpacts = useMemo(() => getInProgressPlanImpacts(courses), [courses]);
  const coveredPendingMap = useMemo(() => getCoveredPendingNormCodes(courses), [courses]);

  const knownNormCodes = useMemo(
    () => new Set(courses.map((c) => normalizeCodeKey(c.code))),
    [courses]
  );

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const pendingNormSet = useMemo(
    () => new Set(pendingCourses.map((c) => normalizeCodeKey(c.code))),
    [pendingCourses]
  );

  const scheduledCourseIds = useMemo(() => {
    const set = new Set<string>();
    plans.forEach((p) => p.courseIds.forEach((id) => set.add(id)));
    return set;
  }, [plans]);

  const scheduledNormCodes = useMemo(() => {
    const set = new Set<string>();
    plans.forEach((p) =>
      p.courseIds.forEach((id) => {
        const c = courseById.get(id);
        if (c) set.add(normalizeCodeKey(c.code));
      })
    );
    return set;
  }, [plans, courseById]);

  const unscheduledPending = useMemo(
    () =>
      pendingCourses.filter(
        (c) => !scheduledCourseIds.has(c.id) && !scheduledNormCodes.has(normalizeCodeKey(c.code))
      ),
    [pendingCourses, scheduledCourseIds, scheduledNormCodes]
  );

  const approvedCount = useMemo(() => courses.filter((c) => c.approved).length, [courses]);
  const inProgressCount = inProgressImpacts.length;
  const coveredEquivalentsCount = coveredPendingMap.size;

  const inProgressPeriodLabel = useMemo(() => {
    const withPeriod = inProgressImpacts.find(
      (item) => item.course.approvedPeriod && item.course.approvedPeriod.trim().length > 0
    );
    return withPeriod?.course.approvedPeriod || 'Período Actual';
  }, [inProgressImpacts]);

  const inProgressTotalUv = useMemo(
    () => inProgressImpacts.reduce((sum, item) => sum + item.course.uv, 0),
    [inProgressImpacts]
  );

  const handleGenerateFullPlan = async () => {
    if (pendingCourses.length === 0) return;
    setGenerating(true);
    try {
      const drafts = generateStudyPlan(courses, {
        startYear,
        startPac,
        defaultTotal,
        defaultEasy: targetEasy,
        defaultMedium: targetMedium,
        defaultHard: targetHard,
        respectPrerequisites,
        maxUvPerPeriod,
      });
      await onSaveGeneratedPlan(drafts);
      setConfirmDeleteAll(false);
    } finally {
      setGenerating(false);
    }
  };

  const handleRefreshExistingPlan = async () => {
    if (pendingCourses.length === 0) return;
    setUpdatingPlan(true);
    try {
      const drafts = refreshStudyPlanKeepingStructure(
        courses,
        plans,
        respectPrerequisites,
        maxUvPerPeriod
      );
      await onSaveGeneratedPlan(drafts);
      setConfirmDeleteAll(false);
    } finally {
      setUpdatingPlan(false);
    }
  };

  const handleDeleteAllConfirm = async () => {
    setDeletingAll(true);
    try {
      await onDeleteAllPlans();
      setConfirmDeleteAll(false);
    } finally {
      setDeletingAll(false);
    }
  };

  const handleAddManualPeriod = async () => {
    let year = startYear;
    let pac = startPac;
    if (plans.length > 0) {
      const sorted = [...plans].sort((a, b) => a.orderIndex - b.orderIndex);
      const lastParsed = parsePeriodLabel(sorted[sorted.length - 1].label);
      if (lastParsed) {
        const nxt = nextPac(lastParsed.year, lastParsed.pac);
        year = nxt.year;
        pac = nxt.pac;
      } else {
        for (let i = 0; i < plans.length; i++) {
          const nxt = nextPac(year, pac);
          year = nxt.year;
          pac = nxt.pac;
        }
      }
    }
    const orderIndex = plans.length > 0 ? Math.max(...plans.map((p) => p.orderIndex)) + 1 : 0;
    const label = formatPacLabel(year, pac);
    const id = `${year}-${pac}PAC-${Date.now().toString(36)}`;

    const completedBefore = getCompletedCodesBeforePeriod(courses, plans, orderIndex);
    const eligible = respectPrerequisites
      ? unscheduledPending.filter(
          (c) => getCourseUnmetPrerequisites(c, completedBefore, knownNormCodes).length === 0
        )
      : unscheduledPending;

    const autoSelected = selectCoursesForPeriod(
      eligible,
      defaultTotal,
      targetEasy,
      targetMedium,
      targetHard,
      undefined,
      maxUvPerPeriod
    );

    await onCreatePeriod({
      id,
      label,
      orderIndex,
      targetTotal: defaultTotal,
      targetEasy,
      targetMedium,
      targetHard,
      courseIds: autoSelected.map((c) => c.id),
    });
  };

  const handleUpdateQuota = async (
    period: StudyPlanPeriod,
    field: 'targetEasy' | 'targetMedium' | 'targetHard',
    delta: number
  ) => {
    const nextVal = Math.max(0, Math.min(8, period[field] + delta));
    const nextEasy = field === 'targetEasy' ? nextVal : period.targetEasy;
    const nextMed = field === 'targetMedium' ? nextVal : period.targetMedium;
    const nextHard = field === 'targetHard' ? nextVal : period.targetHard;
    const nextTotal = Math.max(1, Math.min(10, nextEasy + nextMed + nextHard));

    await onUpdatePeriod({
      ...period,
      targetEasy: nextEasy,
      targetMedium: nextMed,
      targetHard: nextHard,
      targetTotal: nextTotal,
    });
  };

  const handleRebalanceSinglePeriod = async (period: StudyPlanPeriod) => {
    const completedBefore = getCompletedCodesBeforePeriod(courses, plans, period.orderIndex);
    const otherScheduledNorm = new Set<string>();
    plans.forEach((p) => {
      if (p.id !== period.id) {
        p.courseIds.forEach((cid) => {
          const item = courseById.get(cid);
          if (item) otherScheduledNorm.add(normalizeCodeKey(item.code));
        });
      }
    });

    const pool = pendingCourses.filter((c) => !otherScheduledNorm.has(normalizeCodeKey(c.code)));
    const eligible = respectPrerequisites
      ? pool.filter(
          (c) => getCourseUnmetPrerequisites(c, completedBefore, knownNormCodes).length === 0
        )
      : pool;

    const chosen = selectCoursesForPeriod(
      eligible,
      period.targetTotal,
      period.targetEasy,
      period.targetMedium,
      period.targetHard,
      undefined,
      maxUvPerPeriod
    );

    await onUpdatePeriod({
      ...period,
      courseIds: chosen.map((c) => c.id),
    });
  };

  const handleRemoveCourseFromPeriod = async (period: StudyPlanPeriod, courseId: string) => {
    await onUpdatePeriod({
      ...period,
      courseIds: period.courseIds.filter((id) => id !== courseId),
    });
  };

  const handleAddCourseToPeriod = async (period: StudyPlanPeriod, courseId: string) => {
    const targetCourse = courseById.get(courseId);
    if (!targetCourse) return;
    if (targetCourse.approved || isCourseInProgress(targetCourse)) return;
    if (!pendingNormSet.has(normalizeCodeKey(targetCourse.code))) return;
    if (scheduledNormCodes.has(normalizeCodeKey(targetCourse.code))) return;
    if (period.courseIds.includes(courseId) || period.courseIds.length >= 10) return;

    const currentPeriodCourses = period.courseIds
      .map((id) => courseById.get(id))
      .filter((c): c is CourseRecord => Boolean(c));
    const currentUv = currentPeriodCourses.reduce((sum, c) => sum + c.uv, 0);
    if (currentPeriodCourses.length > 0 && currentUv + targetCourse.uv > maxUvPerPeriod) {
      return;
    }

    if (respectPrerequisites) {
      const completedBefore = getCompletedCodesBeforePeriod(courses, plans, period.orderIndex);
      if (getCourseUnmetPrerequisites(targetCourse, completedBefore, knownNormCodes).length > 0) {
        return;
      }
    }

    await onUpdatePeriod({
      ...period,
      courseIds: [...period.courseIds, courseId],
    });
  };

  const handleMoveCourse = async (
    fromPeriod: StudyPlanPeriod,
    courseId: string,
    direction: -1 | 1
  ) => {
    const idx = plans.findIndex((p) => p.id === fromPeriod.id);
    const targetPeriod = plans[idx + direction];
    if (!targetPeriod || targetPeriod.courseIds.length >= 10) return;

    const movingCourse = courseById.get(courseId);
    if (!movingCourse) return;

    const targetCourses = targetPeriod.courseIds
      .map((id) => courseById.get(id))
      .filter((c): c is CourseRecord => Boolean(c));
    const targetUv = targetCourses.reduce((sum, c) => sum + c.uv, 0);
    if (targetCourses.length > 0 && targetUv + movingCourse.uv > maxUvPerPeriod) {
      return;
    }

    if (respectPrerequisites && direction === -1) {
      const targetCompletedBefore = getCompletedCodesBeforePeriod(
        courses,
        plans,
        targetPeriod.orderIndex
      );
      if (
        getCourseUnmetPrerequisites(movingCourse, targetCompletedBefore, knownNormCodes).length > 0
      ) {
        return;
      }
    }

    await onUpdatePeriod({
      ...fromPeriod,
      courseIds: fromPeriod.courseIds.filter((id) => id !== courseId),
    });
    await onUpdatePeriod({
      ...targetPeriod,
      courseIds: [...targetPeriod.courseIds, courseId],
    });
  };

  const pickerPeriod = plans.find((p) => p.id === pickerPlanId) ?? null;

  if (courses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Necesitas cargar tu pensum primero
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Una vez subas tu pensum (incluyendo asignaturas, talleres, prácticas y unipersonales), la aplicación armará tu ruta respetando requisitos y excluyendo clases aprobadas o en curso.
        </p>
        <button
          type="button"
          onClick={onOpenUploadPensum}
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
        >
          Subir Pensum
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(approvedCount > 0 || inProgressCount > 0) && (
        <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-emerald-900 dark:text-emerald-200 leading-relaxed">
            <strong>Plan Personal Según Pensum UNAH:</strong> Se excluyeron{' '}
            <strong className="font-mono tabular-nums">{approvedCount}</strong> aprobadas
            {inProgressCount > 0 ? (
              <>
                , <strong className="font-mono tabular-nums">{inProgressCount}</strong> en curso (base activa que desbloquea requisitos al aprobar con &ge; 65%)
              </>
            ) : null}
            {coveredEquivalentsCount > 0 ? (
              <>
                {' '}y <strong className="font-mono tabular-nums">{coveredEquivalentsCount}</strong> equivalencias/electivas ya cubiertas
              </>
            ) : null}
            . Tu plan se ordena por bloques, requisitos y límite máximo de{' '}
            <strong className="font-mono tabular-nums">{maxUvPerPeriod} UV</strong> con las{' '}
            <strong className="font-mono tabular-nums">{pendingCourses.length}</strong> unidades pendientes.
          </p>
        </div>
      )}

      {/* Active In-Progress Period Foundation Card */}
      {inProgressImpacts.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-sky-100 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <BookOpenCheck className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Período Actual En Curso ({inProgressPeriodLabel}) — Base del Plan
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Estas clases están cursándose ahora en Campus Virtual. Al proyectar &ge; 65% desbloquean sus requisitos para{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {formatPacLabel(startYear, startPac)}
                  </strong>{' '}
                  y cubren automáticamente sus equivalencias en el pensum.
                </p>
              </div>
            </div>
            <div className="text-xs font-mono tabular-nums text-sky-900 dark:text-sky-300 font-semibold">
              {inProgressCount} clases · {inProgressTotalUv} UV
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-slate-100 dark:bg-slate-800">
            {inProgressImpacts.map((impact) => {
              const { course, unlocksPendingCodes, coversEquivalentLabels, passingProjected } =
                impact;
              const hasPoints = course.grade > 0;
              return (
                <div
                  key={course.id}
                  className="bg-white dark:bg-slate-900 px-5 py-3.5 space-y-1"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {course.name}
                    </p>
                    <div className="flex items-baseline gap-2 shrink-0">
                      <span className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {hasPoints ? `${course.grade}% (${course.grade} pts)` : '0 pts'}
                      </span>
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap ${
                          !hasPoints
                            ? 'text-slate-500 dark:text-slate-400'
                            : passingProjected
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {!hasPoints
                          ? 'Desbloquea base'
                          : passingProjected
                            ? '≥ 65% Desbloquea'
                            : '< 65% En riesgo'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs flex-wrap">
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {course.code}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {course.uv} UV
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <DifficultyText difficulty={course.difficulty} showIcon={false} />
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[230px]">
                      <strong className="font-semibold text-slate-800 dark:text-slate-100">
                        {course.instructorName?.trim()
                          ? formatInstructorAsLic(course.instructorName)
                          : 'Docente: Por sincronizar'}
                      </strong>
                    </span>
                  </div>
                  {coversEquivalentLabels.length > 0 && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Cubre equivalencia pensum: {coversEquivalentLabels.join(', ')}
                    </p>
                  )}
                  {unlocksPendingCodes.length > 0 && (
                    <p className="text-[11px] text-sky-700 dark:text-sky-400">
                      {passingProjected
                        ? `Desbloquea en próximo PAC: ${unlocksPendingCodes.join(', ')}`
                        : `Requiere llegar a 65% para desbloquear: ${unlocksPendingCodes.join(', ')}`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Period Generator & Plan Actions Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Configurador de Plan de Estudio por Período (PAC)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Respeta estrictamente prerrequisitos del pensum, orden por bloques, equivalencias y tope de Unidades Valorativas (UV) por período.
            </p>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
            <strong className="font-mono text-slate-900 dark:text-slate-100">{pendingCourses.length}</strong> unidades por cursar
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-nowrap lg:items-end gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
          <div className="col-span-2 sm:col-span-1 lg:w-44 lg:shrink-0">
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1 whitespace-nowrap">
              Período inicial
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={2025}
                max={2035}
                value={startYear}
                onChange={(e) => {
                  userEditedStartRef.current = true;
                  setStartYear(Number(e.target.value) || defaultNextPeriod.year);
                }}
                className="w-[66px] px-2 py-1.5 text-[11px] font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
              <select
                value={startPac}
                onChange={(e) => {
                  userEditedStartRef.current = true;
                  setStartPac(Number(e.target.value) as 1 | 2 | 3);
                }}
                className="flex-1 min-w-[74px] px-2 py-1.5 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                <option value={1}>I PAC</option>
                <option value={2}>II PAC</option>
                <option value={3}>III PAC</option>
              </select>
            </div>
          </div>

          <div className="col-span-2 sm:col-span-2 lg:flex-1 lg:min-w-[165px]">
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1 whitespace-nowrap">
              Límite UV / período
            </label>
            <select
              value={maxUvPerPeriod}
              onChange={(e) => setMaxUvPerPeriod(Number(e.target.value) || DEFAULT_UNAH_MAX_UV_PER_PERIOD)}
              className="w-full px-2 py-1.5 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            >
              {UV_LIMIT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:w-[104px] lg:shrink-0">
            <label className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1 whitespace-nowrap">
              Fáciles
            </label>
            <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTargetEasy(Math.max(0, targetEasy - 1))}
                className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                -
              </button>
              <span className="flex-1 text-center text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {targetEasy}
              </span>
              <button
                type="button"
                onClick={() => setTargetEasy(Math.min(6, targetEasy + 1))}
                className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                +
              </button>
            </div>
          </div>

          <div className="lg:w-[104px] lg:shrink-0">
            <label className="block text-[11px] font-semibold text-amber-700 dark:text-amber-400 mb-1 whitespace-nowrap">
              Medias
            </label>
            <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTargetMedium(Math.max(0, targetMedium - 1))}
                className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                -
              </button>
              <span className="flex-1 text-center text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {targetMedium}
              </span>
              <button
                type="button"
                onClick={() => setTargetMedium(Math.min(6, targetMedium + 1))}
                className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                +
              </button>
            </div>
          </div>

          <div className="lg:w-[104px] lg:shrink-0">
            <label className="block text-[11px] font-semibold text-rose-700 dark:text-rose-400 mb-1 whitespace-nowrap">
              Difíciles
            </label>
            <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTargetHard(Math.max(0, targetHard - 1))}
                className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                -
              </button>
              <span className="flex-1 text-center text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {targetHard}
              </span>
              <button
                type="button"
                onClick={() => setTargetHard(Math.min(6, targetHard + 1))}
                className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                +
              </button>
            </div>
          </div>

          <div className="col-span-2 sm:col-span-3 lg:w-auto lg:shrink-0 flex flex-col justify-end">
            <div className="text-[11px] text-slate-600 dark:text-slate-300 mb-1 tabular-nums whitespace-nowrap">
              Meta:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">{defaultTotal} clases</strong>
            </div>
            <button
              type="button"
              disabled={generating || pendingCourses.length === 0}
              onClick={handleGenerateFullPlan}
              className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              Generar Plan
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer min-w-0">
            <input
              type="checkbox"
              checked={respectPrerequisites}
              onChange={(e) => setRespectPrerequisites(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-slate-900 focus:ring-slate-900 shrink-0"
            />
            <span>Respetar requisitos, bloques del pensum y práctica final</span>
          </label>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
            {plans.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={updatingPlan || pendingCourses.length === 0}
                  onClick={handleRefreshExistingPlan}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {updatingPlan ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  Actualizar Plan
                </button>

                {confirmDeleteAll ? (
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={handleDeleteAllConfirm}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {deletingAll && <Loader2 className="w-3 h-3 animate-spin" />}
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(false)}
                      className="px-2 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    Eliminar Plan
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleAddManualPeriod}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-3 h-3" />
              Agregar Período
            </button>
          </div>
        </div>
      </section>

      {/* Unscheduled pending classes notice */}
      {unscheduledPending.length > 0 && plans.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-300">
          <span>
            Tienes <strong className="font-mono">{unscheduledPending.length}</strong> unidades pendientes sin asignar todavía.
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleRefreshExistingPlan}
              className="font-semibold underline hover:text-amber-950 dark:hover:text-amber-200"
            >
              Reajustar todo el plan con requisitos
            </button>
            <button
              type="button"
              onClick={handleAddManualPeriod}
              className="font-semibold underline hover:text-amber-950 dark:hover:text-amber-200"
            >
              Crear siguiente período con ellas
            </button>
          </div>
        </div>
      )}

      {/* Planned Periods Grid */}
      {plans.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tu plan de estudio está listo para generarse
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Ajusta cuántas clases fáciles, medias y difíciles quieres cursar desde{' '}
            <strong>{formatPacLabel(startYear, startPac)}</strong> y presiona &ldquo;Generar Plan Automático&rdquo;. Las clases aprobadas, en curso y sus equivalencias quedarán excluidas automáticamente.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {plans.map((period, pIdx) => {
            const assignedCourses = period.courseIds
              .map((cid) => courseById.get(cid))
              .filter((c): c is CourseRecord => Boolean(c))
              .filter(
                (c) =>
                  !c.approved &&
                  !isCourseInProgress(c) &&
                  pendingNormSet.has(normalizeCodeKey(c.code))
              );

            const totalUv = assignedCourses.reduce((s, c) => s + c.uv, 0);
            const easyCount = assignedCourses.filter((c) => c.difficulty === 'facil').length;
            const medCount = assignedCourses.filter((c) => c.difficulty === 'media').length;
            const hardCount = assignedCourses.filter((c) => c.difficulty === 'dificil').length;
            const exceedsUv = totalUv > maxUvPerPeriod;

            const completedBefore = getCompletedCodesBeforePeriod(
              courses,
              plans,
              period.orderIndex
            );

            const prevPeriod = pIdx > 0 ? plans[pIdx - 1] : null;
            const prevCompletedBefore = prevPeriod
              ? getCompletedCodesBeforePeriod(courses, plans, prevPeriod.orderIndex)
              : null;

            return (
              <section
                key={period.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{period.label}</h3>
                      <p
                        className={`text-xs tabular-nums mt-0.5 ${
                          exceedsUv
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {assignedCourses.length} de {period.targetTotal} unidades · {totalUv}/{maxUvPerPeriod} UV
                        {exceedsUv ? ' (excede límite)' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRebalanceSinglePeriod(period)}
                        title="Auto-llenar este período según su meta, requisitos y límite de UV"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Auto-llenar
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePeriod(period.id)}
                        aria-label={`Eliminar ${period.label}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Per-period Easy / Medium / Hard interactive quotas */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                    <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Fáciles: {easyCount}/{period.targetEasy}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetEasy', -1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetEasy', 1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        Medias: {medCount}/{period.targetMedium}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetMedium', -1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetMedium', 1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                        Difíciles: {hardCount}/{period.targetHard}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetHard', -1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetHard', 1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Assigned Courses List */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                  {assignedCourses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      Período sin asignaturas. Usa &ldquo;Agregar unidad&rdquo; o &ldquo;Auto-llenar&rdquo;.
                    </div>
                  ) : (
                    assignedCourses.map((course) => {
                      const unmet = getCourseUnmetPrerequisites(
                        course,
                        completedBefore,
                        knownNormCodes
                      );
                      const blockedMoveUp =
                        respectPrerequisites &&
                        prevCompletedBefore !== null &&
                        getCourseUnmetPrerequisites(
                          course,
                          prevCompletedBefore,
                          knownNormCodes
                        ).length > 0;

                      return (
                        <div
                          key={course.id}
                          className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs flex-wrap">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {course.code}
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
                              <DifficultyText difficulty={course.difficulty} showIcon={true} />
                            </div>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                              {course.name}
                            </p>
                            {unmet.length > 0 && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Falta requisito previo: {unmet.join(', ')}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {pIdx > 0 && (
                              <button
                                type="button"
                                disabled={blockedMoveUp}
                                onClick={() => handleMoveCourse(period, course.id, -1)}
                                title={
                                  blockedMoveUp
                                    ? 'No se puede adelantar: faltan requisitos previos en el período anterior'
                                    : 'Mover al período anterior'
                                }
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 disabled:opacity-30 disabled:cursor-not-allowed rounded"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {pIdx < plans.length - 1 && (
                              <button
                                type="button"
                                onClick={() => handleMoveCourse(period, course.id, 1)}
                                title="Mover al siguiente período"
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveCourseFromPeriod(period, course.id)}
                              title="Quitar del período"
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerPlanId(period.id);
                      setPickerDiffFilter('all');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar unidad pendiente a {period.label}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Course Picker Modal (Excludes approved, in_progress, covered equivalents, and already scheduled courses) */}
      {pickerPeriod && (() => {
        const pickerAssigned = pickerPeriod.courseIds
          .map((cid) => courseById.get(cid))
          .filter((c): c is CourseRecord => Boolean(c));
        const pickerCurrentUv = pickerAssigned.reduce((sum, c) => sum + c.uv, 0);
        const pickerCompletedBefore = getCompletedCodesBeforePeriod(
          courses,
          plans,
          pickerPeriod.orderIndex
        );

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[80vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Agregar Unidad Pendiente a {pickerPeriod.label}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Carga actual: {pickerCurrentUv}/{maxUvPerPeriod} UV · Solo muestra asignaturas pendientes sin duplicar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerPlanId(null)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(['all', 'facil', 'media', 'dificil'] as const).map((lvl) => {
                    const availableForLevel = pendingCourses
                      .filter((c) => !scheduledNormCodes.has(normalizeCodeKey(c.code)))
                      .filter((c) => lvl === 'all' || c.difficulty === lvl).length;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setPickerDiffFilter(lvl)}
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                          pickerDiffFilter === lvl
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {lvl === 'all' ? 'Todas' : lvl === 'facil' ? 'Fáciles' : lvl === 'dificil' ? 'Difíciles' : 'Medias'} ({availableForLevel})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                {pendingCourses
                  .filter((c) => !scheduledNormCodes.has(normalizeCodeKey(c.code)))
                  .filter((c) => pickerDiffFilter === 'all' || c.difficulty === pickerDiffFilter)
                  .map((c) => {
                    const unmet = getCourseUnmetPrerequisites(
                      c,
                      pickerCompletedBefore,
                      knownNormCodes
                    );
                    const exceedsUv =
                      pickerAssigned.length > 0 && pickerCurrentUv + c.uv > maxUvPerPeriod;
                    const blockedByPrereq = respectPrerequisites && unmet.length > 0;
                    const disabled = blockedByPrereq || exceedsUv;

                    return (
                      <div
                        key={c.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs flex-wrap">
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {c.code}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {c.uv} UV
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {getCourseTypeLabel(c.courseType)}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <DifficultyText difficulty={c.difficulty} />
                          </div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                            {c.name}
                          </p>
                          {unmet.length > 0 && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                              Requisito pendiente: {unmet.join(', ')}
                            </p>
                          )}
                          {exceedsUv && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                              Excedería el límite de {maxUvPerPeriod} UV ({pickerCurrentUv + c.uv} UV)
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={async () => {
                            await handleAddCourseToPeriod(pickerPeriod, c.id);
                            setPickerPlanId(null);
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shrink-0"
                        >
                          {blockedByPrereq ? 'Bloqueada' : exceedsUv ? 'Sin UV' : 'Agregar'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
