import { GraduationCap, Lock, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  formatInstructorAsLic,
  getCourseTypeLabel,
  isCourseInProgress,
  type CourseRecord,
} from '../types/academic';
import { DifficultyText } from './DifficultyText';

interface GradeModalProps {
  course: CourseRecord | null;
  onClose: () => void;
  onOpenUnahSync: () => void;
  onLookupCampusCourse?: (course: CourseRecord) => void;
}

export function GradeModal({
  course,
  onClose,
  onOpenUnahSync,
  onLookupCampusCourse,
}: GradeModalProps) {
  if (!course) return null;

  const inProgress = isCourseInProgress(course);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grade-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
              {course.code} · {getCourseTypeLabel(course.courseType)} · {course.uv} UV
            </p>
            <h2 id="grade-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
              {course.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between text-xs pb-3 border-b border-slate-100 dark:border-slate-800">
            <span className="text-slate-600 dark:text-slate-400">Dificultad</span>
            <DifficultyText difficulty={course.difficulty} score={course.difficultyScore} />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <p className="text-slate-500 dark:text-slate-400">Estado Académico</p>
              <p className="mt-1 font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                {course.approved ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                )}
                {course.approved
                  ? 'Aprobada Oficial'
                  : inProgress
                    ? course.grade >= 65
                      ? 'En Campus (≥65% · Esperando Registro)'
                      : 'En Curso (Campus Virtual)'
                    : 'Pendiente'}
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <p className="text-slate-500 dark:text-slate-400">
                {course.approved ? 'Nota Registro UNAH' : 'Puntos Acumulados (Campus)'}
              </p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {course.approved
                  ? `${course.grade}%`
                  : course.grade > 0
                    ? `${course.grade} / 100 pts`
                    : '0 / 100 pts'}
              </p>
            </div>
          </div>

          {course.approvedPeriod && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Período registrado</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {course.approvedPeriod}
              </span>
            </div>
          )}

          {(course.instructorName?.trim() || inProgress) && (
            <div className="flex items-center justify-between text-xs gap-3">
              <span className="text-slate-500 dark:text-slate-400">Docente</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                {course.instructorName?.trim()
                  ? formatInstructorAsLic(course.instructorName)
                  : 'Por sincronizar en Campus Virtual'}
              </span>
            </div>
          )}

          {course.prerequisites.length > 0 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Requisitos</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {course.prerequisites.join(', ')}
              </span>
            </div>
          )}

          {inProgress && (
            <div className="p-3 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 text-xs text-indigo-900 dark:text-indigo-200">
              <strong className="font-semibold">Puntaje acumulado Campus Virtual:</strong>{' '}
              {course.grade > 0
                ? `${course.grade} / 100 pts`
                : 'Curso activo sin puntaje acumulado aún'}
            </div>
          )}

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            Por legalidad de los portales oficiales de la UNAH (Registro y Campus Virtual), las notas no se editan de forma manual. Se actualizan únicamente mediante vinculación o importación oficial.
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cerrar
            </button>
            {inProgress && onLookupCampusCourse && (
              <button
                type="button"
                onClick={() => {
                  const target = course;
                  onClose();
                  onLookupCampusCourse(target);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                Buscar en Campus Virtual
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenUnahSync();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sincronizar UNAH
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
