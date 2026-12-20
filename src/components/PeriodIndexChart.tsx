import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  extractYearAndPac,
  isCourseInProgress,
  type CourseRecord,
  type HistoricalCourseAttempt,
} from '../types/academic';
import {
  buildUnahEvaluatedHistory,
  calculateUnahPeriodIndices,
  calculateUnahWeightedIndex,
  roundUnahIndex,
} from '../utils/unahIndexFormula';
import { useInViewScroll, useScrollAnimatedNumber } from '../hooks/useInViewScroll';

interface PeriodIndexChartProps {
  courses: CourseRecord[];
  failedAttempts?: HistoricalCourseAttempt[];
  overallAverage: number;
  isDark?: boolean;
  onNavigateToGrades: () => void;
}

interface PeriodMetricPoint {
  period: string;
  periodIndex: number;
  cumulativeIndex: number;
  weightedPoints: number;
  uv: number;
  courseCount: number;
  isProjected?: boolean;
  isEmptySlot?: boolean;
}

interface ArchivedYearRow {
  year: string;
  pac1: number;
  pac2: number;
  pac3: number;
  annualIndex: number;
  pac1Weighted: number;
  pac2Weighted: number;
  pac3Weighted: number;
  pac1Uv: number;
  pac2Uv: number;
  pac3Uv: number;
  totalUv: number;
  totalCourses: number;
}

type ChartMode = 'full_year' | 'yearly_archive' | 'periods';

