import { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  CircleDot,
  Clock,
  Filter,
  Lock,
  Search,
  Upload,
} from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import {
  evaluateCourseDifficultyAndComplexity,
  getComplexityTierLabel,
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type DifficultyLevel,
  type UserProfile,
} from '../types/academic';

interface CourseDifficultyViewProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  onOpenUploadPensum: () => void;
}

type DifficultyFilter = 'all' | DifficultyLevel;
type StatusFilter = 'all' | 'pending' | 'in_progress' | 'approved';

interface AnalyzedCourseItem {
  course: CourseRecord;
  difficulty: DifficultyLevel;
  score: number;
  tierLabel: string;
  reason: string;
}

const DEGREE_SECTIONS: ReadonlyArray<{
  level: DifficultyLevel;
  title: string;
  subtitle: string;
  accentBorder: string;
  headerBg: string;
  barColor: string;
}> = [
  {
    level: 'facil',
    title: 'Grado Fácil · Baja Complejidad (1–3/10)',
    subtitle: 'Formación general, humanidades introductorias y unidades con menor carga analítica.',
    accentBorder: 'border-emerald-200 dark:border-emerald-900/60',
    headerBg: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    barColor: '#10b981',
  },
  {
    level: 'media',
    title: 'Grado Medio · Complejidad Intermedia (4–6/10)',
    subtitle: 'Materias disciplinares, talleres aplicados y bloques con exigencia progresiva.',
    accentBorder: 'border-amber-200 dark:border-amber-900/60',
    headerBg: 'bg-amber-50/70 dark:bg-amber-950/30',
    barColor: '#f59e0b',
  },
  {
    level: 'dificil',
    title: 'Grado Difícil · Alta Complejidad (7–10/10)',
    subtitle: 'Asignaturas cuantitativas avanzadas, clínicas, prácticas y alta carga de requisitos.',
    accentBorder: 'border-rose-200 dark:border-rose-900/60',
    headerBg: 'bg-rose-50/70 dark:bg-rose-950/30',
    barColor: '#e11d48',
  },
];

function isGenericReason(reason?: string): boolean {
  const r = (reason || '').trim().toLowerCase();
  return (
    !r ||
    r.includes('agregada al pensum') ||
    r.includes('pendiente de análisis') ||
    r.includes('evaluación base del plan') ||
    r.includes('registrada en forma 03') ||
    r.includes('detectada desde historial')
  );
}

