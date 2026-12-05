export interface CareerVisualIdentity {
  key: string;
  facultyId: string;
  label: string;
  facultyDefault: string;
  accentColor: string;
  badgeCode: string;
  defaultLogoUrl: string;
}

const CAREER_IDENTITIES: CareerVisualIdentity[] = [
  {
    key: 'pedagogia',
    facultyId: 'humanidades',
    label: 'Licenciatura en Pedagogía y Ciencias de la Educación',
    facultyDefault: 'Facultad de Humanidades y Artes',
    accentColor: '#0284c7',
    badgeCode: 'PED',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/humanidades.png',
  },
  {
    key: 'humanidades',
    facultyId: 'humanidades',
    label: 'Humanidades y Artes',
    facultyDefault: 'Facultad de Humanidades y Artes',
    accentColor: '#0284c7',
    badgeCode: 'FHA',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/humanidades.png',
  },
  {
    key: 'sistemas',
    facultyId: 'ingenieria',
    label: 'Ingeniería en Sistemas',
    facultyDefault: 'Facultad de Ingeniería',
    accentColor: '#4f46e5',
    badgeCode: 'IS',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/ingenieria.png',
  },
  {
    key: 'ingenieria',
    facultyId: 'ingenieria',
    label: 'Ingeniería UNAH',
    facultyDefault: 'Facultad de Ingeniería',
    accentColor: '#2563eb',
    badgeCode: 'ING',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/ingenieria.png',
  },
  {
    key: 'administracion',
    facultyId: 'economicas',
    label: 'Administración y Ciencias Económicas',
    facultyDefault: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    accentColor: '#d97706',
    badgeCode: 'FCE',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/economicas.png',
  },
  {
    key: 'medicina',
    facultyId: 'medicas',
    label: 'Medicina y Ciencias de la Salud',
    facultyDefault: 'Facultad de Ciencias Médicas',
    accentColor: '#dc2626',
    badgeCode: 'FCM',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ5IiwxXQ/FCM.jpg',
  },
  {
    key: 'derecho',
    facultyId: 'juridicas',
    label: 'Ciencias Jurídicas y Derecho',
    facultyDefault: 'Facultad de Ciencias Jurídicas',
    accentColor: '#7c2d12',
    badgeCode: 'DER',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/juridicas.png',
  },
  {
    key: 'psicologia',
    facultyId: 'sociales',
    label: 'Psicología y Ciencias Sociales',
    facultyDefault: 'Facultad de Ciencias Sociales',
    accentColor: '#0d9488',
    badgeCode: 'FCS',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/sociales.png',
  },
  {
    key: 'quimica',
    facultyId: 'quimica',
    label: 'Química y Farmacia',
    facultyDefault: 'Facultad de Química y Farmacia',
    accentColor: '#059669',
    badgeCode: 'QYF',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/quimica.png',
  },
  {
    key: 'odontologia',
    facultyId: 'odontologia',
    label: 'Cirugía Dental y Odontología',
    facultyDefault: 'Facultad de Odontología',
    accentColor: '#0891b2',
    badgeCode: 'ODO',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/odonto.png',
  },
  {
    key: 'espaciales',
    facultyId: 'espaciales',
    label: 'Ciencias Espaciales',
    facultyDefault: 'Facultad de Ciencias Espaciales',
    accentColor: '#4338ca',
    badgeCode: 'FACES',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/espaciales.png',
  },
  {
    key: 'ciencias',
    facultyId: 'ciencias',
    label: 'Facultad de Ciencias',
    facultyDefault: 'Facultad de Ciencias',
    accentColor: '#0284c7',
    badgeCode: 'FC',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/ciencias.png',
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
  matchedLabel: string;
  facultyDefault: string;
} {
  const hay = `${careerName || ''} ${facultyName || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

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
      badgeCode: (careerName || 'UNAH')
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
    matchedLabel: matched.label,
    facultyDefault: matched.facultyDefault,
  };
}
