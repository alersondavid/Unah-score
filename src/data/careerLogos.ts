export interface CareerVisualIdentity {
  key: string;
  facultyId: string;
  label: string;
  facultyDefault: string;
  accentColor: string;
  badgeCode: string;
  defaultLogoUrl: string;
}

export type CareerSvgMotif =
  | 'circuit'
  | 'bridge'
  | 'bolt'
  | 'gear'
  | 'flask-hex'
  | 'process'
  | 'bars'
  | 'ledger'
  | 'curve'
  | 'target'
  | 'grid-terminal'
  | 'globe-trade'
  | 'customs'
  | 'vault'
  | 'med-cross'
  | 'heart-care'
  | 'nutrition'
  | 'waves'
  | 'motion'
  | 'radiation'
  | 'scales'
  | 'book-torch'
  | 'book-compass'
  | 'arch'
  | 'languages'
  | 'quill'
  | 'music'
  | 'sport'
  | 'design'
  | 'math'
  | 'atom'
  | 'dna'
  | 'microscope'
  | 'geology'
  | 'psi'
  | 'community'
  | 'press'
  | 'network'
  | 'history'
  | 'anthropology'
  | 'pharmacy'
  | 'tooth'
  | 'satellite'
  | 'planet'
  | 'aero';

export interface UnahFacultyCatalogMeta {
  id: string;
  name: string;
  shortName: string;
}

export interface UnahCareerItem {
  id: string;
  facultyId: string;
  facultyName: string;
  name: string;
  badgeCode: string;
  accentColor: string;
  secondaryColor: string;
  motif: CareerSvgMotif;
  keywords: string[];
  planId?: string;
  logoUrl: string;
}

