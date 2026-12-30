import {
  EMPTY_ART140_HOURS,
  evaluateCourseDifficultyAndComplexity,
  formatInstructorAsLic,
  getCurrentUnahPacLabel,
  getUnahPeriodRank,
  inferCourseType,
  isCourseInProgress,
  sanitizeDocId,
  type AccountStatementEntry,
  type Art140Areas,
  type CourseRecord,
  type CourseType,
  type DifficultyLevel,
  type EnrollmentMovementType,
  type EnrollmentPaymentStatus,
  type HistoricalCourseAttempt,
  type PensumCheckCourseCopy,
  type PensumCheckSnapshot,
  type StudyPlanPeriod,
  type TrayectoriaAvatarMode,
  type UserProfile,
  type VoaeActivityRecord,
} from '../types/academic';
import { filterCompletedVoaeActivities } from '../utils/voaeFilter';
import type { SampleCourseSeed, SamplePensum } from '../data/samplePensums';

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
  accountStatement: AccountStatementEntry[];
  pensumCheck?: PensumCheckSnapshot | null;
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
  /\b(?:ingresar|acceder|entrar|salir|cerrar|aceptar|enviar|cancelar|guardar|buscar|continuar|registrarse|recuperar|invitado|guest|perfil|inicio|men[uú]|ayuda|volver|actualizar|sincronizar|iniciar\s+sesi|cerrar\s+sesi|contrase[nñ]?a?|registro\s+unah|sistema\s+de\s+registro|campus\s+virtual|universidad\s+nacional|olvid[oó]|ver\s+perfil|p[aá]gina\s+principal|tablero|[aá]rea\s+personal|forma\s*0?3|historial\s+acad|art[ií]culo\s*140|voae|no\s+disponible|sin\s+nombre|no\s+encontrad[oa]|no\s+aplica|sin\s+datos|incorrect[oa]|inv[aá]lid[oa]|credencial(?:es)?|personal\s+unah|docente|catedr[aá]tico|moodle|login|logout|signin|signup|submit|asignatura|estad[ií]stica|sociolog[ií]a|psicolog[ií]a|espa[nñ]ol|ingl[eé]s|matem[aá]tica|filosof[ií]a|historia|pedagog[ií]a|introducci[oó]n|bienvenid|unidad\s+\d|tema\s+\d|curso\s+de|programa\s+de|objetivo|silabo)\b/i;

