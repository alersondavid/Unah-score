import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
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
  gradedCount?: number;
  enrolledCount?: number;
  enrolledUv?: number;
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
  pac1Projected: boolean;
  pac2Projected: boolean;
  pac3Projected: boolean;
  pac1EnrolledCount: number;
  pac2EnrolledCount: number;
  pac3EnrolledCount: number;
  pac1GradedCount: number;
  pac2GradedCount: number;
  pac3GradedCount: number;
  pac1EnrolledUv: number;
  pac2EnrolledUv: number;
  pac3EnrolledUv: number;
  totalUv: number;
  totalCourses: number;
}

type ChartMode = 'full_year' | 'yearly_archive' | 'periods';

const APPROVED_BLUE_LIGHT = '#2563eb';
const APPROVED_BLUE_DARK = '#3b82f6';
const IN_PROGRESS_AMBER = '#f59e0b';

interface InsideBarLabelRenderProps {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  value?: number | string | boolean | null | ReadonlyArray<number | string>;
  index?: number;
}

function getContrastingTextColor(fillHex: string): string {
  const normalized = fillHex.toLowerCase();
  if (normalized === '#f59e0b' || normalized === '#38bdf8') {
    return '#0f172a';
  }
  return '#ffffff';
}

function getActivePeriodBarColor(periodIndex: number, isDark: boolean): string {
  if (periodIndex >= 65) {
    return isDark ? APPROVED_BLUE_DARK : APPROVED_BLUE_LIGHT;
  }
  return IN_PROGRESS_AMBER;
}

