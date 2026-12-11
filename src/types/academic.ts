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

