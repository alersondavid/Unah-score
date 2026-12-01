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
import type { CourseRecord, DifficultyLevel, StudyPlanPeriod } from '../types/academic';
import {
  formatPacLabel,
  generateStudyPlan,
  getCompletedCodesBeforePeriod,
  getCourseUnmetPrerequisites,
  nextPac,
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
  onOpenUploadPensum: () => void;
}

export function StudyPlanView({
  courses,
  plans,
  onSaveGeneratedPlan,
  onCreatePeriod,
  onUpdatePeriod,
  onDeletePeriod,
  onOpenUploadPensum,
}: StudyPlanViewProps) {
  const [startYear, setStartYear] = useState(2027);
  const [startPac, setStartPac] = useState<1 | 2 | 3>(1);
  const [targetEasy, setTargetEasy] = useState(2);
  const [targetMedium, setTargetMedium] = useState(1);
  const [targetHard, setTargetHard] = useState(1);
  const [respectPrerequisites, setRespectPrerequisites] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [pickerPlanId, setPickerPlanId] = useState<string | null>(null);
  const [pickerDiffFilter, setPickerDiffFilter] = useState<'all' | DifficultyLevel>('all');

  const defaultTotal = Math.max(1, targetEasy + targetMedium + targetHard);

  const pendingCourses = useMemo(
    () => courses.filter((c) => !c.approved),
    [courses]
  );

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const scheduledCourseIds = useMemo(() => {
    const set = new Set<string>();
    plans.forEach((p) => p.courseIds.forEach((id) => set.add(id)));
    return set;
  }, [plans]);

  const unscheduledPending = useMemo(
    () => pendingCourses.filter((c) => !scheduledCourseIds.has(c.id)),
    [pendingCourses, scheduledCourseIds]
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
    } finally {
      setGenerating(false);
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
    const otherScheduled = new Set<string>();
    plans.forEach((p) => {
      if (p.id !== period.id) {
        p.courseIds.forEach((cid) => otherScheduled.add(cid));
      }
    });

    const pool = pendingCourses.filter((c) => !otherScheduled.has(c.id));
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

  const pickerPeriod = plans.find((p) => p.id === pickerPlanId) ?? null;

  if (courses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Necesitas cargar tu pensum primero
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Una vez subas tu pensum, la aplicación identificará qué clases son fáciles y difíciles para que armes tu plan por período académico.
        </p>
        <button
          type="button"
          onClick={onOpenUploadPensum}
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
        >
          Subir Pensum
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Period Generator Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Configurador de Plan de Estudio por Período (PAC)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Define cuántas clases fáciles, medias y difíciles deseas cursar por período. Puedes ajustar cada período de forma individual luego de generarlo.
            </p>
          </div>
          <div className="text-xs text-slate-600 tabular-nums">
            <strong className="font-mono text-slate-900">{pendingCourses.length}</strong> clases pendientes por planificar
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Período inicial
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={2025}
                max={2035}
                value={startYear}
                onChange={(e) => setStartYear(Number(e.target.value) || 2027)}
                className="w-20 px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
              />
              <select
                value={startPac}
                onChange={(e) => setStartPac(Number(e.target.value) as 1 | 2 | 3)}
                className="flex-1 px-2.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
              >
                <option value={1}>I PAC</option>
                <option value={2}>II PAC</option>
                <option value={3}>III PAC</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
              Clases Fáciles / período
            </label>
            <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setTargetEasy(Math.max(0, targetEasy - 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                -
              </button>
              <span className="flex-1 text-center text-sm font-mono font-bold tabular-nums text-slate-900">
                {targetEasy}
              </span>
              <button
                type="button"
                onClick={() => setTargetEasy(Math.min(6, targetEasy + 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-amber-700 mb-1.5">
              Clases Medias / período
            </label>
            <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setTargetMedium(Math.max(0, targetMedium - 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                -
              </button>
              <span className="flex-1 text-center text-sm font-mono font-bold tabular-nums text-slate-900">
                {targetMedium}
              </span>
              <button
                type="button"
                onClick={() => setTargetMedium(Math.min(6, targetMedium + 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-rose-700 mb-1.5">
              Clases Difíciles / período
            </label>
            <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setTargetHard(Math.max(0, targetHard - 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                -
              </button>
              <span className="flex-1 text-center text-sm font-mono font-bold tabular-nums text-slate-900">
                {targetHard}
              </span>
              <button
                type="button"
                onClick={() => setTargetHard(Math.min(6, targetHard + 1))}
                className="px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-end">
            <div className="text-xs text-slate-600 mb-1.5 tabular-nums">
              Total por período: <strong className="font-mono text-slate-900">{defaultTotal} clases</strong>
            </div>
            <button
              type="button"
              disabled={generating || pendingCourses.length === 0}
              onClick={handleGenerateFullPlan}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={respectPrerequisites}
              onChange={(e) => setRespectPrerequisites(e.target.checked)}
              className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            Respetar orden de requisitos previos al asignar clases
          </label>

          <button
            type="button"
            onClick={handleAddManualPeriod}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            Agregar Período Manual
          </button>
        </div>
      </section>

      {/* Unscheduled pending classes notice */}
      {unscheduledPending.length > 0 && plans.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <span>
            Tienes <strong className="font-mono">{unscheduledPending.length}</strong> clases pendientes sin asignar a ningún período todavía.
          </span>
          <button
            type="button"
            onClick={handleAddManualPeriod}
            className="font-semibold underline hover:text-amber-950"
          >
            Crear siguiente período con ellas
          </button>
        </div>
      )}

      {/* Planned Periods Grid */}
      {plans.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900">
            Tu plan de estudio está listo para generarse
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Ajusta arriba cuántas clases fáciles, medias y difíciles quieres llevar por período y presiona &ldquo;Generar Plan Automático&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {plans.map((period, pIdx) => {
            const assignedCourses = period.courseIds
              .map((cid) => courseById.get(cid))
              .filter((c): c is CourseRecord => Boolean(c));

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
                className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{period.label}</h3>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {assignedCourses.length} de {period.targetTotal} clases · {totalUv} UV totales
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRebalanceSinglePeriod(period)}
                        title="Auto-llenar este período según su meta de fáciles y difíciles"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Auto-llenar
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePeriod(period.id)}
                        aria-label={`Eliminar ${period.label}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Per-period Easy / Medium / Hard interactive quotas */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <span className="font-semibold text-emerald-700">
                        Fáciles: {easyCount}/{period.targetEasy}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetEasy', -1)}
                        className="px-1 text-slate-500 hover:text-slate-900 font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetEasy', 1)}
                        className="px-1 text-slate-500 hover:text-slate-900 font-bold"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <span className="font-semibold text-amber-700">
                        Medias: {medCount}/{period.targetMedium}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetMedium', -1)}
                        className="px-1 text-slate-500 hover:text-slate-900 font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetMedium', 1)}
                        className="px-1 text-slate-500 hover:text-slate-900 font-bold"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <span className="font-semibold text-rose-700">
                        Difíciles: {hardCount}/{period.targetHard}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetHard', -1)}
                        className="px-1 text-slate-500 hover:text-slate-900 font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetHard', 1)}
                        className="px-1 text-slate-500 hover:text-slate-900 font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Assigned Courses List */}
                <div className="divide-y divide-slate-100 flex-1">
                  {assignedCourses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Período sin asignaturas. Usa &ldquo;Agregar clase&rdquo; o &ldquo;Auto-llenar&rdquo;.
                    </div>
                  ) : (
                    assignedCourses.map((course) => {
                      const unmet = getCourseUnmetPrerequisites(course, completedBefore);
                      return (
                        <div
                          key={course.id}
                          className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/60"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-slate-900">
                                {course.code}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-mono tabular-nums text-slate-500">
                                {course.uv} UV
                              </span>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <DifficultyText difficulty={course.difficulty} showIcon={true} />
                            </div>
                            <p className="text-sm font-medium text-slate-900 truncate mt-0.5">
                              {course.name}
                            </p>
                            {unmet.length > 0 && (
                              <p className="text-[11px] text-amber-700 inline-flex items-center gap-1 mt-0.5">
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
                                className="p-1 text-slate-400 hover:text-slate-800 rounded"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {pIdx < plans.length - 1 && (
                              <button
                                type="button"
                                onClick={() => handleMoveCourse(period, course.id, 1)}
                                title="Mover al siguiente período"
                                className="p-1 text-slate-400 hover:text-slate-800 rounded"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveCourseFromPeriod(period, course.id)}
                              title="Quitar del período"
                              className="p-1 text-slate-400 hover:text-rose-600 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/40">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerPlanId(period.id);
                      setPickerDiffFilter('all');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar clase fácil o difícil a {period.label}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Course Picker Modal for a Specific Period */}
      {pickerPeriod && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[80vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Agregar Clase a {pickerPeriod.label}
                </h3>
                <p className="text-xs text-slate-500">
                  Filtra por clases fáciles, medias o difíciles disponibles en tu pensum.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerPlanId(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-100">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'facil', 'media', 'dificil'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setPickerDiffFilter(lvl)}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                      pickerDiffFilter === lvl
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lvl === 'all' ? 'Todas' : lvl === 'facil' ? 'Fáciles' : lvl === 'dificil' ? 'Difíciles' : 'Medias'}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {pendingCourses
                .filter((c) => !pickerPeriod.courseIds.includes(c.id))
                .filter((c) => pickerDiffFilter === 'all' || c.difficulty === pickerDiffFilter)
                .map((c) => {
                  const alreadyElsewhere = scheduledCourseIds.has(c.id);
                  return (
                    <div
                      key={c.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-slate-900">
                            {c.code}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono tabular-nums text-slate-500">{c.uv} UV</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <DifficultyText difficulty={c.difficulty} />
                          {alreadyElsewhere && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-slate-400">Ya asignada en otro período</span>
                            </>
                          )}
                        </div>
                        <p className="text-sm font-medium text-slate-900 truncate mt-0.5">
                          {c.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await handleAddCourseToPeriod(pickerPeriod, c.id);
                          setPickerPlanId(null);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0"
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
