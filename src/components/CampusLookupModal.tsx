import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  GraduationCap,
  Link2,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import type { CourseRecord } from '../types/academic';

interface CampusActivityItem {
  name: string;
  gradeText: string;
  percentage: number | null;
}

interface CampusLookupResult {
  found: boolean;
  requiresLink?: boolean;
  courseCode: string;
  courseName: string;
  grade: number | null;
  activities: CampusActivityItem[];
  campusSummary: string;
  courseUrl: string;
  message: string;
}

interface CampusLookupModalProps {
  course: CourseRecord | null;
  unahLinked: boolean;
  defaultPeriodLabel?: string;
  onClose: () => void;
  onOpenUnahLink: () => void;
  onSaveCampusInfo: (
    courseId: string,
    campusSummary: string,
    grade?: number,
    periodLabel?: string
  ) => Promise<void>;
}

export const CampusLookupModal: React.FC<CampusLookupModalProps> = ({
  course,
  unahLinked,
  defaultPeriodLabel = '2026 - III PAC',
  onClose,
  onOpenUnahLink,
  onSaveCampusInfo,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<CampusLookupResult | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  const runLookup = async (overridePastedText?: string) => {
    if (!course) return;
    setLoading(true);
    setError(null);
    setSavedOk(false);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('Debes iniciar sesión para consultar Campus Virtual.');
      }
      const res = await fetch('/api/unah/campus-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          courseCode: course.code,
          courseName: course.name,
          pastedHtmlOrText: overridePastedText ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo consultar la clase en Campus Virtual.');
      }
      setResult(data as CampusLookupResult);
      if (!data.found && !overridePastedText) {
        setShowPasteBox(true);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al consultar la clase en Campus Virtual UNAH.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!course) {
      setResult(null);
      setPastedText('');
      setShowPasteBox(false);
      setError(null);
      setSavedOk(false);
      return;
    }

    if (unahLinked) {
      void runLookup();
    } else {
      setResult(null);
      setShowPasteBox(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course?.id, unahLinked]);

  if (!course) return null;

  const handleSave = async () => {
    if (!result) return;
    setSaving(true);
    setError(null);
    try {
      const summaryToSave =
        result.campusSummary ||
        (result.grade !== null
          ? `Avance Campus Virtual: ${result.grade}%`
          : course.campusSummary || 'Clase visualizada en Campus Virtual UNAH.');
      await onSaveCampusInfo(
        course.id,
        summaryToSave,
        result.grade !== null ? result.grade : course.grade > 0 ? course.grade : undefined,
        course.approvedPeriod || defaultPeriodLabel
      );
      setSavedOk(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo guardar el avance en tu curso.'
      );
    } finally {
      setSaving(false);
    }
  };

  const displayGrade =
    result?.grade !== null && result?.grade !== undefined
      ? result.grade
      : course.grade > 0
        ? course.grade
        : null;

  const targetCampusUrl =
    result?.courseUrl || 'https://campusvirtualtrimestral.unah.edu.hn/my/';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Consulta de clase en Campus Virtual UNAH"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>{course.code}</span>
              <span aria-hidden="true">·</span>
              <span>{course.uv} UV</span>
              <span aria-hidden="true">·</span>
              <span>{course.approvedPeriod || defaultPeriodLabel}</span>
            </div>
            <h2 className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {course.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar consulta Campus Virtual"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Score & Action bar */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
            <div className="sm:col-span-5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 flex flex-col justify-between">
              <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                Puntaje del Proceso en Curso
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {displayGrade !== null ? `${displayGrade}%` : '—'}
                </span>
                {displayGrade !== null && (
                  <span
                    className={`text-xs font-semibold ${
                      displayGrade >= 65
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {displayGrade >= 65 ? 'Aprobando' : 'En progreso'}
                  </span>
                )}
              </div>
            </div>

            <div className="sm:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 flex flex-col justify-between gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Visualización en Campus Virtual UNAH
                </span>
                <a
                  href={targetCampusUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Abrir aula en Campus Virtual
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {unahLinked ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void runLookup()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    Buscar en Campus Virtual
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUnahLink();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Vincular Cuenta UNAH
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowPasteBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Pegar calificaciones del aula
                </button>
              </div>
            </div>
          </div>

          {loading && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 text-xs text-slate-600 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
              Buscando {course.code} — {course.name} en tu Campus Virtual UNAH...
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-3">
              <div
                className={`rounded-xl border p-3.5 text-xs ${
                  result.found
                    ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
                    : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-900 dark:text-amber-200'
                }`}
              >
                <p className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  {result.message}
                </p>
                {result.campusSummary && (
                  <p className="mt-1 text-[11px] opacity-90">{result.campusSummary}</p>
                )}
              </div>

              {result.activities.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200">
                    Actividades y Calificaciones Detectadas ({result.activities.length})
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {result.activities.map((act, idx) => (
                      <div
                        key={`${act.name}-${idx}`}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="text-slate-700 dark:text-slate-200 truncate">
                          {act.name}
                        </span>
                        <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                          <span className="text-slate-500 dark:text-slate-400">
                            {act.gradeText}
                          </span>
                          {act.percentage !== null && (
                            <span className="font-bold text-indigo-700 dark:text-indigo-400">
                              {act.percentage}%
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!result && course.campusSummary && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 text-xs text-slate-600 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-slate-100">Resumen guardado:</strong>{' '}
              {course.campusSummary}
            </div>
          )}

          {showPasteBox && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Pega el texto de Calificaciones de esta clase en Campus Virtual (opcional)
              </p>
              <textarea
                rows={4}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Abre tu curso en Campus Virtual -> Calificaciones, copia la tabla (Ctrl+A, Ctrl+C) y pégala aquí para calcular y guardar tu puntaje en curso..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={loading || !pastedText.trim()}
                  onClick={() => void runLookup(pastedText)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  Analizar Calificaciones Pegadas
                </button>
              </div>
            </div>
          )}

          {savedOk && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Avance de Campus Virtual guardado en {course.code}.
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Cerrar
          </button>
          {result && result.found && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Guardar Avance en En Curso
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
