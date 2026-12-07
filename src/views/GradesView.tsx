import { useMemo, useState } from 'react';
import {
  Clock,
  Edit3,
  Eye,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { ApprovedTranscriptList } from '../components/ApprovedTranscriptList';
import { DifficultyText } from '../components/DifficultyText';
import {
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type DifficultyLevel,
  type UserProfile,
} from '../types/academic';

interface GradesViewProps {
  profile: UserProfile | null;
  fallbackDisplayName?: string;
  courses: CourseRecord[];
  onOpenGradeModal: (course: CourseRecord) => void;
  onOpenCourseForm: (course: CourseRecord | null) => void;
  onOpenUploadPensum: () => void;
  onOpenCampusImport: () => void;
  onOpenUnahLink: () => void;
  onNavigateToInProgress: () => void;
  onMarkInProgress: (course: CourseRecord) => Promise<void>;
  onChangeDifficulty: (course: CourseRecord, difficulty: DifficultyLevel) => Promise<void>;
  onDeleteCourse: (courseId: string) => Promise<void>;
}

type ViewFilter = 'transcript' | 'approved' | 'all' | 'pending';
type DiffFilter = 'all' | DifficultyLevel;
type SortMode = 'block' | 'grade_desc' | 'period' | 'code';

export function GradesView({
  profile,
  fallbackDisplayName,
  courses,
  onOpenGradeModal,
  onOpenCourseForm,
  onOpenUploadPensum,
  onOpenCampusImport,
  onOpenUnahLink,
  onNavigateToInProgress,
  onMarkInProgress,
  onChangeDifficulty,
  onDeleteCourse,
}: GradesViewProps) {
  const [viewFilter, setViewFilter] = useState<ViewFilter>('transcript');
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('block');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const approvedCount = courses.filter((c) => c.approved).length;
  const inProgressCount = courses.filter(isCourseInProgress).length;
  const pendingCount = courses.filter((c) => !c.approved && !isCourseInProgress(c)).length;

  const diffCounts = useMemo(() => {
    const scoped = courses.filter((c) => {
      if (viewFilter === 'approved') return c.approved;
      if (viewFilter === 'pending') return !c.approved && !isCourseInProgress(c);
      return true;
    });
    return {
      all: scoped.length,
      facil: scoped.filter((c) => c.difficulty === 'facil').length,
      media: scoped.filter((c) => c.difficulty === 'media').length,
      dificil: scoped.filter((c) => c.difficulty === 'dificil').length,
    };
  }, [courses, viewFilter]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses
      .filter((c) => {
        if (viewFilter === 'approved' && !c.approved) return false;
        if (viewFilter === 'pending' && (c.approved || isCourseInProgress(c))) return false;
        if (diffFilter !== 'all' && c.difficulty !== diffFilter) return false;
        if (
          q &&
          !c.code.toLowerCase().includes(q) &&
          !c.name.toLowerCase().includes(q) &&
          !c.approvedPeriod.toLowerCase().includes(q) &&
          !getCourseTypeLabel(c.courseType).toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortMode === 'grade_desc') return b.grade - a.grade;
        if (sortMode === 'period') return b.approvedPeriod.localeCompare(a.approvedPeriod);
        if (sortMode === 'code') return a.code.localeCompare(b.code);
        if (a.blockOrder !== b.blockOrder) return a.blockOrder - b.blockOrder;
        return a.code.localeCompare(b.code);
      });
  }, [courses, viewFilter, diffFilter, searchQuery, sortMode]);

  const approvedSummary = useMemo(() => {
    const list = filtered.filter((c) => c.approved);
    const uv = list.reduce((s, c) => s + c.uv, 0);
    const avg = uv > 0 ? list.reduce((s, c) => s + c.grade * c.uv, 0) / uv : 0;
    return { count: list.length, uv, avg };
  }, [filtered]);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewFilter('transcript')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewFilter === 'transcript'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Listado Registro ({approvedCount})
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('approved')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewFilter === 'approved'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Aprobadas ({approvedCount})
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('pending')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewFilter === 'pending'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Pendientes ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setViewFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Pensum Completo ({courses.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNavigateToInProgress}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5" />
              Clases en Curso ({inProgressCount})
            </button>
            <button
              type="button"
              onClick={onOpenUnahLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              {profile?.unahLinked ? 'Sincronizar UNAH' : 'Vincular UNAH'}
            </button>
            <button
              type="button"
              onClick={onOpenCampusImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Importar Historial
            </button>
            <button
              type="button"
              onClick={onOpenUploadPensum}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Subir Pensum
            </button>
            <button
              type="button"
              onClick={() => onOpenCourseForm(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Agregar Unidad
            </button>
          </div>
        </div>

        {/* Read-only integrity notice */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            Las notas aprobadas no se editan manualmente: se actualizan automáticamente mediante tu vinculación con Registro UNAH o importando tu historial oficial.
          </span>
        </div>

        {viewFilter !== 'transcript' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar código, clase, taller, práctica o período..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['all', 'facil', 'media', 'dificil'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiffFilter(d)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      diffFilter === d
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {d === 'all' ? 'Todas' : d === 'facil' ? 'Fáciles' : d === 'dificil' ? 'Difíciles' : 'Medias'} ({diffCounts[d]})
                  </button>
                ))}
              </div>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Ordenar asignaturas"
                className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
              >
                <option value="block">Orden del Pensum</option>
                <option value="grade_desc">Mayor Nota</option>
                <option value="period">Período Académico</option>
                <option value="code">Código Alfabético</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {viewFilter === 'transcript' ? (
        <ApprovedTranscriptList
          profile={profile}
          fallbackDisplayName={fallbackDisplayName}
          courses={courses}
          onOpenGradeModal={onOpenGradeModal}
          onOpenCampusImport={onOpenCampusImport}
          onGoToPensum={() => setViewFilter('all')}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {courses.length === 0
                  ? 'Aún no tienes asignaturas cargadas en tu pensum'
                  : viewFilter === 'approved'
                    ? 'Todavía no hay notas aprobadas sincronizadas con este filtro'
                    : 'No se encontraron asignaturas que coincidan con tu búsqueda'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {courses.length === 0
                  ? 'Sube tu pensum PDF/web o vincula tu cuenta UNAH para descargar automáticamente tus notas.'
                  : viewFilter === 'approved'
                    ? 'Sincroniza tu cuenta UNAH o importa tu Historial Académico oficial de Registro UNAH.'
                    : 'Intenta limpiar los filtros de dificultad o búsqueda.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenUnahLink}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Vincular o Sincronizar UNAH
                </button>
                <button
                  type="button"
                  onClick={onOpenUploadPensum}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Subir Pensum
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Unidad Académica</th>
                    <th className="py-3 px-4 text-right">UV</th>
                    <th className="py-3 px-4">Dificultad</th>
                    <th className="py-3 px-4">Período / Estado</th>
                    <th className="py-3 px-4 text-right">Nota Oficial</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filtered.map((course) => (
                    <tr
                      key={course.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {course.code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{course.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Bloque {course.blockOrder} · {getCourseTypeLabel(course.courseType)}
                          {course.prerequisites.length > 0 && (
                            <span className="font-mono">
                              {' '}· Req: {course.prerequisites.join(', ')}
                            </span>
                          )}
                          {course.difficultyReason && (
                            <span> · {course.difficultyReason}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {course.uv}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <DifficultyText
                            difficulty={course.difficulty}
                            score={course.difficultyScore}
                          />
                          <select
                            aria-label={`Cambiar dificultad de ${course.code}`}
                            value={course.difficulty}
                            onChange={(e) =>
                              onChangeDifficulty(course, e.target.value as DifficultyLevel)
                            }
                            className="text-[11px] text-slate-500 dark:text-slate-400 bg-transparent border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-hidden"
                          >
                            <option value="facil">Fácil</option>
                            <option value="media">Media</option>
                            <option value="dificil">Difícil</option>
                          </select>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {course.approved ? (
                          course.approvedPeriod || 'Registrada'
                        ) : isCourseInProgress(course) ? (
                          <span className="text-indigo-700 dark:text-indigo-400 font-medium">
                            En curso · {course.approvedPeriod || 'Actual'}
                          </span>
                        ) : (
                          'Pendiente'
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {course.approved ? (
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {course.grade}%
                          </span>
                        ) : isCourseInProgress(course) ? (
                          <span
                            className={`font-bold ${
                              course.grade <= 0
                                ? 'text-indigo-700 dark:text-indigo-400'
                                : course.grade >= 65
                                  ? 'text-indigo-700 dark:text-indigo-400'
                                  : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {course.grade > 0 ? `${course.grade}% (Campus)` : 'En curso'}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!course.approved && !isCourseInProgress(course) && (
                            <button
                              type="button"
                              onClick={() => void onMarkInProgress(course)}
                              className="px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-md transition-colors"
                            >
                              En Curso
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenGradeModal(course)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            Ver ficha
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenCourseForm(course)}
                            aria-label={`Editar metadatos de ${course.code}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === course.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteCourse(course.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md"
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(course.id)}
                              aria-label={`Eliminar ${course.code}`}
                              className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {approvedSummary.count > 0 && (
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>
                Mostrando {filtered.length} unidades ({approvedSummary.count} aprobadas)
              </span>
              <div className="flex items-center gap-4">
                <span>
                  UV aprobadas en vista:{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">{approvedSummary.uv}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span>
                  Índice del filtro:{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">
                    {approvedSummary.avg.toFixed(2)}%
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
