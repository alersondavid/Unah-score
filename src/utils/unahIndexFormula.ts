import {
  parseUnahPeriodSortKey,
  type CourseRecord,
  type HistoricalCourseAttempt,
} from '../types/academic';

export interface UnahIndexEntry {
  grade: number | null;
  uv: number;
  observation?: string;
}

export interface UnahIndexResult {
  /** Official UNAH index rounded to 2 decimal places (0–100) */
  index: number;
  /** Unrounded mathematical ratio Σ(Nota × UV) / Σ(UV) */
  rawIndex: number;
  /** Numerator: Σ(Nota × UV) */
  weightedPoints: number;
  /** Denominator: Σ(UV) */
  totalUv: number;
  /** Number of evaluated courses included in the formula */
  courseCount: number;
}

export interface UnahEvaluatedHistoryItem {
  code: string;
  name: string;
  grade: number;
  uv: number;
  period: string;
  approved: boolean;
  observation: string;
}

export interface UnahPeriodIndexSummary {
  period: string;
  /** Official UNAH Period Index: Σ(Nota × UV del período) / Σ(UV del período) */
  periodIndex: number;
  /** Cumulative UNAH Global Index up through this period */
  cumulativeGlobalIndex: number;
  periodWeightedPoints: number;
  periodUv: number;
  cumulativeWeightedPoints: number;
  cumulativeUv: number;
  courseCount: number;
  approvedCount: number;
  failedCount: number;
}

/**
 * Official UNAH arithmetic rounding to 2 decimal places (Normas Académicas Art. 188 / DIPP).
 */
export function roundUnahIndex(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Formats an UNAH index with the official 2-decimal percentage standard (e.g. "84.62%").
 */
export function formatUnahIndex(value: number): string {
  return `${roundUnahIndex(value).toFixed(2)}%`;
}

/**
 * Core UNAH academic index formula (Normas Académicas UNAH):
 *   Índice = Σ(Calificación_i × UV_i) / Σ(UV_i)
 *
 * - Excludes entries without valid UV (<= 0) or without a numeric grade (`null` / `NaN`).
 * - Excludes ungraded equivalencies/suficiencias (`EQV` / `SUF` with grade <= 0).
 * - Includes numeric grades 0–100 (including RPB / ABD / NSP attempts when present).
 */
export function calculateUnahWeightedIndex(entries: UnahIndexEntry[]): UnahIndexResult {
  let weightedPoints = 0;
  let totalUv = 0;
  let courseCount = 0;

  for (const entry of entries) {
    const uv = Number(entry.uv);
    if (!Number.isFinite(uv) || uv <= 0) continue;
    if (entry.grade === null || entry.grade === undefined) continue;
    const grade = Number(entry.grade);
    if (!Number.isFinite(grade) || grade < 0) continue;

    const obs = (entry.observation || '').trim().toUpperCase();
    if ((obs === 'EQV' || obs === 'SUF') && grade <= 0) {
      continue;
    }

    const clampedGrade = Math.min(100, Math.max(0, grade));
    weightedPoints += clampedGrade * uv;
    totalUv += uv;
    courseCount += 1;
  }

  const rawIndex = totalUv > 0 ? weightedPoints / totalUv : 0;
  return {
    index: roundUnahIndex(rawIndex),
    rawIndex,
    weightedPoints,
    totalUv,
    courseCount,
  };
}

/**
 * Builds the complete UNAH evaluated academic history combining:
 * 1. All approved courses with numeric grades (>= 65) and UV > 0
 * 2. All historical failed/abandoned/NSP attempts from Registro UNAH (RPB / REP / ABD / NSP)
 *
 * Under UNAH Normas Académicas, both passed courses and prior failed/abandoned attempts
 * are included in the Índice Global and in their respective Índice de Período.
 */
export function buildUnahEvaluatedHistory(
  courses: CourseRecord[],
  failedAttempts: HistoricalCourseAttempt[] = []
): UnahEvaluatedHistoryItem[] {
  const items: UnahEvaluatedHistoryItem[] = [];
  const seenFailedKeys = new Set<string>();

  for (const c of courses) {
    if (!c.approved || c.grade < 65 || c.uv <= 0) continue;
    items.push({
      code: c.code,
      name: c.name,
      grade: Math.min(100, Math.max(0, c.grade)),
      uv: c.uv,
      period: (c.approvedPeriod || 'Sin período').trim() || 'Sin período',
      approved: true,
      observation: 'APR',
    });
  }

  for (const att of failedAttempts) {
    if (!att || att.uv <= 0) continue;
    const normCode = (att.code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const normPeriod = (att.period || 'Sin período').trim() || 'Sin período';
    const clampedGrade = Math.min(64, Math.max(0, Math.round(Number(att.grade) || 0)));
    const dedupKey = `${normCode}|${normPeriod.toUpperCase()}|${clampedGrade}|${att.observation}`;
    if (seenFailedKeys.has(dedupKey)) continue;
    seenFailedKeys.add(dedupKey);

    items.push({
      code: att.code,
      name: att.name,
      grade: clampedGrade,
      uv: att.uv,
      period: normPeriod,
      approved: false,
      observation: att.observation || 'RPB',
    });
  }

  return items;
}

/**
 * Calculates the official UNAH Global Index (Índice Global):
 *   Índice Global = Σ(Nota_i × UV_i) / Σ(UV_i) across the entire evaluated academic history.
 */
export function calculateUnahGlobalIndex(
  courses: CourseRecord[],
  failedAttempts: HistoricalCourseAttempt[] = []
): UnahIndexResult {
  const history = buildUnahEvaluatedHistory(courses, failedAttempts);
  return calculateUnahWeightedIndex(history);
}

/**
 * Calculates the official UNAH Period Index (Índice de Período) and running Global Index
 * chronologically for each academic period (PAC).
 */
export function calculateUnahPeriodIndices(
  courses: CourseRecord[],
  failedAttempts: HistoricalCourseAttempt[] = []
): UnahPeriodIndexSummary[] {
  const history = buildUnahEvaluatedHistory(courses, failedAttempts);
  if (history.length === 0) return [];

  const grouped = new Map<string, UnahEvaluatedHistoryItem[]>();
  for (const item of history) {
    const list = grouped.get(item.period) ?? [];
    list.push(item);
    grouped.set(item.period, list);
  }

  const sortedPeriods = Array.from(grouped.keys()).sort((a, b) => {
    const ka = parseUnahPeriodSortKey(a);
    const kb = parseUnahPeriodSortKey(b);
    if (ka !== kb) return ka - kb;
    return a.localeCompare(b);
  });

  let runningWeightedPoints = 0;
  let runningUv = 0;

  return sortedPeriods.map((period) => {
    const list = grouped.get(period) ?? [];
    const periodStats = calculateUnahWeightedIndex(list);
    runningWeightedPoints += periodStats.weightedPoints;
    runningUv += periodStats.totalUv;

    const approvedCount = list.filter((i) => i.approved).length;
    const failedCount = list.length - approvedCount;

    return {
      period,
      periodIndex: periodStats.index,
      cumulativeGlobalIndex:
        runningUv > 0 ? roundUnahIndex(runningWeightedPoints / runningUv) : 0,
      periodWeightedPoints: periodStats.weightedPoints,
      periodUv: periodStats.totalUv,
      cumulativeWeightedPoints: runningWeightedPoints,
      cumulativeUv: runningUv,
      courseCount: list.length,
      approvedCount,
      failedCount,
    };
  });
}