export function isPlaceholderStudentName(
  name?: string | null,
  email?: string | null
): boolean {
  const clean = String(name ?? '').trim();
  if (clean.length < 5 || clean.length > 120) return true;
  if (/^[a-záéíóúñü]/.test(clean) || /^(?:a|al|del?|el|la|los|las|en|por|para|con)\s+/i.test(clean)) {
    return true;
  }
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
        historicalFailedAttempts: Array.isArray(rawProfile.historicalFailedAttempts)
          ? rawProfile.historicalFailedAttempts
              .filter((att) => att && typeof att.code === 'string' && Number(att.uv) > 0)
              .map(
                (att): HistoricalCourseAttempt => ({
                  code: String(att.code).trim().toUpperCase().slice(0, 24),
                  name: String(att.name ?? '').trim().slice(0, 160),
                  uv: Math.min(12, Math.max(1, Math.round(Number(att.uv) || 4))),
                  grade: Math.min(64, Math.max(0, Math.round(Number(att.grade) || 0))),
                  period: String(att.period ?? 'Historial UNAH').trim().slice(0, 48),
                  observation:
                    att.observation === 'ABD' ||
                    att.observation === 'NSP' ||
                    att.observation === 'REP'
                      ? att.observation
                      : 'RPB',
                })
              )
          : [],
      }
    : defaults;

  const courses: CourseRecord[] = Array.isArray(raw?.courses)
    ? raw.courses.map((c) => {
        const diff: DifficultyLevel =
          c.difficulty === 'facil' || c.difficulty === 'dificil' ? c.difficulty : 'media';
        const name = String(c.name ?? '');
        const code = String(c.code ?? '').trim().toUpperCase();
        const uv = Math.min(12, Math.max(1, Math.round(Number(c.uv) || 4)));
        const blockOrder = Number(c.blockOrder ?? 1);
        const prerequisites = Array.isArray(c.prerequisites) ? c.prerequisites.map(String) : [];
        const courseType = inferCourseType(name, c.courseType);
        const rawScore = Math.min(10, Math.max(1, Math.round(Number(c.difficultyScore) || 5)));
        const rawReason = String(c.difficultyReason ?? '');
        const isGenericPlaceholder =
          rawScore === 5 &&
          (!rawReason ||
            /sincronizada\s+(?:desde\s+campus|mediante\s+c[oó]digo\s+qr)|matriculada\s+oficialmente\s+en\s+forma\s*03|importada\s+autom[aá]ticamente/i.test(
              rawReason
            ));
        const evaluated = isGenericPlaceholder
          ? evaluateCourseDifficultyAndComplexity({
              code,
              name,
              uv,
              blockOrder,
              prerequisites,
              courseType,
            })
          : null;

        const clampedGrade = Math.min(100, Math.max(0, Math.round(Number(c.grade) || 0)));
        const isAutoApproved = Boolean(c.approved) || clampedGrade >= 65;
        const normalizedPeriod = String(c.approvedPeriod ?? '').trim();

        return {
          id: String(c.id || sanitizeDocId(code || 'curso')),
          ownerId: uid,
          code,
          name,
          uv,
          courseType,
          difficulty: evaluated ? evaluated.difficulty : diff,
          difficultyScore: evaluated ? evaluated.difficultyScore : rawScore,
          difficultyReason: evaluated ? evaluated.difficultyReason : rawReason,
          prerequisites,
          blockOrder,
          approved: isAutoApproved,
          grade: clampedGrade,
          approvedPeriod: normalizedPeriod || (isAutoApproved ? 'Historial UNAH' : ''),
          campusSummary: (() => {
            const rawSum = String(c.campusSummary ?? '').trim();
            if (!rawSum) return '';
            if (/^Puntos acumulados Campus\s*\(\d+\/100 pts\):/i.test(rawSum)) {
              return clampedGrade > 0
                ? `Puntos acumulados en Campus Virtual: ${clampedGrade}/100 pts`
                : '';
            }
            return rawSum;
          })(),
          instructorName: formatInstructorAsLic(String(c.instructorName ?? '')),
        };
      })
    : [];

  const { courses: dedupedCourses, idRemap } = deduplicateCoursesWithRemap(courses);

  dedupedCourses.sort((a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code));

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
          courseIds: Array.isArray(p.courseIds)
            ? Array.from(
                new Set(p.courseIds.map((cid) => idRemap.get(String(cid)) || String(cid)))
              )
            : [],
          creationMode: p.creationMode === 'manual' ? ('manual' as const) : ('auto' as const),
          periodStartDate: typeof p.periodStartDate === 'string' ? p.periodStartDate.trim() : '',
          notes: typeof p.notes === 'string' ? p.notes.trim().slice(0, 220) : '',
        }))
        .sort((a, b) => a.orderIndex - b.orderIndex)
    : [];

  const voaeActivities: VoaeActivityRecord[] = Array.isArray(raw?.voaeActivities)
    ? filterCompletedVoaeActivities(
        raw.voaeActivities.map((a, idx) => ({
          id: String(a.id || sanitizeDocId(`${a.title}-${a.date}-${idx}`)),
          ownerId: uid,
          title: String(a.title ?? 'Actividad Artículo 140'),
          ambit: String(a.ambit ?? 'VOAE'),
          hours: Math.min(200, Math.max(0, Math.round(Number(a.hours) || 0))),
          status: String(a.status ?? ''),
          date: String(a.date ?? ''),
        }))
      )
    : [];

  const rawCheck = raw?.pensumCheck;
  const pensumCheck: PensumCheckSnapshot | null =
    rawCheck && Array.isArray(rawCheck.courses) && rawCheck.courses.length > 0
      ? {
          savedAt: String(rawCheck.savedAt || raw?.updatedAt || new Date().toISOString()),
          careerName: String(rawCheck.careerName || profile.careerName || 'Carrera UNAH').trim(),
          facultyName: String(rawCheck.facultyName || profile.facultyName || '').trim(),
          courses: deduplicatePensumCopyCourses(
            rawCheck.courses.map((cc) => {
              const cName = String(cc.name ?? '');
              const cCode = String(cc.code ?? '').trim().toUpperCase();
              const cUv = Math.min(12, Math.max(1, Math.round(Number(cc.uv) || 4)));
              const cBlock = Number(cc.blockOrder ?? 1);
              const cPrereqs = Array.isArray(cc.prerequisites) ? cc.prerequisites.map(String) : [];
              const cType = inferCourseType(cName, cc.courseType);
              const cDiff: DifficultyLevel =
                cc.difficulty === 'facil' || cc.difficulty === 'dificil' ? cc.difficulty : 'media';
              return {
                code: cCode,
                name: cName,
                uv: cUv,
                courseType: cType,
                difficulty: cDiff,
                difficultyScore: Math.min(10, Math.max(1, Math.round(Number(cc.difficultyScore) || 5))),
                difficultyReason: String(cc.difficultyReason ?? ''),
                prerequisites: cPrereqs,
                blockOrder: cBlock,
              };
            })
          ),
        }
      : null;

  const rawAccountStatement = Array.isArray(raw?.accountStatement) ? raw.accountStatement : [];
  const accountStatement: AccountStatementEntry[] = rawAccountStatement
    .filter((entry): entry is AccountStatementEntry => Boolean(entry && typeof entry === 'object'))
    .map((entry, idx) => {
      const mType: EnrollmentMovementType =
        entry.movementType === 'laboratorio' ||
        entry.movementType === 'reposicion' ||
        entry.movementType === 'reposicion_actividad' ||
        entry.movementType === 'actividad' ||
        entry.movementType === 'adicion_cancelacion' ||
        entry.movementType === 'abono' ||
        entry.movementType === 'otro'
          ? entry.movementType
          : 'matricula';
      const pStatus: EnrollmentPaymentStatus =
        entry.status === 'pendiente' || entry.status === 'exonerado' ? entry.status : 'pagado';
      const cleanCodes = Array.isArray(entry.courseCodes)
        ? Array.from(
            new Set(
              entry.courseCodes
                .map((code) => String(code ?? '').trim().toUpperCase().slice(0, 24))
                .filter(Boolean)
            )
          ).slice(0, 20)
        : [];
      const amountNum = Number(entry.amount);
      const safeAmount = Number.isFinite(amountNum)
        ? Math.min(500000, Math.max(0, Math.round(amountNum * 100) / 100))
        : 0;
      const safeCount = Math.min(
        30,
        Math.max(cleanCodes.length, Math.round(Number(entry.courseCount) || 0))
      );
      const safeUv = Math.min(120, Math.max(0, Math.round(Number(entry.totalUv) || 0)));
      const cleanDate = String(entry.date ?? '').trim().slice(0, 32);
      const cleanCreatedAt =
        String(entry.createdAt ?? '').trim().slice(0, 64) || new Date().toISOString();

      return {
        id: String(entry.id || sanitizeDocId(`EC-${entry.period || 'PAC'}-${idx}`)),
        ownerId: uid,
        period: String(entry.period ?? '').trim().slice(0, 48) || 'Período Actual',
        concept: String(entry.concept ?? '').trim().slice(0, 160) || 'Matrícula de clases',
        movementType: mType,
        amount: safeAmount,
        status: pStatus,
        courseCodes: cleanCodes,
        courseCount: safeCount,
        totalUv: safeUv,
        receiptNumber: String(entry.receiptNumber ?? '').trim().slice(0, 64),
        paymentBank: String(entry.paymentBank ?? '').trim().slice(0, 64),
        date: cleanDate,
        notes: String(entry.notes ?? '').trim().slice(0, 300),
        createdAt: cleanCreatedAt,
      };
    })
    .sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

  return {
    profile,
    courses: dedupedCourses,
    plans,
    voaeActivities,
    accountStatement,
    pensumCheck,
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
  const storageKey = getInternalStorageKey(uid);
  try {
    localStorage.setItem(storageKey, JSON.stringify(snapshot));
  } catch {
    try {
      const compactSnapshot: InternalWorkspaceSnapshot = {
        ...snapshot,
        profile: {
          ...snapshot.profile,
          carnetImageUrl: '',
        },
      };
      localStorage.setItem(storageKey, JSON.stringify(compactSnapshot));
    } catch {
      // Ignore storage quota errors if device storage is completely full
    }
  }
}

