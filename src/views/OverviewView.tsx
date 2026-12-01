import { ArrowRight, BookOpen, CalendarRange, CheckCircle2, ExternalLink, GraduationCap, ImagePlus, RefreshCw, Upload } from 'lucide-react';
import { DifficultyText } from '../components/DifficultyText';
import { FacultyEmblem } from '../components/FacultyEmblem';
import { PeriodIndexChart } from '../components/PeriodIndexChart';
import { PeriodProjectionCard } from '../components/PeriodProjectionCard';
import { UvCircularProgress } from '../components/UvCircularProgress';
import type {
  AcademicStats,
  CourseRecord,
  StudyPlanPeriod,
  UserProfile,
} from '../types/academic';
import { getCourseUnmetPrerequisites } from '../utils/studyPlanGenerator';

interface OverviewViewProps {
  profile: UserProfile | null;
  courses: CourseRecord[];
  plans: StudyPlanPeriod[];
  stats: AcademicStats;
  onOpenUploadPensum: () => void;
  onOpenCampusImport: () => void;
  onOpenFacultyModal: () => void;
  onNavigate: (tab: 'overview' | 'grades' | 'in_progress' | 'plan') => void;
  onOpenGradeModal: (course: CourseRecord) => void;
  onRecordCourseGrade: (
    courseId: string,
    approved: boolean,
    grade: number,
    approvedPeriod: string
  ) => Promise<void>;
  onPromoteInProgress: (inProgressCourses: CourseRecord[]) => Promise<void>;
}

