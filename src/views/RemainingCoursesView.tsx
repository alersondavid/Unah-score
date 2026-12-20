import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, ListTodo, Search, Upload, X } from 'lucide-react';
import type { CourseRecord } from '../types/academic';
import { getPendingCoursesForPlan } from '../utils/studyPlanGenerator';

interface RemainingCoursesViewProps {
  courses: CourseRecord[];
  onOpenUploadPensum: () => void;
}

export function RemainingCoursesView({
  courses,
  onOpenUploadPensum,
}: RemainingCoursesViewProps) {
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const remainingCourses = useMemo(() => {
    const pending = getPendingCoursesForPlan(courses);
    return [...pending].sort(
      (a, b) => a.blockOrder - b.blockOrder || a.code.localeCompare(b.code)
    );
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const normalizeQuery = (val: string) =>
      val
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
    const q = normalizeQuery(search);
    if (!q) return remainingCourses;
    return remainingCourses.filter(
      (c) =>
        normalizeQuery(c.code).includes(q) ||
        normalizeQuery(c.name).includes(q)
    );
  }, [remainingCourses, search]);

  const handleCopyList = async () => {
    if (filteredCourses.length === 0) return;
    const text = filteredCourses.map((c) => `${c.code} - ${c.name}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  if (courses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto">
          <ListTodo className="w-5 h-5 text-slate-600 dark:text-slate-300" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Aún no tienes un pensum cargado
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Sube tu pensum para ver el listado limpio de tus clases restantes por cursar con su código y nombre.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUploadPensum}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          Subir Pensum
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Search Toolbar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Clases Restantes por Cursar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Los códigos y clases aprobadas se eliminan automáticamente ·{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {remainingCourses.length}
              </strong>{' '}
              {remainingCourses.length === 1 ? 'clase restante' : 'clases restantes'}
            </p>
          </div>

          {remainingCourses.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCopyList()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Listado copiado' : 'Copiar listado'}
            </button>
          )}
        </div>

        {remainingCourses.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar clase restante por código o nombre..."
              className="w-full pl-9 pr-9 py-2 text-xs bg-slate-50/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </section>

      {/* Clean 2-Column Listing: Código & Clase only */}
      {remainingCourses.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 rounded-xl p-10 text-center space-y-2.5">
          <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            No tienes clases restantes por cursar
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Todas las asignaturas de tu pensum ya figuran como aprobadas o en curso.
          </p>
        </section>
      ) : filteredCourses.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No se encontraron clases restantes que coincidan con &ldquo;{search}&rdquo;.
        </section>
      ) : (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-5 w-36 whitespace-nowrap">Código</th>
                  <th className="py-3 px-5">Clase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filteredCourses.map((course) => (
                  <tr
                    key={course.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-5 font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {course.code}
                    </td>
                    <td className="py-3 px-5 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {course.name}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {search.trim().length > 0 && (
            <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              Mostrando {filteredCourses.length} de {remainingCourses.length} clases restantes
            </div>
          )}
        </section>
      )}
    </div>
  );
}
