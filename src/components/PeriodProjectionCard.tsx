import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { computeProjectedPeriodStats, type CourseRecord } from '../types/academic';

interface PeriodProjectionCardProps {
  courses: CourseRecord[];
  onPromoteInProgress: (inProgressCourses: CourseRecord[]) => Promise<void>;
  onOpenCampusImport: () => void;
  onOpenUnahLink?: () => void;
  onNavigateToInProgress?: () => void;
}

export function PeriodProjectionCard({
  courses,
  onPromoteInProgress,
  onOpenCampusImport,
  onOpenUnahLink,
  onNavigateToInProgress,
}: PeriodProjectionCardProps) {
  const projected = useMemo(() => computeProjectedPeriodStats(courses), [courses]);
  const [promoting, setPromoting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      aria-label="Cálculo automático del período en curso desde Campus Virtual"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Clases en Curso · Puntajes de Campus Virtual UNAH
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            Las notas reflejan automáticamente la información oficial del Campus Virtual UNAH o tu vinculación estudiantil. Por integridad académica no se editan puntajes manualmente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigateToInProgress && (
            <button
              type="button"
              onClick={onNavigateToInProgress}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 hover:bg-sky-100 dark:hover:bg-sky-900/50 rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Ver Clases en Curso</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenUnahLink && (
            <button
              type="button"
              onClick={onOpenUnahLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              Sincronizar UNAH
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Leer Campus Virtual
          </button>
          {projected.inProgressCourses.length > 0 && (
            <button
              type="button"
              disabled={promoting || projected.passingCount === 0}
              onClick={() => void handlePromote()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {promoting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Cerrar Período (≥65%)
            </button>
          )}
        </div>
      </div>

      {/* Live Projected Indices Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-50/70 dark:bg-slate-800/50">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Promedio Campus · {projected.activePeriodLabel}
          </p>
          <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
            {projected.inProgressUv > 0 ? `${projected.currentPeriodIndex.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {projected.inProgressCourses.length > 0
              ? `${projected.inProgressCourses.length} clases activas · ${projected.enrolledUv} UV matriculadas`
              : 'Sincroniza Campus Virtual o tu QR para consultar'}
          </p>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-50/70 dark:bg-slate-800/50">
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
                {deltaFormatted} vs. oficial
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {projected.officialGeneralIndex > 0
              ? `Índice oficial actual: ${projected.officialGeneralIndex.toFixed(2)}%`
              : 'Basado únicamente en puntajes oficiales'}
          </p>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-50/70 dark:bg-slate-800/50">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Estado en Campus Virtual
          </p>
          <div className="mt-2 flex items-baseline gap-5 font-mono tabular-nums">
            <div>
              <span className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {projected.passingCount}
              </span>
              <span className="text-xs font-sans text-slate-500 dark:text-slate-400 ml-1.5">≥ 65%</span>
            </div>
            <div>
              <span className="text-2xl font-bold text-rose-700 dark:text-rose-400">
                {projected.atRiskCount}
              </span>
              <span className="text-xs font-sans text-slate-500 dark:text-slate-400 ml-1.5">&lt; 65%</span>
            </div>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Lectura oficial de solo consulta</span>
          </p>
        </div>
      </div>

      {/* Read-only In-Progress Scores Table */}
      {projected.inProgressCourses.length > 0 && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-2.5 px-3">Código</th>
                <th className="py-2.5 px-3">Clase en Curso</th>
                <th className="py-2.5 px-3 text-right">UV</th>
                <th className="py-2.5 px-3">Período</th>
                <th className="py-2.5 px-3 text-right">Puntaje Campus (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {projected.inProgressCourses.map((course) => (
                <tr key={course.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {course.code}
                  </td>
                  <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">{course.name}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {course.uv}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {course.approvedPeriod || projected.activePeriodLabel}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                    {course.grade > 0 ? (
                      <span
                        className={
                          course.grade >= 65
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {course.grade}%
                      </span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500 font-normal">
                        Sin puntaje aún
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {error && (
        <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </section>
  );
}
