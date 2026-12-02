import { inferCourseType, type CourseType, type DifficultyLevel } from '../types/academic';
import {
  PEDAGOGIA_PROFESIONALIZANTES,
  PEDAGOGIA_TRUNK_COURSES,
} from './pedagogiaProfesionalizantes';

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
  careerName: string;
  faculty: string;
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

const ING_SISTEMAS_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Clase general de redacción y comprensión lectora con evaluación continua.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Asignatura general teórica centrada en ensayos y lecturas guiadas.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Clase general de humanidades con proyectos grupales y controles de lectura.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-110', name: 'Matemática I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Base algebraica y funciones con alta carga de exámenes parciales.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-111', name: 'Geometría y Trigonometría', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Requiere dominio riguroso de identidades trigonométricas y demostraciones.', prerequisites: [], blockOrder: 1 },

  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Asignatura general de lectura histórica sin requisitos previos complejos.', prerequisites: [], blockOrder: 2 },
  { code: 'IN-101', name: 'Inglés I', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Curso introductorio de idioma con prácticas guiadas en clase.', prerequisites: [], blockOrder: 2 },
  { code: 'IS-110', name: 'Introducción a la Ingeniería en Sistemas', uv: 3, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Panorama general de la carrera y lógica básica sin matemática avanzada.', prerequisites: [], blockOrder: 2 },
  { code: 'MM-201', name: 'Cálculo I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Materia filtro con límites, derivadas y aplicaciones de alta exigencia.', prerequisites: ['MM-110', 'MM-111'], blockOrder: 2 },
  { code: 'MM-211', name: 'Vectores y Matrices', uv: 3, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Álgebra lineal aplicada; manejable con práctica constante de ejercicios.', prerequisites: ['MM-110'], blockOrder: 2 },

  { code: 'IN-102', name: 'Inglés II', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Continuación progresiva de inglés con énfasis comunicativo.', prerequisites: ['IN-101'], blockOrder: 3 },
  { code: 'IS-210', name: 'Programación II', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Introducción a programación orientada a objetos y proyectos de código.', prerequisites: ['IS-110', 'MM-110'], blockOrder: 3 },
  { code: 'MM-202', name: 'Cálculo II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Integración avanzada, series y sucesiones con alta tasa de exigencia.', prerequisites: ['MM-201'], blockOrder: 3 },
  { code: 'FS-100', name: 'Física General I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Mecánica clásica con laboratorio obligatorio y problemas vectoriales.', prerequisites: ['MM-201'], blockOrder: 3 },

  { code: 'BI-130', name: 'Educación Ambiental', uv: 3, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Electiva de ciencias naturales enfocada en proyectos y ensayos cortos.', prerequisites: [], blockOrder: 4 },
  { code: 'IS-310', name: 'Algoritmos y Estructuras de Datos', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Complejidad algorítmica, árboles, grafos y punteros con proyectos intensivos.', prerequisites: ['IS-210'], blockOrder: 4 },
  { code: 'MM-411', name: 'Ecuaciones Diferenciales', uv: 3, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Resolución analítica de EDO y transformadas de Laplace.', prerequisites: ['MM-202'], blockOrder: 4 },
  { code: 'MM-420', name: 'Matemática Discreta', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Lógica proposicional, combinatoria y teoría de grafos.', prerequisites: ['MM-211'], blockOrder: 4 },

  { code: 'DQ-101', name: 'Taller de Dibujo Técnico I', uv: 3, courseType: 'taller', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Taller práctico por láminas sin carga teórica pesada.', prerequisites: [], blockOrder: 5 },
  { code: 'IS-410', name: 'Programación Orientada a Objetos', uv: 5, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Arquitectura modular y patrones aplicados en proyectos de equipo.', prerequisites: ['IS-310'], blockOrder: 5 },
  { code: 'IS-501', name: 'Base de Datos I', uv: 5, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Modelado entidad-relación, normalización y consultas SQL prácticas.', prerequisites: ['IS-310'], blockOrder: 5 },
  { code: 'FS-200', name: 'Física General II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Electromagnetismo y ondas con laboratorio experimental riguroso.', prerequisites: ['FS-100', 'MM-202'], blockOrder: 5 },
  { code: 'IS-512', name: 'Sistemas Operativos I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Concurrencia, gestión de memoria y programación a bajo nivel.', prerequisites: ['IS-310'], blockOrder: 6 },
  { code: 'IS-601', name: 'Base de Datos II', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Procedimientos almacenados, tuning y administración de motores.', prerequisites: ['IS-501'], blockOrder: 6 },
  { code: 'IS-801', name: 'Taller de Hardware y Redes', uv: 3, courseType: 'taller', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Taller práctico de infraestructura y cableado estructurado.', prerequisites: ['IS-410'], blockOrder: 6 },
  { code: 'IS-910', name: 'Práctica Profesional Supervisada', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: '800 horas de práctica profesional en empresa tecnológica.', prerequisites: ['IS-601', 'IS-512'], blockOrder: 7 },
  { code: 'IS-920', name: 'Seminario Unipersonal de Graduación', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Proyecto unipersonal supervisado de investigación o desarrollo.', prerequisites: ['IS-601'], blockOrder: 7 },
];

const ADM_EMPRESAS_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Clase general de redacción y ortografía con evaluación continua.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Curso teórico introductorio de humanidades.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Análisis social y trabajos de investigación grupal.', prerequisites: [], blockOrder: 1 },
  { code: 'DET-175', name: 'Métodos Cuantitativos I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Álgebra aplicada a ciencias económicas con exámenes rigurosos.', prerequisites: [], blockOrder: 1 },

  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Clase general de historia nacional basada en lecturas.', prerequisites: [], blockOrder: 2 },
  { code: 'AGE-102', name: 'Administración I', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Fundamentos del proceso administrativo y casos prácticos accesibles.', prerequisites: [], blockOrder: 2 },
  { code: 'CF-014', name: 'Contabilidad I', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Ciclo contable y estados financieros; requiere práctica numérica constante.', prerequisites: ['DET-175'], blockOrder: 2 },
  { code: 'DET-280', name: 'Métodos Cuantitativos II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Matrices, programación lineal y cálculo diferencial aplicado.', prerequisites: ['DET-175'], blockOrder: 2 },

  { code: 'AGE-112', name: 'Administración II', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Diseño organizacional y análisis de casos empresariales.', prerequisites: ['AGE-102'], blockOrder: 3 },
  { code: 'CE-020', name: 'Principios de Economía', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Microeconomía y macroeconomía introductoria con gráficas de mercado.', prerequisites: ['DET-175'], blockOrder: 3 },
  { code: 'CF-020', name: 'Contabilidad II', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Activos, depreciaciones, inventarios y ajustes contables complejos.', prerequisites: ['CF-014'], blockOrder: 3 },
  { code: 'DET-385', name: 'Métodos Cuantitativos III', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Cálculo integral y optimización económica de alta exigencia.', prerequisites: ['DET-280'], blockOrder: 3 },

  { code: 'DMC-110', name: 'Mercadotecnia I', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Proyecto de mezcla de marketing y estudios de consumidor.', prerequisites: ['AGE-112'], blockOrder: 4 },
  { code: 'DAE-300', name: 'Derecho Mercantil', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Lectura de código de comercio y contratos mercantiles.', prerequisites: ['AGE-102'], blockOrder: 4 },
  { code: 'CF-035', name: 'Finanzas de Empresas I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Análisis financiero, flujos de caja y evaluación de inversiones.', prerequisites: ['CF-020', 'DET-385'], blockOrder: 4 },
  { code: 'AGE-245', name: 'Administración de Recursos Humanos', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Gestión de talento y casos organizacionales colaborativos.', prerequisites: ['AGE-112'], blockOrder: 4 },
  { code: 'AGE-410', name: 'Taller de Emprendimiento Empresarial', uv: 3, courseType: 'taller', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Taller práctico de planes de negocio y validación comercial.', prerequisites: ['DMC-110'], blockOrder: 5 },
  { code: 'AGE-490', name: 'Práctica Profesional Supervisada', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Práctica empresarial supervisada previa al egreso.', prerequisites: ['CF-035', 'AGE-245'], blockOrder: 5 },
  { code: 'AGE-495', name: 'Seminario Unipersonal de Gerencia', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Estudio unipersonal dirigido de caso gerencial.', prerequisites: ['CF-035'], blockOrder: 5 },
];

export const SAMPLE_PENSUMS: SamplePensum[] = [
  {
    id: 'pedagogia-admon-unah',
    careerName: 'Licenciatura en Pedagogía — Administración y Planeamiento (UNAH-Cortés)',
    faculty: 'Facultad de Humanidades y Artes — UNAH-Cortés',
    totalUv: PEDAGOGIA_ADMON_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: PEDAGOGIA_ADMON_COURSES,
  },
  {
    id: 'pedagogia-orientacion-unah',
    careerName: 'Licenciatura en Pedagogía — Orientación Educativa (UNAH-Cortés)',
    faculty: 'Facultad de Humanidades y Artes — UNAH-Cortés',
    totalUv: PEDAGOGIA_ORIENTACION_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: PEDAGOGIA_ORIENTACION_COURSES,
  },
  {
    id: 'ing-sistemas-unah',
    careerName: 'Ingeniería en Sistemas',
    faculty: 'Facultad de Ingeniería — UNAH',
    totalUv: ING_SISTEMAS_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: ING_SISTEMAS_COURSES,
  },
  {
    id: 'adm-empresas-unah',
    careerName: 'Administración de Empresas',
    faculty: 'Facultad de Ciencias Económicas — UNAH',
    totalUv: ADM_EMPRESAS_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: ADM_EMPRESAS_COURSES,
  },
];
