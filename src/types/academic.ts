export type DifficultyLevel = 'facil' | 'media' | 'dificil';
export type CourseType = 'asignatura' | 'taller' | 'practica' | 'unipersonal';
export type TrayectoriaAvatarMode = 'carnet' | 'custom' | 'faculty';

export interface Art140Areas {
  cientifico: number;
  cultural: number;
  deportivo: number;
  social: number;
}

export const EMPTY_ART140_HOURS: Art140Areas = {
  cientifico: 0,
  cultural: 0,
  deportivo: 0,
  social: 0,
};

export interface VoaeActivityRecord {
  id: string;
  ownerId: string;
  title: string;
  ambit: string;
  hours: number;
  status: string;
  date: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  careerName: string;
  facultyName?: string;
  facultyImageUrl?: string;
  careerLogoUrl?: string;
  carnetImageUrl?: string;
  studentAccountNumber?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  unahLinked?: boolean;
  registroLinked?: boolean;
  campusLinked?: boolean;
  unahLastSyncAt?: string;
  registroLastSyncAt?: string;
  campusLastSyncAt?: string;
  qrProfileUrl?: string;
  trayectoriaAvatarMode?: TrayectoriaAvatarMode;
  trayectoriaAvatarUrl?: string;
  art140Hours?: Art140Areas;
  art140LastSyncAt?: string;
  voaeLinked?: boolean;
  autoSyncEnabled?: boolean;
  lastSyncSummary?: string;
}

export interface CourseRecord {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  uv: number;
  courseType?: CourseType;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  prerequisites: string[];
  blockOrder: number;
  approved: boolean;
  grade: number;
  approvedPeriod: string;
  campusSummary?: string;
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

export function inferCourseType(name: string, explicit?: string): CourseType {
  if (
    explicit === 'taller' ||
    explicit === 'practica' ||
    explicit === 'unipersonal' ||
    explicit === 'asignatura'
  ) {
    return explicit;
  }
  const lower = (name || '').toLowerCase();
  if (lower.includes('unipersonal')) return 'unipersonal';
  if (lower.includes('taller')) return 'taller';
  if (
    lower.includes('práctica') ||
    lower.includes('practica') ||
    lower.includes('pps') ||
    lower.includes('pasantía') ||
    lower.includes('pasantia') ||
    lower.includes('internado') ||
    lower.includes('servicio social')
  ) {
    return 'practica';
  }
  return 'asignatura';
}

export function getCourseTypeLabel(type?: CourseType): string {
  if (type === 'taller') return 'Taller';
  if (type === 'practica') return 'Práctica';
  if (type === 'unipersonal') return 'Unipersonal';
  return 'Asignatura';
}

export function extractYearAndPac(label: string): { year: number | null; pac: 1 | 2 | 3 | null } {
  const yearMatch = label.match(/(20\d{2}|19\d{2})/);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  const upper = label.toUpperCase();
  let pac: 1 | 2 | 3 | null = null;
  if (/\bIII\b|3\s*PAC|PAC\s*3|TERCER/.test(upper)) pac = 3;
  else if (/\bII\b|2\s*PAC|PAC\s*2|SEGUND/.test(upper)) pac = 2;
  else if (/\bI\b|1\s*PAC|PAC\s*1|PRIMER/.test(upper)) pac = 1;
  return { year, pac };
}

export function parseUnahPeriodSortKey(label: string): number {
  const { year, pac } = extractYearAndPac(label);
  return (year ?? 9999) * 10 + (pac ?? 9);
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
  return (
    !c.approved &&
    (c.grade > 0 ||
      c.approvedPeriod.trim().length > 0 ||
      (c.campusSummary || '').trim().length > 0)
  );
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
