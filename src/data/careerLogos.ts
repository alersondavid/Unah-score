export interface CareerVisualIdentity {
  key: string;
  label: string;
  facultyDefault: string;
  accentColor: string;
  badgeCode: string;
  defaultLogoUrl: string;
}

const CAREER_IDENTITIES: CareerVisualIdentity[] = [
  {
    key: 'pedagogia',
    label: 'Licenciatura en Pedagogía y Ciencias de la Educación',
    facultyDefault: 'Facultad de Humanidades y Artes',
    accentColor: '#0284c7',
    badgeCode: 'PED',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/humanidades.png',
  },
  {
    key: 'sistemas',
    label: 'Ingeniería en Sistemas',
    facultyDefault: 'Facultad de Ingeniería',
    accentColor: '#4f46e5',
    badgeCode: 'IS',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/ingenieria.png',
  },
  {
    key: 'ingenieria',
    label: 'Ingeniería UNAH',
    facultyDefault: 'Facultad de Ingeniería',
    accentColor: '#2563eb',
    badgeCode: 'ING',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/ingenieria.png',
  },
  {
    key: 'administracion',
    label: 'Administración y Ciencias Económicas',
    facultyDefault: 'Facultad de Ciencias Económicas, Administrativas y Contables',
    accentColor: '#d97706',
    badgeCode: 'FCE',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/economicas.png',
  },
  {
    key: 'medicina',
    label: 'Medicina y Ciencias de la Salud',
    facultyDefault: 'Facultad de Ciencias Médicas',
    accentColor: '#dc2626',
    badgeCode: 'FCM',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/medicas.png',
  },
  {
    key: 'derecho',
    label: 'Ciencias Jurídicas y Derecho',
    facultyDefault: 'Facultad de Ciencias Jurídicas',
    accentColor: '#7c2d12',
    badgeCode: 'DER',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/juridicas.png',
  },
  {
    key: 'psicologia',
    label: 'Psicología y Ciencias Sociales',
    facultyDefault: 'Facultad de Ciencias Sociales',
    accentColor: '#0d9488',
    badgeCode: 'FCS',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/sociales.png',
  },
  {
    key: 'quimica',
    label: 'Química y Farmacia',
    facultyDefault: 'Facultad de Química y Farmacia',
    accentColor: '#059669',
    badgeCode: 'QYF',
    defaultLogoUrl:
      'https://www.unah.edu.hn/assets/UNAH/portafolio/38/_resampled/CroppedFocusedImageWyI0MDAiLCIzMDAiLCJ4IiwxMF0/quimica.png',
  },
];

export function resolveCareerVisualIdentity(
  careerName?: string,
  facultyName?: string,
  facultyImageUrl?: string,
  careerLogoUrl?: string
): {
  badgeCode: string;
  accentColor: string;
  logoUrl: string;
  matchedLabel: string;
} {
  const hay = `${careerName || ''} ${facultyName || ''}`.toLowerCase();

  let matched = CAREER_IDENTITIES.find((item) => {
    if (item.key === 'pedagogia') return /pedagog|educaci/.test(hay);
    if (item.key === 'sistemas') return /sistemas|comput|inform[aá]tica|software/.test(hay);
    if (item.key === 'ingenieria') return /ingenier|civil|industrial|el[eé]ctric|mec[aá]nic/.test(hay);
    if (item.key === 'administracion') return /admin|econom|contad|finanz|mercad|banca/.test(hay);
    if (item.key === 'medicina') return /medic|enfermer|nutrici|salud/.test(hay);
    if (item.key === 'derecho') return /derecho|jur[ií]dic/.test(hay);
    if (item.key === 'psicologia') return /psicolog|social|trabajo social|sociolog/.test(hay);
    if (item.key === 'quimica') return /qu[ií]mica|farmac/.test(hay);
    return false;
  });

  if (!matched) {
    matched = {
      key: 'unah',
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
    badgeCode: matched.badgeCode,
    accentColor: matched.accentColor,
    logoUrl: resolvedLogo,
    matchedLabel: matched.label,
  };
}