export function OverviewView({
  profile,
  courses,
  plans,
  stats,
  onOpenUploadPensum,
  onOpenCampusImport,
  onOpenFacultyModal,
  onNavigate,
  onOpenGradeModal,
  onRecordCourseGrade,
  onPromoteInProgress,
}: OverviewViewProps) {
  const approvedCodes = new Set(
    courses.filter((c) => c.approved).map((c) => c.code.toUpperCase())
  );

  const eligiblePending = courses
    .filter((c) => !c.approved && getCourseUnmetPrerequisites(c, approvedCodes).length === 0)
    .slice(0, 6);

  const recentApproved = courses
    .filter((c) => c.approved)
    .slice(-5)
    .reverse();

  const nextPlanPeriod = plans[0] ?? null;
  const courseById = new Map(courses.map((c) => [c.id, c]));

  if (courses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto my-8 space-y-5">
        <img
          src="/assets/aistudio/images__2__4b65ea4b.jpg"
          alt="UNAH Pumas"
          referrerPolicy="no-referrer"
          className="w-16 h-16 mx-auto rounded-xl object-cover border border-slate-200"
        />
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-slate-900">
            Bienvenido a UNAH Score{profile?.displayName ? `, ${profile.displayName.split(' ')[0]}` : ''}
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Sube tu pensum en PDF, imagen o texto para que identifiquemos automáticamente qué clases son fáciles y cuáles difíciles, registres tus notas aprobadas y armes tu plan de estudio por PAC.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onOpenUploadPensum}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <Upload className="w-4 h-4" />
            Subir Mi Pensum o Cargar Plantilla
          </button>
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            Registrar Notas desde Registro UNAH
          </button>
          <button
            type="button"
            onClick={onOpenFacultyModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            Imagen de Facultad
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Career & Faculty Identity Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <FacultyEmblem
            imageUrl={profile?.facultyImageUrl}
            facultyName={profile?.facultyName}
            careerName={profile?.careerName}
            sizeClass="w-16 h-16 rounded-xl"
            iconClass="w-7 h-7"
          />
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 truncate">
              {profile?.careerName || 'Carrera UNAH'}
            </h1>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {profile?.facultyName
                ? profile.facultyName
                : 'Agrega el nombre y la imagen de tu facultad UNAH'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCampusImport}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Actualizar Notas
          </button>
          <button
            type="button"
            onClick={onOpenFacultyModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ImagePlus className="w-4 h-4" />
            {profile?.facultyImageUrl ? 'Cambiar Imagen de Facultad' : 'Colocar Imagen de Facultad'}
          </button>
        </div>
      </section>

      {/* 4-Column Academic KPI Strip */}
      <section aria-label="Resumen Académico UNAH" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Índice Académico Ponderado</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {stats.approvedUv > 0 ? `${stats.weightedAverage.toFixed(1)}%` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Escala UNAH 0–100% · Mínimo aprobación 65%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Clases Aprobadas</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {stats.approvedCourses}
            <span className="text-base font-normal text-slate-400"> / {stats.totalCourses}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {stats.pendingCourses} asignaturas pendientes
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Unidades Valorativas (UV)</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {stats.approvedUv}
            <span className="text-base font-normal text-slate-400"> / {stats.totalUv}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {stats.totalUv - stats.approvedUv} UV restantes en pensum
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Avance de Carrera</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900">
            {stats.progressPercent.toFixed(1)}%
          </p>
          <div className="mt-2.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, stats.progressPercent)}%` }}
            />
          </div>
        </div>
      </section>

      {/* Anticipated Period & Projected General Index Calculator */}
      <PeriodProjectionCard
        courses={courses}
        onUpdateCourseGrade={onRecordCourseGrade}
        onPromoteInProgress={onPromoteInProgress}
        onOpenCampusImport={onOpenCampusImport}
        onNavigateToInProgress={() => onNavigate('in_progress')}
      />

      {/* Circular UV Progress Bar */}
      <UvCircularProgress
        approvedUv={stats.approvedUv}
        totalUv={stats.totalUv}
        courses={courses}
        careerName={profile?.careerName}
      />

      {/* Period Academic Index Evolution Bar Chart */}
      <PeriodIndexChart
        courses={courses}
        overallAverage={stats.weightedAverage}
        onNavigateToGrades={() => onNavigate('grades')}
      />

      {/* Difficulty Classification Overview */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Clasificación de Dificultad de tu Pensum
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {profile?.careerName || 'Carrera UNAH'} · Distribución entre clases fáciles, medias y difíciles
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('plan')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <CalendarRange className="w-4 h-4" />
            Planificar Períodos
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div className="border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <DifficultyText difficulty="facil" />
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {stats.easyApproved + stats.easyPending} total
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.easyPending} <span className="text-xs font-sans font-normal text-slate-500">por cursar</span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {stats.easyApproved} aprobadas · Ideales para equilibrar carga académica
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <DifficultyText difficulty="media" />
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {stats.mediumApproved + stats.mediumPending} total
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.mediumPending} <span className="text-xs font-sans font-normal text-slate-500">por cursar</span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {stats.mediumApproved} aprobadas · Carga disciplinar intermedia
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between">
              <DifficultyText difficulty="dificil" />
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {stats.hardApproved + stats.hardPending} total
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.hardPending} <span className="text-xs font-sans font-normal text-slate-500">por cursar</span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {stats.hardApproved} aprobadas · Requieren mayor dedicación semanal
            </p>
          </div>
        </div>
      </section>

      {/* Two-Column Split: Eligible Next Courses + Recent Grades / Next Planned Period */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Clases Habilitadas para Cursar
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Asignaturas pendientes cuyos requisitos ya aprobaste
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('grades')}
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
              >
                Ver todas
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {eligiblePending.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
                Todas las asignaturas habilitadas han sido aprobadas.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {eligiblePending.map((course) => (
                  <div
                    key={course.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-900">
                          {course.code}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {course.uv} UV
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <DifficultyText difficulty={course.difficulty} showIcon={false} />
                      </div>
                      <p className="text-sm font-medium text-slate-900 truncate mt-0.5">
                        {course.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenGradeModal(course)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Aprobar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          {nextPlanPeriod ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Próximo Período Planificado: {nextPlanPeriod.label}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Meta: {nextPlanPeriod.targetEasy} Fáciles · {nextPlanPeriod.targetMedium} Medias · {nextPlanPeriod.targetHard} Difíciles
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('plan')}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Editar plan
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {nextPlanPeriod.courseIds.map((cid) => {
                  const c = courseById.get(cid);
                  if (!c) return null;
                  return (
                    <div key={cid} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-xs font-mono font-semibold text-slate-500">
                          {c.code}
                        </span>
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {c.name}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {c.uv} UV
                        </span>
                        <DifficultyText difficulty={c.difficulty} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="py-6 text-center space-y-3">
              <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">
                  Aún no has generado tu plan de estudio
                </h2>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Elige cuántas clases fáciles y difíciles deseas cursar por cada período PAC y genera tu ruta de graduación.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('plan')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                <GraduationCap className="w-4 h-4" />
                Ir al Planificador
              </button>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 space-y-3">
            {recentApproved.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-500">
                    Notas aprobadas recientes
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('grades')}
                    className="text-xs font-semibold text-slate-700 hover:text-slate-900"
                  >
                    Historial completo
                  </button>
                </div>
                <div className="space-y-1.5">
                  {recentApproved.slice(0, 3).map((c) => (
                    <div key={c.id} className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 truncate">
                        <span className="font-mono font-semibold text-slate-900 mr-1.5">{c.code}</span>
                        {c.name}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-700 shrink-0 ml-2">
                        {c.grade}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenCampusImport}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Actualizar desde Registro o Campus UNAH
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
