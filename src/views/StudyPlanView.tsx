import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  CalendarClock,
  CalendarPlus,
  Check,
  GitBranch,
  Layers,
  Loader2,
  PencilLine,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import {
  analyzePensumImportance,
  formatInstructorAsLic,
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseImportanceLevel,
  type CourseRecord,
  type DifficultyLevel,
  type StudyPlanPeriod,
} from '../types/academic';
import {
  completePlanAutomaticallyAfterManual,
  computeCourseUnlockMap,
  DEFAULT_UNAH_MAX_UV_PER_PERIOD,
  formatPacLabel,
  formatShortSpanishDate,
  generateStudyPlan,
  getCompletedCodesBeforePeriod,
  getCourseUnmetPrerequisites,
  getCoveredPendingNormCodes,
  getDefaultNextPeriodFromCourses,
  getEstimatedUnahPacStartDate,
  getInProgressPlanImpacts,
  getManualPlanningWindowInfo,
  getPendingCoursesForPlan,
  getThreePeriodManualCoursePool,
  getUpcomingPacWindowSuggestions,
  MANUAL_PLANNING_LEAD_MONTHS,
  nextPac,
  normalizeCodeKey,
  refreshStudyPlanKeepingStructure,
  selectCoursesForPeriod,
  type GeneratedPeriodDraft,
  type ThreePeriodManualCourseItem,
} from '../utils/studyPlanGenerator';

interface StudyPlanViewProps {
  courses: CourseRecord[];
  plans: StudyPlanPeriod[];
  careerName?: string;
  onSaveGeneratedPlan: (periods: GeneratedPeriodDraft[]) => Promise<void>;
  onCreatePeriod: (period: GeneratedPeriodDraft) => Promise<void>;
  onUpdatePeriod: (period: StudyPlanPeriod) => Promise<void>;
  onDeletePeriod: (planId: string) => Promise<void>;
  onDeleteAllPlans: () => Promise<void>;
  onOpenUploadPensum: () => void;
}

type BuilderMode = 'auto' | 'manual';

const UV_LIMIT_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 18, label: '18 UV (Carga moderada)' },
  { value: 20, label: '20 UV (Carga estándar)' },
  { value: 22, label: '22 UV (Máx. estándar UNAH)' },
  { value: 24, label: '24 UV (Excelencia académica)' },
];

function parsePeriodLabel(label: string): { year: number; pac: 1 | 2 | 3 } | null {
  const yMatch = label.match(/(20\d{2})/);
  if (!yMatch) return null;
  const year = Number(yMatch[1]);
  let pac: 1 | 2 | 3 = 1;
  if (/III/i.test(label)) pac = 3;
  else if (/II/i.test(label)) pac = 2;
  return { year, pac };
}

