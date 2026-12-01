import { useMemo, useState } from 'react';
import { Download, Edit3, RefreshCw } from 'lucide-react';
import { FacultyEmblem } from './FacultyEmblem';
import type { CourseRecord, UserProfile } from '../types/academic';

interface ApprovedTranscriptListProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  onOpenGradeModal: (course: CourseRecord) => void;
  onOpenCampusImport: () => void;
  onGoToPensum?: () => void;
}

function parseUnahPeriodSortKey(label: string): number {
  const yearMatch = label.match(/(20\d{2}|19\d{2})/);
  const year = yearMatch ? Number(yearMatch[1]) : 9999;

  const upper = label.toUpperCase();
  let pac = 9;
  if (/\bIII\b|3\s*PAC|PAC\s*3/.test(upper)) pac = 3;
  else if (/\bII\b|2\s*PAC|PAC\s*2/.test(upper)) pac = 2;
  else if (/\bI\b|1\s*PAC|PAC\s*1/.test(upper)) pac = 1;

  return year * 10 + pac;
}

export function ApprovedTranscriptList({
  profile,
  courses,
  onOpenGradeModal,
  onOpenCampusImport,
  onGoToPensum,
}: ApprovedTranscriptListProps) {
  const [groupByPeriod, setGroupByPeriod] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all');

  const approvedCourses = useMemo(
    () =>
      courses
        .filter((c) => c.approved && c.grade >= 65)
        .sort((a, b) => {
          const pa = parseUnahPeriodSortKey(a.approvedPeriod || '');
          const pb = parseUnahPeriodSortKey(b.approvedPeriod || '');
          if (pa !== pb) return pa - pb;
          return a.code.localeCompare(b.code);
        }),
    [courses]
  );

  const periodOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of approvedCourses) {
      set.add((c.approvedPeriod || 'Sin período').trim());
    }
    return Array.from(set).sort((a, b) => {
      const ka = parseUnahPeriodSortKey(a);
      const kb = parseUnahPeriodSortKey(b);
      if (ka !== kb) return ka - kb;
      return a.localeCompare(b);
    });
  }, [approvedCourses]);

  const visibleCourses = useMemo(() => {
    if (selectedPeriod === 'all') return approvedCourses;
    return approvedCourses.filter(
      (c) => (c.approvedPeriod || 'Sin período').trim() === selectedPeriod
    );
  }, [approvedCourses, selectedPeriod]);

  const groupedSections = useMemo(() => {
    const map = new Map<string, CourseRecord[]>();
    for (const c of visibleCourses) {
      const p = (c.approvedPeriod || 'Sin período').trim();
      const list = map.get(p) ?? [];
      list.push(c);
      map.set(p, list);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => {
        const ka = parseUnahPeriodSortKey(a);
        const kb = parseUnahPeriodSortKey(b);
        if (ka !== kb) return ka - kb;
        return a.localeCompare(b);
      })
      .map(([period, list]) => {
        const uv = list.reduce((s, c) => s + c.uv, 0);
        const weighted = list.reduce((s, c) => s + c.grade * c.uv, 0);
        const index = uv > 0 ? weighted / uv : 0;
        return { period, list, uv, index };
      });
  }, [visibleCourses]);

  const totals = useMemo(() => {
    const uv = visibleCourses.reduce((s, c) => s + c.uv, 0);
    const weighted = visibleCourses.reduce((s, c) => s + c.grade * c.uv, 0);
    const average = uv > 0 ? weighted / uv : 0;
    return {
      count: visibleCourses.length,
      uv,
      average,
      periodsCount: groupedSections.length,
    };
  }, [visibleCourses, groupedSections]);

  const handleExportCsv = () => {
    const headers = ['No.', 'Codigo', 'Asignatura', 'UV', 'Periodo', 'Calificacion', 'Observacion'];
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const rows = visibleCourses.map((c, idx) => [
      idx + 1,
      c.code,
      c.name,
      c.uv,
      c.approvedPeriod || 'Registrada',
      c.grade,
      'APR',
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'listado_notas_aprobadas_unah.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (approvedCourses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <p className="text-sm font-bold text-slate-900">
          No hay notas aprobadas en tu listado todavía
        </p>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Actualiza tus notas desde el Sistema de Registro UNAH o regístralas manualmente para generar tu listado oficial de clases aprobadas.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Actualizar desde Registro UNAH
          </button>
          {courses.length > 0 && onGoToPensum && (
            <button
              type="button"
              onClick={onGoToPensum}
              className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Ver Pensum Completo
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Institutional Transcript Header */}
      <div className="p-6 border-b border-slate-200 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <FacultyEmblem
              imageUrl={profile?.facultyImageUrl}
              facultyName={profile?.facultyName}
              careerName={profile?.careerName}
              sizeClass="w-14 h-14 rounded-xl"
              iconClass="w-6 h-6"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Listado Oficial de Notas Aprobadas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {profile?.displayName || 'Estudiante UNAH'} · {profile?.careerName || 'Carrera UNAH'}
                {profile?.facultyName ? ` · ${profile.facultyName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar CSV
            </button>
            <button
              type="button"
              onClick={onOpenCampusImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sincronizar Registro
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-[11px] text-slate-500">Clases Aprobadas</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {totals.count}
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-[11px] text-slate-500">UV Aprobadas</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {totals.uv}
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-[11px] text-slate-500">Índice Ponderado</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700">
              {totals.average.toFixed(2)}%
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-[11px] text-slate-500">Períodos Cursados</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900">
              {totals.periodsCount}
            </p>
          </div>
        </div>

        {/* Filter & Grouping Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setGroupByPeriod(true)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                groupByPeriod
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Agrupado por Período PAC
            </button>
            <button
              type="button"
              onClick={() => setGroupByPeriod(false)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                !groupByPeriod
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lista Corrida
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="transcript-period-filter" className="text-xs font-medium text-slate-600">
              Filtrar período:
            </label>
            <select
              id="transcript-period-filter"
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="all">Todos los períodos ({approvedCourses.length})</option>
              {periodOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Transcript Body */}
      {groupByPeriod ? (
        <div className="divide-y divide-slate-200">
          {groupedSections.map((section) => (
            <div key={section.period}>
              <div className="bg-slate-50 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
                <h3 className="text-xs font-bold text-slate-900 font-mono">
                  {section.period}
                </h3>
                <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums">
                  <span>
                    {section.list.length} {section.list.length === 1 ? 'clase' : 'clases'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>
                    <strong className="font-mono text-slate-900">{section.uv}</strong> UV
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>
                    Índice del período:{' '}
                    <strong className="font-mono text-slate-900">{section.index.toFixed(1)}%</strong>
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-white border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="py-2 px-5 w-10 text-right">#</th>
                      <th className="py-2 px-4 w-28">Código</th>
                      <th className="py-2 px-4">Asignatura</th>
                      <th className="py-2 px-4 text-right w-16">UV</th>
                      <th className="py-2 px-4 text-right w-24">Calificación</th>
                      <th className="py-2 px-4 w-20">Obs.</th>
                      <th className="py-2 px-5 text-right w-20">Ajustar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {section.list.map((course, idx) => (
                      <tr key={course.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {course.code}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800 font-medium">
                          {course.name}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {course.uv}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-700">
                          {course.grade}%
                        </td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-emerald-700">
                          APR
                        </td>
                        <td className="py-2.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenGradeModal(course)}
                            aria-label={`Editar nota de ${course.code}`}
                            className="p-1 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4 w-12 text-right">#</th>
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Asignatura</th>
                <th className="py-3 px-4 text-right">UV</th>
                <th className="py-3 px-4">Período</th>
                <th className="py-3 px-4 text-right">Calificación</th>
                <th className="py-3 px-4">Obs.</th>
                <th className="py-3 px-4 text-right">Ajustar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visibleCourses.map((course, idx) => (
                <tr key={course.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {course.code}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800 font-medium">
                    {course.name}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {course.uv}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                    {course.approvedPeriod || 'Registrada'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-700">
                    {course.grade}%
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-emerald-700">
                    APR
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenGradeModal(course)}
                      aria-label={`Editar nota de ${course.code}`}
                      className="p-1 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Official Totals Footer */}
      <div className="bg-slate-50 px-6 py-3.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 tabular-nums">
        <span>
          Total en listado: <strong className="font-mono text-slate-900">{totals.count}</strong> asignaturas aprobadas
        </span>
        <div className="flex items-center gap-4">
          <span>
            Total UV: <strong className="font-mono text-slate-900">{totals.uv}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Índice Global: <strong className="font-mono text-emerald-700">{totals.average.toFixed(2)}%</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