export const UNAH_FACULTY_OPTIONS: UnahFacultyCatalogMeta[] = [
  { id: 'ingenieria', name: 'Facultad de Ingeniería', shortName: 'Ingeniería' },
  {
    id: 'economicas',
    name: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    shortName: 'Ciencias Económicas',
  },
  { id: 'medicas', name: 'Facultad de Ciencias Médicas', shortName: 'Ciencias Médicas' },
  { id: 'juridicas', name: 'Facultad de Ciencias Jurídicas', shortName: 'Ciencias Jurídicas' },
  { id: 'humanidades', name: 'Facultad de Humanidades y Artes', shortName: 'Humanidades y Artes' },
  { id: 'ciencias', name: 'Facultad de Ciencias', shortName: 'Ciencias' },
  { id: 'sociales', name: 'Facultad de Ciencias Sociales', shortName: 'Ciencias Sociales' },
  { id: 'quimica', name: 'Facultad de Química y Farmacia', shortName: 'Química y Farmacia' },
  { id: 'odontologia', name: 'Facultad de Odontología', shortName: 'Odontología' },
  { id: 'espaciales', name: 'Facultad de Ciencias Espaciales', shortName: 'Ciencias Espaciales' },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getMotifMarkup(motif: CareerSvgMotif): string {
  switch (motif) {
    case 'circuit':
      return `<rect x="44" y="34" width="40" height="32" rx="6" fill="none" stroke="#ffffff" stroke-width="3.2"/><path d="M52 46l6 5-6 5M63 56h12" stroke="#fcd34d" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="38" cy="42" r="2.5" fill="#fcd34d"/><circle cx="38" cy="58" r="2.5" fill="#ffffff"/><path d="M40.5 42H44M40.5 58H44M84 42h4M84 58h4" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/><circle cx="90" cy="42" r="2.5" fill="#ffffff"/><circle cx="90" cy="58" r="2.5" fill="#fcd34d"/>`;
    case 'bridge':
      return `<path d="M32 68h64M38 68V42M90 68V42M38 64c10-18 42-18 52 0" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/><path d="M52 54v14M64 51v17M76 54v14M34 42h60" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'bolt':
      return `<circle cx="64" cy="50" r="22" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="2"/><path d="M67 28L49 52h13l-3 19 20-25H65l2-18z" fill="#fcd34d" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>`;
    case 'gear':
      return `<circle cx="64" cy="50" r="11" fill="none" stroke="#fcd34d" stroke-width="3.5"/><circle cx="64" cy="50" r="20" fill="none" stroke="#ffffff" stroke-width="5" stroke-dasharray="6 5.5"/>`;
    case 'flask-hex':
      return `<path d="M57 30h14M60 30v13l-14 23c-1.5 2.5.3 5 3.2 5h29.6c2.9 0 4.7-2.5 3.2-5L68 43V30" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M50 58h28" stroke="#fcd34d" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="64" r="2" fill="#fcd34d"/><circle cx="69" cy="62" r="2.4" fill="#fcd34d"/>`;
    case 'process':
      return `<polygon points="64,28 84,39 84,61 64,72 44,61 44,39" fill="none" stroke="#ffffff" stroke-width="3"/><path d="M54 50l7 7 14-14" fill="none" stroke="#fcd34d" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'bars':
      return `<path d="M38 69h52" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/><rect x="43" y="53" width="9" height="16" rx="2" fill="#ffffff"/><rect x="59" y="43" width="9" height="26" rx="2" fill="#fcd34d"/><rect x="75" y="33" width="9" height="36" rx="2" fill="#ffffff"/>`;
    case 'ledger':
      return `<rect x="41" y="31" width="46" height="39" rx="5" fill="none" stroke="#ffffff" stroke-width="3"/><path d="M49 43h30M49 52h18M49 61h24" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/><circle cx="77" cy="55" r="7" fill="#fcd34d"/><path d="M77 51v8M74 55h6" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>`;
    case 'curve':
      return `<path d="M39 32v37h50" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M43 62c8-2 12-18 20-16 8 2 13-14 23-12" fill="none" stroke="#fcd34d" stroke-width="3.5" stroke-linecap="round"/><circle cx="86" cy="34" r="3" fill="#fcd34d"/>`;
    case 'target':
      return `<circle cx="64" cy="50" r="21" fill="none" stroke="#ffffff" stroke-width="2.8"/><circle cx="64" cy="50" r="13" fill="none" stroke="#fcd34d" stroke-width="2.8"/><circle cx="64" cy="50" r="5" fill="#ffffff"/>`;
    case 'grid-terminal':
      return `<rect x="38" y="33" width="52" height="35" rx="5" fill="none" stroke="#ffffff" stroke-width="3"/><path d="M38 43h52M54 43v25" stroke="rgba(255,255,255,0.65)" stroke-width="2.2"/><rect x="60" y="49" width="22" height="12" rx="2" fill="#fcd34d"/>`;
    case 'globe-trade':
      return `<circle cx="64" cy="50" r="21" fill="none" stroke="#ffffff" stroke-width="2.8"/><ellipse cx="64" cy="50" rx="10" ry="21" fill="none" stroke="#fcd34d" stroke-width="2.4"/><path d="M43 50h42M46 40h36M46 60h36" stroke="#ffffff" stroke-width="2" fill="none"/>`;
    case 'customs':
      return `<path d="M64 29l21 8v15c0 12-9 20-21 24-12-4-21-12-21-24V37l21-8z" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><path d="M54 50l7 7 13-14" fill="none" stroke="#fcd34d" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'vault':
      return `<path d="M39 42l25-12 25 12H39z" fill="#fcd34d"/><path d="M45 45v19M57 45v19M71 45v19M83 45v19M38 67h52" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>`;
    case 'med-cross':
      return `<path d="M58 31h12v13h13v12H70v13H58V56H45V44h13V31z" fill="#ffffff"/><path d="M42 50h11l5-8 6 16 5-8h17" fill="none" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'heart-care':
      return `<path d="M64 69s-20-12-20-25c0-6.5 5-11.5 11.2-11.5 3.8 0 7.1 2 8.8 5 1.7-3 5-5 8.8-5 6.2 0 11.2 5 11.2 11.5 0 13-20 25-20 25z" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linejoin="round"/><path d="M64 43v12M58 49h12" stroke="#fcd34d" stroke-width="3" stroke-linecap="round"/>`;
    case 'nutrition':
      return `<path d="M64 69c-14 0-22-10-22-21 0-7 5-12 12-12 4 0 7.5 2 10 4 2.5-2 6-4 10-4 7 0 12 5 12 12 0 11-8 21-22 21z" fill="none" stroke="#ffffff" stroke-width="3"/><path d="M64 36c0-6 5-10 11-10-1 6-5 10-11 10z" fill="#fcd34d"/>`;
    case 'waves':
      return `<circle cx="52" cy="50" r="8" fill="#fcd34d"/><path d="M66 39a16 16 0 010 22M74 32a25 25 0 010 36M82 26a34 34 0 010 48" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>`;
    case 'motion':
      return `<circle cx="64" cy="34" r="6" fill="#fcd34d"/><path d="M46 46l18-3 18 5M64 43v15l-11 13M64 58l12 13" fill="none" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'radiation':
      return `<circle cx="64" cy="50" r="5.5" fill="#fcd34d"/><circle cx="64" cy="50" r="14" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-dasharray="10 5"/><circle cx="64" cy="50" r="22" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-dasharray="14 8"/>`;
    case 'scales':
      return `<path d="M64 29v40M48 69h32M41 39h46" stroke="#fcd34d" stroke-width="3" stroke-linecap="round"/><path d="M41 39l-8 16h16l-8-16zM87 39l-8 16h16l-8-16z" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>`;
    case 'book-torch':
      return `<path d="M39 38c8-3 18-2 25 3 7-5 17-6 25-3v27c-8-3-18-2-25 3-7-5-17-6-25-3V38z" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><path d="M64 41v27" stroke="#ffffff" stroke-width="2.4"/><path d="M64 26c3 4 5 7 0 11-5-4-3-7 0-11z" fill="#fcd34d"/>`;
    case 'book-compass':
      return `<circle cx="64" cy="50" r="21" fill="none" stroke="#ffffff" stroke-width="2.8"/><polygon points="64,34 70,50 64,66 58,50" fill="none" stroke="#fcd34d" stroke-width="2.6" stroke-linejoin="round"/><circle cx="64" cy="50" r="3" fill="#ffffff"/>`;
    case 'arch':
      return `<path d="M36 68h56M43 68V42a21 21 0 0142 0v26" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/><path d="M53 68V45a11 11 0 0122 0v23M64 24v12" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'languages':
      return `<rect x="37" y="32" width="32" height="23" rx="6" fill="none" stroke="#ffffff" stroke-width="2.8"/><rect x="57" y="45" width="34" height="23" rx="6" fill="#0f172a" stroke="#fcd34d" stroke-width="2.8"/><path d="M45 43h16M65 56h18" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>`;
    case 'quill':
      return `<path d="M43 67L79 31c4 9 0 21-10 27l-11 2-6 7H43z" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linejoin="round"/><path d="M43 67l28-28" stroke="#fcd34d" stroke-width="2.4" stroke-linecap="round"/>`;
    case 'music':
      return `<path d="M53 62V36l25-5v26" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="48" cy="63" r="6" fill="#fcd34d"/><circle cx="73" cy="58" r="6" fill="#fcd34d"/>`;
    case 'sport':
      return `<circle cx="64" cy="50" r="20" fill="none" stroke="#ffffff" stroke-width="3"/><path d="M46 43c12 4 24 4 36 0M46 57c12-4 24-4 36 0M64 30v40" fill="none" stroke="#fcd34d" stroke-width="2.4"/>`;
    case 'design':
      return `<path d="M64 29l17 26-10 14H57L47 55 64 29z" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><circle cx="64" cy="49" r="3.5" fill="#fcd34d"/><path d="M64 29v16" stroke="#fcd34d" stroke-width="2.5"/>`;
    case 'math':
      return `<path d="M81 33H47l16 17-16 17h34" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="79" cy="50" r="3" fill="#fcd34d"/>`;
    case 'atom':
      return `<circle cx="64" cy="50" r="4.5" fill="#fcd34d"/><ellipse cx="64" cy="50" rx="24" ry="9" fill="none" stroke="#ffffff" stroke-width="2.4" transform="rotate(30 64 50)"/><ellipse cx="64" cy="50" rx="24" ry="9" fill="none" stroke="#ffffff" stroke-width="2.4" transform="rotate(-30 64 50)"/><ellipse cx="64" cy="50" rx="24" ry="9" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="2.2" transform="rotate(90 64 50)"/>`;
    case 'dna':
      return `<path d="M51 28c0 12 26 12 26 22s-26 10-26 22M77 28c0 12-26 12-26 22s26 10 26 22" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/><path d="M54 34h20M54 66h20M57 50h14" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'microscope':
      return `<path d="M56 30h12v18H56zM44 68h40M64 48v10M54 58h20" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="75" cy="40" r="6" fill="none" stroke="#fcd34d" stroke-width="2.6"/>`;
    case 'geology':
      return `<polygon points="64,29 88,68 40,68" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><path d="M47 57h34M54 46h20" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'psi':
      return `<path d="M64 29v40M47 36c0 14 7 20 17 20s17-6 17-20" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round"/><circle cx="64" cy="29" r="3" fill="#fcd34d"/>`;
    case 'community':
      return `<circle cx="64" cy="39" r="6" fill="#fcd34d"/><circle cx="46" cy="46" r="4.5" fill="#ffffff"/><circle cx="82" cy="46" r="4.5" fill="#ffffff"/><path d="M52 67c0-7 5-12 12-12s12 5 12 12M37 67c0-5 4-9 9-9M91 67c0-5-4-9-9-9" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>`;
    case 'press':
      return `<rect x="39" y="32" width="50" height="36" rx="5" fill="none" stroke="#ffffff" stroke-width="3"/><rect x="46" y="39" width="16" height="14" rx="2" fill="#fcd34d"/><path d="M68 41h14M68 49h14M46 60h36" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'network':
      return `<circle cx="64" cy="33" r="5" fill="#fcd34d"/><circle cx="43" cy="61" r="5" fill="#ffffff"/><circle cx="85" cy="61" r="5" fill="#ffffff"/><path d="M60 37L47 57M68 37l13 20M49 61h30" stroke="#ffffff" stroke-width="2.6"/>`;
    case 'history':
      return `<path d="M42 36h44M46 40v24M58 40v24M70 40v24M82 40v24M40 68h48" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/><path d="M48 31h32" stroke="#fcd34d" stroke-width="3" stroke-linecap="round"/>`;
    case 'anthropology':
      return `<polygon points="64,30 85,67 43,67" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><circle cx="64" cy="53" r="6" fill="#fcd34d"/>`;
    case 'pharmacy':
      return `<path d="M43 47h42l-5 15c-2 4-7 6-16 6s-14-2-16-6l-5-15z" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><path d="M67 47l10-16" stroke="#fcd34d" stroke-width="3.6" stroke-linecap="round"/><path d="M64 52v10M59 57h10" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'tooth':
      return `<path d="M51 33c-6 0-11 5-11 12 0 11 6 24 11 24 4 0 5-9 13-9s9 9 13 9c5 0 11-13 11-24 0-7-5-12-11-12-5 0-8 3-13 3s-8-3-13-3z" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><path d="M57 42h14" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'satellite':
      return `<rect x="55" y="41" width="18" height="18" rx="3" fill="#fcd34d"/><path d="M37 37l14 14M77 49l14 14" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/><rect x="36" y="33" width="12" height="10" rx="2" fill="none" stroke="#ffffff" stroke-width="2.4"/><rect x="80" y="57" width="12" height="10" rx="2" fill="none" stroke="#ffffff" stroke-width="2.4"/>`;
    case 'planet':
      return `<circle cx="64" cy="50" r="14" fill="none" stroke="#ffffff" stroke-width="3"/><ellipse cx="64" cy="50" rx="27" ry="8.5" fill="none" stroke="#fcd34d" stroke-width="2.8" transform="rotate(-22 64 50)"/><circle cx="40" cy="32" r="2.2" fill="#fcd34d"/><circle cx="88" cy="34" r="2" fill="#ffffff"/>`;
    case 'aero':
      return `<path d="M64 27l18 35-18-7-18 7 18-35z" fill="none" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/><path d="M64 27v28" stroke="#fcd34d" stroke-width="2.6" stroke-linecap="round"/>`;
  }
}

export function buildCareerLogoDataUrl(params: {
  id: string;
  badgeCode: string;
  accentColor: string;
  secondaryColor: string;
  motif: CareerSvgMotif;
}): string {
  const safeCode = escapeXml(params.badgeCode.slice(0, 6).toUpperCase());
  const gradId = `g_${params.id.replace(/[^a-z0-9]/gi, '')}`;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" data-unah-career-emblem="${escapeXml(params.id)}">`,
    `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">`,
    `<stop offset="0%" stop-color="${params.accentColor}"/>`,
    `<stop offset="100%" stop-color="${params.secondaryColor}"/>`,
    `</linearGradient></defs>`,
    `<rect width="128" height="128" rx="22" fill="url(#${gradId})"/>`,
    `<rect x="7" y="7" width="114" height="114" rx="17" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>`,
    `<circle cx="64" cy="50" r="34" fill="rgba(15,23,42,0.22)" stroke="rgba(252,211,77,0.45)" stroke-width="1.5"/>`,
    getMotifMarkup(params.motif),
    `<rect x="26" y="88" width="76" height="24" rx="12" fill="rgba(15,23,42,0.82)" stroke="rgba(252,211,77,0.55)" stroke-width="1.4"/>`,
    `<text x="64" y="104" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="13" font-weight="800" letter-spacing="1.2" fill="#ffffff">${safeCode}</text>`,
    `</svg>`,
  ].join('');
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function isAutoGeneratedCareerLogoUrl(url?: string): boolean {
  const clean = (url || '').trim();
  return clean.startsWith('data:image/svg+xml') && clean.includes('data-unah-career-emblem');
}

export function isDefaultFacultyLogoUrl(url?: string): boolean {
  const clean = (url || '').trim();
  return (
    clean.includes('unah.edu.hn/assets/UNAH/portafolio') ||
    clean.includes('serviciosestudiantiles.unah.edu.hn') ||
    clean.includes('UNAH-escudo') ||
    isAutoGeneratedCareerLogoUrl(clean)
  );
}

interface CareerSeed {
  id: string;
  facultyId: string;
  facultyName: string;
  name: string;
  badgeCode: string;
  accentColor: string;
  secondaryColor: string;
  motif: CareerSvgMotif;
  keywords: string[];
  planId?: string;
}

const CAREER_SEEDS: CareerSeed[] = [
  // Facultad de Ingeniería
  {
    id: 'ing-sistemas',
    facultyId: 'ingenieria',
    facultyName: 'Facultad de Ingeniería',
    name: 'Ingeniería en Sistemas',
    badgeCode: 'IS',
    accentColor: '#4f46e5',
    secondaryColor: '#1e1b4b',
    motif: 'circuit',
    keywords: ['sistemas', 'software', 'computacion', 'informatica', 'is'],
    planId: 'ing-sistemas-unah',
  },
  {
    id: 'ing-civil',
    facultyId: 'ingenieria',
    facultyName: 'Facultad de Ingeniería',
    name: 'Ingeniería Civil',
    badgeCode: 'IC',
    accentColor: '#2563eb',
    secondaryColor: '#0f172a',
    motif: 'bridge',
    keywords: ['civil', 'estructuras', 'construccion', 'vias', 'ic'],
    planId: 'ing-civil-unah',
  },
  {
    id: 'ing-electrica',
    facultyId: 'ingenieria',
    facultyName: 'Facultad de Ingeniería',
    name: 'Ingeniería Eléctrica Industrial',
    badgeCode: 'IE',
    accentColor: '#0284c7',
    secondaryColor: '#0c4a6e',
    motif: 'bolt',
    keywords: ['electrica', 'potencia', 'energia', 'electronica', 'ie'],
    planId: 'ing-electrica-unah',
  },
  {
    id: 'ing-mecanica',
    facultyId: 'ingenieria',
    facultyName: 'Facultad de Ingeniería',
    name: 'Ingeniería Mecánica Industrial',
    badgeCode: 'IM',
    accentColor: '#475569',
    secondaryColor: '#0f172a',
    motif: 'gear',
    keywords: ['mecanica', 'termodinamica', 'maquinas', 'im'],
    planId: 'ing-mecanica-unah',
  },
  {
    id: 'ing-quimica',
    facultyId: 'ingenieria',
    facultyName: 'Facultad de Ingeniería',
    name: 'Ingeniería Química Industrial',
    badgeCode: 'IQ',
    accentColor: '#0d9488',
    secondaryColor: '#134e4a',
    motif: 'flask-hex',
    keywords: ['ingenieria quimica', 'procesos quimicos', 'iq'],
    planId: 'ing-quimica-unah',
  },
  {
    id: 'ing-industrial',
    facultyId: 'ingenieria',
    facultyName: 'Facultad de Ingeniería',
    name: 'Ingeniería Industrial',
    badgeCode: 'II',
    accentColor: '#1d4ed8',
    secondaryColor: '#172554',
    motif: 'process',
    keywords: ['industrial', 'operaciones', 'produccion', 'logistica', 'ii'],
    planId: 'ing-industrial-unah',
  },

  // Facultad de Ciencias Económicas, Administrativas y Contables
  {
    id: 'adm-empresas',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Administración de Empresas',
    badgeCode: 'AGE',
    accentColor: '#d97706',
    secondaryColor: '#451a03',
    motif: 'bars',
    keywords: ['administracion', 'empresas', 'gerencia', 'age'],
    planId: 'adm-empresas-unah',
  },
  {
    id: 'contaduria-finanzas',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Contaduría Pública y Finanzas',
    badgeCode: 'CF',
    accentColor: '#b45309',
    secondaryColor: '#431407',
    motif: 'ledger',
    keywords: ['contaduria', 'contabilidad', 'finanzas', 'auditoria', 'cf'],
    planId: 'contaduria-finanzas-unah',
  },
  {
    id: 'economia',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Economía',
    badgeCode: 'EC',
    accentColor: '#ca8a04',
    secondaryColor: '#422006',
    motif: 'curve',
    keywords: ['economia', 'macroeconomia', 'econometria', 'ec'],
    planId: 'economia-unah',
  },
  {
    id: 'mercadotecnia',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Mercadotecnia',
    badgeCode: 'DMC',
    accentColor: '#ea580c',
    secondaryColor: '#431407',
    motif: 'target',
    keywords: ['mercadotecnia', 'marketing', 'ventas', 'publicidad', 'dmc'],
    planId: 'mercadotecnia-unah',
  },
  {
    id: 'informatica-administrativa',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Informática Administrativa',
    badgeCode: 'IA',
    accentColor: '#0369a1',
    secondaryColor: '#0f172a',
    motif: 'grid-terminal',
    keywords: ['informatica administrativa', 'gestion ti', 'ia'],
    planId: 'informatica-administrativa-unah',
  },
  {
    id: 'comercio-internacional',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Comercio Internacional',
    badgeCode: 'CI',
    accentColor: '#0f766e',
    secondaryColor: '#042f2e',
    motif: 'globe-trade',
    keywords: ['comercio internacional', 'exportacion', 'negocios internacionales', 'ci'],
    planId: 'comercio-internacional-unah',
  },
  {
    id: 'admon-aduanera',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Administración Aduanera',
    badgeCode: 'AA',
    accentColor: '#92400e',
    secondaryColor: '#292524',
    motif: 'customs',
    keywords: ['aduanera', 'aduanas', 'aranceles', 'aa'],
    planId: 'admon-aduanera-unah',
  },
  {
    id: 'banca-finanzas',
    facultyId: 'economicas',
    facultyName: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    name: 'Banca y Finanzas',
    badgeCode: 'BF',
    accentColor: '#a16207',
    secondaryColor: '#1c1917',
    motif: 'vault',
    keywords: ['banca', 'finanzas', 'mercados', 'bf'],
    planId: 'banca-finanzas-unah',
  },

  // Facultad de Ciencias Médicas
  {
    id: 'medicina-cirugia',
    facultyId: 'medicas',
    facultyName: 'Facultad de Ciencias Médicas',
    name: 'Medicina y Cirugía',
    badgeCode: 'MED',
    accentColor: '#dc2626',
    secondaryColor: '#450a0a',
    motif: 'med-cross',
    keywords: ['medicina', 'cirugia', 'doctor', 'salud', 'med'],
    planId: 'medicina-unah',
  },
  {
    id: 'enfermeria',
    facultyId: 'medicas',
    facultyName: 'Facultad de Ciencias Médicas',
    name: 'Enfermería',
    badgeCode: 'ENF',
    accentColor: '#e11d48',
    secondaryColor: '#4c0519',
    motif: 'heart-care',
    keywords: ['enfermeria', 'cuidado clinico', 'enf'],
    planId: 'enfermeria-unah',
  },
  {
    id: 'nutricion',
    facultyId: 'medicas',
    facultyName: 'Facultad de Ciencias Médicas',
    name: 'Nutrición',
    badgeCode: 'NUT',
    accentColor: '#16a34a',
    secondaryColor: '#052e16',
    motif: 'nutrition',
    keywords: ['nutricion', 'dietetica', 'alimentacion', 'nut'],
    planId: 'nutricion-unah',
  },
  {
    id: 'fonoaudiologia',
    facultyId: 'medicas',
    facultyName: 'Facultad de Ciencias Médicas',
    name: 'Fonoaudiología',
    badgeCode: 'FON',
    accentColor: '#0891b2',
    secondaryColor: '#083344',
    motif: 'waves',
    keywords: ['fonoaudiologia', 'lenguaje', 'audicion', 'fon'],
    planId: 'fonoaudiologia-unah',
  },
  {
    id: 'terapia-funcional',
    facultyId: 'medicas',
    facultyName: 'Facultad de Ciencias Médicas',
    name: 'Terapia Funcional',
    badgeCode: 'TF',
    accentColor: '#0284c7',
    secondaryColor: '#0c4a6e',
    motif: 'motion',
    keywords: ['terapia funcional', 'rehabilitacion', 'fisioterapia', 'tf'],
    planId: 'terapia-funcional-unah',
  },
  {
    id: 'radiotecnologia',
    facultyId: 'medicas',
    facultyName: 'Facultad de Ciencias Médicas',
    name: 'Radiotecnología',
    badgeCode: 'RAD',
    accentColor: '#334155',
    secondaryColor: '#020617',
    motif: 'radiation',
    keywords: ['radiotecnologia', 'imagenologia', 'rayos x', 'rad'],
    planId: 'radiotecnologia-unah',
  },

  // Facultad de Ciencias Jurídicas
  {
    id: 'derecho',
    facultyId: 'juridicas',
    facultyName: 'Facultad de Ciencias Jurídicas',
    name: 'Licenciatura en Derecho',
    badgeCode: 'DER',
    accentColor: '#7c2d12',
    secondaryColor: '#292524',
    motif: 'scales',
    keywords: ['derecho', 'abogacia', 'leyes', 'juridicas', 'der'],
    planId: 'derecho-unah',
  },

  // Facultad de Humanidades y Artes
  {
    id: 'pedagogia-admon',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Licenciatura en Pedagogía — Administración y Planeamiento (UNAH-Cortés)',
    badgeCode: 'PED',
    accentColor: '#0284c7',
    secondaryColor: '#0f172a',
    motif: 'book-torch',
    keywords: ['pedagogia', 'administracion educativa', 'planeamiento', 'educacion', 'pa'],
    planId: 'pedagogia-admon-unah',
  },
  {
    id: 'pedagogia-orientacion',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Licenciatura en Pedagogía — Orientación Educativa (UNAH-Cortés)',
    badgeCode: 'ORI',
    accentColor: '#0369a1',
    secondaryColor: '#1e293b',
    motif: 'book-compass',
    keywords: ['pedagogia', 'orientacion educativa', 'orientacion', 'educacion'],
    planId: 'pedagogia-orientacion-unah',
  },
  {
    id: 'arquitectura',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Arquitectura',
    badgeCode: 'ARQ',
    accentColor: '#1e293b',
    secondaryColor: '#020617',
    motif: 'arch',
    keywords: ['arquitectura', 'diseno arquitectonico', 'urbanismo', 'arq'],
    planId: 'arquitectura-unah',
  },
  {
    id: 'lenguas-extranjeras',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Lenguas Extranjeras',
    badgeCode: 'LEN',
    accentColor: '#4f46e5',
    secondaryColor: '#1e1b4b',
    motif: 'languages',
    keywords: ['lenguas', 'ingles', 'frances', 'idiomas', 'len'],
    planId: 'lenguas-extranjeras-unah',
  },
  {
    id: 'letras',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Letras',
    badgeCode: 'LET',
    accentColor: '#6d28d9',
    secondaryColor: '#2e1065',
    motif: 'quill',
    keywords: ['letras', 'literatura', 'linguistica', 'espanol', 'let'],
    planId: 'letras-unah',
  },
  {
    id: 'musica',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Música',
    badgeCode: 'MUS',
    accentColor: '#be185d',
    secondaryColor: '#500724',
    motif: 'music',
    keywords: ['musica', 'artes musicales', 'canto', 'instrumento', 'mus'],
    planId: 'musica-unah',
  },
  {
    id: 'educacion-fisica',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Educación Física',
    badgeCode: 'EF',
    accentColor: '#059669',
    secondaryColor: '#064e3b',
    motif: 'sport',
    keywords: ['educacion fisica', 'deporte', 'recreacion', 'ef'],
    planId: 'educacion-fisica-unah',
  },
  {
    id: 'diseno-grafico',
    facultyId: 'humanidades',
    facultyName: 'Facultad de Humanidades y Artes',
    name: 'Diseño Gráfico',
    badgeCode: 'DG',
    accentColor: '#c026d3',
    secondaryColor: '#4a044e',
    motif: 'design',
    keywords: ['diseno grafico', 'artes visuales', 'ilustracion', 'dg'],
    planId: 'diseno-grafico-unah',
  },

  // Facultad de Ciencias
  {
    id: 'matematica',
    facultyId: 'ciencias',
    facultyName: 'Facultad de Ciencias',
    name: 'Licenciatura en Matemática (Facultad de Ciencias)',
    badgeCode: 'MM',
    accentColor: '#0284c7',
    secondaryColor: '#0c4a6e',
    motif: 'math',
    keywords: ['matematica', 'estadistica', 'calculo', 'mm'],
    planId: 'matematica-ciencias-unah',
  },
  {
    id: 'fisica',
    facultyId: 'ciencias',
    facultyName: 'Facultad de Ciencias',
    name: 'Física',
    badgeCode: 'FS',
    accentColor: '#2563eb',
    secondaryColor: '#172554',
    motif: 'atom',
    keywords: ['fisica', 'mecanica', 'electromagnetismo', 'fs'],
    planId: 'fisica-unah',
  },
  {
    id: 'biologia',
    facultyId: 'ciencias',
    facultyName: 'Facultad de Ciencias',
    name: 'Biología',
    badgeCode: 'BI',
    accentColor: '#16a34a',
    secondaryColor: '#052e16',
    motif: 'dna',
    keywords: ['biologia', 'ecologia', 'botanica', 'zoologia', 'bi'],
    planId: 'biologia-unah',
  },
  {
    id: 'microbiologia',
    facultyId: 'ciencias',
    facultyName: 'Facultad de Ciencias',
    name: 'Microbiología',
    badgeCode: 'MB',
    accentColor: '#0d9488',
    secondaryColor: '#134e4a',
    motif: 'microscope',
    keywords: ['microbiologia', 'bacteriologia', 'parasitologia', 'mb'],
    planId: 'microbiologia-unah',
  },
  {
    id: 'geologia',
    facultyId: 'ciencias',
    facultyName: 'Facultad de Ciencias',
    name: 'Geología',
    badgeCode: 'GEO',
    accentColor: '#9a3412',
    secondaryColor: '#431407',
    motif: 'geology',
    keywords: ['geologia', 'mineralogia', 'tectonica', 'geo'],
    planId: 'geologia-unah',
  },

  // Facultad de Ciencias Sociales
  {
    id: 'psicologia',
    facultyId: 'sociales',
    facultyName: 'Facultad de Ciencias Sociales',
    name: 'Licenciatura en Psicología',
    badgeCode: 'PS',
    accentColor: '#0d9488',
    secondaryColor: '#134e4a',
    motif: 'psi',
    keywords: ['psicologia', 'conducta', 'clinica', 'ps'],
    planId: 'psicologia-unah',
  },
  {
    id: 'trabajo-social',
    facultyId: 'sociales',
    facultyName: 'Facultad de Ciencias Sociales',
    name: 'Trabajo Social',
    badgeCode: 'TS',
    accentColor: '#0284c7',
    secondaryColor: '#082f49',
    motif: 'community',
    keywords: ['trabajo social', 'bienestar', 'comunidad', 'ts'],
    planId: 'trabajo-social-unah',
  },
  {
    id: 'periodismo',
    facultyId: 'sociales',
    facultyName: 'Facultad de Ciencias Sociales',
    name: 'Periodismo',
    badgeCode: 'PER',
    accentColor: '#1e293b',
    secondaryColor: '#020617',
    motif: 'press',
    keywords: ['periodismo', 'comunicacion', 'prensa', 'medios', 'per'],
    planId: 'periodismo-unah',
  },
  {
    id: 'sociologia',
    facultyId: 'sociales',
    facultyName: 'Facultad de Ciencias Sociales',
    name: 'Sociología',
    badgeCode: 'SOC',
    accentColor: '#0f766e',
    secondaryColor: '#042f2e',
    motif: 'network',
    keywords: ['sociologia', 'sociedad', 'investigacion social', 'soc'],
    planId: 'sociologia-unah',
  },
  {
    id: 'historia',
    facultyId: 'sociales',
    facultyName: 'Facultad de Ciencias Sociales',
    name: 'Historia',
    badgeCode: 'HIS',
    accentColor: '#92400e',
    secondaryColor: '#451a03',
    motif: 'history',
    keywords: ['historia', 'patrimonio', 'archivo', 'his'],
    planId: 'historia-unah',
  },
  {
    id: 'antropologia',
    facultyId: 'sociales',
    facultyName: 'Facultad de Ciencias Sociales',
    name: 'Antropología',
    badgeCode: 'ANT',
    accentColor: '#b45309',
    secondaryColor: '#292524',
    motif: 'anthropology',
    keywords: ['antropologia', 'arqueologia', 'etnografia', 'ant'],
    planId: 'antropologia-unah',
  },

  // Facultad de Química y Farmacia
  {
    id: 'quimica-farmacia',
    facultyId: 'quimica',
    facultyName: 'Facultad de Química y Farmacia',
    name: 'Licenciatura en Química y Farmacia',
    badgeCode: 'QYF',
    accentColor: '#059669',
    secondaryColor: '#064e3b',
    motif: 'pharmacy',
    keywords: ['quimica y farmacia', 'farmacia', 'farmacologia', 'qyf'],
    planId: 'quimica-farmacia-unah',
  },

  // Facultad de Odontología
  {
    id: 'cirugia-dental',
    facultyId: 'odontologia',
    facultyName: 'Facultad de Odontología',
    name: 'Doctorado en Cirugía Dental',
    badgeCode: 'ODO',
    accentColor: '#0891b2',
    secondaryColor: '#083344',
    motif: 'tooth',
    keywords: ['odontologia', 'cirugia dental', 'dental', 'estomatologia', 'odo'],
    planId: 'cirugia-dental-unah',
  },

  // Facultad de Ciencias Espaciales
  {
    id: 'ctig-espaciales',
    facultyId: 'espaciales',
    facultyName: 'Facultad de Ciencias Espaciales',
    name: 'Ciencia y Tecnologías de la Información Geográfica',
    badgeCode: 'CTIG',
    accentColor: '#4338ca',
    secondaryColor: '#1e1b4b',
    motif: 'satellite',
    keywords: ['informacion geografica', 'sig', 'teledeteccion', 'geodesia', 'ctig'],
    planId: 'ciencias-espaciales-unah',
  },
  {
    id: 'astronomia-astrofisica',
    facultyId: 'espaciales',
    facultyName: 'Facultad de Ciencias Espaciales',
    name: 'Astronomía y Astrofísica',
    badgeCode: 'AST',
    accentColor: '#312e81',
    secondaryColor: '#0f172a',
    motif: 'planet',
    keywords: ['astronomia', 'astrofisica', 'observatorio', 'ast'],
    planId: 'astronomia-astrofisica-unah',
  },
  {
    id: 'ing-aeronautica',
    facultyId: 'espaciales',
    facultyName: 'Facultad de Ciencias Espaciales',
    name: 'Ingeniería Aeronáutica',
    badgeCode: 'AER',
    accentColor: '#1d4ed8',
    secondaryColor: '#0f172a',
    motif: 'aero',
    keywords: ['aeronautica', 'aviacion', 'aeroespacial', 'aer'],
    planId: 'ing-aeronautica-unah',
  },
];

export const UNAH_CAREERS: UnahCareerItem[] = CAREER_SEEDS.map((seed) => ({
  ...seed,
  logoUrl: buildCareerLogoDataUrl({
    id: seed.id,
    badgeCode: seed.badgeCode,
    accentColor: seed.accentColor,
    secondaryColor: seed.secondaryColor,
    motif: seed.motif,
  }),
}));

function normalizeCareerSearch(val: string): string {
  return (val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function resolveFacultyIdFromHint(facultyHint?: string): string {
  const norm = normalizeCareerSearch(facultyHint || '');
  if (!norm) return '';

  const exactId = UNAH_FACULTY_OPTIONS.find((f) => f.id === norm);
  if (exactId) return exactId.id;

  if (norm === 'ciencias' || norm === 'facultad de ciencias') {
    return 'ciencias';
  }

  for (const fac of UNAH_FACULTY_OPTIONS) {
    if (fac.id === 'ciencias') continue;
    const fNorm = normalizeCareerSearch(fac.name);
    const sNorm = normalizeCareerSearch(fac.shortName);
    if (
      fNorm === norm ||
      sNorm === norm ||
      (norm.length >= 5 && (fNorm.includes(norm) || norm.includes(fNorm) || norm.includes(sNorm)))
    ) {
      return fac.id;
    }
  }

  if (/\bingenier/.test(norm)) return 'ingenieria';
  if (/econom|admin|contad/.test(norm)) return 'economicas';
  if (/medic/.test(norm)) return 'medicas';
  if (/jurid|derecho/.test(norm)) return 'juridicas';
  if (/humanidad|artes|pedagog/.test(norm)) return 'humanidades';
  if (/social/.test(norm)) return 'sociales';
  if (/quimic|farmac/.test(norm)) return 'quimica';
  if (/odonto|dental/.test(norm)) return 'odontologia';
  if (/espacial|faces/.test(norm)) return 'espaciales';
  if (/\bciencias\b/.test(norm)) return 'ciencias';

  return '';
}

export function getCareersForFaculty(facultyHint?: string): UnahCareerItem[] {
  const facultyId = resolveFacultyIdFromHint(facultyHint);
  if (!facultyId) return [];
  return UNAH_CAREERS.filter((c) => c.facultyId === facultyId);
}

export function searchCareersInFaculty(facultyHint: string, query: string): UnahCareerItem[] {
  const pool = facultyHint.trim() ? getCareersForFaculty(facultyHint) : UNAH_CAREERS;
  const effectivePool = pool.length > 0 ? pool : UNAH_CAREERS;
  const q = normalizeCareerSearch(query);
  if (!q) return effectivePool;

  const tokens = q.split(/\s+/).filter((t) => t.length >= 1);
  return effectivePool
    .map((item) => {
      const nameNorm = normalizeCareerSearch(item.name);
      const codeNorm = normalizeCareerSearch(item.badgeCode);
      const kwNorms = item.keywords.map(normalizeCareerSearch);
      let score = 0;

      if (nameNorm === q || codeNorm === q) score += 120;
      if (nameNorm.includes(q)) score += 70;
      if (codeNorm.includes(q)) score += 50;
      for (const kw of kwNorms) {
        if (kw === q) score += 80;
        else if (kw.includes(q) || q.includes(kw)) score += 40;
      }
      for (const tok of tokens) {
        if (nameNorm.includes(tok)) score += 20;
        if (codeNorm === tok) score += 25;
        if (kwNorms.some((kw) => kw.includes(tok))) score += 12;
      }
      return { item, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

export function findCareerCatalogMatch(
  careerName?: string,
  facultyName?: string
): UnahCareerItem | null {
  const cNorm = normalizeCareerSearch(careerName || '');
  const fId = resolveFacultyIdFromHint(facultyName);

  if (!cNorm && !fId) return null;

  const candidates = fId ? UNAH_CAREERS.filter((c) => c.facultyId === fId) : UNAH_CAREERS;
  if (!cNorm) return candidates[0] || null;

  let best: UnahCareerItem | null = null;
  let bestScore = 0;

  for (const item of UNAH_CAREERS) {
    const itemName = normalizeCareerSearch(item.name);
    const codeNorm = normalizeCareerSearch(item.badgeCode);
    let score = 0;

    if (itemName === cNorm) score += 150;
    else if (itemName.includes(cNorm) || (cNorm.length >= 4 && cNorm.includes(itemName))) score += 85;

    for (const kw of item.keywords) {
      const kwNorm = normalizeCareerSearch(kw);
      if (cNorm === kwNorm) score += 90;
      else if (kwNorm.length >= 3 && cNorm.includes(kwNorm)) score += 50;
      else if (cNorm.length >= 4 && kwNorm.includes(cNorm)) score += 35;
    }

    if (codeNorm.length >= 2 && new RegExp(`\\b${codeNorm}\\b`, 'i').test(cNorm)) {
      score += 40;
    }

    if (fId && item.facultyId === fId) {
      score += 30;
    }

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  if (bestScore >= 35) return best;
  return candidates[0] || null;
}

const CAREER_IDENTITIES: CareerVisualIdentity[] = [
  {
    key: 'pedagogia',
    facultyId: 'humanidades',
    label: 'Licenciatura en Pedagogía y Ciencias de la Educación',
    facultyDefault: 'Facultad de Humanidades y Artes',
    accentColor: '#0284c7',
    badgeCode: 'PED',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'pedagogia-admon')!.logoUrl,
  },
  {
    key: 'humanidades',
    facultyId: 'humanidades',
    label: 'Humanidades y Artes',
    facultyDefault: 'Facultad de Humanidades y Artes',
    accentColor: '#0284c7',
    badgeCode: 'FHA',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'arquitectura')!.logoUrl,
  },
  {
    key: 'sistemas',
    facultyId: 'ingenieria',
    label: 'Ingeniería en Sistemas',
    facultyDefault: 'Facultad de Ingeniería',
    accentColor: '#4f46e5',
    badgeCode: 'IS',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'ing-sistemas')!.logoUrl,
  },
  {
    key: 'ingenieria',
    facultyId: 'ingenieria',
    label: 'Ingeniería UNAH',
    facultyDefault: 'Facultad de Ingeniería',
    accentColor: '#2563eb',
    badgeCode: 'ING',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'ing-civil')!.logoUrl,
  },
  {
    key: 'administracion',
    facultyId: 'economicas',
    label: 'Administración y Ciencias Económicas',
    facultyDefault: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    accentColor: '#d97706',
    badgeCode: 'FCE',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'adm-empresas')!.logoUrl,
  },
  {
    key: 'medicina',
    facultyId: 'medicas',
    label: 'Medicina y Ciencias de la Salud',
    facultyDefault: 'Facultad de Ciencias Médicas',
    accentColor: '#dc2626',
    badgeCode: 'FCM',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'medicina-cirugia')!.logoUrl,
  },
  {
    key: 'derecho',
    facultyId: 'juridicas',
    label: 'Ciencias Jurídicas y Derecho',
    facultyDefault: 'Facultad de Ciencias Jurídicas',
    accentColor: '#7c2d12',
    badgeCode: 'DER',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'derecho')!.logoUrl,
  },
  {
    key: 'psicologia',
    facultyId: 'sociales',
    label: 'Psicología y Ciencias Sociales',
    facultyDefault: 'Facultad de Ciencias Sociales',
    accentColor: '#0d9488',
    badgeCode: 'FCS',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'psicologia')!.logoUrl,
  },
  {
    key: 'quimica',
    facultyId: 'quimica',
    facultyName: 'Facultad de Química y Farmacia',
    label: 'Química y Farmacia',
    facultyDefault: 'Facultad de Química y Farmacia',
    accentColor: '#059669',
    badgeCode: 'QYF',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'quimica-farmacia')!.logoUrl,
  } as CareerVisualIdentity,
  {
    key: 'odontologia',
    facultyId: 'odontologia',
    label: 'Cirugía Dental y Odontología',
    facultyDefault: 'Facultad de Odontología',
    accentColor: '#0891b2',
    badgeCode: 'ODO',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'cirugia-dental')!.logoUrl,
  },
  {
    key: 'espaciales',
    facultyId: 'espaciales',
    label: 'Ciencias Espaciales',
    facultyDefault: 'Facultad de Ciencias Espaciales',
    accentColor: '#4338ca',
    badgeCode: 'FACES',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'ctig-espaciales')!.logoUrl,
  },
  {
    key: 'ciencias',
    facultyId: 'ciencias',
    label: 'Facultad de Ciencias',
    facultyDefault: 'Facultad de Ciencias',
    accentColor: '#0284c7',
    badgeCode: 'FC',
    defaultLogoUrl: UNAH_CAREERS.find((c) => c.id === 'matematica')!.logoUrl,
  },
];

