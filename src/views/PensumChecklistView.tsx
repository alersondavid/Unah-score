import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { CourseSubjectIcon } from '../components/CourseSubjectIcon';
import { DifficultyText } from '../components/DifficultyText';
import { FacultyEmblem } from '../components/FacultyEmblem';
import { resolveCareerVisualIdentity } from '../data/careerLogos';
import type { SamplePensum } from '../data/samplePensums';
import {
  computeFacultyCoursesCoverage,
  deduplicatePensumCopyCourses,
  normalizeTitleForDedup,
} from '../services/internalStorageService';
import {
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type CourseType,
  type PensumCheckCourseCopy,
  type PensumCheckSnapshot,
  type UserProfile,
} from '../types/academic';
import {
  computeCourseUnlockMap,
  expandEquivalentNormCodes,
  normalizeCodeKey,
} from '../utils/studyPlanGenerator';

interface PensumChecklistViewProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  activeFacultyPlan?: SamplePensum | null;
  pensumCheck?: PensumCheckSnapshot | null;
  pensumCheckActivatedSeq?: number;
  onOpenGradeModal: (course: CourseRecord) => void;
  onOpenCourseForm: (course: CourseRecord | null) => void;
  onOpenUploadPensum: () => void;
  onOpenFacultyModal?: () => void;
  onOpenCampusImport: () => void;
  onOpenUnahLink: () => void;
  onSyncMissingFacultyCourses?: () => void;
  onDeduplicateCourses?: () => { removedCount: number };
}

type PensumSubMenu = 'general' | 'pensum_check' | 'unlocks';
type CheckStatusFilter = 'all' | 'checked' | 'in_progress' | 'pending';
type UnlockSortOption = 'total' | 'direct' | 'block';
type UnlockStatusFilter = 'all' | 'pending' | 'in_progress' | 'approved';

function normalizeTitleKey(value: string): string {
  return normalizeTitleForDedup(value);
}

