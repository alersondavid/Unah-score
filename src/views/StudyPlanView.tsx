import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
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
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type DifficultyLevel,
  type StudyPlanPeriod,
} from '../types/academic';
import {
  formatPacLabel,
  generateStudyPlan,
  getCompletedCodesBeforePeriod,
  getCourseUnmetPrerequisites,
  nextPac,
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

function normalizeCodeKey(code: string): string {
  return code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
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
  const [startYear, setStartYear] = useState(2027);
  const [startPac, setStartPac] = useState<1 | 2 | 3>(1);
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

  const defaultTotal = Math.max(1, targetEasy + targetMedium + targetHard);

  // Strictly pending: never repeat approved OR in-progress ("cursadas o aprobadas") courses
  const pendingCourses = useMemo(() => {
    const blockedNorm = new Set(
      courses
        .filter((c) => c.approved || isCourseInProgress(c))
        .map((c) => normalizeCodeKey(c.code))
    );
    const seen = new Set<string>();
    return courses.filter((c) => {
      if (c.approved || isCourseInProgress(c)) return false;
      const norm = normalizeCodeKey(c.code);
      if (blockedNorm.has(norm) || seen.has(norm)) return false;
      seen.add(norm);
      return true;
    });
  }, [courses]);

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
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
      const drafts = refreshStudyPlanKeepingStructure(courses, plans, true);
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
    for (let i = 0; i < plans.length; i++) {
      const nxt = nextPac(year, pac);
      year = nxt.year;
      pac = nxt.pac;
    }
    const orderIndex = plans.length;
    const label = formatPacLabel(year, pac);
    const id = `${year}-${pac}PAC-${Date.now().toString(36)}`;

    const completedBefore = getCompletedCodesBeforePeriod(courses, plans, orderIndex);
    const eligible = respectPrerequisites
      ? unscheduledPending.filter((c) => getCourseUnmetPrerequisites(c, completedBefore).length === 0)
      : unscheduledPending;

    const autoSelected = selectCoursesForPeriod(
      eligible.length > 0 ? eligible : unscheduledPending,
      defaultTotal,
      targetEasy,
      targetMedium,
      targetHard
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
      ? pool.filter((c) => getCourseUnmetPrerequisites(c, completedBefore).length === 0)
      : pool;

    const chosen = selectCoursesForPeriod(
      eligible.length > 0 ? eligible : pool,
      period.targetTotal,
      period.targetEasy,
      period.targetMedium,
      period.targetHard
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
    if (scheduledNormCodes.has(normalizeCodeKey(targetCourse.code))) return;
    if (period.courseIds.includes(courseId) || period.courseIds.length >= 10) return;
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

    await onUpdatePeriod({
      ...fromPeriod,
      courseIds: fromPeriod.courseIds.filter((id) => id !== courseId),
    });
    await onUpdatePeriod({
      ...targetPeriod,
      courseIds: [...targetPeriod.courseIds, courseId],
    });
  };

  const approvedCount = useMemo(() => courses.filter((c) => c.approved).length, [courses]);
  const inProgressCount = useMemo(
    () => courses.filter(isCourseInProgress).length,
    [courses]
  );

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
            <strong>Plan Personal Auto-Ajustable:</strong> Se excluyeron automáticamente{' '}
            <strong className="font-mono tabular-nums">{approvedCount}</strong> clases ya aprobadas
            {inProgressCount > 0 ? (
              <>
                {' '}y <strong className="font-mono tabular-nums">{inProgressCount}</strong> en curso actual
              </>
            ) : null}
            . Cada vez que curses o apruebes una asignatura en un período, tu plan se ajusta solo con las{' '}
            <strong className="font-mono tabular-nums">{pendingCourses.length}</strong> clases que faltan por cursar.
          </p>
        </div>
      )}

      {/* Period Generator & Plan Actions Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Configurador de Plan de Estudio por Período (PAC)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Las clases aprobadas o actualmente en curso se eliminan automáticamente del plan. Al cursar una clase dentro de un período, el plan se reajusta solo con las clases pendientes por cursar.
            </p>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <strong className="font-mono text-slate-900 dark:text-slate-100">{pendingCourses.length}</strong> unidades faltan por cursar
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Período inicial
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={2025}
                max={2035}
                value={startYear}
                onChange={(e) => setStartYear(Number(e.target.value) || 2027)}
                className="w-20 px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
              <select
                value={startPac}
                onChange={(e) => setStartPac(Number(e.target.value) as 1 | 2 | 3)}
                className="flex-1 px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                <option value={1}>I PAC</option>
                <option value={2}>II PAC</option>
                <option value={3}>III PAC</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1.5">
              Clases Fáciles / período
            </label>
            <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTargetEasy(Math.max(0, targetEasy - 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                -
              </button>
              <span className="flex-1 text-center text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {targetEasy}
              </span>
              <button
                type="button"
                onClick={() => setTargetEasy(Math.min(6, targetEasy + 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1.5">
              Clases Medias / período
            </label>
            <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTargetMedium(Math.max(0, targetMedium - 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                -
              </button>
              <span className="flex-1 text-center text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {targetMedium}
              </span>
              <button
                type="button"
                onClick={() => setTargetMedium(Math.min(6, targetMedium + 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-rose-700 dark:text-rose-400 mb-1.5">
              Clases Difíciles / período
            </label>
            <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTargetHard(Math.max(0, targetHard - 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                -
              </button>
              <span className="flex-1 text-center text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {targetHard}
              </span>
              <button
                type="button"
                onClick={() => setTargetHard(Math.min(6, targetHard + 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-end">
            <div className="text-xs text-slate-600 dark:text-slate-300 mb-1.5 tabular-nums">
              Total por período:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">{defaultTotal} clases</strong>
            </div>
            <button
              type="button"
              disabled={generating || pendingCourses.length === 0}
              onClick={handleGenerateFullPlan}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              Generar Plan Automático
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={respectPrerequisites}
              onChange={(e) => setRespectPrerequisites(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-slate-900 focus:ring-slate-900"
            />
            Respetar estrictamente requisitos y prerrequisitos previos al asignar períodos
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {plans.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={updatingPlan || pendingCourses.length === 0}
                  onClick={handleRefreshExistingPlan}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  {updatingPlan ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Actualizar Plan de Estudio
                </button>

                {confirmDeleteAll ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={handleDeleteAllConfirm}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {deletingAll && <Loader2 className="w-3 h-3 animate-spin" />}
                      Confirmar Eliminar Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(false)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar Plan
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleAddManualPeriod}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Agregar Período Manual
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
            Ajusta arriba cuántas clases fáciles, medias y difíciles quieres llevar por período y presiona &ldquo;Generar Plan Automático&rdquo;. Las clases aprobadas y en curso quedarán excluidas automáticamente.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {plans.map((period, pIdx) => {
            const assignedCourses = period.courseIds
              .map((cid) => courseById.get(cid))
              .filter((c): c is CourseRecord => Boolean(c))
              .filter((c) => !c.approved && !isCourseInProgress(c));

            const totalUv = assignedCourses.reduce((s, c) => s + c.uv, 0);
            const easyCount = assignedCourses.filter((c) => c.difficulty === 'facil').length;
            const medCount = assignedCourses.filter((c) => c.difficulty === 'media').length;
            const hardCount = assignedCourses.filter((c) => c.difficulty === 'dificil').length;

            const completedBefore = getCompletedCodesBeforePeriod(
              courses,
              plans,
              period.orderIndex
            );

            return (
              <section
                key={period.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{period.label}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {assignedCourses.length} de {period.targetTotal} unidades · {totalUv} UV totales
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRebalanceSinglePeriod(period)}
                        title="Auto-llenar este período según su meta y requisitos"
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
                      Período sin asignaturas. Usa &ldquo;Agregar clase&rdquo; o &ldquo;Auto-llenar&rdquo;.
                    </div>
                  ) : (
                    assignedCourses.map((course) => {
                      const unmet = getCourseUnmetPrerequisites(course, completedBefore);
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
                                onClick={() => handleMoveCourse(period, course.id, -1)}
                                title="Mover al período anterior"
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded"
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

      {/* Course Picker Modal (Excludes approved, in_progress, and already scheduled courses) */}
      {pickerPeriod && (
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
                  Solo se muestran clases, talleres y prácticas sin cursar que no están repetidas en otros períodos.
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
                  const completedBefore = getCompletedCodesBeforePeriod(
                    courses,
                    plans,
                    pickerPeriod.orderIndex
                  );
                  const unmet = getCourseUnmetPrerequisites(c, completedBefore);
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
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await handleAddCourseToPeriod(pickerPeriod, c.id);
                          setPickerPlanId(null);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg shrink-0"
                      >
                        Agregar
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
