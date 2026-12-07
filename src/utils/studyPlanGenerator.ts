import { isCourseInProgress, type CourseRecord, type StudyPlanPeriod } from '../types/academic';

export interface PlanGenerationConfig {
  startYear: number;
  startPac: 1 | 2 | 3;
  defaultTotal: number;
  defaultEasy: number;
  defaultMedium: number;
  defaultHard: number;
  respectPrerequisites: boolean;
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

function normalizeCodeKey(code: string): string {
  return code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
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

export function getCourseUnmetPrerequisites(
  course: CourseRecord,
  completedCodes: Set<string>
): string[] {
  const normalizedCompleted = new Set(Array.from(completedCodes).map(normalizeCodeKey));
  return course.prerequisites.filter((req) => !normalizedCompleted.has(normalizeCodeKey(req)));
}

/**
 * Computes how many pending courses each course unlocks directly or transitively,
 * helping prioritize bottleneck prerequisite courses when building balanced periods.
 */
function computePrerequisiteUnlockCount(courses: CourseRecord[]): Map<string, number> {
  const childrenByCode = new Map<string, string[]>();
  for (const c of courses) {
    for (const req of c.prerequisites) {
      const k = normalizeCodeKey(req);
      const list = childrenByCode.get(k) ?? [];
      list.push(normalizeCodeKey(c.code));
      childrenByCode.set(k, list);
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

/**
 * Picks courses for a single period balancing Easy / Medium / Hard quotas,
 * prioritizing earlier blocks and courses that unlock prerequisites.
 */
export function selectCoursesForPeriod(
  availableCourses: CourseRecord[],
  targetTotal: number,
  targetEasy: number,
  targetMedium: number,
  targetHard: number,
  unlockCounts?: Map<string, number>
): CourseRecord[] {
  const counts = unlockCounts ?? computePrerequisiteUnlockCount(availableCourses);
  const sorted = [...availableCourses].sort((a, b) => {
    if (a.blockOrder !== b.blockOrder) return a.blockOrder - b.blockOrder;
    const ua = counts.get(normalizeCodeKey(a.code)) ?? 0;
    const ub = counts.get(normalizeCodeKey(b.code)) ?? 0;
    if (ua !== ub) return ub - ua;
    return a.code.localeCompare(b.code);
  });

  const chosen: CourseRecord[] = [];
  const chosenIds = new Set<string>();
  const chosenNormCodes = new Set<string>();

  const pickByDifficulty = (diff: 'facil' | 'media' | 'dificil', count: number) => {
    let taken = 0;
    for (const c of sorted) {
      if (taken >= count || chosen.length >= targetTotal) break;
      const norm = normalizeCodeKey(c.code);
      if (!chosenIds.has(c.id) && !chosenNormCodes.has(norm) && c.difficulty === diff) {
        chosen.push(c);
        chosenIds.add(c.id);
        chosenNormCodes.add(norm);
        taken++;
      }
    }
  };

  pickByDifficulty('facil', targetEasy);
  pickByDifficulty('dificil', targetHard);
  pickByDifficulty('media', targetMedium);

  if (chosen.length < targetTotal) {
    for (const c of sorted) {
      if (chosen.length >= targetTotal) break;
      const norm = normalizeCodeKey(c.code);
      if (!chosenIds.has(c.id) && !chosenNormCodes.has(norm)) {
        chosen.push(c);
        chosenIds.add(c.id);
        chosenNormCodes.add(norm);
      }
    }
  }

  return chosen;
}

/**
 * Generates an end-to-end multi-period study plan from strictly pending courses.
 * Approved and currently in-progress ("cursadas o aprobadas") courses are NEVER included or repeated.
 */
export function generateStudyPlan(
  allCourses: CourseRecord[],
  config: PlanGenerationConfig
): GeneratedPeriodDraft[] {
  const completedOrActive = allCourses.filter((c) => c.approved || isCourseInProgress(c));
  const completedCodes = new Set(completedOrActive.map((c) => c.code.toUpperCase()));
  const blockedNormCodes = new Set(completedOrActive.map((c) => normalizeCodeKey(c.code)));

  // Deduplicate pending courses by normalized code so no class can ever repeat
  const seenPending = new Set<string>();
  let remaining = allCourses.filter((c) => {
    if (c.approved || isCourseInProgress(c)) return false;
    const norm = normalizeCodeKey(c.code);
    if (blockedNormCodes.has(norm) || seenPending.has(norm)) return false;
    seenPending.add(norm);
    return true;
  });

  if (remaining.length === 0) return [];

  const unlockCounts = computePrerequisiteUnlockCount(allCourses);
  const periods: GeneratedPeriodDraft[] = [];
  let currentYear = config.startYear;
  let currentPac = config.startPac;
  let safetyCounter = 0;

  while (remaining.length > 0 && safetyCounter < 24) {
    const eligible = config.respectPrerequisites
      ? remaining.filter((c) => getCourseUnmetPrerequisites(c, completedCodes).length === 0)
      : remaining;

    // If cyclic or missing prerequisite codes in uploaded pensum block progress, unlock lowest blockOrder
    const pool =
      eligible.length > 0
        ? eligible
        : [...remaining].sort((a, b) => a.blockOrder - b.blockOrder).slice(0, config.defaultTotal);

    const selected = selectCoursesForPeriod(
      pool,
      config.defaultTotal,
      config.defaultEasy,
      config.defaultMedium,
      config.defaultHard,
      unlockCounts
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
      completedCodes.add(c.code.toUpperCase());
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
 * Rebuilds/updates an existing study plan in-place while removing any courses
 * already approved or currently in progress, preventing any duplicates, and
 * respecting prerequisite order across periods.
 */
export function refreshStudyPlanKeepingStructure(
  allCourses: CourseRecord[],
  existingPlans: StudyPlanPeriod[],
  respectPrerequisites = true
): GeneratedPeriodDraft[] {
  const firstPeriod = existingPlans[0];
  let startYear = 2027;
  let startPac: 1 | 2 | 3 = 1;
  if (firstPeriod) {
    const yMatch = firstPeriod.label.match(/(20\d{2})/);
    if (yMatch) startYear = Number(yMatch[1]);
    if (/III/i.test(firstPeriod.label)) startPac = 3;
    else if (/II/i.test(firstPeriod.label)) startPac = 2;
    else startPac = 1;
  }

  return generateStudyPlan(allCourses, {
    startYear,
    startPac,
    defaultTotal: firstPeriod?.targetTotal ?? 4,
    defaultEasy: firstPeriod?.targetEasy ?? 2,
    defaultMedium: firstPeriod?.targetMedium ?? 1,
    defaultHard: firstPeriod?.targetHard ?? 1,
    respectPrerequisites,
  });
}

export function getCompletedCodesBeforePeriod(
  allCourses: CourseRecord[],
  plans: StudyPlanPeriod[],
  targetOrderIndex: number
): Set<string> {
  const courseMap = new Map(allCourses.map((c) => [c.id, c]));
  const completed = new Set(
    allCourses
      .filter((c) => c.approved || isCourseInProgress(c))
      .map((c) => c.code.toUpperCase())
  );

  for (const p of plans) {
    if (p.orderIndex < targetOrderIndex) {
      for (const cid of p.courseIds) {
        const course = courseMap.get(cid);
        if (course) {
          completed.add(course.code.toUpperCase());
        }
      }
    }
  }

  return completed;
}

/**
 * Eliminates any approved or currently in-progress ("ya cursadas / en curso") classes
 * from the personal study plan and recalculates periods around the remaining pending classes.
 */
export function reconcileStudyPlanWithCourses(
  ownerId: string,
  allCourses: CourseRecord[],
  existingPlans: StudyPlanPeriod[],
  options?: { forceRebuild?: boolean; respectPrerequisites?: boolean }
): StudyPlanPeriod[] {
  if (existingPlans.length === 0) return [];

  const blockedNorm = new Set(
    allCourses
      .filter((c) => c.approved || isCourseInProgress(c))
      .map((c) => normalizeCodeKey(c.code))
  );
  const seenPending = new Set<string>();
  const pendingCourses = allCourses.filter((c) => {
    if (c.approved || isCourseInProgress(c)) return false;
    const norm = normalizeCodeKey(c.code);
    if (blockedNorm.has(norm) || seenPending.has(norm)) return false;
    seenPending.add(norm);
    return true;
  });

  if (pendingCourses.length === 0) {
    return [];
  }

  const pendingById = new Map(pendingCourses.map((c) => [c.id, c]));
  const scheduledSeenNorm = new Set<string>();
  let needsRebuild = Boolean(options?.forceRebuild);

  if (!needsRebuild) {
    for (const p of existingPlans) {
      if (p.courseIds.length === 0) {
        needsRebuild = true;
        break;
      }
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
        scheduledSeenNorm.add(norm);
      }
      if (needsRebuild) break;
    }
  }

  if (!needsRebuild) {
    return existingPlans;
  }

  const rebuilt = refreshStudyPlanKeepingStructure(
    allCourses,
    existingPlans,
    options?.respectPrerequisites ?? true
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