export function PensumChecklistView({
  profile,
  courses,
  activeFacultyPlan = null,
  pensumCheck = null,
  pensumCheckActivatedSeq = 0,
  onOpenGradeModal,
  onOpenCourseForm,
  onOpenUploadPensum,
  onOpenFacultyModal,
  onOpenCampusImport,
  onOpenUnahLink,
  onSyncMissingFacultyCourses,
  onDeduplicateCourses,
}: PensumChecklistViewProps) {
  const [subMenu, setSubMenu] = useState<PensumSubMenu>('pensum_check');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CourseType>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'to_take' | 'approved' | 'in_progress' | 'pending'
  >('all');
  const [checkSearch, setCheckSearch] = useState('');
  const [checkStatusFilter, setCheckStatusFilter] = useState<CheckStatusFilter>('all');
  const [unlockSearch, setUnlockSearch] = useState('');
  const [unlockStatusFilter, setUnlockStatusFilter] = useState<UnlockStatusFilter>('all');
  const [unlockSort, setUnlockSort] = useState<UnlockSortOption>('total');
  const [expandedUnlockCodes, setExpandedUnlockCodes] = useState<Set<string>>(() => new Set());
  const [dedupMessage, setDedupMessage] = useState<string | null>(null);

  useEffect(() => {
    if (pensumCheckActivatedSeq > 0) {
      setSubMenu('pensum_check');
    }
  }, [pensumCheckActivatedSeq]);

  const handleTriggerDeduplicate = () => {
    if (!onDeduplicateCourses) return;
    const res = onDeduplicateCourses();
    if (res.removedCount > 0) {
      setDedupMessage(
        `Se ${res.removedCount === 1 ? 'eliminó 1 clase repetida' : `eliminaron ${res.removedCount} clases repetidas`} del Control de Pensum.`
      );
    } else {
      setDedupMessage('Pensum verificado: no se encontraron clases repetidas.');
    }
  };

  const ownerId = profile?.uid || courses[0]?.ownerId || 'local';

  const coverage = useMemo(
    () => computeFacultyCoursesCoverage(ownerId, courses, activeFacultyPlan),
    [ownerId, courses, activeFacultyPlan]
  );

  const effectiveCourses = coverage.effectiveCourses;

  const visual = useMemo(
    () =>
      resolveCareerVisualIdentity(
        profile?.careerName || activeFacultyPlan?.careerName,
        profile?.facultyName || activeFacultyPlan?.faculty,
        profile?.facultyImageUrl,
        profile?.careerLogoUrl
      ),
    [
      profile?.careerName,
      profile?.facultyName,
      profile?.facultyImageUrl,
      profile?.careerLogoUrl,
      activeFacultyPlan,
    ]
  );

  const counts = useMemo(() => {
    const approvedList = effectiveCourses.filter((c) => c.approved);
    const inProgressList = effectiveCourses.filter(isCourseInProgress);
    const pendingList = effectiveCourses.filter((c) => !c.approved && !isCourseInProgress(c));
    const toTakeList = effectiveCourses.filter((c) => !c.approved);

    const talleres = effectiveCourses.filter((c) => c.courseType === 'taller').length;
    const practicas = effectiveCourses.filter((c) => c.courseType === 'practica').length;
    const unipersonales = effectiveCourses.filter((c) => c.courseType === 'unipersonal').length;
    const asignaturas = Math.max(0, effectiveCourses.length - talleres - practicas - unipersonales);

    const totalUv = effectiveCourses.reduce((sum, c) => sum + c.uv, 0);
    const approvedUv = approvedList.reduce((sum, c) => sum + c.uv, 0);
    const inProgressUv = inProgressList.reduce((sum, c) => sum + c.uv, 0);
    const toTakeUv = toTakeList.reduce((sum, c) => sum + c.uv, 0);
    const progressPct =
      effectiveCourses.length > 0
        ? Math.round((approvedList.length / effectiveCourses.length) * 100)
        : 0;

    return {
      total: effectiveCourses.length,
      approved: approvedList.length,
      inProgress: inProgressList.length,
      pending: pendingList.length,
      toTake: toTakeList.length,
      asignaturas,
      talleres,
      practicas,
      unipersonales,
      totalUv,
      approvedUv,
      inProgressUv,
      toTakeUv,
      progressPct,
    };
  }, [effectiveCourses]);

  const approvedNormCodes = useMemo(
    () =>
      expandEquivalentNormCodes(
        effectiveCourses.filter((c) => c.approved).map((c) => c.code)
      ),
    [effectiveCourses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return effectiveCourses.filter((c) => {
      const cType: CourseType = c.courseType || 'asignatura';
      if (typeFilter !== 'all' && cType !== typeFilter) return false;
      const inProg = isCourseInProgress(c);
      if (statusFilter === 'to_take' && c.approved) return false;
      if (statusFilter === 'approved' && !c.approved) return false;
      if (statusFilter === 'in_progress' && !inProg) return false;
      if (statusFilter === 'pending' && (c.approved || inProg)) return false;
      if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [effectiveCourses, search, typeFilter, statusFilter]);

  const groupedByBlock = useMemo(() => {
    const map = new Map<number, CourseRecord[]>();
    for (const c of filtered) {
      const b = Math.max(1, c.blockOrder || 1);
      const arr = map.get(b) ?? [];
      arr.push(c);
      map.set(b, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [filtered]);

  // Pensum Check ✓ resolved entries (uses fixed uploaded pensum copy when present, otherwise effectiveCourses)
  const hasSavedPensumCopy = Boolean(pensumCheck?.courses && pensumCheck.courses.length > 0);

  const pensumCheckEntries = useMemo(() => {
    const sourceItems: PensumCheckCourseCopy[] = deduplicatePensumCopyCourses(
      pensumCheck?.courses && pensumCheck.courses.length > 0
        ? pensumCheck.courses
        : effectiveCourses.map((c) => ({
            code: c.code,
            name: c.name,
            uv: c.uv,
            courseType: c.courseType,
            difficulty: c.difficulty,
            difficultyScore: c.difficultyScore,
            difficultyReason: c.difficultyReason,
            prerequisites: c.prerequisites,
            blockOrder: c.blockOrder,
          }))
    );

    const byNormCode = new Map<string, CourseRecord>();
    const byTitle = new Map<string, CourseRecord>();

    // Prefer approved course first, then in-progress, then pending
    const prioritized = [...effectiveCourses].sort((a, b) => {
      const rank = (c: CourseRecord) => (c.approved ? 2 : isCourseInProgress(c) ? 1 : 0);
      return rank(b) - rank(a);
    });

    for (const c of prioritized) {
      for (const eq of expandEquivalentNormCodes([c.code])) {
        if (!byNormCode.has(eq)) {
          byNormCode.set(eq, c);
        }
      }
      const titleKey = normalizeTitleKey(c.name);
      if (titleKey.length >= 4 && !byTitle.has(titleKey)) {
        byTitle.set(titleKey, c);
      }
    }

    return sourceItems.map((item, idx) => {
      const norm = normalizeCodeKey(item.code);
      const eqMatch = norm ? byNormCode.get(norm) : undefined;
      const titleMatch = byTitle.get(normalizeTitleKey(item.name));
      const matched = eqMatch || titleMatch || null;

      const isApproved = Boolean(matched?.approved);
      const isInProgress = Boolean(!isApproved && matched && isCourseInProgress(matched));

      return {
        key: `${norm || idx}-${idx}`,
        copy: item,
        matched,
        status: isApproved ? ('checked' as const) : isInProgress ? ('in_progress' as const) : ('pending' as const),
      };
    });
  }, [pensumCheck, effectiveCourses]);

  const checkSummary = useMemo(() => {
    const total = pensumCheckEntries.length;
    const checkedList = pensumCheckEntries.filter((e) => e.status === 'checked');
    const inProgressList = pensumCheckEntries.filter((e) => e.status === 'in_progress');
    const pendingList = pensumCheckEntries.filter((e) => e.status === 'pending');
    const totalUv = pensumCheckEntries.reduce((s, e) => s + (e.copy.uv || 0), 0);
    const checkedUv = checkedList.reduce((s, e) => s + (e.copy.uv || 0), 0);
    const progressPct = total > 0 ? Math.round((checkedList.length / total) * 100) : 0;

    return {
      total,
      checked: checkedList.length,
      inProgress: inProgressList.length,
      pending: pendingList.length,
      totalUv,
      checkedUv,
      progressPct,
    };
  }, [pensumCheckEntries]);

  const filteredCheckEntries = useMemo(() => {
    const q = checkSearch.trim().toLowerCase();
    return pensumCheckEntries.filter((entry) => {
      if (checkStatusFilter !== 'all' && entry.status !== checkStatusFilter) return false;
      if (
        q &&
        !entry.copy.code.toLowerCase().includes(q) &&
        !entry.copy.name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [pensumCheckEntries, checkSearch, checkStatusFilter]);

  const checkGroupedByBlock = useMemo(() => {
    const map = new Map<number, typeof filteredCheckEntries>();
    for (const entry of filteredCheckEntries) {
      const b = Math.max(1, entry.copy.blockOrder || 1);
      const arr = map.get(b) ?? [];
      arr.push(entry);
      map.set(b, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredCheckEntries]);

  const unlockMap = useMemo(() => computeCourseUnlockMap(effectiveCourses), [effectiveCourses]);

  const allUnlockingCourses = useMemo(() => {
    return Array.from(unlockMap.values()).filter((item) => item.directCount > 0);
  }, [unlockMap]);

  const unlockSummary = useMemo(() => {
    const totalUnlocking = allUnlockingCourses.length;
    const approvedUnlocking = allUnlockingCourses.filter((i) => i.course.approved).length;
    const inProgressUnlocking = allUnlockingCourses.filter((i) =>
      isCourseInProgress(i.course)
    ).length;
    const pendingUnlocking = allUnlockingCourses.filter(
      (i) => !i.course.approved && !isCourseInProgress(i.course)
    ).length;
    const topItem =
      [...allUnlockingCourses].sort((a, b) => {
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        return b.directCount - a.directCount;
      })[0] ?? null;

    return {
      totalUnlocking,
      approvedUnlocking,
      inProgressUnlocking,
      pendingUnlocking,
      topItem,
    };
  }, [allUnlockingCourses]);

  const filteredUnlockingCourses = useMemo(() => {
    const q = unlockSearch.trim().toLowerCase();
    const list = allUnlockingCourses.filter((item) => {
      const c = item.course;
      const inProg = isCourseInProgress(c);
      if (unlockStatusFilter === 'approved' && !c.approved) return false;
      if (unlockStatusFilter === 'in_progress' && !inProg) return false;
      if (unlockStatusFilter === 'pending' && (c.approved || inProg)) return false;
      if (q) {
        const selfMatch =
          c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
        const childMatch = item.totalCourses.some(
          (ch) => ch.code.toLowerCase().includes(q) || ch.name.toLowerCase().includes(q)
        );
        if (!selfMatch && !childMatch) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (unlockSort === 'direct') {
        if (b.directCount !== a.directCount) return b.directCount - a.directCount;
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      } else if (unlockSort === 'block') {
        const blockDiff = (a.course.blockOrder || 1) - (b.course.blockOrder || 1);
        if (blockDiff !== 0) return blockDiff;
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      } else {
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        if (b.directCount !== a.directCount) return b.directCount - a.directCount;
      }
      return a.course.code.localeCompare(b.course.code);
    });
  }, [allUnlockingCourses, unlockSearch, unlockStatusFilter, unlockSort]);

  const toggleExpandUnlock = (normCode: string) => {
    setExpandedUnlockCodes((prev) => {
      const next = new Set(prev);
      if (next.has(normCode)) next.delete(normCode);
      else next.add(normCode);
      return next;
    });
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      careerName: profile?.careerName || activeFacultyPlan?.careerName || 'UNAH',
      facultyName: profile?.facultyName || activeFacultyPlan?.faculty || '',
      totalClassesToTake: counts.toTake,
      totalFacultyClasses: counts.total,
      courses: effectiveCourses.map((c) => ({
        code: c.code,
        name: c.name,
        uv: c.uv,
        courseType: c.courseType || 'asignatura',
        blockOrder: c.blockOrder,
        difficulty: c.difficulty,
        prerequisites: c.prerequisites,
        approved: c.approved,
        grade: c.grade,
        approvedPeriod: c.approvedPeriod,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `respaldo-pensum-unah.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (effectiveCourses.length === 0 && !hasSavedPensumCopy) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Control de Pensum Académico
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Selecciona tu facultad con plan de estudio incorporado o sube el PDF/web de tu carrera para ver el total de clases a cursar y activar tu copia Pensum Check ✓.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          {onOpenFacultyModal && (
            <button
              type="button"
              onClick={onOpenFacultyModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
            >
              <Building2 className="w-3.5 h-3.5" />
              Elegir Facultad y Plan de Estudio
            </button>
          )}
          <button
            type="button"
            onClick={onOpenUploadPensum}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            Subir Pensum Oficial
          </button>
          <button
            type="button"
            onClick={() => onOpenCourseForm(null)}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            Agregar Unidad Curricular
          </button>
        </div>
      </div>
    );
  }

  const facultyTitle =
    profile?.facultyName || activeFacultyPlan?.faculty || visual.facultyDefault || 'Facultad UNAH';
  const careerTitle =
    (profile?.careerName && profile.careerName !== 'Carrera UNAH'
      ? profile.careerName
      : activeFacultyPlan?.careerName) ||
    pensumCheck?.careerName ||
    'Plan de Estudio UNAH';

  const savedAtLabel = pensumCheck?.savedAt
    ? new Date(pensumCheck.savedAt).toLocaleDateString('es-HN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Control de Pensum Guardado
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {counts.total} clases totales de la facultad · {counts.toTake} por cursar ({counts.pending} pendientes, {counts.inProgress} en curso) · {counts.approved} aprobadas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenUnahLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sincronizar UNAH
          </button>
          <button
            type="button"
            onClick={onOpenUploadPensum}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Subir Pensum
          </button>
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            Importar Reporte Oficial
          </button>
          <button
            type="button"
            onClick={() => onOpenCourseForm(null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva Clase / Taller
          </button>
          {onDeduplicateCourses && (
            <button
              type="button"
              onClick={handleTriggerDeduplicate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Eliminar Repetidas
            </button>
          )}
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

      {dedupMessage && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {dedupMessage}
          </span>
          <button
            type="button"
            onClick={() => setDedupMessage(null)}
            className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Sub-menu inside Control de Pensum: Pensum Check ✓, Clases que Desbloquean, Control General */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Submenús de Control de Pensum"
          className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subMenu === 'pensum_check'}
            onClick={() => setSubMenu('pensum_check')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subMenu === 'pensum_check'
                ? 'bg-yellow-400 text-slate-950 shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:bg-yellow-100/70 dark:hover:bg-yellow-950/30'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Pensum Check ✓ ({checkSummary.checked}/{checkSummary.total})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subMenu === 'unlocks'}
            onClick={() => setSubMenu('unlocks')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subMenu === 'unlocks'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
            }`}
          >
            <LockOpen
              className={`w-3.5 h-3.5 ${
                subMenu === 'unlocks' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
            Clases que Desbloquean ({unlockSummary.totalUnlocking})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subMenu === 'general'}
            onClick={() => setSubMenu('general')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subMenu === 'general'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Control General ({counts.total})
          </button>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 px-2">
          {subMenu === 'unlocks'
            ? `${unlockSummary.totalUnlocking} clases son requisito de otras · Ordenadas por impacto`
            : hasSavedPensumCopy
              ? `Copia fija guardada (${savedAtLabel}) · Clases cursadas resaltadas en amarillo`
              : 'Sube tu pensum para fijar una copia oficial en Pensum Check ✓'}
        </p>
      </div>

      {subMenu === 'unlocks' ? (
        <div className="space-y-5">
          {/* Unlocking Classes Summary Header */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                  <LockOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    Clases que Desbloquean Otras Clases · {careerTitle}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Lista de asignaturas que son requisito previo de una o más materias, con su cantidad directa y total en cadena.
                  </p>
                </div>
              </div>
              {filteredUnlockingCourses.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const allOpen =
                      expandedUnlockCodes.size >= filteredUnlockingCourses.length &&
                      filteredUnlockingCourses.every((i) => expandedUnlockCodes.has(i.normCode));
                    if (allOpen) {
                      setExpandedUnlockCodes(new Set());
                    } else {
                      setExpandedUnlockCodes(
                        new Set(filteredUnlockingCourses.map((i) => i.normCode))
                      );
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors shrink-0"
                >
                  {expandedUnlockCodes.size >= filteredUnlockingCourses.length &&
                  filteredUnlockingCourses.every((i) => expandedUnlockCodes.has(i.normCode))
                    ? 'Contraer todas'
                    : 'Expandir todas'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5">
                <p className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-300">
                  Clases que Desbloquean
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-indigo-950 dark:text-indigo-200 mt-1">
                  {unlockSummary.totalUnlocking}
                </p>
                <p className="text-[11px] text-indigo-800/90 dark:text-indigo-400 mt-0.5 tabular-nums">
                  de {counts.total} clases en el pensum
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Mayor Impacto en Cadena
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {unlockSummary.topItem ? unlockSummary.topItem.totalCount : 0}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                  {unlockSummary.topItem
                    ? `${unlockSummary.topItem.course.code} (${unlockSummary.topItem.directCount} directas)`
                    : 'Sin requisitos registrados'}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Por Cursar / En Curso
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                  {unlockSummary.pendingUnlocking + unlockSummary.inProgressUnlocking}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {unlockSummary.pendingUnlocking} pendientes · {unlockSummary.inProgressUnlocking} en curso
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Llaves ya Aprobadas
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                  {unlockSummary.approvedUnlocking}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Requisitos completados
                </p>
              </div>
            </div>
          </section>

          {/* Search, Status & Sort Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={unlockSearch}
                onChange={(e) => setUnlockSearch(e.target.value)}
                placeholder="Buscar clase llave o clase que desbloquea..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={unlockStatusFilter}
                onChange={(e) => setUnlockStatusFilter(e.target.value as UnlockStatusFilter)}
                aria-label="Filtrar clases que desbloquean por estado"
                className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg"
              >
                <option value="all">Todas ({unlockSummary.totalUnlocking})</option>
                <option value="pending">Pendientes ({unlockSummary.pendingUnlocking})</option>
                <option value="in_progress">En curso ({unlockSummary.inProgressUnlocking})</option>
                <option value="approved">Aprobadas ({unlockSummary.approvedUnlocking})</option>
              </select>

              <select
                value={unlockSort}
                onChange={(e) => setUnlockSort(e.target.value as UnlockSortOption)}
                aria-label="Ordenar clases que desbloquean"
                className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg"
              >
                <option value="total">Orden: Total en cadena</option>
                <option value="direct">Orden: Más directas</option>
                <option value="block">Orden: Por bloque</option>
              </select>
            </div>
          </div>

          {/* Unlocking Courses List */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredUnlockingCourses.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {unlockSummary.totalUnlocking === 0
                  ? 'Aún no hay requisitos registrados entre las clases del pensum actual.'
                  : 'No se encontraron clases que coincidan con el filtro seleccionado.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUnlockingCourses.map((item) => {
                  const c = item.course;
                  const inProg = isCourseInProgress(c);
                  const isExpanded = expandedUnlockCodes.has(item.normCode);
                  const cType = c.courseType || 'asignatura';

                  return (
                    <div key={item.normCode} className="transition-colors">
                      <button
                        type="button"
                        onClick={() => toggleExpandUnlock(item.normCode)}
                        aria-expanded={isExpanded}
                        className="w-full text-left px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <CourseSubjectIcon
                            code={c.code}
                            name={c.name}
                            courseType={cType}
                            size="md"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {c.approved ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : inProg ? (
                                <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                              ) : c.prerequisites.some(
                                  (req) => !approvedNormCodes.has(normalizeCodeKey(req))
                                ) ? (
                                <Lock
                                  className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0"
                                  aria-label="Clase bloqueada"
                                />
                              ) : (
                                <LockOpen
                                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                                  aria-label="Clase desbloqueada"
                                />
                              )}
                              <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                                {c.code}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {c.name}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                              <span>Bloque {c.blockOrder || 1}</span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{c.uv} UV</span>
                              <span>·</span>
                              <span>{getCourseTypeLabel(cType)}</span>
                              <span>·</span>
                              <DifficultyText difficulty={c.difficulty} score={c.difficultyScore} />
                              <span>·</span>
                              <span
                                className={
                                  c.approved
                                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                    : inProg
                                      ? 'text-sky-700 dark:text-sky-400 font-medium'
                                      : 'text-amber-700 dark:text-amber-400 font-medium'
                                }
                              >
                                {c.approved ? 'Aprobada' : inProg ? 'En curso' : 'Pendiente'}
                              </span>
                            </p>

                            <p className="text-[11px] text-indigo-700 dark:text-indigo-300 truncate">
                              Abre directamente:{' '}
                              <span className="font-mono font-medium">
                                {item.directCourses.map((d) => d.code).join(', ')}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 pl-10 sm:pl-0">
                          <div className="flex items-center gap-2">
                            <div className="text-right px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/35">
                              <p className="text-[10px] uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                                Directas
                              </p>
                              <p className="text-sm font-mono font-bold tabular-nums text-indigo-900 dark:text-indigo-200">
                                {item.directCount}
                              </p>
                            </div>
                            {item.totalCount > item.directCount && (
                              <div className="text-right px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                                <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                  En cadena
                                </p>
                                <p className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                  {item.totalCount}
                                </p>
                              </div>
                            )}
                          </div>

                          <span className="text-slate-400 dark:text-slate-500">
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-5 pb-4 pt-1 bg-slate-50/60 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800 space-y-3">
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
                              Desbloquea directamente ({item.directCount})
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {item.directCourses.map((child) => {
                                const childInProg = isCourseInProgress(child);
                                const childLocked =
                                  !child.approved &&
                                  !childInProg &&
                                  child.prerequisites.some(
                                    (req) => !approvedNormCodes.has(normalizeCodeKey(req))
                                  );
                                return (
                                  <button
                                    key={`${item.normCode}-dir-${child.id}`}
                                    type="button"
                                    onClick={() => onOpenGradeModal(child)}
                                    className="text-left px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors flex items-center justify-between gap-2"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <CourseSubjectIcon
                                        code={child.code}
                                        name={child.name}
                                        courseType={child.courseType}
                                        size="sm"
                                      />
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                          <span className="font-mono text-indigo-700 dark:text-indigo-300 mr-1.5">
                                            {child.code}
                                          </span>
                                          {child.name}
                                        </p>
                                        <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                                          Bloque {child.blockOrder || 1} · {child.uv} UV
                                        </p>
                                      </div>
                                    </div>
                                    <span
                                      className={`inline-flex items-center gap-1 text-[10px] font-semibold shrink-0 ${
                                        child.approved
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : childInProg
                                            ? 'text-sky-700 dark:text-sky-400'
                                            : childLocked
                                              ? 'text-rose-600 dark:text-rose-400'
                                              : 'text-emerald-600 dark:text-emerald-400'
                                      }`}
                                    >
                                      {child.approved ? (
                                        <>
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          Aprobada
                                        </>
                                      ) : childInProg ? (
                                        <>
                                          <Clock className="w-3.5 h-3.5" />
                                          En curso
                                        </>
                                      ) : childLocked ? (
                                        <>
                                          <Lock className="w-3.5 h-3.5" />
                                          Bloqueada
                                        </>
                                      ) : (
                                        <>
                                          <LockOpen className="w-3.5 h-3.5" />
                                          Desbloqueada
                                        </>
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {item.indirectCourses.length > 0 && (
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                También habilita en cadena ({item.indirectCourses.length})
                              </p>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {item.indirectCourses.map((child) => {
                                  const childInProg = isCourseInProgress(child);
                                  const childLocked =
                                    !child.approved &&
                                    !childInProg &&
                                    child.prerequisites.some(
                                      (req) => !approvedNormCodes.has(normalizeCodeKey(req))
                                    );
                                  return (
                                    <button
                                      key={`${item.normCode}-ind-${child.id}`}
                                      type="button"
                                      onClick={() => onOpenGradeModal(child)}
                                      className="text-left px-3 py-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 transition-colors flex items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0">
                                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                          <span className="font-mono text-slate-600 dark:text-slate-400 mr-1.5">
                                            {child.code}
                                          </span>
                                          {child.name}
                                        </p>
                                        <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                                          Bloque {child.blockOrder || 1} · {child.uv} UV
                                        </p>
                                      </div>
                                      <span
                                        className={`inline-flex items-center gap-1 text-[10px] font-semibold shrink-0 ${
                                          child.approved
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : childInProg
                                              ? 'text-sky-700 dark:text-sky-400'
                                              : childLocked
                                                ? 'text-rose-600 dark:text-rose-400'
                                                : 'text-emerald-600 dark:text-emerald-400'
                                        }`}
                                      >
                                        {child.approved ? (
                                          <>
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            Aprobada
                                          </>
                                        ) : childInProg ? (
                                          <>
                                            <Clock className="w-3.5 h-3.5" />
                                            En curso
                                          </>
                                        ) : childLocked ? (
                                          <>
                                            <Lock className="w-3.5 h-3.5" />
                                            Bloqueada
                                          </>
                                        ) : (
                                          <>
                                            <LockOpen className="w-3.5 h-3.5" />
                                            Desbloqueada
                                          </>
                                        )}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : subMenu === 'pensum_check' ? (
        <div className="space-y-5">
          {/* Pensum Check ✓ Overview Header */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-yellow-100 dark:bg-yellow-950/50 border border-yellow-300 dark:border-yellow-700 flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-5 h-5 text-yellow-700 dark:text-yellow-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    Pensum Check ✓ · {pensumCheck?.careerName || careerTitle}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {hasSavedPensumCopy
                      ? `Copia oficial creada al subir el pensum (${savedAtLabel}) · Las clases aprobadas reciben ✓ y se resaltan en amarillo.`
                      : 'Mostrando la malla actual. Sube tu pensum oficial para generar una copia fija independiente.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenUploadPensum}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-yellow-300 hover:bg-yellow-400 border border-yellow-400 rounded-lg transition-colors shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                {hasSavedPensumCopy ? 'Actualizar Copia de Pensum' : 'Subir Pensum y Crear Copia'}
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-yellow-300 dark:border-yellow-700/70 bg-yellow-100/80 dark:bg-yellow-950/35 p-3.5">
                <p className="text-[11px] font-semibold text-yellow-900 dark:text-yellow-300">
                  Clases Cursadas (Check ✓)
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-yellow-950 dark:text-yellow-200 mt-1">
                  {checkSummary.checked} ✓
                </p>
                <p className="text-[11px] text-yellow-800 dark:text-yellow-400 mt-0.5 tabular-nums">
                  {checkSummary.checkedUv} UV aprobadas · {checkSummary.progressPct}%
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Total en Copia del Pensum
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {checkSummary.total}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {checkSummary.totalUv} UV totales
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  En Curso Actual
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-1">
                  {checkSummary.inProgress}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Esperando cierre (≥ 65%)
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Por Cursar
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {checkSummary.pending}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Pendientes en el pensum
                </p>
              </div>
            </div>
          </section>

          {/* Pensum Check ✓ Search & Filter Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={checkSearch}
                onChange={(e) => setCheckSearch(e.target.value)}
                placeholder="Buscar en Pensum Check por código o nombre..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-yellow-400"
              />
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'all', label: `Todas (${checkSummary.total})` },
                  { id: 'checked', label: `Cursadas ✓ (${checkSummary.checked})` },
                  { id: 'in_progress', label: `En curso (${checkSummary.inProgress})` },
                  { id: 'pending', label: `Por cursar (${checkSummary.pending})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCheckStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    checkStatusFilter === tab.id
                      ? tab.id === 'checked'
                        ? 'bg-yellow-400 text-slate-950 shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pensum Check ✓ Checklist Blocks */}
          <div className="space-y-4">
            {checkGroupedByBlock.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No hay asignaturas en esta vista de Pensum Check ✓ con el filtro seleccionado.
              </div>
            ) : (
              checkGroupedByBlock.map(([blockNum, entries]) => {
                const blockChecked = entries.filter((e) => e.status === 'checked').length;
                return (
                  <section
                    key={blockNum}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                  >
                    <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                        Bloque / Período {blockNum}
                      </h3>
                      <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        {blockChecked}/{entries.length} cursadas ✓
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {entries.map((entry) => {
                        const isChecked = entry.status === 'checked';
                        const isInProg = entry.status === 'in_progress';
                        const isLocked =
                          !isChecked &&
                          !isInProg &&
                          (entry.copy.prerequisites || []).some(
                            (req) => !approvedNormCodes.has(normalizeCodeKey(req))
                          );

                        return (
                          <div
                            key={entry.key}
                            className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              isChecked
                                ? 'bg-yellow-100/80 dark:bg-yellow-950/35 border-l-4 border-l-yellow-400'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <CourseSubjectIcon
                                  code={entry.copy.code}
                                  name={entry.copy.name}
                                  courseType={entry.copy.courseType}
                                  size="sm"
                                />
                                <span
                                  aria-label={
                                    isChecked
                                      ? 'Clase aprobada'
                                      : isInProg
                                        ? 'En curso'
                                        : isLocked
                                          ? 'Clase bloqueada'
                                          : 'Clase desbloqueada'
                                  }
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                    isChecked
                                      ? 'bg-emerald-600 border-emerald-700 text-white'
                                      : isInProg
                                        ? 'bg-sky-100 dark:bg-sky-950/60 border-sky-400 text-sky-700 dark:text-sky-300'
                                        : isLocked
                                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                                          : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  {isChecked ? (
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  ) : isInProg ? (
                                    <Clock className="w-3 h-3" />
                                  ) : isLocked ? (
                                    <Lock className="w-3 h-3" />
                                  ) : (
                                    <LockOpen className="w-3 h-3" />
                                  )}
                                </span>

                                <span
                                  className={`font-mono font-semibold ${
                                    isChecked
                                      ? 'text-yellow-950 dark:text-yellow-200'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {entry.copy.code}
                                </span>
                                <span
                                  className={`font-semibold ${
                                    isChecked
                                      ? 'text-slate-950 dark:text-yellow-50'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {entry.copy.name}
                                </span>
                                {(isChecked || (isInProg && (entry.matched?.grade ?? 0) > 0)) && (
                                  <span
                                    className={`font-mono font-bold tabular-nums ${
                                      isChecked
                                        ? 'text-emerald-800 dark:text-emerald-300'
                                        : 'text-sky-700 dark:text-sky-400'
                                    }`}
                                  >
                                    · Nota: {entry.matched?.grade ?? 0}%
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] text-slate-600 dark:text-slate-400 pl-7 flex flex-wrap items-center gap-1.5">
                                <span>{getCourseTypeLabel(entry.copy.courseType)}</span>
                                <span>·</span>
                                <span className="font-mono tabular-nums">{entry.copy.uv} UV</span>
                                <span>·</span>
                                <DifficultyText
                                  difficulty={entry.copy.difficulty}
                                  score={entry.copy.difficultyScore}
                                />
                                {entry.copy.prerequisites.length > 0 && (
                                  <>
                                    <span>·</span>
                                    <span>Req: {entry.copy.prerequisites.join(', ')}</span>
                                  </>
                                )}
                                {entry.matched?.approvedPeriod && (
                                  <>
                                    <span>·</span>
                                    <span className="font-medium text-slate-700 dark:text-slate-300">
                                      {entry.matched.approvedPeriod}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>

                            <div className="flex items-center gap-3 shrink-0 pl-7 sm:pl-0">
                              <div
                                className={`text-right px-3 py-1.5 rounded-lg border ${
                                  isChecked
                                    ? 'bg-yellow-50/90 dark:bg-yellow-950/60 border-yellow-400 dark:border-yellow-700'
                                    : isInProg
                                      ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800'
                                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                  {isChecked
                                    ? 'Cursada'
                                    : isInProg
                                      ? 'Campus Virtual'
                                      : 'Pensum'}
                                </p>
                                <p
                                  className={`text-xs font-mono font-bold tabular-nums ${
                                    isChecked
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : isInProg
                                        ? 'text-sky-700 dark:text-sky-400'
                                        : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {isChecked
                                    ? `✓ ${entry.matched?.grade ?? 0}%`
                                    : isInProg
                                      ? entry.matched && entry.matched.grade > 0
                                        ? `${entry.matched.grade}% (En curso)`
                                        : 'En curso'
                                      : 'Por cursar'}
                                </p>
                              </div>

                              {entry.matched && (
                                <button
                                  type="button"
                                  onClick={() => onOpenGradeModal(entry.matched!)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                                >
                                  Ficha
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Faculty Plan Totals & Clases a Cursar Summary */}
          <section
            aria-label="Resumen de clases a cursar de la facultad"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <FacultyEmblem
                  imageUrl={visual.logoUrl}
                  facultyName={facultyTitle}
                  careerName={careerTitle}
                  sizeClass="w-11 h-11 rounded-lg"
                  iconClass="w-5 h-5"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {facultyTitle}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {careerTitle}
                  </h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {coverage.missingCount > 0 && onSyncMissingFacultyCourses && (
                  <button
                    type="button"
                    onClick={onSyncMissingFacultyCourses}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Guardar {coverage.missingCount} clases de la facultad
                  </button>
                )}
                {onOpenFacultyModal && (
                  <button
                    type="button"
                    onClick={onOpenFacultyModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Cambiar Facultad
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Total Clases de la Facultad
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {counts.total}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {counts.totalUv} UV · {counts.asignaturas} asig. · {counts.talleres + counts.practicas + counts.unipersonales} tall./prác.
                </p>
              </div>

              <div className="rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 p-3.5">
                <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                  Total de Clases a Cursar
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 dark:text-sky-300 mt-1">
                  {counts.toTake}
                </p>
                <p className="text-[11px] text-sky-700/90 dark:text-sky-400 mt-0.5 tabular-nums">
                  {counts.pending} pendientes + {counts.inProgress} en curso · {counts.toTakeUv} UV
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Clases Aprobadas
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                  {counts.approved}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {counts.approvedUv} UV · {counts.progressPct}% del plan
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  En Curso Actual
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {counts.inProgress}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {counts.inProgressUv} UV en Campus Virtual
                </p>
              </div>
            </div>
          </section>

          {/* Filters */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar código, taller, práctica o asignatura..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | CourseType)}
                aria-label="Filtrar por tipo de unidad curricular"
                className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg"
              >
                <option value="all">Todos los tipos ({counts.total})</option>
                <option value="asignatura">Asignaturas ({counts.asignaturas})</option>
                <option value="taller">Talleres ({counts.talleres})</option>
                <option value="practica">Prácticas ({counts.practicas})</option>
                <option value="unipersonal">Unipersonales ({counts.unipersonales})</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'all' | 'to_take' | 'approved' | 'in_progress' | 'pending'
                  )
                }
                aria-label="Filtrar por estado académico"
                className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg"
              >
                <option value="all">Todas las de la facultad ({counts.total})</option>
                <option value="to_take">Por cursar ({counts.toTake})</option>
                <option value="approved">Aprobadas ({counts.approved})</option>
                <option value="in_progress">En curso ({counts.inProgress})</option>
                <option value="pending">Pendientes ({counts.pending})</option>
              </select>
            </div>
          </div>

          {/* Blocks */}
          <div className="space-y-4">
            {groupedByBlock.map(([blockNum, blockCourses]) => (
              <section
                key={blockNum}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Bloque / Período {blockNum}
                  </h3>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {blockCourses.filter((c) => c.approved).length}/{blockCourses.length} aprobadas ·{' '}
                    {blockCourses.filter((c) => !c.approved).length} por cursar
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {blockCourses.map((c) => {
                    const inProg = isCourseInProgress(c);
                    const unmetReqs = c.prerequisites.filter(
                      (req) => !approvedNormCodes.has(normalizeCodeKey(req))
                    );
                    const cType = c.courseType || 'asignatura';

                    return (
                      <div
                        key={c.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <CourseSubjectIcon
                            code={c.code}
                            name={c.name}
                            courseType={cType}
                            size="md"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {c.approved ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : inProg ? (
                                <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                              ) : unmetReqs.length > 0 ? (
                                <Lock
                                  className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0"
                                  aria-label="Clase bloqueada"
                                />
                              ) : (
                                <LockOpen
                                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                                  aria-label="Clase desbloqueada"
                                />
                              )}
                              <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                                {c.code}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {c.name}
                              </span>
                              {(c.approved || (inProg && c.grade > 0)) && (
                                <span
                                  className={`font-mono font-bold tabular-nums ${
                                    c.approved
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-sky-700 dark:text-sky-400'
                                  }`}
                                >
                                  · Nota: {c.grade}%
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                              <span>{getCourseTypeLabel(cType)}</span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{c.uv} UV</span>
                              <span>·</span>
                              <DifficultyText difficulty={c.difficulty} score={c.difficultyScore} />
                              {c.prerequisites.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span>Req: {c.prerequisites.join(', ')}</span>
                                </>
                              )}
                              {c.approvedPeriod && (
                                <>
                                  <span>·</span>
                                  <span>{c.approvedPeriod}</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenGradeModal(c)}
                            className="text-right px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                              {c.approved ? 'Nota Oficial' : inProg ? 'Campus Virtual' : 'Estado'}
                            </p>
                            <p
                              className={`text-xs font-mono font-bold tabular-nums ${
                                c.approved
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : inProg
                                    ? 'text-sky-700 dark:text-sky-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {c.approved
                                ? `${c.grade}%`
                                : inProg
                                  ? c.grade > 0
                                    ? `${c.grade}% (En curso)`
                                    : 'En curso'
                                  : 'Pendiente'}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenCourseForm(c)}
                            aria-label={`Editar datos de ${c.code}`}
                            className="p-2 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