export function CourseDifficultyView({
  profile,
  courses,
  onOpenUploadPensum,
}: CourseDifficultyViewProps) {
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  // Ensure every course carries faithful, non-editable difficulty & complexity classification
  const analyzedCourses = useMemo<AnalyzedCourseItem[]>(() => {
    return courses.map((course) => {
      const hasCustomAnalysis =
        (course.difficulty === 'facil' ||
          course.difficulty === 'media' ||
          course.difficulty === 'dificil') &&
        Number.isFinite(course.difficultyScore) &&
        course.difficultyScore >= 1 &&
        course.difficultyScore <= 10 &&
        !isGenericReason(course.difficultyReason);

      const resolved = hasCustomAnalysis
        ? {
            difficulty: course.difficulty,
            difficultyScore: Math.round(course.difficultyScore),
            difficultyReason: course.difficultyReason,
          }
        : evaluateCourseDifficultyAndComplexity({
            code: course.code,
            name: course.name,
            uv: course.uv,
            blockOrder: course.blockOrder,
            prerequisites: course.prerequisites,
            courseType: course.courseType,
          });

      return {
        course,
        difficulty: resolved.difficulty,
        score: resolved.difficultyScore,
        tierLabel: getComplexityTierLabel(resolved.difficultyScore),
        reason: resolved.difficultyReason,
      };
    });
  }, [courses]);

  const summary = useMemo(() => {
    const groups: Record<
      DifficultyLevel,
      {
        count: number;
        uv: number;
        approved: number;
        inProgress: number;
        pending: number;
        scoreSum: number;
      }
    > = {
      facil: { count: 0, uv: 0, approved: 0, inProgress: 0, pending: 0, scoreSum: 0 },
      media: { count: 0, uv: 0, approved: 0, inProgress: 0, pending: 0, scoreSum: 0 },
      dificil: { count: 0, uv: 0, approved: 0, inProgress: 0, pending: 0, scoreSum: 0 },
    };

    let totalUv = 0;
    let totalScore = 0;

    for (const item of analyzedCourses) {
      const bucket = groups[item.difficulty];
      bucket.count += 1;
      bucket.uv += item.course.uv || 0;
      bucket.scoreSum += item.score;
      totalUv += item.course.uv || 0;
      totalScore += item.score;

      if (item.course.approved) {
        bucket.approved += 1;
      } else if (isCourseInProgress(item.course)) {
        bucket.inProgress += 1;
      } else {
        bucket.pending += 1;
      }
    }

    const total = analyzedCourses.length;
    const avgScore = total > 0 ? totalScore / total : 0;

    return {
      total,
      totalUv,
      avgScore,
      groups,
      pct: {
        facil: total > 0 ? (groups.facil.count / total) * 100 : 0,
        media: total > 0 ? (groups.media.count / total) * 100 : 0,
        dificil: total > 0 ? (groups.dificil.count / total) * 100 : 0,
      },
    };
  }, [analyzedCourses]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analyzedCourses
      .filter((item) => {
        if (difficultyFilter !== 'all' && item.difficulty !== difficultyFilter) return false;
        const inProg = isCourseInProgress(item.course);
        if (statusFilter === 'approved' && !item.course.approved) return false;
        if (statusFilter === 'in_progress' && !inProg) return false;
        if (statusFilter === 'pending' && (item.course.approved || inProg)) return false;
        if (q) {
          const hay = `${item.course.code} ${item.course.name} ${item.reason} ${item.tierLabel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order: Record<DifficultyLevel, number> = { facil: 0, media: 1, dificil: 2 };
        if (order[a.difficulty] !== order[b.difficulty]) {
          return order[a.difficulty] - order[b.difficulty];
        }
        if (a.score !== b.score) return a.score - b.score;
        if (a.course.prerequisites.length !== b.course.prerequisites.length) {
          return a.course.prerequisites.length - b.course.prerequisites.length;
        }
        if (a.course.uv !== b.course.uv) return a.course.uv - b.course.uv;
        return a.course.blockOrder - b.course.blockOrder || a.course.code.localeCompare(b.course.code);
      });
  }, [analyzedCourses, difficultyFilter, statusFilter, search]);

  const groupedSections = useMemo(() => {
    const targetSections =
      difficultyFilter === 'all'
        ? DEGREE_SECTIONS
        : DEGREE_SECTIONS.filter((s) => s.level === difficultyFilter);

    return targetSections
      .map((section) => ({
        section,
        items: filteredItems.filter((item) => item.difficulty === section.level),
      }))
      .filter((g) => g.items.length > 0 || difficultyFilter !== 'all');
  }, [filteredItems, difficultyFilter]);

  if (courses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <BarChart3 className="w-8 h-8 text-sky-600 dark:text-sky-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Sin asignaturas cargadas para análisis
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Sube el pensum de tu carrera o selecciona tu facultad para clasificar automáticamente tus clases por grado de dificultad y complejidad curricular.
        </p>
        <button
          type="button"
          onClick={onOpenUploadPensum}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
        >
          <Upload className="w-4 h-4" />
          Subir Pensum
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 flex items-center justify-center shrink-0">
              <BarChart3 className="w-6 h-6 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Clasificación Oficial por Grado de Dificultad y Complejidad
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {profile?.careerName || 'Carrera UNAH'}
                {profile?.displayName ? ` · ${profile.displayName}` : ''} · Ordenado de fácil a difícil según carga conceptual, requisitos y nivel real del pensum.
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Índice Promedio de Complejidad
            </p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {summary.avgScore.toFixed(1)}
              <span className="text-sm font-normal text-slate-400 dark:text-slate-500"> / 10</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
          <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          <span>
            Solo lectura: el grado de dificultad y puntaje de complejidad (1–10) se calculan automáticamente de forma fiel al pensum oficial y no pueden modificarse manualmente.
          </span>
        </div>
      </section>

      {/* Summary Cards by Degree of Difficulty (Fácil -> Media -> Difícil) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="Resumen por grado de dificultad">
        <button
          type="button"
          onClick={() => setDifficultyFilter((prev) => (prev === 'facil' ? 'all' : 'facil'))}
          aria-pressed={difficultyFilter === 'facil'}
          className={`text-left bg-white dark:bg-slate-900 rounded-xl p-5 space-y-2.5 transition-all cursor-pointer border ${
            difficultyFilter === 'facil'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 dark:border-emerald-400'
              : 'border-emerald-200 dark:border-emerald-800/60 hover:border-emerald-400 dark:hover:border-emerald-600'
          }`}
        >
          <div className="flex items-center justify-between">
            <DifficultyText difficulty="facil" />
            <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
              {summary.pct.facil.toFixed(0)}% · Complejidad 1–3
            </span>
          </div>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summary.groups.facil.count}{' '}
            <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
              clases ({summary.groups.facil.uv} UV)
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums pt-1 border-t border-slate-100 dark:border-slate-800">
            <span>{summary.groups.facil.approved} aprobadas</span>
            <span>·</span>
            <span>{summary.groups.facil.inProgress} en curso</span>
            <span>·</span>
            <span>{summary.groups.facil.pending} por cursar</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDifficultyFilter((prev) => (prev === 'media' ? 'all' : 'media'))}
          aria-pressed={difficultyFilter === 'media'}
          className={`text-left bg-white dark:bg-slate-900 rounded-xl p-5 space-y-2.5 transition-all cursor-pointer border ${
            difficultyFilter === 'media'
              ? 'border-amber-500 ring-2 ring-amber-500/20 dark:border-amber-400'
              : 'border-amber-200 dark:border-amber-800/60 hover:border-amber-400 dark:hover:border-amber-600'
          }`}
        >
          <div className="flex items-center justify-between">
            <DifficultyText difficulty="media" />
            <span className="font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
              {summary.pct.media.toFixed(0)}% · Complejidad 4–6
            </span>
          </div>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summary.groups.media.count}{' '}
            <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
              clases ({summary.groups.media.uv} UV)
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums pt-1 border-t border-slate-100 dark:border-slate-800">
            <span>{summary.groups.media.approved} aprobadas</span>
            <span>·</span>
            <span>{summary.groups.media.inProgress} en curso</span>
            <span>·</span>
            <span>{summary.groups.media.pending} por cursar</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDifficultyFilter((prev) => (prev === 'dificil' ? 'all' : 'dificil'))}
          aria-pressed={difficultyFilter === 'dificil'}
          className={`text-left bg-white dark:bg-slate-900 rounded-xl p-5 space-y-2.5 transition-all cursor-pointer border ${
            difficultyFilter === 'dificil'
              ? 'border-rose-500 ring-2 ring-rose-500/20 dark:border-rose-400'
              : 'border-rose-200 dark:border-rose-800/60 hover:border-rose-400 dark:hover:border-rose-600'
          }`}
        >
          <div className="flex items-center justify-between">
            <DifficultyText difficulty="dificil" />
            <span className="font-mono text-xs tabular-nums text-rose-700 dark:text-rose-400 font-semibold">
              {summary.pct.dificil.toFixed(0)}% · Complejidad 7–10
            </span>
          </div>
          <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summary.groups.dificil.count}{' '}
            <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
              clases ({summary.groups.dificil.uv} UV)
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums pt-1 border-t border-slate-100 dark:border-slate-800">
            <span>{summary.groups.dificil.approved} aprobadas</span>
            <span>·</span>
            <span>{summary.groups.dificil.inProgress} en curso</span>
            <span>·</span>
            <span>{summary.groups.dificil.pending} por cursar</span>
          </div>
        </button>
      </section>

      {/* Stacked Distribution Bar (SVG without inline styles) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Distribución por Grado y Complejidad ({summary.total} clases · {summary.totalUv} UV)
          </span>
          <div className="flex items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
              Fácil ({summary.groups.facil.count})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
              Media ({summary.groups.media.count})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-600" />
              Difícil ({summary.groups.dificil.count})
            </span>
          </div>
        </div>
        <svg
          viewBox="0 0 100 4"
          preserveAspectRatio="none"
          role="img"
          aria-label="Distribución porcentual por grado de dificultad"
          className="w-full h-3.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800"
        >
          <rect x={0} y={0} width={summary.pct.facil} height={4} fill="#10b981" />
          <rect
            x={summary.pct.facil}
            y={0}
            width={summary.pct.media}
            height={4}
            fill="#f59e0b"
          />
          <rect
            x={summary.pct.facil + summary.pct.media}
            y={0}
            width={summary.pct.dificil}
            height={4}
            fill="#e11d48"
          />
        </svg>
      </section>

      {/* Filter Toolbar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div
            role="tablist"
            aria-label="Filtrar por grado de dificultad"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
          >
            {(
              [
                {
                  id: 'all',
                  label: `Todos los Grados (${summary.total})`,
                  activeClass: 'bg-slate-900 dark:bg-sky-600 text-white',
                },
                {
                  id: 'facil',
                  label: `Fácil (${summary.groups.facil.count})`,
                  activeClass: 'bg-emerald-600 text-white',
                },
                {
                  id: 'media',
                  label: `Media (${summary.groups.media.count})`,
                  activeClass: 'bg-amber-500 text-slate-950',
                },
                {
                  id: 'dificil',
                  label: `Difícil (${summary.groups.dificil.count})`,
                  activeClass: 'bg-rose-600 text-white',
                },
              ] as const
            ).map((tab) => {
              const active = difficultyFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDifficultyFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? tab.activeClass
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Mostrando <strong>{filteredItems.length}</strong> de <strong>{summary.total}</strong> clases ordenadas de fácil a difícil
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar clase por código, nombre o nivel de complejidad..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <Filter className="w-3.5 h-3.5" />
              Estado:
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filtrar por estado académico"
              className="px-2.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg"
            >
              <option value="all">Todos los estados</option>
              <option value="pending">Por cursar</option>
              <option value="in_progress">En curso actual</option>
              <option value="approved">Aprobadas</option>
            </select>
          </div>
        </div>
      </section>

      {/* Organized Grouped Sections by Degree of Difficulty & Complexity */}
      {groupedSections.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          No hay clases que coincidan con el filtro aplicado.
        </div>
      ) : (
        <div className="space-y-5">
          {groupedSections.map(({ section, items }) => {
            const sectionUv = items.reduce((sum, i) => sum + i.course.uv, 0);
            const avgSectionScore =
              items.length > 0
                ? items.reduce((sum, i) => sum + i.score, 0) / items.length
                : 0;

            return (
              <section
                key={section.level}
                className={`bg-white dark:bg-slate-900 border ${section.accentBorder} rounded-xl overflow-hidden`}
              >
                <div
                  className={`px-5 py-3.5 ${section.headerBg} border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2`}
                >
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {section.title}
                    </h2>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {section.subtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                    <span>{items.length} clases</span>
                    <span>·</span>
                    <span>{sectionUv} UV</span>
                    <span>·</span>
                    <span>Prom: {avgSectionScore.toFixed(1)}/10</span>
                  </div>
                </div>

                {items.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No hay asignaturas en este grado que coincidan con tu búsqueda.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map(({ course, difficulty, score, tierLabel, reason }) => {
                      const inProgress = isCourseInProgress(course);
                      const scorePct = Math.max(10, Math.min(100, score * 10));

                      return (
                        <div
                          key={course.id}
                          className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                                {course.code}
                              </span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                {course.uv} UV
                              </span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="text-slate-500 dark:text-slate-400">
                                Bloque {course.blockOrder} · {getCourseTypeLabel(course.courseType)}
                              </span>
                              {course.prerequisites.length > 0 && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-600">·</span>
                                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    Req: {course.prerequisites.join(', ')}
                                  </span>
                                </>
                              )}
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              {course.approved ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Aprobada ({course.grade}%)
                                </span>
                              ) : inProgress ? (
                                <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 font-semibold">
                                  <Clock className="w-3.5 h-3.5" />
                                  En curso
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                  <CircleDot className="w-3.5 h-3.5" />
                                  Por cursar
                                </span>
                              )}
                            </div>

                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {course.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {reason}
                            </p>
                          </div>

                          <div className="flex items-center gap-4 shrink-0 border-t md:border-t-0 pt-2 md:pt-0 border-slate-100 dark:border-slate-800">
                            <div className="min-w-[155px] space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <DifficultyText difficulty={difficulty} />
                                <span className="font-mono font-bold tabular-nums text-slate-800 dark:text-slate-200">
                                  {score} / 10
                                </span>
                              </div>
                              <svg
                                viewBox="0 0 100 6"
                                preserveAspectRatio="none"
                                aria-hidden="true"
                                className="w-full h-1.5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800"
                              >
                                <rect
                                  x={0}
                                  y={0}
                                  width={scorePct}
                                  height={6}
                                  fill={section.barColor}
                                />
                              </svg>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {tierLabel}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
