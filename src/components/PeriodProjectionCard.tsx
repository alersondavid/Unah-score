import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  computeProjectedPeriodStats,
  isCourseInProgress,
  type CourseRecord,
} from '../types/academic';

interface PeriodProjectionCardProps {
  courses: CourseRecord[];
  onUpdateCourseGrade: (
    courseId: string,
    approved: boolean,
    grade: number,
    approvedPeriod: string
  ) => Promise<void>;
  onPromoteInProgress: (inProgressCourses: CourseRecord[]) => Promise<void>;
  onOpenCampusImport: () => void;
  onNavigateToInProgress?: () => void;
}

export function PeriodProjectionCard({
  courses,
  onUpdateCourseGrade,
  onPromoteInProgress,
  onOpenCampusImport,
  onNavigateToInProgress,
}: PeriodProjectionCardProps) {
  const projected = useMemo(() => computeProjectedPeriodStats(courses), [courses]);

  const availableToAdd = useMemo(
    () => courses.filter((c) => !c.approved && !isCourseInProgress(c)),
    [courses]
  );

  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [newGrade, setNewGrade] = useState('82');
  const [periodLabel, setPeriodLabel] = useState('2026 - III PAC');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [promoting, setPromoting] = useState(false);
  const [draftGrades, setDraftGrades] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const effectivePeriod =
    projected.inProgressCourses.find((c) => c.approvedPeriod.trim())?.approvedPeriod.trim() ||
    periodLabel;

  const handleAddInProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const targetId = selectedCourseId || availableToAdd[0]?.id;
    if (!targetId) return;

    const numGrade = Math.round(Number(newGrade));
    if (Number.isNaN(numGrade) || numGrade < 1 || numGrade > 100) {
      setError('Ingresa una nota válida entre 1% y 100%.');
      return;
    }

    setBusyId(targetId);
    try {
      await onUpdateCourseGrade(
        targetId,
        false,
        numGrade,
        effectivePeriod.trim() || '2026 - III PAC'
      );
      setSelectedCourseId('');
      setNewGrade('82');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo agregar la nota parcial.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCommitInlineGrade = async (course: CourseRecord) => {
    const raw = draftGrades[course.id];
    if (raw === undefined) return;
    const numGrade = Math.round(Number(raw));
    if (Number.isNaN(numGrade) || numGrade < 1 || numGrade > 100) {
      setDraftGrades((prev) => {
        const next = { ...prev };
        delete next[course.id];
        return next;
      });
      return;
    }
    if (numGrade === course.grade) return;

    setBusyId(course.id);
    setError(null);
    try {
      await onUpdateCourseGrade(
        course.id,
        false,
        numGrade,
        course.approvedPeriod || effectivePeriod || '2026 - III PAC'
      );
      setDraftGrades((prev) => {
        const next = { ...prev };
        delete next[course.id];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar la nota.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveFromPeriod = async (course: CourseRecord) => {
    setBusyId(course.id);
    setError(null);
    try {
      await onUpdateCourseGrade(course.id, false, 0, '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo quitar la clase.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePromote = async () => {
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
    <section
      aria-label="Cálculo anticipado de índice del período en curso"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-indigo-600" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">
              Cálculo Anticipado del Período en Curso
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Lee tus notas parciales o de Campus Virtual antes de que Sistema de Registro cierre el período y calcula al instante tu índice del período y tu índice general proyectado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigateToInProgress && (
            <button
              type="button"
              onClick={onNavigateToInProgress}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Ver Clases en Curso</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Leer Notas de Campus Virtual
          </button>
          {projected.inProgressCourses.length > 0 && (
            <button
              type="button"
              disabled={promoting || projected.passingCount === 0}
              onClick={() => void handlePromote()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {promoting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Cerrar Período (Pasar ≥65% a Oficial)
            </button>
          )}
        </div>
      </div>

      {/* Live Projected Indices Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70">
          <p className="text-xs font-medium text-slate-500">
            Índice Anticipado · {projected.activePeriodLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-indigo-700">
            {projected.inProgressUv > 0 ? `${projected.currentPeriodIndex.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {projected.inProgressCourses.length > 0
              ? `${projected.inProgressCourses.length} clases · ${projected.inProgressUv} UV en curso`
              : 'Agrega notas actuales abajo o impórtalas'}
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70">
          <p className="text-xs font-medium text-slate-500">
            Índice General Proyectado (con este PAC)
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
                {deltaFormatted} vs. oficial
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {projected.officialGeneralIndex > 0
              ? `Índice oficial actual: ${projected.officialGeneralIndex.toFixed(2)}%`
              : 'Incluye las clases registradas en este período'}
          </p>
        </div>

        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70">
          <p className="text-xs font-medium text-slate-500">
            Estado de Clases en Curso
          </p>
          <div className="mt-2 flex items-baseline gap-5 font-mono tabular-nums">
            <div>
              <span className="text-2xl font-bold text-emerald-700">
                {projected.passingCount}
              </span>
              <span className="text-xs font-sans text-slate-500 ml-1.5">≥ 65% aprobando</span>
            </div>
            <div>
              <span className="text-2xl font-bold text-rose-700">
                {projected.atRiskCount}
              </span>
              <span className="text-xs font-sans text-slate-500 ml-1.5">&lt; 65% en riesgo</span>
            </div>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Las notas parciales no alteran tu historial oficial hasta cerrar período.
          </p>
        </div>
      </div>

      {/* In-Progress Course List with Inline Grade Editing */}
      {projected.inProgressCourses.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 px-3">Código</th>
                <th className="py-2.5 px-3">Asignatura en Curso</th>
                <th className="py-2.5 px-3 text-right">UV</th>
                <th className="py-2.5 px-3">Período</th>
                <th className="py-2.5 px-3 text-right">Nota Actual (%)</th>
                <th className="py-2.5 px-3 text-right">Aporte UV×Nota</th>
                <th className="py-2.5 px-3 text-right">Quitar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {projected.inProgressCourses.map((course) => {
                const draft = draftGrades[course.id];
                const displayValue = draft !== undefined ? draft : String(course.grade);
                const numericDisplay = Number(displayValue) || 0;
                const isPassing = numericDisplay >= 65;

                return (
                  <tr key={course.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {course.code}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">{course.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {course.uv}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                      {course.approvedPeriod || effectivePeriod}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={100}
                          aria-label={`Nota actual de ${course.code}`}
                          value={displayValue}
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
                            isPassing
                              ? 'border-emerald-300 text-emerald-700 bg-emerald-50/40'
                              : 'border-rose-300 text-rose-700 bg-rose-50/40'
                          }`}
                        />
                        {draft !== undefined && Number(draft) !== course.grade && (
                          <button
                            type="button"
                            disabled={busyId === course.id}
                            onClick={() => void handleCommitInlineGrade(course)}
                            className="px-2 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded"
                          >
                            OK
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {course.uv * numericDisplay}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        disabled={busyId === course.id}
                        onClick={() => void handleRemoveFromPeriod(course)}
                        aria-label={`Quitar ${course.code} del período en curso`}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        {busyId === course.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Quick Add Pending Course into Current Period Calculation */}
      {availableToAdd.length > 0 && (
        <form
          onSubmit={(e) => void handleAddInProgress(e)}
          className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[220px]">
            <label
              htmlFor="inprogress-course-select"
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Agregar clase que estás cursando al cálculo del período
            </label>
            <select
              id="inprogress-course-select"
              value={selectedCourseId || availableToAdd[0]?.id || ''}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {availableToAdd.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name} ({c.uv} UV)
                </option>
              ))}
            </select>
          </div>

          <div className="w-28">
            <label
              htmlFor="inprogress-grade-input"
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Nota parcial (%)
            </label>
            <input
              id="inprogress-grade-input"
              type="number"
              min={1}
              max={100}
              value={newGrade}
              onChange={(e) => setNewGrade(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              required
            />
          </div>

          <div className="w-36">
            <label
              htmlFor="inprogress-period-input"
              className="block text-[11px] font-semibold text-slate-600 mb-1"
            >
              Período (PAC)
            </label>
            <input
              id="inprogress-period-input"
              type="text"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="2026 - III PAC"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={busyId !== null}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            {busyId !== null ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            Sumar al Índice
          </button>
        </form>
      )}

      {error && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </section>
  );
}
