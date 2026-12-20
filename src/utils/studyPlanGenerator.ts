import {
  extractYearAndPac,
  isCourseInProgress,
  type CourseRecord,
  type StudyPlanCreationMode,
  type StudyPlanPeriod,
} from '../types/academic';
import {
  getCourseDedupKeys,
  normalizeCodeForDedup,
  normalizeTitleForDedup,
} from '../services/internalStorageService';

export interface PlanGenerationConfig {
  startYear: number;
  startPac: 1 | 2 | 3;
  defaultTotal: number;
  defaultEasy: number;
  defaultMedium: number;
  defaultHard: number;
  respectPrerequisites: boolean;
  maxUvPerPeriod?: number;
}

export interface GeneratedPeriodDraft {
  id: string;
  label: string;
  orderIndex: number;
  targetTotal: number;
  targetEasy: number;
  targetMedium: number;
  targetHard: number;
  courseIds: string[];
  creationMode?: StudyPlanCreationMode;
  periodStartDate?: string;
  notes?: string;
}

export const DEFAULT_UNAH_MAX_UV_PER_PERIOD = 22;
export const MANUAL_PLANNING_LEAD_MONTHS = 2;

const SPANISH_SHORT_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoDateLocal(isoDate: string): { year: number; month: number; day: number } | null {
  const match = String(isoDate ?? '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

/**
 * Returns the standard UNAH estimated start date (YYYY-MM-DD) for a given PAC.
 * I PAC: ~20 de enero · II PAC: ~20 de mayo · III PAC: ~10 de septiembre.
 */
export function getEstimatedUnahPacStartDate(year: number, pac: 1 | 2 | 3): string {
  const safeYear = Math.min(2040, Math.max(2020, Math.round(year)));
  if (pac === 1) return `${safeYear}-01-20`;
  if (pac === 2) return `${safeYear}-05-20`;
  return `${safeYear}-09-10`;
}

/**
 * Subtracts whole calendar months from an ISO date (YYYY-MM-DD),
 * clamping the day when the target month has fewer days.
 */
export function subtractMonthsIsoDate(isoDate: string, months: number): string {
  const parts = parseIsoDateLocal(isoDate);
  if (!parts) return isoDate;
  const totalMonths = parts.year * 12 + (parts.month - 1) - months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;
  const maxDayInMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
  const targetDay = Math.min(parts.day, maxDayInMonth);
  return `${targetYear}-${pad2(targetMonthIndex + 1)}-${pad2(targetDay)}`;
}

export function formatShortSpanishDate(isoDate: string): string {
  const parts = parseIsoDateLocal(isoDate);
  if (!parts) return isoDate;
  const monthLabel = SPANISH_SHORT_MONTHS[parts.month - 1] ?? '';
  return `${parts.day} ${monthLabel} ${parts.year}`;
}

const SPANISH_FULL_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

export function formatFullSpanishDate(isoDate: string): string {
  const parts = parseIsoDateLocal(isoDate);
  if (!parts) return isoDate;
  const monthLabel = SPANISH_FULL_MONTHS[parts.month - 1] ?? '';
  return `${parts.day} de ${monthLabel} de ${parts.year}`;
}

export type ManualPlanningWindowStatus = 'open' | 'upcoming' | 'started';

export interface ManualPlanningWindowInfo {
  periodStartDate: string;
  windowOpenDate: string;
  daysUntilStart: number;
  daysUntilWindowOpen: number;
  status: ManualPlanningWindowStatus;
  statusLabel: string;
}

/**
 * Computes the 2-month pre-period manual planning window status relative to today.
 */
export function getManualPlanningWindowInfo(
  periodStartDateIso: string,
  referenceDate: Date = new Date()
): ManualPlanningWindowInfo {
  const parsedStart = parseIsoDateLocal(periodStartDateIso);
  const safeStartIso = parsedStart
    ? `${parsedStart.year}-${pad2(parsedStart.month)}-${pad2(parsedStart.day)}`
    : getEstimatedUnahPacStartDate(referenceDate.getFullYear(), 1);
  const windowOpenDate = subtractMonthsIsoDate(safeStartIso, MANUAL_PLANNING_LEAD_MONTHS);

  const startParts = parseIsoDateLocal(safeStartIso)!;
  const openParts = parseIsoDateLocal(windowOpenDate)!;

  const todayUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const startUtc = Date.UTC(startParts.year, startParts.month - 1, startParts.day);
  const openUtc = Date.UTC(openParts.year, openParts.month - 1, openParts.day);

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const daysUntilStart = Math.round((startUtc - todayUtc) / MS_PER_DAY);
  const daysUntilWindowOpen = Math.round((openUtc - todayUtc) / MS_PER_DAY);

  let status: ManualPlanningWindowStatus = 'upcoming';
  let statusLabel = '';

  if (daysUntilStart < 0) {
    status = 'started';
    statusLabel = `Inició hace ${Math.abs(daysUntilStart)} ${Math.abs(daysUntilStart) === 1 ? 'día' : 'días'}`;
  } else if (daysUntilWindowOpen <= 0) {
    status = 'open';
    statusLabel =
      daysUntilStart === 0
        ? 'Ventana activa · Inicia hoy'
        : `Ventana abierta · Faltan ${daysUntilStart} ${daysUntilStart === 1 ? 'día' : 'días'} para iniciar`;
  } else {
    status = 'upcoming';
    statusLabel = `Abre en ${daysUntilWindowOpen} ${daysUntilWindowOpen === 1 ? 'día' : 'días'} (${formatFullSpanishDate(windowOpenDate)})`;
  }

  return {
    periodStartDate: safeStartIso,
    windowOpenDate,
    daysUntilStart,
    daysUntilWindowOpen,
    status,
    statusLabel,
  };
}

export interface UpcomingPacWindowSuggestion {
  year: number;
  pac: 1 | 2 | 3;
  label: string;
  periodStartDate: string;
  windowInfo: ManualPlanningWindowInfo;
}

export function getUpcomingPacWindowSuggestions(
  basePeriod: { year: number; pac: 1 | 2 | 3 },
  count = 3,
  referenceDate: Date = new Date()
): UpcomingPacWindowSuggestion[] {
  const results: UpcomingPacWindowSuggestion[] = [];
  let year = basePeriod.year;
  let pac = basePeriod.pac;
  for (let i = 0; i < count; i++) {
    const periodStartDate = getEstimatedUnahPacStartDate(year, pac);
    results.push({
      year,
      pac,
      label: formatPacLabel(year, pac),
      periodStartDate,
      windowInfo: getManualPlanningWindowInfo(periodStartDate, referenceDate),
    });
    const nxt = nextPac(year, pac);
    year = nxt.year;
    pac = nxt.pac;
  }
  return results;
}

export interface ThreePeriodManualCourseItem {
  course: CourseRecord;
  /** Earliest period slot (0 = 1st PAC, 1 = 2nd PAC, 2 = 3rd PAC of the year) where prereqs are met */
  earliestPeriodIndex: 0 | 1 | 2;
  earliestPeriodLabel: string;
  eligibleInSelectedPeriod: boolean;
  unmetForSelectedPeriod: string[];
}

export interface ThreePeriodManualPoolResult {
  items: ThreePeriodManualCourseItem[];
  excludedFutureCount: number;
  countByPeriod: [number, number, number];
}

/**
 * Generates the selectable course list for the Manual Study Plan, strictly scoped
 * to the 3 academic periods covering the active year (e.g. I PAC, II PAC, III PAC).
 * Excludes courses whose prerequisite chains or pensum blocks belong to future years.
 */
export function getThreePeriodManualCoursePool(
  allCourses: CourseRecord[],
  existingPlans: StudyPlanPeriod[],
  threeYearPacs: ReadonlyArray<{ year: number; pac: 1 | 2 | 3; label: string }>,
  options: {
    selectedPeriodIndex: 0 | 1 | 2;
    respectPrerequisites: boolean;
    maxUvPerPeriod?: number;
  }
): ThreePeriodManualPoolResult {
  const pending = getPendingCoursesForPlan(allCourses);
  if (pending.length === 0 || threeYearPacs.length === 0) {
    return {
      items: [],
      excludedFutureCount: 0,
      countByPeriod: [0, 0, 0],
    };
  }

  const courseById = new Map(allCourses.map((c) => [c.id, c]));
  const knownNormCodes = new Set(allCourses.map((c) => normalizeCodeKey(c.code)));
  const baseCompleted = getBaseSatisfiedNormCodes(allCourses);

  const slots = threeYearPacs.slice(0, 3);
  const slotLabels = [
    slots[0]?.label ?? '',
    slots[1]?.label ?? slots[0]?.label ?? '',
    slots[2]?.label ?? slots[1]?.label ?? slots[0]?.label ?? '',
  ];

  // Map existing planned courses inside the 3 periods of the year
  const assignedNormsBySlot: [Set<string>, Set<string>, Set<string>] = [
    new Set<string>(),
    new Set<string>(),
    new Set<string>(),
  ];
  const assignedAnyInThreeYearNorms = new Set<string>();

  slots.forEach((slot, idx) => {
    const matchedPlan = existingPlans.find(
      (p) => p.label.toUpperCase() === slot.label.toUpperCase()
    );
    if (!matchedPlan) return;
    for (const cid of matchedPlan.courseIds) {
      const c = courseById.get(cid);
      if (c) {
        const norm = normalizeCodeKey(c.code);
        assignedNormsBySlot[idx].add(norm);
        assignedAnyInThreeYearNorms.add(norm);
      }
    }
  });

  // Compute realistic 3-period automatic projection so every course reachable in 3 periods is covered
  const firstSlot = slots[0];
  const autoThreePeriodNorms = new Set<string>();
  if (firstSlot) {
    const autoDrafts = generateStudyPlan(allCourses, {
      startYear: firstSlot.year,
      startPac: firstSlot.pac,
      defaultTotal: 5,
      defaultEasy: 2,
      defaultMedium: 2,
      defaultHard: 1,
      respectPrerequisites: options.respectPrerequisites,
      maxUvPerPeriod: options.maxUvPerPeriod ?? DEFAULT_UNAH_MAX_UV_PER_PERIOD,
    }).slice(0, 3);
    for (const draft of autoDrafts) {
      for (const cid of draft.courseIds) {
        const c = courseById.get(cid);
        if (c) autoThreePeriodNorms.add(normalizeCodeKey(c.code));
      }
    }
  }

  const minPendingBlock = Math.min(...pending.map((c) => c.blockOrder));
  // 3 periods (1 full academic year) cover the current block plus up to 3 subsequent blocks
  const maxBlockForYear = minPendingBlock + 3;

  // Step-by-step prerequisite reachability across the 3 periods of the year
  const completedBeforeSlot0 = new Set<string>(baseCompleted);

  const avail0: CourseRecord[] = [];
  for (const c of pending) {
    const norm = normalizeCodeKey(c.code);
    const inBlockHorizon =
      c.blockOrder <= maxBlockForYear ||
      autoThreePeriodNorms.has(norm) ||
      assignedAnyInThreeYearNorms.has(norm);
    if (!inBlockHorizon) continue;
    const unmet = options.respectPrerequisites
      ? getCourseUnmetPrerequisites(c, completedBeforeSlot0, knownNormCodes)
      : [];
    if (unmet.length === 0 && !isFinalStageCapstone(c, pending)) {
      avail0.push(c);
    }
  }

  // Completed set entering Period 2 (actual Period 1 selections if present; else Period 1 eligible pool)
  const completedBeforeSlot1Actual = new Set<string>(completedBeforeSlot0);
  for (const norm of assignedNormsBySlot[0]) {
    for (const eq of expandEquivalentNormCodes([norm])) {
      completedBeforeSlot1Actual.add(eq);
    }
  }
  const completedBeforeSlot1Reachable = new Set<string>(completedBeforeSlot1Actual);
  if (assignedNormsBySlot[0].size === 0) {
    for (const c of avail0) {
      for (const eq of expandEquivalentNormCodes([c.code])) {
        completedBeforeSlot1Reachable.add(eq);
      }
    }
  }

  const avail0Norms = new Set(avail0.map((c) => normalizeCodeKey(c.code)));
  const avail1: CourseRecord[] = [];
  for (const c of pending) {
    const norm = normalizeCodeKey(c.code);
    if (avail0Norms.has(norm)) continue;
    const inBlockHorizon =
      c.blockOrder <= maxBlockForYear ||
      autoThreePeriodNorms.has(norm) ||
      assignedAnyInThreeYearNorms.has(norm);
    if (!inBlockHorizon) continue;
    const unmet = options.respectPrerequisites
      ? getCourseUnmetPrerequisites(c, completedBeforeSlot1Reachable, knownNormCodes)
      : [];
    if (unmet.length === 0) {
      avail1.push(c);
    }
  }

  // Completed set entering Period 3 (actual Period 1+2 selections if present; else Period 1+2 reachable pool)
  const completedBeforeSlot2Actual = new Set<string>(completedBeforeSlot1Actual);
  for (const norm of assignedNormsBySlot[1]) {
    for (const eq of expandEquivalentNormCodes([norm])) {
      completedBeforeSlot2Actual.add(eq);
    }
  }
  const completedBeforeSlot2Reachable = new Set<string>(completedBeforeSlot1Reachable);
  if (assignedNormsBySlot[1].size === 0) {
    for (const c of avail1) {
      for (const eq of expandEquivalentNormCodes([c.code])) {
        completedBeforeSlot2Reachable.add(eq);
      }
    }
  } else {
    for (const norm of assignedNormsBySlot[1]) {
      for (const eq of expandEquivalentNormCodes([norm])) {
        completedBeforeSlot2Reachable.add(eq);
      }
    }
  }

  const avail1Norms = new Set(avail1.map((c) => normalizeCodeKey(c.code)));
  const avail2: CourseRecord[] = [];
  for (const c of pending) {
    const norm = normalizeCodeKey(c.code);
    if (avail0Norms.has(norm) || avail1Norms.has(norm)) continue;
    const inBlockHorizon =
      c.blockOrder <= maxBlockForYear ||
      autoThreePeriodNorms.has(norm) ||
      assignedAnyInThreeYearNorms.has(norm);
    if (!inBlockHorizon) continue;
    const unmet = options.respectPrerequisites
      ? getCourseUnmetPrerequisites(c, completedBeforeSlot2Reachable, knownNormCodes)
      : [];
    if (unmet.length === 0) {
      avail2.push(c);
    }
  }

  // Ensure any course already manually assigned to one of the 3 periods is always visible
  const earliestByNorm = new Map<string, 0 | 1 | 2>();
  for (const c of avail0) earliestByNorm.set(normalizeCodeKey(c.code), 0);
  for (const c of avail1) earliestByNorm.set(normalizeCodeKey(c.code), 1);
  for (const c of avail2) earliestByNorm.set(normalizeCodeKey(c.code), 2);
  slots.forEach((_, idx) => {
    for (const norm of assignedNormsBySlot[idx]) {
      if (!earliestByNorm.has(norm)) {
        earliestByNorm.set(norm, idx as 0 | 1 | 2);
      }
    }
  });

  // Actual completed prerequisites prior to the currently selected period tab
  const completedForSelected =
    options.selectedPeriodIndex === 0
      ? completedBeforeSlot0
      : options.selectedPeriodIndex === 1
        ? completedBeforeSlot1Actual
        : completedBeforeSlot2Actual;

  const items: ThreePeriodManualCourseItem[] = [];
  const countByPeriod: [number, number, number] = [0, 0, 0];

  for (const c of pending) {
    const norm = normalizeCodeKey(c.code);
    const earliest = earliestByNorm.get(norm);
    if (earliest === undefined) continue;

    countByPeriod[earliest]++;
    const unmetForSelected = options.respectPrerequisites
      ? getCourseUnmetPrerequisites(c, completedForSelected, knownNormCodes)
      : [];

    items.push({
      course: c,
      earliestPeriodIndex: earliest,
      earliestPeriodLabel: slotLabels[earliest],
      eligibleInSelectedPeriod: unmetForSelected.length === 0,
      unmetForSelectedPeriod: unmetForSelected,
    });
  }

  return {
    items,
    excludedFutureCount: Math.max(0, pending.length - items.length),
    countByPeriod,
  };
}

export function normalizeCodeKey(code: string): string {
  return String(code ?? '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function normalizeCourseTitleKey(name: string): string {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const BIDIRECTIONAL_UNAH_EQUIVALENTS: ReadonlyArray<ReadonlyArray<string>> = [
  ['EG011', 'EG101', 'ES101'], // Español General (códigos anteriores y vigentes UNAH)
  ['FF101', 'FI101', 'FL101'], // Filosofía General
  ['SC101', 'CS101', 'SO101'], // Sociología General
  ['HH101', 'HI101'], // Historia de Honduras
  ['ELLE1', 'ELLE', 'IN101', 'LE101'], // Electiva Lenguas Extranjeras <-> Inglés I
];

const ELECTIVE_FULFILLMENT_GROUPS: ReadonlyArray<{
  placeholder: string;
  candidates: ReadonlyArray<string>;
}> = [
  {
    placeholder: 'ELLE1', // Electiva Lenguas Extranjeras
    candidates: ['IN101', 'LE101', 'IN102', 'IN103', 'FR101', 'FR102', 'IT101', 'AL101', 'PT101'],
  },
  {
    placeholder: 'ELCN1', // Electiva Campo de las Ciencias Naturales
    candidates: ['BI121', 'BI130', 'FS100', 'FS104', 'QQ100', 'QQ103', 'BL101', 'EA101'],
  },
  {
    placeholder: 'ELAD1', // Electiva Arte y Deporte
    candidates: ['AD101', 'AD102', 'DE101', 'AR101', 'MU101', 'DP101', 'TE101', 'RR177', 'RR179', 'RR180'],
  },
  {
    placeholder: 'OPTAR1', // Electiva en Arte o Deporte
    candidates: ['AD101', 'AD102', 'DE101', 'AR101', 'MU101', 'DP101', 'TE101', 'RR177', 'RR179', 'RR180'],
  },
  {
    placeholder: 'OPTEC1', // Electiva en Arte, Cultura o Deporte
    candidates: ['AD101', 'AD102', 'DE101', 'AR101', 'MU101', 'DP101', 'TE101', 'RR177', 'RR179', 'RR180'],
  },
  {
    placeholder: 'ELHU1', // Electiva Campo de las Humanidades
    candidates: ['AN101', 'LF101', 'EO101', 'HR101', 'CS101'],
  },
  {
    placeholder: 'OPTHU1', // Electiva en Humanidades (Arte o Deporte)
    candidates: [
      'AD101',
      'AD102',
      'DE101',
      'AR101',
      'MU101',
      'DP101',
      'TE101',
      'RR177',
      'RR179',
      'RR180',
      'AN101',
      'LF101',
      'EO101',
      'HR101',
    ],
  },
  {
    placeholder: 'OPTCS1', // Electiva en Ciencias Sociales
    candidates: ['AN101', 'LF101', 'EO101', 'HR101', 'CS101', 'PS101', 'SC101'],
  },
];

const GENERIC_ELECTIVE_TITLE_RE =
  /^(?:electiva|optativa)(?:\s+(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|\d+|[a-z]))?$/i;

function getCodeVariants(rawCode: string): string[] {
  const variants = new Set<string>();
  const norm = normalizeCodeKey(rawCode);
  if (norm) variants.add(norm);
  const dedup = normalizeCodeForDedup(rawCode);
  if (dedup) variants.add(dedup);
  return Array.from(variants);
}

/**
 * Expands any set of course codes with official UNAH equivalent & elective-fulfillment codes.
 */
export function expandEquivalentNormCodes(codes: Iterable<string>): Set<string> {
  const expanded = new Set<string>();
  for (const raw of codes) {
    for (const variant of getCodeVariants(raw)) {
      expanded.add(variant);
      for (const group of BIDIRECTIONAL_UNAH_EQUIVALENTS) {
        if (group.includes(variant)) {
          for (const eq of group) expanded.add(eq);
        }
      }
      for (const el of ELECTIVE_FULFILLMENT_GROUPS) {
        if (el.candidates.includes(variant)) {
          expanded.add(el.placeholder);
        }
      }
    }
  }
  return expanded;
}

function isCourseApprovedOrPassed(course: CourseRecord): boolean {
  return Boolean(course.approved || course.grade >= 65);
}

/**
 * Computes which pending pensum codes are already covered by an approved or
 * in-progress course (either via direct/normalized code, section-stripped code,
 * official UNAH code equivalence, elective slot fulfillment, or canonical
 * course name match such as EG-011 -> EG-101 Español General or Matemática 1 -> Matemática I).
 */
export function getCoveredPendingNormCodes(allCourses: CourseRecord[]): Map<string, CourseRecord> {
  const coveredBy = new Map<string, CourseRecord>();
  const activeOrApproved = allCourses.filter(
    (c) => isCourseApprovedOrPassed(c) || isCourseInProgress(c)
  );

  const activeTitles = new Map<string, CourseRecord>();
  const activeNorms = new Map<string, CourseRecord>();
  const activeDedupKeys = new Map<string, CourseRecord>();

  // Prioritize approved courses over in-progress when indexing covered entries
  const prioritizedActive = [...activeOrApproved].sort(
    (a, b) => Number(isCourseApprovedOrPassed(b)) - Number(isCourseApprovedOrPassed(a))
  );

  for (const c of prioritizedActive) {
    for (const variant of expandEquivalentNormCodes([c.code])) {
      if (!activeNorms.has(variant)) activeNorms.set(variant, c);
    }
    for (const key of getCourseDedupKeys(c.code, c.name)) {
      if (!activeDedupKeys.has(key)) activeDedupKeys.set(key, c);
    }
    const rawTitle = normalizeCourseTitleKey(c.name);
    if (rawTitle.length >= 4 && !GENERIC_ELECTIVE_TITLE_RE.test(rawTitle) && !activeTitles.has(rawTitle)) {
      activeTitles.set(rawTitle, c);
    }
    const dedupTitle = normalizeTitleForDedup(c.name);
    if (dedupTitle.length >= 4 && !GENERIC_ELECTIVE_TITLE_RE.test(dedupTitle) && !activeTitles.has(dedupTitle)) {
      activeTitles.set(dedupTitle, c);
    }
  }

  for (const c of allCourses) {
    if (isCourseApprovedOrPassed(c) || isCourseInProgress(c)) continue;
    const codeVariants = getCodeVariants(c.code);
    if (codeVariants.length === 0) continue;

    let matchedSource: CourseRecord | undefined;

    // 1. Direct normalized code, section-stripped code, UNAH equivalent, or elective placeholder match
    for (const variant of codeVariants) {
      if (activeNorms.has(variant)) {
        matchedSource = activeNorms.get(variant);
        break;
      }
    }

    // 2. Canonical dedup key match (handles leading zeros, sections, canonical EQ codes & Roman/Arabic titles)
    if (!matchedSource) {
      for (const key of getCourseDedupKeys(c.code, c.name)) {
        if (activeDedupKeys.has(key)) {
          matchedSource = activeDedupKeys.get(key);
          break;
        }
      }
    }

    // 3. Normalized course title match (exact or canonical dedup title)
    if (!matchedSource) {
      const rawTitle = normalizeCourseTitleKey(c.name);
      const dedupTitle = normalizeTitleForDedup(c.name);
      if (rawTitle.length >= 4 && !GENERIC_ELECTIVE_TITLE_RE.test(rawTitle) && activeTitles.has(rawTitle)) {
        matchedSource = activeTitles.get(rawTitle);
      } else if (
        dedupTitle.length >= 4 &&
        !GENERIC_ELECTIVE_TITLE_RE.test(dedupTitle) &&
        activeTitles.has(dedupTitle)
      ) {
        matchedSource = activeTitles.get(dedupTitle);
      }
    }

    if (matchedSource) {
      for (const variant of codeVariants) {
        coveredBy.set(variant, matchedSource);
      }
    }
  }

  return coveredBy;
}

/**
 * Returns strictly pending courses according to UNAH pensum rules:
 * automatically excludes all approved courses, currently in-progress courses,
 * and any pensum codes, equivalents, elective placeholders, or canonical course
 * names already satisfied by an approved or in-progress course.
 */
export function getPendingCoursesForPlan(allCourses: CourseRecord[]): CourseRecord[] {
  const coveredMap = getCoveredPendingNormCodes(allCourses);
  const blockedNorms = new Set<string>();
  const blockedDedupKeys = new Set<string>();

  for (const c of allCourses) {
    if (isCourseApprovedOrPassed(c) || isCourseInProgress(c)) {
      for (const variant of expandEquivalentNormCodes([c.code])) {
        blockedNorms.add(variant);
      }
      for (const key of getCourseDedupKeys(c.code, c.name)) {
        blockedDedupKeys.add(key);
      }
    }
  }
  for (const key of coveredMap.keys()) {
    blockedNorms.add(key);
  }

  const seenPendingNorms = new Set<string>();
  const seenPendingDedupKeys = new Set<string>();

  return allCourses.filter((c) => {
    if (isCourseApprovedOrPassed(c) || isCourseInProgress(c)) return false;
    const codeVariants = getCodeVariants(c.code);
    if (codeVariants.length === 0) return false;
    const dedupKeys = getCourseDedupKeys(c.code, c.name);

    if (
      codeVariants.some((v) => blockedNorms.has(v) || seenPendingNorms.has(v)) ||
      dedupKeys.some((k) => blockedDedupKeys.has(k) || seenPendingDedupKeys.has(k))
    ) {
      return false;
    }

    for (const v of codeVariants) seenPendingNorms.add(v);
    for (const k of dedupKeys) seenPendingDedupKeys.add(k);
    return true;
  });
}

export function formatPacLabel(year: number, pac: 1 | 2 | 3): string {
  const roman = pac === 1 ? 'I' : pac === 2 ? 'II' : 'III';
  return `${year} - ${roman} PAC`;
}

export function nextPac(year: number, pac: 1 | 2 | 3): { year: number; pac: 1 | 2 | 3 } {
  if (pac === 1) return { year, pac: 2 };
  if (pac === 2) return { year, pac: 3 };
  return { year: year + 1, pac: 1 };
}

/**
 * Derives the next planning period immediately following the student's active
 * in-progress period (or latest approved period if none is in progress).
 */
export function getDefaultNextPeriodFromCourses(
  courses: CourseRecord[]
): { year: number; pac: 1 | 2 | 3 } {
  const findLatest = (list: CourseRecord[]): { year: number; pac: 1 | 2 | 3 } | null => {
    let best: { year: number; pac: 1 | 2 | 3 } | null = null;
    for (const c of list) {
      const parsed = extractYearAndPac(c.approvedPeriod);
      if (!parsed.year) continue;
      const pacNum: 1 | 2 | 3 =
        parsed.pac === 3 ? 3 : parsed.pac === 2 ? 2 : 1;
      if (
        !best ||
        parsed.year > best.year ||
        (parsed.year === best.year && pacNum > best.pac)
      ) {
        best = { year: parsed.year, pac: pacNum };
      }
    }
    return best;
  };

  const latest =
    findLatest(courses.filter(isCourseInProgress)) ??
    findLatest(courses.filter((c) => c.approved));

  if (!latest) {
    const nowYear = new Date().getFullYear();
    return { year: Math.max(2027, nowYear), pac: 1 };
  }
  return nextPac(latest.year, latest.pac);
}

/**
 * Summarizes how each in-progress course impacts the study plan:
 * whether it meets >= 65% to unlock next-period prerequisites, what equivalents
 * it covers, and which pending courses it directly unlocks.
 */
export interface InProgressPlanImpact {
  course: CourseRecord;
  unlocksPendingCodes: string[];
  coversEquivalentLabels: string[];
  passingProjected: boolean;
}

export function getInProgressPlanImpacts(allCourses: CourseRecord[]): InProgressPlanImpact[] {
  const inProgress = allCourses.filter(
    (c) => !isCourseApprovedOrPassed(c) && isCourseInProgress(c)
  );
  const coveredMap = getCoveredPendingNormCodes(allCourses);
  const pending = getPendingCoursesForPlan(allCourses);

  return inProgress.map((course) => {
    const courseNorm = normalizeCodeKey(course.code);
    const expanded = expandEquivalentNormCodes([course.code]);
    const passingProjected = course.grade === 0 || course.grade >= 65;

    const coversEquivalentLabels: string[] = [];
    for (const [coveredNorm, source] of coveredMap.entries()) {
      if (normalizeCodeKey(source.code) === courseNorm && coveredNorm !== courseNorm) {
        const coveredCourse = allCourses.find((c) => normalizeCodeKey(c.code) === coveredNorm);
        if (coveredCourse) {
          coversEquivalentLabels.push(`${coveredCourse.code} (${coveredCourse.name})`);
        }
      }
    }

    const unlocksPendingCodes = pending
      .filter((p) => p.prerequisites.some((req) => expanded.has(normalizeCodeKey(req))))
      .map((p) => p.code);

    return {
      course,
      unlocksPendingCodes,
      coversEquivalentLabels,
      passingProjected,
    };
  });
}

export function getCourseUnmetPrerequisites(
  course: CourseRecord,
  completedCodes: Set<string>,
  knownCourseCodes?: Set<string>
): string[] {
  const normalizedCompleted = expandEquivalentNormCodes(completedCodes);
  const normalizedKnown = knownCourseCodes
    ? expandEquivalentNormCodes(knownCourseCodes)
    : null;
  return course.prerequisites.filter((req) => {
    const normReq = normalizeCodeKey(req);
    if (!normReq) return false;
    // If knownCourseCodes is provided and the prerequisite code does not exist in the pensum at all, ignore orphan external codes
    if (normalizedKnown && !normalizedKnown.has(normReq)) {
      return false;
    }
    return !normalizedCompleted.has(normReq);
  });
}

/**
 * Computes how many pending courses each course unlocks directly or transitively,
 * helping prioritize bottleneck prerequisite courses when building balanced periods.
 */
function computePrerequisiteUnlockCount(courses: CourseRecord[]): Map<string, number> {
  const childrenByCode = new Map<string, string[]>();
  for (const c of courses) {
    for (const req of c.prerequisites) {
      for (const k of expandEquivalentNormCodes([req])) {
        const list = childrenByCode.get(k) ?? [];
        list.push(normalizeCodeKey(c.code));
        childrenByCode.set(k, list);
      }
    }
  }

  const unlockCounts = new Map<string, number>();
  for (const c of courses) {
    const start = normalizeCodeKey(c.code);
    const visited = new Set<string>();
    const stack = [...(childrenByCode.get(start) ?? [])];
    while (stack.length > 0) {
      const next = stack.pop()!;
      if (visited.has(next)) continue;
      visited.add(next);
      for (const child of childrenByCode.get(next) ?? []) {
        if (!visited.has(child)) stack.push(child);
      }
    }
    unlockCounts.set(start, visited.size);
  }
  return unlockCounts;
}

export interface CourseUnlockInfo {
  course: CourseRecord;
  normCode: string;
  /** Direct classes in the pensum whose prerequisite list references this course */
  directCourses: CourseRecord[];
  /** All classes (direct + transitive chain) unlocked by completing this course */
  totalCourses: CourseRecord[];
  /** Transitive-only classes (totalCourses excluding directCourses) */
  indirectCourses: CourseRecord[];
  directCount: number;
  totalCount: number;
  pendingDirectCount: number;
  pendingTotalCount: number;
}

function compareCoursesForUnlockDisplay(a: CourseRecord, b: CourseRecord): number {
  const blockDiff = (a.blockOrder || 1) - (b.blockOrder || 1);
  if (blockDiff !== 0) return blockDiff;
  return a.code.localeCompare(b.code);
}

function extractPrereqNormTokens(raw: string): string[] {
  const tokens = new Set<string>();
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return [];
  const fullNorm = normalizeCodeKey(trimmed);
  if (fullNorm) tokens.add(fullNorm);
  // Extract standard UNAH-like course code patterns when extra text is attached (e.g. "MM-110 Matemática I" or "MM-110 / MM-111")
  const matches = trimmed.toUpperCase().match(/[A-Z]{2,6}[\s-]?\d{2,4}[A-Z]?/g);
  if (matches) {
    for (const m of matches) {
      const norm = normalizeCodeKey(m);
      if (norm) tokens.add(norm);
    }
  }
  return Array.from(tokens);
}

/**
 * Computes for every course in the pensum the exact direct and transitive
 * (chain) courses it unlocks, respecting equivalent UNAH course codes,
 * merging prerequisites across duplicate records, extracting code tokens,
 * and guarding against self-references and cycles.
 */
export function computeCourseUnlockMap(courses: CourseRecord[]): Map<string, CourseUnlockInfo> {
  const representativeByNorm = new Map<string, CourseRecord>();
  const mergedPrereqsByNorm = new Map<string, Set<string>>();
  const rank = (c: CourseRecord) => (c.approved ? 2 : isCourseInProgress(c) ? 1 : 0);

  for (const c of courses) {
    const norm = normalizeCodeKey(c.code);
    if (!norm) continue;

    // Merge prerequisites from every copy sharing this normalized code so an approved record
    // with empty prerequisites never erases the real prerequisites from the pensum copy.
    let prereqSet = mergedPrereqsByNorm.get(norm);
    if (!prereqSet) {
      prereqSet = new Set<string>();
      mergedPrereqsByNorm.set(norm, prereqSet);
    }
    for (const rawReq of c.prerequisites || []) {
      const cleanReq = String(rawReq ?? '').trim();
      if (cleanReq) prereqSet.add(cleanReq);
    }

    const prev = representativeByNorm.get(norm);
    if (!prev || rank(c) > rank(prev)) {
      representativeByNorm.set(norm, c);
    } else if (prev && !prev.name && c.name) {
      representativeByNorm.set(norm, { ...prev, name: c.name });
    }
  }

  // Build adjacency map: prerequisite normalized code (or equivalent alias) -> Set of dependent normalized codes
  const directChildrenByNorm = new Map<string, Set<string>>();
  for (const [depNorm] of representativeByNorm.entries()) {
    const mergedReqs = mergedPrereqsByNorm.get(depNorm);
    if (!mergedReqs || mergedReqs.size === 0) continue;
    for (const req of mergedReqs) {
      const reqTokens = extractPrereqNormTokens(req);
      const expandedReqs = expandEquivalentNormCodes(reqTokens);
      for (const reqKey of expandedReqs) {
        if (!reqKey || reqKey === depNorm) continue;
        let set = directChildrenByNorm.get(reqKey);
        if (!set) {
          set = new Set<string>();
          directChildrenByNorm.set(reqKey, set);
        }
        set.add(depNorm);
      }
    }
  }

  const result = new Map<string, CourseUnlockInfo>();

  for (const [startNorm, startCourse] of representativeByNorm.entries()) {
    // Direct dependents referencing this course or any of its equivalent codes
    const directNormSet = new Set<string>();
    const startExpanded = expandEquivalentNormCodes([startCourse.code]);
    for (const alias of startExpanded) {
      const children = directChildrenByNorm.get(alias);
      if (!children) continue;
      for (const childNorm of children) {
        if (childNorm !== startNorm && representativeByNorm.has(childNorm)) {
          directNormSet.add(childNorm);
        }
      }
    }

    // BFS/DFS across prerequisite graph for total transitive dependents
    const totalNormSet = new Set<string>();
    const stack = Array.from(directNormSet);
    while (stack.length > 0) {
      const currNorm = stack.pop()!;
      if (currNorm === startNorm || totalNormSet.has(currNorm)) continue;
      if (!representativeByNorm.has(currNorm)) continue;
      totalNormSet.add(currNorm);

      const currCourse = representativeByNorm.get(currNorm)!;
      const currExpanded = expandEquivalentNormCodes([currCourse.code]);
      for (const alias of currExpanded) {
        const nextChildren = directChildrenByNorm.get(alias);
        if (!nextChildren) continue;
        for (const nextNorm of nextChildren) {
          if (nextNorm !== startNorm && !totalNormSet.has(nextNorm)) {
            stack.push(nextNorm);
          }
        }
      }
    }

    const directCourses = Array.from(directNormSet)
      .map((n) => representativeByNorm.get(n)!)
      .sort(compareCoursesForUnlockDisplay);
    const totalCourses = Array.from(totalNormSet)
      .map((n) => representativeByNorm.get(n)!)
      .sort(compareCoursesForUnlockDisplay);
    const indirectCourses = totalCourses.filter(
      (c) => !directNormSet.has(normalizeCodeKey(c.code))
    );

    result.set(startNorm, {
      course: startCourse,
      normCode: startNorm,
      directCourses,
      totalCourses,
      indirectCourses,
      directCount: directCourses.length,
      totalCount: totalCourses.length,
      pendingDirectCount: directCourses.filter((c) => !isCourseApprovedOrPassed(c)).length,
      pendingTotalCount: totalCourses.filter((c) => !isCourseApprovedOrPassed(c)).length,
    });
  }

  return result;
}

function isFinalStageCapstone(c: CourseRecord, remainingPending: CourseRecord[]): boolean {
  const isCapstone =
    (c.courseType === 'practica' || c.courseType === 'unipersonal') && c.blockOrder >= 8;
  if (!isCapstone) return false;
  // Hold final PPS / graduation seminars until foundational trunk & earlier blocks (<= 6) are finished
  return remainingPending.some((other) => other.id !== c.id && other.blockOrder <= 6);
}

/**
 * Picks courses for a single period balancing Easy / Medium / Hard quotas while
 * strictly obeying UNAH pensum block progression (completing lower blocks first),
 * bottleneck prerequisite unlocking, and maximum UV per PAC.
 */
export function selectCoursesForPeriod(
  availableCourses: CourseRecord[],
  targetTotal: number,
  targetEasy: number,
  targetMedium: number,
  targetHard: number,
  unlockCounts?: Map<string, number>,
  maxUvPerPeriod = DEFAULT_UNAH_MAX_UV_PER_PERIOD
): CourseRecord[] {
  if (availableCourses.length === 0 || targetTotal <= 0) return [];

  const counts = unlockCounts ?? computePrerequisiteUnlockCount(availableCourses);
  const sortCandidates = (list: CourseRecord[]) =>
    [...list].sort((a, b) => {
      if (a.blockOrder !== b.blockOrder) return a.blockOrder - b.blockOrder;
      const ua = counts.get(normalizeCodeKey(a.code)) ?? 0;
      const ub = counts.get(normalizeCodeKey(b.code)) ?? 0;
      if (ua !== ub) return ub - ua;
      return a.code.localeCompare(b.code);
    });

  const sortedAll = sortCandidates(availableCourses);
  const minBlock = sortedAll[0].blockOrder;
  // Pensum window: prioritize courses within [minBlock, minBlock + 1] first so late-block electives/workshops don't jump ahead of Block 2/3
  const nearBlockPool = sortedAll.filter((c) => c.blockOrder <= minBlock + 1);
  const extendedPool = sortedAll.filter((c) => c.blockOrder > minBlock + 1);

  const chosen: CourseRecord[] = [];
  const chosenIds = new Set<string>();
  const chosenNormCodes = new Set<string>();
  let currentUv = 0;

  const canFitUv = (course: CourseRecord) =>
    chosen.length === 0 || currentUv + course.uv <= maxUvPerPeriod;

  const tryPickFromPool = (
    pool: CourseRecord[],
    diff: 'facil' | 'media' | 'dificil' | null,
    limit: number
  ) => {
    let taken = 0;
    for (const c of pool) {
      if (taken >= limit || chosen.length >= targetTotal) break;
      if (diff !== null && c.difficulty !== diff) continue;
      const norm = normalizeCodeKey(c.code);
      if (!chosenIds.has(c.id) && !chosenNormCodes.has(norm) && canFitUv(c)) {
        chosen.push(c);
        chosenIds.add(c.id);
        chosenNormCodes.add(norm);
        currentUv += c.uv;
        taken++;
      }
    }
    return taken;
  };

  // Pass 1: Fill Easy / Hard / Medium quotas strictly from current & immediate next pensum block
  const easyPicked = tryPickFromPool(nearBlockPool, 'facil', targetEasy);
  const hardPicked = tryPickFromPool(nearBlockPool, 'dificil', targetHard);
  const medPicked = tryPickFromPool(nearBlockPool, 'media', targetMedium);

  // Pass 2: If near blocks had different difficulty mix, fill remaining quota slots from near blocks first
  if (chosen.length < targetTotal) {
    tryPickFromPool(nearBlockPool, null, targetTotal - chosen.length);
  }

  // Pass 3: Only widen to later blocks if near blocks didn't have enough courses to fill targetTotal
  if (chosen.length < targetTotal && extendedPool.length > 0) {
    if (easyPicked < targetEasy) tryPickFromPool(extendedPool, 'facil', targetEasy - easyPicked);
    if (hardPicked < targetHard) tryPickFromPool(extendedPool, 'dificil', targetHard - hardPicked);
    if (medPicked < targetMedium) tryPickFromPool(extendedPool, 'media', targetMedium - medPicked);
    if (chosen.length < targetTotal) {
      tryPickFromPool(extendedPool, null, targetTotal - chosen.length);
    }
  }

  return chosen;
}

/**
 * Computes all prerequisite codes already satisfied prior to planning:
 * approved courses + active in-progress courses (projected passing >= 65% or ungraded 0),
 * including UNAH equivalent & elective fulfillment mappings.
 */
function getBaseSatisfiedNormCodes(allCourses: CourseRecord[]): Set<string> {
  const baseCodes = allCourses
    .filter(
      (c) => isCourseApprovedOrPassed(c) || (isCourseInProgress(c) && (c.grade === 0 || c.grade >= 65))
    )
    .map((c) => c.code);
  return expandEquivalentNormCodes(baseCodes);
}

/**
 * Generates an end-to-end multi-period study plan from strictly pending courses.
 * Approved and currently in-progress courses (and their UNAH pensum equivalents)
 * are accounted for as active foundation and NEVER included or repeated in future periods.
 */
export function generateStudyPlan(
  allCourses: CourseRecord[],
  config: PlanGenerationConfig
): GeneratedPeriodDraft[] {
  const maxUvPerPeriod = Math.max(8, config.maxUvPerPeriod ?? DEFAULT_UNAH_MAX_UV_PER_PERIOD);
  const knownCodes = new Set(allCourses.map((c) => normalizeCodeKey(c.code)));
  const completedCodes = getBaseSatisfiedNormCodes(allCourses);
  let remaining = getPendingCoursesForPlan(allCourses);

  if (remaining.length === 0) return [];

  const unlockCounts = computePrerequisiteUnlockCount(allCourses);
  const periods: GeneratedPeriodDraft[] = [];
  let currentYear = config.startYear;
  let currentPac = config.startPac;
  let safetyCounter = 0;

  while (remaining.length > 0 && safetyCounter < 24) {
    const rawEligible = config.respectPrerequisites
      ? remaining.filter(
          (c) =>
            getCourseUnmetPrerequisites(c, completedCodes, knownCodes).length === 0 &&
            !isFinalStageCapstone(c, remaining)
        )
      : remaining;

    const eligibleWithoutCapstoneHold = config.respectPrerequisites
      ? rawEligible.length > 0
        ? rawEligible
        : remaining.filter(
            (c) => getCourseUnmetPrerequisites(c, completedCodes, knownCodes).length === 0
          )
      : remaining;

    // Only unlock lowest-block cycle breaker if a genuine circular/orphan dependency blocks all remaining courses
    const pool =
      eligibleWithoutCapstoneHold.length > 0
        ? eligibleWithoutCapstoneHold
        : [...remaining].sort((a, b) => a.blockOrder - b.blockOrder).slice(0, 1);

    const selected = selectCoursesForPeriod(
      pool,
      config.defaultTotal,
      config.defaultEasy,
      config.defaultMedium,
      config.defaultHard,
      unlockCounts,
      maxUvPerPeriod
    );

    if (selected.length === 0) break;

    const label = formatPacLabel(currentYear, currentPac);
    const id = `${currentYear}-${currentPac}PAC-${safetyCounter + 1}`;

    periods.push({
      id,
      label,
      orderIndex: safetyCounter,
      targetTotal: config.defaultTotal,
      targetEasy: config.defaultEasy,
      targetMedium: config.defaultMedium,
      targetHard: config.defaultHard,
      courseIds: selected.map((c) => c.id),
      creationMode: 'auto',
      periodStartDate: getEstimatedUnahPacStartDate(currentYear, currentPac),
    });

    const selectedSet = new Set(selected.map((c) => c.id));
    for (const c of selected) {
      for (const eq of expandEquivalentNormCodes([c.code])) {
        completedCodes.add(eq);
      }
    }
    remaining = remaining.filter((c) => !selectedSet.has(c.id));

    const nxt = nextPac(currentYear, currentPac);
    currentYear = nxt.year;
    currentPac = nxt.pac;
    safetyCounter++;
  }

  return periods;
}

/**
 * Keeps all user-created manual periods intact and automatically generates
 * subsequent periods for any remaining unscheduled pending courses.
 */
export function completePlanAutomaticallyAfterManual(
  allCourses: CourseRecord[],
  existingPlans: StudyPlanPeriod[],
  config: Omit<PlanGenerationConfig, 'startYear' | 'startPac'> & {
    fallbackStartYear: number;
    fallbackStartPac: 1 | 2 | 3;
  }
): GeneratedPeriodDraft[] {
  const manualPlans = [...existingPlans]
    .filter((p) => p.creationMode === 'manual')
    .sort((a, b) => a.orderIndex - b.orderIndex);

  if (manualPlans.length === 0) {
    return generateStudyPlan(allCourses, {
      startYear: config.fallbackStartYear,
      startPac: config.fallbackStartPac,
      defaultTotal: config.defaultTotal,
      defaultEasy: config.defaultEasy,
      defaultMedium: config.defaultMedium,
      defaultHard: config.defaultHard,
      respectPrerequisites: config.respectPrerequisites,
      maxUvPerPeriod: config.maxUvPerPeriod,
    });
  }

  const maxUvPerPeriod = Math.max(8, config.maxUvPerPeriod ?? DEFAULT_UNAH_MAX_UV_PER_PERIOD);
  const courseById = new Map(allCourses.map((c) => [c.id, c]));
  const knownCodes = new Set(allCourses.map((c) => normalizeCodeKey(c.code)));
  const completedCodes = getBaseSatisfiedNormCodes(allCourses);
  const scheduledNorms = new Set<string>();

  const preservedDrafts: GeneratedPeriodDraft[] = manualPlans.map((p, idx) => {
    for (const cid of p.courseIds) {
      const c = courseById.get(cid);
      if (c) {
        scheduledNorms.add(normalizeCodeKey(c.code));
        for (const eq of expandEquivalentNormCodes([c.code])) {
          completedCodes.add(eq);
        }
      }
    }
    const parsed = extractYearAndPac(p.label);
    const defaultDate =
      parsed.year && parsed.pac
        ? getEstimatedUnahPacStartDate(parsed.year, parsed.pac)
        : undefined;
    return {
      id: p.id,
      label: p.label,
      orderIndex: idx,
      targetTotal: p.targetTotal,
      targetEasy: p.targetEasy,
      targetMedium: p.targetMedium,
      targetHard: p.targetHard,
      courseIds: p.courseIds,
      creationMode: 'manual',
      periodStartDate: p.periodStartDate || defaultDate,
      notes: p.notes || '',
    };
  });

  let remaining = getPendingCoursesForPlan(allCourses).filter(
    (c) => !scheduledNorms.has(normalizeCodeKey(c.code))
  );
  if (remaining.length === 0) {
    return preservedDrafts;
  }

  const lastManual = manualPlans[manualPlans.length - 1];
  const lastParsed = extractYearAndPac(lastManual.label);
  const nextStart =
    lastParsed.year && lastParsed.pac
      ? nextPac(lastParsed.year, lastParsed.pac)
      : { year: config.fallbackStartYear, pac: config.fallbackStartPac };

  const unlockCounts = computePrerequisiteUnlockCount(allCourses);
  let currentYear = nextStart.year;
  let currentPac = nextStart.pac;
  let orderIndex = preservedDrafts.length;
  let safetyCounter = 0;

  while (remaining.length > 0 && safetyCounter < 24) {
    const rawEligible = config.respectPrerequisites
      ? remaining.filter(
          (c) =>
            getCourseUnmetPrerequisites(c, completedCodes, knownCodes).length === 0 &&
            !isFinalStageCapstone(c, remaining)
        )
      : remaining;

    const eligibleWithoutCapstoneHold = config.respectPrerequisites
      ? rawEligible.length > 0
        ? rawEligible
        : remaining.filter(
            (c) => getCourseUnmetPrerequisites(c, completedCodes, knownCodes).length === 0
          )
      : remaining;

    const pool =
      eligibleWithoutCapstoneHold.length > 0
        ? eligibleWithoutCapstoneHold
        : [...remaining].sort((a, b) => a.blockOrder - b.blockOrder).slice(0, 1);

    const selected = selectCoursesForPeriod(
      pool,
      config.defaultTotal,
      config.defaultEasy,
      config.defaultMedium,
      config.defaultHard,
      unlockCounts,
      maxUvPerPeriod
    );

    if (selected.length === 0) break;

    preservedDrafts.push({
      id: `${currentYear}-${currentPac}PAC-AUTO-${safetyCounter + 1}`,
      label: formatPacLabel(currentYear, currentPac),
      orderIndex,
      targetTotal: config.defaultTotal,
      targetEasy: config.defaultEasy,
      targetMedium: config.defaultMedium,
      targetHard: config.defaultHard,
      courseIds: selected.map((c) => c.id),
      creationMode: 'auto',
      periodStartDate: getEstimatedUnahPacStartDate(currentYear, currentPac),
    });

    const selectedSet = new Set(selected.map((c) => c.id));
    for (const c of selected) {
      for (const eq of expandEquivalentNormCodes([c.code])) {
        completedCodes.add(eq);
      }
    }
    remaining = remaining.filter((c) => !selectedSet.has(c.id));

    const nxt = nextPac(currentYear, currentPac);
    currentYear = nxt.year;
    currentPac = nxt.pac;
    orderIndex++;
    safetyCounter++;
  }

  return preservedDrafts;
}

/**
 * Rebuilds/updates an existing study plan in-place while accounting for approved &
 * currently in-progress classes, preventing duplicates/equivalents, and obeying pensum rules.
 */
export function refreshStudyPlanKeepingStructure(
  allCourses: CourseRecord[],
  existingPlans: StudyPlanPeriod[],
  respectPrerequisites = true,
  maxUvPerPeriod = DEFAULT_UNAH_MAX_UV_PER_PERIOD
): GeneratedPeriodDraft[] {
  const firstPeriod = existingPlans[0];
  const derivedStart = getDefaultNextPeriodFromCourses(allCourses);
  let startYear = derivedStart.year;
  let startPac: 1 | 2 | 3 = derivedStart.pac;

  if (firstPeriod) {
    const yMatch = firstPeriod.label.match(/(20\d{2})/);
    const parsedYear = yMatch ? Number(yMatch[1]) : derivedStart.year;
    let parsedPac: 1 | 2 | 3 = 1;
    if (/III/i.test(firstPeriod.label)) parsedPac = 3;
    else if (/II/i.test(firstPeriod.label)) parsedPac = 2;

    // Only keep firstPeriod's start label if it isn't older than the active/next PAC
    if (
      parsedYear > derivedStart.year ||
      (parsedYear === derivedStart.year && parsedPac >= derivedStart.pac)
    ) {
      startYear = parsedYear;
      startPac = parsedPac;
    }
  }

  return generateStudyPlan(allCourses, {
    startYear,
    startPac,
    defaultTotal: firstPeriod?.targetTotal ?? 4,
    defaultEasy: firstPeriod?.targetEasy ?? 2,
    defaultMedium: firstPeriod?.targetMedium ?? 1,
    defaultHard: firstPeriod?.targetHard ?? 1,
    respectPrerequisites,
    maxUvPerPeriod,
  });
}

export function getCompletedCodesBeforePeriod(
  allCourses: CourseRecord[],
  plans: StudyPlanPeriod[],
  targetOrderIndex: number
): Set<string> {
  const courseMap = new Map(allCourses.map((c) => [c.id, c]));
  const completed = getBaseSatisfiedNormCodes(allCourses);

  for (const p of plans) {
    if (p.orderIndex < targetOrderIndex) {
      for (const cid of p.courseIds) {
        const course = courseMap.get(cid);
        if (course) {
          for (const eq of expandEquivalentNormCodes([course.code])) {
            completed.add(eq);
          }
        }
      }
    }
  }

  return completed;
}

/**
 * Removes every approved, in-progress, or equivalent-fulfilled course ID from
 * the given study plan periods, deduplicating across periods. Periods that had
 * courses before stripping and become empty are dropped automatically.
 */
export function stripNonPendingFromPlans(
  plans: StudyPlanPeriod[],
  allCourses: CourseRecord[]
): StudyPlanPeriod[] {
  if (plans.length === 0) return [];
  const pendingCourses = getPendingCoursesForPlan(allCourses);
  const pendingById = new Map(pendingCourses.map((c) => [c.id, c]));
  const seenNorm = new Set<string>();

  return [...plans]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((p) => {
      const hadCourses = p.courseIds.length > 0;
      const cleanedIds: string[] = [];
      for (const cid of p.courseIds) {
        const pending = pendingById.get(cid);
        if (!pending) continue;
        const norm = normalizeCodeKey(pending.code);
        if (seenNorm.has(norm)) continue;
        seenNorm.add(norm);
        cleanedIds.push(cid);
      }
      if (hadCourses && cleanedIds.length === 0) {
        return null;
      }
      return {
        ...p,
        courseIds: cleanedIds,
      };
    })
    .filter((p): p is StudyPlanPeriod => p !== null)
    .map((p, idx) => ({ ...p, orderIndex: idx }));
}

/**
 * Eliminates any approved, currently in-progress, or equivalent-fulfilled classes
 * from the personal study plan and recalculates periods around the remaining pending classes
 * while strictly validating pensum prerequisites.
 */
export function reconcileStudyPlanWithCourses(
  ownerId: string,
  allCourses: CourseRecord[],
  existingPlans: StudyPlanPeriod[],
  options?: { forceRebuild?: boolean; respectPrerequisites?: boolean; maxUvPerPeriod?: number }
): StudyPlanPeriod[] {
  if (existingPlans.length === 0) return [];

  const pendingCourses = getPendingCoursesForPlan(allCourses);
  if (pendingCourses.length === 0) {
    return [];
  }

  const pendingById = new Map(pendingCourses.map((c) => [c.id, c]));
  const hasManualPeriods = existingPlans.some((p) => p.creationMode === 'manual');

  // Never overwrite user-created manual periods with automatic rebuilds:
  // only strip courses that are no longer pending (e.g. approved or now in progress).
  if (hasManualPeriods) {
    return stripNonPendingFromPlans(existingPlans, allCourses);
  }

  const respectPrereqs = options?.respectPrerequisites ?? true;
  const knownCodes = new Set(allCourses.map((c) => normalizeCodeKey(c.code)));
  const scheduledSeenNorm = new Set<string>();
  let needsRebuild = Boolean(options?.forceRebuild);

  if (!needsRebuild) {
    const runningCompleted = getBaseSatisfiedNormCodes(allCourses);
    const orderedPlans = [...existingPlans].sort((a, b) => a.orderIndex - b.orderIndex);
    for (const p of orderedPlans) {
      if (p.courseIds.length === 0) {
        needsRebuild = true;
        break;
      }
      const periodCourses: CourseRecord[] = [];
      for (const cid of p.courseIds) {
        const pendingCourse = pendingById.get(cid);
        if (!pendingCourse) {
          needsRebuild = true;
          break;
        }
        const norm = normalizeCodeKey(pendingCourse.code);
        if (scheduledSeenNorm.has(norm)) {
          needsRebuild = true;
          break;
        }
        if (
          respectPrereqs &&
          getCourseUnmetPrerequisites(pendingCourse, runningCompleted, knownCodes).length > 0
        ) {
          needsRebuild = true;
          break;
        }
        scheduledSeenNorm.add(norm);
        periodCourses.push(pendingCourse);
      }
      if (needsRebuild) break;
      for (const pc of periodCourses) {
        for (const eq of expandEquivalentNormCodes([pc.code])) {
          runningCompleted.add(eq);
        }
      }
    }
  }

  if (!needsRebuild) {
    return existingPlans;
  }

  const rebuilt = refreshStudyPlanKeepingStructure(
    allCourses,
    existingPlans,
    respectPrereqs,
    options?.maxUvPerPeriod ?? DEFAULT_UNAH_MAX_UV_PER_PERIOD
  );

  return rebuilt.map((d) => ({
    id: d.id,
    ownerId,
    label: d.label,
    orderIndex: d.orderIndex,
    targetTotal: d.targetTotal,
    targetEasy: d.targetEasy,
    targetMedium: d.targetMedium,
    targetHard: d.targetHard,
    courseIds: d.courseIds,
    creationMode: d.creationMode ?? 'auto',
    periodStartDate: d.periodStartDate,
    notes: d.notes,
  }));
}