function renderInsideBarAverageLabel(
  props: InsideBarLabelRenderProps,
  options: {
    isDark: boolean;
    getTextColor: (index: number) => string;
  }
) {
  const rawX = Number(props.x);
  const rawY = Number(props.y);
  const rawWidth = Number(props.width);
  const rawHeight = Number(props.height);
  const rawValue = Array.isArray(props.value) ? Number(props.value[0]) : Number(props.value);
  const idx = typeof props.index === 'number' ? props.index : 0;

  if (
    !Number.isFinite(rawX) ||
    !Number.isFinite(rawY) ||
    !Number.isFinite(rawWidth) ||
    !Number.isFinite(rawHeight) ||
    !Number.isFinite(rawValue) ||
    rawValue <= 0
  ) {
    return null;
  }

  const cx = rawX + rawWidth / 2;
  const cy = rawY + rawHeight / 2;
  const insideColor = options.getTextColor(idx);
  const outsideColor = options.isDark ? '#e2e8f0' : '#0f172a';
  const fontFamily = '"Public Sans", ui-sans-serif, system-ui, sans-serif';

  // Wide bars (e.g. Año Completo 3 PAC): large horizontal average centered inside
  if (rawWidth >= 88) {
    const label = `${rawValue.toFixed(2)}%`;
    const fontSize = rawWidth >= 104 ? 22 : 18;
    if (rawHeight >= 38) {
      return (
        <text
          x={cx}
          y={cy}
          fill={insideColor}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontWeight={800}
          letterSpacing="-0.02em"
          fontFamily={fontFamily}
          style={{ pointerEvents: 'none' }}
        >
          {label}
        </text>
      );
    }
    return (
      <text
        x={cx}
        y={rawY - 10}
        fill={outsideColor}
        textAnchor="middle"
        dominantBaseline="auto"
        fontSize={13}
        fontWeight={800}
        fontFamily={fontFamily}
        style={{ pointerEvents: 'none' }}
      >
        {label}
      </text>
    );
  }

  // Medium bars (e.g. Historial Corrido with moderate periods): bold horizontal centered
  if (rawWidth >= 62) {
    const label = `${rawValue.toFixed(2)}%`;
    const fontSize = rawWidth >= 74 ? 16 : 14;
    if (rawHeight >= 32) {
      return (
        <text
          x={cx}
          y={cy}
          fill={insideColor}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontWeight={800}
          letterSpacing="-0.02em"
          fontFamily={fontFamily}
          style={{ pointerEvents: 'none' }}
        >
          {label}
        </text>
      );
    }
    return (
      <text
        x={cx}
        y={rawY - 9}
        fill={outsideColor}
        textAnchor="middle"
        dominantBaseline="auto"
        fontSize={12}
        fontWeight={800}
        fontFamily={fontFamily}
        style={{ pointerEvents: 'none' }}
      >
        {label}
      </text>
    );
  }

  // Narrower bars (e.g. Archivo Comparativo or dense history): large vertical label centered inside
  const verticalLabel = rawHeight >= 76 ? `${rawValue.toFixed(2)}%` : `${rawValue.toFixed(1)}%`;
  const verticalFontSize = rawWidth >= 32 ? 15 : rawWidth >= 24 ? 13 : 11;

  if (rawHeight >= 56) {
    return (
      <text
        x={cx}
        y={cy}
        fill={insideColor}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={verticalFontSize}
        fontWeight={800}
        letterSpacing="-0.01em"
        fontFamily={fontFamily}
        transform={`rotate(-90, ${cx}, ${cy})`}
        style={{ pointerEvents: 'none' }}
      >
        {verticalLabel}
      </text>
    );
  }

  return (
    <text
      x={cx}
      y={rawY - 8}
      fill={outsideColor}
      textAnchor="middle"
      dominantBaseline="auto"
      fontSize={11}
      fontWeight={800}
      fontFamily={fontFamily}
      style={{ pointerEvents: 'none' }}
    >
      {`${rawValue.toFixed(1)}%`}
    </text>
  );
}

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
    const enrolledInProgress = courses.filter(isCourseInProgress);
    const gradedInProgress = enrolledInProgress.filter((c) => c.grade > 0);

    if (evaluatedHistory.length === 0 && enrolledInProgress.length === 0) {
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

    if (enrolledInProgress.length > 0) {
      const projStats = calculateUnahWeightedIndex(
        gradedInProgress.map((c) => ({ grade: c.grade, uv: c.uv }))
      );
      const enrolledUv = enrolledInProgress.reduce((sum, c) => sum + c.uv, 0);
      const activeLabel =
        enrolledInProgress.find((c) => c.approvedPeriod.trim())?.approvedPeriod.trim() || 'Actual';
      const activeParsed = extractYearAndPac(activeLabel);
      const existingSamePacIdx =
        activeParsed.year && activeParsed.pac
          ? points.findIndex((p) => {
              const parsed = extractYearAndPac(p.period);
              return parsed.year === activeParsed.year && parsed.pac === activeParsed.pac;
            })
          : -1;

      if (existingSamePacIdx >= 0) {
        const existing = points[existingSamePacIdx];
        const combinedWeighted = existing.weightedPoints + projStats.weightedPoints;
        const combinedUv = existing.uv + projStats.totalUv;
        const combinedPeriodIndex =
          combinedUv > 0 ? roundUnahIndex(combinedWeighted / combinedUv) : 0;
        const totalRunningUv = runningUv + projStats.totalUv;
        const totalRunningWeighted = runningWeightedSum + projStats.weightedPoints;

        points[existingSamePacIdx] = {
          ...existing,
          period: `${existing.period} (En curso)`,
          periodIndex: combinedPeriodIndex,
          cumulativeIndex:
            totalRunningUv > 0 ? roundUnahIndex(totalRunningWeighted / totalRunningUv) : 0,
          weightedPoints: combinedWeighted,
          uv: combinedUv,
          courseCount: existing.courseCount + enrolledInProgress.length,
          gradedCount: existing.courseCount + gradedInProgress.length,
          enrolledCount: existing.courseCount + enrolledInProgress.length,
          enrolledUv: existing.uv + enrolledUv,
          isProjected: true,
        };
      } else {
        const nextSum = runningWeightedSum + projStats.weightedPoints;
        const nextUv = runningUv + projStats.totalUv;

        points.push({
          period: `${activeLabel} (En curso)`,
          periodIndex: projStats.index,
          cumulativeIndex: nextUv > 0 ? roundUnahIndex(nextSum / nextUv) : 0,
          weightedPoints: projStats.weightedPoints,
          uv: projStats.totalUv,
          courseCount: enrolledInProgress.length,
          gradedCount: gradedInProgress.length,
          enrolledCount: enrolledInProgress.length,
          enrolledUv,
          isProjected: true,
        });
      }
    }

    // Build complete 3-PAC annual archive records across years using exact UNAH formula
    type PacAccumulator = {
      weighted: number;
      uv: number;
      courses: number;
      enrolledCount: number;
      gradedCount: number;
      enrolledUv: number;
      isProjected: boolean;
    };

    const makeEmptyPac = (): PacAccumulator => ({
      weighted: 0,
      uv: 0,
      courses: 0,
      enrolledCount: 0,
      gradedCount: 0,
      enrolledUv: 0,
      isProjected: false,
    });

    const yearMap = new Map<number, Record<1 | 2 | 3, PacAccumulator>>();

    const ensureYearEntry = (y: number) => {
      if (!yearMap.has(y)) {
        yearMap.set(y, {
          1: makeEmptyPac(),
          2: makeEmptyPac(),
          3: makeEmptyPac(),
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
        entry[pac].gradedCount += 1;
        entry[pac].enrolledCount += 1;
        entry[pac].enrolledUv += item.uv;
      }
    }

    for (const c of enrolledInProgress) {
      const { year, pac } = extractYearAndPac(c.approvedPeriod || '');
      const resolvedYear = year ?? currentFallbackYear;
      const resolvedPac = pac ?? 3;
      const entry = ensureYearEntry(resolvedYear);
      entry[resolvedPac].courses += 1;
      entry[resolvedPac].enrolledCount += 1;
      entry[resolvedPac].enrolledUv += c.uv;
      entry[resolvedPac].isProjected = true;
      if (c.grade > 0) {
        entry[resolvedPac].weighted += c.grade * c.uv;
        entry[resolvedPac].uv += c.uv;
        entry[resolvedPac].gradedCount += 1;
      }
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
        pac1Projected: pacData[1].isProjected,
        pac2Projected: pacData[2].isProjected,
        pac3Projected: pacData[3].isProjected,
        pac1EnrolledCount: pacData[1].enrolledCount,
        pac2EnrolledCount: pacData[2].enrolledCount,
        pac3EnrolledCount: pacData[3].enrolledCount,
        pac1GradedCount: pacData[1].gradedCount,
        pac2GradedCount: pacData[2].gradedCount,
        pac3GradedCount: pacData[3].gradedCount,
        pac1EnrolledUv: pacData[1].enrolledUv,
        pac2EnrolledUv: pacData[2].enrolledUv,
        pac3EnrolledUv: pacData[3].enrolledUv,
        totalUv,
        totalCourses: pacData[1].courses + pacData[2].courses + pacData[3].courses,
      };
    });

    return {
      data: points,
      hasProjected: enrolledInProgress.length > 0,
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

    return [
      {
        period: `${selectedYear} - I PAC`,
        periodIndex: row.pac1,
        cumulativeIndex: row.annualIndex,
        weightedPoints: row.pac1Weighted,
        uv: row.pac1Uv,
        courseCount: row.pac1EnrolledCount,
        gradedCount: row.pac1GradedCount,
        enrolledCount: row.pac1EnrolledCount,
        enrolledUv: row.pac1EnrolledUv,
        isProjected: row.pac1Projected,
        isEmptySlot: row.pac1EnrolledCount === 0,
      },
      {
        period: `${selectedYear} - II PAC`,
        periodIndex: row.pac2,
        cumulativeIndex: row.annualIndex,
        weightedPoints: row.pac2Weighted,
        uv: row.pac2Uv,
        courseCount: row.pac2EnrolledCount,
        gradedCount: row.pac2GradedCount,
        enrolledCount: row.pac2EnrolledCount,
        enrolledUv: row.pac2EnrolledUv,
        isProjected: row.pac2Projected,
        isEmptySlot: row.pac2EnrolledCount === 0,
      },
      {
        period: `${selectedYear} - III PAC`,
        periodIndex: row.pac3,
        cumulativeIndex: row.annualIndex,
        weightedPoints: row.pac3Weighted,
        uv: row.pac3Uv,
        courseCount: row.pac3EnrolledCount,
        gradedCount: row.pac3GradedCount,
        enrolledCount: row.pac3EnrolledCount,
        enrolledUv: row.pac3EnrolledUv,
        isProjected: row.pac3Projected,
        isEmptySlot: row.pac3EnrolledCount === 0,
      },
    ];
  }, [yearlyArchiveData, selectedYear]);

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
                    margin={{ top: 20, right: 16, left: -12, bottom: 4 }}
                    barCategoryGap="16%"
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
                    <Bar dataKey="pac1" name="I PAC" fill="#0ea5e9" radius={[5, 5, 0, 0]} maxBarSize={38} isAnimationActive={!prefersReducedMotion} animationBegin={0} animationDuration={850} animationEasing="ease-out">
                      {yearlyArchiveData.map((row) => (
                        <Cell
                          key={`pac1-${row.year}`}
                          fill={row.pac1Projected ? getActivePeriodBarColor(row.pac1, isDark) : '#0ea5e9'}
                          style={{ transition: 'fill 400ms ease' }}
                        />
                      ))}
                      <LabelList
                        dataKey="pac1"
                        content={(props) =>
                          renderInsideBarAverageLabel(props, {
                            isDark,
                            getTextColor: (idx) => {
                              const row = yearlyArchiveData[idx];
                              const fill = row?.pac1Projected
                                ? getActivePeriodBarColor(row.pac1, isDark)
                                : '#0ea5e9';
                              return getContrastingTextColor(fill);
                            },
                          })
                        }
                      />
                    </Bar>
                    <Bar dataKey="pac2" name="II PAC" fill="#6366f1" radius={[5, 5, 0, 0]} maxBarSize={38} isAnimationActive={!prefersReducedMotion} animationBegin={110} animationDuration={850} animationEasing="ease-out">
                      {yearlyArchiveData.map((row) => (
                        <Cell
                          key={`pac2-${row.year}`}
                          fill={row.pac2Projected ? getActivePeriodBarColor(row.pac2, isDark) : '#6366f1'}
                          style={{ transition: 'fill 400ms ease' }}
                        />
                      ))}
                      <LabelList
                        dataKey="pac2"
                        content={(props) =>
                          renderInsideBarAverageLabel(props, {
                            isDark,
                            getTextColor: (idx) => {
                              const row = yearlyArchiveData[idx];
                              const fill = row?.pac2Projected
                                ? getActivePeriodBarColor(row.pac2, isDark)
                                : '#6366f1';
                              return getContrastingTextColor(fill);
                            },
                          })
                        }
                      />
                    </Bar>
                    <Bar dataKey="pac3" name="III PAC" fill="#f59e0b" radius={[5, 5, 0, 0]} maxBarSize={38} isAnimationActive={!prefersReducedMotion} animationBegin={220} animationDuration={850} animationEasing="ease-out">
                      {yearlyArchiveData.map((row) => (
                        <Cell
                          key={`pac3-${row.year}`}
                          fill={row.pac3Projected ? getActivePeriodBarColor(row.pac3, isDark) : '#f59e0b'}
                          style={{ transition: 'fill 400ms ease' }}
                        />
                      ))}
                      <LabelList
                        dataKey="pac3"
                        content={(props) =>
                          renderInsideBarAverageLabel(props, {
                            isDark,
                            getTextColor: (idx) => {
                              const row = yearlyArchiveData[idx];
                              const fill = row?.pac3Projected
                                ? getActivePeriodBarColor(row.pac3, isDark)
                                : '#f59e0b';
                              return getContrastingTextColor(fill);
                            },
                          })
                        }
                      />
                    </Bar>
                    <Bar dataKey="annualIndex" name="Índice Anual" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={38} isAnimationActive={!prefersReducedMotion} animationBegin={330} animationDuration={850} animationEasing="ease-out">
                      <LabelList
                        dataKey="annualIndex"
                        content={(props) =>
                          renderInsideBarAverageLabel(props, {
                            isDark,
                            getTextColor: () => getContrastingTextColor('#10b981'),
                          })
                        }
                      />
                    </Bar>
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
              const lastOfficialIdx = hasProjected
                ? activePoints.length - 2
                : activePoints.length - 1;
              const getPointFill = (entry: PeriodMetricPoint, idx: number) =>
                entry.isEmptySlot
                  ? isDark
                    ? '#1e293b'
                    : '#cbd5e1'
                  : entry.isProjected
                    ? getActivePeriodBarColor(entry.periodIndex, isDark)
                    : chartMode === 'full_year'
                      ? idx === 0
                        ? '#0ea5e9'
                        : idx === 1
                          ? '#6366f1'
                          : '#f59e0b'
                      : idx === lastOfficialIdx
                        ? '#f59e0b'
                        : barDefaultColor;
              return (
                <>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        key={`${chartMode}-${selectedYear}-${chartAnimKey}`}
                        data={animatedPoints}
                        margin={{ top: 20, right: 16, left: -12, bottom: 4 }}
                        barCategoryGap={chartMode === 'full_year' ? '20%' : '18%'}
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
                                      {item.isProjected ? 'Índice Período (En curso):' : 'Índice del Período:'}{' '}
                                      <strong
                                        className={
                                          item.isProjected
                                            ? item.periodIndex >= 65
                                              ? 'text-blue-600 dark:text-blue-400'
                                              : 'text-amber-600 dark:text-amber-400'
                                            : 'text-slate-900 dark:text-white'
                                        }
                                      >
                                        {item.uv > 0 ? `${item.periodIndex.toFixed(2)}%` : 'Sin puntaje aún'}
                                      </strong>
                                    </p>
                                    {item.isProjected && (
                                      <p
                                        className={`text-[11px] font-semibold ${
                                          item.periodIndex >= 65
                                            ? 'text-blue-600 dark:text-blue-400'
                                            : 'text-amber-600 dark:text-amber-400'
                                        }`}
                                      >
                                        {item.periodIndex >= 65
                                          ? 'Meta alcanzada (≥65% · aprobado)'
                                          : item.uv > 0
                                            ? `En progreso · faltan ${(65 - item.periodIndex).toFixed(2)}% para 65%`
                                            : 'Clases matriculadas · esperando notas parciales'}
                                      </p>
                                    )}
                                    <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                      {chartMode === 'full_year'
                                        ? 'Índice anual:'
                                        : item.isProjected
                                          ? 'Índice Global proyectado:'
                                          : 'Índice Global acumulado:'}{' '}
                                      {item.cumulativeIndex.toFixed(2)}%
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-0.5 border-t border-slate-100 dark:border-slate-800">
                                      {item.isProjected && item.enrolledCount !== undefined
                                        ? `Progreso: ${item.gradedCount ?? 0}/${item.enrolledCount} clases con puntaje (${item.uv}/${item.enrolledUv ?? item.uv} UV)`
                                        : `Σ(Nota×UV) ÷ ΣUV = ${item.weightedPoints.toLocaleString('es-HN')} ÷ ${item.uv} UV (${item.courseCount} ${item.courseCount === 1 ? 'clase' : 'clases'})`}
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
                          maxBarSize={chartMode === 'full_year' ? 116 : 84}
                          isAnimationActive={!prefersReducedMotion}
                          animationDuration={850}
                          animationEasing="ease-out"
                        >
                          {activePoints.map((entry, idx) => (
                            <Cell
                              key={entry.period}
                              fill={getPointFill(entry, idx)}
                              style={{ transition: 'fill 400ms ease' }}
                            />
                          ))}
                          <LabelList
                            dataKey="periodIndex"
                            content={(props) =>
                              renderInsideBarAverageLabel(props, {
                                isDark,
                                getTextColor: (idx) => {
                                  const entry = activePoints[idx];
                                  if (!entry) return '#ffffff';
                                  return getContrastingTextColor(getPointFill(entry, idx));
                                },
                              })
                            }
                          />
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
                          {hasProjected && (
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-xs inline-block"
                                style={{ backgroundColor: isDark ? APPROVED_BLUE_DARK : APPROVED_BLUE_LIGHT }}
                                aria-hidden="true"
                              />
                              Actual aprobado (≥65%)
                            </span>
                          )}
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
                            {hasProjected ? 'En progreso (<65%) / último oficial' : 'Último período oficial'}
                          </span>
                          {hasProjected && (
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-xs inline-block"
                                style={{ backgroundColor: isDark ? APPROVED_BLUE_DARK : APPROVED_BLUE_LIGHT }}
                                aria-hidden="true"
                              />
                              Actual aprobado (≥65%)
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
