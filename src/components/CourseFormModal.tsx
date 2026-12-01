import React, { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import type { CourseRecord, DifficultyLevel } from '../types/academic';

interface CourseFormModalProps {
  isOpen: boolean;
  editingCourse: CourseRecord | null;
  onClose: () => void;
  onSave: (
    courseId: string | null,
    data: {
      code: string;
      name: string;
      uv: number;
      difficulty: DifficultyLevel;
      difficultyScore: number;
      difficultyReason: string;
      prerequisites: string[];
      blockOrder: number;
      approved: boolean;
      grade: number;
      approvedPeriod: string;
    }
  ) => Promise<void>;
}

export function CourseFormModal({
  isOpen,
  editingCourse,
  onClose,
  onSave,
}: CourseFormModalProps) {
  const [code, setCode] = useState(editingCourse?.code ?? '');
  const [name, setName] = useState(editingCourse?.name ?? '');
  const [uv, setUv] = useState(String(editingCourse?.uv ?? 4));
  const [blockOrder, setBlockOrder] = useState(String(editingCourse?.blockOrder ?? 1));
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(
    editingCourse?.difficulty ?? 'media'
  );
  const [difficultyReason, setDifficultyReason] = useState(
    editingCourse?.difficultyReason ?? ''
  );
  const [prerequisitesText, setPrerequisitesText] = useState(
    editingCourse?.prerequisites.join(', ') ?? ''
  );
  const [approved, setApproved] = useState(editingCourse?.approved ?? false);
  const [grade, setGrade] = useState(
    editingCourse && editingCourse.grade >= 65 ? String(editingCourse.grade) : '82'
  );
  const [approvedPeriod, setApprovedPeriod] = useState(
    editingCourse?.approvedPeriod || '2026 - I PAC'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (code.trim().length < 2 || name.trim().length < 2) {
      setError('Ingresa un código válido (ej. MM-110) y el nombre completo de la asignatura.');
      return;
    }

    const numGrade = Number(grade);
    if (approved && (Number.isNaN(numGrade) || numGrade < 65 || numGrade > 100)) {
      setError('La nota aprobada debe estar entre 65% y 100%.');
      return;
    }

    const prerequisites = prerequisitesText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length >= 2)
      .slice(0, 10);

    setSaving(true);
    try {
      await onSave(editingCourse?.id ?? null, {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        uv: Math.min(12, Math.max(1, Math.round(Number(uv) || 4))),
        difficulty,
        difficultyScore: difficulty === 'facil' ? 2 : difficulty === 'dificil' ? 8 : 5,
        difficultyReason:
          difficultyReason.trim() ||
          (difficulty === 'facil'
            ? 'Clasificada como fácil por carga accesible.'
            : difficulty === 'dificil'
              ? 'Clasificada como difícil por alta exigencia.'
              : 'Asignatura de complejidad intermedia.'),
        prerequisites,
        blockOrder: Math.min(20, Math.max(0, Math.round(Number(blockOrder) || 1))),
        approved,
        grade: approved ? numGrade : 0,
        approvedPeriod: approved ? approvedPeriod.trim() || '2026 - I PAC' : '',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la asignatura.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-form-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 id="course-form-title" className="text-base font-bold text-slate-900">
            {editingCourse ? `Editar ${editingCourse.code}` : 'Agregar Asignatura al Pensum'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="MM-110"
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre de la Asignatura
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Matemática I"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                UV (Créditos)
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={uv}
                onChange={(e) => setUv(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bloque Pensum
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={blockOrder}
                onChange={(e) => setBlockOrder(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Requisitos (códigos)
              </label>
              <input
                type="text"
                value={prerequisitesText}
                onChange={(e) => setPrerequisitesText(e.target.value)}
                placeholder="MM-110, IS-110"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Dificultad de la Clase
            </label>
            <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg">
              {(['facil', 'media', 'dificil'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    difficulty === lvl
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl === 'facil' ? 'Fácil' : lvl === 'dificil' ? 'Difícil' : 'Media'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nota o motivo de dificultad (opcional)
            </label>
            <input
              type="text"
              value={difficultyReason}
              onChange={(e) => setDifficultyReason(e.target.value)}
              placeholder="Ej. Alta carga de laboratorio y exámenes prácticos"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              Marcar esta clase como aprobada
            </label>

            {approved && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nota (65 - 100%)
                  </label>
                  <input
                    type="number"
                    min={65}
                    max={100}
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Período
                  </label>
                  <input
                    type="text"
                    value={approvedPeriod}
                    onChange={(e) => setApprovedPeriod(e.target.value)}
                    placeholder="2026 - I PAC"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required
                  />
                </div>
              </div>
            )}
          </div>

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
              Guardar Asignatura
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
