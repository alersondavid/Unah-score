import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BookCheck,
  CalendarRange,
  Clock,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { CampusImportModal } from './components/CampusImportModal';
import { CourseFormModal } from './components/CourseFormModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FacultyEmblem } from './components/FacultyEmblem';
import { FacultyImageModal } from './components/FacultyImageModal';
import { GradeModal } from './components/GradeModal';
import { PensumUploadModal } from './components/PensumUploadModal';
import type { SampleCourseSeed } from './data/samplePensums';
import { auth, googleProvider } from './firebase';
import {
  createSingleStudyPeriod,
  deleteCourse,
  deleteStudyPeriod,
  enrollCourseInProgress,
  ensureUserProfile,
  importCampusGrades,
  importInProgressGrades,
  importPensumCourses,
  promoteInProgressToOfficial,
  recordCourseGrade,
  saveGeneratedStudyPlan,
  subscribeToCourses,
  subscribeToPlans,
  subscribeToUserProfile,
  updateCourseDifficulty,
  updateStudyPeriod,
  updateUserCareer,
  updateUserFacultyProfile,
  upsertCourse,
} from './services/firestoreService';
import {
  computeAcademicStats,
  isCourseInProgress,
  type CourseRecord,
  type DifficultyLevel,
  type StudyPlanPeriod,
  type UserProfile,
} from './types/academic';
import type { GeneratedPeriodDraft } from './utils/studyPlanGenerator';
import { GradesView } from './views/GradesView';
import { InProgressView } from './views/InProgressView';
import { OverviewView } from './views/OverviewView';
import { StudyPlanView } from './views/StudyPlanView';

type ActiveTab = 'overview' | 'grades' | 'in_progress' | 'plan';

function UnahScoreApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [plans, setPlans] = useState<StudyPlanPeriod[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [campusImportOpen, setCampusImportOpen] = useState(false);
  const [facultyModalOpen, setFacultyModalOpen] = useState(false);
  const [gradeTarget, setGradeTarget] = useState<CourseRecord | null>(null);
  const [courseFormOpen, setCourseFormOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseRecord | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setProfile(null);
        setCourses([]);
        setPlans([]);
        setProfileReady(false);
        return;
      }

      try {
        const ensured = await ensureUserProfile(
          nextUser.uid,
          nextUser.displayName || nextUser.email?.split('@')[0] || 'Estudiante UNAH'
        );
        setProfile(ensured);
        setProfileReady(true);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'No se pudo inicializar tu perfil.'
        );
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user || !profileReady) return;

    const unsubProfile = subscribeToUserProfile(user.uid, (p) => {
      if (p) {
        setProfile(p);
      }
    });
    const unsubCourses = subscribeToCourses(user.uid, setCourses);
    const unsubPlans = subscribeToPlans(user.uid, setPlans);

    return () => {
      unsubProfile();
      unsubCourses();
      unsubPlans();
    };
  }, [user, profileReady]);

  const stats = useMemo(() => computeAcademicStats(courses), [courses]);
  const inProgressCount = useMemo(
    () => courses.filter(isCourseInProgress).length,
    [courses]
  );

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión con Google.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSaveImportedPensum = async (
    importedCourses: SampleCourseSeed[],
    detectedCareer: string,
    replaceExisting: boolean,
    facultyInfo?: {
      facultyName: string;
      facultyImageUrl: string;
    }
  ) => {
    if (!user) return;
    await importPensumCourses(
      user.uid,
      courses,
      importedCourses,
      replaceExisting,
      plans
    );

    const displayName = profile?.displayName || user.displayName || 'Estudiante UNAH';
    const nextCareer = detectedCareer.trim() || profile?.careerName || 'Carrera UNAH';
    const hasFacultyUpdate =
      Boolean(facultyInfo?.facultyName?.trim()) || Boolean(facultyInfo?.facultyImageUrl?.trim());

    if (hasFacultyUpdate) {
      await updateUserFacultyProfile(user.uid, displayName, {
        careerName: nextCareer,
        facultyName: facultyInfo?.facultyName?.trim() || profile?.facultyName || '',
        facultyImageUrl: facultyInfo?.facultyImageUrl?.trim() || profile?.facultyImageUrl || '',
      });
    } else if (detectedCareer.trim()) {
      await updateUserCareer(user.uid, displayName, detectedCareer.trim());
    }
  };

  const handleSaveGrade = async (
    courseId: string,
    approved: boolean,
    grade: number,
    approvedPeriod: string
  ) => {
    if (!user) return;
    await recordCourseGrade(user.uid, courseId, approved, grade, approvedPeriod);
  };

  const handleSaveCampusGrades = async (
    items: Array<{
      code: string;
      name: string;
      grade: number;
      uv: number;
      period?: string;
      difficulty: DifficultyLevel;
      difficultyScore: number;
      difficultyReason: string;
      matchedExistingCode: string;
    }>,
    fallbackPeriodLabel: string,
    detectedCareer?: string
  ) => {
    if (!user) {
      return { updatedCount: 0, createdCount: 0, totalSaved: 0, totalUvSaved: 0 };
    }
    const summary = await importCampusGrades(user.uid, courses, items, fallbackPeriodLabel);
    if (
      detectedCareer &&
      detectedCareer.trim().length >= 3 &&
      (!profile?.careerName || courses.length === 0)
    ) {
      await updateUserCareer(
        user.uid,
        profile?.displayName || user.displayName || 'Estudiante UNAH',
        detectedCareer.trim()
      );
    }
    return summary;
  };

  const handleSaveInProgressGrades = async (
    items: Array<{
      code: string;
      name: string;
      grade: number;
      uv: number;
      period?: string;
      difficulty: DifficultyLevel;
      difficultyScore: number;
      difficultyReason: string;
      matchedExistingCode: string;
    }>,
    fallbackPeriodLabel: string,
    detectedCareer?: string
  ) => {
    if (!user) {
      return { updatedCount: 0, createdCount: 0, totalSaved: 0, totalUvSaved: 0 };
    }
    const summary = await importInProgressGrades(user.uid, courses, items, fallbackPeriodLabel);
    if (
      detectedCareer &&
      detectedCareer.trim().length >= 3 &&
      (!profile?.careerName || courses.length === 0)
    ) {
      await updateUserCareer(
        user.uid,
        profile?.displayName || user.displayName || 'Estudiante UNAH',
        detectedCareer.trim()
      );
    }
    return summary;
  };

  const handlePromoteInProgress = async (inProgressCourses: CourseRecord[]) => {
    if (!user) return;
    await promoteInProgressToOfficial(user.uid, inProgressCourses);
  };

  const handleEnrollCourseInProgress = async (
    courseSeed: SampleCourseSeed,
    periodLabel: string,
    initialGrade = 0
  ) => {
    if (!user) return;
    await enrollCourseInProgress(user.uid, courses, courseSeed, periodLabel, initialGrade);
  };

  const handleMarkCourseInProgress = async (course: CourseRecord) => {
    if (!user) return;
    await recordCourseGrade(
      user.uid,
      course.id,
      false,
      course.grade > 0 ? course.grade : 0,
      course.approvedPeriod || '2026 - III PAC'
    );
  };

  const handleSaveCourseForm = async (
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
  ) => {
    if (!user) return;
    await upsertCourse(user.uid, courseId, data);
  };

  const handleChangeDifficulty = async (
    course: CourseRecord,
    difficulty: DifficultyLevel
  ) => {
    if (!user) return;
    await updateCourseDifficulty(user.uid, course.id, course, difficulty);
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (!user) return;
    await deleteCourse(user.uid, courseId);
  };

  const handleSaveGeneratedPlan = async (drafts: GeneratedPeriodDraft[]) => {
    if (!user) return;
    await saveGeneratedStudyPlan(user.uid, plans, drafts);
  };

  const handleCreatePeriod = async (draft: GeneratedPeriodDraft) => {
    if (!user) return;
    await createSingleStudyPeriod(user.uid, draft);
  };

  const handleUpdatePeriod = async (period: StudyPlanPeriod) => {
    if (!user) return;
    await updateStudyPeriod(user.uid, period);
  };

  const handleDeletePeriod = async (planId: string) => {
    if (!user) return;
    await deleteStudyPeriod(user.uid, planId);
  };

  const handleSaveFacultyProfile = async (input: {
    careerName: string;
    facultyName: string;
    facultyImageUrl: string;
  }) => {
    if (!user) return;
    await updateUserFacultyProfile(
      user.uid,
      profile?.displayName || user.displayName || 'Estudiante UNAH',
      input
    );
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-slate-700" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="flex items-center gap-4">
            <img
              src="/assets/aistudio/images__2__4b65ea4b.jpg"
              alt="Logo UNAH Pumas"
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
            />
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                UNAH Score
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Registro de Notas y Planificador de Pensum
              </p>
            </div>
          </div>

          <div className="space-y-3 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-5">
            <p>
              Lleva el control oficial de tus clases aprobadas, calcula tu Índice Académico en escala UNAH y organiza cada período PAC combinando clases fáciles y difíciles.
            </p>
            <ul className="space-y-1.5 text-xs text-slate-600">
              <li>1. Sube tu pensum (PDF, imagen o texto) o elige una plantilla UNAH.</li>
              <li>2. Identifica automáticamente qué clases son fáciles, medias o difíciles.</li>
              <li>3. Genera tu plan por período según cuántas clases desees cursar.</li>
            </ul>
          </div>

          {authError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {authError}
            </p>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
          >
            {signingIn ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <img
                src="/assets/aistudio/images__2__4b65ea4b.jpg"
                alt=""
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-xs object-cover"
              />
            )}
            Ingresar con Google
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'overview', label: 'Resumen Académico', icon: LayoutDashboard },
    {
      id: 'grades',
      label: 'Clases Aprobadas',
      icon: BookCheck,
      count: stats.approvedCourses > 0 ? stats.approvedCourses : undefined,
    },
    {
      id: 'in_progress',
      label: 'Clases en Curso',
      icon: Clock,
      count: inProgressCount > 0 ? inProgressCount : undefined,
    },
    { id: 'plan', label: 'Plan de Estudio', icon: CalendarRange },
  ];

  const tabTitle =
    activeTab === 'overview'
      ? 'Resumen Académico'
      : activeTab === 'grades'
        ? 'Clases Aprobadas'
        : activeTab === 'in_progress'
          ? 'Clases en Curso'
          : 'Planificador de Estudio por Período';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
          <img
            src="/assets/aistudio/images__2__4b65ea4b.jpg"
            alt="UNAH Score"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
          />
          <span className="text-base font-bold text-slate-900 tracking-tight whitespace-nowrap">
            UNAH Score
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Navegación principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setFacultyModalOpen(true)}
              aria-label="Cambiar imagen de facultad"
              className="shrink-0 rounded-lg hover:opacity-90 transition-opacity"
            >
              <FacultyEmblem
                imageUrl={profile?.facultyImageUrl}
                facultyName={profile?.facultyName}
                careerName={profile?.careerName}
                sizeClass="w-10 h-10 rounded-lg"
                iconClass="w-4 h-4"
              />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {profile?.displayName || user.displayName}
              </p>
              <button
                type="button"
                onClick={() => setFacultyModalOpen(true)}
                className="text-[11px] text-slate-500 hover:text-slate-900 truncate block max-w-full text-left mt-0.5"
              >
                {profile?.careerName || 'Definir carrera'} · Facultad
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 bg-white h-full flex flex-col border-r border-slate-200 z-50">
            <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/images__2__4b65ea4b.jpg"
                  alt="UNAH Score"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover border border-slate-200"
                />
                <span className="text-sm font-bold text-slate-900">UNAH Score</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-lg ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Cerrar Sesión
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
                <span className="truncate">{profile?.careerName || 'UNAH'}</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-slate-900 truncate">{tabTitle}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCampusImportOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Actualizar Notas
            </button>
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Subir Pensum
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
          {!profileReady ? (
            <div className="py-20 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-slate-600" />
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView
              profile={profile}
              courses={courses}
              plans={plans}
              stats={stats}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onOpenFacultyModal={() => setFacultyModalOpen(true)}
              onNavigate={setActiveTab}
              onOpenGradeModal={(c) => setGradeTarget(c)}
              onRecordCourseGrade={handleSaveGrade}
              onPromoteInProgress={handlePromoteInProgress}
            />
          ) : activeTab === 'grades' ? (
            <GradesView
              profile={profile}
              courses={courses}
              onOpenGradeModal={(c) => setGradeTarget(c)}
              onOpenCourseForm={(c) => {
                setEditingCourse(c);
                setCourseFormOpen(true);
              }}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onNavigateToInProgress={() => setActiveTab('in_progress')}
              onMarkInProgress={handleMarkCourseInProgress}
              onChangeDifficulty={handleChangeDifficulty}
              onDeleteCourse={handleDeleteCourse}
            />
          ) : activeTab === 'in_progress' ? (
            <InProgressView
              profile={profile}
              courses={courses}
              onRecordCourseGrade={handleSaveGrade}
              onEnrollCourseInProgress={handleEnrollCourseInProgress}
              onPromoteInProgress={handlePromoteInProgress}
              onOpenGradeModal={(c) => setGradeTarget(c)}
              onOpenCourseForm={(c) => {
                setEditingCourse(c);
                setCourseFormOpen(true);
              }}
              onOpenCampusImport={() => setCampusImportOpen(true)}
              onNavigateToApproved={() => setActiveTab('grades')}
            />
          ) : (
            <StudyPlanView
              courses={courses}
              plans={plans}
              onSaveGeneratedPlan={handleSaveGeneratedPlan}
              onCreatePeriod={handleCreatePeriod}
              onUpdatePeriod={handleUpdatePeriod}
              onDeletePeriod={handleDeletePeriod}
              onOpenUploadPensum={() => setUploadModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <PensumUploadModal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        hasExistingCourses={courses.length > 0}
        initialCareerName={profile?.careerName}
        initialFacultyName={profile?.facultyName}
        initialFacultyImageUrl={profile?.facultyImageUrl}
        onSaveCourses={handleSaveImportedPensum}
      />

      <CampusImportModal
        isOpen={campusImportOpen}
        onClose={() => setCampusImportOpen(false)}
        existingCourses={courses}
        onSaveCampusGrades={handleSaveCampusGrades}
        onSaveInProgressGrades={handleSaveInProgressGrades}
      />

      {facultyModalOpen && (
        <FacultyImageModal
          isOpen={facultyModalOpen}
          profile={profile}
          onClose={() => setFacultyModalOpen(false)}
          onSave={handleSaveFacultyProfile}
        />
      )}

      {gradeTarget && (
        <GradeModal
          key={gradeTarget.id}
          course={gradeTarget}
          onClose={() => setGradeTarget(null)}
          onSaveGrade={handleSaveGrade}
        />
      )}

      {courseFormOpen && (
        <CourseFormModal
          key={editingCourse?.id ?? 'new'}
          isOpen={courseFormOpen}
          editingCourse={editingCourse}
          onClose={() => {
            setCourseFormOpen(false);
            setEditingCourse(null);
          }}
          onSave={handleSaveCourseForm}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UnahScoreApp />
    </ErrorBoundary>
  );
}
