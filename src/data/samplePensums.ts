import { inferCourseType, type CourseType, type DifficultyLevel } from '../types/academic';
import {
  PEDAGOGIA_PROFESIONALIZANTES,
  PEDAGOGIA_TRUNK_COURSES,
} from './pedagogiaProfesionalizantes';
import {
  ING_SISTEMAS_FULL,
  ING_CIVIL_FULL,
  ADM_EMPRESAS_FULL,
  CONTADURIA_FULL,
  CIENCIAS_ESPACIALES_FULL,
} from './unahEngineeringEconCurricula';
import {
  MEDICINA_FULL,
  DERECHO_FULL,
  PSICOLOGIA_FULL,
  MATEMATICA_FULL,
  QUIMICA_FARMACIA_FULL,
  ODONTOLOGIA_FULL,
} from './unahHealthSocialSciCurricula';

export interface SampleCourseSeed {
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

export interface SamplePensum {
  id: string;
  facultyId:
    | 'humanidades'
    | 'ingenieria'
    | 'economicas'
    | 'medicas'
    | 'juridicas'
    | 'sociales'
    | 'ciencias'
    | 'quimica'
    | 'odontologia'
    | 'espaciales';
  careerName: string;
  faculty: string;
  keywords: string[];
  codePrefixes: string[];
  totalUv: number;
  courses: SampleCourseSeed[];
}

function buildPedagogiaCourses(codes: string[]): SampleCourseSeed[] {
  const byCode = new Map(PEDAGOGIA_PROFESIONALIZANTES.map((c) => [c.code, c]));
  const selected = codes
    .map((code) => byCode.get(code))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map(({ orientation: _o, ...seed }) => ({
      ...seed,
      courseType: inferCourseType(seed.name, seed.courseType),
    }));
  const trunk = PEDAGOGIA_TRUNK_COURSES.map((c) => ({
    ...c,
    courseType: inferCourseType(c.name, c.courseType),
  }));
  const combined = [...trunk, ...selected];
  if (!combined.some((c) => c.code === 'PA-605U')) {
    combined.push({
      code: 'PA-605U',
      name: 'Seminario Unipersonal de Innovación Educativa',
      uv: 3,
      courseType: 'unipersonal',
      difficulty: 'media',
      difficultyScore: 5,
      difficultyReason: 'Trabajo unipersonal dirigido de investigación aplicada previo a graduación.',
      prerequisites: ['PA-603'],
      blockOrder: 9,
    });
  }
  return combined;
}

const PEDAGOGIA_ADMON_COURSES = buildPedagogiaCourses([
  'PA-216', 'PA-118', 'PA-119', 'PA-120', 'PA-121', 'PA-205',
  'PA-202', 'PA-204', 'PA-207', 'PA-209', 'PA-211', 'PA-217', 'PA-601',
  'PA-206', 'PA-208', 'PA-210', 'PA-215', 'PA-218', 'PA-122', 'PA-602',
  'PA-214', 'PA-123', 'PA-603', 'PA-604',
]);

const PEDAGOGIA_ORIENTACION_COURSES = buildPedagogiaCourses([
  'PA-120', 'PA-122', 'PA-121', 'PA-123', 'PA-301', 'PA-302',
  'PA-119', 'PA-303', 'PA-304', 'PA-305', 'PA-308', 'PA-307', 'PA-601',
  'PA-306', 'PA-118', 'PA-309', 'PA-310', 'PA-207', 'PA-215', 'PA-602',
  'PA-205', 'PA-316', 'PA-603', 'PA-604',
]);

export const SAMPLE_PENSUMS: SamplePensum[] = [
  {
    id: 'pedagogia-admon-unah',
    facultyId: 'humanidades',
    careerName: 'Licenciatura en Pedagogía — Administración y Planeamiento (UNAH-Cortés)',
    faculty: 'Facultad de Humanidades y Artes',
    keywords: ['pedagogia', 'administracion educativa', 'planeamiento', 'humanidades', 'educacion'],
    codePrefixes: ['PA'],
    totalUv: PEDAGOGIA_ADMON_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: PEDAGOGIA_ADMON_COURSES,
  },
  {
    id: 'pedagogia-orientacion-unah',
    facultyId: 'humanidades',
    careerName: 'Licenciatura en Pedagogía — Orientación Educativa (UNAH-Cortés)',
    faculty: 'Facultad de Humanidades y Artes',
    keywords: ['orientacion educativa', 'pedagogia orientacion', 'humanidades'],
    codePrefixes: ['PA'],
    totalUv: PEDAGOGIA_ORIENTACION_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: PEDAGOGIA_ORIENTACION_COURSES,
  },
  {
    id: 'ing-sistemas-unah',
    facultyId: 'ingenieria',
    careerName: 'Ingeniería en Sistemas Computacionales',
    faculty: 'Facultad de Ingeniería',
    keywords: ['ingenieria en sistemas', 'ingenieria en sistemas computacionales', 'sistemas', 'computacion', 'software', 'ingenieria'],
    codePrefixes: ['IS'],
    totalUv: ING_SISTEMAS_FULL.reduce((s, c) => s + c.uv, 0),
    courses: ING_SISTEMAS_FULL,
  },
  {
    id: 'ing-civil-unah',
    facultyId: 'ingenieria',
    careerName: 'Ingeniería Civil',
    faculty: 'Facultad de Ingeniería',
    keywords: ['ingenieria civil', 'civil', 'estructuras', 'construccion'],
    codePrefixes: ['IC'],
    totalUv: ING_CIVIL_FULL.reduce((s, c) => s + c.uv, 0),
    courses: ING_CIVIL_FULL,
  },
  {
    id: 'adm-empresas-unah',
    facultyId: 'economicas',
    careerName: 'Licenciatura en Administración y Generación de Empresas',
    faculty: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    keywords: ['administracion de empresas', 'administracion y generacion de empresas', 'administracion', 'gerencia', 'economicas', 'mercadotecnia'],
    codePrefixes: ['AGE', 'DMC'],
    totalUv: ADM_EMPRESAS_FULL.reduce((s, c) => s + c.uv, 0),
    courses: ADM_EMPRESAS_FULL,
  },
  {
    id: 'contaduria-finanzas-unah',
    facultyId: 'economicas',
    careerName: 'Licenciatura en Contaduría Pública y Finanzas',
    faculty: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    keywords: ['contaduria', 'contaduria publica y finanzas', 'contabilidad', 'finanzas', 'auditoria', 'banca'],
    codePrefixes: ['CF'],
    totalUv: CONTADURIA_FULL.reduce((s, c) => s + c.uv, 0),
    courses: CONTADURIA_FULL,
  },
  {
    id: 'medicina-unah',
    facultyId: 'medicas',
    careerName: 'Medicina y Cirugía',
    faculty: 'Facultad de Ciencias Médicas',
    keywords: ['medicina', 'medicina y cirugia', 'cirugia', 'ciencias medicas', 'salud'],
    codePrefixes: ['AN', 'EM', 'FM', 'PT', 'MI', 'CG', 'PD', 'GO', 'SP'],
    totalUv: MEDICINA_FULL.reduce((s, c) => s + c.uv, 0),
    courses: MEDICINA_FULL,
  },
  {
    id: 'derecho-unah',
    facultyId: 'juridicas',
    careerName: 'Licenciatura en Derecho',
    faculty: 'Facultad de Ciencias Jurídicas',
    keywords: ['derecho', 'ciencias juridicas', 'abogacia', 'leyes', 'juridicas'],
    codePrefixes: ['CDE'],
    totalUv: DERECHO_FULL.reduce((s, c) => s + c.uv, 0),
    courses: DERECHO_FULL,
  },
  {
    id: 'psicologia-unah',
    facultyId: 'sociales',
    careerName: 'Licenciatura en Psicología',
    faculty: 'Facultad de Ciencias Sociales',
    keywords: ['psicologia', 'ciencias sociales', 'sociales'],
    codePrefixes: ['PS'],
    totalUv: PSICOLOGIA_FULL.reduce((s, c) => s + c.uv, 0),
    courses: PSICOLOGIA_FULL,
  },
  {
    id: 'matematica-ciencias-unah',
    facultyId: 'ciencias',
    careerName: 'Licenciatura en Matemática',
    faculty: 'Facultad de Ciencias',
    keywords: ['facultad de ciencias', 'matematica', 'licenciatura en matematica', 'calculo', 'ciencias'],
    codePrefixes: ['MM'],
    totalUv: MATEMATICA_FULL.reduce((s, c) => s + c.uv, 0),
    courses: MATEMATICA_FULL,
  },
  {
    id: 'quimica-farmacia-unah',
    facultyId: 'quimica',
    careerName: 'Licenciatura en Química y Farmacia',
    faculty: 'Facultad de Química y Farmacia',
    keywords: ['quimica y farmacia', 'quimica', 'farmacia'],
    codePrefixes: ['QQ', 'FC'],
    totalUv: QUIMICA_FARMACIA_FULL.reduce((s, c) => s + c.uv, 0),
    courses: QUIMICA_FARMACIA_FULL,
  },
  {
    id: 'cirugia-dental-unah',
    facultyId: 'odontologia',
    careerName: 'Doctorado en Cirugía Dental',
    faculty: 'Facultad de Odontología',
    keywords: ['odontologia', 'cirugia dental', 'dental'],
    codePrefixes: ['OD'],
    totalUv: ODONTOLOGIA_FULL.reduce((s, c) => s + c.uv, 0),
    courses: ODONTOLOGIA_FULL,
  },
  {
    id: 'ciencias-espaciales-unah',
    facultyId: 'espaciales',
    careerName: 'Ciencia y Tecnologías de la Información Geográfica',
    faculty: 'Facultad de Ciencias Espaciales',
    keywords: ['ciencias espaciales', 'espaciales', 'geografica', 'sig', 'faces', 'teledeteccion'],
    codePrefixes: ['CT', 'CE'],
    totalUv: CIENCIAS_ESPACIALES_FULL.reduce((s, c) => s + c.uv, 0),
    courses: CIENCIAS_ESPACIALES_FULL,
  },
];

import { ADDITIONAL_UNAH_PENSUMS } from './additionalUnahPensums';

SAMPLE_PENSUMS.push(...ADDITIONAL_UNAH_PENSUMS);

function normalizePlanText(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function getFacultyPlansForFaculty(facultyHint?: string): SamplePensum[] {
  const norm = normalizePlanText(facultyHint || '');
  if (!norm) return [];

  const directById = SAMPLE_PENSUMS.filter((p) => p.facultyId === norm);
  if (directById.length > 0) return directById;

  if (norm === 'ciencias' || norm === 'facultad de ciencias') {
    return SAMPLE_PENSUMS.filter((p) => p.facultyId === 'ciencias');
  }

  const byFacultyName = SAMPLE_PENSUMS.filter((p) => {
    const fNorm = normalizePlanText(p.faculty);
    if (fNorm === norm) return true;
    if (p.facultyId === 'ciencias') return false;
    return norm.length >= 6 && (fNorm.includes(norm) || norm.includes(fNorm));
  });
  if (byFacultyName.length > 0) return byFacultyName;

  return SAMPLE_PENSUMS.filter((p) =>
    p.keywords.some((kw) => {
      const kwNorm = normalizePlanText(kw);
      return norm.includes(kwNorm) || kwNorm.includes(norm);
    })
  );
}

function matchesWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  if (haystack === needle) return true;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(haystack);
}

export function resolveBuiltInFacultyPlan(
  careerHint?: string,
  facultyHint?: string,
  existingCourses: Array<{ code: string }> = []
): SamplePensum | null {
  const cNorm = normalizePlanText(careerHint || '');
  const fNorm = normalizePlanText(facultyHint || '');

  const prefixCounts = new Map<string, number>();
  for (const c of existingCourses) {
    const m = String(c.code || '').toUpperCase().match(/^([A-Z]{2,5})/);
    if (!m) continue;
    const prefix = m[1];
    if (['EG', 'FF', 'HH', 'SC', 'IN', 'BI', 'MM', 'FS', 'QQ'].includes(prefix)) continue;
    prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
  }

  let bestPlan: SamplePensum | null = null;
  let bestScore = 0;

  for (const plan of SAMPLE_PENSUMS) {
    let score = 0;
    const planCareer = normalizePlanText(plan.careerName);
    const planFaculty = normalizePlanText(plan.faculty);

    if (cNorm) {
      if (planCareer === cNorm) score += 220;
      else if (matchesWholePhrase(cNorm, planCareer) || matchesWholePhrase(planCareer, cNorm)) {
        score += 130 + Math.min(30, planCareer.length);
      } else if (planCareer.includes(cNorm) || (cNorm.length >= 4 && cNorm.includes(planCareer))) {
        score += 45;
      }
      for (const kw of plan.keywords) {
        const kwNorm = normalizePlanText(kw);
        if (cNorm === kwNorm) score += 120;
        else if (matchesWholePhrase(cNorm, kwNorm)) score += 65 + Math.min(20, kwNorm.length);
        else if (cNorm.includes(kwNorm)) score += 20;
      }
      if (plan.id === 'pedagogia-orientacion-unah' && /orientacion/.test(cNorm)) {
        score += 70;
      }
      if (plan.id === 'pedagogia-admon-unah' && /admon|administracion|planeamiento/.test(cNorm)) {
        score += 70;
      }
    }

    if (fNorm) {
      if (plan.facultyId === fNorm || planFaculty === fNorm) {
        score += 55;
      } else if (
        plan.facultyId !== 'ciencias' &&
        fNorm.length >= 6 &&
        (planFaculty.includes(fNorm) || fNorm.includes(planFaculty))
      ) {
        score += 45;
      }
    }

    for (const pfx of plan.codePrefixes) {
      const cnt = prefixCounts.get(pfx) || 0;
      if (cnt > 0) {
        score += Math.min(80, cnt * 20);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestPlan = plan;
    }
  }

  return bestScore >= 25 ? bestPlan : null;
}
