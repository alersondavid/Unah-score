export type DifficultyLevel = 'facil' | 'media' | 'dificil';

export interface UserProfile {
  uid: string;
  displayName: string;
  careerName: string;
  facultyName?: string;
  facultyImageUrl?: string;
  qrProfileUrl?: string;
}

export interface CourseRecord {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  uv: number;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  prerequisites: string[];
  blockOrder: number;
  approved: boolean;
  grade: number;
  approvedPeriod: string;
}

export interface StudyPlanPeriod {
  id: string;
  ownerId: string;
  label: string;
  orderIndex: number;
  targetTotal: number;
  targetEasy: number;
  targetMedium: number;
  targetHard: number;
  courseIds: string[];
}

export interface AcademicStats {
  totalCourses: number;
  approvedCourses: number;
  pendingCourses: number;
  totalUv: number;
  approvedUv: number;
  weightedAverage: number;
  progressPercent: number;
  easyApproved: number;
  easyPending: number;
  mediumApproved: number;
  mediumPending: number;
  hardApproved: number;
  hardPending: number;
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `ITEM-${Date.now()}`;
}

export function computeAcademicStats(courses: CourseRecord[]): AcademicStats {
  const totalCourses = courses.length;
  const approvedList = courses.filter((c) => c.approved && c.grade >= 65);
  const pendingList = courses.filter((c) => !c.approved);

  const totalUv = courses.reduce((sum, c) => sum + c.uv, 0);
  const approvedUv = approvedList.reduce((sum, c) => sum + c.uv, 0);
  const weightedSum = approvedList.reduce((sum, c) => sum + c.grade * c.uv, 0);
  const weightedAverage = approvedUv > 0 ? weightedSum / approvedUv : 0;
  const progressPercent = totalUv > 0 ? (approvedUv / totalUv) * 100 : 0;

  return {
    totalCourses,
    approvedCourses: approvedList.length,
    pendingCourses: pendingList.length,
    totalUv,
    approvedUv,
    weightedAverage,
    progressPercent,
    easyApproved: approvedList.filter((c) => c.difficulty === 'facil').length,
    easyPending: pendingList.filter((c) => c.difficulty === 'facil').length,
    mediumApproved: approvedList.filter((c) => c.difficulty === 'media').length,
    mediumPending: pendingList.filter((c) => c.difficulty === 'media').length,
    hardApproved: approvedList.filter((c) => c.difficulty === 'dificil').length,
    hardPending: pendingList.filter((c) => c.difficulty === 'dificil').length,
  };
}

export function isCourseInProgress(c: CourseRecord): boolean {
  return !c.approved && (c.grade > 0 || c.approvedPeriod.trim().length > 0);
}

export interface ProjectedPeriodStats {
  inProgressCourses: CourseRecord[];
  enrolledUv: number;
  inProgressUv: number;
  gradedCount: number;
  currentPeriodIndex: number;
  officialGeneralIndex: number;
  projectedGeneralIndex: number;
  generalIndexDelta: number;
  passingCount: number;
  atRiskCount: number;
  ungradedCount: number;
  activePeriodLabel: string;
}

export function computeProjectedPeriodStats(courses: CourseRecord[]): ProjectedPeriodStats {
  const approvedList = courses.filter((c) => c.approved && c.grade >= 65);
  const inProgressCourses = courses.filter(isCourseInProgress);
  const gradedCourses = inProgressCourses.filter((c) => c.grade > 0);

  const approvedUv = approvedList.reduce((sum, c) => sum + c.uv, 0);
  const approvedWeighted = approvedList.reduce((sum, c) => sum + c.grade * c.uv, 0);
  const officialGeneralIndex = approvedUv > 0 ? approvedWeighted / approvedUv : 0;

  const enrolledUv = inProgressCourses.reduce((sum, c) => sum + c.uv, 0);
  const inProgressUv = gradedCourses.reduce((sum, c) => sum + c.uv, 0);
  const inProgressWeighted = gradedCourses.reduce((sum, c) => sum + c.grade * c.uv, 0);
  const currentPeriodIndex = inProgressUv > 0 ? inProgressWeighted / inProgressUv : 0;

  const combinedUv = approvedUv + inProgressUv;
  const projectedGeneralIndex =
    combinedUv > 0 ? (approvedWeighted + inProgressWeighted) / combinedUv : 0;

  const generalIndexDelta =
    approvedUv > 0 && inProgressUv > 0 ? projectedGeneralIndex - officialGeneralIndex : 0;

  const activePeriodLabel =
    inProgressCourses.find((c) => c.approvedPeriod.trim())?.approvedPeriod.trim() ||
    'Período en curso';

  return {
    inProgressCourses,
    enrolledUv,
    inProgressUv,
    gradedCount: gradedCourses.length,
    currentPeriodIndex,
    officialGeneralIndex,
    projectedGeneralIndex,
    generalIndexDelta,
    passingCount: gradedCourses.filter((c) => c.grade >= 65).length,
    atRiskCount: gradedCourses.filter((c) => c.grade < 65).length,
    ungradedCount: inProgressCourses.filter((c) => c.grade <= 0).length,
    activePeriodLabel,
  };
}

export function getDifficultyLabel(d: DifficultyLevel): string {
  if (d === 'facil') return 'Fácil';
  if (d === 'dificil') return 'Difícil';
  return 'Media';
}
