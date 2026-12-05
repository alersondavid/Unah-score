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

const ING_CIVIL_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción académica y comprensión lectora.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Fundamentos filosóficos y ensayos guiados.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Historia nacional con controles de lectura.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-110', name: 'Matemática I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Álgebra y funciones con exámenes parciales exigentes.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-111', name: 'Geometría y Trigonometría', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Demostraciones geométricas e identidades trigonométricas.', prerequisites: [], blockOrder: 1 },

  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Análisis social y proyectos colaborativos.', prerequisites: [], blockOrder: 2 },
  { code: 'DQ-101', name: 'Dibujo I', uv: 3, courseType: 'taller', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Taller gráfico técnico de planos y proyecciones.', prerequisites: [], blockOrder: 2 },
  { code: 'MM-201', name: 'Cálculo I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Límites, derivadas y optimización.', prerequisites: ['MM-110', 'MM-111'], blockOrder: 2 },
  { code: 'MM-211', name: 'Vectores y Matrices', uv: 3, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Álgebra lineal aplicada a ingeniería.', prerequisites: ['MM-110'], blockOrder: 2 },
  { code: 'IC-201', name: 'Introducción a la Ingeniería Civil', uv: 3, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Panorama profesional de obras e infraestructura.', prerequisites: [], blockOrder: 2 },

  { code: 'MM-202', name: 'Cálculo II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Cálculo integral y series.', prerequisites: ['MM-201'], blockOrder: 3 },
  { code: 'FS-100', name: 'Física General I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Estática básica, cinemática y dinámica con laboratorio.', prerequisites: ['MM-201'], blockOrder: 3 },
  { code: 'IC-301', name: 'Topografía I', uv: 5, courseType: 'taller', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Prácticas de campo con teodolito, nivel y estación total.', prerequisites: ['MM-111', 'DQ-101'], blockOrder: 3 },
  { code: 'MM-411', name: 'Ecuaciones Diferenciales', uv: 3, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Modelado analítico con EDO.', prerequisites: ['MM-202'], blockOrder: 4 },
  { code: 'IC-310', name: 'Mecánica para Ingenieros I (Estática)', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Equilibrio de cuerpos rígidos, armaduras y momentos de inercia.', prerequisites: ['FS-100', 'MM-202'], blockOrder: 4 },
  { code: 'IC-410', name: 'Resistencia de Materiales I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Esfuerzos axiales, torsión, flexión y diagramas de vigas.', prerequisites: ['IC-310'], blockOrder: 5 },
  { code: 'IC-420', name: 'Mecánica de Fluidos', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Hidrostática, flujo en tuberías y laboratorio hidráulico.', prerequisites: ['MM-411', 'IC-310'], blockOrder: 5 },
  { code: 'IC-510', name: 'Análisis Estructural I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Cálculo matricial y métodos energéticos en estructuras.', prerequisites: ['IC-410'], blockOrder: 6 },
  { code: 'IC-520', name: 'Mecánica de Suelos', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Ensayos geotécnicos, consolidación y capacidad de carga.', prerequisites: ['IC-410'], blockOrder: 6 },
  { code: 'IC-610', name: 'Diseño de Concreto Reforzado I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Diseño normativo ACI de vigas, losas y columnas.', prerequisites: ['IC-510'], blockOrder: 7 },
  { code: 'IC-910', name: 'Práctica Profesional Supervisada', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Supervisión de obra civil o diseño estructural en empresa.', prerequisites: ['IC-610', 'IC-520'], blockOrder: 8 },
  { code: 'IC-920', name: 'Seminario Unipersonal de Ingeniería Civil', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Proyecto unipersonal de diseño o investigación técnica.', prerequisites: ['IC-610'], blockOrder: 8 },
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

const CONTADURIA_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción técnica y comprensión lectora.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Humanidades introductorias.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Fundamentos sociológicos y proyectos.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Lecturas históricas nacionales.', prerequisites: [], blockOrder: 1 },
  { code: 'DET-175', name: 'Métodos Cuantitativos I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Álgebra aplicada a ciencias económico-contables.', prerequisites: [], blockOrder: 1 },

  { code: 'CF-014', name: 'Contabilidad I', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Base de partida doble y estados financieros.', prerequisites: ['DET-175'], blockOrder: 2 },
  { code: 'DET-280', name: 'Métodos Cuantitativos II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Matrices y cálculo diferencial económico.', prerequisites: ['DET-175'], blockOrder: 2 },
  { code: 'CE-020', name: 'Principios de Economía', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Principios micro y macroeconómicos.', prerequisites: ['DET-175'], blockOrder: 2 },
  { code: 'CF-020', name: 'Contabilidad II', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Inventarios, propiedad planta y equipo bajo NIIF.', prerequisites: ['CF-014'], blockOrder: 3 },
  { code: 'DET-385', name: 'Métodos Cuantitativos III', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Cálculo integral y matemáticas financieras.', prerequisites: ['DET-280'], blockOrder: 3 },
  { code: 'CF-030', name: 'Contabilidad Intermedia I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Aplicación rigurosa de NIIF para PYMES y completas.', prerequisites: ['CF-020'], blockOrder: 4 },
  { code: 'CF-035', name: 'Finanzas de Empresas I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Evaluación financiera, razones y flujos de efectivo.', prerequisites: ['CF-020', 'DET-385'], blockOrder: 4 },
  { code: 'CF-045', name: 'Contabilidad de Costos I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Costeo por órdenes, procesos y variaciones.', prerequisites: ['CF-020'], blockOrder: 4 },
  { code: 'CF-060', name: 'Auditoría I', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Normas Internacionales de Auditoría y control interno.', prerequisites: ['CF-030'], blockOrder: 5 },
  { code: 'CF-075', name: 'Legislación Tributaria', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Código tributario, ISR e ISV aplicados.', prerequisites: ['CF-030'], blockOrder: 5 },
  { code: 'CF-090', name: 'Práctica Profesional Supervisada', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Práctica contable o de auditoría en firma o empresa.', prerequisites: ['CF-060', 'CF-075'], blockOrder: 6 },
  { code: 'CF-095', name: 'Seminario Unipersonal de Auditoría y NIIF', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Trabajo unipersonal de cierre contable.', prerequisites: ['CF-060'], blockOrder: 6 },
];

const MEDICINA_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción científica y comprensión lectora.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Bases humanísticas y bioéticas iniciales.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Lecturas históricas nacionales.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Determinantes sociales de la salud.', prerequisites: [], blockOrder: 1 },
  { code: 'BI-121', name: 'Biología Médica', uv: 5, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Biología celular, genética y laboratorio.', prerequisites: [], blockOrder: 1 },
  { code: 'QQ-103', name: 'Química Médica', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Equilibrio ácido-base, orgánica y laboratorio.', prerequisites: [], blockOrder: 1 },

  { code: 'AN-201', name: 'Anatomía Humana', uv: 8, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Disección anatómica y exámenes prácticos de alta intensidad.', prerequisites: ['BI-121'], blockOrder: 2 },
  { code: 'EM-201', name: 'Embriología e Histología Médica', uv: 6, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Microscopía tisular y desarrollo embrionario.', prerequisites: ['BI-121'], blockOrder: 2 },
  { code: 'BQ-204', name: 'Bioquímica Médica', uv: 6, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Rutas metabólicas, enzimología y correlación clínica.', prerequisites: ['QQ-103', 'BI-121'], blockOrder: 3 },
  { code: 'FM-202', name: 'Fisiología Médica', uv: 8, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Funcionamiento integral de aparatos y sistemas.', prerequisites: ['AN-201', 'EM-201'], blockOrder: 3 },
  { code: 'MC-301', name: 'Microbiología e Inmunología Médica', uv: 6, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Bacteriología, virología, parasitología y respuesta inmune.', prerequisites: ['BQ-204'], blockOrder: 4 },
  { code: 'PT-310', name: 'Patología General y Especial', uv: 7, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Mecanismos de enfermedad y anatomía patológica.', prerequisites: ['FM-202'], blockOrder: 4 },
  { code: 'FC-315', name: 'Farmacología Médica', uv: 6, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Farmacocinética, farmacodinamia y terapéutica clínica.', prerequisites: ['FM-202', 'BQ-204'], blockOrder: 5 },
  { code: 'SP-320', name: 'Semiología y Propedéutica Clínica', uv: 7, courseType: 'taller', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Práctica clínica de historia clínica y examen físico hospitalario.', prerequisites: ['PT-310'], blockOrder: 5 },
  { code: 'MI-401', name: 'Medicina Interna', uv: 8, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Rotación hospitalaria intensiva de patologías del adulto.', prerequisites: ['SP-320', 'FC-315'], blockOrder: 6 },
  { code: 'CG-410', name: 'Cirugía General', uv: 7, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Rotación quirúrgica y manejo perioperatorio.', prerequisites: ['SP-320'], blockOrder: 6 },
  { code: 'PD-420', name: 'Pediatría', uv: 7, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Atención clínica neonatal, pediátrica y urgencias.', prerequisites: ['MI-401'], blockOrder: 7 },
  { code: 'GO-430', name: 'Ginecología y Obstetricia', uv: 7, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Control prenatal, atención del parto y salud reproductiva.', prerequisites: ['CG-410'], blockOrder: 7 },
  { code: 'MD-501', name: 'Internado Rotatorio / Servicio Social', uv: 10, courseType: 'practica', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Año obligatorio de práctica clínica hospitalaria y comunitaria.', prerequisites: ['PD-420', 'GO-430'], blockOrder: 8 },
];

const DERECHO_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción jurídica clara y comprensión lectora.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Base lógica y pensamiento filosófico.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Contexto histórico e institucional de Honduras.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Sociología general y estructura social.', prerequisites: [], blockOrder: 1 },
  { code: 'CDE-014', name: 'Introducción al Estudio del Derecho', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Fuentes del derecho, norma jurídica y técnica legislativa.', prerequisites: [], blockOrder: 1 },

  { code: 'CDE-020', name: 'Teoría General del Estado', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Doctrina estatal, soberanía y sistemas políticos.', prerequisites: ['CDE-014'], blockOrder: 2 },
  { code: 'CDE-030', name: 'Derecho Romano', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Instituciones romanas base del derecho civil moderno.', prerequisites: ['CDE-014'], blockOrder: 2 },
  { code: 'CDE-040', name: 'Derecho Constitucional', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Control constitucional, garantías y estructura de poderes.', prerequisites: ['CDE-020'], blockOrder: 3 },
  { code: 'CDE-050', name: 'Derecho Civil I (Personas y Familia)', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Código Civil, capacidad jurídica, matrimonio y filiación.', prerequisites: ['CDE-030'], blockOrder: 3 },
  { code: 'CDE-060', name: 'Derecho Penal I (Parte General)', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Teoría del delito, tipicidad, antijuridicidad y culpabilidad.', prerequisites: ['CDE-014'], blockOrder: 3 },
  { code: 'CDE-070', name: 'Derecho Civil II (Bienes y Derechos Reales)', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Propiedad, posesión, servidumbres y registro.', prerequisites: ['CDE-050'], blockOrder: 4 },
  { code: 'CDE-080', name: 'Derecho Penal II (Parte Especial)', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Análisis de tipos penales en el Código Penal.', prerequisites: ['CDE-060'], blockOrder: 4 },
  { code: 'CDE-090', name: 'Derecho Laboral I', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Contratos de trabajo, prestaciones y Código del Trabajo.', prerequisites: ['CDE-040'], blockOrder: 4 },
  { code: 'CDE-100', name: 'Derecho Administrativo I', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Acto administrativo, contratación estatal y procedimientos.', prerequisites: ['CDE-040'], blockOrder: 5 },
  { code: 'CDE-110', name: 'Derecho Mercantil I', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Comerciantes, sociedades mercantiles y títulos valores.', prerequisites: ['CDE-070'], blockOrder: 5 },
  { code: 'CDE-120', name: 'Derecho Procesal Civil I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Código Procesal Civil, audiencias, pruebas y recursos.', prerequisites: ['CDE-070'], blockOrder: 6 },
  { code: 'CDE-130', name: 'Derecho Procesal Penal', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Etapas del proceso penal oral y litigación.', prerequisites: ['CDE-080'], blockOrder: 6 },
  { code: 'CDE-140', name: 'Derecho Notarial', uv: 4, courseType: 'taller', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Redacción práctica de instrumentos públicos y protocolo.', prerequisites: ['CDE-120'], blockOrder: 7 },
  { code: 'CDE-150', name: 'Práctica Procesal / Consultorio Jurídico', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Atención de casos reales en el Consultorio Jurídico Gratuito.', prerequisites: ['CDE-120', 'CDE-130'], blockOrder: 8 },
  { code: 'CDE-160', name: 'Seminario Unipersonal de Investigación Jurídica', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Monografía o tesis jurídica dirigida.', prerequisites: ['CDE-120'], blockOrder: 8 },
];

const PSICOLOGIA_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción académica y lectura comprensiva.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Fundamentos epistemológicos.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Historia nacional.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Procesos sociales y comunitarios.', prerequisites: [], blockOrder: 1 },
  { code: 'PS-101', name: 'Psicología General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Escuelas psicológicas, percepción, aprendizaje y memoria.', prerequisites: [], blockOrder: 1 },

  { code: 'BI-121', name: 'Biología General', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Base biológica celular y genética.', prerequisites: [], blockOrder: 2 },
  { code: 'PS-201', name: 'Psicobiología', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Neuroanatomía funcional, sinapsis y neurotransmisores.', prerequisites: ['PS-101', 'BI-121'], blockOrder: 2 },
  { code: 'PS-205', name: 'Psicología del Desarrollo I', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Etapas del desarrollo infantil y adolescente.', prerequisites: ['PS-101'], blockOrder: 2 },
  { code: 'ES-111', name: 'Estadística Aplicada a la Psicología', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Estadística descriptiva, inferencial y análisis de datos.', prerequisites: [], blockOrder: 3 },
  { code: 'PS-301', name: 'Teorías de la Personalidad', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Modelos psicodinámicos, humanistas y de rasgos.', prerequisites: ['PS-205'], blockOrder: 3 },
  { code: 'PS-305', name: 'Psicometría I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Validez, confiabilidad y aplicación de pruebas psicológicas.', prerequisites: ['ES-111', 'PS-301'], blockOrder: 4 },
  { code: 'PS-310', name: 'Psicopatología General', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Criterios diagnósticos DSM/CIE y evaluación clínica.', prerequisites: ['PS-201', 'PS-301'], blockOrder: 4 },
  { code: 'PS-401', name: 'Psicología Clínica', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Intervención psicoterapéutica y formulación de caso.', prerequisites: ['PS-305', 'PS-310'], blockOrder: 5 },
  { code: 'PS-405', name: 'Psicología Social y Comunitaria', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Dinámica grupal, actitudes e intervención comunitaria.', prerequisites: ['SC-101', 'PS-101'], blockOrder: 5 },
  { code: 'PS-420', name: 'Taller de Entrevista y Diagnóstico Psicológico', uv: 3, courseType: 'taller', difficulty: 'facil', difficultyScore: 4, difficultyReason: 'Taller supervisado de entrevista clínica y devolución de informes.', prerequisites: ['PS-305'], blockOrder: 6 },
  { code: 'PS-501', name: 'Práctica Profesional Supervisada', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: '800 horas en ámbito clínico, educativo u organizacional.', prerequisites: ['PS-401', 'PS-420'], blockOrder: 7 },
  { code: 'PS-510', name: 'Seminario Unipersonal de Tesis en Psicología', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Investigación empírica individual de grado.', prerequisites: ['PS-401'], blockOrder: 7 },
];

const CIENCIAS_MATEMATICA_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción científica y argumentación.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Lógica y pensamiento filosófico.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Historia nacional.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Análisis social.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-110', name: 'Matemática I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Álgebra superior y funciones reales.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-111', name: 'Geometría y Trigonometría', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Geometría euclidiana y trigonometría analítica.', prerequisites: [], blockOrder: 1 },

  { code: 'MM-201', name: 'Cálculo I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Límites, continuidad y cálculo diferencial.', prerequisites: ['MM-110', 'MM-111'], blockOrder: 2 },
  { code: 'MM-211', name: 'Vectores y Matrices', uv: 3, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Espacios vectoriales y sistemas lineales.', prerequisites: ['MM-110'], blockOrder: 2 },
  { code: 'MM-202', name: 'Cálculo II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Integración y sucesiones/series.', prerequisites: ['MM-201'], blockOrder: 3 },
  { code: 'FS-100', name: 'Física General I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Mecánica clásica y laboratorio.', prerequisites: ['MM-201'], blockOrder: 3 },
  { code: 'MM-401', name: 'Cálculo III (Multivariable)', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Derivadas parciales, integrales múltiples y teoremas vectoriales.', prerequisites: ['MM-202', 'MM-211'], blockOrder: 4 },
  { code: 'MM-411', name: 'Ecuaciones Diferenciales', uv: 3, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'EDO lineales, sistemas y transformada de Laplace.', prerequisites: ['MM-202'], blockOrder: 4 },
  { code: 'MM-420', name: 'Matemática Discreta', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Teoría de números, combinatoria y grafos.', prerequisites: ['MM-211'], blockOrder: 4 },
  { code: 'MM-430', name: 'Álgebra Lineal Avanzada', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Transformaciones lineales y formas canónicas.', prerequisites: ['MM-211', 'MM-420'], blockOrder: 5 },
  { code: 'MM-440', name: 'Análisis Real I', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Demostraciones rigurosas en topología de R y convergencia.', prerequisites: ['MM-401'], blockOrder: 5 },
  { code: 'MM-450', name: 'Taller de Modelado y Computación Científica', uv: 3, courseType: 'taller', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Métodos numéricos aplicados en Python/MATLAB.', prerequisites: ['MM-411'], blockOrder: 6 },
  { code: 'MM-501', name: 'Práctica Profesional / Docencia Matemática', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Práctica profesional en estadística, análisis o docencia.', prerequisites: ['MM-440'], blockOrder: 7 },
  { code: 'MM-510', name: 'Seminario Unipersonal de Matemática', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Monografía matemática dirigida.', prerequisites: ['MM-440'], blockOrder: 7 },
];

const QUIMICA_FARMACIA_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción científica y reportes de laboratorio.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Fundamentos humanísticos.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Contexto nacional.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Salud pública y sociedad.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-110', name: 'Matemática I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Cálculos estequiométricos y logarítmicos.', prerequisites: [], blockOrder: 1 },
  { code: 'QQ-101', name: 'Química General I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Estequiometría, enlace químico y laboratorio obligatorio.', prerequisites: [], blockOrder: 1 },

  { code: 'BI-121', name: 'Biología General', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Biología celular y microscopía.', prerequisites: [], blockOrder: 2 },
  { code: 'QQ-102', name: 'Química General II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Equilibrio químico, cinética y electroquímica.', prerequisites: ['QQ-101', 'MM-110'], blockOrder: 2 },
  { code: 'QQ-201', name: 'Química Analítica I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Volumetría, gravimetría y análisis cuantitativo de laboratorio.', prerequisites: ['QQ-102'], blockOrder: 3 },
  { code: 'QQ-211', name: 'Química Orgánica I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Mecanismos de reacción, estereoquímica y síntesis.', prerequisites: ['QQ-102'], blockOrder: 3 },
  { code: 'QQ-212', name: 'Química Orgánica II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Compuestos carbonílicos, aromáticos y heterocíclicos.', prerequisites: ['QQ-211'], blockOrder: 4 },
  { code: 'BQ-301', name: 'Bioquímica Farmacéutica', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Biomoléculas, metabolismo y enzimas.', prerequisites: ['QQ-212', 'BI-121'], blockOrder: 4 },
  { code: 'FC-310', name: 'Farmacognosia', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Principios activos de origen natural y fitoquímica.', prerequisites: ['QQ-212'], blockOrder: 5 },
  { code: 'FC-320', name: 'Farmacología I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Farmacodinamia, receptores y terapéutica.', prerequisites: ['BQ-301'], blockOrder: 5 },
  { code: 'FC-410', name: 'Tecnología Farmacéutica I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Formulación de formas farmacéuticas sólidas y líquidas.', prerequisites: ['QQ-201', 'FC-320'], blockOrder: 6 },
  { code: 'FC-420', name: 'Control de Calidad de Medicamentos', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Farmacopea, cromatografía y validación analítica.', prerequisites: ['QQ-201', 'FC-410'], blockOrder: 6 },
  { code: 'FC-430', name: 'Taller de Buenas Prácticas de Manufactura', uv: 3, courseType: 'taller', difficulty: 'facil', difficultyScore: 4, difficultyReason: 'Taller normativo de aseguramiento de calidad farmacéutica.', prerequisites: ['FC-410'], blockOrder: 7 },
  { code: 'FC-501', name: 'Práctica Profesional Supervisada', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Práctica en industria farmacéutica, hospital o laboratorio.', prerequisites: ['FC-420', 'FC-430'], blockOrder: 7 },
  { code: 'FC-510', name: 'Seminario Unipersonal de Investigación Farmacéutica', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Investigación individual de grado.', prerequisites: ['FC-420'], blockOrder: 7 },
];

const ODONTOLOGIA_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción clínica y comprensión lectora.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Ética profesional y humanidades.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Historia nacional.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Odontología social y preventiva.', prerequisites: [], blockOrder: 1 },
  { code: 'BI-121', name: 'Biología General', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Bases biológicas celulares.', prerequisites: [], blockOrder: 1 },
  { code: 'QQ-103', name: 'Química General y Bioquímica Básica', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Química general y biomoléculas.', prerequisites: [], blockOrder: 1 },

  { code: 'OD-101', name: 'Anatomía Humana y Dental', uv: 6, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Anatomía de cabeza, cuello y morfología dentaria.', prerequisites: ['BI-121'], blockOrder: 2 },
  { code: 'OD-201', name: 'Histología y Embriología Bucodental', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Tejidos orales, esmalte, dentina y pulpa.', prerequisites: ['OD-101'], blockOrder: 2 },
  { code: 'OD-210', name: 'Microbiología e Inmunología Bucal', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Flora oral, caries y patógenos periodontales.', prerequisites: ['BI-121', 'QQ-103'], blockOrder: 3 },
  { code: 'OD-220', name: 'Materiales Dentales', uv: 4, courseType: 'taller', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Prácticas de resinas, amalgamas, cementos e impresiones.', prerequisites: ['OD-101'], blockOrder: 3 },
  { code: 'OD-301', name: 'Patología Bucal y Farmacología', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Lesiones de mucosa, quistes y prescripción odontológica.', prerequisites: ['OD-201', 'OD-210'], blockOrder: 4 },
  { code: 'OD-310', name: 'Operatoria Dental', uv: 5, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Preparación cavitaria y restauraciones estéticas en clínica.', prerequisites: ['OD-220'], blockOrder: 4 },
  { code: 'OD-320', name: 'Periodoncia', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Diagnóstico y tratamiento periodontal clínico.', prerequisites: ['OD-301'], blockOrder: 5 },
  { code: 'OD-330', name: 'Endodoncia', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Terapia de conductos radiculares con alta precisión.', prerequisites: ['OD-310'], blockOrder: 5 },
  { code: 'OD-401', name: 'Cirugía Bucal y Maxilofacial', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Exodoncias complejas y anestesiología local.', prerequisites: ['OD-301'], blockOrder: 6 },
  { code: 'OD-410', name: 'Prostodoncia Total y Parcial', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Rehabilitación oral fija y removible.', prerequisites: ['OD-310'], blockOrder: 6 },
  { code: 'OD-420', name: 'Odontopediatría', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Manejo clínico infantil y prevención.', prerequisites: ['OD-310'], blockOrder: 6 },
  { code: 'OD-501', name: 'Clínica Integral y Servicio Social', uv: 8, courseType: 'practica', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Atención integral de pacientes y servicio social obligatorio.', prerequisites: ['OD-320', 'OD-330', 'OD-401', 'OD-410'], blockOrder: 7 },
];

const CIENCIAS_ESPACIALES_COURSES: SampleCourseSeed[] = [
  { code: 'EG-011', name: 'Español General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Redacción técnica y comunicación científica.', prerequisites: [], blockOrder: 1 },
  { code: 'FF-101', name: 'Filosofía General', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Pensamiento científico y humanidades.', prerequisites: [], blockOrder: 1 },
  { code: 'HH-101', name: 'Historia de Honduras', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Contexto nacional.', prerequisites: [], blockOrder: 1 },
  { code: 'SC-101', name: 'Sociología', uv: 4, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 2, difficultyReason: 'Territorio y sociedad.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-110', name: 'Matemática I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Base algebraica y trigonométrica.', prerequisites: [], blockOrder: 1 },
  { code: 'MM-111', name: 'Geometría y Trigonometría', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Geometría espacial y trigonometría esférica.', prerequisites: [], blockOrder: 1 },

  { code: 'CE-101', name: 'Introducción a las Ciencias Espaciales', uv: 3, courseType: 'asignatura', difficulty: 'facil', difficultyScore: 3, difficultyReason: 'Panorama de observación terrestre, SIG y astronomía.', prerequisites: [], blockOrder: 2 },
  { code: 'MM-201', name: 'Cálculo I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Derivadas y modelado continuo.', prerequisites: ['MM-110', 'MM-111'], blockOrder: 2 },
  { code: 'MM-202', name: 'Cálculo II', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 9, difficultyReason: 'Integración y ecuaciones de trayectoria.', prerequisites: ['MM-201'], blockOrder: 3 },
  { code: 'FS-100', name: 'Física General I', uv: 5, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 8, difficultyReason: 'Mecánica orbital introductoria y laboratorio.', prerequisites: ['MM-201'], blockOrder: 3 },
  { code: 'CT-201', name: 'Cartografía y Geodesia', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 6, difficultyReason: 'Proyecciones cartográficas, datum y posicionamiento GNSS.', prerequisites: ['CE-101', 'MM-111'], blockOrder: 3 },
  { code: 'CT-210', name: 'Sistemas de Información Geográfica (SIG) I', uv: 4, courseType: 'asignatura', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Capas vectoriales, raster y bases espaciales.', prerequisites: ['CT-201'], blockOrder: 4 },
  { code: 'CT-301', name: 'Teledetección Espacial', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Procesamiento espectral de imágenes satelitales.', prerequisites: ['FS-100', 'CT-210'], blockOrder: 4 },
  { code: 'CT-310', name: 'Fotogrametría Digital y Drones', uv: 4, courseType: 'taller', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Taller práctico de ortomosaicos y modelos digitales de elevación.', prerequisites: ['CT-201'], blockOrder: 5 },
  { code: 'CT-401', name: 'Análisis Espacial Avanzado', uv: 4, courseType: 'asignatura', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Geoestadística y modelado territorial.', prerequisites: ['CT-210', 'CT-301'], blockOrder: 5 },
  { code: 'CT-501', name: 'Práctica Profesional Supervisada', uv: 6, courseType: 'practica', difficulty: 'dificil', difficultyScore: 7, difficultyReason: 'Práctica profesional en teledetección, geodesia o SIG.', prerequisites: ['CT-401'], blockOrder: 6 },
  { code: 'CT-510', name: 'Seminario Unipersonal de Ciencias Espaciales', uv: 3, courseType: 'unipersonal', difficulty: 'media', difficultyScore: 5, difficultyReason: 'Proyecto unipersonal de investigación geoespacial.', prerequisites: ['CT-401'], blockOrder: 6 },
];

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
    facultyIdAlias: undefined,
    faculty: 'Facultad de Humanidades y Artes',
    keywords: ['orientacion educativa', 'pedagogia orientacion', 'humanidades'],
    codePrefixes: ['PA'],
    totalUv: PEDAGOGIA_ORIENTACION_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: PEDAGOGIA_ORIENTACION_COURSES,
  } as SamplePensum,
  {
    id: 'ing-sistemas-unah',
    facultyId: 'ingenieria',
    careerName: 'Ingeniería en Sistemas',
    faculty: 'Facultad de Ingeniería',
    keywords: ['ingenieria en sistemas', 'sistemas', 'computacion', 'software', 'ingenieria'],
    codePrefixes: ['IS'],
    totalUv: ING_SISTEMAS_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: ING_SISTEMAS_COURSES,
  },
  {
    id: 'ing-civil-unah',
    facultyId: 'ingenieria',
    careerName: 'Ingeniería Civil',
    faculty: 'Facultad de Ingeniería',
    keywords: ['ingenieria civil', 'civil', 'estructuras', 'construccion'],
    codePrefixes: ['IC'],
    totalUv: ING_CIVIL_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: ING_CIVIL_COURSES,
  },
  {
    id: 'adm-empresas-unah',
    facultyId: 'economicas',
    careerName: 'Administración de Empresas',
    faculty: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    keywords: ['administracion de empresas', 'administracion', 'gerencia', 'economicas', 'mercadotecnia'],
    codePrefixes: ['AGE', 'DMC'],
    totalUv: ADM_EMPRESAS_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: ADM_EMPRESAS_COURSES,
  },
  {
    id: 'contaduria-finanzas-unah',
    facultyId: 'economicas',
    careerName: 'Contaduría Pública y Finanzas',
    faculty: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    keywords: ['contaduria', 'contabilidad', 'finanzas', 'auditoria', 'banca'],
    codePrefixes: ['CF'],
    totalUv: CONTADURIA_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: CONTADURIA_COURSES,
  },
  {
    id: 'medicina-unah',
    facultyId: 'medicas',
    careerName: 'Medicina y Cirugía',
    faculty: 'Facultad de Ciencias Médicas',
    keywords: ['medicina', 'cirugia', 'ciencias medicas', 'enfermeria', 'salud', 'nutricion'],
    codePrefixes: ['AN', 'EM', 'FM', 'PT', 'MI', 'CG', 'PD', 'GO', 'SP'],
    totalUv: MEDICINA_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: MEDICINA_COURSES,
  },
  {
    id: 'derecho-unah',
    facultyId: 'juridicas',
    careerName: 'Licenciatura en Derecho',
    faculty: 'Facultad de Ciencias Jurídicas',
    keywords: ['derecho', 'ciencias juridicas', 'abogacia', 'leyes', 'juridicas'],
    codePrefixes: ['CDE'],
    totalUv: DERECHO_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: DERECHO_COURSES,
  },
  {
    id: 'psicologia-unah',
    facultyId: 'sociales',
    careerName: 'Licenciatura en Psicología',
    faculty: 'Facultad de Ciencias Sociales',
    keywords: ['psicologia', 'ciencias sociales', 'sociales', 'trabajo social', 'periodismo'],
    codePrefixes: ['PS'],
    totalUv: PSICOLOGIA_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: PSICOLOGIA_COURSES,
  },
  {
    id: 'matematica-ciencias-unah',
    facultyId: 'ciencias',
    careerName: 'Licenciatura en Matemática (Facultad de Ciencias)',
    faculty: 'Facultad de Ciencias',
    keywords: ['facultad de ciencias', 'matematica', 'fisica', 'biologia', 'microbiologia', 'ciencias'],
    codePrefixes: ['MM'],
    totalUv: CIENCIAS_MATEMATICA_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: CIENCIAS_MATEMATICA_COURSES,
  },
  {
    id: 'quimica-farmacia-unah',
    facultyId: 'quimica',
    careerName: 'Licenciatura en Química y Farmacia',
    faculty: 'Facultad de Química y Farmacia',
    keywords: ['quimica y farmacia', 'quimica', 'farmacia'],
    codePrefixes: ['QQ', 'FC'],
    totalUv: QUIMICA_FARMACIA_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: QUIMICA_FARMACIA_COURSES,
  },
  {
    id: 'cirugia-dental-unah',
    facultyId: 'odontologia',
    careerName: 'Doctorado en Cirugía Dental',
    faculty: 'Facultad de Odontología',
    keywords: ['odontologia', 'cirugia dental', 'dental'],
    codePrefixes: ['OD'],
    totalUv: ODONTOLOGIA_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: ODONTOLOGIA_COURSES,
  },
  {
    id: 'ciencias-espaciales-unah',
    facultyId: 'espaciales',
    careerName: 'Ciencia y Tecnologías de la Información Geográfica',
    faculty: 'Facultad de Ciencias Espaciales',
    keywords: ['ciencias espaciales', 'espaciales', 'astronomia', 'geografica', 'sig', 'faces', 'aeronautica'],
    codePrefixes: ['CT', 'CE'],
    totalUv: CIENCIAS_ESPACIALES_COURSES.reduce((s, c) => s + c.uv, 0),
    courses: CIENCIAS_ESPACIALES_COURSES,
  },
];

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

  // Exact or id match first
  const directById = SAMPLE_PENSUMS.filter((p) => p.facultyId === norm);
  if (directById.length > 0) return directById;

  // Distinguish "Facultad de Ciencias" from "Ciencias Económicas/Médicas/Jurídicas/Sociales/Espaciales"
  if (norm === 'ciencias' || norm === 'facultad de ciencias') {
    return SAMPLE_PENSUMS.filter((p) => p.facultyId === 'ciencias');
  }

  const byFacultyName = SAMPLE_PENSUMS.filter((p) => {
    const fNorm = normalizePlanText(p.faculty);
    if (fNorm === norm) return true;
    // Do not let "Facultad de Ciencias" match "Ciencias Económicas/Médicas/Jurídicas/Sociales/Espaciales"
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

export function resolveBuiltInFacultyPlan(
  careerHint?: string,
  facultyHint?: string,
  existingCourses: Array<{ code: string }> = []
): SamplePensum | null {
  const cNorm = normalizePlanText(careerHint || '');
  const fNorm = normalizePlanText(facultyHint || '');

  // Extract course code prefixes from student's existing courses (e.g. IS-210 -> IS)
  const prefixCounts = new Map<string, number>();
  for (const c of existingCourses) {
    const m = String(c.code || '').toUpperCase().match(/^([A-Z]{2,5})/);
    if (!m) continue;
    const prefix = m[1];
    if (['EG', 'FF', 'HH', 'SC', 'IN', 'BI'].includes(prefix)) continue;
    prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
  }

  let bestPlan: SamplePensum | null = null;
  let bestScore = 0;

  for (const plan of SAMPLE_PENSUMS) {
    let score = 0;
    const planCareer = normalizePlanText(plan.careerName);
    const planFaculty = normalizePlanText(plan.faculty);

    if (cNorm) {
      if (planCareer === cNorm) score += 120;
      else if (planCareer.includes(cNorm) || cNorm.includes(planCareer)) score += 70;
      for (const kw of plan.keywords) {
        const kwNorm = normalizePlanText(kw);
        if (cNorm.includes(kwNorm)) score += 45;
      }
      if (plan.id === 'pedagogia-orientacion-unah' && /orientacion/.test(cNorm)) {
        score += 60;
      }
      if (plan.id === 'pedagogia-admon-unah' && /admon|administracion|planeamiento/.test(cNorm)) {
        score += 60;
      }
    }

    if (fNorm) {
      if (plan.facultyId === fNorm || planFaculty === fNorm) {
        score += 55;
      } else if (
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
