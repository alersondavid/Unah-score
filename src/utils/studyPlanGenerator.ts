import type { CourseRecord, StudyPlanPeriod } from '../types/academic';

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
  return course.prerequisites.filter((req) => !completedCodes.has(req.toUpperCase()));
}

/**
 * Picks courses for a single period balancing Easy / Medium / Hard quotas.
 */
export function selectCoursesForPeriod(
  availableCourses: CourseRecord[],
  targetTotal: number,
  targetEasy: number,
  targetMedium: number,
  targetHard: number
): CourseRecord[] {
  const sorted = [...availableCourses].sort((a, b) => {
    if (a.blockOrder !== b.blockOrder) return a.blockOrder - b.blockOrder;
    return a.code.localeCompare(b.code);
  });

  const chosen: CourseRecord[] = [];
  const chosenIds = new Set<string>();

  const pickByDifficulty = (diff: 'facil' | 'media' | 'dificil', count: number) => {
    let taken = 0;
    for (const c of sorted) {
      if (taken >= count || chosen.length >= targetTotal) break;
      if (!chosenIds.has(c.id) && c.difficulty === diff) {
        chosen.push(c);
        chosenIds.add(c.id);
        taken++;
      }
    }
  };

  // Prioritize explicit Easy and Hard selections, then Medium
  pickByDifficulty('facil', targetEasy);
  pickByDifficulty('dificil', targetHard);
  pickByDifficulty('media', targetMedium);

  // Fill remaining slots up to targetTotal if a difficulty bucket ran short
  if (chosen.length < targetTotal) {
    for (const c of sorted) {
      if (chosen.length >= targetTotal) break;
      if (!chosenIds.has(c.id)) {
        chosen.push(c);
        chosenIds.add(c.id);
      }
    }
  }

  return chosen;
}

/**
 * Generates an end-to-end multi-period study plan from all pending courses.
 */
export function generateStudyPlan(
  allCourses: CourseRecord[],
  config: PlanGenerationConfig
): GeneratedPeriodDraft[] {
  const completedCodes = new Set(
    allCourses.filter((c) => c.approved).map((c) => c.code.toUpperCase())
  );
  let remaining = allCourses.filter((c) => !c.approved);

  if (remaining.length === 0) return [];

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
      config.defaultHard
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

export function getCompletedCodesBeforePeriod(
  allCourses: CourseRecord[],
  plans: StudyPlanPeriod[],
  targetOrderIndex: number
): Set<string> {
  const courseMap = new Map(allCourses.map((c) => [c.id, c]));
  const completed = new Set(
    allCourses.filter((c) => c.approved).map((c) => c.code.toUpperCase())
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
