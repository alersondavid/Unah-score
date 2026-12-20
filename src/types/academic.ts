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

export type EnrollmentMovementType =
  | 'matricula'
  | 'laboratorio'
  | 'reposicion'
  | 'reposicion_actividad'
  | 'actividad'
  | 'adicion_cancelacion'
  | 'abono'
  | 'otro';

export type EnrollmentPaymentStatus = 'pagado' | 'pendiente' | 'exonerado';

export interface AccountStatementEntry {
  id: string;
  ownerId: string;
  period: string;
  concept: string;
  movementType: EnrollmentMovementType;
  amount: number;
  status: EnrollmentPaymentStatus;
  courseCodes: string[];
  courseCount: number;
  totalUv: number;
  receiptNumber: string;
  paymentBank: string;
  date: string;
  notes?: string;
  createdAt: string;
}

export interface HistoricalCourseAttempt {
  code: string;
  name: string;
  uv: number;
  grade: number;
  period: string;
  observation: 'RPB' | 'ABD' | 'NSP' | 'REP';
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
  historicalFailedAttempts?: HistoricalCourseAttempt[];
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
  instructorName?: string;
}

export interface PensumCheckCourseCopy {
  code: string;
  name: string;
  uv: number;
  courseType?: CourseType;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  prerequisites: string[];
  blockOrder: number;
}

export interface PensumCheckSnapshot {
  savedAt: string;
  careerName: string;
  facultyName?: string;
  courses: PensumCheckCourseCopy[];
}

export type StudyPlanCreationMode = 'auto' | 'manual';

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
  creationMode?: StudyPlanCreationMode;
  periodStartDate?: string;
  notes?: string;
}

