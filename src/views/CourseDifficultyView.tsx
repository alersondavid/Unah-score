import { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, CircleDot, Filter, Search, Upload } from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import {
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type DifficultyLevel,
  type UserProfile,
} from '../types/academic';

interface CourseDifficultyViewProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  onChangeDifficulty: (course: CourseRecord, difficulty: DifficultyLevel) => Promise<void>;
  onOpenUploadPensum: () => void;
}

type DifficultyFilter = 'all' | DifficultyLevel;
type StatusFilter = 'all' | 'pending' | 'in_progress' | 'approved';

export function CourseDifficultyView({
  profile,
  courses,
  onChangeDifficulty,
  onOpenUploadPensum,
}: CourseDifficultyViewProps) {
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>(() => {
    if (courses.some((c) => c.difficulty === 'facil')) return 'facil';
    if (courses.some((c) => c.difficulty === 'media')) return 'media';
    if (courses.some((c) => c.difficulty === 'dificil')) return 'dificil';
    return 'facil';
  });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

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

    for (const c of courses) {
      const level: DifficultyLevel =
        c.difficulty === 'facil' || c.difficulty === 'dificil' ? c.difficulty : 'media';
      const bucket = groups[level];
      bucket.count += 1;
      bucket.uv += c.uv || 0;
      bucket.scoreSum += c.difficultyScore || (level === 'facil' ? 2 : level === 'dificil' ? 8 : 5);
      totalUv += c.uv || 0;
      totalScore += c.difficultyScore || (level === 'facil' ? 2 : level === 'dificil' ? 8 : 5);

      if (c.approved) {
        bucket.approved += 1;
      } else if (isCourseInProgress(c)) {
        bucket.inProgress += 1;
      } else {
        bucket.pending += 1;
      }
    }

    const total = courses.length;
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
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses
      .filter((c) => {
        const normalizedDiff: DifficultyLevel =
          c.difficulty === 'facil' || c.difficulty === 'dificil' ? c.difficulty : 'media';
        if (difficultyFilter !== 'all' && normalizedDiff !== difficultyFilter) return false;
        const inProg = isCourseInProgress(c);
        if (statusFilter === 'approved' && !c.approved) return false;
        if (statusFilter === 'in_progress' && !inProg) return false;
        if (statusFilter === 'pending' && (c.approved || inProg)) return false;
        if (q) {
          const hay = `${c.code} ${c.name} ${c.difficultyReason || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order: Record<DifficultyLevel, number> = { dificil: 0, media: 1, facil: 2 };
        if (order[a.difficulty] !== order[b.difficulty]) {
          return order[a.difficulty] - order[b.difficulty];
        }
        if (b.difficultyScore !== a.difficultyScore) return b.difficultyScore - a.difficultyScore;
        return a.blockOrder - b.blockOrder || a.code.localeCompare(b.code);
      });
  }, [courses, difficultyFilter, statusFilter, search]);

  const handleSetDifficulty = async (course: CourseRecord, nextDiff: DifficultyLevel) => {
    if (course.difficulty === nextDiff) return;
    setUpdatingId(course.id);
    try {
      await onChangeDifficulty(course, nextDiff);
    } finally {
      setUpdatingId(null);
    }
  };

  if (courses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <BarChart3 className="w-8 h-8 text-sky-600 dark:text-sky-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Sin asignaturas cargadas para análisis
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Sube el pensum de tu carrera o selecciona tu facultad para analizar y clasificar todas tus clases en niveles de complejidad Fácil, Media y Difícil.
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

  const activeMenuLabel =
    difficultyFilter === 'facil'
      ? 'Menú Complejidad Fácil'
      : difficultyFilter === 'media'
        ? 'Menú Complejidad Media'
        : difficultyFilter === 'dificil'
          ? 'Menú Complejidad Difícil'
          : 'Todas las Complejidades';

  const activeBucketCount =
    difficultyFilter === 'all' ? summary.total : summary.groups[difficultyFilter].count;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 flex items-center justify-center shrink-0">
            <BarChart3 className="w-6 h-6 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Dificultad de Clase · Menús por Complejidad
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {profile?.careerName || 'Carrera UNAH'}
              {profile?.displayName ? ` · ${profile.displayName}` : ''} · Selecciona el menú de complejidad (Fácil, Media o Difícil) para ver y gestionar exclusivamente las clases de ese bloque.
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
      </section>

      {/* Interactive Complexity Menu Selector Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="Menús por nivel de complejidad">
        <button
          type="button"
          onClick={() => setDifficultyFilter('facil')}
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
              {summary.pct.facil.toFixed(0)}% · {difficultyFilter === 'facil' ? 'Abierto' : 'Abrir menú'}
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
          onClick={() => setDifficultyFilter('media')}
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
              {summary.pct.media.toFixed(0)}% · {difficultyFilter === 'media' ? 'Abierto' : 'Abrir menú'}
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
          onClick={() => setDifficultyFilter('dificil')}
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
              {summary.pct.dificil.toFixed(0)}% · {difficultyFilter === 'dificil' ? 'Abierto' : 'Abrir menú'}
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

      {/* Stacked Distribution Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Distribución Analítica por Complejidad ({summary.total} clases · {summary.totalUv} UV)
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
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
              Difícil ({summary.groups.dificil.count})
            </span>
          </div>
        </div>
        <div className="h-3.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${summary.pct.facil}%` }}
            title={`Fácil: ${summary.groups.facil.count}`}
          />
          <div
            className="h-full bg-amber-500 transition-all duration-300"
            style={{ width: `${summary.pct.media}%` }}
            title={`Media: ${summary.groups.media.count}`}
          />
          <div
            className="h-full bg-rose-500 transition-all duration-300"
            style={{ width: `${summary.pct.dificil}%` }}
            title={`Difícil: ${summary.groups.dificil.count}`}
          />
        </div>
      </section>

      {/* Complexity Menu Tabs & Analytical List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div
            role="tablist"
            aria-label="Menús de clases por complejidad"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
          >
            {(
              [
                { id: 'facil', label: `Complejidad Fácil (${summary.groups.facil.count})`, activeClass: 'bg-emerald-600 text-white' },
                { id: 'media', label: `Complejidad Media (${summary.groups.media.count})`, activeClass: 'bg-amber-500 text-slate-950' },
                { id: 'dificil', label: `Complejidad Difícil (${summary.groups.dificil.count})`, activeClass: 'bg-rose-600 text-white' },
                { id: 'all', label: `Todas (${summary.total})`, activeClass: 'bg-slate-900 dark:bg-sky-600 text-white' },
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

          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {activeMenuLabel}
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar clase en este menú por código o nombre..."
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

        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          Mostrando <strong>{filteredCourses.length}</strong> de <strong>{activeBucketCount}</strong> clases en {activeMenuLabel}
        </div>

        {filteredCourses.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No hay clases en este menú de complejidad que coincidan con el filtro aplicado.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredCourses.map((course) => {
              const inProgress = isCourseInProgress(course);
              return (
                <div
                  key={course.id}
                  className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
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
                        {getCourseTypeLabel(course.courseType)}
                      </span>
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
                      {course.difficultyReason ||
                        'Clasificación analítica según carga conceptual, requisitos y nivel del bloque.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="text-right mr-1">
                      <span className="block text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Complejidad
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-slate-800 dark:text-slate-200">
                        {course.difficultyScore || (course.difficulty === 'facil' ? 2 : course.difficulty === 'dificil' ? 8 : 5)} / 10
                      </span>
                    </div>

                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
                      {(['facil', 'media', 'dificil'] as DifficultyLevel[]).map((lvl) => {
                        const active = course.difficulty === lvl;
                        const label = lvl === 'facil' ? 'Fácil' : lvl === 'media' ? 'Media' : 'Difícil';
                        const activeClass =
                          lvl === 'facil'
                            ? 'bg-emerald-600 text-white'
                            : lvl === 'media'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-rose-600 text-white';
                        return (
                          <button
                            key={lvl}
                            type="button"
                            disabled={updatingId === course.id}
                            onClick={() => void handleSetDifficulty(course, lvl)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                              active
                                ? activeClass
                                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