export function StudyPlanView({
  courses,
  plans,
  careerName,
  onSaveGeneratedPlan,
  onCreatePeriod,
  onUpdatePeriod,
  onDeletePeriod,
  onDeleteAllPlans,
  onOpenUploadPensum,
}: StudyPlanViewProps) {
  const defaultNextPeriod = useMemo(
    () => getDefaultNextPeriodFromCourses(courses),
    [courses]
  );
  const userEditedStartRef = useRef(false);
  const manualSectionRef = useRef<HTMLElement | null>(null);

  const [builderMode, setBuilderMode] = useState<BuilderMode>('auto');
  const [startYear, setStartYear] = useState(defaultNextPeriod.year);
  const [startPac, setStartPac] = useState<1 | 2 | 3>(defaultNextPeriod.pac);
  const [maxUvPerPeriod, setMaxUvPerPeriod] = useState<number>(DEFAULT_UNAH_MAX_UV_PER_PERIOD);
  const [targetEasy, setTargetEasy] = useState(2);
  const [targetMedium, setTargetMedium] = useState(1);
  const [targetHard, setTargetHard] = useState(1);
  const [respectPrerequisites, setRespectPrerequisites] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [completingAuto, setCompletingAuto] = useState(false);
  const [updatingPlan, setUpdatingPlan] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  // Manual period builder state (strictly scoped to the 3 periods of the active year)
  const [editingManualPlanId, setEditingManualPlanId] = useState<string | null>(null);
  const [manualSlotIndex, setManualSlotIndex] = useState<0 | 1 | 2>(0);
  const [manualStartDate, setManualStartDate] = useState(() =>
    getEstimatedUnahPacStartDate(defaultNextPeriod.year, defaultNextPeriod.pac)
  );
  const [manualNotes, setManualNotes] = useState('');
  const [manualSelectedIds, setManualSelectedIds] = useState<string[]>([]);
  const [manualSearch, setManualSearch] = useState('');
  const [manualDiffFilter, setManualDiffFilter] = useState<'all' | DifficultyLevel>('all');
  const [manualImportanceFilter, setManualImportanceFilter] = useState<
    'all' | CourseImportanceLevel
  >('all');
  const [manualPeriodSlotFilter, setManualPeriodSlotFilter] = useState<'all' | 0 | 1 | 2>('all');
  const [allowEarlyDraftBeforeWindow, setAllowEarlyDraftBeforeWindow] = useState(false);
  const [savingManual, setSavingManual] = useState(false);
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  const [pickerPlanId, setPickerPlanId] = useState<string | null>(null);
  const [pickerDiffFilter, setPickerDiffFilter] = useState<'all' | DifficultyLevel>('all');

  useEffect(() => {
    if (!userEditedStartRef.current) {
      setStartYear(defaultNextPeriod.year);
      setStartPac(defaultNextPeriod.pac);
    }
  }, [defaultNextPeriod.year, defaultNextPeriod.pac]);

  const defaultTotal = Math.max(1, targetEasy + targetMedium + targetHard);

  const pendingCourses = useMemo(() => getPendingCoursesForPlan(courses), [courses]);
  const inProgressImpacts = useMemo(() => getInProgressPlanImpacts(courses), [courses]);
  const coveredPendingMap = useMemo(() => getCoveredPendingNormCodes(courses), [courses]);
  const importanceMap = useMemo(
    () => analyzePensumImportance(courses, careerName),
    [courses, careerName]
  );
  const unlockMap = useMemo(() => computeCourseUnlockMap(courses), [courses]);

  const formatUnlockLabel = (courseCode: string) => {
    const info = unlockMap.get(normalizeCodeKey(courseCode));
    const pendingDirect = (info?.directCourses ?? []).filter(
      (d) => !d.approved && d.grade < 65
    );
    const pendingTotal = (info?.totalCourses ?? []).filter(
      (d) => !d.approved && d.grade < 65
    );
    const direct = pendingDirect.length;
    const total = pendingTotal.length;
    if (direct === 0) {
      return {
        text: 'Desbloquea: 0',
        title:
          (info?.directCount ?? 0) > 0
            ? 'No quedan clases pendientes por desbloquear directamente'
            : 'Esta clase no es requisito directo de otras clases pendientes',
        hasUnlocks: false,
      };
    }
    const directCodes = pendingDirect.map((d) => d.code).join(', ');
    if (total > direct) {
      return {
        text: `Desbloquea: ${direct} (${total} en cadena)`,
        title: `Desbloquea directamente a: ${directCodes} · Total pendiente en cadena: ${total} clases`,
        hasUnlocks: true,
      };
    }
    return {
      text: `Desbloquea: ${direct} ${direct === 1 ? 'clase' : 'clases'}`,
      title: `Desbloquea directamente a: ${directCodes}`,
      hasUnlocks: true,
    };
  };

  const upcomingPacWindows = useMemo(
    () => getUpcomingPacWindowSuggestions(defaultNextPeriod, 3),
    [defaultNextPeriod]
  );

  const activeManualYearLabel = useMemo(() => {
    const years = Array.from(new Set(upcomingPacWindows.map((w) => w.year)));
    if (years.length === 1) return `Año ${years[0]}`;
    if (years.length > 1) return `Ciclo ${years[0]}–${years[years.length - 1]}`;
    return `Año ${defaultNextPeriod.year}`;
  }, [upcomingPacWindows, defaultNextPeriod.year]);

  const activeManualSlot = upcomingPacWindows[manualSlotIndex] ?? upcomingPacWindows[0];
  const manualYear = activeManualSlot?.year ?? defaultNextPeriod.year;
  const manualPac = activeManualSlot?.pac ?? defaultNextPeriod.pac;

  useEffect(() => {
    if (!activeManualSlot) return;
    const existing = plans.find(
      (p) => p.label.toUpperCase() === activeManualSlot.label.toUpperCase()
    );
    if (!editingManualPlanId && manualSelectedIds.length === 0) {
      setManualStartDate(existing?.periodStartDate || activeManualSlot.periodStartDate);
    }
  }, [activeManualSlot, plans, editingManualPlanId, manualSelectedIds.length]);

  const openWindowSuggestion = useMemo(
    () => upcomingPacWindows.find((item) => item.windowInfo.status === 'open') ?? null,
    [upcomingPacWindows]
  );

  const knownNormCodes = useMemo(
    () => new Set(courses.map((c) => normalizeCodeKey(c.code))),
    [courses]
  );

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const pendingNormSet = useMemo(
    () => new Set(pendingCourses.map((c) => normalizeCodeKey(c.code))),
    [pendingCourses]
  );

  const pendingIdSet = useMemo(
    () => new Set(pendingCourses.map((c) => c.id)),
    [pendingCourses]
  );

  const getPendingCoursesForPeriod = (period: StudyPlanPeriod): CourseRecord[] =>
    period.courseIds
      .map((cid) => courseById.get(cid))
      .filter((c): c is CourseRecord => Boolean(c))
      .filter(
        (c) =>
          !c.approved &&
          c.grade < 65 &&
          !isCourseInProgress(c) &&
          pendingIdSet.has(c.id) &&
          pendingNormSet.has(normalizeCodeKey(c.code))
      );

  const scheduledCourseIds = useMemo(() => {
    const set = new Set<string>();
    plans.forEach((p) =>
      p.courseIds.forEach((id) => {
        if (pendingIdSet.has(id)) set.add(id);
      })
    );
    return set;
  }, [plans, pendingIdSet]);

  const scheduledNormCodes = useMemo(() => {
    const set = new Set<string>();
    plans.forEach((p) =>
      p.courseIds.forEach((id) => {
        if (!pendingIdSet.has(id)) return;
        const c = courseById.get(id);
        if (c && !c.approved && c.grade < 65 && !isCourseInProgress(c)) {
          set.add(normalizeCodeKey(c.code));
        }
      })
    );
    return set;
  }, [plans, courseById, pendingIdSet]);

  const unscheduledPending = useMemo(
    () =>
      pendingCourses.filter(
        (c) => !scheduledCourseIds.has(c.id) && !scheduledNormCodes.has(normalizeCodeKey(c.code))
      ),
    [pendingCourses, scheduledCourseIds, scheduledNormCodes]
  );

  const manualPeriodCount = useMemo(
    () => plans.filter((p) => p.creationMode === 'manual').length,
    [plans]
  );

  const approvedCount = useMemo(
    () => courses.filter((c) => c.approved || c.grade >= 65).length,
    [courses]
  );
  const inProgressCount = inProgressImpacts.length;
  const coveredEquivalentsCount = coveredPendingMap.size;

  const inProgressPeriodLabel = useMemo(() => {
    const withPeriod = inProgressImpacts.find(
      (item) => item.course.approvedPeriod && item.course.approvedPeriod.trim().length > 0
    );
    return withPeriod?.course.approvedPeriod || 'Período Actual';
  }, [inProgressImpacts]);

  const inProgressTotalUv = useMemo(
    () => inProgressImpacts.reduce((sum, item) => sum + item.course.uv, 0),
    [inProgressImpacts]
  );

  // Manual builder computed values
  const manualPeriodLabel = formatPacLabel(manualYear, manualPac);
  const manualWindowInfo = useMemo(
    () => getManualPlanningWindowInfo(manualStartDate),
    [manualStartDate]
  );

  const matchingExistingPlanForManual = useMemo(() => {
    if (editingManualPlanId) {
      return plans.find((p) => p.id === editingManualPlanId) ?? null;
    }
    return plans.find((p) => p.label.toUpperCase() === manualPeriodLabel.toUpperCase()) ?? null;
  }, [editingManualPlanId, plans, manualPeriodLabel]);

  const manualEffectiveOrderIndex = useMemo(() => {
    if (matchingExistingPlanForManual) return matchingExistingPlanForManual.orderIndex;
    const targetSortKey = manualYear * 10 + manualPac;
    const earlierPlans = plans.filter((p) => {
      const parsed = parsePeriodLabel(p.label);
      if (!parsed) return true;
      return parsed.year * 10 + parsed.pac < targetSortKey;
    });
    if (earlierPlans.length === 0) return 0;
    return Math.max(...earlierPlans.map((p) => p.orderIndex)) + 1;
  }, [matchingExistingPlanForManual, plans, manualYear, manualPac]);

  const manualCompletedBefore = useMemo(() => {
    const targetSortKey = manualYear * 10 + manualPac;
    const earlierOrderPlans = plans.filter((p) => {
      if (matchingExistingPlanForManual && p.id === matchingExistingPlanForManual.id) return false;
      const parsed = parsePeriodLabel(p.label);
      if (parsed) {
        return parsed.year * 10 + parsed.pac < targetSortKey;
      }
      return p.orderIndex < manualEffectiveOrderIndex;
    });
    return getCompletedCodesBeforePeriod(
      courses,
      earlierOrderPlans.map((p, idx) => ({ ...p, orderIndex: idx })),
      earlierOrderPlans.length
    );
  }, [courses, plans, matchingExistingPlanForManual, manualYear, manualPac, manualEffectiveOrderIndex]);

  const scheduledInOtherPeriodsMap = useMemo(() => {
    const map = new Map<string, string>();
    const excludeId = matchingExistingPlanForManual?.id ?? null;
    for (const p of plans) {
      if (excludeId && p.id === excludeId) continue;
      for (const cid of p.courseIds) {
        if (!pendingIdSet.has(cid)) continue;
        const c = courseById.get(cid);
        if (c && !c.approved && c.grade < 65 && !isCourseInProgress(c)) {
          map.set(normalizeCodeKey(c.code), p.label);
        }
      }
    }
    return map;
  }, [plans, matchingExistingPlanForManual, courseById, pendingIdSet]);

  useEffect(() => {
    setManualSelectedIds((prev) => {
      const next = prev.filter((id) => pendingIdSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [pendingIdSet]);

  const manualSelectedCourses = useMemo(
    () =>
      manualSelectedIds
        .filter((id) => pendingIdSet.has(id))
        .map((id) => courseById.get(id))
        .filter((c): c is CourseRecord => Boolean(c))
        .filter((c) => !c.approved && c.grade < 65 && !isCourseInProgress(c)),
    [manualSelectedIds, courseById, pendingIdSet]
  );

  const manualSelectedUv = useMemo(
    () => manualSelectedCourses.reduce((sum, c) => sum + c.uv, 0),
    [manualSelectedCourses]
  );

  const manualSelectedStats = useMemo(() => {
    let easy = 0;
    let medium = 0;
    let hard = 0;
    let important = 0;
    let filler = 0;
    for (const c of manualSelectedCourses) {
      if (c.difficulty === 'facil') easy++;
      else if (c.difficulty === 'dificil') hard++;
      else medium++;
      const imp = importanceMap.get(c.id);
      if (imp?.level === 'relleno') filler++;
      else important++;
    }
    return { easy, medium, hard, important, filler };
  }, [manualSelectedCourses, importanceMap]);

  // Eligible course pool strictly scoped to the 3 academic periods of the active year
  const threePeriodPool = useMemo(
    () =>
      getThreePeriodManualCoursePool(courses, plans, upcomingPacWindows, {
        selectedPeriodIndex: manualSlotIndex,
        respectPrerequisites,
        maxUvPerPeriod,
      }),
    [courses, plans, upcomingPacWindows, manualSlotIndex, respectPrerequisites, maxUvPerPeriod]
  );

  const manualFilteredCandidates: ThreePeriodManualCourseItem[] = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return threePeriodPool.items
      .filter((item) => {
        const c = item.course;
        if (manualPeriodSlotFilter !== 'all' && item.earliestPeriodIndex !== manualPeriodSlotFilter) {
          return false;
        }
        if (manualDiffFilter !== 'all' && c.difficulty !== manualDiffFilter) return false;
        if (manualImportanceFilter !== 'all') {
          const level = importanceMap.get(c.id)?.level ?? 'importante';
          if (level !== manualImportanceFilter) return false;
        }
        if (q) {
          const hay = `${c.code} ${c.name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aSelected = manualSelectedIds.includes(a.course.id) ? 0 : 1;
        const bSelected = manualSelectedIds.includes(b.course.id) ? 0 : 1;
        if (aSelected !== bSelected) return aSelected - bSelected;
        const aBlocked = respectPrerequisites && !a.eligibleInSelectedPeriod ? 1 : 0;
        const bBlocked = respectPrerequisites && !b.eligibleInSelectedPeriod ? 1 : 0;
        if (aBlocked !== bBlocked) return aBlocked - bBlocked;
        if (a.earliestPeriodIndex !== b.earliestPeriodIndex) {
          return a.earliestPeriodIndex - b.earliestPeriodIndex;
        }
        const aImp = importanceMap.get(a.course.id)?.level === 'importante' ? 0 : 1;
        const bImp = importanceMap.get(b.course.id)?.level === 'importante' ? 0 : 1;
        if (aImp !== bImp) return aImp - bImp;
        if (a.course.blockOrder !== b.course.blockOrder) {
          return a.course.blockOrder - b.course.blockOrder;
        }
        return a.course.code.localeCompare(b.course.code);
      });
  }, [
    threePeriodPool.items,
    manualPeriodSlotFilter,
    manualDiffFilter,
    manualImportanceFilter,
    manualSearch,
    importanceMap,
    manualSelectedIds,
    respectPrerequisites,
  ]);

  const manualCanSaveNow =
    manualWindowInfo.status === 'open' ||
    manualWindowInfo.status === 'started' ||
    allowEarlyDraftBeforeWindow;

  const selectManualSlot = (slotIdx: 0 | 1 | 2, scrollIntoView = false) => {
    const slot = upcomingPacWindows[slotIdx];
    if (!slot) return;
    const existing = plans.find((p) => p.label.toUpperCase() === slot.label.toUpperCase()) ?? null;
    setBuilderMode('manual');
    setManualSlotIndex(slotIdx);
    setManualFeedback(null);
    setManualSearch('');
    setManualDiffFilter('all');
    setManualImportanceFilter('all');
    setManualPeriodSlotFilter('all');
    if (existing) {
      setEditingManualPlanId(existing.id);
      setManualStartDate(existing.periodStartDate || slot.periodStartDate);
      setManualNotes(existing.notes || '');
      setManualSelectedIds(existing.courseIds.filter((cid) => pendingIdSet.has(cid)));
    } else {
      setEditingManualPlanId(null);
      setManualStartDate(slot.periodStartDate);
      setManualNotes('');
      setManualSelectedIds([]);
    }
    if (scrollIntoView) {
      manualSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openManualBuilderForPac = (year: number, pac: 1 | 2 | 3) => {
    const foundIdx = upcomingPacWindows.findIndex((w) => w.year === year && w.pac === pac);
    selectManualSlot((foundIdx >= 0 ? foundIdx : 0) as 0 | 1 | 2, true);
  };

  const openManualBuilderForExistingPeriod = (period: StudyPlanPeriod) => {
    const foundIdx = upcomingPacWindows.findIndex(
      (w) => w.label.toUpperCase() === period.label.toUpperCase()
    );
    if (foundIdx < 0) return;
    selectManualSlot(foundIdx as 0 | 1 | 2, true);
  };

  const handleToggleManualCourse = (course: CourseRecord) => {
    const alreadySelected = manualSelectedIds.includes(course.id);
    if (alreadySelected) {
      setManualSelectedIds((prev) => prev.filter((id) => id !== course.id));
      return;
    }
    if (manualSelectedIds.length >= 10) return;
    if (manualSelectedCourses.length > 0 && manualSelectedUv + course.uv > maxUvPerPeriod) {
      return;
    }
    if (respectPrerequisites) {
      const unmet = getCourseUnmetPrerequisites(course, manualCompletedBefore, knownNormCodes);
      if (unmet.length > 0) return;
    }
    setManualSelectedIds((prev) => [...prev, course.id]);
  };

  const handleSuggestManualSelection = () => {
    const eligiblePool = threePeriodPool.items
      .filter((item) => {
        if (scheduledInOtherPeriodsMap.has(normalizeCodeKey(item.course.code))) return false;
        if (respectPrerequisites) return item.eligibleInSelectedPeriod;
        return true;
      })
      .map((item) => item.course);
    const suggested = selectCoursesForPeriod(
      eligiblePool,
      defaultTotal,
      targetEasy,
      targetMedium,
      targetHard,
      undefined,
      maxUvPerPeriod
    );
    setManualSelectedIds(suggested.map((c) => c.id));
    setManualFeedback(
      suggested.length > 0
        ? `Se preseleccionaron ${suggested.length} asignaturas de la lista habilitada para ${manualPeriodLabel}. Ajústalas a tu conveniencia antes de guardar.`
        : `No se encontraron asignaturas habilitadas disponibles para sugerir en ${manualPeriodLabel}.`
    );
  };

  const handleSaveManualPeriod = async () => {
    if (!manualCanSaveNow) return;
    setSavingManual(true);
    setManualFeedback(null);
    try {
      const selectedIdSet = new Set(manualSelectedIds);
      const selectedNormSet = new Set(
        manualSelectedCourses.map((c) => normalizeCodeKey(c.code))
      );

      // Remove any course that the user reassigned here from other planned periods
      const otherPlansCleaned = plans
        .filter((p) => !matchingExistingPlanForManual || p.id !== matchingExistingPlanForManual.id)
        .map((p) => ({
          ...p,
          courseIds: p.courseIds.filter((cid) => {
            if (selectedIdSet.has(cid)) return false;
            const c = courseById.get(cid);
            if (c && selectedNormSet.has(normalizeCodeKey(c.code))) return false;
            return true;
          }),
        }));

      const targetTotalCount = Math.max(1, manualSelectedCourses.length || defaultTotal);
      const easyC = manualSelectedCourses.filter((c) => c.difficulty === 'facil').length;
      const medC = manualSelectedCourses.filter((c) => c.difficulty === 'media').length;
      const hardC = manualSelectedCourses.filter((c) => c.difficulty === 'dificil').length;

      const updatedPeriod: GeneratedPeriodDraft = {
        id: matchingExistingPlanForManual?.id || `${manualYear}-${manualPac}PAC-MAN-${Date.now().toString(36)}`,
        label: manualPeriodLabel,
        orderIndex: matchingExistingPlanForManual?.orderIndex ?? manualEffectiveOrderIndex,
        targetTotal: targetTotalCount,
        targetEasy: manualSelectedCourses.length > 0 ? easyC : targetEasy,
        targetMedium: manualSelectedCourses.length > 0 ? medC : targetMedium,
        targetHard: manualSelectedCourses.length > 0 ? hardC : targetHard,
        courseIds: manualSelectedCourses.map((c) => c.id),
        creationMode: 'manual',
        periodStartDate: manualStartDate,
        notes: manualNotes.trim(),
      };

      const combinedDrafts: GeneratedPeriodDraft[] = [
        ...otherPlansCleaned.map((p) => ({
          id: p.id,
          label: p.label,
          orderIndex: p.orderIndex,
          targetTotal: p.targetTotal,
          targetEasy: p.targetEasy,
          targetMedium: p.targetMedium,
          targetHard: p.targetHard,
          courseIds: p.courseIds,
          creationMode: p.creationMode ?? 'auto',
          periodStartDate: p.periodStartDate || '',
          notes: p.notes || '',
        })),
        updatedPeriod,
      ]
        .sort((a, b) => {
          const pa = parsePeriodLabel(a.label);
          const pb = parsePeriodLabel(b.label);
          if (pa && pb) {
            const diff = pa.year * 10 + pa.pac - (pb.year * 10 + pb.pac);
            if (diff !== 0) return diff;
          }
          return a.orderIndex - b.orderIndex;
        })
        .map((draft, idx) => ({
          ...draft,
          orderIndex: idx,
        }));

      await onSaveGeneratedPlan(combinedDrafts);
      setEditingManualPlanId(null);
      setManualSelectedIds([]);
      setManualNotes('');
      setManualFeedback(
        `Período manual ${manualPeriodLabel} guardado (${manualSelectedCourses.length} clases · ${manualSelectedUv} UV).`
      );
    } finally {
      setSavingManual(false);
    }
  };

  const handleCompleteRemainingAutomatically = async () => {
    if (pendingCourses.length === 0) return;
    setCompletingAuto(true);
    setManualFeedback(null);
    try {
      const drafts = completePlanAutomaticallyAfterManual(courses, plans, {
        fallbackStartYear: startYear,
        fallbackStartPac: startPac,
        defaultTotal,
        defaultEasy: targetEasy,
        defaultMedium: targetMedium,
        defaultHard: targetHard,
        respectPrerequisites,
        maxUvPerPeriod,
      });
      await onSaveGeneratedPlan(drafts);
      setConfirmDeleteAll(false);
    } finally {
      setCompletingAuto(false);
    }
  };

  const handleGenerateFullPlan = async () => {
    if (pendingCourses.length === 0) return;
    setGenerating(true);
    setManualFeedback(null);
    try {
      const drafts = generateStudyPlan(courses, {
        startYear,
        startPac,
        defaultTotal,
        defaultEasy: targetEasy,
        defaultMedium: targetMedium,
        defaultHard: targetHard,
        respectPrerequisites,
        maxUvPerPeriod,
      });
      await onSaveGeneratedPlan(drafts);
      setEditingManualPlanId(null);
      setConfirmDeleteAll(false);
    } finally {
      setGenerating(false);
    }
  };

  const handleRefreshExistingPlan = async () => {
    if (pendingCourses.length === 0) return;
    setUpdatingPlan(true);
    try {
      const drafts =
        manualPeriodCount > 0
          ? completePlanAutomaticallyAfterManual(courses, plans, {
              fallbackStartYear: startYear,
              fallbackStartPac: startPac,
              defaultTotal,
              defaultEasy: targetEasy,
              defaultMedium: targetMedium,
              defaultHard: targetHard,
              respectPrerequisites,
              maxUvPerPeriod,
            })
          : refreshStudyPlanKeepingStructure(
              courses,
              plans,
              respectPrerequisites,
              maxUvPerPeriod
            );
      await onSaveGeneratedPlan(drafts);
      setConfirmDeleteAll(false);
    } finally {
      setUpdatingPlan(false);
    }
  };

  const handleDeleteAllConfirm = async () => {
    setDeletingAll(true);
    try {
      await onDeleteAllPlans();
      setEditingManualPlanId(null);
      setManualSelectedIds([]);
      setConfirmDeleteAll(false);
    } finally {
      setDeletingAll(false);
    }
  };

  const handleAddManualPeriod = async () => {
    let year = startYear;
    let pac = startPac;
    if (plans.length > 0) {
      const sorted = [...plans].sort((a, b) => a.orderIndex - b.orderIndex);
      const lastParsed = parsePeriodLabel(sorted[sorted.length - 1].label);
      if (lastParsed) {
        const nxt = nextPac(lastParsed.year, lastParsed.pac);
        year = nxt.year;
        pac = nxt.pac;
      } else {
        for (let i = 0; i < plans.length; i++) {
          const nxt = nextPac(year, pac);
          year = nxt.year;
          pac = nxt.pac;
        }
      }
    }
    const orderIndex = plans.length > 0 ? Math.max(...plans.map((p) => p.orderIndex)) + 1 : 0;
    const label = formatPacLabel(year, pac);
    const id = `${year}-${pac}PAC-${Date.now().toString(36)}`;

    const completedBefore = getCompletedCodesBeforePeriod(courses, plans, orderIndex);
    const eligible = respectPrerequisites
      ? unscheduledPending.filter(
          (c) => getCourseUnmetPrerequisites(c, completedBefore, knownNormCodes).length === 0
        )
      : unscheduledPending;

    const autoSelected = selectCoursesForPeriod(
      eligible,
      defaultTotal,
      targetEasy,
      targetMedium,
      targetHard,
      undefined,
      maxUvPerPeriod
    );

    await onCreatePeriod({
      id,
      label,
      orderIndex,
      targetTotal: defaultTotal,
      targetEasy,
      targetMedium,
      targetHard,
      courseIds: autoSelected.map((c) => c.id),
      creationMode: 'auto',
      periodStartDate: getEstimatedUnahPacStartDate(year, pac),
    });
  };

  const handleUpdateQuota = async (
    period: StudyPlanPeriod,
    field: 'targetEasy' | 'targetMedium' | 'targetHard',
    delta: number
  ) => {
    const nextVal = Math.max(0, Math.min(8, period[field] + delta));
    const nextEasy = field === 'targetEasy' ? nextVal : period.targetEasy;
    const nextMed = field === 'targetMedium' ? nextVal : period.targetMedium;
    const nextHard = field === 'targetHard' ? nextVal : period.targetHard;
    const nextTotal = Math.max(1, Math.min(10, nextEasy + nextMed + nextHard));

    await onUpdatePeriod({
      ...period,
      targetEasy: nextEasy,
      targetMedium: nextMed,
      targetHard: nextHard,
      targetTotal: nextTotal,
    });
  };

  const handleRebalanceSinglePeriod = async (period: StudyPlanPeriod) => {
    const completedBefore = getCompletedCodesBeforePeriod(courses, plans, period.orderIndex);
    const otherScheduledNorm = new Set<string>();
    plans.forEach((p) => {
      if (p.id !== period.id) {
        p.courseIds.forEach((cid) => {
          const item = courseById.get(cid);
          if (item) otherScheduledNorm.add(normalizeCodeKey(item.code));
        });
      }
    });

    const pool = pendingCourses.filter((c) => !otherScheduledNorm.has(normalizeCodeKey(c.code)));
    const eligible = respectPrerequisites
      ? pool.filter(
          (c) => getCourseUnmetPrerequisites(c, completedBefore, knownNormCodes).length === 0
        )
      : pool;

    const chosen = selectCoursesForPeriod(
      eligible,
      period.targetTotal,
      period.targetEasy,
      period.targetMedium,
      period.targetHard,
      undefined,
      maxUvPerPeriod
    );

    await onUpdatePeriod({
      ...period,
      courseIds: chosen.map((c) => c.id),
    });
  };

  const handleRemoveCourseFromPeriod = async (period: StudyPlanPeriod, courseId: string) => {
    await onUpdatePeriod({
      ...period,
      courseIds: period.courseIds.filter((id) => id !== courseId),
    });
  };

  const handleAddCourseToPeriod = async (period: StudyPlanPeriod, courseId: string) => {
    const targetCourse = courseById.get(courseId);
    if (!targetCourse) return;
    if (targetCourse.approved || targetCourse.grade >= 65 || isCourseInProgress(targetCourse)) return;
    if (!pendingIdSet.has(targetCourse.id) || !pendingNormSet.has(normalizeCodeKey(targetCourse.code))) return;
    if (scheduledNormCodes.has(normalizeCodeKey(targetCourse.code))) return;

    const currentPeriodCourses = getPendingCoursesForPeriod(period);
    if (currentPeriodCourses.some((c) => c.id === courseId) || currentPeriodCourses.length >= 10) return;
    const currentUv = currentPeriodCourses.reduce((sum, c) => sum + c.uv, 0);
    if (currentPeriodCourses.length > 0 && currentUv + targetCourse.uv > maxUvPerPeriod) {
      return;
    }

    if (respectPrerequisites) {
      const completedBefore = getCompletedCodesBeforePeriod(courses, plans, period.orderIndex);
      if (getCourseUnmetPrerequisites(targetCourse, completedBefore, knownNormCodes).length > 0) {
        return;
      }
    }

    await onUpdatePeriod({
      ...period,
      courseIds: [...currentPeriodCourses.map((c) => c.id), courseId],
    });
  };

  const handleMoveCourse = async (
    fromPeriod: StudyPlanPeriod,
    courseId: string,
    direction: -1 | 1
  ) => {
    const idx = plans.findIndex((p) => p.id === fromPeriod.id);
    const targetPeriod = plans[idx + direction];
    if (!targetPeriod) return;
    const targetCourses = getPendingCoursesForPeriod(targetPeriod);
    if (targetCourses.length >= 10) return;

    const movingCourse = courseById.get(courseId);
    if (!movingCourse || movingCourse.approved || movingCourse.grade >= 65 || isCourseInProgress(movingCourse)) return;

    const targetUv = targetCourses.reduce((sum, c) => sum + c.uv, 0);
    if (targetCourses.length > 0 && targetUv + movingCourse.uv > maxUvPerPeriod) {
      return;
    }

    if (respectPrerequisites && direction === -1) {
      const targetCompletedBefore = getCompletedCodesBeforePeriod(
        courses,
        plans,
        targetPeriod.orderIndex
      );
      if (
        getCourseUnmetPrerequisites(movingCourse, targetCompletedBefore, knownNormCodes).length > 0
      ) {
        return;
      }
    }

    await onUpdatePeriod({
      ...fromPeriod,
      courseIds: fromPeriod.courseIds.filter((id) => id !== courseId),
    });
    await onUpdatePeriod({
      ...targetPeriod,
      courseIds: [...targetPeriod.courseIds, courseId],
    });
  };

  const pickerPeriod = plans.find((p) => p.id === pickerPlanId) ?? null;

  if (courses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Necesitas cargar tu pensum primero
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Una vez subas tu pensum (incluyendo asignaturas, talleres, prácticas y unipersonales), la aplicación armará tu ruta respetando requisitos y excluyendo clases aprobadas o en curso.
        </p>
        <button
          type="button"
          onClick={onOpenUploadPensum}
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
        >
          Subir Pensum
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {(approvedCount > 0 || inProgressCount > 0) && (
        <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-emerald-900 dark:text-emerald-200 leading-relaxed">
            <strong>Plan Personal Según Pensum UNAH:</strong> Se excluyeron{' '}
            <strong className="font-mono tabular-nums">{approvedCount}</strong> aprobadas
            {inProgressCount > 0 ? (
              <>
                , <strong className="font-mono tabular-nums">{inProgressCount}</strong> en curso (base activa que desbloquea requisitos al aprobar con &ge; 65%)
              </>
            ) : null}
            {coveredEquivalentsCount > 0 ? (
              <>
                {' '}y <strong className="font-mono tabular-nums">{coveredEquivalentsCount}</strong> equivalencias/electivas ya cubiertas
              </>
            ) : null}
            . Tu plan se ordena por bloques, requisitos y límite máximo de{' '}
            <strong className="font-mono tabular-nums">{maxUvPerPeriod} UV</strong> con las{' '}
            <strong className="font-mono tabular-nums">{pendingCourses.length}</strong> unidades pendientes.
          </p>
        </div>
      )}

      {/* 2-Month Pre-Period Manual Planning Window Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CalendarClock className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Ventana de Planificación Manual ({MANUAL_PLANNING_LEAD_MONTHS} meses antes del período)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Ajusta manualmente tus asignaturas desde {MANUAL_PLANNING_LEAD_MONTHS} meses antes del inicio de cada PAC según tu horario y conveniencia, manteniendo siempre disponible la generación automática.
              </p>
            </div>
          </div>
          {openWindowSuggestion && (
            <button
              type="button"
              onClick={() =>
                openManualBuilderForPac(
                  openWindowSuggestion.year,
                  openWindowSuggestion.pac
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <PencilLine className="w-3.5 h-3.5" />
              Planificar {openWindowSuggestion.label}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-3">
          {upcomingPacWindows.map((item) => {
            const existingForPac = plans.find(
              (p) => p.label.toUpperCase() === item.label.toUpperCase()
            );
            const isOpen = item.windowInfo.status === 'open';
            return (
              <div
                key={item.label}
                className="py-2.5 md:py-0 md:px-4 first:md:pl-0 last:md:pr-0 flex flex-col justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {item.label}
                    </span>
                    <span
                      className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                        isOpen
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.windowInfo.status === 'started'
                            ? 'text-slate-500 dark:text-slate-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {isOpen
                        ? 'Ventana abierta'
                        : item.windowInfo.status === 'started'
                          ? 'En curso'
                          : `Abre en ${item.windowInfo.daysUntilWindowOpen} d`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Inicio: {formatShortSpanishDate(item.periodStartDate)} · Ajuste desde{' '}
                    {formatShortSpanishDate(item.windowInfo.windowOpenDate)}
                  </p>
                  {existingForPac && getPendingCoursesForPeriod(existingForPac).length > 0 && (
                    <p className="text-[11px] text-sky-700 dark:text-sky-400 font-medium tabular-nums">
                      {existingForPac.creationMode === 'manual' ? 'Manual' : 'Automático'} ·{' '}
                      {getPendingCoursesForPeriod(existingForPac).length} clases asignadas
                    </p>
                  )}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => openManualBuilderForPac(item.year, item.pac)}
                    className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    {existingForPac
                      ? 'Ajustar manualmente'
                      : isOpen
                        ? 'Crear plan manual ahora'
                        : 'Preparar borrador manual'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active In-Progress Period Foundation Card */}
      {inProgressImpacts.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-sky-100 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <BookOpenCheck className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Período Actual En Curso ({inProgressPeriodLabel}) — Base del Plan
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Estas clases están cursándose ahora en Campus Virtual. Al proyectar &ge; 65% desbloquean sus requisitos para{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {formatPacLabel(startYear, startPac)}
                  </strong>{' '}
                  y cubren automáticamente sus equivalencias en el pensum.
                </p>
              </div>
            </div>
            <div className="text-xs font-mono tabular-nums text-sky-900 dark:text-sky-300 font-semibold">
              {inProgressCount} clases · {inProgressTotalUv} UV
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-slate-100 dark:bg-slate-800">
            {inProgressImpacts.map((impact) => {
              const { course, unlocksPendingCodes, coversEquivalentLabels, passingProjected } =
                impact;
              const hasPoints = course.grade > 0;
              return (
                <div
                  key={course.id}
                  className="bg-white dark:bg-slate-900 px-5 py-3.5 space-y-1"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {course.name}
                    </p>
                    <div className="flex items-baseline gap-2 shrink-0">
                      <span className="text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {hasPoints ? `${course.grade}% (${course.grade} pts)` : '0 pts'}
                      </span>
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap ${
                          !hasPoints
                            ? 'text-slate-500 dark:text-slate-400'
                            : passingProjected
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {!hasPoints
                          ? 'Desbloquea base'
                          : passingProjected
                            ? '≥ 65% Desbloquea'
                            : '< 65% En riesgo'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs flex-wrap">
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {course.code}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {course.uv} UV
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <DifficultyText difficulty={course.difficulty} showIcon={false} />
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    {(() => {
                      const unlockMeta = formatUnlockLabel(course.code);
                      return (
                        <span
                          title={unlockMeta.title}
                          className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                            unlockMeta.hasUnlocks
                              ? 'font-semibold text-indigo-700 dark:text-indigo-300'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <GitBranch className="w-3 h-3 shrink-0" />
                          {unlockMeta.text}
                        </span>
                      );
                    })()}
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[230px]">
                      <strong className="font-semibold text-slate-800 dark:text-slate-100">
                        {course.instructorName?.trim()
                          ? formatInstructorAsLic(course.instructorName)
                          : 'Docente: Por sincronizar'}
                      </strong>
                    </span>
                  </div>
                  {coversEquivalentLabels.length > 0 && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Cubre equivalencia pensum: {coversEquivalentLabels.join(', ')}
                    </p>
                  )}
                  {unlocksPendingCodes.length > 0 && (
                    <p className="text-[11px] text-sky-700 dark:text-sky-400">
                      {passingProjected
                        ? `Desbloquea en próximo PAC: ${unlocksPendingCodes.join(', ')}`
                        : `Requiere llegar a 65% para desbloquear: ${unlocksPendingCodes.join(', ')}`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Period Generator & Manual Builder Section */}
      <section
        ref={manualSectionRef}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Configurador de Plan de Estudio por Período (PAC)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Elige entre generar tu ruta automáticamente o armar manualmente cada período desde 2 meses antes de iniciar, respetando requisitos y límite de UV.
            </p>
          </div>

          {/* Interactive Mode Switcher: Automatic vs Manual (2 months ahead) */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div
              className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
              role="tablist"
              aria-label="Modo de planificación"
            >
              <button
                type="button"
                role="tab"
                aria-selected={builderMode === 'auto'}
                onClick={() => setBuilderMode('auto')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  builderMode === 'auto'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Plan Automático
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={builderMode === 'manual'}
                onClick={() => selectManualSlot(manualSlotIndex, false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  builderMode === 'manual'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <PencilLine className="w-3.5 h-3.5" />
                Plan Manual (2 meses antes)
              </button>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {pendingCourses.length}
              </strong>{' '}
              unidades por cursar
            </div>
          </div>
        </div>

        {builderMode === 'auto' ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-nowrap lg:items-end gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
              <div className="col-span-2 sm:col-span-1 lg:w-44 lg:shrink-0">
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1 whitespace-nowrap">
                  Período inicial
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={2025}
                    max={2035}
                    value={startYear}
                    onChange={(e) => {
                      userEditedStartRef.current = true;
                      setStartYear(Number(e.target.value) || defaultNextPeriod.year);
                    }}
                    className="w-[66px] px-2 py-1.5 text-[11px] font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  />
                  <select
                    value={startPac}
                    onChange={(e) => {
                      userEditedStartRef.current = true;
                      setStartPac(Number(e.target.value) as 1 | 2 | 3);
                    }}
                    className="flex-1 min-w-[74px] px-2 py-1.5 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                  >
                    <option value={1}>I PAC</option>
                    <option value={2}>II PAC</option>
                    <option value={3}>III PAC</option>
                  </select>
                </div>
              </div>

              <div className="col-span-2 sm:col-span-2 lg:flex-1 lg:min-w-[165px]">
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1 whitespace-nowrap">
                  Límite UV / período
                </label>
                <select
                  value={maxUvPerPeriod}
                  onChange={(e) =>
                    setMaxUvPerPeriod(Number(e.target.value) || DEFAULT_UNAH_MAX_UV_PER_PERIOD)
                  }
                  className="w-full px-2 py-1.5 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                >
                  {UV_LIMIT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:w-[104px] lg:shrink-0">
                <label className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1 whitespace-nowrap">
                  Fáciles
                </label>
                <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setTargetEasy(Math.max(0, targetEasy - 1))}
                    className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    -
                  </button>
                  <span className="flex-1 text-center text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {targetEasy}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTargetEasy(Math.min(6, targetEasy + 1))}
                    className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="lg:w-[104px] lg:shrink-0">
                <label className="block text-[11px] font-semibold text-amber-700 dark:text-amber-400 mb-1 whitespace-nowrap">
                  Medias
                </label>
                <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setTargetMedium(Math.max(0, targetMedium - 1))}
                    className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    -
                  </button>
                  <span className="flex-1 text-center text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {targetMedium}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTargetMedium(Math.min(6, targetMedium + 1))}
                    className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="lg:w-[104px] lg:shrink-0">
                <label className="block text-[11px] font-semibold text-rose-700 dark:text-rose-400 mb-1 whitespace-nowrap">
                  Difíciles
                </label>
                <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setTargetHard(Math.max(0, targetHard - 1))}
                    className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    -
                  </button>
                  <span className="flex-1 text-center text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {targetHard}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTargetHard(Math.min(6, targetHard + 1))}
                    className="px-2 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="col-span-2 sm:col-span-3 lg:w-auto lg:shrink-0 flex flex-col justify-end">
                <div className="text-[11px] text-slate-600 dark:text-slate-300 mb-1 tabular-nums whitespace-nowrap">
                  Meta:{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {defaultTotal} clases
                  </strong>
                </div>
                <button
                  type="button"
                  disabled={generating || pendingCourses.length === 0}
                  onClick={handleGenerateFullPlan}
                  className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  {generating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  Generar Plan
                </button>
              </div>
            </div>

            {manualPeriodCount > 0 && unscheduledPending.length > 0 && (
              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-slate-600 dark:text-slate-300">
                  Tienes <strong className="font-mono">{manualPeriodCount}</strong>{' '}
                  {manualPeriodCount === 1 ? 'período manual' : 'períodos manuales'} guardado
                  {manualPeriodCount === 1 ? '' : 's'}. Puedes completar el resto de tus clases pendientes automáticamente sin alterar tus ajustes manuales.
                </p>
                <button
                  type="button"
                  disabled={completingAuto}
                  onClick={handleCompleteRemainingAutomatically}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {completingAuto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Completar resto automáticamente
                </button>
              </div>
            )}
          </>
        ) : (
          /* Manual Period Builder (strictly 3 academic periods covering the active year) */
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <strong className="text-slate-900 dark:text-slate-100">
                  Plan Manual · {activeManualYearLabel} (3 períodos habilitados)
                </strong>{' '}
                — La lista habilitada muestra únicamente las{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {threePeriodPool.items.length}
                </strong>{' '}
                asignaturas elegibles para los 3 períodos de este año
                {threePeriodPool.excludedFutureCount > 0 ? (
                  <>
                    {' '}
                    ({threePeriodPool.excludedFutureCount} de años posteriores ocultas).
                  </>
                ) : (
                  '.'
                )}
              </div>
              {editingManualPlanId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingManualPlanId(null);
                    setManualSelectedIds([]);
                    setManualNotes('');
                    setManualFeedback(null);
                  }}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                >
                  Restablecer selección
                </button>
              )}
            </div>

            {/* 3-Period Annual Selector (Strictly the 3 PACs of the current planning year) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {upcomingPacWindows.map((slot, idx) => {
                const slotIdx = idx as 0 | 1 | 2;
                const isActive = manualSlotIndex === slotIdx;
                const savedForSlot = plans.find(
                  (p) => p.label.toUpperCase() === slot.label.toUpperCase()
                );
                const savedPending = savedForSlot ? getPendingCoursesForPeriod(savedForSlot) : [];
                const savedUv = savedPending.reduce((sum, c) => sum + c.uv, 0);
                const isOpen = slot.windowInfo.status === 'open';

                return (
                  <button
                    key={slot.label}
                    type="button"
                    onClick={() => selectManualSlot(slotIdx, false)}
                    className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                      isActive
                        ? 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-400 dark:border-sky-600'
                        : 'bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {idx + 1}. {slot.label}
                      </span>
                      <span
                        className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                          isOpen
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isOpen ? 'Abierta' : formatShortSpanishDate(slot.windowInfo.windowOpenDate)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {savedForSlot && savedPending.length > 0
                        ? `${savedPending.length} clases · ${savedUv} UV (${savedForSlot.creationMode === 'manual' ? 'Manual' : 'Auto'})`
                        : `${threePeriodPool.countByPeriod[slotIdx]} clases se habilitan aquí`}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Selected Period Start Date, UV Limit & Convenience Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Inicio de {manualPeriodLabel}
                </label>
                <input
                  type="date"
                  value={manualStartDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setManualStartDate(e.target.value);
                      setManualFeedback(null);
                    }
                  }}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Límite UV / período
                </label>
                <select
                  value={maxUvPerPeriod}
                  onChange={(e) =>
                    setMaxUvPerPeriod(Number(e.target.value) || DEFAULT_UNAH_MAX_UV_PER_PERIOD)
                  }
                  className="w-full px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                >
                  {UV_LIMIT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nota de conveniencia (opcional)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Ej. Horario nocturno, carga ligera..."
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 rounded-lg"
                />
              </div>
            </div>

            {/* 2-Month Anticipation Window Status Bar */}
            <div
              className={`rounded-lg border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                manualWindowInfo.status === 'open'
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                  : manualWindowInfo.status === 'upcoming'
                    ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold tabular-nums">
                  Apertura recomendada (2 meses antes):{' '}
                  {formatShortSpanishDate(manualWindowInfo.windowOpenDate)} ·{' '}
                  {manualWindowInfo.statusLabel}
                </p>
                <p className="text-[11px] opacity-90">
                  {manualWindowInfo.status === 'open'
                    ? `Estás dentro de los 2 meses previos al inicio de ${manualPeriodLabel} (${formatShortSpanishDate(manualWindowInfo.periodStartDate)}). Ajusta tu matrícula a conveniencia.`
                    : manualWindowInfo.status === 'upcoming'
                      ? `La ventana estándar de 2 meses antes abre el ${formatShortSpanishDate(manualWindowInfo.windowOpenDate)}. Activa el borrador anticipado si deseas planificar ${manualPeriodLabel} ahora.`
                      : `La fecha estimada de inicio (${formatShortSpanishDate(manualWindowInfo.periodStartDate)}) ya pasó. Puedes actualizar la fecha si el calendario UNAH cambió.`}
                </p>
              </div>

              {manualWindowInfo.status === 'upcoming' && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={allowEarlyDraftBeforeWindow}
                    onChange={(e) => setAllowEarlyDraftBeforeWindow(e.target.checked)}
                    className="rounded border-amber-400 text-slate-900 focus:ring-slate-900"
                  />
                  <span>Habilitar borrador anticipado</span>
                </label>
              )}
            </div>

            {/* Live Selection Summary + Quick Actions */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Seleccionadas para {manualPeriodLabel}:{' '}
                  <span className="font-mono">{manualSelectedCourses.length}</span>
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span
                  className={`font-mono font-semibold ${
                    manualSelectedUv > maxUvPerPeriod
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {manualSelectedUv}/{maxUvPerPeriod} UV
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  Fáciles: {manualSelectedStats.easy}
                </span>
                <span className="text-amber-700 dark:text-amber-400">
                  Medias: {manualSelectedStats.medium}
                </span>
                <span className="text-rose-700 dark:text-rose-400">
                  Difíciles: {manualSelectedStats.hard}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span className="text-indigo-700 dark:text-indigo-300">
                  Importantes: {manualSelectedStats.important}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Relleno: {manualSelectedStats.filler}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSuggestManualSelection}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Sugerir base
                </button>
                {manualSelectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualSelectedIds([])}
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Limpiar selección
                  </button>
                )}
              </div>
            </div>

            {/* Search & Filters for the 3-Period Enabled Course List */}
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={manualSearch}
                  onChange={(e) => setManualSearch(e.target.value)}
                  placeholder="Buscar en la lista habilitada de 3 períodos por código o nombre..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 rounded-lg"
                />
              </div>

              <select
                value={manualPeriodSlotFilter === 'all' ? 'all' : String(manualPeriodSlotFilter)}
                onChange={(e) => {
                  const val = e.target.value;
                  setManualPeriodSlotFilter(
                    val === 'all' ? 'all' : (Number(val) as 0 | 1 | 2)
                  );
                }}
                aria-label="Filtrar por período habilitado del año"
                className="px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                <option value="all">
                  Los 3 períodos ({threePeriodPool.items.length})
                </option>
                {upcomingPacWindows.map((slot, idx) => (
                  <option key={slot.label} value={String(idx)}>
                    Desde {slot.label} ({threePeriodPool.countByPeriod[idx as 0 | 1 | 2]})
                  </option>
                ))}
              </select>

              <select
                value={manualDiffFilter}
                onChange={(e) =>
                  setManualDiffFilter(e.target.value as 'all' | DifficultyLevel)
                }
                aria-label="Filtrar por dificultad"
                className="px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                <option value="all">Todas las dificultades</option>
                <option value="facil">Solo Fáciles</option>
                <option value="media">Solo Medias</option>
                <option value="dificil">Solo Difíciles</option>
              </select>

              <select
                value={manualImportanceFilter}
                onChange={(e) =>
                  setManualImportanceFilter(e.target.value as 'all' | CourseImportanceLevel)
                }
                aria-label="Filtrar por importancia"
                className="px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              >
                <option value="all">Toda importancia</option>
                <option value="importante">Importantes de la carrera</option>
                <option value="relleno">De relleno / General</option>
              </select>
            </div>

            {/* Interactive 3-Period Enabled Course Checklist */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg max-h-[360px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {manualFilteredCandidates.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No hay asignaturas habilitadas en los 3 períodos de {activeManualYearLabel} que coincidan con estos filtros.
                </div>
              ) : (
                manualFilteredCandidates.map((item) => {
                  const course = item.course;
                  const isSelected = manualSelectedIds.includes(course.id);
                  const unmet = item.unmetForSelectedPeriod;
                  const blockedByPrereq = !isSelected && respectPrerequisites && unmet.length > 0;
                  const exceedsUv =
                    !isSelected &&
                    manualSelectedCourses.length > 0 &&
                    manualSelectedUv + course.uv > maxUvPerPeriod;
                  const assignedOtherLabel = scheduledInOtherPeriodsMap.get(
                    normalizeCodeKey(course.code)
                  );
                  const imp = importanceMap.get(course.id);
                  const disabled = blockedByPrereq || exceedsUv;

                  return (
                    <label
                      key={course.id}
                      className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'bg-sky-50/70 dark:bg-sky-950/30'
                          : disabled
                            ? 'opacity-65 bg-slate-50/40 dark:bg-slate-900/40 cursor-not-allowed'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={disabled}
                          onChange={() => handleToggleManualCourse(course)}
                          className="mt-1 rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-600 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs flex-wrap">
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {course.code}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {course.uv} UV
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              Bloque {course.blockOrder}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <DifficultyText difficulty={course.difficulty} showIcon={false} />
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            {imp?.level === 'relleno' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                <Layers className="w-3 h-3 shrink-0" />
                                Relleno / General
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                                <Target className="w-3 h-3 shrink-0" />
                                Importante
                              </span>
                            )}
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            {(() => {
                              const unlockMeta = formatUnlockLabel(course.code);
                              return (
                                <span
                                  title={unlockMeta.title}
                                  className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                                    unlockMeta.hasUnlocks
                                      ? 'font-semibold text-indigo-700 dark:text-indigo-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  <GitBranch className="w-3 h-3 shrink-0" />
                                  {unlockMeta.text}
                                </span>
                              );
                            })()}
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              Habilitada desde {item.earliestPeriodLabel}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                            {course.name}
                          </p>
                          {unmet.length > 0 && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                              Para llevarla en {manualPeriodLabel} requiere antes: {unmet.join(', ')} (disponible en {item.earliestPeriodLabel})
                            </p>
                          )}
                          {assignedOtherLabel && !isSelected && (
                            <p className="text-[11px] text-sky-700 dark:text-sky-400 mt-0.5">
                              Actualmente en {assignedOtherLabel} (si la seleccionas se moverá a {manualPeriodLabel})
                            </p>
                          )}
                          {exceedsUv && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                              Excede el límite de {maxUvPerPeriod} UV ({manualSelectedUv + course.uv} UV)
                            </p>
                          )}
                        </div>
                      </div>

                      <span className="text-[11px] font-semibold whitespace-nowrap shrink-0">
                        {isSelected ? (
                          <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400">
                            <Check className="w-3.5 h-3.5" />
                            En {manualPeriodLabel}
                          </span>
                        ) : blockedByPrereq ? (
                          <span className="text-amber-700 dark:text-amber-400">
                            Desde {item.earliestPeriodLabel.replace(/^\d{4}\s*-\s*/, '')}
                          </span>
                        ) : exceedsUv ? (
                          <span className="text-rose-600 dark:text-rose-400">Sin cupo UV</span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">Habilitada</span>
                        )}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            {manualFeedback && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                {manualFeedback}
              </p>
            )}

            {/* Manual Builder Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {matchingExistingPlanForManual
                  ? `Al guardar se actualizará el período ${manualPeriodLabel} como plan manual sin sobrescribir tus otros períodos.`
                  : `Al guardar se añadirá ${manualPeriodLabel} como período manual ordenado cronológicamente.`}
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {plans.length > 0 && unscheduledPending.length > 0 && (
                  <button
                    type="button"
                    disabled={completingAuto}
                    onClick={handleCompleteRemainingAutomatically}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {completingAuto ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5" />
                    )}
                    Completar resto en automático
                  </button>
                )}

                <button
                  type="button"
                  disabled={savingManual || !manualCanSaveNow || manualSelectedCourses.length === 0}
                  onClick={handleSaveManualPeriod}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                >
                  {savingManual ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  {matchingExistingPlanForManual
                    ? `Guardar cambios de ${manualPeriodLabel}`
                    : `Guardar Período Manual (${manualSelectedCourses.length})`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Shared Prerequisites & Plan Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer min-w-0">
            <input
              type="checkbox"
              checked={respectPrerequisites}
              onChange={(e) => setRespectPrerequisites(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-slate-900 focus:ring-slate-900 shrink-0"
            />
            <span>Respetar requisitos, bloques del pensum y práctica final</span>
          </label>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
            {plans.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={updatingPlan || pendingCourses.length === 0}
                  onClick={handleRefreshExistingPlan}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {updatingPlan ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  {manualPeriodCount > 0 ? 'Actualizar resto auto' : 'Actualizar Plan'}
                </button>

                {confirmDeleteAll ? (
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={handleDeleteAllConfirm}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {deletingAll && <Loader2 className="w-3 h-3 animate-spin" />}
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(false)}
                      className="px-2 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    Eliminar Plan
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleAddManualPeriod}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-3 h-3" />
              Agregar Período Auto
            </button>
          </div>
        </div>
      </section>

      {/* Unscheduled pending classes notice */}
      {unscheduledPending.length > 0 && plans.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-300">
          <span>
            Tienes <strong className="font-mono">{unscheduledPending.length}</strong> unidades pendientes sin asignar todavía.
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRefreshExistingPlan}
              className="font-semibold underline hover:text-amber-950 dark:hover:text-amber-200"
            >
              {manualPeriodCount > 0
                ? 'Completar períodos restantes automáticamente'
                : 'Reajustar todo el plan con requisitos'}
            </button>
            <button
              type="button"
              onClick={handleAddManualPeriod}
              className="font-semibold underline hover:text-amber-950 dark:hover:text-amber-200"
            >
              Crear siguiente período con ellas
            </button>
          </div>
        </div>
      )}

      {/* Planned Periods Grid */}
      {plans.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tu plan de estudio está listo para armarse
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
            Usa <strong>Plan Automático</strong> para generar todos tus períodos desde{' '}
            <strong>{formatPacLabel(startYear, startPac)}</strong> o cambia a{' '}
            <strong>Plan Manual (2 meses antes)</strong> para escoger tus clases a conveniencia para cada período.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {plans.map((period, pIdx) => {
            const assignedCourses = getPendingCoursesForPeriod(period);

            const totalUv = assignedCourses.reduce((s, c) => s + c.uv, 0);
            const easyCount = assignedCourses.filter((c) => c.difficulty === 'facil').length;
            const medCount = assignedCourses.filter((c) => c.difficulty === 'media').length;
            const hardCount = assignedCourses.filter((c) => c.difficulty === 'dificil').length;
            const exceedsUv = totalUv > maxUvPerPeriod;

            const completedBefore = getCompletedCodesBeforePeriod(
              courses,
              plans,
              period.orderIndex
            );

            const prevPeriod = pIdx > 0 ? plans[pIdx - 1] : null;
            const prevCompletedBefore = prevPeriod
              ? getCompletedCodesBeforePeriod(courses, plans, prevPeriod.orderIndex)
              : null;

            const parsedPeriod = parsePeriodLabel(period.label);
            const effectiveStartDate =
              period.periodStartDate ||
              (parsedPeriod
                ? getEstimatedUnahPacStartDate(parsedPeriod.year, parsedPeriod.pac)
                : '');
            const periodWindow = effectiveStartDate
              ? getManualPlanningWindowInfo(effectiveStartDate)
              : null;
            const isManual = period.creationMode === 'manual';

            return (
              <section
                key={period.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {period.label}
                        </h3>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap ${
                            isManual
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isManual ? 'Manual' : 'Automático'}
                        </span>
                      </div>

                      <p
                        className={`text-xs tabular-nums mt-0.5 ${
                          exceedsUv
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {assignedCourses.length} de {period.targetTotal} unidades · {totalUv}/{maxUvPerPeriod} UV
                        {exceedsUv ? ' (excede límite)' : ''}
                      </p>

                      {periodWindow && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          Inicio: {formatShortSpanishDate(periodWindow.periodStartDate)} · Ajuste 2 meses antes:{' '}
                          <span
                            className={
                              periodWindow.status === 'open'
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : ''
                            }
                          >
                            {formatShortSpanishDate(periodWindow.windowOpenDate)}
                            {periodWindow.status === 'open' ? ' (abierta)' : ''}
                          </span>
                        </p>
                      )}

                      {period.notes?.trim() && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                          Nota: {period.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {upcomingPacWindows.some(
                        (w) => w.label.toUpperCase() === period.label.toUpperCase()
                      ) && (
                        <button
                          type="button"
                          onClick={() => openManualBuilderForExistingPeriod(period)}
                          title="Editar manualmente las clases, fecha y notas de este período del año en curso"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-lg whitespace-nowrap"
                        >
                          <PencilLine className="w-3 h-3" />
                          Editar manual
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRebalanceSinglePeriod(period)}
                        title="Auto-llenar este período según su meta, requisitos y límite de UV"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Auto-llenar
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePeriod(period.id)}
                        aria-label={`Eliminar ${period.label}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Per-period Easy / Medium / Hard interactive quotas */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                    <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Fáciles: {easyCount}/{period.targetEasy}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetEasy', -1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetEasy', 1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        Medias: {medCount}/{period.targetMedium}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetMedium', -1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetMedium', 1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                        Difíciles: {hardCount}/{period.targetHard}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetHard', -1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateQuota(period, 'targetHard', 1)}
                        className="px-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Assigned Courses List */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                  {assignedCourses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      Período sin asignaturas. Usa &ldquo;Editar manual&rdquo;, &ldquo;Agregar unidad&rdquo; o &ldquo;Auto-llenar&rdquo;.
                    </div>
                  ) : (
                    assignedCourses.map((course) => {
                      const unmet = getCourseUnmetPrerequisites(
                        course,
                        completedBefore,
                        knownNormCodes
                      );
                      const blockedMoveUp =
                        respectPrerequisites &&
                        prevCompletedBefore !== null &&
                        getCourseUnmetPrerequisites(
                          course,
                          prevCompletedBefore,
                          knownNormCodes
                        ).length > 0;
                      const imp = importanceMap.get(course.id);

                      return (
                        <div
                          key={course.id}
                          className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs flex-wrap">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {course.code}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {course.uv} UV
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {getCourseTypeLabel(course.courseType)}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                              <DifficultyText difficulty={course.difficulty} showIcon={true} />
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                              <span
                                className={`text-[11px] font-medium ${
                                  imp?.level === 'relleno'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-indigo-700 dark:text-indigo-300'
                                }`}
                              >
                                {imp?.level === 'relleno' ? 'Relleno' : 'Importante'}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                              {(() => {
                                const unlockMeta = formatUnlockLabel(course.code);
                                return (
                                  <span
                                    title={unlockMeta.title}
                                    className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                                      unlockMeta.hasUnlocks
                                        ? 'font-semibold text-indigo-700 dark:text-indigo-300'
                                        : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    <GitBranch className="w-3 h-3 shrink-0" />
                                    {unlockMeta.text}
                                  </span>
                                );
                              })()}
                            </div>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                              {course.name}
                            </p>
                            {unmet.length > 0 && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Falta requisito previo: {unmet.join(', ')}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {pIdx > 0 && (
                              <button
                                type="button"
                                disabled={blockedMoveUp}
                                onClick={() => handleMoveCourse(period, course.id, -1)}
                                title={
                                  blockedMoveUp
                                    ? 'No se puede adelantar: faltan requisitos previos en el período anterior'
                                    : 'Mover al período anterior'
                                }
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 disabled:opacity-30 disabled:cursor-not-allowed rounded"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {pIdx < plans.length - 1 && (
                              <button
                                type="button"
                                onClick={() => handleMoveCourse(period, course.id, 1)}
                                title="Mover al siguiente período"
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveCourseFromPeriod(period, course.id)}
                              title="Quitar del período"
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerPlanId(period.id);
                      setPickerDiffFilter('all');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar unidad pendiente a {period.label}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Course Picker Modal (Excludes approved, in_progress, covered equivalents, and already scheduled courses) */}
      {pickerPeriod && (() => {
        const pickerAssigned = getPendingCoursesForPeriod(pickerPeriod);
        const pickerCurrentUv = pickerAssigned.reduce((sum, c) => sum + c.uv, 0);
        const pickerCompletedBefore = getCompletedCodesBeforePeriod(
          courses,
          plans,
          pickerPeriod.orderIndex
        );

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[80vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Agregar Unidad Pendiente a {pickerPeriod.label}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Carga actual: {pickerCurrentUv}/{maxUvPerPeriod} UV · Solo muestra asignaturas pendientes sin duplicar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerPlanId(null)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(['all', 'facil', 'media', 'dificil'] as const).map((lvl) => {
                    const availableForLevel = pendingCourses
                      .filter((c) => !scheduledNormCodes.has(normalizeCodeKey(c.code)))
                      .filter((c) => lvl === 'all' || c.difficulty === lvl).length;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setPickerDiffFilter(lvl)}
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                          pickerDiffFilter === lvl
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {lvl === 'all' ? 'Todas' : lvl === 'facil' ? 'Fáciles' : lvl === 'dificil' ? 'Difíciles' : 'Medias'} ({availableForLevel})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                {pendingCourses
                  .filter((c) => !scheduledNormCodes.has(normalizeCodeKey(c.code)))
                  .filter((c) => pickerDiffFilter === 'all' || c.difficulty === pickerDiffFilter)
                  .map((c) => {
                    const unmet = getCourseUnmetPrerequisites(
                      c,
                      pickerCompletedBefore,
                      knownNormCodes
                    );
                    const exceedsUv =
                      pickerAssigned.length > 0 && pickerCurrentUv + c.uv > maxUvPerPeriod;
                    const blockedByPrereq = respectPrerequisites && unmet.length > 0;
                    const disabled = blockedByPrereq || exceedsUv;

                    return (
                      <div
                        key={c.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs flex-wrap">
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {c.code}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {c.uv} UV
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {getCourseTypeLabel(c.courseType)}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            <DifficultyText difficulty={c.difficulty} />
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            {(() => {
                              const unlockMeta = formatUnlockLabel(c.code);
                              return (
                                <span
                                  title={unlockMeta.title}
                                  className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                                    unlockMeta.hasUnlocks
                                      ? 'font-semibold text-indigo-700 dark:text-indigo-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  <GitBranch className="w-3 h-3 shrink-0" />
                                  {unlockMeta.text}
                                </span>
                              );
                            })()}
                          </div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                            {c.name}
                          </p>
                          {unmet.length > 0 && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                              Requisito pendiente: {unmet.join(', ')}
                            </p>
                          )}
                          {exceedsUv && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                              Excedería el límite de {maxUvPerPeriod} UV ({pickerCurrentUv + c.uv} UV)
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={async () => {
                            await handleAddCourseToPeriod(pickerPeriod, c.id);
                            setPickerPlanId(null);
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shrink-0"
                        >
                          {blockedByPrereq ? 'Bloqueada' : exceedsUv ? 'Sin UV' : 'Agregar'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
