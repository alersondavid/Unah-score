import type { ComponentType } from 'react';
import {
  Atom,
  BarChart3,
  BookMarked,
  BookOpen,
  Brain,
  Briefcase,
  Building2,
  Calculator,
  Code2,
  Cog,
  Compass,
  Cpu,
  Database,
  Dna,
  Dumbbell,
  FileSearch,
  FlaskConical,
  Globe,
  GraduationCap,
  HeartPulse,
  Landmark,
  Languages,
  Leaf,
  Lightbulb,
  Megaphone,
  Microscope,
  Music,
  Network,
  Newspaper,
  Palette,
  PenTool,
  Scale,
  ScrollText,
  Shield,
  Stethoscope,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react';
import type { CourseType } from '../types/academic';

export interface CourseIconMeta {
  Icon: ComponentType<{ className?: string }>;
  label: string;
  badgeClass: string;
}

function normalizeForMatch(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extractCodePrefix(code: string): string {
  const match = String(code || '')
    .toUpperCase()
    .trim()
    .match(/^([A-Z]{2,4})/);
  return match ? match[1] : '';
}

export function resolveCourseSubjectIcon(
  code: string,
  name: string,
  courseType?: CourseType
): CourseIconMeta {
  const normName = normalizeForMatch(name);
  const prefix = extractCodePrefix(code);

  // 1. Specific course types (Práctica Profesional / Unipersonal)
  if (courseType === 'practica' || /\bpractica\s+profesional\b/.test(normName)) {
    return {
      Icon: Briefcase,
      label: 'Práctica Profesional',
      badgeClass:
        'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    };
  }

  // 2. Research, Seminars & Thesis
  if (
    /\b(tesis|monografia|seminario\s+de\s+investigacion|proyecto\s+de\s+graduacion|metodologia\s+de\s+la\s+investigacion|investigacion\s+cientifica)\b/.test(
      normName
    )
  ) {
    return {
      Icon: FileSearch,
      label: 'Investigación y Seminario',
      badgeClass:
        'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
    };
  }

  // 3. Computing, Databases, Networks, Cybersecurity & Software
  if (/\b(base\s+de\s+datos|bases\s+de\s+datos|sql|mineria\s+de\s+datos|ciencia\s+de\s+datos|almacenamiento\s+de\s+datos)\b/.test(normName)) {
    return {
      Icon: Database,
      label: 'Bases de Datos',
      badgeClass:
        'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/70',
    };
  }
  if (/\b(ciberseguridad|seguridad\s+informatica|auditoria\s+de\s+sistemas|criptografia)\b/.test(normName)) {
    return {
      Icon: Shield,
      label: 'Seguridad Informática',
      badgeClass:
        'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700',
    };
  }
  if (/\b(redes|telecomunicacion|comunicacion\s+de\s+datos|telematica|transmision\s+de\s+datos)\b/.test(normName)) {
    return {
      Icon: Network,
      label: 'Redes y Telecomunicaciones',
      badgeClass:
        'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
    };
  }
  if (
    /\b(programacion|algoritm|estructura\s+de\s+datos|ingenieria\s+de\s+software|software|compilador|desarrollo\s+web|aplicaciones\s+moviles|lenguajes\s+de\s+programacion|poo)\b/.test(
      normName
    )
  ) {
    return {
      Icon: Code2,
      label: 'Programación y Software',
      badgeClass:
        'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70',
    };
  }
  if (
    /\b(informatica|computacion|sistemas\s+operativos|arquitectura\s+de\s+computadoras|inteligencia\s+artificial|microprocesador|robotica|sistemas\s+expertos|tecnologia\s+educativa|ofimatica)\b/.test(
      normName
    ) ||
    prefix === 'IS' ||
    prefix === 'IA' ||
    prefix === 'INF'
  ) {
    return {
      Icon: Cpu,
      label: 'Sistemas y Computación',
      badgeClass:
        'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/70',
    };
  }

  // 4. Statistics, Probability & Quantitative Data
  if (/\b(estadistica|probabilidad|bioestadistica|muestreo|econometria|demografia|actuarial)\b/.test(normName) || prefix === 'EST') {
    return {
      Icon: BarChart3,
      label: 'Estadística y Probabilidad',
      badgeClass:
        'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70',
    };
  }

  // 5. Mathematics, Calculus & Algebra
  if (
    /\b(matematica|calculo|algebra|geometria|trigonometria|ecuaciones\s+diferenciales|analisis\s+numerico|metodos\s+cuantitativos|matematica\s+discreta|logica\s+matematica|vectores\s+y\s+matrices)\b/.test(
      normName
    ) ||
    prefix === 'MM' ||
    prefix === 'DET' ||
    prefix === 'MAT'
  ) {
    return {
      Icon: Calculator,
      label: 'Matemáticas y Cálculo',
      badgeClass:
        'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
    };
  }

  // 6. Electricity & Electronics
  if (
    /\b(electric|electronic|circuito|electromagnet|potencia|maquinas\s+electricas|senales\s+y\s+sistemas|automatizacion|instrumentacion)\b/.test(
      normName
    ) ||
    prefix === 'IE'
  ) {
    return {
      Icon: Zap,
      label: 'Electricidad y Electrónica',
      badgeClass:
        'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    };
  }

  // 7. Physics, Mechanics & Astronomy
  if (
    /\b(fisica|mecanica|estatica|dinamica|termodinamica|optica|fluidos|astronomia|astrofisica|resistencia\s+de\s+materiales)\b/.test(
      normName
    ) ||
    prefix === 'FS' ||
    prefix === 'IM'
  ) {
    return {
      Icon: Atom,
      label: 'Física y Mecánica',
      badgeClass:
        'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/70',
    };
  }

  // 8. Chemistry & Pharmacy
  if (
    /\b(quimica|bioquimica|farmacologia|farmacia|toxicologia|analisis\s+instrumental|bromatologia|fisicoquimica)\b/.test(
      normName
    ) ||
    prefix === 'QQ' ||
    prefix === 'QF' ||
    prefix === 'IQ'
  ) {
    return {
      Icon: FlaskConical,
      label: 'Química y Farmacia',
      badgeClass:
        'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/70',
    };
  }

  // 9. Microbiology & Genetics
  if (/\b(genetica|biologia\s+molecular|inmunologia|biote\w*)\b/.test(normName)) {
    return {
      Icon: Dna,
      label: 'Genética y Biología Molecular',
      badgeClass:
        'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    };
  }
  if (/\b(microbiologia|parasitologia|virologia|bacteriologia|histologia|citologia|laboratorio\s+clinico)\b/.test(normName) || prefix === 'MB') {
    return {
      Icon: Microscope,
      label: 'Microbiología y Laboratorio',
      badgeClass:
        'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/70',
    };
  }

  // 10. Medicine, Nursing, Dentistry & Health Sciences
  if (
    /\b(anatomia|fisiologia|patologia|cardiologia|fisiopatologia|salud\s+publica|epidemiologia|nutricion|primeros\s+auxilios|rehabilitacion|terapia\s+funcional)\b/.test(
      normName
    )
  ) {
    return {
      Icon: HeartPulse,
      label: 'Ciencias de la Salud',
      badgeClass:
        'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70',
    };
  }
  if (
    /\b(medicina|enfermeria|odontologia|clinica|cirugia|pediatria|ginecologia|obstetricia|semiologia|psiquiatria|radiologia|protesis|ortodoncia|endodoncia)\b/.test(
      normName
    ) ||
    prefix === 'ME' ||
    prefix === 'EN' ||
    prefix === 'OD' ||
    prefix === 'NU'
  ) {
    return {
      Icon: Stethoscope,
      label: 'Medicina y Clínica',
      badgeClass:
        'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70',
    };
  }

  // 11. Biology, Ecology, Environment & Agriculture
  if (
    /\b(biologia|ecologia|ambiente|ambiental|botanica|zoologia|agro|agronomia|forestal|silvicultura|biodiversidad|recursos\s+naturales|suelos|ganaderia|zootecnia)\b/.test(
      normName
    ) ||
    prefix === 'BI' ||
    prefix === 'AG'
  ) {
    return {
      Icon: Leaf,
      label: 'Biología y Ambiente',
      badgeClass:
        'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    };
  }

  // 12. Civil Engineering, Architecture, Topografia & Drawing
  if (/\b(dibujo|geometria\s+descriptiva|topografia|cartografia|diseno\s+asistido|autocad|planos)\b/.test(normName)) {
    return {
      Icon: Compass,
      label: 'Dibujo Técnico y Topografía',
      badgeClass:
        'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70',
    };
  }
  if (
    /\b(arquitectura|urbanismo|construccion|concreto|estructuras|hidraulica|sanitaria|carreteras|pavimentos|vias|espacios\s+fisicos|infraestructura|edificacion)\b/.test(
      normName
    ) ||
    prefix === 'IC' ||
    prefix === 'AQ'
  ) {
    return {
      Icon: Building2,
      label: 'Arquitectura e Ingeniería Civil',
      badgeClass:
        'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700',
    };
  }

  // 13. Industrial Engineering, Operations, Quality & Production
  if (
    /\b(industrial|produccion|operaciones|control\s+de\s+calidad|logistica|manufactura|mantenimiento|ergonomia|procesos\s+industriales|seguridad\s+industrial)\b/.test(
      normName
    ) ||
    prefix === 'II'
  ) {
    return {
      Icon: Cog,
      label: 'Ingeniería Industrial y Procesos',
      badgeClass:
        'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/70',
    };
  }

  // 14. Law, Jurisprudence & Legal Studies
  if (
    /\b(derecho|juridic|legal|constitucional|penal|procesal|notarial|mercantil|tributario|legislacion|contratos|obligaciones|romano|criminologia|litigacion)\b/.test(
      normName
    ) ||
    prefix === 'DE' ||
    prefix === 'CDE'
  ) {
    return {
      Icon: Scale,
      label: 'Derecho y Ciencias Jurídicas',
      badgeClass:
        'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    };
  }

  // 15. Accounting, Finance, Audit & Budget
  if (
    /\b(contabilidad|finanzas|financiero|financieros|auditoria|presupuesto|costos|banca|inversiones|fiscal|tributaria|impuestos|tesoreria|estados\s+financieros)\b/.test(
      normName
    ) ||
    prefix === 'CF' ||
    prefix === 'CP'
  ) {
    return {
      Icon: Wallet,
      label: 'Contabilidad y Finanzas',
      badgeClass:
        'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    };
  }

  // 16. Economics & International Trade
  if (
    /\b(economia|macroeconomia|microeconomia|comercio\s+internacional|desarrollo\s+economico|politica\s+economica|monetaria|aduanas|mercado)\b/.test(
      normName
    ) ||
    prefix === 'CE'
  ) {
    return {
      Icon: TrendingUp,
      label: 'Economía y Comercio',
      badgeClass:
        'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/70',
    };
  }

  // 17. Marketing, Advertising & Sales
  if (/\b(mercadotecnia|marketing|publicidad|ventas|consumidor|comercializacion|marca|branding)\b/.test(normName) || prefix === 'DMC') {
    return {
      Icon: Megaphone,
      label: 'Mercadotecnia y Publicidad',
      badgeClass:
        'bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800/70',
    };
  }

  // 18. Administration, Management, Projects & HR
  if (
    /\b(administracion|gerencia|gestion|recursos\s+humanos|talento\s+humano|proyectos|emprendimiento|empresas|empresarial|estrategica|organizacion|planificacion)\b/.test(
      normName
    ) ||
    prefix === 'DAE' ||
    prefix === 'AGE'
  ) {
    return {
      Icon: Briefcase,
      label: 'Administración y Gestión',
      badgeClass:
        'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/70',
    };
  }

  // 19. Psychology & Neuroscience
  if (
    /\b(psicologia|neurociencia|neurobiologia|psicometria|psicopatologia|psicoterapia|conducta|cognitiv|orientacion\s+psicologica|aprendizaje)\b/.test(
      normName
    ) ||
    prefix === 'PS'
  ) {
    return {
      Icon: Brain,
      label: 'Psicología y Neurociencia',
      badgeClass:
        'bg-fuchsia-50 dark:bg-fuchsia-950/50 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-800/70',
    };
  }

  // 20. Education, Pedagogy & Teaching
  if (
    /\b(pedagogia|educacion|educativa|educativo|didactica|curriculum|curricular|docencia|andragogia|orientacion\s+educativa|evaluacion\s+educativa|ensenanza|macroeducacion|escolar)\b/.test(
      normName
    ) ||
    prefix === 'PA'
  ) {
    return {
      Icon: GraduationCap,
      label: 'Pedagogía y Educación',
      badgeClass:
        'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70',
    };
  }

  // 21. Sociology, Social Work & Anthropology
  if (
    /\b(sociologia|trabajo\s+social|antropologia|comunitaria|comunidad|sociedad|genero|relaciones\s+humanas|familia|intervencion\s+social)\b/.test(
      normName
    ) ||
    prefix === 'SC' ||
    prefix === 'TS' ||
    prefix === 'AN'
  ) {
    return {
      Icon: Users,
      label: 'Ciencias Sociales',
      badgeClass:
        'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/70',
    };
  }

  // 22. Foreign Languages & Translation
  if (
    /\b(ingles|english|frances|aleman|portugues|italiano|idioma|lengua\s+extranjera|traduccion|bilingue)\b/.test(
      normName
    ) ||
    prefix === 'IN' ||
    prefix === 'FR'
  ) {
    return {
      Icon: Languages,
      label: 'Idiomas Extranjeros',
      badgeClass:
        'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70',
    };
  }

  // 23. Journalism & Media Communication
  if (
    /\b(periodismo|comunicacion\s+social|medios|radio|television|audiovisual|prensa|fotografia|locucion|opinion\s+publica)\b/.test(
      normName
    ) ||
    prefix === 'PE'
  ) {
    return {
      Icon: Newspaper,
      label: 'Periodismo y Comunicación',
      badgeClass:
        'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/70',
    };
  }

  // 24. Spanish, Literature & Writing
  if (
    /\b(espanol|redaccion|literatura|linguistica|gramatica|ortografia|lectura|expresion\s+oral|letras)\b/.test(
      normName
    ) ||
    prefix === 'EG' ||
    prefix === 'EO' ||
    prefix === 'LE'
  ) {
    return {
      Icon: PenTool,
      label: 'Español y Literatura',
      badgeClass:
        'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    };
  }

  // 25. History & Heritage
  if (/\b(historia|arqueologia|patrimonio|civilizacion|honduras)\b/.test(normName) || prefix === 'HH') {
    return {
      Icon: ScrollText,
      label: 'Historia',
      badgeClass:
        'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    };
  }

  // 26. Philosophy, Ethics & Logic
  if (/\b(filosofia|epistemologia|logica|etica|deontologia|axiologia)\b/.test(normName) || prefix === 'FF') {
    return {
      Icon: Lightbulb,
      label: 'Filosofía y Ética',
      badgeClass:
        'bg-yellow-50 dark:bg-yellow-950/50 text-yellow-700 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800/70',
    };
  }

  // 27. Politics, Civics & Public Administration
  if (/\b(politica|relaciones\s+internacionales|diplomacia|estado|gobernabilidad|ciudadania|administracion\s+publica)\b/.test(normName)) {
    return {
      Icon: Landmark,
      label: 'Ciencia Política e Instituciones',
      badgeClass:
        'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700',
    };
  }

  // 28. Geography, Geology & Tourism
  if (/\b(geografia|geologia|turismo|hoteleria|climatologia|hidrologia|meteorologia|planeta|tierra)\b/.test(normName) || prefix === 'GE' || prefix === 'TU') {
    return {
      Icon: Globe,
      label: 'Geografía y Turismo',
      badgeClass:
        'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/70',
    };
  }

  // 29. Music
  if (/\b(musica|musical|solfeo|armonia|canto|instrumento|coro)\b/.test(normName) || prefix === 'MU') {
    return {
      Icon: Music,
      label: 'Música',
      badgeClass:
        'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70',
    };
  }

  // 30. Sports & Physical Education
  if (
    /\b(deporte|educacion\s+fisica|atletismo|futbol|baloncesto|voleibol|natacion|recreacion|entrenamiento|gimnasia|acondicionamiento)\b/.test(
      normName
    ) ||
    prefix === 'RR' ||
    prefix === 'EF'
  ) {
    return {
      Icon: Dumbbell,
      label: 'Deporte y Educación Física',
      badgeClass:
        'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/70',
    };
  }

  // 31. Art, Design, Theater & Electives
  if (
    /\b(arte|artist|diseno|teatro|danza|pintura|escultura|estetica|cultura|electiva\s+arte)\b/.test(
      normName
    ) ||
    prefix === 'AR'
  ) {
    return {
      Icon: Palette,
      label: 'Arte y Diseño',
      badgeClass:
        'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70',
    };
  }

  // 32. Workshop / Unipersonal fallback
  if (courseType === 'taller' || /\btaller\b/.test(normName)) {
    return {
      Icon: Wrench,
      label: 'Taller Formativo',
      badgeClass:
        'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/70',
    };
  }
  if (courseType === 'unipersonal' || /\bunipersonal\b/.test(normName)) {
    return {
      Icon: GraduationCap,
      label: 'Seminario Unipersonal',
      badgeClass:
        'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
    };
  }

  // 33. General Education / Elective fallback
  if (/\b(electiva|optativa|seminario|introduccion)\b/.test(normName) || prefix === 'EL') {
    return {
      Icon: BookOpen,
      label: 'Formación General / Electiva',
      badgeClass:
        'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70',
    };
  }

  return {
    Icon: BookMarked,
    label: 'Asignatura Académica',
    badgeClass:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  };
}

interface CourseSubjectIconProps {
  code: string;
  name: string;
  courseType?: CourseType;
  size?: 'sm' | 'md';
}

export function CourseSubjectIcon({
  code,
  name,
  courseType,
  size = 'md',
}: CourseSubjectIconProps) {
  const { Icon, label, badgeClass } = resolveCourseSubjectIcon(code, name, courseType);
  const boxClass = size === 'sm' ? 'w-6 h-6 rounded-md' : 'w-7 h-7 rounded-lg';
  const iconClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span
      title={label}
      aria-hidden="true"
      className={`${boxClass} border inline-flex items-center justify-center shrink-0 ${badgeClass}`}
    >
      <Icon className={iconClass} />
    </span>
  );
}
