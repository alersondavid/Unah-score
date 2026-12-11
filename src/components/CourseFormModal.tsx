import React, { useMemo, useState } from 'react';
import { Check, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import {
  evaluateCourseDifficultyAndComplexity,
  formatInstructorAsLic,
  inferCourseType,
  type CourseRecord,
  type CourseType,
  type DifficultyLevel,
} from '../types/academic';
import { DifficultyText } from './DifficultyText';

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
      courseType: CourseType;
      difficulty: DifficultyLevel;
      difficultyScore: number;
      difficultyReason: string;
      prerequisites: string[];
      blockOrder: number;
      approved: boolean;
      grade: number;
      approvedPeriod: string;
      instructorName?: string;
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
  const [courseType, setCourseType] = useState<CourseType>(
    editingCourse?.courseType ?? 'asignatura'
  );
  const [blockOrder, setBlockOrder] = useState(String(editingCourse?.blockOrder ?? 1));
  const [prerequisitesText, setPrerequisitesText] = useState(
    editingCourse?.prerequisites.join(', ') ?? ''
  );
  const [instructorName, setInstructorName] = useState(editingCourse?.instructorName ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedPrereqs = useMemo(
    () =>
      prerequisitesText
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length >= 2)
        .slice(0, 10),
    [prerequisitesText]
  );

  const computedDifficulty = useMemo(() => {
    if (editingCourse) {
      return {
        difficulty: editingCourse.difficulty,
        difficultyScore: editingCourse.difficultyScore,
        difficultyReason: editingCourse.difficultyReason,
      };
    }
    return evaluateCourseDifficultyAndComplexity({
      code,
      name,
      uv: Math.min(12, Math.max(1, Math.round(Number(uv) || 4))),
      blockOrder: Math.min(20, Math.max(0, Math.round(Number(blockOrder) || 1))),
      prerequisites: parsedPrereqs,
      courseType,
    });
  }, [editingCourse, code, name, uv, blockOrder, parsedPrereqs, courseType]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (code.trim().length < 2 || name.trim().length < 2) {
      setError('Ingresa un código válido (ej. MM-110, TL-101) y el nombre completo.');
      return;
    }

    setSaving(true);
    try {
      await onSave(editingCourse?.id ?? null, {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        uv: Math.min(12, Math.max(1, Math.round(Number(uv) || 4))),
        courseType: courseType || inferCourseType(name),
        difficulty: computedDifficulty.difficulty,
        difficultyScore: computedDifficulty.difficultyScore,
        difficultyReason: computedDifficulty.difficultyReason,
        prerequisites: parsedPrereqs,
        blockOrder: Math.min(20, Math.max(0, Math.round(Number(blockOrder) || 1))),
        approved: editingCourse?.approved ?? false,
        grade: editingCourse?.grade ?? 0,
        approvedPeriod: editingCourse?.approvedPeriod ?? '',
        instructorName: formatInstructorAsLic(instructorName),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la unidad curricular.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-form-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="course-form-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
            {editingCourse ? `Editar ${editingCourse.code}` : 'Agregar Clase, Taller o Práctica'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Código
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="MM-110"
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                required
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nombre completo
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  const v = e.target.value;
                  setName(v);
                  if (!editingCourse) {
                    setCourseType(inferCourseType(v));
                  }
                }}
                placeholder="Ej. Taller de Diseño, Práctica Profesional..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Tipo en el Pensum
            </label>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'asignatura', label: 'Asignatura' },
                  { id: 'taller', label: 'Taller' },
                  { id: 'practica', label: 'Práctica' },
                  { id: 'unipersonal', label: 'Unipersonal' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCourseType(item.id)}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    courseType === item.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                UV (Créditos)
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={uv}
                onChange={(e) => setUv(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Bloque Pensum
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={blockOrder}
                onChange={(e) => setBlockOrder(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Requisitos
              </label>
              <input
                type="text"
                value={prerequisitesText}
                onChange={(e) => setPrerequisitesText(e.target.value)}
                placeholder="MM-110, IS-110"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Docente que imparte la clase (opcional)
            </label>
            <input
              type="text"
              value={instructorName}
              onChange={(e) => setInstructorName(e.target.value)}
              placeholder="Se extrae automáticamente del Campus Virtual o ingrésalo aquí"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                Dificultad y Complejidad Real (Solo lectura)
              </span>
              <DifficultyText
                difficulty={computedDifficulty.difficulty}
                score={computedDifficulty.difficultyScore}
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {computedDifficulty.difficultyReason ||
                'Clasificación académica automática según complejidad real del pensum (no editable).'}
            </p>
          </div>

          {editingCourse && (editingCourse.approved || editingCourse.grade > 0) && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Nota oficial protegida ({editingCourse.approved ? 'Registro' : 'Campus'})
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {editingCourse.grade}%
              </span>
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Guardar Unidad
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

