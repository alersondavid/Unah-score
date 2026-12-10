import {
  EMPTY_ART140_HOURS,
  inferCourseType,
  sanitizeDocId,
  type Art140Areas,
  type CourseRecord,
  type CourseType,
  type DifficultyLevel,
  type StudyPlanPeriod,
  type TrayectoriaAvatarMode,
  type UserProfile,
  type VoaeActivityRecord,
} from '../types/academic';
import type { SamplePensum } from '../data/samplePensums';

export interface ImportGradesSummary {
  updatedCount: number;
  createdCount: number;
  totalSaved: number;
  totalUvSaved: number;
}

export interface InternalWorkspaceSnapshot {
  profile: UserProfile;
  courses: CourseRecord[];
  plans: StudyPlanPeriod[];
  voaeActivities: VoaeActivityRecord[];
  updatedAt?: string;
}

export function normalizeUniversityAccountNumber(raw?: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '').trim();
  return /^\d{8,15}$/.test(digits) ? digits : '';
}

export function formatHonduranIdentityNumber(raw?: string | null): string {
  const digits = String(raw ?? '').replace(/\D+/g, '').trim();
  if (!/^(0[1-9]|1[0-8])\d{11}$/.test(digits)) {
    return '';
  }
  const birthYear = Number(digits.slice(4, 8));
  if (birthYear < 1935 || birthYear > 2020) {
    return '';
  }
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 13)}`;
}

const GENERIC_UNAH_SUPPORT_LOCAL_PARTS =
  /^(?:consultas_?dipp|soportematricula(?:dipp)?|calificaciones(?:dipp)?|archivo(?:\.[^@]+)?|registro(?:dipp)?|dipp|soporte|info|contacto|webmaster|admin|noreply|no-reply|postmaster|atencion|mesa(?:de)?ayuda|voae|campusvirtual|admisiones)$/i;

export function sanitizeInstitutionalEmail(raw?: string | null): string {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return '';
  if (!/^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*unah\.(?:edu\.)?hn$/.test(clean)) {
    return '';
  }
  const localPart = clean.split('@')[0] || '';
  if (!localPart || GENERIC_UNAH_SUPPORT_LOCAL_PARTS.test(localPart)) {
    return '';
  }
  return clean;
}

export function sanitizeArt140Hours(raw: unknown): Art140Areas {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_ART140_HOURS };
  const obj = raw as Record<string, unknown>;
  const clamp = (v: unknown) => Math.min(200, Math.max(0, Math.round(Number(v) || 0)));
  return {
    cientifico: clamp(obj.cientifico),
    cultural: clamp(obj.cultural),
    deportivo: clamp(obj.deportivo),
    social: clamp(obj.social),
  };
}

export function getInternalStorageKey(uid: string): string {
  return `unah-internal-workspace-${uid}`;
}

const NON_STUDENT_NAME_TERMS =
  /\b(?:ingresar|acceder|entrar|salir|cerrar|aceptar|enviar|cancelar|guardar|buscar|continuar|registrarse|recuperar|invitado|guest|perfil|inicio|men[uú]|ayuda|volver|actualizar|sincronizar|iniciar\s+sesi|cerrar\s+sesi|contrase[nñ]?a?|registro\s+unah|sistema\s+de\s+registro|campus\s+virtual|universidad\s+nacional|olvid[oó]|ver\s+perfil|p[aá]gina\s+principal|tablero|[aá]rea\s+personal|forma\s*0?3|historial\s+acad|art[ií]culo\s*140|voae|no\s+disponible|sin\s+nombre|no\s+encontrad[oa]|no\s+aplica|sin\s+datos|incorrect[oa]|inv[aá]lid[oa]|credencial(?:es)?|personal\s+unah|docente|catedr[aá]tico|moodle|login|logout|signin|signup|submit)\b/i;

export function isPlaceholderStudentName(
  name?: string | null,
  email?: string | null
): boolean {
  const clean = String(name ?? '').trim();
  if (clean.length < 5 || clean.length > 120) return true;
  if (/\d/.test(clean) || clean.includes('@') || /https?:\/\/|www\./i.test(clean)) return true;
  if (clean.includes('_')) return true;
  // Reject username/email-prefix handles like "jerson.munguia" or "j.perez"
  if (!clean.includes(' ') && clean.includes('.')) return true;
  if (/\b[a-z0-9_-]+\.[a-z0-9_-]+\b/i.test(clean)) return true;
  if (
    /^(?:estudiante\s+unah|sin\s+nombre|cuenta\s+\d+|alumno\s+unah|usuario\s+unah|usuario|estudiante|alumno|nombre(?:\s+completo)?|nombres?|apellidos?|unah)$/i.test(
      clean
    )
  ) {
    return true;
  }
  if (NON_STUDENT_NAME_TERMS.test(clean)) {
    return true;
  }
  const meaningfulWords = clean
    .replace(/[,;:]+/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        /^[A-Za-zÁÉÍÓÚÑÜáéíóúñü'-]{2,}$/.test(w) &&
        !/^(?:de|la|el|y|o|en|al|del|los|las|un|una)$/i.test(w)
    );
  if (meaningfulWords.length < 2) {
    return true;
  }
  const emailPrefix = String(email ?? '')
    .split('@')[0]
    ?.trim()
    .toLowerCase();
  if (emailPrefix && clean.toLowerCase() === emailPrefix) {
    return true;
  }
  return false;
}

export function resolveStudentDisplayName(
  candidates: Array<string | null | undefined>,
  email?: string | null,
  fallback = 'Estudiante UNAH'
): string {
  for (const cand of candidates) {
    const clean = String(cand ?? '').trim();
    if (!isPlaceholderStudentName(clean, email)) {
      return clean;
    }
  }
  return fallback;
}

export function createDefaultProfile(
  uid: string,
  fallbackEmail: string,
  fallbackName: string,
  fallbackAccount = '',
  fallbackQr = '',
  fallbackIdentityNumber = ''
): UserProfile {
  const safeInstEmail = sanitizeInstitutionalEmail(fallbackEmail);
  return {
    uid,
    displayName: resolveStudentDisplayName([fallbackName], safeInstEmail || fallbackEmail, 'Estudiante UNAH'),
    careerName: 'Carrera UNAH',
    facultyName: '',
    facultyImageUrl: '',
    careerLogoUrl: '',
    carnetImageUrl: '',
    studentAccountNumber: fallbackAccount,
    identityNumber: formatHonduranIdentityNumber(fallbackIdentityNumber),
    institutionalEmail: safeInstEmail,
    unahLinked: false,
    registroLinked: false,
    campusLinked: false,
    unahLastSyncAt: '',
    registroLastSyncAt: '',
    campusLastSyncAt: '',
    qrProfileUrl: fallbackQr,
    trayectoriaAvatarMode: 'carnet',
    trayectoriaAvatarUrl: '',
    art140Hours: { ...EMPTY_ART140_HOURS },
    art140LastSyncAt: '',
    voaeLinked: false,
    autoSyncEnabled: true,
    lastSyncSummary: '',
  };
}

export function normalizeWorkspaceSnapshot(
  uid: string,
  raw: Partial<InternalWorkspaceSnapshot> | null | undefined,
  fallbackEmail: string,
  fallbackName: string,
  fallbackAccount = '',
  fallbackQr = '',
  fallbackIdentityNumber = ''
): InternalWorkspaceSnapshot {
  const defaults = createDefaultProfile(
    uid,
    fallbackEmail,
    fallbackName,
    fallbackAccount,
    fallbackQr,
    fallbackIdentityNumber
  );
  const rawProfile = raw?.profile;
  const rawMode = rawProfile?.trayectoriaAvatarMode;
  const avatarMode: TrayectoriaAvatarMode =
    rawMode === 'custom' || rawMode === 'faculty' ? rawMode : 'carnet';
  const effectiveEmail =
    sanitizeInstitutionalEmail(rawProfile?.institutionalEmail) ||
    sanitizeInstitutionalEmail(fallbackEmail);
  const resolvedIdentity =
    formatHonduranIdentityNumber(rawProfile?.identityNumber) ||
    formatHonduranIdentityNumber(fallbackIdentityNumber);
  const resolvedDisplayName = resolveStudentDisplayName(
    [rawProfile?.displayName, fallbackName],
    effectiveEmail || fallbackEmail,
    'Estudiante UNAH'
  );

  const profile: UserProfile = rawProfile
    ? {
        ...defaults,
        ...rawProfile,
        uid,
        displayName: resolvedDisplayName,
        careerName: String(rawProfile.careerName || 'Carrera UNAH').trim(),
        studentAccountNumber:
          normalizeUniversityAccountNumber(rawProfile.studentAccountNumber) ||
          normalizeUniversityAccountNumber(fallbackAccount),
        identityNumber: resolvedIdentity,
        institutionalEmail: effectiveEmail,
        trayectoriaAvatarMode: avatarMode,
        art140Hours: sanitizeArt140Hours(rawProfile.art140Hours),
        autoSyncEnabled: rawProfile.autoSyncEnabled !== false,
      }
    : defaults;

  const courses: CourseRecord[] = Array.isArray(raw?.courses)
    ? raw.courses.map((c) => {
        const diff: DifficultyLevel =
          c.difficulty === 'facil' || c.difficulty === 'dificil' ? c.difficulty : 'media';
        const name = String(c.name ?? '');
        return {
          id: String(c.id || sanitizeDocId(c.code || 'curso')),
          ownerId: uid,
          code: String(c.code ?? '').trim().toUpperCase(),
          name,
          uv: Math.min(12, Math.max(1, Math.round(Number(c.uv) || 4))),
          courseType: inferCourseType(name, c.courseType),
          difficulty: diff,
          difficultyScore: Math.min(10, Math.max(1, Math.round(Number(c.difficultyScore) || 5))),
          difficultyReason: String(c.difficultyReason ?? ''),
          prerequisites: Array.isArray(c.prerequisites) ? c.prerequisites.map(String) : [],
          blockOrder: Number(c.blockOrder ?? 1),
          approved: Boolean(c.approved),
          grade: Math.min(100, Math.max(0, Math.round(Number(c.grade) || 0))),
          approvedPeriod: String(c.approvedPeriod ?? ''),
          campusSummary: String(c.campusSummary ?? ''),
        };
      })
    : [];

  courses.sort((a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code));

  const plans: StudyPlanPeriod[] = Array.isArray(raw?.plans)
    ? raw.plans
        .map((p) => ({
          id: String(p.id || ''),
          ownerId: uid,
          label: String(p.label ?? ''),
          orderIndex: Number(p.orderIndex ?? 0),
          targetTotal: Number(p.targetTotal ?? 4),
          targetEasy: Number(p.targetEasy ?? 2),
          targetMedium: Number(p.targetMedium ?? 1),
          targetHard: Number(p.targetHard ?? 1),
          courseIds: Array.isArray(p.courseIds) ? p.courseIds.map(String) : [],
        }))
        .sort((a, b) => a.orderIndex - b.orderIndex)
    : [];

  const voaeActivities: VoaeActivityRecord[] = Array.isArray(raw?.voaeActivities)
    ? raw.voaeActivities.map((a, idx) => ({
        id: String(a.id || sanitizeDocId(`${a.title}-${a.date}-${idx}`)),
        ownerId: uid,
        title: String(a.title ?? 'Actividad Artículo 140'),
        ambit: String(a.ambit ?? 'VOAE'),
        hours: Math.min(200, Math.max(0, Math.round(Number(a.hours) || 0))),
        status: String(a.status ?? ''),
        date: String(a.date ?? ''),
      }))
    : [];

  return {
    profile,
    courses,
    plans,
    voaeActivities,
    updatedAt: raw?.updatedAt,
  };
}

export function loadLocalWorkspaceSnapshot(
  uid: string,
  fallbackEmail: string,
  fallbackName: string,
  fallbackAccount = '',
  fallbackQr = '',
  fallbackIdentityNumber = ''
): InternalWorkspaceSnapshot {
  const keys = [getInternalStorageKey(uid), `unah-inst-workspace-${uid}`];
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<InternalWorkspaceSnapshot>;
        if (parsed?.profile) {
          return normalizeWorkspaceSnapshot(
            uid,
            parsed,
            fallbackEmail,
            fallbackName,
            fallbackAccount,
            fallbackQr,
            fallbackIdentityNumber
          );
        }
      }
    } catch {
      // Ignore corrupt cache and try next key
    }
  }
  return normalizeWorkspaceSnapshot(
    uid,
    null,
    fallbackEmail,
    fallbackName,
    fallbackAccount,
    fallbackQr,
    fallbackIdentityNumber
  );
}

export function saveLocalWorkspaceSnapshot(uid: string, snapshot: InternalWorkspaceSnapshot): void {
  try {
    localStorage.setItem(getInternalStorageKey(uid), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchServerInternalWorkspace(
  authHeaders: Record<string, string>
): Promise<Partial<InternalWorkspaceSnapshot> | null> {
  try {
    const resp = await fetch('/api/internal/workspace', {
      method: 'GET',
      credentials: 'same-origin',
      headers: authHeaders,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      ok?: boolean;
      workspace?: Partial<InternalWorkspaceSnapshot> | null;
    };
    return data.workspace ?? null;
  } catch {
    return null;
  }
}

export async function saveServerInternalWorkspace(
  authHeaders: Record<string, string>,
  snapshot: InternalWorkspaceSnapshot
): Promise<void> {
  try {
    await fetch('/api/internal/workspace', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        profile: snapshot.profile,
        courses: snapshot.courses,
        plans: snapshot.plans,
        voaeActivities: snapshot.voaeActivities,
      }),
    });
  } catch {
    // Offline or transient network error; localStorage retains state cleanly
  }
}

export interface SyncCourseMergeItem {
  code: string;
  name: string;
  grade: number;
  uv: number;
  period: string;
  observation: string;
  courseType?: CourseType;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  matchedExistingCode: string;
  campusSummary?: string;
}

export function mergeSyncCoursesIntoList(
  ownerId: string,
  existingCourses: CourseRecord[],
  approvedItems: SyncCourseMergeItem[],
  inProgressItems: SyncCourseMergeItem[]
): CourseRecord[] {
  const byId = new Map<string, CourseRecord>();
  const idByCode = new Map<string, string>();
  for (const c of existingCourses) {
    byId.set(c.id, { ...c });
    idByCode.set(c.code.replace(/[^A-Z0-9]/gi, '').toUpperCase(), c.id);
  }

  for (const item of approvedItems) {
    const norm = item.code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const matchKey = item.matchedExistingCode
      ? item.matchedExistingCode.replace(/[^A-Z0-9]/gi, '').toUpperCase()
      : norm;
    const existingId = idByCode.get(matchKey) || idByCode.get(norm);
    const id = existingId || sanitizeDocId(item.code);
    const existing = byId.get(id);
    const grade = Math.min(100, Math.max(65, Math.round(Number(item.grade) || 65)));

    byId.set(id, {
      id,
      ownerId,
      code: existing?.code || item.code.trim().toUpperCase().slice(0, 24),
      name: existing?.name || item.name.trim().slice(0, 160),
      uv: existing?.uv || Math.min(12, Math.max(1, Math.round(Number(item.uv) || 4))),
      courseType: existing?.courseType || inferCourseType(item.name, item.courseType),
      difficulty: existing?.difficulty || item.difficulty || 'media',
      difficultyScore: existing?.difficultyScore || item.difficultyScore || 5,
      difficultyReason: existing?.difficultyReason || item.difficultyReason || '',
      prerequisites: existing?.prerequisites || [],
      blockOrder: existing?.blockOrder ?? 1,
      approved: true,
      grade,
      approvedPeriod: item.period || existing?.approvedPeriod || 'Historial UNAH',
      campusSummary: existing?.campusSummary || '',
    });
    idByCode.set(norm, id);
  }

  for (const item of inProgressItems) {
    const norm = item.code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const matchKey = item.matchedExistingCode
      ? item.matchedExistingCode.replace(/[^A-Z0-9]/gi, '').toUpperCase()
      : norm;
    const existingId = idByCode.get(matchKey) || idByCode.get(norm);
    const id = existingId || sanitizeDocId(item.code);
    const existing = byId.get(id);

    if (existing?.approved) {
      continue;
    }

    const grade = Math.min(100, Math.max(0, Math.round(Number(item.grade) || 0)));
    byId.set(id, {
      id,
      ownerId,
      code: existing?.code || item.code.trim().toUpperCase().slice(0, 24),
      name: existing?.name || item.name.trim().slice(0, 160),
      uv: existing?.uv || Math.min(12, Math.max(1, Math.round(Number(item.uv) || 4))),
      courseType: existing?.courseType || inferCourseType(item.name, item.courseType),
      difficulty: existing?.difficulty || item.difficulty || 'media',
      difficultyScore: existing?.difficultyScore || item.difficultyScore || 5,
      difficultyReason: existing?.difficultyReason || item.difficultyReason || '',
      prerequisites: existing?.prerequisites || [],
      blockOrder: existing?.blockOrder ?? 1,
      approved: false,
      grade,
      approvedPeriod: item.period || existing?.approvedPeriod || 'Período Actual',
      campusSummary: item.campusSummary || existing?.campusSummary || '',
    });
    idByCode.set(norm, id);
  }

  return Array.from(byId.values()).sort(
    (a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code)
  );
}

export function mergeFacultyPlanIntoCourses(
  ownerId: string,
  existingCourses: CourseRecord[],
  plan: SamplePensum,
  options: { replaceNonSynced?: boolean } = {}
): { courses: CourseRecord[]; addedCount: number; enrichedCount: number } {
  const normalizeCode = (c: string) => c.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const byId = new Map<string, CourseRecord>();
  const idByCode = new Map<string, string>();

  for (const c of existingCourses) {
    const isSyncedOrTaken =
      c.approved ||
      c.grade > 0 ||
      Boolean(c.approvedPeriod && c.approvedPeriod.trim().length > 0) ||
      Boolean(c.campusSummary && c.campusSummary.trim().length > 0);
    if (options.replaceNonSynced && !isSyncedOrTaken) {
      continue;
    }
    byId.set(c.id, { ...c });
    idByCode.set(normalizeCode(c.code), c.id);
  }

  let addedCount = 0;
  let enrichedCount = 0;

  for (const seed of plan.courses) {
    const norm = normalizeCode(seed.code);
    const existingId = idByCode.get(norm);
    const id = existingId || sanitizeDocId(seed.code);
    const existing = byId.get(id);

    if (existing) {
      byId.set(id, {
        ...existing,
        uv: seed.uv || existing.uv || 4,
        courseType: inferCourseType(seed.name, seed.courseType || existing.courseType),
        difficulty: seed.difficulty || existing.difficulty,
        difficultyScore: seed.difficultyScore || existing.difficultyScore,
        difficultyReason: existing.difficultyReason || seed.difficultyReason,
        prerequisites:
          seed.prerequisites && seed.prerequisites.length > 0
            ? seed.prerequisites
            : existing.prerequisites || [],
        blockOrder: seed.blockOrder ?? existing.blockOrder ?? 1,
      });
      enrichedCount += 1;
    } else {
      byId.set(id, {
        id,
        ownerId,
        code: seed.code.trim().toUpperCase().slice(0, 24),
        name: seed.name.trim().slice(0, 160),
        uv: Math.min(12, Math.max(1, Math.round(Number(seed.uv) || 4))),
        courseType: inferCourseType(seed.name, seed.courseType),
        difficulty: seed.difficulty,
        difficultyScore: seed.difficultyScore,
        difficultyReason: seed.difficultyReason,
        prerequisites: seed.prerequisites || [],
        blockOrder: seed.blockOrder ?? 1,
        approved: false,
        grade: 0,
        approvedPeriod: '',
        campusSummary: '',
      });
      idByCode.set(norm, id);
      addedCount += 1;
    }
  }

  return {
    courses: Array.from(byId.values()).sort(
      (a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code)
    ),
    addedCount,
    enrichedCount,
  };
}

export function computeFacultyCoursesCoverage(
  ownerId: string,
  existingCourses: CourseRecord[],
  plan: SamplePensum | null
): {
  effectiveCourses: CourseRecord[];
  missingSeeds: SamplePensum['courses'];
  missingCount: number;
  planCourseCount: number;
  planTotalUv: number;
} {
  const normalizeCode = (c: string) => c.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (!plan) {
    return {
      effectiveCourses: existingCourses,
      missingSeeds: [],
      missingCount: 0,
      planCourseCount: existingCourses.length,
      planTotalUv: existingCourses.reduce((sum, c) => sum + c.uv, 0),
    };
  }

  const byNormCode = new Map<string, CourseRecord>();
  for (const c of existingCourses) {
    byNormCode.set(normalizeCode(c.code), c);
  }

  const missingSeeds: SamplePensum['courses'] = [];
  const addedCourses: CourseRecord[] = [];

  for (const seed of plan.courses) {
    const norm = normalizeCode(seed.code);
    if (!byNormCode.has(norm)) {
      missingSeeds.push(seed);
      addedCourses.push({
        id: sanitizeDocId(seed.code),
        ownerId,
        code: seed.code.trim().toUpperCase().slice(0, 24),
        name: seed.name.trim().slice(0, 160),
        uv: Math.min(12, Math.max(1, Math.round(Number(seed.uv) || 4))),
        courseType: inferCourseType(seed.name, seed.courseType),
        difficulty: seed.difficulty,
        difficultyScore: seed.difficultyScore,
        difficultyReason: seed.difficultyReason,
        prerequisites: seed.prerequisites || [],
        blockOrder: seed.blockOrder ?? 1,
        approved: false,
        grade: 0,
        approvedPeriod: '',
        campusSummary: '',
      });
    }
  }

  const effectiveCourses = [...existingCourses, ...addedCourses].sort(
    (a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code)
  );

  return {
    effectiveCourses,
    missingSeeds,
    missingCount: missingSeeds.length,
    planCourseCount: plan.courses.length,
    planTotalUv: plan.totalUv,
  };
}

