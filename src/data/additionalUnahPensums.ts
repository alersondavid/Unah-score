import type { SampleCourseSeed, SamplePensum } from './samplePensums';

const c = (
  code: string,
  name: string,
  uv: number,
  difficulty: 'facil' | 'media' | 'dificil',
  difficultyScore: number,
  blockOrder: number,
  prerequisites: string[] = [],
  courseType: 'asignatura' | 'taller' | 'practica' | 'unipersonal' = 'asignatura',
  difficultyReason = ''
): SampleCourseSeed => ({
  code,
  name,
  uv,
  courseType,
  difficulty,
  difficultyScore,
  difficultyReason:
    difficultyReason ||
    (difficulty === 'dificil'
      ? 'Materia de alta exigencia técnica y evaluaciones rigurosas.'
      : difficulty === 'media'
        ? 'Requiere práctica continua y aplicación teórica.'
        : 'Curso introductorio o formativo con evaluación continua.'),
  prerequisites,
  blockOrder,
});

const GEN_HUMANITIES: SampleCourseSeed[] = [
  c('EG-011', 'Español General', 4, 'facil', 2, 1),
  c('FF-101', 'Filosofía General', 4, 'facil', 2, 1),
  c('HH-101', 'Historia de Honduras', 4, 'facil', 2, 1),
  c('SC-101', 'Sociología', 4, 'facil', 2, 1),
];

const ING_TRUNK: SampleCourseSeed[] = [
  ...GEN_HUMANITIES,
  c('MM-110', 'Matemática I', 5, 'dificil', 7, 1),
  c('MM-111', 'Geometría y Trigonometría', 5, 'dificil', 7, 1),
  c('MM-201', 'Cálculo I', 5, 'dificil', 9, 2, ['MM-110', 'MM-111']),
  c('MM-211', 'Vectores y Matrices', 3, 'media', 6, 2, ['MM-110']),
  c('MM-202', 'Cálculo II', 5, 'dificil', 9, 3, ['MM-201']),
  c('FS-100', 'Física General I', 5, 'dificil', 8, 3, ['MM-201']),
  c('MM-411', 'Ecuaciones Diferenciales', 3, 'dificil', 8, 4, ['MM-202']),
];

const ECON_TRUNK: SampleCourseSeed[] = [
  ...GEN_HUMANITIES,
  c('DET-175', 'Métodos Cuantitativos I', 5, 'dificil', 7, 1),
  c('AGE-102', 'Administración I', 4, 'facil', 3, 2),
  c('CF-014', 'Contabilidad I', 4, 'media', 6, 2, ['DET-175']),
  c('DET-280', 'Métodos Cuantitativos II', 5, 'dificil', 8, 2, ['DET-175']),
  c('CE-020', 'Principios de Economía', 4, 'media', 5, 3, ['DET-175']),
  c('DET-385', 'Métodos Cuantitativos III', 5, 'dificil', 8, 3, ['DET-280']),
];

function makePlan(
  id: string,
  facultyId: SamplePensum['facultyId'],
  careerName: string,
  faculty: string,
  keywords: string[],
  codePrefixes: string[],
  courses: SampleCourseSeed[]
): SamplePensum {
  return {
    id,
    facultyId,
    careerName,
    faculty,
    keywords,
    codePrefixes,
    totalUv: courses.reduce((s, item) => s + item.uv, 0),
    courses,
  };
}

