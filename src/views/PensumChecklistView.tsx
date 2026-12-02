import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import {
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
  type CourseType,
  type UserProfile,
} from '../types/academic';

interface PensumChecklistViewProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  onOpenGradeModal: (course: CourseRecord) => void;
  onOpenCourseForm: (course: CourseRecord | null) => void;
  onOpenUploadPensum: () => void;
  onOpenCampusImport: () => void;
  onOpenUnahLink: () => void;
}

export function PensumChecklistView({
  profile,
  courses,
  onOpenGradeModal,
  onOpenCourseForm,
  onOpenUploadPensum,
  onOpenCampusImport,
  onOpenUnahLink,
}: PensumChecklistViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CourseType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'in_progress' | 'pending'>('all');

  const counts = useMemo(() => {
    const approved = courses.filter((c) => c.approved).length;
    const inProgress = courses.filter(isCourseInProgress).length;
    const pending = courses.filter((c) => !c.approved && !isCourseInProgress(c)).length;
    const talleres = courses.filter((c) => c.courseType === 'taller').length;
    const practicas = courses.filter((c) => c.courseType === 'practica').length;
    const unipersonales = courses.filter((c) => c.courseType === 'unipersonal').length;
    const asignaturas = Math.max(0, courses.length - talleres - practicas - unipersonales);
    return { approved, inProgress, pending, asignaturas, talleres, practicas, unipersonales };
  }, [courses]);

  const approvedNormCodes = useMemo(
    () => new Set(courses.filter((c) => c.approved).map((c) => c.code.replace(/[^A-Z0-9]/gi, '').toUpperCase())),
    [courses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      const cType: CourseType = c.courseType || 'asignatura';
      if (typeFilter !== 'all' && cType !== typeFilter) return false;
      const inProg = isCourseInProgress(c);
      if (statusFilter === 'approved' && !c.approved) return false;
      if (statusFilter === 'in_progress' && !inProg) return false;
      if (statusFilter === 'pending' && (c.approved || inProg)) return false;
      if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [courses, search, typeFilter, statusFilter]);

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

  const handleExportCsv = () => {
    const headers = ['Bloque', 'Codigo', 'Nombre', 'Tipo', 'UV', 'Estado', 'NotaOficial', 'Periodo', 'Requisitos'];
    const rows = courses.map((c) => {
      const status = c.approved
        ? 'Aprobada'
        : isCourseInProgress(c)
          ? 'En Curso'
          : 'Pendiente';
      return [
        c.blockOrder,
        c.code,
        `"${c.name.replace(/"/g, '""')}"`,
        getCourseTypeLabel(c.courseType),
        c.uv,
        status,
        c.grade > 0 ? c.grade : '',
        `"${(c.approvedPeriod || '').replace(/"/g, '""')}"`,
        `"${c.prerequisites.join(', ')}"`,
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pensum-${(profile?.careerName || 'unah').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      careerName: profile?.careerName || 'UNAH',
      facultyName: profile?.facultyName || '',
      courses: courses.map((c) => ({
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

  if (courses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Control de Pensum Académico
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Sube el PDF o página web de tu plan de estudios desde la facultad UNAH (incluye asignaturas, talleres, prácticas y clases unipersonales).
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={onOpenUploadPensum}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
          >
            Subir Pensum Oficial
          </button>
          <button
            type="button"
            onClick={() => onOpenCourseForm(null)}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors"
          >
            Agregar Unidad Curricular
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Control de Pensum Guardado
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {courses.length} unidades curriculares · {counts.approved} aprobadas · {counts.inProgress} en curso · {counts.talleres} talleres · {counts.practicas} prácticas · {counts.unipersonales} unipersonales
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
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV
          </button>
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
            <option value="all">Todos los tipos ({courses.length})</option>
            <option value="asignatura">Asignaturas ({counts.asignaturas})</option>
            <option value="taller">Talleres ({counts.talleres})</option>
            <option value="practica">Prácticas ({counts.practicas})</option>
            <option value="unipersonal">Unipersonales ({counts.unipersonales})</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'approved' | 'in_progress' | 'pending')
            }
            aria-label="Filtrar por estado académico"
            className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg"
          >
            <option value="all">Todos los estados ({courses.length})</option>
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
                {blockCourses.filter((c) => c.approved).length}/{blockCourses.length} aprobadas
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {blockCourses.map((c) => {
                const inProg = isCourseInProgress(c);
                const unmetReqs = c.prerequisites.filter(
                  (req) => !approvedNormCodes.has(req.replace(/[^A-Z0-9]/gi, '').toUpperCase())
                );
                const cType = c.courseType || 'asignatura';

                return (
                  <div
                    key={c.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {c.approved ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : inProg ? (
                          <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                        ) : unmetReqs.length > 0 ? (
                          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0" />
                        )}
                        <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                          {c.code}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span>{getCourseTypeLabel(cType)}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">{c.uv} UV</span>
                        <span>·</span>
                        <DifficultyText difficulty={c.difficulty} />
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
    </div>
  );
}