export interface AcademicStats {
  totalCourses: number;
  approvedCourses: number;
  pendingCourses: number;
  totalUv: number;
  approvedUv: number;
  /** Official UNAH Global Index: Σ(Nota × UV) ÷ Σ(UV), rounded to 2 decimals */
  weightedAverage: number;
  /** Numerator Σ(Nota × UV) of the official UNAH Global Index */
  globalWeightedPoints: number;
  /** Denominator Σ(UV) of the official UNAH Global Index (approved + historical failed attempts) */
  globalEvaluatedUv: number;
  /** Count of historical failed/abandoned/NSP attempts included in the UNAH Global Index */
  historicalFailedCount: number;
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

export function getUnahPeriodRank(label?: string): number | null {
  if (!label || !label.trim()) return null;
  const { year, pac } = extractYearAndPac(label);
  if (year === null || pac === null) return null;
  return year * 10 + pac;
}

export function getCurrentUnahPacLabel(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const pac = month <= 4 ? 'I' : month <= 8 ? 'II' : 'III';
  return `${year} - ${pac} PAC`;
}

export function getNextUnahPacLabel(currentLabel?: string): string {
  const { year, pac } = extractYearAndPac(currentLabel || '');
  if (year !== null && pac !== null) {
    if (pac === 1) return `${year} - II PAC`;
    if (pac === 2) return `${year} - III PAC`;
    return `${year + 1} - I PAC`;
  }
  return getCurrentUnahPacLabel();
}

function roundUnahTwoDecimals(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function summarizeFailedAttemptsForUnahIndex(
  failedAttempts: HistoricalCourseAttempt[] = []
): { weightedPoints: number; totalUv: number; count: number } {
  const seen = new Set<string>();
  let weightedPoints = 0;
  let totalUv = 0;
  let count = 0;

  for (const att of failedAttempts) {
    if (!att || att.uv <= 0) continue;
    const normCode = (att.code || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const normPeriod = (att.period || '').trim().toUpperCase();
    const clampedGrade = Math.min(64, Math.max(0, Math.round(Number(att.grade) || 0)));
    const key = `${normCode}|${normPeriod}|${clampedGrade}|${att.observation}`;
    if (seen.has(key)) continue;
    seen.add(key);

    weightedPoints += clampedGrade * att.uv;
    totalUv += att.uv;
    count += 1;
  }

  return { weightedPoints, totalUv, count };
}

export function computeAcademicStats(
  courses: CourseRecord[],
  failedAttempts: HistoricalCourseAttempt[] = []
): AcademicStats {
  const totalCourses = courses.length;
  const approvedList = courses.filter((c) => c.approved && c.grade >= 65);
  const pendingList = courses.filter((c) => !c.approved);

  const totalUv = courses.reduce((sum, c) => sum + c.uv, 0);
  const approvedUv = approvedList.reduce((sum, c) => sum + c.uv, 0);
  const approvedWeightedSum = approvedList.reduce((sum, c) => sum + c.grade * c.uv, 0);

  const failedSummary = summarizeFailedAttemptsForUnahIndex(failedAttempts);
  const globalWeightedPoints = approvedWeightedSum + failedSummary.weightedPoints;
  const globalEvaluatedUv = approvedUv + failedSummary.totalUv;
  const weightedAverage =
    globalEvaluatedUv > 0 ? roundUnahTwoDecimals(globalWeightedPoints / globalEvaluatedUv) : 0;
  const progressPercent = totalUv > 0 ? (approvedUv / totalUv) * 100 : 0;

  return {
    totalCourses,
    approvedCourses: approvedList.length,
    pendingCourses: pendingList.length,
    totalUv,
    approvedUv,
    weightedAverage,
    globalWeightedPoints,
    globalEvaluatedUv,
    historicalFailedCount: failedSummary.count,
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

export function computeProjectedPeriodStats(
  courses: CourseRecord[],
  failedAttempts: HistoricalCourseAttempt[] = []
): ProjectedPeriodStats {
  const approvedList = courses.filter((c) => c.approved && c.grade >= 65);
  const inProgressCourses = courses.filter(isCourseInProgress);
  const gradedCourses = inProgressCourses.filter((c) => c.grade > 0);

  const approvedUv = approvedList.reduce((sum, c) => sum + c.uv, 0);
  const approvedWeighted = approvedList.reduce((sum, c) => sum + c.grade * c.uv, 0);
  const failedSummary = summarizeFailedAttemptsForUnahIndex(failedAttempts);

  const officialEvaluatedUv = approvedUv + failedSummary.totalUv;
  const officialWeightedSum = approvedWeighted + failedSummary.weightedPoints;
  const officialGeneralIndex =
    officialEvaluatedUv > 0
      ? roundUnahTwoDecimals(officialWeightedSum / officialEvaluatedUv)
      : 0;

  const enrolledUv = inProgressCourses.reduce((sum, c) => sum + c.uv, 0);
  const inProgressUv = gradedCourses.reduce((sum, c) => sum + c.uv, 0);
  const inProgressWeighted = gradedCourses.reduce((sum, c) => sum + c.grade * c.uv, 0);
  const currentPeriodIndex =
    inProgressUv > 0 ? roundUnahTwoDecimals(inProgressWeighted / inProgressUv) : 0;

  const combinedUv = officialEvaluatedUv + inProgressUv;
  const projectedGeneralIndex =
    combinedUv > 0
      ? roundUnahTwoDecimals((officialWeightedSum + inProgressWeighted) / combinedUv)
      : 0;

  const generalIndexDelta =
    officialEvaluatedUv > 0 && inProgressUv > 0
      ? roundUnahTwoDecimals(projectedGeneralIndex - officialGeneralIndex)
      : 0;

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

const SPANISH_NAME_LOWER_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'mc']);

export function formatInstructorAsLic(raw?: string): string {
  const input = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!input) return '';

  const segments = input
    .split(/\s*[\/;|]\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean);

  const formattedSegments = segments
    .map((segment) => {
      let cleaned = segment
        .replace(/^(?:docente|catedr[aá]tic[oa]|tutor(?:a)?|instructor(?:a)?)\s*[:\-]?\s*/i, '')
        .replace(/^(?:lic(?:enciado|enciada|da)?|prof(?:esor|esora|a)?)\.?\s+/i, '')
        .replace(/^(?:dr|dra|ing|msc|mgtr|arq|abg)\.?\s+/i, '')
        .trim();

      if (!cleaned) return '';

      const lettersOnly = cleaned.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, '');
      const hasLower = /[a-záéíóúñü]/.test(lettersOnly);
      const isAllCaps = lettersOnly.length >= 2 && !hasLower;

      if (isAllCaps) {
        cleaned = cleaned
          .split(/\s+/)
          .map((word, idx) => {
            const lower = word.toLocaleLowerCase('es-HN');
            if (idx > 0 && SPANISH_NAME_LOWER_PARTICLES.has(lower)) {
              return lower;
            }
            return lower.charAt(0).toLocaleUpperCase('es-HN') + lower.slice(1);
          })
          .join(' ');
      }

      return `Lic. ${cleaned}`;
    })
    .filter(Boolean);

  return formattedSegments.join(' / ').slice(0, 120);
}

export function getComplexityTierLabel(score: number): string {
  if (score >= 8) return 'Alta Complejidad (8–10/10)';
  if (score >= 6) return 'Complejidad Exigente (6–7/10)';
  if (score >= 4) return 'Complejidad Intermedia (4–5/10)';
  return 'Baja Complejidad (1–3/10)';
}

export function evaluateCourseDifficultyAndComplexity(input: {
  code?: string;
  name: string;
  uv?: number;
  blockOrder?: number;
  prerequisites?: string[];
  courseType?: CourseType;
}): {
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
} {
  const codeUpper = (input.code || '').trim().toUpperCase();
  const nameLower = (input.name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const uv = Math.max(1, Math.min(12, Math.round(Number(input.uv) || 4)));
  const blockOrder = Math.max(1, Math.min(20, Math.round(Number(input.blockOrder) || 1)));
  const prereqCount = Array.isArray(input.prerequisites) ? input.prerequisites.length : 0;
  const cType = inferCourseType(input.name, input.courseType);

  // High-complexity STEM / analytical / clinical / quantitative / capstone courses
  if (
    /calculo|ecuaciones\s+diferenciales|termodinamica|mecanica|electromagnetismo|estatica|dinamica|resistencia\s+de\s+materiales|fisica\s+(?:general|moderna|ii|iii)|quimica\s+organica|bioquimica|anatomia|fisiologia|patologia|farmacologia|cirugia|endodoncia|estructura\s+de\s+datos|algoritmos|compiladores|inteligencia\s+artificial|econometria|macroeconomia\s+ii|costos|auditoria|contabilidad\s+(?:superior|ii|iii)|estadistica\s+(?:ii|inferencial|aplicada)|metodologia\s+de\s+la\s+investigacion|seminario\s+de\s+investigacion/.test(
      nameLower
    )
  ) {
    const score = Math.min(10, 7 + (prereqCount >= 2 ? 1 : 0) + (uv >= 5 ? 1 : 0));
    return {
      difficulty: 'dificil',
      difficultyScore: score,
      difficultyReason:
        'Alta complejidad analítica, cuantitativa o científico-técnica con elevada carga de estudio.',
    };
  }

  // Capstone practice / supervised practice
  if (cType === 'practica' || /practica\s+profesional|internado\s+rotatorio|clinica\s+integral/.test(nameLower)) {
    const score = Math.min(10, 7 + (uv >= 6 ? 1 : 0) + (blockOrder >= 6 ? 1 : 0));
    return {
      difficulty: 'dificil',
      difficultyScore: score,
      difficultyReason:
        'Práctica profesional o clínica supervisada de bloque superior con alta exigencia operativa.',
    };
  }

  // Foundational quantitative / math / finance / programming / research
  if (
    /matematica|geometria|trigonometria|algebra|estadistica|probabilidad|fisica|quimica|biologia|programacion|base\s+de\s+datos|redes|contabilidad|finanzas|economia|investigacion|diseno\s+estructural|analisis\s+/.test(
      nameLower
    ) ||
    /^MM-|^FS-|^QQ-/.test(codeUpper)
  ) {
    const score = Math.min(9, 6 + (prereqCount >= 2 ? 1 : 0) + (uv >= 5 ? 1 : 0) + (blockOrder >= 5 ? 1 : 0));
    return {
      difficulty: score >= 7 ? 'dificil' : 'media',
      difficultyScore: score,
      difficultyReason:
        score >= 7
          ? 'Exige dominio lógico-cuantitativo continuo, resolución de problemas y evaluación exigente.'
          : 'Carga cuantitativa o técnica intermedia con evaluación progresiva.',
    };
  }

  // General studies / humanities / entry-level formative courses
  if (
    /^EG-|^FF-101|^HH-101|^SC-101|^PA-101/.test(codeUpper) ||
    /espanol\s+general|filosofia|historia\s+de\s+honduras|sociologia|educacion\s+fisica|deportes|musica|apreciacion\s+artistica|orientacion|etiquetas?|etica\s+general|introduccion\s+a\s+la\s+pedagogia|desarrollo\s+humano/.test(
      nameLower
    )
  ) {
    const score = prereqCount > 0 ? 3 : 2;
    return {
      difficulty: 'facil',
      difficultyScore: score,
      difficultyReason:
        'Asignatura de formación general o introductoria con carga conceptual accesible.',
    };
  }

  // Languages, workshops, pedagogy, management, law, social sciences
  if (
    cType === 'taller' ||
    cType === 'unipersonal' ||
    prereqCount >= 2 ||
    blockOrder >= 5 ||
    uv >= 5
  ) {
    const score = Math.min(8, 4 + (prereqCount >= 2 ? 1 : 0) + (blockOrder >= 6 ? 1 : 0) + (uv >= 5 ? 1 : 0));
    return {
      difficulty: score >= 7 ? 'dificil' : 'media',
      difficultyScore: score,
      difficultyReason:
        score >= 7
          ? 'Complejidad avanzada por secuencia de requisitos y nivel superior en el pensum.'
          : 'Complejidad intermedia por aplicación práctica, proyecto o continuidad curricular.',
    };
  }

  // Remaining light 1-3 UV electives or introductory seminars
  if (uv <= 3 && prereqCount === 0 && blockOrder <= 2) {
    return {
      difficulty: 'facil',
      difficultyScore: 3,
      difficultyReason: 'Baja carga horaria y sin prerrequisitos previos en el plan de estudio.',
    };
  }

  return {
    difficulty: 'media',
    difficultyScore: Math.min(6, 4 + (prereqCount > 0 ? 1 : 0) + (blockOrder >= 4 ? 1 : 0)),
    difficultyReason: 'Complejidad académica estándar conforme a su ubicación y carga en el pensum.',
  };
}

export type CourseImportanceLevel = 'importante' | 'relleno';

export interface CourseImportanceAnalysis {
  level: CourseImportanceLevel;
  label: string;
  shortLabel: string;
  priorityScore: number;
  unlockedCount: number;
  reason: string;
  focusTip: string;
}

const GENERAL_FILLER_PREFIXES = new Set([
  'EG',
  'EL',
  'OPT',
  'OP',
  'RR',
  'ART',
  'EA',
  'MU',
  'TE',
  'EF',
]);

function normalizeCourseCodeForMatch(raw: string): string {
  return (raw || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function extractCodePrefix(raw: string): string {
  const match = (raw || '').trim().toUpperCase().match(/^([A-Z]{2,5})/);
  return match ? match[1] : '';
}

function normalizeAsciiLower(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function detectDominantCareerPrefix(courses: CourseRecord[]): string {
  const counts = new Map<string, number>();
  for (const c of courses) {
    const prefix = extractCodePrefix(c.code);
    if (!prefix || GENERAL_FILLER_PREFIXES.has(prefix)) continue;
    // Skip universal UNAH general studies prefixes when counting dominant career prefix
    if (prefix === 'FF' || prefix === 'HH' || prefix === 'SC' || prefix === 'IN') continue;
    counts.set(prefix, (counts.get(prefix) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [prefix, count] of counts.entries()) {
    if (count > bestCount) {
      best = prefix;
      bestCount = count;
    }
  }
  return bestCount >= 3 ? best : '';
}

export function analyzePensumImportance(
  courses: CourseRecord[],
  careerName?: string
): Map<string, CourseImportanceAnalysis> {
  const result = new Map<string, CourseImportanceAnalysis>();
  const careerLower = normalizeAsciiLower(careerName || '');
  const dominantPrefix = detectDominantCareerPrefix(courses);

  // Count how many downstream courses depend on each course as a prerequisite
  const unlockedCountByNorm = new Map<string, number>();
  for (const c of courses) {
    const seen = new Set<string>();
    for (const prereq of c.prerequisites || []) {
      const norm = normalizeCourseCodeForMatch(prereq);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        unlockedCountByNorm.set(norm, (unlockedCountByNorm.get(norm) || 0) + 1);
      }
    }
  }

  const isHumanitiesLettersCareer = /letras|espanol|filosofia|historia|sociologia|lenguas|ingles|artes|musica|deporte|educacion fisica/.test(
    careerLower
  );

  for (const course of courses) {
    const normCode = normalizeCourseCodeForMatch(course.code);
    const codeUpper = (course.code || '').trim().toUpperCase();
    const prefix = extractCodePrefix(codeUpper);
    const nameLower = normalizeAsciiLower(course.name);
    const cType = inferCourseType(course.name, course.courseType);
    const unlockedCount = unlockedCountByNorm.get(normCode) || 0;
    const uv = Math.max(0, Number(course.uv) || 0);
    const blockOrder = Math.max(1, Number(course.blockOrder) || 1);

    // 1. Explicit electives / general-education filler patterns in UNAH curricula
    const isExplicitElective =
      /^EL-|^OPT-|^OP-|^RR-|^ART-|^EA-|^MU-|^TE-|^EF-/.test(codeUpper) ||
      /\belectiva\b|\boptativa\b|arte y deporte|educacion fisica|deportes?\b|apreciacion artistica|apreciacion musical|\bmusica\b|\bdanza\b|\bteatro\b|\bfolklore\b|\bpintura\b|\bajedrez\b|natacion|voleibol|futbol|baloncesto|etiqueta|protocolo|relaciones humanas|desarrollo personal|cultura general|orientacion universitaria|educacion ambiental|formacion general/.test(
        nameLower
      );

    const isGeneralStudiesCore =
      /^EG-/.test(codeUpper) ||
      /^FF-?101\b/.test(codeUpper) ||
      /^HH-?101\b/.test(codeUpper) ||
      /^SC-?101\b/.test(codeUpper) ||
      /^IN-?10[12]\b/.test(codeUpper) ||
      /espanol general|filosofia general|\bfilosofia\b|historia de honduras|sociologia general|\bsociologia\b|ingles i\b|ingles ii\b|ingles general|etica general/.test(
        nameLower
      );

    // Career-specific overrides (e.g., Philosophy is core in a Philosophy career, English in Languages)
    const protectedByCareerName =
      isHumanitiesLettersCareer &&
      ((/filosofia/.test(careerLower) && /filosofia|^FF-/.test(`${nameLower} ${codeUpper}`)) ||
        (/historia/.test(careerLower) && /historia|^HH-/.test(`${nameLower} ${codeUpper}`)) ||
        (/sociologia/.test(careerLower) && /sociologia|^SC-/.test(`${nameLower} ${codeUpper}`)) ||
        (/letras|espanol/.test(careerLower) && /espanol|^EG-/.test(`${nameLower} ${codeUpper}`)) ||
        (/ingles|lenguas/.test(careerLower) && /ingles|^IN-/.test(`${nameLower} ${codeUpper}`)) ||
        (/arte|musica/.test(careerLower) && /arte|musica|^ART-|^MU-/.test(`${nameLower} ${codeUpper}`)) ||
        (/deporte|educacion fisica/.test(careerLower) &&
          /deporte|educacion fisica|^EF-|^RR-/.test(`${nameLower} ${codeUpper}`)));

    const isCapstoneOrPractice =
      cType === 'practica' ||
      cType === 'taller' ||
      cType === 'unipersonal' ||
      /practica profesional|seminario de investigacion|metodologia de la investigacion|tesis|internado|clinica integral|diseno curricular|proyecto/.test(
        nameLower
      );

    const isDominantCareerCourse = Boolean(dominantPrefix && prefix === dominantPrefix);

    const isQuantitativeOrProfessionalCore =
      /calculo|ecuaciones|algebra|estadistica|fisica|quimica|biologia|anatomia|fisiologia|patologia|farmacologia|programacion|algoritmos|estructura de datos|base de datos|redes|contabilidad|finanzas|auditoria|economia|presupuesto|derecho|procesal|penal|civil|mercantil|administracion|planificacion|pedagogia|didactica|evaluacion educativa|psicologia|neuro|circuitos|mecanica|termodinamica|estructuras|topografia/.test(
        nameLower
      );

    let level: CourseImportanceLevel = 'importante';
    let reason = '';
    let focusTip = '';
    let priorityScore = 65;

    if (isExplicitElective && !protectedByCareerName && unlockedCount === 0) {
      level = 'relleno';
      priorityScore = 20 + Math.min(15, uv * 3);
      reason =
        'Electiva o formación complementaria (relleno) fuera del núcleo técnico de la carrera.';
      focusTip =
        'Resuélvela con eficiencia y entregas puntuales; no le restes horas de estudio a tus clases troncales.';
    } else if (isGeneralStudiesCore && !protectedByCareerName && unlockedCount === 0) {
      level = 'relleno';
      priorityScore = 25 + Math.min(15, uv * 3);
      reason =
        'Asignatura de estudios generales (relleno obligatorio UNAH) que no bloquea materias avanzadas.';
      focusTip =
        'Aprovéchala para sumar buena nota al índice sin sacrificar el tiempo profundo de tus clases de carrera.';
    } else if (
      !isCapstoneOrPractice &&
      !isDominantCareerCourse &&
      !isQuantitativeOrProfessionalCore &&
      unlockedCount === 0 &&
      course.prerequisites.length === 0 &&
      blockOrder <= 2 &&
      uv <= 3
    ) {
      level = 'relleno';
      priorityScore = 30;
      reason =
        'Materia introductoria complementaria de baja carga UV y sin cadena de prerrequisitos.';
      focusTip =
        'Cúrsala como acompañamiento para equilibrar un período cargado con clases troncales.';
    } else {
      level = 'importante';
      const diffScore = Math.max(1, Math.min(10, Number(course.difficultyScore) || 5));
      priorityScore = Math.min(
        100,
        55 +
          Math.min(20, unlockedCount * 7) +
          (isCapstoneOrPractice ? 15 : 0) +
          (isDominantCareerCourse ? 8 : 0) +
          (uv >= 5 ? 6 : uv >= 4 ? 3 : 0) +
          (diffScore >= 7 ? 8 : 0)
      );

      if (isCapstoneOrPractice) {
        reason =
          'Unidad profesionalizante clave (taller, práctica o cierre de carrera) esencial para tu perfil de egreso.';
        focusTip =
          'Enfoque máximo: dedica bloques fijos semanales, cuida cada avance y documenta tus entregas.';
      } else if (unlockedCount >= 2) {
        reason = `Asignatura troncal crítica: es requisito directo de ${unlockedCount} clases futuras del pensum.`;
        focusTip = `Prioridad alta: aprobarla a la primera evita atrasar ${unlockedCount} materias de la carrera.`;
      } else if (unlockedCount === 1) {
        reason =
          'Asignatura troncal de la carrera con continuidad directa hacia el siguiente nivel del pensum.';
        focusTip =
          'Asigna mayor enfoque semanal para dominar sus bases y habilitar el siguiente bloque sin retrasos.';
      } else if (isDominantCareerCourse) {
        reason =
          'Asignatura disciplinar propia de tu carrera que construye las competencias profesionales centrales.';
        focusTip =
          'Enfoca aquí tus mejores horas de estudio y práctica activa para consolidar dominio profesional.';
      } else {
        reason =
          'Materia base fundamental para el desempeño técnico y analítico en tu área profesional.';
        focusTip =
          'Prioriza la comprensión profunda y ejercicios prácticos por encima de las clases de relleno.';
      }
    }

    result.set(course.id, {
      level,
      label: level === 'importante' ? 'Importante de la carrera' : 'De relleno / General',
      shortLabel: level === 'importante' ? 'Importante' : 'Relleno',
      priorityScore,
      unlockedCount,
      reason,
      focusTip,
    });
  }

  return result;
}

export interface StudyFocusSummary {
  importantTotal: number;
  fillerTotal: number;
  importantPending: number;
  fillerPending: number;
  importantInProgress: number;
  fillerInProgress: number;
  importantUv: number;
  fillerUv: number;
  topFocusCourses: Array<{
    course: CourseRecord;
    analysis: CourseImportanceAnalysis;
    inProgress: boolean;
  }>;
  activeFillerCourses: CourseRecord[];
  headline: string;
  recommendation: string;
}

export function buildStudyFocusRecommendations(
  courses: CourseRecord[],
  careerName?: string
): StudyFocusSummary {
  const analysisMap = analyzePensumImportance(courses, careerName);

  let importantTotal = 0;
  let fillerTotal = 0;
  let importantPending = 0;
  let fillerPending = 0;
  let importantInProgress = 0;
  let fillerInProgress = 0;
  let importantUv = 0;
  let fillerUv = 0;

  const approvedNorm = new Set(
    courses.filter((c) => c.approved).map((c) => normalizeCourseCodeForMatch(c.code))
  );

  const inProgressImportant: Array<{
    course: CourseRecord;
    analysis: CourseImportanceAnalysis;
    inProgress: boolean;
  }> = [];
  const activeFillerCourses: CourseRecord[] = [];
  const nextEligibleImportant: Array<{
    course: CourseRecord;
    analysis: CourseImportanceAnalysis;
    inProgress: boolean;
  }> = [];

  for (const course of courses) {
    const analysis = analysisMap.get(course.id);
    if (!analysis) continue;
    const inProg = isCourseInProgress(course);

    if (analysis.level === 'importante') {
      importantTotal += 1;
      importantUv += course.uv || 0;
      if (!course.approved) importantPending += 1;
      if (inProg) {
        importantInProgress += 1;
        inProgressImportant.push({ course, analysis, inProgress: true });
      } else if (!course.approved) {
        const prereqsMet = (course.prerequisites || []).every((p) =>
          approvedNorm.has(normalizeCourseCodeForMatch(p))
        );
        if (prereqsMet) {
          nextEligibleImportant.push({ course, analysis, inProgress: false });
        }
      }
    } else {
      fillerTotal += 1;
      fillerUv += course.uv || 0;
      if (!course.approved) fillerPending += 1;
      if (inProg) {
        fillerInProgress += 1;
        activeFillerCourses.push(course);
      }
    }
  }

  const sortPriority = (
    a: { course: CourseRecord; analysis: CourseImportanceAnalysis; inProgress: boolean },
    b: { course: CourseRecord; analysis: CourseImportanceAnalysis; inProgress: boolean }
  ) => {
    // At-risk in-progress core classes (<65%) jump to the very top
    const aRisk = a.inProgress && a.course.grade < 65 ? 1 : 0;
    const bRisk = b.inProgress && b.course.grade < 65 ? 1 : 0;
    if (aRisk !== bRisk) return bRisk - aRisk;
    if (a.analysis.priorityScore !== b.analysis.priorityScore) {
      return b.analysis.priorityScore - a.analysis.priorityScore;
    }
    if (a.analysis.unlockedCount !== b.analysis.unlockedCount) {
      return b.analysis.unlockedCount - a.analysis.unlockedCount;
    }
    return a.course.blockOrder - b.course.blockOrder || b.course.uv - a.course.uv;
  };

  inProgressImportant.sort(sortPriority);
  nextEligibleImportant.sort(sortPriority);

  const topFocusCourses =
    inProgressImportant.length > 0
      ? inProgressImportant.slice(0, 4)
      : nextEligibleImportant.slice(0, 4);

  let headline = 'Prioriza tus clases troncales sobre las de relleno';
  let recommendation =
    'Dedica entre 75% y 80% de tu tiempo de estudio a las asignaturas importantes de la carrera y resuelve las de relleno de forma ágil para mantener alto tu índice.';

  if (inProgressImportant.length > 0 && activeFillerCourses.length > 0) {
    const riskCore = inProgressImportant.filter((i) => i.course.grade < 65);
    headline = `Enfoca el 75–80% de tu estudio en tus ${inProgressImportant.length} ${
      inProgressImportant.length === 1 ? 'clase importante' : 'clases importantes'
    } en curso`;
    recommendation =
      riskCore.length > 0
        ? `Tienes ${riskCore.length} ${
            riskCore.length === 1 ? 'clase importante' : 'clases importantes'
          } aún por debajo del 65% mientras cursas ${activeFillerCourses.length} de relleno. Prioriza primero tus troncales para no retrasar tu pensum y maneja las generales con entregas puntuales.`
        : `Actualmente combinas ${inProgressImportant.length} troncales con ${activeFillerCourses.length} de relleno. Concentra tus sesiones de estudio profundo en las importantes y usa las generales para asegurar puntaje rápido.`;
  } else if (inProgressImportant.length > 0) {
    headline = `Período de alta exigencia: ${inProgressImportant.length} ${
      inProgressImportant.length === 1 ? 'clase importante' : 'clases importantes'
    } activas`;
    recommendation =
      'Todas tus clases activas pertenecen al núcleo de la carrera. Distribuye tus horas empezando por las que desbloquean más materias o tienen mayor peso en UV.';
  } else if (activeFillerCourses.length > 0) {
    headline = 'Actualmente cursas solo clases de relleno / generales';
    recommendation =
      'Aprovéchalas para impulsar tu índice global sin sobrecargarte, y en tu próxima matrícula prioriza incorporar las clases importantes habilitadas de tu carrera.';
  } else if (nextEligibleImportant.length > 0) {
    headline = `${nextEligibleImportant.length} clases importantes habilitadas para tu próxima matrícula`;
    recommendation =
      'Prioriza estas asignaturas troncales en tu siguiente período PAC y acompáñalas con 1 clase de relleno solo para equilibrar la carga semanal.';
  }

  return {
    importantTotal,
    fillerTotal,
    importantPending,
    fillerPending,
    importantInProgress,
    fillerInProgress,
    importantUv,
    fillerUv,
    topFocusCourses,
    activeFillerCourses,
    headline,
    recommendation,
  };
}