export function resolveCareerVisualIdentity(
  careerName?: string,
  facultyName?: string,
  facultyImageUrl?: string,
  careerLogoUrl?: string
): {
  facultyId: string;
  badgeCode: string;
  accentColor: string;
  logoUrl: string;
  autoCareerLogoUrl: string;
  matchedLabel: string;
  facultyDefault: string;
} {
  const directCareer = findCareerCatalogMatch(careerName, facultyName);
  if (directCareer) {
    const resolvedLogo =
      (careerLogoUrl && careerLogoUrl.trim()) ||
      (facultyImageUrl && facultyImageUrl.trim()) ||
      directCareer.logoUrl;

    return {
      facultyId: directCareer.facultyId,
      badgeCode: directCareer.badgeCode,
      accentColor: directCareer.accentColor,
      logoUrl: resolvedLogo,
      autoCareerLogoUrl: directCareer.logoUrl,
      matchedLabel: directCareer.name,
      facultyDefault: directCareer.facultyName,
    };
  }

  const hay = normalizeCareerSearch(`${careerName || ''} ${facultyName || ''}`);

  let matched = CAREER_IDENTITIES.find((item) => {
    if (item.key === 'pedagogia') return /pedagog|educaci/.test(hay);
    if (item.key === 'humanidades') return /humanidad|artes|arquitect|lenguas|musica|letras/.test(hay);
    if (item.key === 'sistemas') return /sistemas|comput|informatica\b.*ingen|software/.test(hay);
    if (item.key === 'ingenieria') return /ingenier|civil|industrial|electric|mecanic/.test(hay);
    if (item.key === 'administracion') return /admin|economic|contad|finanz|mercad|banca|comercio|informatica administrativa/.test(hay);
    if (item.key === 'medicina') return /medic|enfermer|nutrici|salud|fonoaudiolog|radiotecn/.test(hay);
    if (item.key === 'derecho') return /derecho|juridic|abogac/.test(hay);
    if (item.key === 'psicologia') return /psicolog|social|trabajo social|sociolog|periodism|antropolog/.test(hay);
    if (item.key === 'quimica') return /quimica y farmacia|farmac/.test(hay);
    if (item.key === 'odontologia') return /odontolog|dental/.test(hay);
    if (item.key === 'espaciales') return /espacial|astronom|astrofis|geograf|aeronaut|faces/.test(hay);
    if (item.key === 'ciencias') return /\bciencias\b|matemat|biolog|fisica|microbiolog|geolog/.test(hay);
    return false;
  });

  if (!matched) {
    matched = {
      key: 'unah',
      facultyId: '',
      label: careerName || 'Carrera UNAH',
      facultyDefault: facultyName || 'UNAH',
      accentColor: '#0f172a',
      badgeCode:
        (careerName || 'UNAH')
          .split(/\s+/)
          .filter((w) => w.length > 2)
          .slice(0, 2)
          .map((w) => w[0].toUpperCase())
          .join('') || 'UNAH',
      defaultLogoUrl: '/assets/aistudio/UNAH-escudo_0e4d8520.png',
    };
  }

  const resolvedLogo =
    (careerLogoUrl && careerLogoUrl.trim()) ||
    (facultyImageUrl && facultyImageUrl.trim()) ||
    matched.defaultLogoUrl;

  return {
    facultyId: matched.facultyId,
    badgeCode: matched.badgeCode,
    accentColor: matched.accentColor,
    logoUrl: resolvedLogo,
    autoCareerLogoUrl: matched.defaultLogoUrl,
    matchedLabel: matched.label,
    facultyDefault: matched.facultyDefault,
  };
}
