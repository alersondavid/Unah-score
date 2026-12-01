import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import {
  PEDAGOGIA_PROFESIONALIZANTES,
  type PedagogiaCatalogCourse,
  type PedagogiaOrientation,
} from '../data/pedagogiaProfesionalizantes';
import type { SampleCourseSeed } from '../data/samplePensums';
import {
  computeProjectedPeriodStats,
  isCourseInProgress,
  type CourseRecord,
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
  onNavigateToApproved: () => void;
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
  onNavigateToApproved,
}: InProgressViewProps) {
  const projected = useMemo(() => computeProjectedPeriodStats(courses), [courses]);

  const [activePeriodInput, setActivePeriodInput] = useState(
    projected.activePeriodLabel !== 'Período en curso'
      ? projected.activePeriodLabel
      : '2026 - III PAC'
  );
  const [draftGrades, setDraftGrades] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [promoting, setPromoting] = useState(false);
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

  const handleCommitInlineGrade = async (course: CourseRecord) => {
    const raw = draftGrades[course.id];
    if (raw === undefined) return;
    const trimmed = raw.trim();
    const numGrade = trimmed === '' ? 0 : Math.round(Number(trimmed));

    if (Number.isNaN(numGrade) || numGrade < 0 || numGrade > 100) {
      setDraftGrades((prev) => {
        const next = { ...prev };
        delete next[course.id];
        return next;
      });
      return;
    }

    if (numGrade === course.grade) return;

    setBusyKey(course.id);
    setError(null);
    try {
      await onRecordCourseGrade(
        course.id,
        false,
        numGrade,
        course.approvedPeriod || currentPeriod
      );
      setDraftGrades((prev) => {
        const next = { ...prev };
        delete next[course.id];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la nota.');
    } finally {
      setBusyKey(null);
    }
  };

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
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" aria-hidden="true" />
            <h1 className="text-lg font-bold text-slate-900">
              Clases en Curso
            </h1>
          </div>
          <p className="text-xs text-slate-500">
            Listado de las asignaturas que estás cursando actualmente en el período y cálculo anticipado de tu índice antes del cierre en Sistema de Registro.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 mr-1">
            <label
              htmlFor="inprogress-active-pac"
              className="text-xs font-semibold text-slate-600 whitespace-nowrap"
            >
              Período actual:
            </label>
            <input
              id="inprogress-active-pac"
              type="text"
              value={activePeriodInput}
              onChange={(e) => setActivePeriodInput(e.target.value)}
              placeholder="2026 - III PAC"
              className="w-32 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Leer de Campus Virtual
          </button>
          <button
            type="button"
            onClick={() => onOpenCourseForm(null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva Clase
          </button>
        </div>
      </section>

      {/* 3-Card Live Summary */}
      <section aria-label="Resumen del período en curso" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Clases Matriculadas en Curso</p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {projected.inProgressCourses.length}
            <span className="text-sm font-sans font-normal text-slate-500 ml-2">
              ({projected.enrolledUv} UV)
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {projected.gradedCount} con nota parcial · {projected.ungradedCount} sin nota aún
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Índice Anticipado · {projected.activePeriodLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-indigo-700">
            {projected.inProgressUv > 0 ? `${projected.currentPeriodIndex.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {projected.inProgressUv > 0
              ? `Ponderado sobre ${projected.inProgressUv} UV con nota`
              : 'Ingresa una nota parcial (1–100%) para calcular'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            Índice General Proyectado
          </p>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
              {projected.projectedGeneralIndex > 0
                ? `${projected.projectedGeneralIndex.toFixed(2)}%`
                : '—'}
            </span>
            {projected.officialGeneralIndex > 0 && projected.inProgressUv > 0 && (
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {deltaFormatted}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span className="font-mono tabular-nums">
              Oficial: {projected.officialGeneralIndex > 0 ? `${projected.officialGeneralIndex.toFixed(2)}%` : '—'}
            </span>
            <button
              type="button"
              onClick={onNavigateToApproved}
              className="font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
            >
              Ver aprobadas
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5">
          {error}
        </div>
      )}

      {/* Current In-Progress Courses List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Listado de Clases que Estás Cursando ({projected.inProgressCourses.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Actualiza la nota parcial de cada clase conforme avanzan tus acumulativos; al finalizar el período puedes pasar las aprobadas al apartado de Clases Aprobadas.
            </p>
          </div>

          {projected.inProgressCourses.length > 0 && (
            <button
              type="button"
              disabled={promoting || projected.passingCount === 0}
              onClick={() => void handlePromoteAll()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {promoting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Cerrar Período (Pasar ≥65% a Aprobadas)
            </button>
          )}
        </div>

        {projected.inProgressCourses.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <BookOpen className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-900">
              No tienes clases marcadas en curso en este momento
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Selecciona abajo las asignaturas de tu pensum o de las Profesionalizantes de Pedagogía UNAH-Cortés que estás cursando en este período, o importa tus notas parciales desde Campus Virtual.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">Asignatura</th>
                  <th className="py-3 px-4 text-right">UV</th>
                  <th className="py-3 px-4">Dificultad</th>
                  <th className="py-3 px-4">Período</th>
                  <th className="py-3 px-4 text-right">Nota Parcial (%)</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {projected.inProgressCourses.map((course) => {
                  const draft = draftGrades[course.id];
                  const displayVal =
                    draft !== undefined
                      ? draft
                      : course.grade > 0
                        ? String(course.grade)
                        : '';
                  const numericVal = Number(displayVal) || 0;
                  const hasGrade = numericVal > 0;
                  const isPassing = numericVal >= 65;

                  return (
                    <tr key={course.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {course.code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{course.name}</div>
                        {course.prerequisites.length > 0 && (
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            Req: {course.prerequisites.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {course.uv}
                      </td>
                      <td className="py-3 px-4">
                        <DifficultyText difficulty={course.difficulty} showIcon={false} />
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {course.approvedPeriod || currentPeriod}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            placeholder="—"
                            aria-label={`Nota parcial de ${course.code}`}
                            value={displayVal}
                            onChange={(e) =>
                              setDraftGrades((prev) => ({
                                ...prev,
                                [course.id]: e.target.value,
                              }))
                            }
                            onBlur={() => void handleCommitInlineGrade(course)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleCommitInlineGrade(course);
                              }
                            }}
                            className={`w-16 px-2 py-1 text-right font-mono font-bold tabular-nums border rounded ${
                              !hasGrade
                                ? 'border-slate-300 text-slate-600 bg-white'
                                : isPassing
                                  ? 'border-emerald-300 text-emerald-700 bg-emerald-50/40'
                                  : 'border-rose-300 text-rose-700 bg-rose-50/40'
                            }`}
                          />
                          {draft !== undefined && (
                            <button
                              type="button"
                              disabled={busyKey === course.id}
                              onClick={() => void handleCommitInlineGrade(course)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded"
                            >
                              OK
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        {!hasGrade ? (
                          <span className="text-slate-500">Sin nota aún</span>
                        ) : isPassing ? (
                          <span className="text-emerald-700">Aprobando (≥65%)</span>
                        ) : (
                          <span className="text-rose-700">En riesgo (&lt;65%)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey === course.id}
                            onClick={() => void handleApproveSingle(course)}
                            className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md transition-colors"
                          >
                            Pasar a Aprobada
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenGradeModal(course)}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === course.id}
                            onClick={() => void handleRemoveFromInProgress(course)}
                            aria-label={`Quitar ${course.code} de clases en curso`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md"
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
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Inscribir Asignaturas en Curso
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Agrega clases pendientes de tu pensum o selecciona directamente de las Asignaturas Profesionalizantes de Licenciatura en Pedagogía (UNAH-Cortés).
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setCatalogTab('pensum')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                catalogTab === 'pensum'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              De Mi Pensum ({availablePending.length})
            </button>
            <button
              type="button"
              onClick={() => setCatalogTab('pedagogia')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                catalogTab === 'pedagogia'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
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
                placeholder="Buscar clase pendiente por código o nombre..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {availablePending.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No hay asignaturas pendientes disponibles en tu pensum con ese filtro. Puedes agregar Profesionalizantes de Pedagogía en la pestaña contigua o crear una clase nueva.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Código</th>
                      <th className="py-2.5 px-3">Asignatura</th>
                      <th className="py-2.5 px-3 text-right">UV</th>
                      <th className="py-2.5 px-3">Requisitos</th>
                      <th className="py-2.5 px-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {availablePending.map((c) => {
                      const unmet = getCourseUnmetPrerequisites(c, approvedCodes);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {c.code}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900">{c.name}</div>
                            <div className="text-[11px] text-slate-500">
                              Bloque {c.blockOrder} · <DifficultyText difficulty={c.difficulty} showIcon={false} />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            {c.uv}
                          </td>
                          <td className="py-2.5 px-3 text-[11px]">
                            {unmet.length === 0 ? (
                              <span className="text-emerald-700 font-semibold">Habilitada</span>
                            ) : (
                              <span className="font-mono text-amber-700">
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
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <select
                  value={pedagogiaOrientation}
                  onChange={(e) =>
                    setPedagogiaOrientation(e.target.value as 'all' | PedagogiaOrientation)
                  }
                  aria-label="Filtrar orientación de Pedagogía"
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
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
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <span>Plan oficial UNAH-Cortés</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Código</th>
                    <th className="py-2.5 px-3">Asignatura Profesionalizante</th>
                    <th className="py-2.5 px-3">Orientación</th>
                    <th className="py-2.5 px-3 text-right">UV</th>
                    <th className="py-2.5 px-3">Requisito</th>
                    <th className="py-2.5 px-3 text-right">Estado / Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredPedagogia.map((item) => {
                    const existing = courseByNormCode.get(normalizeCodeKey(item.code));
                    const alreadyApproved = existing?.approved ?? false;
                    const alreadyInProgress = existing ? isCourseInProgress(existing) : false;
                    const rowBusy = busyKey === `ped-${item.code}`;

                    return (
                      <tr key={`${item.orientation}-${item.code}`} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {item.code}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-500">
                            Período sugerido {item.blockOrder} ·{' '}
                            <DifficultyText difficulty={item.difficulty} showIcon={false} />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600">
                          {item.orientation}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {item.uv}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {item.prerequisites.length > 0 ? item.prerequisites.join(', ') : 'Ninguno'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {alreadyApproved ? (
                            <span className="font-semibold text-emerald-700 font-mono tabular-nums">
                              Aprobada ({existing?.grade}%)
                            </span>
                          ) : alreadyInProgress ? (
                            <span className="font-semibold text-indigo-700">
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
