import React, { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { isCourseInProgress, type CourseRecord } from '../types/academic';
import { DifficultyText } from './DifficultyText';

interface GradeModalProps {
  course: CourseRecord | null;
  onClose: () => void;
  onSaveGrade: (
    courseId: string,
    approved: boolean,
    grade: number,
    approvedPeriod: string
  ) => Promise<void>;
}

const SUGGESTED_PERIODS = [
  '2024 - I PAC',
  '2024 - II PAC',
  '2024 - III PAC',
  '2025 - I PAC',
  '2025 - II PAC',
  '2025 - III PAC',
  '2026 - I PAC',
  '2026 - II PAC',
  '2026 - III PAC',
];

type GradeMode = 'approved' | 'in_progress' | 'pending';

export function GradeModal({ course, onClose, onSaveGrade }: GradeModalProps) {
  const initialMode: GradeMode = !course
    ? 'approved'
    : course.approved
      ? 'approved'
      : isCourseInProgress(course)
        ? 'in_progress'
        : 'pending';

  const [mode, setMode] = useState<GradeMode>(initialMode);
  const [grade, setGrade] = useState(
    course && course.grade > 0 ? String(course.grade) : initialMode === 'in_progress' ? '' : '80'
  );
  const [period, setPeriod] = useState(
    course?.approvedPeriod || '2026 - III PAC'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!course) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedGrade = grade.trim();
    const numGrade = trimmedGrade === '' ? 0 : Math.round(Number(trimmedGrade));
    if (mode === 'approved') {
      if (trimmedGrade === '' || Number.isNaN(numGrade) || numGrade < 65 || numGrade > 100) {
        setError('En la UNAH la nota mínima de aprobación oficial es 65% y máxima 100%.');
        return;
      }
      if (!period.trim()) {
        setError('Indica el período académico en que aprobaste la clase.');
        return;
      }
    } else if (mode === 'in_progress') {
      if (Number.isNaN(numGrade) || numGrade < 0 || numGrade > 100) {
        setError('Ingresa una nota parcial entre 0% y 100% (deja vacío o en 0 si aún no tienes nota).');
        return;
      }
      if (!period.trim()) {
        setError('Indica el período PAC actual (ej. 2026 - III PAC).');
        return;
      }
    }

    setSaving(true);
    try {
      const nextApproved = mode === 'approved';
      const nextGrade = mode === 'pending' ? 0 : numGrade;
      const nextPeriod = mode === 'pending' ? '' : period.trim();
      await onSaveGrade(course.id, nextApproved, nextGrade, nextPeriod);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la nota.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grade-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <p className="text-xs font-mono font-semibold text-slate-500">
              {course.code} · {course.uv} UV
            </p>
            <h2 id="grade-modal-title" className="text-base font-bold text-slate-900">
              {course.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-100">
            <span className="text-slate-600">Dificultad clasificada</span>
            <DifficultyText difficulty={course.difficulty} score={course.difficultyScore} />
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('approved');
                if (Number(grade) < 65) setGrade('80');
              }}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'approved' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Aprobada Oficial
            </button>
            <button
              type="button"
              onClick={() => setMode('in_progress')}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'in_progress' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              En Curso (Parcial)
            </button>
            <button
              type="button"
              onClick={() => setMode('pending')}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'pending' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pendiente
            </button>
          </div>

          {mode === 'in_progress' && (
            <p className="text-xs text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 leading-relaxed">
              Usa este modo para calcular tu índice del período y tu índice general proyectado con notas parciales o de Campus Virtual antes de que Registro UNAH publique los resultados oficiales.
            </p>
          )}

          {mode !== 'pending' && (
            <>
              <div>
                <label
                  htmlFor="grade-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {mode === 'approved'
                    ? 'Nota final obtenida (65 - 100%)'
                    : 'Nota actual o proyectada (opcional: 1 - 100%)'}
                </label>
                <input
                  id="grade-input"
                  type="number"
                  min={mode === 'approved' ? 65 : 0}
                  max={100}
                  step={1}
                  placeholder={mode === 'in_progress' ? 'Sin nota parcial aún' : undefined}
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required={mode === 'approved'}
                />
              </div>

              <div>
                <label
                  htmlFor="period-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Período académico (PAC)
                </label>
                <input
                  id="period-input"
                  type="text"
                  list="unah-periods-list"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  placeholder="Ej. 2026 - III PAC"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required
                />
                <datalist id="unah-periods-list">
                  {SUGGESTED_PERIODS.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
            </>
          )}

          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Guardar Registro
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
