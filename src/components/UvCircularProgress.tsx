import type { CourseRecord } from '../types/academic';
import { useInViewScroll, useScrollAnimatedNumber } from '../hooks/useInViewScroll';

interface UvCircularProgressProps {
  approvedUv: number;
  totalUv: number;
  courses: CourseRecord[];
  careerName?: string;
}

export function UvCircularProgress({
  approvedUv,
  totalUv,
  courses,
  careerName,
}: UvCircularProgressProps) {
  const safeTotal = Math.max(0, totalUv);
  const safeApproved = Math.min(safeTotal, Math.max(0, approvedUv));
  const remainingUv = Math.max(0, safeTotal - safeApproved);
  const percent = safeTotal > 0 ? (safeApproved / safeTotal) * 100 : 0;

  const size = 148;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetDashoffset = circumference - (Math.min(100, percent) / 100) * circumference;

  const { ref: sectionRef, inView, prefersReducedMotion } = useInViewScroll<HTMLElement>({
    threshold: 0.2,
    replayOnReenter: true,
  });

  const strokeDashoffset = inView || prefersReducedMotion ? targetDashoffset : circumference;

  const approvedCourses = courses.filter((c) => c.approved && c.grade >= 65);
  const easyUvApproved = approvedCourses
    .filter((c) => c.difficulty === 'facil')
    .reduce((sum, c) => sum + c.uv, 0);
  const mediumUvApproved = approvedCourses
    .filter((c) => c.difficulty === 'media')
    .reduce((sum, c) => sum + c.uv, 0);
  const hardUvApproved = approvedCourses
    .filter((c) => c.difficulty === 'dificil')
    .reduce((sum, c) => sum + c.uv, 0);

  const animatedPercent = useScrollAnimatedNumber(percent, inView, 900, prefersReducedMotion);
  const animatedApproved = Math.round(
    useScrollAnimatedNumber(safeApproved, inView, 900, prefersReducedMotion)
  );
  const animatedRemaining = Math.round(
    useScrollAnimatedNumber(remainingUv, inView, 900, prefersReducedMotion)
  );
  const animatedEasyUv = Math.round(
    useScrollAnimatedNumber(easyUvApproved, inView, 850, prefersReducedMotion)
  );
  const animatedMediumUv = Math.round(
    useScrollAnimatedNumber(mediumUvApproved, inView, 900, prefersReducedMotion)
  );
  const animatedHardUv = Math.round(
    useScrollAnimatedNumber(hardUvApproved, inView, 950, prefersReducedMotion)
  );

  return (
    <section
      ref={sectionRef}
      aria-label="Progreso circular de Unidades Valorativas"
      className="dash-enter dash-delay-3 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6"
    >
      <div className="flex flex-col md:flex-row md:items-center gap-8">
        <div className="flex items-center gap-6 shrink-0">
          <div
            className="relative inline-flex items-center justify-center"
            role="progressbar"
            aria-valuenow={safeApproved}
            aria-valuemin={0}
            aria-valuemax={safeTotal}
            aria-label={`${safeApproved} de ${safeTotal} Unidades Valorativas aprobadas (${percent.toFixed(1)}%)`}
          >
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              className="-rotate-90"
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                strokeWidth={strokeWidth}
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-1000 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 leading-none">
                {animatedPercent.toFixed(1)}%
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1.5 font-mono tabular-nums">
                {animatedApproved} / {safeTotal} UV
              </span>
            </div>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Progreso de Unidades Valorativas (UV)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {careerName || 'Pensum UNAH'} · Avance acumulado respecto al total de créditos registrados
              </p>
            </div>
            <span className="text-xs font-semibold font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {animatedRemaining} UV restantes
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">UV Aprobadas</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {animatedApproved}
                <span className="text-xs font-normal text-slate-400 dark:text-slate-500"> / {safeTotal}</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">UV en Fáciles</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {animatedEasyUv}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">UV en Medias</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {animatedMediumUv}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-rose-700 dark:text-rose-400">UV en Difíciles</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {animatedHardUv}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
