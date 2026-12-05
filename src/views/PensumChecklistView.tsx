import { useMemo, useState } from 'react';
import {
  Building2,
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
import { FacultyEmblem } from '../components/FacultyEmblem';
import { resolveCareerVisualIdentity } from '../data/careerLogos';
import type { SamplePensum } from '../data/samplePensums';
import { computeFacultyCoursesCoverage } from '../services/internalStorageService';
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
  activeFacultyPlan?: SamplePensum | null;
  onOpenGradeModal: (course: CourseRecord) => void;
  onOpenCourseForm: (course: CourseRecord | null) => void;
  onOpenUploadPensum: () => void;
  onOpenFacultyModal?: () => void;
  onOpenCampusImport: () => void;
  onOpenUnahLink: () => void;
  onSyncMissingFacultyCourses?: () => void;
}

export function PensumChecklistView({
  profile,
  courses,
  activeFacultyPlan = null,
  onOpenGradeModal,
  onOpenCourseForm,
  onOpenUploadPensum,
  onOpenFacultyModal,
  onOpenCampusImport,
  onOpenUnahLink,
  onSyncMissingFacultyCourses,
}: PensumChecklistViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CourseType>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'to_take' | 'approved' | 'in_progress' | 'pending'
  >('all');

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
      new Set(
        effectiveCourses
          .filter((c) => c.approved)
          .map((c) => c.code.replace(/[^A-Z0-9]/gi, '').toUpperCase())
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

  const handleExportCsv = () => {
    const headers = [
      'Bloque',
      'Codigo',
      'Nombre',
      'Tipo',
      'UV',
      'Estado',
      'NotaOficial',
      'Periodo',
      'Requisitos',
    ];
    const rows = effectiveCourses.map((c) => {
      const status = c.approved
        ? 'Aprobada'
        : isCourseInProgress(c)
          ? 'En Curso'
          : 'Por Cursar';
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

  if (effectiveCourses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Control de Pensum Académico
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Selecciona tu facultad con plan de estudio incorporado o sube el PDF/web de tu carrera para ver el total de clases a cursar.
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
      : activeFacultyPlan?.careerName) || 'Plan de Estudio UNAH';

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