export const ADDITIONAL_UNAH_PENSUMS: SamplePensum[] = [
  // ---------- FACULTAD DE INGENIERÍA ----------
  makePlan(
    'ing-electrica-unah',
    'ingenieria',
    'Ingeniería Eléctrica Industrial',
    'Facultad de Ingeniería',
    ['ingenieria electrica', 'electrica industrial', 'potencia', 'circuitos'],
    ['IE'],
    [
      ...ING_TRUNK,
      c('FS-200', 'Física General II', 5, 'dificil', 9, 4, ['FS-100', 'MM-202']),
      c('IE-210', 'Análisis de Circuitos Eléctricos I', 5, 'dificil', 8, 4, ['MM-411', 'FS-200']),
      c('IE-310', 'Análisis de Circuitos Eléctricos II', 5, 'dificil', 8, 5, ['IE-210']),
      c('IE-320', 'Electromagnetismo Aplicado', 4, 'dificil', 9, 5, ['FS-200', 'MM-411']),
      c('IE-410', 'Electrónica I', 4, 'media', 6, 5, ['IE-210']),
      c('IE-420', 'Máquinas Eléctricas I', 5, 'dificil', 8, 6, ['IE-310', 'IE-320']),
      c('IE-510', 'Sistemas de Potencia I', 4, 'dificil', 8, 6, ['IE-420']),
      c('IE-520', 'Control Automático e Instrumentación', 4, 'media', 6, 6, ['IE-310', 'MM-411']),
      c('IE-530', 'Taller de Instalaciones Eléctricas Industriales', 3, 'facil', 4, 7, ['IE-310'], 'taller'),
      c('IE-910', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['IE-510', 'IE-530'], 'practica'),
      c('IE-920', 'Seminario Unipersonal de Energía y Potencia', 3, 'media', 5, 7, ['IE-510'], 'unipersonal'),
    ]
  ),

  makePlan(
    'ing-mecanica-unah',
    'ingenieria',
    'Ingeniería Mecánica Industrial',
    'Facultad de Ingeniería',
    ['ingenieria mecanica', 'mecanica industrial', 'termodinamica', 'maquinas'],
    ['IM'],
    [
      ...ING_TRUNK,
      c('DQ-101', 'Dibujo Técnico y CAD', 3, 'facil', 3, 2, [], 'taller'),
      c('IM-210', 'Estática Aplicada', 4, 'dificil', 8, 4, ['FS-100', 'MM-202']),
      c('IM-220', 'Dinámica de Cuerpos Rígidos', 4, 'dificil', 8, 4, ['IM-210']),
      c('IM-310', 'Mecánica de Materiales', 4, 'dificil', 8, 5, ['IM-210']),
      c('IM-320', 'Termodinámica I', 4, 'dificil', 8, 5, ['FS-100', 'MM-202']),
      c('IM-410', 'Mecánica de Fluidos', 4, 'dificil', 8, 5, ['IM-220', 'MM-411']),
      c('IM-420', 'Transferencia de Calor', 4, 'dificil', 8, 6, ['IM-320', 'IM-410']),
      c('IM-510', 'Diseño de Elementos de Máquinas', 4, 'media', 6, 6, ['IM-310', 'IM-220']),
      c('IM-520', 'Taller de Procesos de Manufactura CNC', 3, 'facil', 4, 6, ['IM-310'], 'taller'),
      c('IM-910', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['IM-510', 'IM-520'], 'practica'),
      c('IM-920', 'Seminario Unipersonal de Ingeniería Mecánica', 3, 'media', 5, 7, ['IM-510'], 'unipersonal'),
    ]
  ),

  makePlan(
    'ing-quimica-unah',
    'ingenieria',
    'Ingeniería Química Industrial',
    'Facultad de Ingeniería',
    ['ingenieria quimica', 'procesos quimicos', 'operaciones unitarias'],
    ['IQ', 'QQ'],
    [
      ...ING_TRUNK,
      c('QQ-101', 'Química General I', 5, 'dificil', 7, 2, ['MM-110']),
      c('QQ-211', 'Química Orgánica I', 5, 'dificil', 8, 3, ['QQ-101']),
      c('IQ-210', 'Balances de Materia y Energía', 4, 'dificil', 8, 4, ['QQ-101', 'MM-202']),
      c('IQ-310', 'Termodinámica para Ingeniería Química', 4, 'dificil', 8, 4, ['IQ-210', 'MM-411']),
      c('IQ-320', 'Fenómenos de Transporte', 5, 'dificil', 9, 5, ['IQ-210', 'FS-100']),
      c('IQ-410', 'Operaciones Unitarias I', 4, 'dificil', 8, 5, ['IQ-320']),
      c('IQ-420', 'Ingeniería de las Reacciones Químicas', 4, 'dificil', 9, 6, ['IQ-310', 'MM-411']),
      c('IQ-510', 'Diseño de Plantas y Control de Procesos', 4, 'media', 6, 6, ['IQ-410', 'IQ-420']),
      c('IQ-520', 'Taller de Seguridad Industrial y Laboratorio de Procesos', 3, 'facil', 4, 6, ['IQ-410'], 'taller'),
      c('IQ-910', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['IQ-510', 'IQ-520'], 'practica'),
      c('IQ-920', 'Seminario Unipersonal de Procesos Químicos', 3, 'media', 5, 7, ['IQ-510'], 'unipersonal'),
    ]
  ),

  makePlan(
    'ing-industrial-unah',
    'ingenieria',
    'Ingeniería Industrial',
    'Facultad de Ingeniería',
    ['ingenieria industrial', 'operaciones', 'produccion', 'logistica', 'calidad'],
    ['II'],
    [
      ...ING_TRUNK,
      c('II-110', 'Introducción a la Ingeniería Industrial', 3, 'facil', 3, 2),
      c('II-210', 'Estadística Industrial y Probabilidad', 4, 'dificil', 7, 4, ['MM-202']),
      c('II-310', 'Ingeniería de Métodos y Estudio del Trabajo', 4, 'media', 5, 4, ['II-110', 'FS-100']),
      c('II-320', 'Investigación de Operaciones I', 4, 'dificil', 8, 5, ['MM-211', 'II-210']),
      c('II-410', 'Control Estadístico de la Calidad', 4, 'media', 6, 5, ['II-210']),
      c('II-420', 'Planeación y Control de la Producción', 4, 'media', 6, 6, ['II-320']),
      c('II-510', 'Logística y Cadena de Suministro', 4, 'media', 5, 6, ['II-420']),
      c('II-520', 'Taller de Lean Manufacturing y Six Sigma', 3, 'facil', 4, 6, ['II-410'], 'taller'),
      c('II-910', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['II-510', 'II-520'], 'practica'),
      c('II-920', 'Seminario Unipersonal de Productividad', 3, 'media', 5, 7, ['II-510'], 'unipersonal'),
    ]
  ),

  // ---------- FACULTAD DE CIENCIAS ECONÓMICAS ----------
  makePlan(
    'economia-unah',
    'economicas',
    'Economía',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['economia', 'macroeconomia', 'microeconomia', 'econometria'],
    ['CE'],
    [
      ...ECON_TRUNK,
      c('CE-110', 'Microeconomía I', 4, 'dificil', 7, 4, ['CE-020', 'DET-385']),
      c('CE-120', 'Macroeconomía I', 4, 'dificil', 7, 4, ['CE-020', 'DET-385']),
      c('CE-210', 'Microeconomía II', 4, 'dificil', 8, 5, ['CE-110']),
      c('CE-220', 'Macroeconomía II', 4, 'dificil', 8, 5, ['CE-120']),
      c('CE-310', 'Econometría I', 4, 'dificil', 9, 5, ['DET-385', 'CE-110']),
      c('CE-320', 'Economía Internacional y Política Monetaria', 4, 'media', 6, 6, ['CE-220']),
      c('CE-410', 'Formulación y Evaluación de Proyectos', 4, 'media', 6, 6, ['CE-210', 'CF-014']),
      c('CE-420', 'Taller de Análisis Coyuntural y Datos Económicos', 3, 'facil', 4, 6, ['CE-310'], 'taller'),
      c('CE-490', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['CE-320', 'CE-410'], 'practica'),
      c('CE-495', 'Seminario Unipersonal de Tesis Económica', 3, 'media', 5, 7, ['CE-310'], 'unipersonal'),
    ]
  ),

  makePlan(
    'mercadotecnia-unah',
    'economicas',
    'Mercadotecnia',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['mercadotecnia', 'marketing', 'publicidad', 'consumidor', 'ventas'],
    ['DMC'],
    [
      ...ECON_TRUNK,
      c('DMC-110', 'Mercadotecnia I', 4, 'facil', 3, 3, ['AGE-102']),
      c('DMC-210', 'Comportamiento del Consumidor', 4, 'facil', 4, 4, ['DMC-110']),
      c('DMC-220', 'Investigación de Mercados I', 4, 'media', 6, 4, ['DMC-110', 'DET-280']),
      c('DMC-310', 'Gestión de Producto, Precio y Marca', 4, 'media', 5, 5, ['DMC-210', 'CF-014']),
      c('DMC-320', 'Comunicación Integrada y Publicidad', 4, 'facil', 4, 5, ['DMC-210']),
      c('DMC-410', 'Marketing Digital y Analítica Comercial', 4, 'media', 5, 6, ['DMC-220']),
      c('DMC-420', 'Taller de Plan Estratégico de Mercadeo', 3, 'facil', 4, 6, ['DMC-310', 'DMC-410'], 'taller'),
      c('DMC-490', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['DMC-420'], 'practica'),
      c('DMC-495', 'Seminario Unipersonal de Estrategia Comercial', 3, 'media', 5, 7, ['DMC-410'], 'unipersonal'),
    ]
  ),

  makePlan(
    'informatica-administrativa-unah',
    'economicas',
    'Informática Administrativa',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['informatica administrativa', 'sistemas administrativos', 'gestion ti'],
    ['IA'],
    [
      ...ECON_TRUNK,
      c('IA-110', 'Introducción a la Informática Administrativa', 3, 'facil', 3, 2),
      c('IA-210', 'Lenguajes de Programación I', 4, 'media', 6, 3, ['IA-110', 'DET-175']),
      c('IA-220', 'Estructura de Datos y Lógica Empresarial', 4, 'dificil', 7, 4, ['IA-210']),
      c('IA-310', 'Base de Datos Corporativas', 4, 'media', 6, 4, ['IA-220']),
      c('IA-320', 'Análisis y Diseño de Sistemas Empresariales', 4, 'media', 6, 5, ['IA-310', 'AGE-102']),
      c('IA-410', 'Redes y Seguridad de la Información', 4, 'media', 6, 5, ['IA-220']),
      c('IA-420', 'Auditoría y Gobierno de TI', 4, 'media', 5, 6, ['IA-320', 'CF-014']),
      c('IA-430', 'Taller de Desarrollo Web Empresarial', 3, 'facil', 4, 6, ['IA-310'], 'taller'),
      c('IA-490', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['IA-420', 'IA-430'], 'practica'),
      c('IA-495', 'Seminario Unipersonal de Sistemas de Información', 3, 'media', 5, 7, ['IA-420'], 'unipersonal'),
    ]
  ),

  makePlan(
    'comercio-internacional-unah',
    'economicas',
    'Comercio Internacional',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['comercio internacional', 'exportacion', 'importacion', 'negocios internacionales'],
    ['CI'],
    [
      ...ECON_TRUNK,
      c('CI-110', 'Fundamentos de Comercio Internacional', 4, 'facil', 3, 3, ['CE-020']),
      c('CI-210', 'Geografía Económica y Mercados Globales', 4, 'facil', 4, 4, ['CI-110']),
      c('CI-220', 'Tratados Comerciales e Integración Regional', 4, 'media', 5, 4, ['CI-110']),
      c('CI-310', 'Logística y Transporte Internacional', 4, 'media', 6, 5, ['CI-210']),
      c('CI-320', 'Finanzas y Medios de Pago Internacionales', 4, 'dificil', 7, 5, ['CF-014', 'DET-385']),
      c('CI-410', 'Gestión de Exportaciones e Importaciones', 4, 'media', 6, 6, ['CI-310', 'CI-220']),
      c('CI-420', 'Taller de Incoterms y Simulación Negociadora', 3, 'facil', 4, 6, ['CI-410'], 'taller'),
      c('CI-490', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['CI-410', 'CI-320'], 'practica'),
      c('CI-495', 'Seminario Unipersonal de Comercio Exterior', 3, 'media', 5, 7, ['CI-410'], 'unipersonal'),
    ]
  ),

  makePlan(
    'admon-aduanera-unah',
    'economicas',
    'Administración Aduanera',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['administracion aduanera', 'aduanas', 'aranceles', 'merceologia'],
    ['AA'],
    [
      ...ECON_TRUNK,
      c('AA-110', 'Introducción al Sistema Aduanero', 4, 'facil', 3, 3, ['AGE-102']),
      c('AA-210', 'Merceología I', 4, 'media', 6, 4, ['AA-110']),
      c('AA-220', 'Clasificación Arancelaria (SAC)', 4, 'dificil', 7, 4, ['AA-210']),
      c('AA-310', 'Legislación y Regímenes Aduaneros (CAUCA/RECAUCA)', 4, 'dificil', 7, 5, ['AA-110']),
      c('AA-320', 'Valoración Aduanera y Tributación', 4, 'dificil', 7, 5, ['CF-014', 'AA-220']),
      c('AA-410', 'Gestión Portuaria y Despacho de Mercancías', 4, 'media', 6, 6, ['AA-310']),
      c('AA-420', 'Taller de Declaración Única Aduanera (DUCA)', 3, 'facil', 4, 6, ['AA-320'], 'taller'),
      c('AA-490', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['AA-410', 'AA-420'], 'practica'),
      c('AA-495', 'Seminario Unipersonal de Gestión Aduanera', 3, 'media', 5, 7, ['AA-410'], 'unipersonal'),
    ]
  ),

  makePlan(
    'banca-finanzas-unah',
    'economicas',
    'Banca y Finanzas',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['banca y finanzas', 'banca', 'inversiones', 'mercados financieros'],
    ['BF', 'CF'],
    [
      ...ECON_TRUNK,
      c('CF-020', 'Contabilidad II', 4, 'dificil', 7, 3, ['CF-014']),
      c('BF-210', 'Matemática Financiera y Actuarial', 4, 'dificil', 8, 4, ['DET-385']),
      c('BF-220', 'Instituciones y Mercados Financieros', 4, 'media', 5, 4, ['CE-020']),
      c('BF-310', 'Análisis Financiero y Crédito Bancario', 4, 'dificil', 8, 5, ['CF-020', 'BF-210']),
      c('BF-320', 'Gestión Bancaria y Tesorería', 4, 'media', 6, 5, ['BF-220']),
      c('BF-410', 'Administración de Riesgos y Portafolios', 4, 'dificil', 8, 6, ['BF-310']),
      c('BF-420', 'Taller de Modelado Financiero y Valuación', 3, 'facil', 4, 6, ['BF-310'], 'taller'),
      c('BF-490', 'Práctica Profesional Supervisada', 6, 'dificil', 7, 7, ['BF-410', 'BF-420'], 'practica'),
      c('BF-495', 'Seminario Unipersonal de Mercados Financieros', 3, 'media', 5, 7, ['BF-410'], 'unipersonal'),
    ]
  ),

  // ---------- FACULTAD DE CIENCIAS MÉDICAS ----------
  makePlan(
    'enfermeria-unah',
    'medicas',
    'Enfermería',
    'Facultad de Ciencias Médicas',
    ['enfermeria', 'cuidado clinico', 'salud comunitaria'],
    ['EN'],
    [
      ...GEN_HUMANITIES,
      c('BI-121', 'Biología General', 4, 'media', 5, 1),
      c('QQ-103', 'Química General y Bioquímica', 5, 'dificil', 7, 1),
      c('AN-101', 'Anatomía y Fisiología Humana', 6, 'dificil', 8, 2, ['BI-121']),
      c('EN-110', 'Fundamentos de Enfermería', 5, 'media', 6, 2, ['BI-121']),
      c('EN-210', 'Microbiología y Parasitología Aplicada', 4, 'dificil', 7, 3, ['BI-121', 'QQ-103']),
      c('EN-220', 'Farmacología Clínica para Enfermería', 4, 'dificil', 7, 3, ['AN-101']),
      c('EN-310', 'Enfermería Médico-Quirúrgica I', 6, 'dificil', 8, 4, ['EN-110', 'EN-220']),
      c('EN-320', 'Enfermería Materno-Infantil', 6, 'dificil', 8, 5, ['EN-310']),
      c('EN-410', 'Enfermería en Salud Comunitaria', 5, 'media', 6, 5, ['EN-110', 'SC-101']),
      c('EN-420', 'Taller de Procedimientos y Cuidados Críticos', 4, 'media', 5, 6, ['EN-310'], 'taller'),
      c('EN-501', 'Servicio Social y Práctica Hospitalaria', 8, 'dificil', 8, 7, ['EN-320', 'EN-410'], 'practica'),
    ]
  ),

  makePlan(
    'nutricion-unah',
    'medicas',
    'Nutrición',
    'Facultad de Ciencias Médicas',
    ['nutricion', 'dietetica', 'bromatologia', 'alimentos'],
    ['NT'],
    [
      ...GEN_HUMANITIES,
      c('BI-121', 'Biología General', 4, 'media', 5, 1),
      c('QQ-103', 'Química y Bioquímica Básica', 5, 'dificil', 7, 1),
      c('NT-201', 'Anatomía y Fisiología de la Nutrición', 5, 'dificil', 8, 2, ['BI-121']),
      c('NT-210', 'Bioquímica Nutricional', 5, 'dificil', 8, 3, ['QQ-103', 'NT-201']),
      c('NT-301', 'Evaluación del Estado Nutricional', 4, 'media', 6, 3, ['NT-201']),
      c('NT-310', 'Bromatología y Química de Alimentos', 4, 'media', 6, 4, ['QQ-103']),
      c('NT-320', 'Dietoterapia y Nutrición Clínica', 5, 'dificil', 8, 5, ['NT-210', 'NT-301']),
      c('NT-410', 'Nutrición Comunitaria y Seguridad Alimentaria', 4, 'media', 5, 5, ['NT-301']),
      c('NT-420', 'Taller de Técnicas Culinarias y Menús Terapéuticos', 3, 'facil', 4, 6, ['NT-310'], 'taller'),
      c('NT-501', 'Práctica Clínica y Servicio Social en Nutrición', 8, 'dificil', 7, 7, ['NT-320', 'NT-410'], 'practica'),
    ]
  ),

  makePlan(
    'fonoaudiologia-unah',
    'medicas',
    'Fonoaudiología',
    'Facultad de Ciencias Médicas',
    ['fonoaudiologia', 'audiologia', 'lenguaje', 'habla'],
    ['FN'],
    [
      ...GEN_HUMANITIES,
      c('BI-121', 'Biología Humana', 4, 'media', 5, 1),
      c('FN-110', 'Introducción a la Fonoaudiología', 3, 'facil', 3, 1),
      c('FN-201', 'Anatomofisiología Auditiva y Fonoarticulatoria', 5, 'dificil', 8, 2, ['BI-121']),
      c('FN-210', 'Lingüística y Desarrollo del Lenguaje', 4, 'media', 5, 2, ['EG-011']),
      c('FN-301', 'Audiología Básica y Pruebas Auditivas', 5, 'dificil', 7, 3, ['FN-201']),
      c('FN-310', 'Patología del Habla, Voz y Deglución', 5, 'dificil', 8, 4, ['FN-201', 'FN-210']),
      c('FN-401', 'Terapia e Intervención Fonoaudiológica', 5, 'media', 6, 5, ['FN-310']),
      c('FN-410', 'Taller de Audiometría y Rehabilitación Vocal', 3, 'facil', 4, 5, ['FN-301'], 'taller'),
      c('FN-501', 'Práctica Clínica Fonoaudiológica', 7, 'dificil', 7, 6, ['FN-401', 'FN-410'], 'practica'),
    ]
  ),

  makePlan(
    'terapia-funcional-unah',
    'medicas',
    'Terapia Funcional',
    'Facultad de Ciencias Médicas',
    ['terapia funcional', 'fisioterapia', 'rehabilitacion', 'kinesiologia'],
    ['TF'],
    [
      ...GEN_HUMANITIES,
      c('BI-121', 'Biología General', 4, 'media', 5, 1),
      c('TF-110', 'Anatomía Musculoesquelética', 5, 'dificil', 8, 2, ['BI-121']),
      c('TF-210', 'Fisiología del Movimiento y Biomecánica', 5, 'dificil', 8, 3, ['TF-110']),
      c('TF-220', 'Kinesiología y Evaluación Postural', 4, 'media', 6, 3, ['TF-110']),
      c('TF-310', 'Agentes Físicos y Electroterapia', 4, 'media', 5, 4, ['TF-210']),
      c('TF-320', 'Rehabilitación Ortopédica y Deportiva', 5, 'dificil', 7, 5, ['TF-220']),
      c('TF-410', 'Neurorrehabilitación Funcional', 5, 'dificil', 8, 5, ['TF-210']),
      c('TF-420', 'Taller de Terapia Manual y Órtesis', 3, 'facil', 4, 6, ['TF-320'], 'taller'),
      c('TF-501', 'Práctica Clínica Hospitalaria de Rehabilitación', 7, 'dificil', 7, 7, ['TF-410', 'TF-420'], 'practica'),
    ]
  ),

  makePlan(
    'radiotecnologia-unah',
    'medicas',
    'Radiotecnología',
    'Facultad de Ciencias Médicas',
    ['radiotecnologia', 'imagenologia', 'radiologia', 'tomografia'],
    ['RT'],
    [
      ...GEN_HUMANITIES,
      c('MM-110', 'Matemática I', 5, 'dificil', 7, 1),
      c('BI-121', 'Biología y Anatomía Básica', 4, 'media', 5, 1),
      c('RT-201', 'Física de las Radiaciones', 5, 'dificil', 8, 2, ['MM-110']),
      c('RT-210', 'Anatomía Radiológica', 5, 'dificil', 7, 2, ['BI-121']),
      c('RT-301', 'Protección Radiológica y Dosimetría', 4, 'media', 6, 3, ['RT-201']),
      c('RT-310', 'Técnicas Radiográficas Convencionales', 5, 'media', 6, 4, ['RT-210', 'RT-301']),
      c('RT-401', 'Tomografía Computarizada y Resonancia Magnética', 5, 'dificil', 8, 5, ['RT-310']),
      c('RT-410', 'Taller de Posicionamiento y Control de Calidad de Imagen', 3, 'facil', 4, 5, ['RT-310'], 'taller'),
      c('RT-501', 'Práctica Clínica de Imagenología Hospitalaria', 7, 'dificil', 7, 6, ['RT-401', 'RT-410'], 'practica'),
    ]
  ),

  // ---------- FACULTAD DE HUMANIDADES Y ARTES ----------
  makePlan(
    'arquitectura-unah',
    'humanidades',
    'Arquitectura',
    'Facultad de Humanidades y Artes',
    ['arquitectura', 'diseno arquitectonico', 'urbanismo'],
    ['ARQ'],
    [
      ...GEN_HUMANITIES,
      c('MM-110', 'Matemática I', 5, 'dificil', 7, 1),
      c('MM-111', 'Geometría y Trigonometría', 5, 'dificil', 7, 1),
      c('ARQ-101', 'Fundamentos del Diseño Arquitectónico', 5, 'media', 6, 2, [], 'taller'),
      c('ARQ-102', 'Geometría Descriptiva y Dibujo Arquitectónico', 4, 'media', 6, 2, ['MM-111'], 'taller'),
      c('ARQ-201', 'Taller de Diseño Arquitectónico I', 6, 'dificil', 8, 3, ['ARQ-101', 'ARQ-102'], 'taller'),
      c('ARQ-210', 'Historia de la Arquitectura', 4, 'facil', 3, 3, ['HH-101']),
      c('ARQ-301', 'Taller de Diseño Arquitectónico II', 6, 'dificil', 8, 4, ['ARQ-201'], 'taller'),
      c('ARQ-310', 'Estructuras y Sistemas Constructivos', 4, 'dificil', 8, 4, ['MM-110']),
      c('ARQ-401', 'Urbanismo y Diseño Ambiental', 4, 'media', 6, 5, ['ARQ-301']),
      c('ARQ-410', 'Modelado BIM y Representación Digital', 4, 'media', 5, 5, ['ARQ-201'], 'taller'),
      c('ARQ-501', 'Práctica Profesional en Estudio u Obra', 6, 'dificil', 7, 6, ['ARQ-401', 'ARQ-310'], 'practica'),
      c('ARQ-510', 'Proyecto Unipersonal de Graduación Arquitectónica', 4, 'dificil', 8, 6, ['ARQ-401'], 'unipersonal'),
    ]
  ),

  makePlan(
    'lenguas-extranjeras-unah',
    'humanidades',
    'Lenguas Extranjeras',
    'Facultad de Humanidades y Artes',
    ['lenguas extranjeras', 'ingles', 'frances', 'idiomas', 'traduccion'],
    ['LE'],
    [
      ...GEN_HUMANITIES,
      c('LE-101', 'Inglés I (Comunicativo)', 5, 'facil', 3, 1),
      c('LE-102', 'Inglés II (Intermedio)', 5, 'media', 5, 2, ['LE-101']),
      c('LE-201', 'Fonética y Fonología Inglesa', 4, 'dificil', 7, 3, ['LE-102']),
      c('LE-202', 'Morfosintaxis y Redacción en Inglés', 4, 'dificil', 7, 3, ['LE-102']),
      c('LE-210', 'Francés I', 5, 'media', 5, 3),
      c('LE-301', 'Francés II', 5, 'media', 6, 4, ['LE-210']),
      c('LE-310', 'Traducción e Interpretación General', 4, 'media', 6, 5, ['LE-202']),
      c('LE-401', 'Metodología de la Enseñanza de Lenguas', 4, 'media', 5, 5, ['LE-201', 'LE-202']),
      c('LE-410', 'Taller de Conversación y Laboratorio Fonético', 3, 'facil', 3, 6, ['LE-201'], 'taller'),
      c('LE-501', 'Práctica Profesional Docente / Traducción', 6, 'dificil', 7, 7, ['LE-401', 'LE-310'], 'practica'),
      c('LE-510', 'Seminario Unipersonal de Lingüística Aplicada', 3, 'media', 5, 7, ['LE-401'], 'unipersonal'),
    ]
  ),

  makePlan(
    'letras-unah',
    'humanidades',
    'Letras',
    'Facultad de Humanidades y Artes',
    ['letras', 'literatura', 'linguistica', 'espanol'],
    ['LT'],
    [
      ...GEN_HUMANITIES,
      c('LT-101', 'Introducción a los Estudios Literarios', 4, 'facil', 3, 2, ['EG-011']),
      c('LT-201', 'Lingüística General', 4, 'media', 6, 2, ['EG-011']),
      c('LT-210', 'Morfología y Sintaxis del Español', 4, 'dificil', 7, 3, ['LT-201']),
      c('LT-301', 'Literatura Clásica y Medieval', 4, 'media', 5, 3, ['LT-101']),
      c('LT-310', 'Literatura Hispanoamericana', 4, 'media', 5, 4, ['LT-101']),
      c('LT-401', 'Literatura Hondureña', 4, 'facil', 4, 5, ['LT-310', 'HH-101']),
      c('LT-410', 'Teoría y Crítica Literaria', 4, 'dificil', 7, 5, ['LT-301', 'LT-310']),
      c('LT-420', 'Taller de Creación y Edición de Textos', 3, 'facil', 3, 6, ['LT-210'], 'taller'),
      c('LT-501', 'Práctica Profesional en Edición o Docencia', 6, 'dificil', 7, 7, ['LT-410'], 'practica'),
      c('LT-510', 'Seminario Unipersonal de Investigación Filológica', 3, 'media', 5, 7, ['LT-410'], 'unipersonal'),
    ]
  ),

  makePlan(
    'musica-unah',
    'humanidades',
    'Música',
    'Facultad de Humanidades y Artes',
    ['musica', 'solfeo', 'armonia', 'canto', 'instrumento'],
    ['MU'],
    [
      ...GEN_HUMANITIES,
      c('MU-101', 'Solfeo y Entrenamiento Auditivo I', 4, 'media', 6, 1),
      c('MU-102', 'Instrumento Principal I', 4, 'media', 6, 1, [], 'taller'),
      c('MU-201', 'Solfeo y Entrenamiento Auditivo II', 4, 'dificil', 7, 2, ['MU-101']),
      c('MU-202', 'Armonía Tonal I', 4, 'dificil', 7, 3, ['MU-201']),
      c('MU-301', 'Contrapunto e Historia de la Música', 4, 'media', 6, 4, ['MU-202']),
      c('MU-310', 'Conjunto Instrumental y Coral', 3, 'facil', 3, 4, ['MU-102'], 'taller'),
      c('MU-401', 'Arreglos, Orquestación y Dirección', 4, 'dificil', 7, 5, ['MU-301']),
      c('MU-410', 'Pedagogía y Didáctica Musical', 4, 'facil', 4, 5, ['MU-202']),
      c('MU-501', 'Práctica Escénica y Docente Musical', 6, 'dificil', 7, 6, ['MU-401', 'MU-310'], 'practica'),
      c('MU-510', 'Recital Unipersonal de Graduación', 4, 'dificil', 8, 6, ['MU-401'], 'unipersonal'),
    ]
  ),

  makePlan(
    'educacion-fisica-unah',
    'humanidades',
    'Educación Física',
    'Facultad de Humanidades y Artes',
    ['educacion fisica', 'deporte', 'recreacion', 'atletismo'],
    ['EF'],
    [
      ...GEN_HUMANITIES,
      c('BI-121', 'Biología General', 4, 'media', 5, 1),
      c('EF-101', 'Fundamentos de la Educación Física y Deporte', 4, 'facil', 3, 2),
      c('EF-201', 'Anatomía Funcional y Fisiología del Ejercicio', 5, 'dificil', 7, 2, ['BI-121']),
      c('EF-210', 'Atletismo y Gimnasia Formativa', 4, 'media', 5, 3, ['EF-101'], 'taller'),
      c('EF-301', 'Deportes Colectivos (Fútbol, Baloncesto, Voleibol)', 4, 'facil', 4, 4, ['EF-101'], 'taller'),
      c('EF-310', 'Teoría y Metodología del Entrenamiento Deportivo', 4, 'media', 6, 4, ['EF-201']),
      c('EF-401', 'Didáctica de la Educación Física y Recreación', 4, 'facil', 4, 5, ['EF-310']),
      c('EF-410', 'Evaluación Física y Primeros Auxilios Deportivos', 3, 'media', 5, 5, ['EF-201']),
      c('EF-501', 'Práctica Profesional en Centros Educativos y Clubes', 6, 'dificil', 7, 6, ['EF-401', 'EF-310'], 'practica'),
      c('EF-510', 'Seminario Unipersonal de Ciencias del Deporte', 3, 'media', 5, 6, ['EF-310'], 'unipersonal'),
    ]
  ),

  makePlan(
    'diseno-grafico-unah',
    'humanidades',
    'Diseño Gráfico',
    'Facultad de Humanidades y Artes',
    ['diseno grafico', 'ilustracion', 'tipografia', 'identidad visual'],
    ['DG'],
    [
      ...GEN_HUMANITIES,
      c('DG-101', 'Fundamentos del Diseño y Teoría del Color', 4, 'facil', 3, 1, [], 'taller'),
      c('DG-110', 'Dibujo Artístico e Ilustración', 4, 'media', 5, 2, ['DG-101'], 'taller'),
      c('DG-201', 'Tipografía y Composición Editorial', 4, 'media', 6, 2, ['DG-101']),
      c('DG-210', 'Diseño Vectorial e Identidad Corporativa', 4, 'media', 6, 3, ['DG-201'], 'taller'),
      c('DG-301', 'Fotografía Publicitaria y Retoque Digital', 4, 'facil', 4, 4, ['DG-110'], 'taller'),
      c('DG-310', 'Diseño de Empaques y Señalética', 4, 'media', 6, 4, ['DG-210']),
      c('DG-401', 'Diseño UX/UI y Multimedia Interactivo', 4, 'dificil', 7, 5, ['DG-210']),
      c('DG-410', 'Gestión de Proyectos Creativos y Preprensa', 3, 'media', 5, 5, ['DG-310']),
      c('DG-501', 'Práctica Profesional en Agencia o Estudio', 6, 'dificil', 7, 6, ['DG-401'], 'practica'),
      c('DG-510', 'Portafolio Unipersonal de Graduación', 3, 'media', 6, 6, ['DG-401'], 'unipersonal'),
    ]
  ),

  // ---------- FACULTAD DE CIENCIAS ----------
  makePlan(
    'fisica-unah',
    'ciencias',
    'Física',
    'Facultad de Ciencias',
    ['fisica', 'mecanica clasica', 'electromagnetismo', 'cuantica'],
    ['FS', 'MM'],
    [
      ...ING_TRUNK,
      c('FS-200', 'Física General II (Electromagnetismo)', 5, 'dificil', 9, 4, ['FS-100', 'MM-202']),
      c('MM-401', 'Cálculo Multivariable', 5, 'dificil', 9, 4, ['MM-202', 'MM-211']),
      c('FS-310', 'Mecánica Clásica Analítica', 4, 'dificil', 9, 5, ['FS-100', 'MM-411']),
      c('FS-320', 'Óptica y Física Moderna', 4, 'dificil', 8, 5, ['FS-200']),
      c('FS-410', 'Termodinámica y Mecánica Estadística', 4, 'dificil', 9, 6, ['FS-320', 'MM-401']),
      c('FS-420', 'Mecánica Cuántica I', 4, 'dificil', 9, 6, ['FS-310', 'FS-320']),
      c('FS-430', 'Taller de Física Experimental e Instrumentación', 3, 'media', 6, 6, ['FS-320'], 'taller'),
      c('FS-501', 'Práctica Profesional / Laboratorio de Investigación', 6, 'dificil', 7, 7, ['FS-420'], 'practica'),
      c('FS-510', 'Seminario Unipersonal de Física Teórica/Experimental', 3, 'media', 6, 7, ['FS-420'], 'unipersonal'),
    ]
  ),

  makePlan(
    'biologia-unah',
    'ciencias',
    'Biología',
    'Facultad de Ciencias',
    ['biologia', 'ecologia', 'botanica', 'zoologia', 'genetica'],
    ['BI', 'QQ'],
    [
      ...GEN_HUMANITIES,
      c('MM-110', 'Matemática I', 5, 'dificil', 7, 1),
      c('QQ-101', 'Química General I', 5, 'dificil', 7, 1),
      c('BI-121', 'Biología General', 4, 'media', 5, 1),
      c('BI-201', 'Biología Celular y Molecular', 5, 'dificil', 8, 2, ['BI-121', 'QQ-101']),
      c('BI-210', 'Botánica General y Sistemática', 5, 'media', 6, 3, ['BI-121']),
      c('BI-220', 'Zoología de Invertebrados y Vertebrados', 5, 'media', 6, 3, ['BI-121']),
      c('BI-301', 'Genética General', 5, 'dificil', 8, 4, ['BI-201']),
      c('BI-310', 'Ecología General y Conservación', 4, 'media', 5, 4, ['BI-210', 'BI-220']),
      c('BI-401', 'Fisiología Animal y Vegetal', 5, 'dificil', 7, 5, ['BI-201']),
      c('BI-410', 'Taller de Técnicas de Campo y Muestreo Biológico', 3, 'facil', 4, 5, ['BI-310'], 'taller'),
      c('BI-501', 'Práctica Profesional en Biodiversidad y Laboratorio', 6, 'dificil', 7, 6, ['BI-310', 'BI-410'], 'practica'),
      c('BI-510', 'Seminario Unipersonal de Investigación Biológica', 3, 'media', 5, 6, ['BI-301'], 'unipersonal'),
    ]
  ),

  makePlan(
    'microbiologia-unah',
    'ciencias',
    'Microbiología',
    'Facultad de Ciencias',
    ['microbiologia', 'bacteriologia', 'parasitologia', 'virologia', 'hematologia'],
    ['MB', 'QQ'],
    [
      ...GEN_HUMANITIES,
      c('BI-121', 'Biología General', 4, 'media', 5, 1),
      c('QQ-101', 'Química General', 5, 'dificil', 7, 1),
      c('QQ-211', 'Química Orgánica y Bioquímica', 5, 'dificil', 8, 2, ['QQ-101']),
      c('MB-201', 'Microbiología General', 5, 'dificil', 8, 2, ['BI-121', 'QQ-101']),
      c('MB-301', 'Bacteriología Médica e Industrial', 5, 'dificil', 9, 3, ['MB-201']),
      c('MB-310', 'Parasitología y Micología Clínica', 5, 'dificil', 8, 4, ['MB-201']),
      c('MB-320', 'Inmunología y Virología', 5, 'dificil', 9, 4, ['MB-201', 'QQ-211']),
      c('MB-401', 'Hematología y Química Clínica', 5, 'dificil', 8, 5, ['QQ-211']),
      c('MB-410', 'Taller de Bioseguridad y Diagnóstico Molecular', 3, 'media', 5, 5, ['MB-301'], 'taller'),
      c('MB-501', 'Práctica Hospitalaria y Laboratorio Clínico', 8, 'dificil', 8, 6, ['MB-310', 'MB-401'], 'practica'),
      c('MB-510', 'Seminario Unipersonal de Microbiología', 3, 'media', 5, 6, ['MB-320'], 'unipersonal'),
    ]
  ),

  makePlan(
    'geologia-unah',
    'ciencias',
    'Geología',
    'Facultad de Ciencias',
    ['geologia', 'mineralogia', 'petrologia', 'estratigrafia', 'hidrogeologia'],
    ['GE'],
    [
      ...GEN_HUMANITIES,
      c('MM-110', 'Matemática I', 5, 'dificil', 7, 1),
      c('QQ-101', 'Química General', 5, 'dificil', 7, 1),
      c('GE-101', 'Geología Física', 4, 'facil', 4, 2),
      c('GE-201', 'Mineralogía y Cristalografía', 5, 'dificil', 7, 2, ['QQ-101', 'GE-101']),
      c('GE-210', 'Petrología Ígnea, Sedimentaria y Metamórfica', 5, 'dificil', 8, 3, ['GE-201']),
      c('GE-301', 'Geología Estructural y Tectónica', 4, 'dificil', 8, 4, ['GE-210', 'MM-110']),
      c('GE-310', 'Estratigrafía y Paleontología', 4, 'media', 6, 4, ['GE-210']),
      c('GE-401', 'Hidrogeología y Riesgos Geológicos', 4, 'media', 6, 5, ['GE-301']),
      c('GE-410', 'Taller de Cartografía Geológica de Campo', 4, 'media', 5, 5, ['GE-301'], 'taller'),
      c('GE-501', 'Práctica Profesional en Geociencias', 6, 'dificil', 7, 6, ['GE-401', 'GE-410'], 'practica'),
      c('GE-510', 'Seminario Unipersonal de Tesis Geológica', 3, 'media', 5, 6, ['GE-401'], 'unipersonal'),
    ]
  ),

  // ---------- FACULTAD DE CIENCIAS SOCIALES ----------
  makePlan(
    'trabajo-social-unah',
    'sociales',
    'Trabajo Social',
    'Facultad de Ciencias Sociales',
    ['trabajo social', 'politicas sociales', 'comunidad', 'bienestar'],
    ['TS'],
    [
      ...GEN_HUMANITIES,
      c('TS-101', 'Introducción al Trabajo Social', 4, 'facil', 3, 1),
      c('TS-201', 'Teoría y Metodología del Trabajo Social I', 4, 'media', 5, 2, ['TS-101', 'SC-101']),
      c('TS-210', 'Política Social y Desarrollo Humano', 4, 'media', 5, 3, ['TS-201']),
      c('TS-301', 'Trabajo Social Individual y Familiar', 4, 'media', 6, 3, ['TS-201']),
      c('TS-310', 'Trabajo Social de Grupo y Organización Comunitaria', 4, 'media', 5, 4, ['TS-301']),
      c('TS-401', 'Formulación y Evaluación de Proyectos Sociales', 4, 'dificil', 7, 5, ['TS-210']),
      c('TS-410', 'Taller de Diagnóstico Participativo Comunitario', 3, 'facil', 4, 5, ['TS-310'], 'taller'),
      c('TS-501', 'Práctica Profesional Supervisada en Campo', 6, 'dificil', 7, 6, ['TS-401', 'TS-410'], 'practica'),
      c('TS-510', 'Seminario Unipersonal de Investigación Social', 3, 'media', 5, 6, ['TS-401'], 'unipersonal'),
    ]
  ),

  makePlan(
    'periodismo-unah',
    'sociales',
    'Periodismo',
    'Facultad de Ciencias Sociales',
    ['periodismo', 'comunicacion', 'prensa', 'medios', 'radio', 'television'],
    ['PE'],
    [
      ...GEN_HUMANITIES,
      c('PE-101', 'Introducción al Periodismo y Teoría de la Comunicación', 4, 'facil', 3, 1),
      c('PE-201', 'Redacción y Géneros Informativos', 4, 'media', 5, 2, ['EG-011', 'PE-101']),
      c('PE-210', 'Fotoperiodismo y Edición Visual', 4, 'facil', 4, 3, ['PE-101'], 'taller'),
      c('PE-301', 'Periodismo Interpretativo y de Investigación', 4, 'dificil', 7, 3, ['PE-201']),
      c('PE-310', 'Locución, Radio y Producción Audiovisual', 4, 'media', 5, 4, ['PE-201'], 'taller'),
      c('PE-401', 'Periodismo Digital y Gestión de Medios', 4, 'media', 5, 5, ['PE-301']),
      c('PE-410', 'Ética Periodística y Legislación de Medios', 3, 'facil', 3, 5, ['PE-201']),
      c('PE-501', 'Práctica Profesional en Medio de Comunicación', 6, 'dificil', 7, 6, ['PE-401', 'PE-310'], 'practica'),
      c('PE-510', 'Seminario Unipersonal de Reportaje Especial', 3, 'media', 5, 6, ['PE-301'], 'unipersonal'),
    ]
  ),

  makePlan(
    'sociologia-unah',
    'sociales',
    'Sociología',
    'Facultad de Ciencias Sociales',
    ['sociologia', 'teoria sociologica', 'investigacion social'],
    ['SC'],
    [
      ...GEN_HUMANITIES,
      c('SC-201', 'Teoría Sociológica Clásica', 4, 'media', 6, 2, ['SC-101']),
      c('SC-210', 'Metodología de la Investigación Cuantitativa', 4, 'dificil', 7, 2, ['SC-101']),
      c('SC-301', 'Teoría Sociológica Contemporánea', 4, 'dificil', 7, 3, ['SC-201']),
      c('SC-310', 'Métodos Cualitativos y Etnografía Social', 4, 'media', 5, 3, ['SC-101']),
      c('SC-401', 'Sociología Rural, Urbana y Desarrollo', 4, 'media', 5, 4, ['SC-301']),
      c('SC-410', 'Demografía y Estadística Social', 4, 'dificil', 7, 5, ['SC-210']),
      c('SC-420', 'Taller de Diseño de Encuestas y Análisis Social', 3, 'facil', 4, 5, ['SC-410'], 'taller'),
      c('SC-501', 'Práctica Profesional en Investigación Social', 6, 'dificil', 7, 6, ['SC-420'], 'practica'),
      c('SC-510', 'Seminario Unipersonal de Tesis Sociológica', 3, 'media', 6, 6, ['SC-301'], 'unipersonal'),
    ]
  ),

  makePlan(
    'historia-unah',
    'sociales',
    'Historia',
    'Facultad de Ciencias Sociales',
    ['historia', 'historiografia', 'patrimonio', 'archivo'],
    ['HH'],
    [
      ...GEN_HUMANITIES,
      c('HH-201', 'Teoría y Metodología de la Historia', 4, 'media', 6, 2, ['HH-101']),
      c('HH-210', 'Historia Antigua y Medieval', 4, 'media', 5, 2, ['HH-101']),
      c('HH-301', 'Historia Moderna y Contemporánea', 4, 'media', 5, 3, ['HH-210']),
      c('HH-310', 'Historia Colonial de Centroamérica', 4, 'media', 6, 3, ['HH-201']),
      c('HH-401', 'Historia Económica y Social de Honduras', 4, 'dificil', 7, 4, ['HH-310']),
      c('HH-410', 'Historiografía y Paleografía', 4, 'dificil', 7, 5, ['HH-201']),
      c('HH-420', 'Taller de Archivística y Conservación Documental', 3, 'facil', 4, 5, ['HH-410'], 'taller'),
      c('HH-501', 'Práctica Profesional en Archivo o Museo', 6, 'dificil', 7, 6, ['HH-420'], 'practica'),
      c('HH-510', 'Seminario Unipersonal de Investigación Histórica', 3, 'media', 5, 6, ['HH-401'], 'unipersonal'),
    ]
  ),

  makePlan(
    'antropologia-unah',
    'sociales',
    'Antropología',
    'Facultad de Ciencias Sociales',
    ['antropologia', 'arqueologia', 'etnografia', 'cultura'],
    ['AT'],
    [
      ...GEN_HUMANITIES,
      c('AT-101', 'Introducción a la Antropología General', 4, 'facil', 3, 1),
      c('AT-201', 'Antropología Social y Cultural', 4, 'media', 5, 2, ['AT-101']),
      c('AT-210', 'Arqueología General y Mesoamericana', 4, 'media', 6, 2, ['AT-101', 'HH-101']),
      c('AT-301', 'Etnografía y Trabajo de Campo', 4, 'media', 6, 3, ['AT-201']),
      c('AT-310', 'Antropología Lingüística', 4, 'media', 6, 4, ['AT-201']),
      c('AT-401', 'Gestión del Patrimonio Cultural y Museología', 4, 'facil', 4, 5, ['AT-210']),
      c('AT-410', 'Taller de Excavación Arqueológica y Registro Etnográfico', 3, 'media', 5, 5, ['AT-301', 'AT-210'], 'taller'),
      c('AT-501', 'Práctica Profesional en Antropología o Patrimonio', 6, 'dificil', 7, 6, ['AT-410'], 'practica'),
      c('AT-510', 'Seminario Unipersonal de Tesis Antropológica', 3, 'media', 5, 6, ['AT-301'], 'unipersonal'),
    ]
  ),

  // ---------- FACULTAD DE CIENCIAS ESPACIALES ----------
  makePlan(
    'astronomia-astrofisica-unah',
    'espaciales',
    'Astronomía y Astrofísica',
    'Facultad de Ciencias Espaciales',
    ['astronomia', 'astrofisica', 'observatorio', 'cosmologia', 'espaciales'],
    ['AA', 'CE'],
    [
      ...ING_TRUNK,
      c('CE-101', 'Introducción a las Ciencias Espaciales', 3, 'facil', 3, 2),
      c('FS-200', 'Física General II', 5, 'dificil', 9, 4, ['FS-100', 'MM-202']),
      c('AA-210', 'Astronomía Esférica y Mecánica Celeste', 4, 'dificil', 8, 4, ['MM-202', 'FS-100']),
      c('AA-310', 'Astrofísica Estelar y Espectroscopía', 4, 'dificil', 9, 5, ['AA-210', 'FS-200']),
      c('AA-320', 'Instrumentación Astronómica y Telescopios', 4, 'media', 6, 5, ['AA-210'], 'taller'),
      c('AA-410', 'Astrofísica Galáctica y Cosmología', 4, 'dificil', 9, 6, ['AA-310', 'MM-411']),
      c('AA-501', 'Práctica Profesional en Observatorio o Investigación', 6, 'dificil', 7, 7, ['AA-410', 'AA-320'], 'practica'),
      c('AA-510', 'Seminario Unipersonal de Astrofísica', 3, 'media', 6, 7, ['AA-410'], 'unipersonal'),
    ]
  ),

  makePlan(
    'ing-aeronautica-unah',
    'espaciales',
    'Ingeniería Aeronáutica',
    'Facultad de Ciencias Espaciales',
    ['ingenieria aeronautica', 'aeronautica', 'aviacion', 'aerodinamica', 'espaciales'],
    ['IAE'],
    [
      ...ING_TRUNK,
      c('CE-101', 'Introducción a las Ciencias Espaciales y Aeronáuticas', 3, 'facil', 3, 2),
      c('IAE-210', 'Aerodinámica Básica y Mecánica de Fluidos', 4, 'dificil', 8, 4, ['FS-100', 'MM-411']),
      c('IAE-310', 'Estructuras Aeroespaciales y Materiales', 4, 'dificil', 8, 5, ['MM-411', 'FS-100']),
      c('IAE-320', 'Mecánica de Vuelo y Estabilidad', 4, 'dificil', 9, 5, ['IAE-210']),
      c('IAE-410', 'Sistemas de Propulsión Aeronáutica', 4, 'dificil', 8, 6, ['IAE-210']),
      c('IAE-420', 'Aviónica y Navegación Aérea', 4, 'media', 6, 6, ['IAE-320']),
      c('IAE-430', 'Taller de Mantenimiento y Simulación de Vuelo', 3, 'facil', 4, 6, ['IAE-310'], 'taller'),
      c('IAE-501', 'Práctica Profesional Supervisada Aeronáutica', 6, 'dificil', 7, 7, ['IAE-410', 'IAE-430'], 'practica'),
      c('IAE-510', 'Seminario Unipersonal de Ingeniería Aeronáutica', 3, 'media', 5, 7, ['IAE-420'], 'unipersonal'),
    ]
  ),
];
