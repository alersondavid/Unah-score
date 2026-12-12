import type { SamplePensum } from './samplePensums';
import {
  ING_ELECTRICA_FULL,
  ING_MECANICA_FULL,
  ING_QUIMICA_FULL,
  ING_INDUSTRIAL_FULL,
  ING_AGRONOMICA_FULL,
  ING_AGROINDUSTRIAL_FULL,
  ING_FORESTAL_FULL,
  ING_ACUICOLA_FULL,
  INFORMATICA_ADM_FULL,
  ECONOMIA_FULL,
  MERCADOTECNIA_FULL,
  COMERCIO_INT_FULL,
  ADMON_ADUANERA_FULL,
  BANCA_FINANZAS_FULL,
  ADMON_PUBLICA_FULL,
  ASTRONOMIA_FULL,
  ING_AERONAUTICA_FULL,
} from './unahEngineeringEconCurricula';
import {
  ENFERMERIA_FULL,
  NUTRICION_FULL,
  FONOAUDIOLOGIA_FULL,
  TERAPIA_FUNCIONAL_FULL,
  RADIOTECNOLOGIA_FULL,
  ARQUITECTURA_FULL,
  LENGUAS_EXTRANJERAS_FULL,
  LETRAS_FULL,
  MUSICA_FULL,
  EDUCACION_FISICA_FULL,
  DISENO_GRAFICO_FULL,
  FILOSOFIA_FULL,
  FISICA_FULL,
  BIOLOGIA_FULL,
  MICROBIOLOGIA_FULL,
  GEOLOGIA_FULL,
  TRABAJO_SOCIAL_FULL,
  PERIODISMO_FULL,
  SOCIOLOGIA_FULL,
  HISTORIA_FULL,
  ANTROPOLOGIA_FULL,
  DESARROLLO_LOCAL_FULL,
} from './unahHealthSocialSciCurricula';

