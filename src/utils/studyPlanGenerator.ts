import { extractYearAndPac, isCourseInProgress, type CourseRecord, type StudyPlanPeriod } from '../types/academic';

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
}

export const DEFAULT_UNAH_MAX_UV_PER_PERIOD = 22;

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
  ['EG011', 'EG101'], // Español General (código anterior y código vigente UNAH)
];

const ELECTIVE_FULFILLMENT_GROUPS: ReadonlyArray<{
  placeholder: string;
  candidates: ReadonlyArray<string>;
}> = [
  {
    placeholder: 'ELLE1', // Electiva Lenguas Extranjeras
    candidates: ['IN101', 'IN102', 'IN103', 'FR101', 'FR102', 'IT101', 'AL101', 'PT101'],
  },
  {
    placeholder: 'ELCN1', // Electiva Campo de las Ciencias Naturales
    candidates: ['BI121', 'BI130', 'FS100', 'FS104', 'QQ100', 'QQ103', 'BL101', 'EA101'],
  },
  {
    placeholder: 'ELAD1', // Electiva Arte y Deporte
    candidates: ['AD101', 'AD102', 'DE101', 'AR101', 'MU101', 'DP101', 'TE101'],
  },
  {
    placeholder: 'ELHU1', // Electiva Campo de las Humanidades
    candidates: ['AN101', 'LF101', 'EO101', 'HR101', 'CS101'],
  },
];

/**
 * Expands any set of course codes with official UNAH equivalent & elective-fulfillment codes.
 */
export function expandEquivalentNormCodes(codes: Iterable<string>): Set<string> {
  const expanded = new Set<string>();
  for (const raw of codes) {
    const norm = normalizeCodeKey(raw);
    if (!norm) continue;
    expanded.add(norm);
    for (const group of BIDIRECTIONAL_UNAH_EQUIVALENTS) {
      if (group.includes(norm)) {
        for (const eq of group) expanded.add(eq);
      }
    }
    for (const el of ELECTIVE_FULFILLMENT_GROUPS) {
      if (el.candidates.includes(norm)) {
        expanded.add(el.placeholder);
      }
    }
  }
  return expanded;
}

/**
 * Computes which pending pensum codes are already covered by an approved or
 * in-progress course (either via official code equivalence, elective slot fulfillment,
 * or exact normalized course name match like EG-011 -> EG-101 Español General).
 */
export function getCoveredPendingNormCodes(allCourses: CourseRecord[]): Map<string, CourseRecord> {
  const coveredBy = new Map<string, CourseRecord>();
  const activeOrApproved = allCourses.filter((c) => c.approved || isCourseInProgress(c));

  const activeTitles = new Map<string, CourseRecord>();
  const activeNorms = new Map<string, CourseRecord>();
  for (const c of activeOrApproved) {
    const norm = normalizeCodeKey(c.code);
    if (norm) activeNorms.set(norm, c);
    const title = normalizeCourseTitleKey(c.name);
    if (title.length >= 4 && !activeTitles.has(title)) {
      activeTitles.set(title, c);
    }
  }

  for (const c of allCourses) {
    if (c.approved || isCourseInProgress(c)) continue;
    const norm = normalizeCodeKey(c.code);
    if (!norm) continue;

    // 1. Direct normalized code match (duplicate entry in workspace)
    if (activeNorms.has(norm)) {
      coveredBy.set(norm, activeNorms.get(norm)!);
      continue;
    }

    // 2. Bidirectional code equivalence (e.g., EG-011 <-> EG-101)
    let matchedSource: CourseRecord | undefined;
    for (const group of BIDIRECTIONAL_UNAH_EQUIVALENTS) {
      if (group.includes(norm)) {
        for (const candidate of group) {
          if (activeNorms.has(candidate)) {
            matchedSource = activeNorms.get(candidate);
            break;
          }
        }
      }
      if (matchedSource) break;
    }
    if (matchedSource) {
      coveredBy.set(norm, matchedSource);
      continue;
    }

    // 3. Elective placeholder fulfillment (e.g., IN-101 -> EL-LE1)
    for (const el of ELECTIVE_FULFILLMENT_GROUPS) {
      if (el.placeholder === norm) {
        for (const cand of el.candidates) {
          if (activeNorms.has(cand)) {
            matchedSource = activeNorms.get(cand);
            break;
          }
        }
      }
      if (matchedSource) break;
    }
    if (matchedSource) {
      coveredBy.set(norm, matchedSource);
      continue;
    }

    // 4. Exact course title match (e.g., ESPANOL GENERAL == Español General)
    const title = normalizeCourseTitleKey(c.name);
    if (title.length >= 4 && activeTitles.has(title)) {
      coveredBy.set(norm, activeTitles.get(title)!);
    }
  }

  return coveredBy;
}

/**
 * Returns strictly pending courses according to UNAH pensum rules:
 * excludes approved courses, currently in-progress courses, and any pensum
 * equivalents/elective placeholders already covered by approved or in-progress courses.
 */
export function getPendingCoursesForPlan(allCourses: CourseRecord[]): CourseRecord[] {
  const coveredMap = getCoveredPendingNormCodes(allCourses);
  const blockedNorms = new Set<string>();
  for (const c of allCourses) {
    if (c.approved || isCourseInProgress(c)) {
      blockedNorms.add(normalizeCodeKey(c.code));
    }
  }
  for (const key of coveredMap.keys()) {
    blockedNorms.add(key);
  }

  const seenPending = new Set<string>();
  return allCourses.filter((c) => {
    if (c.approved || isCourseInProgress(c)) return false;
    const norm = normalizeCodeKey(c.code);
    if (!norm || blockedNorms.has(norm) || seenPending.has(norm)) return false;
    seenPending.add(norm);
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
  const inProgress = allCourses.filter(isCourseInProgress);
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
    .filter((c) => c.approved || (isCourseInProgress(c) && (c.grade === 0 || c.grade >= 65)))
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

  const respectPrereqs = options?.respectPrerequisites ?? true;
  const knownCodes = new Set(allCourses.map((c) => normalizeCodeKey(c.code)));
  const pendingById = new Map(pendingCourses.map((c) => [c.id, c]));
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
  }));
}