export async function fetchServerInternalWorkspace(
  authHeaders: Record<string, string>
): Promise<Partial<InternalWorkspaceSnapshot> | null> {
  try {
    const resp = await fetch('/api/internal/workspace', {
      method: 'GET',
      cache: 'no-store',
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
      cache: 'no-store',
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
        accountStatement: snapshot.accountStatement,
        pensumCheck: snapshot.pensumCheck ?? null,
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
  instructorName?: string;
}

export function mergeSyncCoursesIntoList(
  ownerId: string,
  existingCourses: CourseRecord[],
  approvedItems: SyncCourseMergeItem[],
  inProgressItems: SyncCourseMergeItem[],
  options: { replaceInProgress?: boolean } = {}
): CourseRecord[] {
  const byId = new Map<string, CourseRecord>();
  const idByKey = new Map<string, string>();
  const registerExistingKeys = (c: CourseRecord) => {
    idByKey.set(`ID:${c.id}`, c.id);
    for (const k of getCourseDedupKeys(c.code, c.name)) {
      if (!idByKey.has(k)) idByKey.set(k, c.id);
    }
  };
  for (const c of deduplicateCoursesList(existingCourses)) {
    const normalizedApproved = Boolean(c.approved) || c.grade >= 65;
    const normalizedRec: CourseRecord = {
      ...c,
      approved: normalizedApproved,
      approvedPeriod:
        (c.approvedPeriod || '').trim() || (normalizedApproved ? 'Historial UNAH' : ''),
    };
    byId.set(c.id, normalizedRec);
    registerExistingKeys(normalizedRec);
  }

  for (const item of approvedItems) {
    const matchLookupKeys = [
      ...(item.matchedExistingCode
        ? getCourseDedupKeys(item.matchedExistingCode, item.name)
        : []),
      ...getCourseDedupKeys(item.code, item.name),
    ];
    const existingId = matchLookupKeys
      .map((k) => idByKey.get(k))
      .find((v): v is string => Boolean(v));
    const id = existingId || sanitizeDocId(item.code);
    const existing = byId.get(id);
    const grade = Math.min(100, Math.max(65, Math.round(Number(item.grade) || 65)));
    const resolvedCode = existing?.code || item.code.trim().toUpperCase().slice(0, 24);
    const resolvedName = existing?.name || item.name.trim().slice(0, 160);
    const resolvedUv = existing?.uv || Math.min(12, Math.max(1, Math.round(Number(item.uv) || 4)));
    const resolvedType = existing?.courseType || inferCourseType(item.name, item.courseType);
    const evaluated =
      !existing && (item.difficultyScore === 5 || !item.difficultyReason)
        ? evaluateCourseDifficultyAndComplexity({
            code: resolvedCode,
            name: resolvedName,
            uv: resolvedUv,
            blockOrder: 1,
            prerequisites: [],
            courseType: resolvedType,
          })
        : null;

    const nextRec: CourseRecord = {
      id,
      ownerId,
      code: resolvedCode,
      name: resolvedName,
      uv: resolvedUv,
      courseType: resolvedType,
      difficulty: existing?.difficulty || evaluated?.difficulty || item.difficulty || 'media',
      difficultyScore:
        existing?.difficultyScore || evaluated?.difficultyScore || item.difficultyScore || 5,
      difficultyReason:
        existing?.difficultyReason || evaluated?.difficultyReason || item.difficultyReason || '',
      prerequisites: existing?.prerequisites || [],
      blockOrder: existing?.blockOrder ?? 1,
      approved: true,
      grade,
      approvedPeriod: item.period || existing?.approvedPeriod || 'Historial UNAH',
      campusSummary: existing?.campusSummary || '',
      instructorName: formatInstructorAsLic(
        (item.instructorName || '').trim() || existing?.instructorName?.trim() || ''
      ),
    };
    byId.set(id, nextRec);
    registerExistingKeys(nextRec);
  }

  // When a new period's enrolled classes arrive (or an authoritative portal sync runs),
  // automatically clear previous-period unapproved in-progress classes back to pending
  // so "Clases en Curso" reflects only the newly enrolled courses of the active period.
  if (inProgressItems.length > 0) {
    let incomingMaxPeriodRank: number | null = null;
    const incomingKeySet = new Set<string>();
    for (const item of inProgressItems) {
      const rank = getUnahPeriodRank(item.period);
      if (rank !== null && (incomingMaxPeriodRank === null || rank > incomingMaxPeriodRank)) {
        incomingMaxPeriodRank = rank;
      }
      if (item.matchedExistingCode) {
        for (const k of getCourseDedupKeys(item.matchedExistingCode, item.name)) {
          incomingKeySet.add(k);
        }
      }
      for (const k of getCourseDedupKeys(item.code, item.name)) {
        incomingKeySet.add(k);
      }
    }

    for (const [id, rec] of byId.entries()) {
      if (rec.approved || !isCourseInProgress(rec)) continue;
      const recKeys = getCourseDedupKeys(rec.code, rec.name);
      const stillEnrolled = recKeys.some((k) => incomingKeySet.has(k));
      if (stillEnrolled) continue;

      const existingRank = getUnahPeriodRank(rec.approvedPeriod);
      const isOlderPeriod =
        incomingMaxPeriodRank !== null &&
        (existingRank === null || existingRank < incomingMaxPeriodRank);

      if (options.replaceInProgress || isOlderPeriod) {
        byId.set(id, {
          ...rec,
          approved: false,
          grade: 0,
          approvedPeriod: '',
          campusSummary: '',
        });
      }
    }
  }

  for (const item of inProgressItems) {
    const matchLookupKeys = [
      ...(item.matchedExistingCode
        ? getCourseDedupKeys(item.matchedExistingCode, item.name)
        : []),
      ...getCourseDedupKeys(item.code, item.name),
    ];
    const existingId = matchLookupKeys
      .map((k) => idByKey.get(k))
      .find((v): v is string => Boolean(v));
    const id = existingId || sanitizeDocId(item.code);
    const existing = byId.get(id);

    if (existing?.approved) {
      continue;
    }

    const incomingGrade = Math.min(100, Math.max(0, Math.round(Number(item.grade) || 0)));
    const preservedGrade =
      incomingGrade > 0 ? incomingGrade : existing && existing.grade > 0 ? existing.grade : 0;
    const isAutoApproved = preservedGrade >= 65;
    const preservedSummary =
      incomingGrade > 0 && item.campusSummary
        ? item.campusSummary
        : existing?.campusSummary || item.campusSummary || '';
    const preservedInstructor = formatInstructorAsLic(
      (item.instructorName || '').trim() || (existing?.instructorName || '').trim() || ''
    );
    const resolvedCode = existing?.code || item.code.trim().toUpperCase().slice(0, 24);
    const resolvedName = existing?.name || item.name.trim().slice(0, 160);
    const resolvedUv = existing?.uv || Math.min(12, Math.max(1, Math.round(Number(item.uv) || 4)));
    const resolvedType = existing?.courseType || inferCourseType(item.name, item.courseType);
    const evaluated =
      !existing && (item.difficultyScore === 5 || !item.difficultyReason)
        ? evaluateCourseDifficultyAndComplexity({
            code: resolvedCode,
            name: resolvedName,
            uv: resolvedUv,
            blockOrder: 1,
            prerequisites: [],
            courseType: resolvedType,
          })
        : null;

    const nextRec: CourseRecord = {
      id,
      ownerId,
      code: resolvedCode,
      name: resolvedName,
      uv: resolvedUv,
      courseType: resolvedType,
      difficulty: existing?.difficulty || evaluated?.difficulty || item.difficulty || 'media',
      difficultyScore:
        existing?.difficultyScore || evaluated?.difficultyScore || item.difficultyScore || 5,
      difficultyReason:
        existing?.difficultyReason || evaluated?.difficultyReason || item.difficultyReason || '',
      prerequisites: existing?.prerequisites || [],
      blockOrder: existing?.blockOrder ?? 1,
      approved: isAutoApproved,
      grade: preservedGrade,
      approvedPeriod: item.period || existing?.approvedPeriod || getCurrentUnahPacLabel(),
      campusSummary: preservedSummary,
      instructorName: preservedInstructor,
    };
    byId.set(id, nextRec);
    registerExistingKeys(nextRec);
  }

  return deduplicateCoursesList(Array.from(byId.values()));
}

export function mergeFacultyPlanIntoCourses(
  ownerId: string,
  existingCourses: CourseRecord[],
  plan: SamplePensum,
  options: { replaceNonSynced?: boolean } = {}
): { courses: CourseRecord[]; addedCount: number; enrichedCount: number } {
  const byId = new Map<string, CourseRecord>();
  const idByKey = new Map<string, string>();
  const registerPlanExisting = (c: CourseRecord) => {
    idByKey.set(`ID:${c.id}`, c.id);
    for (const k of getCourseDedupKeys(c.code, c.name)) {
      if (!idByKey.has(k)) idByKey.set(k, c.id);
    }
  };

  for (const c of deduplicateCoursesList(existingCourses)) {
    const isSyncedOrTaken =
      c.approved ||
      c.grade > 0 ||
      Boolean(c.approvedPeriod && c.approvedPeriod.trim().length > 0) ||
      Boolean(c.campusSummary && c.campusSummary.trim().length > 0);
    if (options.replaceNonSynced && !isSyncedOrTaken) {
      continue;
    }
    byId.set(c.id, { ...c });
    registerPlanExisting(c);
  }

  let addedCount = 0;
  let enrichedCount = 0;

  for (const seed of deduplicateSeedCourses(plan.courses)) {
    const keys = getCourseDedupKeys(seed.code, seed.name);
    const existingId = keys.map((k) => idByKey.get(k)).find((v): v is string => Boolean(v));
    const id = existingId || sanitizeDocId(seed.code);
    const existing = byId.get(id);

    if (existing) {
      const updatedRec: CourseRecord = {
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
      };
      byId.set(id, updatedRec);
      registerPlanExisting(updatedRec);
      enrichedCount += 1;
    } else {
      const addedRec: CourseRecord = {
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
      };
      byId.set(id, addedRec);
      registerPlanExisting(addedRec);
      addedCount += 1;
    }
  }

  return {
    courses: deduplicateCoursesList(Array.from(byId.values())),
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
  const dedupedExisting = deduplicateCoursesList(existingCourses);
  if (!plan) {
    return {
      effectiveCourses: dedupedExisting,
      missingSeeds: [],
      missingCount: 0,
      planCourseCount: dedupedExisting.length,
      planTotalUv: dedupedExisting.reduce((sum, c) => sum + c.uv, 0),
    };
  }

  const byCanonicalKey = new Map<string, CourseRecord>();
  const registerKeys = (c: CourseRecord) => {
    for (const k of getCourseDedupKeys(c.code, c.name)) {
      if (!byCanonicalKey.has(k)) byCanonicalKey.set(k, c);
    }
  };
  dedupedExisting.forEach(registerKeys);

  const missingSeeds: SamplePensum['courses'] = [];
  const addedCourses: CourseRecord[] = [];

  for (const seed of deduplicateSeedCourses(plan.courses)) {
    const keys = getCourseDedupKeys(seed.code, seed.name);
    const exists = keys.some((k) => byCanonicalKey.has(k));
    if (!exists) {
      missingSeeds.push(seed);
      const record: CourseRecord = {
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
      };
      addedCourses.push(record);
      registerKeys(record);
    }
  }

  const effectiveCourses = deduplicateCoursesList([...dedupedExisting, ...addedCourses]);

  return {
    effectiveCourses,
    missingSeeds,
    missingCount: missingSeeds.length,
    planCourseCount: deduplicateSeedCourses(plan.courses).length,
    planTotalUv: plan.totalUv,
  };
}

const CANONICAL_EQUIVALENT_MAP: Record<string, string> = {
  EG011: 'EQ:ESPANOL_GEN',
  EG101: 'EQ:ESPANOL_GEN',
  ES101: 'EQ:ESPANOL_GEN',
  FF101: 'EQ:FILOSOFIA_GEN',
  FI101: 'EQ:FILOSOFIA_GEN',
  FL101: 'EQ:FILOSOFIA_GEN',
  SC101: 'EQ:SOCIOLOGIA_GEN',
  CS101: 'EQ:SOCIOLOGIA_GEN',
  SO101: 'EQ:SOCIOLOGIA_GEN',
  HH101: 'EQ:HISTORIA_HON',
  HI101: 'EQ:HISTORIA_HON',
  ELLE1: 'EQ:LENGUAS_EXTRANJERAS',
  ELLE: 'EQ:LENGUAS_EXTRANJERAS',
  IN101: 'EQ:LENGUAS_EXTRANJERAS',
  LE101: 'EQ:LENGUAS_EXTRANJERAS',
};

export function normalizeCodeForDedup(raw?: string): string {
  const withoutSection = String(raw ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\bsec(?:ci[oó]n)?\s*[:#-]?\s*[a-z0-9-]+\b/gi, ' ')
    .trim()
    .replace(/^([A-Z]{1,5}\s*-?\s*\d{2,4}[A-Z]?)[-_/\s]+(?:0\d{2,3}|\d{4}|[A-Z]\d?)$/i, '$1');
  const cleaned = withoutSection
    .replace(/[^A-Z0-9]/gi, '')
    .toUpperCase();
  return cleaned.replace(/^([A-Z]+)0+(\d{3,})$/, '$1$2');
}

export function normalizeTitleForDedup(raw?: string): string {
  let s = String(raw ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const numMap: Record<string, string> = {
    '1': 'i',
    '2': 'ii',
    '3': 'iii',
    '4': 'iv',
    '5': 'v',
    '6': 'vi',
    '7': 'vii',
    '8': 'viii',
    '9': 'ix',
    '10': 'x',
  };
  s = s.replace(/\b(10|[1-9])\b/g, (_, d) => numMap[d] || d);
  s = s
    .replace(/\bmatematicas\b/g, 'matematica')
    .replace(/\bestadisticas\b/g, 'estadistica')
    .replace(/\blab\b/g, 'laboratorio')
    .replace(/\bing\b/g, 'ingenieria')
    .replace(/\badmon\b/g, 'administracion')
    .replace(/\bintro\b/g, 'introduccion');
  s = s.replace(/^idioma\s+/, '');
  s = s.replace(/\s+general(?:\s+(i|ii|iii))?$/, (_, r) => (r ? ` ${r}` : ''));
  s = s.replace(/\s+/g, ' ').trim();
  if (
    /^(?:electiva\s+(?:en\s+|de\s+|campo\s+de\s+las?\s+)?)?lenguas?\s+extran[gj]eras?(?:\s+(?:i|1))?$/.test(s) ||
    /^(?:ingles|english)(?:\s+(?:general|i|1))?$/.test(s)
  ) {
    return 'lenguas extranjeras ingles i';
  }
  return s;
}

export function getCourseDedupKeys(code?: string, name?: string): string[] {
  const keys: string[] = [];
  const normCode = normalizeCodeForDedup(code);
  if (normCode) {
    keys.push(`CODE:${normCode}`);
    const eqKey = CANONICAL_EQUIVALENT_MAP[normCode];
    if (eqKey) keys.push(eqKey);
  }
  const normTitle = normalizeTitleForDedup(name);
  if (
    normTitle.length >= 5 &&
    !/^(?:electiva|optativa)(?:\s+(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|\d+|[a-z]))?$/i.test(
      normTitle
    )
  ) {
    keys.push(`TITLE:${normTitle}`);
  }
  return keys;
}

function getCoursePriorityScore(c: CourseRecord): number {
  const statusBase = c.approved
    ? 10000
    : c.grade > 0 || (c.approvedPeriod || '').trim().length > 0 || (c.campusSummary || '').trim().length > 0
      ? 5000
      : 0;
  const gradeScore = Math.min(100, Math.max(0, Number(c.grade) || 0)) * 20;
  const metaScore =
    ((c.prerequisites?.length || 0) > 0 ? 40 : 0) +
    ((c.instructorName || '').trim().length > 0 ? 30 : 0) +
    ((c.difficultyReason || '').trim().length > 10 ? 20 : 0) +
    (c.blockOrder > 0 ? 10 : 0);
  return statusBase + gradeScore + metaScore;
}

function mergeDuplicateCoursePair(existing: CourseRecord, incoming: CourseRecord): CourseRecord {
  const incomingWins = getCoursePriorityScore(incoming) > getCoursePriorityScore(existing);
  const primary = incomingWins ? incoming : existing;
  const secondary = incomingWins ? existing : incoming;

  const primaryType = primary.courseType || inferCourseType(primary.name);
  const secondaryType = secondary.courseType || inferCourseType(secondary.name);
  const resolvedCourseType =
    primaryType !== 'asignatura' ? primaryType : secondaryType;

  const primaryIsPlaceholderDiff =
    primary.difficultyScore === 5 &&
    (!primary.difficultyReason ||
      /sincronizada|matriculada\s+oficialmente|importada\s+autom/i.test(primary.difficultyReason));

  const useSecondaryDifficulty =
    primaryIsPlaceholderDiff && Boolean(secondary.difficultyReason);

  const mergedDifficulty = useSecondaryDifficulty
    ? secondary.difficulty
    : primary.difficulty;
  const mergedDifficultyScore = useSecondaryDifficulty
    ? secondary.difficultyScore
    : primary.difficultyScore;
  const mergedDifficultyReason = useSecondaryDifficulty
    ? secondary.difficultyReason
    : primary.difficultyReason || secondary.difficultyReason;

  const mergedInstructor = formatInstructorAsLic(
    (primary.instructorName || '').trim() || (secondary.instructorName || '').trim()
  );

  return {
    ...primary,
    code: primary.code || secondary.code,
    name:
      (primary.name || '').trim().length >= (secondary.name || '').trim().length
        ? primary.name
        : secondary.name,
    uv: primary.uv || secondary.uv || 4,
    courseType: resolvedCourseType,
    difficulty: mergedDifficulty,
    difficultyScore: mergedDifficultyScore,
    difficultyReason: mergedDifficultyReason,
    prerequisites:
      primary.prerequisites && primary.prerequisites.length > 0
        ? primary.prerequisites
        : secondary.prerequisites || [],
    blockOrder:
      primary.blockOrder > 1
        ? primary.blockOrder
        : secondary.blockOrder > 1
          ? secondary.blockOrder
          : primary.blockOrder || secondary.blockOrder || 1,
    approved: Boolean(primary.approved || secondary.approved),
    grade: Math.max(Number(primary.grade) || 0, Number(secondary.grade) || 0),
    approvedPeriod: (primary.approvedPeriod || '').trim() || (secondary.approvedPeriod || '').trim(),
    campusSummary: (primary.campusSummary || '').trim() || (secondary.campusSummary || '').trim(),
    instructorName: mergedInstructor,
  };
}

export function deduplicateCoursesWithRemap(courses: CourseRecord[]): {
  courses: CourseRecord[];
  idRemap: Map<string, string>;
} {
  const deduped: CourseRecord[] = [];
  const keyToIdx = new Map<string, number>();
  const idRemap = new Map<string, string>();

  const remapIdTarget = (fromId: string, toId: string) => {
    idRemap.set(fromId, toId);
    for (const [k, v] of idRemap.entries()) {
      if (v === fromId) idRemap.set(k, toId);
    }
  };

  for (const item of courses) {
    const keys = [
      `ID:${item.id}`,
      ...getCourseDedupKeys(item.code, item.name),
    ];
    let matchedIdx: number | undefined;
    for (const k of keys) {
      const idx = keyToIdx.get(k);
      if (idx !== undefined) {
        matchedIdx = idx;
        break;
      }
    }

    if (matchedIdx !== undefined) {
      const current = deduped[matchedIdx];
      const merged = mergeDuplicateCoursePair(current, item);
      deduped[matchedIdx] = merged;
      remapIdTarget(item.id, merged.id);
      if (current.id !== merged.id) {
        remapIdTarget(current.id, merged.id);
      }
      const allKeys = [
        `ID:${merged.id}`,
        `ID:${current.id}`,
        ...keys,
        ...getCourseDedupKeys(merged.code, merged.name),
      ];
      for (const k of allKeys) {
        keyToIdx.set(k, matchedIdx);
      }
      continue;
    }

    const nextIdx = deduped.length;
    deduped.push(item);
    idRemap.set(item.id, item.id);
    for (const k of keys) {
      if (!keyToIdx.has(k)) keyToIdx.set(k, nextIdx);
    }
  }

  return { courses: deduped, idRemap };
}

export function deduplicateCoursesList(courses: CourseRecord[]): CourseRecord[] {
  return deduplicateCoursesWithRemap(courses).courses.sort(
    (a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code)
  );
}

export function deduplicatePensumCopyCourses(
  courses: PensumCheckCourseCopy[]
): PensumCheckCourseCopy[] {
  const result: PensumCheckCourseCopy[] = [];
  const keyToIdx = new Map<string, number>();

  for (const item of courses) {
    const keys = getCourseDedupKeys(item.code, item.name);
    let matchedIdx: number | undefined;
    for (const k of keys) {
      const idx = keyToIdx.get(k);
      if (idx !== undefined) {
        matchedIdx = idx;
        break;
      }
    }

    if (matchedIdx !== undefined) {
      const existing = result[matchedIdx];
      result[matchedIdx] = {
        ...existing,
        uv: existing.uv || item.uv || 4,
        courseType:
          existing.courseType && existing.courseType !== 'asignatura'
            ? existing.courseType
            : item.courseType || existing.courseType,
        prerequisites:
          existing.prerequisites && existing.prerequisites.length > 0
            ? existing.prerequisites
            : item.prerequisites || [],
        difficultyReason: existing.difficultyReason || item.difficultyReason,
        blockOrder:
          existing.blockOrder > 0 ? existing.blockOrder : item.blockOrder || existing.blockOrder,
      };
      for (const k of keys) {
        if (!keyToIdx.has(k)) keyToIdx.set(k, matchedIdx);
      }
      continue;
    }

    const nextIdx = result.length;
    result.push(item);
    for (const k of keys) {
      if (!keyToIdx.has(k)) keyToIdx.set(k, nextIdx);
    }
  }

  return result;
}

export function deduplicateSeedCourses(seeds: SampleCourseSeed[]): SampleCourseSeed[] {
  const result: SampleCourseSeed[] = [];
  const keyToIdx = new Map<string, number>();

  for (const seed of seeds) {
    const keys = getCourseDedupKeys(seed.code, seed.name);
    let matchedIdx: number | undefined;
    for (const k of keys) {
      const idx = keyToIdx.get(k);
      if (idx !== undefined) {
        matchedIdx = idx;
        break;
      }
    }

    if (matchedIdx !== undefined) {
      const existing = result[matchedIdx];
      result[matchedIdx] = {
        ...existing,
        uv: existing.uv || seed.uv || 4,
        courseType:
          existing.courseType && existing.courseType !== 'asignatura'
            ? existing.courseType
            : seed.courseType || existing.courseType,
        prerequisites:
          existing.prerequisites && existing.prerequisites.length > 0
            ? existing.prerequisites
            : seed.prerequisites || [],
        difficultyReason: existing.difficultyReason || seed.difficultyReason,
        blockOrder:
          existing.blockOrder > 0 ? existing.blockOrder : seed.blockOrder || existing.blockOrder,
      };
      for (const k of keys) {
        if (!keyToIdx.has(k)) keyToIdx.set(k, matchedIdx);
      }
      continue;
    }

    const nextIdx = result.length;
    result.push(seed);
    for (const k of keys) {
      if (!keyToIdx.has(k)) keyToIdx.set(k, nextIdx);
    }
  }

  return result;
}