export function PeriodIndexChart({
  courses,
  failedAttempts = [],
  overallAverage,
  isDark = false,
  onNavigateToGrades,
}: PeriodIndexChartProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('full_year');
  const {
    ref: chartSectionRef,
    inView: chartInView,
    animationKey: chartAnimKey,
    prefersReducedMotion,
  } = useInViewScroll<HTMLElement>({ threshold: 0.18, replayOnReenter: true });
  const animatedOverallAverage = useScrollAnimatedNumber(
    overallAverage,
    chartInView,
    820,
    prefersReducedMotion
  );

  const { data, hasProjected, years, yearlyArchiveData } = useMemo(() => {
    const evaluatedHistory = buildUnahEvaluatedHistory(courses, failedAttempts);
    const inProgress = courses.filter((c) => isCourseInProgress(c) && c.grade > 0);

    if (evaluatedHistory.length === 0 && inProgress.length === 0) {
      return {
        data: [] as PeriodMetricPoint[],
        hasProjected: false,
        years: [] as number[],
        yearlyArchiveData: [] as ArchivedYearRow[],
      };
    }

    const periodSummaries = calculateUnahPeriodIndices(courses, failedAttempts);
    const lastSummary = periodSummaries[periodSummaries.length - 1];
    const runningWeightedSum = lastSummary ? lastSummary.cumulativeWeightedPoints : 0;
    const runningUv = lastSummary ? lastSummary.cumulativeUv : 0;

    const points: PeriodMetricPoint[] = periodSummaries.map((ps) => ({
      period: ps.period,
      periodIndex: ps.periodIndex,
      cumulativeIndex: ps.cumulativeGlobalIndex,
      weightedPoints: ps.periodWeightedPoints,
      uv: ps.periodUv,
      courseCount: ps.courseCount,
      isProjected: false,
    }));

    if (inProgress.length > 0) {
      const projStats = calculateUnahWeightedIndex(
        inProgress.map((c) => ({ grade: c.grade, uv: c.uv }))
      );
      const activeLabel =
        inProgress.find((c) => c.approvedPeriod.trim())?.approvedPeriod.trim() || 'Actual';
      const nextSum = runningWeightedSum + projStats.weightedPoints;
      const nextUv = runningUv + projStats.totalUv;

      points.push({
        period: `${activeLabel} (Campus)`,
        periodIndex: projStats.index,
        cumulativeIndex: nextUv > 0 ? roundUnahIndex(nextSum / nextUv) : 0,
        weightedPoints: projStats.weightedPoints,
        uv: projStats.totalUv,
        courseCount: projStats.courseCount,
        isProjected: true,
      });
    }

    // Build complete 3-PAC annual archive records across years using exact UNAH formula
    const yearMap = new Map<
      number,
      Record<
        1 | 2 | 3,
        { weighted: number; uv: number; courses: number; isProjected: boolean }
      >
    >();

    const ensureYearEntry = (y: number) => {
      if (!yearMap.has(y)) {
        yearMap.set(y, {
          1: { weighted: 0, uv: 0, courses: 0, isProjected: false },
          2: { weighted: 0, uv: 0, courses: 0, isProjected: false },
          3: { weighted: 0, uv: 0, courses: 0, isProjected: false },
        });
      }
      return yearMap.get(y)!;
    };

    const currentFallbackYear = new Date().getFullYear();

    for (const item of evaluatedHistory) {
      const { year, pac } = extractYearAndPac(item.period);
      if (year && pac) {
        const entry = ensureYearEntry(year);
        entry[pac].weighted += item.grade * item.uv;
        entry[pac].uv += item.uv;
        entry[pac].courses += 1;
      }
    }

    for (const c of inProgress) {
      const { year, pac } = extractYearAndPac(c.approvedPeriod || '');
      const resolvedYear = year ?? currentFallbackYear;
      const resolvedPac = pac ?? 3;
      const entry = ensureYearEntry(resolvedYear);
      entry[resolvedPac].weighted += c.grade * c.uv;
      entry[resolvedPac].uv += c.uv;
      entry[resolvedPac].courses += 1;
      entry[resolvedPac].isProjected = true;
    }

    const sortedYears = Array.from(yearMap.keys()).sort((a, b) => a - b);
    const archivedRows: ArchivedYearRow[] = sortedYears.map((y) => {
      const pacData = yearMap.get(y)!;
      const p1 = pacData[1].uv > 0 ? roundUnahIndex(pacData[1].weighted / pacData[1].uv) : 0;
      const p2 = pacData[2].uv > 0 ? roundUnahIndex(pacData[2].weighted / pacData[2].uv) : 0;
      const p3 = pacData[3].uv > 0 ? roundUnahIndex(pacData[3].weighted / pacData[3].uv) : 0;
      const totalUv = pacData[1].uv + pacData[2].uv + pacData[3].uv;
      const totalWeighted = pacData[1].weighted + pacData[2].weighted + pacData[3].weighted;
      return {
        year: String(y),
        pac1: p1,
        pac2: p2,
        pac3: p3,
        annualIndex: totalUv > 0 ? roundUnahIndex(totalWeighted / totalUv) : 0,
        pac1Weighted: pacData[1].weighted,
        pac2Weighted: pacData[2].weighted,
        pac3Weighted: pacData[3].weighted,
        pac1Uv: pacData[1].uv,
        pac2Uv: pacData[2].uv,
        pac3Uv: pacData[3].uv,
        totalUv,
        totalCourses: pacData[1].courses + pacData[2].courses + pacData[3].courses,
      };
    });

    return {
      data: points,
      hasProjected: inProgress.length > 0,
      years: sortedYears,
      yearlyArchiveData: archivedRows,
    };
  }, [courses, failedAttempts]);

  const [selectedYear, setSelectedYear] = useState<number>(() =>
    years.length > 0 ? years[years.length - 1] : new Date().getFullYear()
  );

  useEffect(() => {
    if (years.length > 0 && !years.includes(selectedYear)) {
      setSelectedYear(years[years.length - 1]);
    }
  }, [years, selectedYear]);

  const fullYearThreePeriodsData: PeriodMetricPoint[] = useMemo(() => {
    const row = yearlyArchiveData.find((r) => Number(r.year) === selectedYear);
    if (!row) {
      return [
        { period: `${selectedYear} - I PAC`, periodIndex: 0, cumulativeIndex: 0, weightedPoints: 0, uv: 0, courseCount: 0, isEmptySlot: true },
        { period: `${selectedYear} - II PAC`, periodIndex: 0, cumulativeIndex: 0, weightedPoints: 0, uv: 0, courseCount: 0, isEmptySlot: true },
        { period: `${selectedYear} - III PAC`, periodIndex: 0, cumulativeIndex: 0, weightedPoints: 0, uv: 0, courseCount: 0, isEmptySlot: true },
      ];
    }

    const activeClasses = courses.filter((c) => isCourseInProgress(c) && c.grade > 0);
    const evaluatedHistory = buildUnahEvaluatedHistory(courses, failedAttempts);
    const hasProjectedInPac = (pacNum: 1 | 2 | 3) =>
      activeClasses.some((c) => {
        const parsed = extractYearAndPac(c.approvedPeriod || '');
        return (parsed.year ?? selectedYear) === selectedYear && (parsed.pac ?? 3) === pacNum;
      });

    const countInPac = (pacNum: 1 | 2 | 3) => {
      const histCount = evaluatedHistory.filter((item) => {
        const parsed = extractYearAndPac(item.period);
        return parsed.year === selectedYear && parsed.pac === pacNum;
      }).length;
      const inProgCount = activeClasses.filter((c) => {
        const parsed = extractYearAndPac(c.approvedPeriod || '');
        return (parsed.year ?? selectedYear) === selectedYear && (parsed.pac ?? 3) === pacNum;
      }).length;
      return histCount + inProgCount;
    };

    return [
      {
        period: `${selectedYear} - I PAC`,
        periodIndex: row.pac1,
        cumulativeIndex: row.annualIndex,
        weightedPoints: row.pac1Weighted,
        uv: row.pac1Uv,
        courseCount: countInPac(1),
        isProjected: hasProjectedInPac(1),
        isEmptySlot: row.pac1Uv === 0,
      },
      {
        period: `${selectedYear} - II PAC`,
        periodIndex: row.pac2,
        cumulativeIndex: row.annualIndex,
        weightedPoints: row.pac2Weighted,
        uv: row.pac2Uv,
        courseCount: countInPac(2),
        isProjected: hasProjectedInPac(2),
        isEmptySlot: row.pac2Uv === 0,
      },
      {
        period: `${selectedYear} - III PAC`,
        periodIndex: row.pac3,
        cumulativeIndex: row.annualIndex,
        weightedPoints: row.pac3Weighted,
        uv: row.pac3Uv,
        courseCount: countInPac(3),
        isProjected: hasProjectedInPac(3),
        isEmptySlot: row.pac3Uv === 0,
      },
    ];
  }, [yearlyArchiveData, selectedYear, courses, failedAttempts]);

  const officialPoints = data.filter((p) => !p.isProjected);
  const latest = officialPoints.length > 0 ? officialPoints[officialPoints.length - 1] : null;
  const previous = officialPoints.length > 1 ? officialPoints[officialPoints.length - 2] : null;
  const delta =
    latest && previous
      ? Math.round((latest.periodIndex - previous.periodIndex) * 100) / 100
      : null;

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const axisColor = isDark ? '#334155' : '#cbd5e1';
  const barDefaultColor = isDark ? '#38bdf8' : '#0f172a';
  const cursorFill = isDark ? 'rgba(30, 41, 59, 0.5)' : '#f8fafc';

  const animatedYearlyArchiveData = useMemo(
    () =>
      chartInView || prefersReducedMotion
        ? yearlyArchiveData
        : yearlyArchiveData.map((row) => ({
            ...row,
            pac1: 0,
            pac2: 0,
            pac3: 0,
            annualIndex: 0,
          })),
    [yearlyArchiveData, chartInView, prefersReducedMotion]
  );

  return (
    <section
      ref={chartSectionRef}
      aria-label="Historial de índices académicos por año completo y períodos PAC"
      className="dash-enter dash-delay-4 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Índices por Período y Evolución Global UNAH (3 PAC)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Calculado con fórmula oficial UNAH: Σ(Nota × UV) ÷ ΣUV por período académico y acumulado global (mínimo: 65%)
          </p>
        </div>

        {data.length > 0 && (
          <div className="flex items-center gap-4 text-xs tabular-nums">
            <span className="text-slate-500 dark:text-slate-400">
              Índice Global UNAH:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {overallAverage > 0 ? `${animatedOverallAverage.toFixed(2)}%` : '—'}
              </strong>
            </span>
            {delta !== null && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span
                  className={`font-mono font-semibold ${
                    delta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {delta >= 0 ? `+${delta.toFixed(2)}%` : `${delta.toFixed(2)}%`} vs. PAC anterior
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {data.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg space-y-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Aún no hay períodos con notas sincronizadas
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Sincroniza tu cuenta UNAH o importa tu historial oficial de Registro / Campus Virtual para visualizar tus 3 períodos por año y comparar años archivados.
          </p>
          <button
            type="button"
            onClick={onNavigateToGrades}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
          >
            Ver Clases Aprobadas
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* View Tabs & Year Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setChartMode('full_year')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  chartMode === 'full_year'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Año Completo (3 PAC)
              </button>
              <button
                type="button"
                onClick={() => setChartMode('yearly_archive')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  chartMode === 'yearly_archive'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Archivo Comparativo ({yearlyArchiveData.length}{' '}
                {yearlyArchiveData.length === 1 ? 'año' : 'años'})
              </button>
              <button
                type="button"
                onClick={() => setChartMode('periods')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  chartMode === 'periods'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Historial Corrido ({data.length})
              </button>
            </div>

            {chartMode === 'full_year' && years.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                  Año archivado:
                </span>
                {years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setSelectedYear(y)}
                    className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-colors ${
                      selectedYear === y
                        ? 'bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-500'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {y}
                  </button>
                ))}
              </div>
            )}
          </div>

          {chartMode === 'yearly_archive' ? (
            <div className="space-y-4">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    key={`archive-${chartAnimKey}`}
                    data={animatedYearlyArchiveData}
                    margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                    barCategoryGap="20%"
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="year"
                      tick={{ fill: tickColor, fontSize: 12 }}
                      axisLine={{ stroke: axisColor }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 25, 50, 65, 80, 100]}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <ReferenceLine
                      y={65}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Mín. 65%',
                        position: 'insideTopRight',
                        fill: isDark ? '#fbbf24' : '#b45309',
                        fontSize: 11,
                      }}
                    />
                    <Tooltip
                      cursor={{ fill: cursorFill }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as ArchivedYearRow;
                        return (
                          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
                            <p className="font-bold text-slate-900 dark:text-slate-100">
                              Año Académico {row.year}
                            </p>
                            <p className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                              I PAC: <strong>{row.pac1Uv > 0 ? `${row.pac1.toFixed(2)}% (${row.pac1Uv} UV)` : 'Sin cursar'}</strong>
                            </p>
                            <p className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                              II PAC: <strong>{row.pac2Uv > 0 ? `${row.pac2.toFixed(2)}% (${row.pac2Uv} UV)` : 'Sin cursar'}</strong>
                            </p>
                            <p className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                              III PAC: <strong>{row.pac3Uv > 0 ? `${row.pac3.toFixed(2)}% (${row.pac3Uv} UV)` : 'Sin cursar'}</strong>
                            </p>
                            <p className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                              Índice Anual: <strong>{row.annualIndex.toFixed(2)}%</strong> ({row.totalCourses} clases · {row.totalUv} UV)
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="pac1" name="I PAC" fill="#0ea5e9" radius={[5, 5, 0, 0]} maxBarSize={32} isAnimationActive={!prefersReducedMotion} animationBegin={0} animationDuration={850} animationEasing="ease-out" />
                    <Bar dataKey="pac2" name="II PAC" fill="#6366f1" radius={[5, 5, 0, 0]} maxBarSize={32} isAnimationActive={!prefersReducedMotion} animationBegin={110} animationDuration={850} animationEasing="ease-out" />
                    <Bar dataKey="pac3" name="III PAC" fill="#f59e0b" radius={[5, 5, 0, 0]} maxBarSize={32} isAnimationActive={!prefersReducedMotion} animationBegin={220} animationDuration={850} animationEasing="ease-out" />
                    <Bar dataKey="annualIndex" name="Índice Anual" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={32} isAnimationActive={!prefersReducedMotion} animationBegin={330} animationDuration={850} animationEasing="ease-out" />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Annual Archive Cards for Quick Comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                {yearlyArchiveData.map((row, idx) => (
                  <button
                    key={row.year}
                    type="button"
                    onClick={() => {
                      setSelectedYear(Number(row.year));
                      setChartMode('full_year');
                    }}
                    style={
                      prefersReducedMotion
                        ? undefined
                        : { transitionDelay: `${Math.min(idx, 5) * 65}ms` }
                    }
                    className={`dash-card-hover text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-300 dark:hover:border-sky-700 p-3.5 active:scale-[0.985] space-y-2 cursor-pointer transition-all duration-500 ease-out ${
                      chartInView || prefersReducedMotion
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 translate-y-3'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                        Año {row.year}
                      </span>
                      <span className="font-mono font-bold text-xs text-emerald-700 dark:text-emerald-400">
                        Anual: {row.annualIndex.toFixed(2)}%
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono tabular-nums">
                      <div className="rounded bg-white dark:bg-slate-900 px-2 py-1 border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-400 block text-[10px]">I PAC</span>
                        <strong className="text-sky-700 dark:text-sky-400">
                          {row.pac1Uv > 0 ? `${row.pac1.toFixed(2)}%` : '—'}
                        </strong>
                      </div>
                      <div className="rounded bg-white dark:bg-slate-900 px-2 py-1 border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-400 block text-[10px]">II PAC</span>
                        <strong className="text-indigo-700 dark:text-indigo-400">
                          {row.pac2Uv > 0 ? `${row.pac2.toFixed(2)}%` : '—'}
                        </strong>
                      </div>
                      <div className="rounded bg-white dark:bg-slate-900 px-2 py-1 border border-slate-200 dark:border-slate-700">
                        <span className="text-slate-400 block text-[10px]">III PAC</span>
                        <strong className="text-amber-700 dark:text-amber-400">
                          {row.pac3Uv > 0 ? `${row.pac3.toFixed(2)}%` : '—'}
                        </strong>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            (() => {
              const activePoints =
                chartMode === 'full_year' ? fullYearThreePeriodsData : data;
              const animatedPoints =
                chartInView || prefersReducedMotion
                  ? activePoints
                  : activePoints.map((pt) => ({ ...pt, periodIndex: 0 }));
              return (
                <>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        key={`${chartMode}-${selectedYear}-${chartAnimKey}`}
                        data={animatedPoints}
                        margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                        barCategoryGap="24%"
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                        <XAxis
                          dataKey="period"
                          tick={{ fill: tickColor, fontSize: 12 }}
                          axisLine={{ stroke: axisColor }}
                          tickLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          ticks={[0, 25, 50, 65, 80, 100]}
                          tick={{ fill: tickColor, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `${v}%`}
                        />
                        <ReferenceLine
                          y={65}
                          stroke="#d97706"
                          strokeDasharray="4 4"
                          label={{
                            value: 'Mín. 65%',
                            position: 'insideTopRight',
                            fill: isDark ? '#fbbf24' : '#b45309',
                            fontSize: 11,
                          }}
                        />
                        <Tooltip
                          cursor={{ fill: cursorFill }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const item = payload[0].payload as PeriodMetricPoint;
                            return (
                              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1">
                                <p className="font-bold text-slate-900 dark:text-slate-100">
                                  {item.period}
                                </p>
                                {item.isEmptySlot ? (
                                  <p className="text-slate-500 dark:text-slate-400">
                                    Sin asignaturas con puntaje registrado en este PAC.
                                  </p>
                                ) : (
                                  <>
                                    <p className="text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                                      {item.isProjected ? 'Índice Período (Campus):' : 'Índice del Período:'}{' '}
                                      <strong className="text-slate-900 dark:text-white">
                                        {item.periodIndex.toFixed(2)}%
                                      </strong>
                                    </p>
                                    <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                      {chartMode === 'full_year'
                                        ? 'Índice anual:'
                                        : item.isProjected
                                          ? 'Índice Global proyectado:'
                                          : 'Índice Global acumulado:'}{' '}
                                      {item.cumulativeIndex.toFixed(2)}%
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-0.5 border-t border-slate-100 dark:border-slate-800">
                                      Σ(Nota×UV) ÷ ΣUV = {item.weightedPoints.toLocaleString('es-HN')} ÷ {item.uv} UV ({item.courseCount} {item.courseCount === 1 ? 'clase' : 'clases'})
                                    </p>
                                  </>
                                )}
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="periodIndex"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={64}
                          isAnimationActive={!prefersReducedMotion}
                          animationDuration={850}
                          animationEasing="ease-out"
                        >
                          {activePoints.map((entry, idx) => {
                            const lastOfficialIdx = hasProjected
                              ? activePoints.length - 2
                              : activePoints.length - 1;
                            const fill = entry.isEmptySlot
                              ? isDark
                                ? '#1e293b'
                                : '#cbd5e1'
                              : entry.isProjected
                                ? '#6366f1'
                                : chartMode === 'full_year'
                                  ? idx === 0
                                    ? '#0ea5e9'
                                    : idx === 1
                                      ? '#6366f1'
                                      : '#f59e0b'
                                  : idx === lastOfficialIdx
                                    ? '#f59e0b'
                                    : barDefaultColor;
                            return <Cell key={entry.period} fill={fill} />;
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-4">
                      {chartMode === 'full_year' ? (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" aria-hidden="true" />
                            I PAC
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" aria-hidden="true" />
                            II PAC
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" aria-hidden="true" />
                            III PAC
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-xs inline-block"
                              style={{ backgroundColor: barDefaultColor }}
                              aria-hidden="true"
                            />
                            Períodos anteriores
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" aria-hidden="true" />
                            Último período oficial
                          </span>
                          {hasProjected && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" aria-hidden="true" />
                              Campus Virtual (en curso)
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    <span className="font-mono tabular-nums">
                      {yearlyArchiveData.length} {yearlyArchiveData.length === 1 ? 'año archivado' : 'años archivados'} ·{' '}
                      {officialPoints.length} {officialPoints.length === 1 ? 'período oficial' : 'períodos oficiales'}
                    </span>
                  </div>
                </>
              );
            })()
          )}
        </div>
      )}
    </section>
  );
}