function makePlan(
  id: string,
  facultyId: SamplePensum['facultyId'],
  careerName: string,
  faculty: string,
  keywords: string[],
  codePrefixes: string[],
  courses: SamplePensum['courses']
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
    ING_ELECTRICA_FULL
  ),

  makePlan(
    'ing-mecanica-unah',
    'ingenieria',
    'Ingeniería Mecánica Industrial',
    'Facultad de Ingeniería',
    ['ingenieria mecanica', 'mecanica industrial', 'termodinamica', 'maquinas'],
    ['IM'],
    ING_MECANICA_FULL
  ),

  makePlan(
    'ing-quimica-unah',
    'ingenieria',
    'Ingeniería Química Industrial',
    'Facultad de Ingeniería',
    ['ingenieria quimica', 'procesos quimicos', 'operaciones unitarias'],
    ['IQ', 'QQ'],
    ING_QUIMICA_FULL
  ),

  makePlan(
    'ing-industrial-unah',
    'ingenieria',
    'Ingeniería Industrial',
    'Facultad de Ingeniería',
    ['ingenieria industrial', 'operaciones', 'produccion', 'logistica', 'calidad'],
    ['II'],
    ING_INDUSTRIAL_FULL
  ),

  makePlan(
    'ing-agronomica-unah',
    'ingenieria',
    'Ingeniería Agronómica',
    'Facultad de Ingeniería',
    ['ingenieria agronomica', 'agronomia', 'agricola', 'cultivos', 'suelos'],
    ['IA', 'AGR'],
    ING_AGRONOMICA_FULL
  ),

  makePlan(
    'ing-agroindustrial-unah',
    'ingenieria',
    'Ingeniería Agroindustrial',
    'Facultad de Ingeniería',
    ['ingenieria agroindustrial', 'agroindustrial', 'agroindustria', 'alimentos'],
    ['IAG'],
    ING_AGROINDUSTRIAL_FULL
  ),

  makePlan(
    'ing-forestal-unah',
    'ingenieria',
    'Ingeniería Forestal',
    'Facultad de Ingeniería',
    ['ingenieria forestal', 'forestal', 'bosques', 'silvicultura'],
    ['IF'],
    ING_FORESTAL_FULL
  ),

  makePlan(
    'ing-acuicola-unah',
    'ingenieria',
    'Ingeniería en Ciencias Acuícolas y Recursos Marinos Costeros',
    'Facultad de Ingeniería',
    ['acuicolas', 'ciencias acuicolas', 'marinos costeros', 'acuicultura'],
    ['ICA'],
    ING_ACUICOLA_FULL
  ),

  // ---------- FACULTAD DE CIENCIAS ECONÓMICAS ----------
  makePlan(
    'economia-unah',
    'economicas',
    'Economía',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['economia', 'macroeconomia', 'microeconomia', 'econometria'],
    ['CE'],
    ECONOMIA_FULL
  ),

  makePlan(
    'mercadotecnia-unah',
    'economicas',
    'Mercadotecnia',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['mercadotecnia', 'marketing', 'publicidad', 'consumidor', 'ventas'],
    ['DMC'],
    MERCADOTECNIA_FULL
  ),

  makePlan(
    'informatica-administrativa-unah',
    'economicas',
    'Informática Administrativa',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['informatica administrativa', 'sistemas administrativos', 'gestion ti'],
    ['IA'],
    INFORMATICA_ADM_FULL
  ),

  makePlan(
    'comercio-internacional-unah',
    'economicas',
    'Comercio Internacional',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['comercio internacional', 'exportacion', 'importacion', 'negocios internacionales'],
    ['CI'],
    COMERCIO_INT_FULL
  ),

  makePlan(
    'admon-aduanera-unah',
    'economicas',
    'Administración Aduanera',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['administracion aduanera', 'aduanas', 'aranceles', 'merceologia', 'gestion logistica'],
    ['AA'],
    ADMON_ADUANERA_FULL
  ),

  makePlan(
    'banca-finanzas-unah',
    'economicas',
    'Banca y Finanzas',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['banca y finanzas', 'banca', 'inversiones', 'mercados financieros'],
    ['BF', 'CF'],
    BANCA_FINANZAS_FULL
  ),

  makePlan(
    'admon-publica-unah',
    'economicas',
    'Licenciatura en Administración Pública',
    'Facultad de Ciencias Económicas, Administrativas y Contables',
    ['administracion publica', 'sector publico', 'gestion publica', 'politicas publicas'],
    ['AP'],
    ADMON_PUBLICA_FULL
  ),

  // ---------- FACULTAD DE CIENCIAS MÉDICAS ----------
  makePlan(
    'enfermeria-unah',
    'medicas',
    'Enfermería',
    'Facultad de Ciencias Médicas',
    ['enfermeria', 'cuidado clinico', 'salud comunitaria'],
    ['EN'],
    ENFERMERIA_FULL
  ),

  makePlan(
    'nutricion-unah',
    'medicas',
    'Nutrición',
    'Facultad de Ciencias Médicas',
    ['nutricion', 'dietetica', 'bromatologia', 'alimentos'],
    ['NT'],
    NUTRICION_FULL
  ),

  makePlan(
    'fonoaudiologia-unah',
    'medicas',
    'Fonoaudiología',
    'Facultad de Ciencias Médicas',
    ['fonoaudiologia', 'audiologia', 'lenguaje', 'habla'],
    ['FN'],
    FONOAUDIOLOGIA_FULL
  ),

  makePlan(
    'terapia-funcional-unah',
    'medicas',
    'Técnico Universitario en Terapia Funcional',
    'Facultad de Ciencias Médicas',
    ['terapia funcional', 'fisioterapia', 'rehabilitacion', 'kinesiologia'],
    ['TF'],
    TERAPIA_FUNCIONAL_FULL
  ),

  makePlan(
    'radiotecnologia-unah',
    'medicas',
    'Técnico Universitario en Radiotecnologías',
    'Facultad de Ciencias Médicas',
    ['radiotecnologia', 'radiotecnologias', 'imagenologia', 'radiologia', 'tomografia'],
    ['RT'],
    RADIOTECNOLOGIA_FULL
  ),

  // ---------- FACULTAD DE HUMANIDADES Y ARTES ----------
  makePlan(
    'arquitectura-unah',
    'humanidades',
    'Arquitectura',
    'Facultad de Humanidades y Artes',
    ['arquitectura', 'diseno arquitectonico', 'urbanismo'],
    ['ARQ'],
    ARQUITECTURA_FULL
  ),

  makePlan(
    'lenguas-extranjeras-unah',
    'humanidades',
    'Lenguas Extranjeras',
    'Facultad de Humanidades y Artes',
    ['lenguas extranjeras', 'ingles', 'frances', 'idiomas', 'traduccion'],
    ['LE'],
    LENGUAS_EXTRANJERAS_FULL
  ),

  makePlan(
    'letras-unah',
    'humanidades',
    'Letras',
    'Facultad de Humanidades y Artes',
    ['letras', 'literatura', 'linguistica', 'espanol'],
    ['LT'],
    LETRAS_FULL
  ),

  makePlan(
    'musica-unah',
    'humanidades',
    'Música',
    'Facultad de Humanidades y Artes',
    ['musica', 'solfeo', 'armonia', 'canto', 'instrumento'],
    ['MU'],
    MUSICA_FULL
  ),

  makePlan(
    'educacion-fisica-unah',
    'humanidades',
    'Educación Física',
    'Facultad de Humanidades y Artes',
    ['educacion fisica', 'deporte', 'recreacion', 'atletismo'],
    ['EF'],
    EDUCACION_FISICA_FULL
  ),

  makePlan(
    'diseno-grafico-unah',
    'humanidades',
    'Licenciatura en Artes Visuales',
    'Facultad de Humanidades y Artes',
    ['artes visuales', 'diseno grafico', 'ilustracion', 'tipografia', 'identidad visual'],
    ['DG', 'AV'],
    DISENO_GRAFICO_FULL
  ),

  makePlan(
    'filosofia-unah',
    'humanidades',
    'Licenciatura en Filosofía',
    'Facultad de Humanidades y Artes',
    ['filosofia', 'licenciatura en filosofia', 'etica', 'epistemologia'],
    ['FI'],
    FILOSOFIA_FULL
  ),

  // ---------- FACULTAD DE CIENCIAS ----------
  makePlan(
    'fisica-unah',
    'ciencias',
    'Física',
    'Facultad de Ciencias',
    ['fisica', 'mecanica clasica', 'electromagnetismo', 'cuantica'],
    ['FS', 'MM'],
    FISICA_FULL
  ),

  makePlan(
    'biologia-unah',
    'ciencias',
    'Biología',
    'Facultad de Ciencias',
    ['biologia', 'ecologia', 'botanica', 'zoologia', 'genetica'],
    ['BI', 'QQ'],
    BIOLOGIA_FULL
  ),

  makePlan(
    'microbiologia-unah',
    'ciencias',
    'Microbiología',
    'Facultad de Ciencias',
    ['microbiologia', 'bacteriologia', 'parasitologia', 'virologia', 'hematologia'],
    ['MB', 'QQ'],
    MICROBIOLOGIA_FULL
  ),

  makePlan(
    'geologia-unah',
    'ciencias',
    'Geología',
    'Facultad de Ciencias',
    ['geologia', 'mineralogia', 'petrologia', 'estratigrafia', 'hidrogeologia'],
    ['GE'],
    GEOLOGIA_FULL
  ),

  // ---------- FACULTAD DE CIENCIAS SOCIALES ----------
  makePlan(
    'trabajo-social-unah',
    'sociales',
    'Trabajo Social',
    'Facultad de Ciencias Sociales',
    ['trabajo social', 'politicas sociales', 'comunidad', 'bienestar'],
    ['TS'],
    TRABAJO_SOCIAL_FULL
  ),

  makePlan(
    'periodismo-unah',
    'sociales',
    'Periodismo',
    'Facultad de Ciencias Sociales',
    ['periodismo', 'comunicacion', 'prensa', 'medios', 'radio', 'television'],
    ['PE'],
    PERIODISMO_FULL
  ),

  makePlan(
    'sociologia-unah',
    'sociales',
    'Sociología',
    'Facultad de Ciencias Sociales',
    ['sociologia', 'teoria sociologica', 'investigacion social'],
    ['SC'],
    SOCIOLOGIA_FULL
  ),

  makePlan(
    'historia-unah',
    'sociales',
    'Historia',
    'Facultad de Ciencias Sociales',
    ['historia', 'historiografia', 'patrimonio', 'archivo'],
    ['HH'],
    HISTORIA_FULL
  ),

  makePlan(
    'antropologia-unah',
    'sociales',
    'Antropología',
    'Facultad de Ciencias Sociales',
    ['antropologia', 'arqueologia', 'etnografia', 'cultura'],
    ['AT'],
    ANTROPOLOGIA_FULL
  ),

  makePlan(
    'desarrollo-local-unah',
    'sociales',
    'Licenciatura en Desarrollo Local',
    'Facultad de Ciencias Sociales',
    ['desarrollo local', 'desarrollo municipal', 'gestion territorial'],
    ['DL'],
    DESARROLLO_LOCAL_FULL
  ),

  // ---------- FACULTAD DE CIENCIAS ESPACIALES ----------
  makePlan(
    'astronomia-astrofisica-unah',
    'espaciales',
    'Astronomía y Astrofísica',
    'Facultad de Ciencias Espaciales',
    ['astronomia', 'astrofisica', 'observatorio', 'cosmologia', 'espaciales'],
    ['AA', 'CE'],
    ASTRONOMIA_FULL
  ),

  makePlan(
    'ing-aeronautica-unah',
    'espaciales',
    'Licenciatura en Operaciones Aeronáuticas',
    'Facultad de Ciencias Espaciales',
    ['operaciones aeronauticas', 'ingenieria aeronautica', 'aeronautica', 'aviacion', 'aerodinamica', 'espaciales'],
    ['IAE'],
    ING_AERONAUTICA_FULL
  ),
];
