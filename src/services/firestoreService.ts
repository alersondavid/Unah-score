import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  sanitizeDocId,
  type CourseRecord,
  type DifficultyLevel,
  type StudyPlanPeriod,
  type UserProfile,
} from '../types/academic';

function sanitizeFacultyImageUrl(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (
    value.length <= 70000 &&
    (/^https:\/\/.+/i.test(value) ||
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(value))
  ) {
    return value;
  }
  return '';
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  defaultCareer = 'Ingeniería en Sistemas'
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap.exists()) {
    const data = snap.data();
    return {
      uid: String(data.uid ?? uid),
      displayName: String(data.displayName ?? displayName),
      careerName: String(data.careerName ?? defaultCareer),
      facultyName: String(data.facultyName ?? ''),
      facultyImageUrl: String(data.facultyImageUrl ?? ''),
      qrProfileUrl: String(data.qrProfileUrl ?? ''),
    };
  }

  const safeName = (displayName || 'Estudiante UNAH').trim().slice(0, 120) || 'Estudiante UNAH';
  const safeCareer = defaultCareer.trim().slice(0, 160);

  try {
    await setDoc(ref, {
      uid,
      displayName: safeName,
      careerName: safeCareer,
      facultyName: '',
      facultyImageUrl: '',
      qrProfileUrl: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    uid,
    displayName: safeName,
    careerName: safeCareer,
    facultyName: '',
    facultyImageUrl: '',
    qrProfileUrl: '',
  };
}

export async function updateUserCareer(
  uid: string,
  displayName: string,
  careerName: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: (displayName || 'Estudiante UNAH').trim().slice(0, 120),
      careerName: careerName.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserFacultyProfile(
  uid: string,
  displayName: string,
  input: {
    careerName: string;
    facultyName: string;
    facultyImageUrl: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const safeImage = sanitizeFacultyImageUrl(input.facultyImageUrl);
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: (displayName || 'Estudiante UNAH').trim().slice(0, 120),
      careerName: input.careerName.trim().slice(0, 160),
      facultyName: input.facultyName.trim().slice(0, 120),
      facultyImageUrl: safeImage,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserQrProfile(
  uid: string,
  qrProfileUrl: string
): Promise<void> {
  const path = `users/${uid}`;
  const cleaned = qrProfileUrl.trim().slice(0, 2048);
  if (cleaned !== '' && !/^https?:\/\/.+/i.test(cleaned)) {
    throw new Error('La dirección del código QR debe comenzar con https:// o http://.');
  }
  try {
    await updateDoc(doc(db, 'users', uid), {
      qrProfileUrl: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        uid: String(d.uid ?? uid),
        displayName: String(d.displayName ?? 'Estudiante UNAH'),
        careerName: String(d.careerName ?? ''),
        facultyName: String(d.facultyName ?? ''),
        facultyImageUrl: String(d.facultyImageUrl ?? ''),
        qrProfileUrl: String(d.qrProfileUrl ?? ''),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToCourses(
  uid: string,
  onData: (courses: CourseRecord[]) => void
): Unsubscribe {
  const path = `users/${uid}/courses`;
  const q = query(
    collection(db, 'users', uid, 'courses'),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CourseRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const diff = d.difficulty === 'facil' || d.difficulty === 'dificil' ? d.difficulty : 'media';
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId ?? uid),
          code: String(d.code ?? ''),
          name: String(d.name ?? ''),
          uv: Number(d.uv ?? 4),
          difficulty: diff,
          difficultyScore: Number(d.difficultyScore ?? 5),
          difficultyReason: String(d.difficultyReason ?? ''),
          prerequisites: Array.isArray(d.prerequisites) ? d.prerequisites.map(String) : [],
          blockOrder: Number(d.blockOrder ?? 1),
          approved: Boolean(d.approved),
          grade: Number(d.grade ?? 0),
          approvedPeriod: String(d.approvedPeriod ?? ''),
        };
      });
      list.sort((a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToPlans(
  uid: string,
  onData: (plans: StudyPlanPeriod[]) => void
): Unsubscribe {
  const path = `users/${uid}/plans`;
  const q = query(
    collection(db, 'users', uid, 'plans'),
    where('ownerId', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: StudyPlanPeriod[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId ?? uid),
          label: String(d.label ?? ''),
          orderIndex: Number(d.orderIndex ?? 0),
          targetTotal: Number(d.targetTotal ?? 4),
          targetEasy: Number(d.targetEasy ?? 2),
          targetMedium: Number(d.targetMedium ?? 1),
          targetHard: Number(d.targetHard ?? 1),
          courseIds: Array.isArray(d.courseIds) ? d.courseIds.map(String) : [],
        };
      });
      list.sort((a, b) => a.orderIndex - b.orderIndex);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function buildSanitizedCoursePayload(
  uid: string,
  input: {
    code: string;
    name: string;
    uv: number;
    difficulty: DifficultyLevel;
    difficultyScore: number;
    difficultyReason: string;
    prerequisites: string[];
    blockOrder: number;
    approved: boolean;
    grade: number;
    approvedPeriod: string;
  }
) {
  const safeApproved = Boolean(input.approved);
  const rawNumGrade = Math.round(Number(input.grade) || 0);
  const clampedGrade = safeApproved
    ? Math.min(100, Math.max(65, rawNumGrade || 65))
    : Math.min(100, Math.max(0, rawNumGrade));
  const safePeriod =
    safeApproved || clampedGrade > 0 || input.approvedPeriod.trim().length > 0
      ? input.approvedPeriod.trim().slice(0, 48)
      : '';

  return {
    ownerId: uid,
    code: input.code.trim().toUpperCase().slice(0, 24),
    name: input.name.trim().slice(0, 160),
    uv: Math.min(12, Math.max(1, Math.round(Number(input.uv) || 4))),
    difficulty: input.difficulty,
    difficultyScore: Math.min(10, Math.max(1, Math.round(Number(input.difficultyScore) || 5))),
    difficultyReason: input.difficultyReason.trim().slice(0, 280),
    prerequisites: input.prerequisites
      .map((p) => p.trim().toUpperCase().slice(0, 24))
      .filter((p) => p.length >= 2)
      .slice(0, 10),
    blockOrder: Math.min(20, Math.max(0, Math.round(Number(input.blockOrder) || 1))),
    approved: safeApproved,
    grade: clampedGrade,
    approvedPeriod: safePeriod,
  };
}

export async function upsertCourse(
  uid: string,
  courseId: string | null,
  input: {
    code: string;
    name: string;
    uv: number;
    difficulty: DifficultyLevel;
    difficultyScore: number;
    difficultyReason: string;
    prerequisites: string[];
    blockOrder: number;
    approved: boolean;
    grade: number;
    approvedPeriod: string;
  }
): Promise<string> {
  const id = courseId ? sanitizeDocId(courseId) : sanitizeDocId(input.code);
  const path = `users/${uid}/courses/${id}`;
  const ref = doc(db, 'users', uid, 'courses', id);
  const payload = buildSanitizedCoursePayload(uid, input);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordCourseGrade(
  uid: string,
  courseId: string,
  approved: boolean,
  grade: number,
  approvedPeriod: string
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  const rawNumGrade = Math.round(Number(grade) || 0);
  const safeGrade = approved
    ? Math.min(100, Math.max(65, rawNumGrade || 65))
    : Math.min(100, Math.max(0, rawNumGrade));
  const safePeriod =
    approved || safeGrade > 0 || approvedPeriod.trim().length > 0
      ? approvedPeriod.trim().slice(0, 48)
      : '';
  try {
    await updateDoc(doc(db, 'users', uid, 'courses', courseId), {
      approved,
      grade: safeGrade,
      approvedPeriod: safePeriod,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCourseDifficulty(
  uid: string,
  courseId: string,
  course: CourseRecord,
  difficulty: DifficultyLevel
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  const defaultScore = difficulty === 'facil' ? 2 : difficulty === 'dificil' ? 8 : 5;
  try {
    await updateDoc(doc(db, 'users', uid, 'courses', courseId), {
      code: course.code.slice(0, 24),
      name: course.name.slice(0, 160),
      uv: course.uv,
      difficulty,
      difficultyScore: defaultScore,
      difficultyReason: course.difficultyReason.slice(0, 280),
      prerequisites: course.prerequisites.slice(0, 10),
      blockOrder: course.blockOrder,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCourse(uid: string, courseId: string): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'courses', courseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importPensumCourses(
  uid: string,
  existingCourses: CourseRecord[],
  newCourses: Array<{
    code: string;
    name: string;
    uv: number;
    difficulty: DifficultyLevel;
    difficultyScore: number;
    difficultyReason: string;
    prerequisites: string[];
    blockOrder: number;
  }>,
  replaceExisting: boolean,
  existingPlans: StudyPlanPeriod[]
): Promise<void> {
  const basePath = `users/${uid}/courses`;
  try {
    const existingById = new Map(existingCourses.map((c) => [c.id, c]));

    // Delete replaced courses and stale plans if replacing entire pensum
    if (replaceExisting) {
      const toDelete = [
        ...existingCourses.map((c) => doc(db, 'users', uid, 'courses', c.id)),
        ...existingPlans.map((p) => doc(db, 'users', uid, 'plans', p.id)),
      ];
      for (let i = 0; i < toDelete.length; i += 350) {
        const batch = writeBatch(db);
        toDelete.slice(i, i + 350).forEach((d) => batch.delete(d));
        await batch.commit();
      }
    }

    for (let i = 0; i < newCourses.length; i += 350) {
      const batch = writeBatch(db);
      const chunk = newCourses.slice(i, i + 350);

      for (const item of chunk) {
        const id = sanitizeDocId(item.code);
        const existing = !replaceExisting ? existingById.get(id) : undefined;
        const ref = doc(db, 'users', uid, 'courses', id);

        const payload = buildSanitizedCoursePayload(uid, {
          ...item,
          approved: existing ? existing.approved : false,
          grade: existing ? existing.grade : 0,
          approvedPeriod: existing ? existing.approvedPeriod : '',
        });

        if (existing) {
          batch.update(ref, {
            code: payload.code,
            name: payload.name,
            uv: payload.uv,
            difficulty: payload.difficulty,
            difficultyScore: payload.difficultyScore,
            difficultyReason: payload.difficultyReason,
            prerequisites: payload.prerequisites,
            blockOrder: payload.blockOrder,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function saveGeneratedStudyPlan(
  uid: string,
  existingPlans: StudyPlanPeriod[],
  newPeriods: Array<{
    id: string;
    label: string;
    orderIndex: number;
    targetTotal: number;
    targetEasy: number;
    targetMedium: number;
    targetHard: number;
    courseIds: string[];
  }>
): Promise<void> {
  const basePath = `users/${uid}/plans`;
  try {
    if (existingPlans.length > 0) {
      for (let i = 0; i < existingPlans.length; i += 350) {
        const batch = writeBatch(db);
        existingPlans.slice(i, i + 350).forEach((p) => {
          batch.delete(doc(db, 'users', uid, 'plans', p.id));
        });
        await batch.commit();
      }
    }

    for (let i = 0; i < newPeriods.length; i += 350) {
      const batch = writeBatch(db);
      newPeriods.slice(i, i + 350).forEach((period) => {
        const id = sanitizeDocId(period.id);
        batch.set(doc(db, 'users', uid, 'plans', id), {
          ownerId: uid,
          label: period.label.trim().slice(0, 64),
          orderIndex: Math.min(50, Math.max(0, Math.round(period.orderIndex))),
          targetTotal: Math.min(10, Math.max(1, Math.round(period.targetTotal))),
          targetEasy: Math.min(10, Math.max(0, Math.round(period.targetEasy))),
          targetMedium: Math.min(10, Math.max(0, Math.round(period.targetMedium))),
          targetHard: Math.min(10, Math.max(0, Math.round(period.targetHard))),
          courseIds: period.courseIds.slice(0, 10),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function createSingleStudyPeriod(
  uid: string,
  period: {
    id: string;
    label: string;
    orderIndex: number;
    targetTotal: number;
    targetEasy: number;
    targetMedium: number;
    targetHard: number;
    courseIds: string[];
  }
): Promise<void> {
  const id = sanitizeDocId(period.id);
  const path = `users/${uid}/plans/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'plans', id), {
      ownerId: uid,
      label: period.label.trim().slice(0, 64),
      orderIndex: Math.min(50, Math.max(0, Math.round(period.orderIndex))),
      targetTotal: Math.min(10, Math.max(1, Math.round(period.targetTotal))),
      targetEasy: Math.min(10, Math.max(0, Math.round(period.targetEasy))),
      targetMedium: Math.min(10, Math.max(0, Math.round(period.targetMedium))),
      targetHard: Math.min(10, Math.max(0, Math.round(period.targetHard))),
      courseIds: period.courseIds.slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyPeriod(
  uid: string,
  period: StudyPlanPeriod
): Promise<void> {
  const path = `users/${uid}/plans/${period.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'plans', period.id), {
      label: period.label.trim().slice(0, 64),
      orderIndex: Math.min(50, Math.max(0, Math.round(period.orderIndex))),
      targetTotal: Math.min(10, Math.max(1, Math.round(period.targetTotal))),
      targetEasy: Math.min(10, Math.max(0, Math.round(period.targetEasy))),
      targetMedium: Math.min(10, Math.max(0, Math.round(period.targetMedium))),
      targetHard: Math.min(10, Math.max(0, Math.round(period.targetHard))),
      courseIds: period.courseIds.slice(0, 10),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyPeriod(uid: string, planId: string): Promise<void> {
  const path = `users/${uid}/plans/${planId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'plans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizeCodeKey(code: string): string {
  return code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

export interface ImportGradesSummary {
  updatedCount: number;
  createdCount: number;
  totalSaved: number;
  totalUvSaved: number;
}

export async function importCampusGrades(
  uid: string,
  existingCourses: CourseRecord[],
  items: Array<{
    code: string;
    name: string;
    grade: number;
    uv: number;
    period?: string;
    difficulty: DifficultyLevel;
    difficultyScore: number;
    difficultyReason: string;
    matchedExistingCode: string;
  }>,
  fallbackPeriodLabel: string
): Promise<ImportGradesSummary> {
  const basePath = `users/${uid}/courses`;
  const byCode = new Map(existingCourses.map((c) => [c.code.toUpperCase(), c]));
  const byNormCode = new Map(existingCourses.map((c) => [normalizeCodeKey(c.code), c]));
  const byId = new Map(existingCourses.map((c) => [c.id, c]));
  const fallbackPeriod = (fallbackPeriodLabel || '2026 - III PAC').trim().slice(0, 48);

  const validApproved = items.filter((item) => item.grade >= 65 && item.grade <= 100);
  if (validApproved.length === 0) {
    return { updatedCount: 0, createdCount: 0, totalSaved: 0, totalUvSaved: 0 };
  }

  // Deduplicate retaken/repeated courses by target Firestore document ID, keeping highest grade
  const deduped = new Map<
    string,
    {
      targetId: string;
      matched: CourseRecord | undefined;
      item: (typeof validApproved)[number];
      safeGrade: number;
      safeUv: number;
      safePeriod: string;
    }
  >();

  for (const item of validApproved) {
    const matched =
      (item.matchedExistingCode &&
        (byCode.get(item.matchedExistingCode.toUpperCase()) ||
          byNormCode.get(normalizeCodeKey(item.matchedExistingCode)))) ||
      byCode.get(item.code.toUpperCase()) ||
      byNormCode.get(normalizeCodeKey(item.code)) ||
      byId.get(sanitizeDocId(item.code));

    const targetId = matched ? matched.id : sanitizeDocId(item.code);
    const safeGrade = Math.min(100, Math.max(65, Math.round(item.grade)));
    const safeUv = Math.min(12, Math.max(1, Math.round(Number(item.uv) || 4)));
    const safePeriod = ((item.period && item.period.trim()) || fallbackPeriod).slice(0, 48);

    const prev = deduped.get(targetId);
    if (!prev || safeGrade >= prev.safeGrade) {
      deduped.set(targetId, { targetId, matched, item, safeGrade, safeUv, safePeriod });
    }
  }

  const entries = Array.from(deduped.values());
  let updatedCount = 0;
  let createdCount = 0;
  let totalUvSaved = 0;

  try {
    for (let i = 0; i < entries.length; i += 350) {
      const batch = writeBatch(db);
      const chunk = entries.slice(i, i + 350);

      for (const entry of chunk) {
        const { targetId, matched, item, safeGrade, safeUv, safePeriod } = entry;
        totalUvSaved += safeUv;

        if (matched) {
          updatedCount += 1;
          batch.update(doc(db, 'users', uid, 'courses', targetId), {
            uv: safeUv,
            approved: true,
            grade: safeGrade,
            approvedPeriod: safePeriod,
            updatedAt: serverTimestamp(),
          });
        } else {
          createdCount += 1;
          const payload = buildSanitizedCoursePayload(uid, {
            code: item.code,
            name: item.name,
            uv: safeUv,
            difficulty: item.difficulty,
            difficultyScore: item.difficultyScore,
            difficultyReason:
              item.difficultyReason ||
              'Importada automáticamente desde Sistema de Registro / Campus Virtual UNAH.',
            prerequisites: [],
            blockOrder: 1,
            approved: true,
            grade: safeGrade,
            approvedPeriod: safePeriod,
          });
          batch.set(doc(db, 'users', uid, 'courses', targetId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }

  return {
    updatedCount,
    createdCount,
    totalSaved: updatedCount + createdCount,
    totalUvSaved,
  };
}

export async function importInProgressGrades(
  uid: string,
  existingCourses: CourseRecord[],
  items: Array<{
    code: string;
    name: string;
    grade: number;
    uv: number;
    period?: string;
    difficulty: DifficultyLevel;
    difficultyScore: number;
    difficultyReason: string;
    matchedExistingCode: string;
  }>,
  fallbackPeriodLabel: string
): Promise<ImportGradesSummary> {
  const basePath = `users/${uid}/courses`;
  const byCode = new Map(existingCourses.map((c) => [c.code.toUpperCase(), c]));
  const byNormCode = new Map(existingCourses.map((c) => [normalizeCodeKey(c.code), c]));
  const byId = new Map(existingCourses.map((c) => [c.id, c]));
  const fallbackPeriod = (fallbackPeriodLabel || '2026 - III PAC').trim().slice(0, 48);

  const validItems = items.filter((item) => item.grade >= 0 && item.grade <= 100);
  if (validItems.length === 0) {
    return { updatedCount: 0, createdCount: 0, totalSaved: 0, totalUvSaved: 0 };
  }

  const deduped = new Map<
    string,
    {
      targetId: string;
      matched: CourseRecord | undefined;
      item: (typeof validItems)[number];
      safeGrade: number;
      safeUv: number;
      safePeriod: string;
    }
  >();

  for (const item of validItems) {
    const matched =
      (item.matchedExistingCode &&
        (byCode.get(item.matchedExistingCode.toUpperCase()) ||
          byNormCode.get(normalizeCodeKey(item.matchedExistingCode)))) ||
      byCode.get(item.code.toUpperCase()) ||
      byNormCode.get(normalizeCodeKey(item.code)) ||
      byId.get(sanitizeDocId(item.code));

    const targetId = matched ? matched.id : sanitizeDocId(item.code);
    const safeGrade = Math.min(100, Math.max(0, Math.round(item.grade)));
    const safeUv = Math.min(12, Math.max(1, Math.round(Number(item.uv) || 4)));
    const safePeriod = ((item.period && item.period.trim()) || fallbackPeriod).slice(0, 48);

    deduped.set(targetId, { targetId, matched, item, safeGrade, safeUv, safePeriod });
  }

  const entries = Array.from(deduped.values());
  let updatedCount = 0;
  let createdCount = 0;
  let totalUvSaved = 0;

  try {
    for (let i = 0; i < entries.length; i += 350) {
      const batch = writeBatch(db);
      const chunk = entries.slice(i, i + 350);

      for (const entry of chunk) {
        const { targetId, matched, item, safeGrade, safeUv, safePeriod } = entry;
        totalUvSaved += safeUv;

        if (matched) {
          updatedCount += 1;
          batch.update(doc(db, 'users', uid, 'courses', targetId), {
            uv: safeUv,
            approved: false,
            grade: safeGrade,
            approvedPeriod: safePeriod,
            updatedAt: serverTimestamp(),
          });
        } else {
          createdCount += 1;
          const payload = buildSanitizedCoursePayload(uid, {
            code: item.code,
            name: item.name,
            uv: safeUv,
            difficulty: item.difficulty,
            difficultyScore: item.difficultyScore,
            difficultyReason:
              item.difficultyReason || 'Cursando actualmente (cálculo anticipado de índice).',
            prerequisites: [],
            blockOrder: 1,
            approved: false,
            grade: safeGrade,
            approvedPeriod: safePeriod,
          });
          batch.set(doc(db, 'users', uid, 'courses', targetId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }

  return {
    updatedCount,
    createdCount,
    totalSaved: updatedCount + createdCount,
    totalUvSaved,
  };
}

export async function enrollCourseInProgress(
  uid: string,
  existingCourses: CourseRecord[],
  courseSeed: {
    code: string;
    name: string;
    uv: number;
    difficulty: DifficultyLevel;
    difficultyScore: number;
    difficultyReason: string;
    prerequisites: string[];
    blockOrder: number;
  },
  periodLabel: string,
  initialGrade = 0
): Promise<string> {
  const normKey = normalizeCodeKey(courseSeed.code);
  const existing =
    existingCourses.find((c) => normalizeCodeKey(c.code) === normKey) ??
    existingCourses.find((c) => c.id === sanitizeDocId(courseSeed.code));

  const safePeriod = (periodLabel || '2026 - III PAC').trim().slice(0, 48) || '2026 - III PAC';
  const safeGrade = Math.min(100, Math.max(0, Math.round(initialGrade || 0)));

  if (existing) {
    await recordCourseGrade(uid, existing.id, false, safeGrade, safePeriod);
    return existing.id;
  }

  return upsertCourse(uid, null, {
    ...courseSeed,
    approved: false,
    grade: safeGrade,
    approvedPeriod: safePeriod,
  });
}

export async function promoteInProgressToOfficial(
  uid: string,
  inProgressCourses: CourseRecord[]
): Promise<void> {
  if (inProgressCourses.length === 0) return;
  const basePath = `users/${uid}/courses`;
  try {
    for (let i = 0; i < inProgressCourses.length; i += 350) {
      const batch = writeBatch(db);
      inProgressCourses.slice(i, i + 350).forEach((c) => {
        const ref = doc(db, 'users', uid, 'courses', c.id);
        if (c.grade >= 65) {
          batch.update(ref, {
            approved: true,
            grade: Math.min(100, Math.max(65, Math.round(c.grade))),
            approvedPeriod: (c.approvedPeriod || '2026 - III PAC').trim().slice(0, 48),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(ref, {
            approved: false,
            grade: 0,
            approvedPeriod: '',
            updatedAt: serverTimestamp(),
          });
        }
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function batchMarkCoursesApproved(
  uid: string,
  changes: Array<{
    courseId: string;
    approved: boolean;
    grade: number;
    approvedPeriod: string;
  }>
): Promise<void> {
  if (changes.length === 0) return;
  const basePath = `users/${uid}/courses`;
  try {
    for (let i = 0; i < changes.length; i += 350) {
      const batch = writeBatch(db);
      changes.slice(i, i + 350).forEach((item) => {
        const ref = doc(db, 'users', uid, 'courses', item.courseId);
        const safeApproved = Boolean(item.approved);
        const rawGrade = Math.round(Number(item.grade) || 0);
        const safeGrade = safeApproved
          ? Math.min(100, Math.max(65, rawGrade || 75))
          : 0;
        const safePeriod = safeApproved
          ? (item.approvedPeriod.trim() || 'Aprobada').slice(0, 48)
          : '';
        batch.update(ref, {
          approved: safeApproved,
          grade: safeGrade,
          approvedPeriod: safePeriod,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}
