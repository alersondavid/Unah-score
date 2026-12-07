import { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, Eye, FileDown, Loader2, RefreshCw } from 'lucide-react';
import { resolveStudentDisplayName } from '../services/internalStorageService';
import {
  getCourseTypeLabel,
  type CourseRecord,
  type UserProfile,
} from '../types/academic';
import { FacultyEmblem } from './FacultyEmblem';

interface ApprovedTranscriptListProps {
  profile: UserProfile | null;
  fallbackDisplayName?: string;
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
  fallbackDisplayName,
  courses,
  onOpenGradeModal,
  onOpenCampusImport,
  onGoToPensum,
}: ApprovedTranscriptListProps) {
  const [groupByPeriod, setGroupByPeriod] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all');
  const [exportingPdf, setExportingPdf] = useState(false);

  const resolvedStudentName = useMemo(
    () =>
      resolveStudentDisplayName(
        [profile?.displayName, fallbackDisplayName],
        profile?.institutionalEmail
      ),
    [profile?.displayName, fallbackDisplayName, profile?.institutionalEmail]
  );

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
    const headers = ['No.', 'Codigo', 'Asignatura', 'Tipo', 'UV', 'Periodo', 'Calificacion', 'Observacion'];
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
      getCourseTypeLabel(c.courseType),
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

  const resolveProxiedImageUrl = (rawUrl: string): string => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('data:') || trimmed.startsWith('/')) return trimmed;
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase().endsWith('.unah.edu.hn') || parsed.hostname.toLowerCase() === 'unah.edu.hn') {
        return `/api/unah/faculty-logo-image?url=${encodeURIComponent(trimmed)}`;
      }
    } catch {
      return trimmed;
    }
    return trimmed;
  };

  const loadImageAsDataUrl = async (
    src?: string
  ): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG'; width: number; height: number } | null> => {
    const clean = (src || '').trim();
    if (!clean) return null;
    const loadSrc = resolveProxiedImageUrl(clean);
    const keepRawPng = clean.startsWith('data:image/png');
    const keepRawJpeg = clean.startsWith('data:image/jpeg') || clean.startsWith('data:image/jpg');

    return new Promise((resolve) => {
      const img = new Image();
      if (!loadSrc.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        const natW = img.naturalWidth || 300;
        const natH = img.naturalHeight || 360;
        if (keepRawPng) {
          return resolve({ dataUrl: clean, format: 'PNG', width: natW, height: natH });
        }
        if (keepRawJpeg) {
          return resolve({ dataUrl: clean, format: 'JPEG', width: natW, height: natH });
        }
        try {
          const canvas = document.createElement('canvas');
          canvas.width = natW;
          canvas.height = natH;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
          resolve({ dataUrl, format: 'JPEG', width: canvas.width, height: canvas.height });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = loadSrc;
    });
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;

      // Top dark blue UNAH banner
      doc.setFillColor(15, 39, 68);
      doc.rect(0, 0, pageWidth, 34, 'F');
      doc.setFillColor(245, 158, 11);
      doc.rect(0, 34, pageWidth, 1.8, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.text('HISTORIAL DE CLASES APROBADAS · UNAH SCORE', margin, 14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(
        `Generado el ${new Date().toLocaleDateString('es-HN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })}`,
        margin,
        21
      );
      doc.text('Universidad Nacional Autónoma de Honduras (UNAH)', margin, 27);

      // Student identity box + Carnet photo
      const cardTop = 41;
      const cardHeight = 44;
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, cardTop, pageWidth - margin * 2, cardHeight, 2.5, 2.5, 'FD');

      const carnetLoaded = await loadImageAsDataUrl(profile?.carnetImageUrl);

      const photoBoxW = 26;
      const photoBoxH = 34;
      const photoX = pageWidth - margin - photoBoxW - 3;
      const photoY = cardTop + 3.5;

      if (carnetLoaded) {
        try {
          const ratio = Math.min(photoBoxW / carnetLoaded.width, photoBoxH / carnetLoaded.height);
          const drawW = carnetLoaded.width * ratio;
          const drawH = carnetLoaded.height * ratio;
          const dx = photoX + (photoBoxW - drawW) / 2;
          const dy = photoY + (photoBoxH - drawH) / 2;
          doc.setFillColor(255, 255, 255);
          doc.roundedRect(photoX, photoY, photoBoxW, photoBoxH, 1.5, 1.5, 'FD');
          doc.addImage(carnetLoaded.dataUrl, carnetLoaded.format, dx, dy, drawW, drawH);
        } catch {
          doc.setFillColor(255, 255, 255);
          doc.roundedRect(photoX, photoY, photoBoxW, photoBoxH, 1.5, 1.5, 'FD');
          doc.setTextColor(148, 163, 184);
          doc.setFontSize(6.5);
          doc.text('FOTO', photoX + photoBoxW / 2, photoY + 16, { align: 'center' });
          doc.text('ESTUDIANTE', photoX + photoBoxW / 2, photoY + 20.5, { align: 'center' });
        }
      } else {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(photoX, photoY, photoBoxW, photoBoxH, 1.5, 1.5, 'FD');
        doc.setTextColor(148, 163, 184);
        doc.setFontSize(6.5);
        doc.text('SIN FOTO', photoX + photoBoxW / 2, photoY + 16, { align: 'center' });
        doc.text('CARNET', photoX + photoBoxW / 2, photoY + 20.5, { align: 'center' });
      }
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.text('Fotografía', photoX + photoBoxW / 2, photoY + photoBoxH + 3.2, { align: 'center' });

      const infoX = margin + 4;
      const infoMaxW = photoX - infoX - 6;
      let cursorY = cardTop + 8.5;

      // 1. Career name first, followed immediately by Student full name
      const careerLabel = `Carrera: ${profile?.careerName || 'Carrera UNAH'}`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 39, 68);
      const careerLines = (doc.splitTextToSize(careerLabel, infoMaxW) as string[]).slice(0, 2);
      doc.text(careerLines, infoX, cursorY);
      cursorY += careerLines.length * 4.4 + 1.2;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      const studentLines = (
        doc.splitTextToSize(`Estudiante: ${resolvedStudentName}`, infoMaxW) as string[]
      ).slice(0, 2);
      doc.text(studentLines, infoX, cursorY);
      cursorY += studentLines.length * 4.8 + 1.2;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(15, 39, 68);
      doc.text(
        `Cuenta: ${profile?.studentAccountNumber || 'No registrada'}`,
        infoX,
        cursorY
      );
      cursorY += 5;

      if (profile?.facultyName) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        const facultyLines = (
          doc.splitTextToSize(`Facultad: ${profile.facultyName}`, infoMaxW) as string[]
        ).slice(0, 1);
        doc.text(facultyLines, infoX, cursorY);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(5, 150, 105);
      doc.text(
        `Resumen: ${totals.count} clases aprobadas · ${totals.uv} UV · Índice ${totals.average.toFixed(2)}%`,
        infoX,
        cardTop + cardHeight - 3.5,
        { maxWidth: infoMaxW }
      );

      // Table Header
      let y = cardTop + cardHeight + 7;
      const drawTableHeader = (currY: number) => {
        doc.setFillColor(15, 39, 68);
        doc.rect(margin, currY, pageWidth - margin * 2, 7.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text('#', margin + 2.5, currY + 5);
        doc.text('Código', margin + 10, currY + 5);
        doc.text('Asignatura / Unidad Curricular', margin + 32, currY + 5);
        doc.text('Período', margin + 118, currY + 5);
        doc.text('UV', margin + 156, currY + 5, { align: 'right' });
        doc.text('Nota', margin + 172, currY + 5, { align: 'right' });
        doc.text('Obs.', margin + 183, currY + 5, { align: 'right' });
        return currY + 7.5;
      };

      y = drawTableHeader(y);

      visibleCourses.forEach((c, idx) => {
        if (y > pageHeight - 20) {
          doc.addPage();
          y = drawTableHeader(16);
        }
        if (idx % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, pageWidth - margin * 2, 6.8, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + 6.8, pageWidth - margin, y + 6.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(String(idx + 1), margin + 2.5, y + 4.7);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(c.code || '—', margin + 10, y + 4.7);

        doc.setFont('helvetica', 'normal');
        const trimmedName =
          c.name.length > 46 ? `${c.name.slice(0, 44).trim()}…` : c.name;
        doc.text(trimmedName, margin + 32, y + 4.7);

        doc.setTextColor(71, 85, 105);
        doc.text((c.approvedPeriod || 'Registrada').slice(0, 18), margin + 118, y + 4.7);

        doc.text(String(c.uv), margin + 156, y + 4.7, { align: 'right' });
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(5, 150, 105);
        doc.text(`${c.grade}%`, margin + 172, y + 4.7, { align: 'right' });
        doc.text('APR', margin + 183, y + 4.7, { align: 'right' });

        y += 6.8;
      });

      const pageCount = doc.getNumberOfPages();
      for (let i = 1; i <= pageCount; i += 1) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `UNAH Score · ${resolvedStudentName} · Cuenta ${profile?.studentAccountNumber || 'UNAH'} · Página ${i} de ${pageCount}`,
          pageWidth / 2,
          pageHeight - 8,
          { align: 'center' }
        );
      }

      const acctFile = (profile?.studentAccountNumber || 'unah').replace(/[^0-9a-zA-Z_-]/g, '');
      doc.save(`historial_clases_aprobadas_${acctFile || 'unah'}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  if (approvedCourses.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
          No hay notas aprobadas en tu listado todavía
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Sincroniza tu vinculación UNAH o importa tu Historial Académico oficial del Sistema de Registro para ver aquí tus clases aprobadas (sin edición manual).
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Importar Historial Registro UNAH
          </button>
          {courses.length > 0 && onGoToPensum && (
            <button
              type="button"
              onClick={onGoToPensum}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
            >
              Ver Pensum Completo
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="p-6 border-b border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <FacultyEmblem
              imageUrl={profile?.careerLogoUrl || profile?.facultyImageUrl}
              facultyName={profile?.facultyName}
              careerName={profile?.careerName}
              sizeClass="w-14 h-14 rounded-xl"
              iconClass="w-6 h-6"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Listado Oficial de Notas Aprobadas
              </h2>
              <p className="text-xs text-slate-700 dark:text-slate-200 font-medium mt-0.5 truncate">
                {profile?.careerName || 'Carrera UNAH'} · {resolvedStudentName}
              </p>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                Cuenta: {profile?.studentAccountNumber || 'No registrada'}
                {profile?.facultyName ? ` · ${profile.facultyName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              Descargar Historial PDF
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={onOpenCampusImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sincronizar Registro
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Clases Aprobadas</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {totals.count}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">UV Aprobadas</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {totals.uv}
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Índice Ponderado</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {totals.average.toFixed(2)}%
            </p>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Períodos Cursados</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {totals.periodsCount}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setGroupByPeriod(true)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                groupByPeriod
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Agrupado por Período PAC ({groupedSections.length})
            </button>
            <button
              type="button"
              onClick={() => setGroupByPeriod(false)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                !groupByPeriod
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Lista Corrida ({visibleCourses.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="transcript-period-filter" className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Filtrar período:
            </label>
            <select
              id="transcript-period-filter"
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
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

      {groupByPeriod ? (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {groupedSections.map((section) => (
            <div key={section.period}>
              <div className="bg-slate-50 dark:bg-slate-800/70 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 font-mono">
                  {section.period}
                </h3>
                <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>
                    {section.list.length} {section.list.length === 1 ? 'clase' : 'clases'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span>
                    <strong className="font-mono text-slate-900 dark:text-slate-100">{section.uv}</strong> UV
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span>
                    Índice del período:{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">{section.index.toFixed(1)}%</strong>
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 px-5 w-10 text-right">#</th>
                      <th className="py-2 px-4 w-28">Código</th>
                      <th className="py-2 px-4">Unidad Curricular</th>
                      <th className="py-2 px-4 text-right w-16">UV</th>
                      <th className="py-2 px-4 text-right w-24">Calificación</th>
                      <th className="py-2 px-4 w-20">Obs.</th>
                      <th className="py-2 px-5 text-right w-20">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {section.list.map((course, idx) => (
                      <tr key={course.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-400 dark:text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {course.code}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200 font-medium">
                          <span>{course.name}</span>
                          {course.courseType && course.courseType !== 'asignatura' && (
                            <span className="ml-2 text-[11px] text-sky-700 dark:text-sky-400 font-normal">
                              · {getCourseTypeLabel(course.courseType)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {course.uv}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {course.grade}%
                        </td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          APR
                        </td>
                        <td className="py-2.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenGradeModal(course)}
                            aria-label={`Ver detalle oficial de ${course.code}`}
                            className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
                          >
                            <Eye className="w-3.5 h-3.5" />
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
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-3 px-4 w-12 text-right">#</th>
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Unidad Curricular</th>
                <th className="py-3 px-4 text-right">UV</th>
                <th className="py-3 px-4">Período</th>
                <th className="py-3 px-4 text-right">Calificación</th>
                <th className="py-3 px-4">Obs.</th>
                <th className="py-3 px-4 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {visibleCourses.map((course, idx) => (
                <tr key={course.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {idx + 1}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {course.code}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200 font-medium">
                    <span>{course.name}</span>
                    {course.courseType && course.courseType !== 'asignatura' && (
                      <span className="ml-2 text-[11px] text-sky-700 dark:text-sky-400 font-normal">
                        · {getCourseTypeLabel(course.courseType)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {course.uv}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {course.approvedPeriod || 'Registrada'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {course.grade}%
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    APR
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenGradeModal(course)}
                      aria-label={`Ver detalle oficial de ${course.code}`}
                      className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="bg-slate-50 dark:bg-slate-800/70 px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
        <span>
          Total en listado: <strong className="font-mono text-slate-900 dark:text-slate-100">{totals.count}</strong> asignaturas aprobadas
        </span>
        <div className="flex items-center gap-4">
          <span>
            Total UV: <strong className="font-mono text-slate-900 dark:text-slate-100">{totals.uv}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
          <span>
            Índice Global: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{totals.average.toFixed(2)}%</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
