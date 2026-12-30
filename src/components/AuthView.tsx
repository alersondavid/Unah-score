import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Sun,
} from 'lucide-react';
import type {
  Art140Areas,
  CourseType,
  DifficultyLevel,
  HistoricalCourseAttempt,
} from '../types/academic';
import { unlockHarpAudio } from '../utils/harpSound';
import { AppLoadingSplash } from './AppLoadingSplash';
import { UnahSpinningCircle } from './UnahSpinningCircle';

export interface UnifiedSyncCoursePayload {
  code: string;
  name: string;
  grade: number;
  uv: number;
  period: string;
  observation: string;
  courseType?: CourseType;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  matchedExistingCode: string;
  campusSummary?: string;
  instructorName?: string;
}

export interface UnifiedUnahExtractionPayload {
  ok: boolean;
  syncedAt: string;
  accountNumber: string;
  identityNumber?: string;
  institutionalEmail?: string;
  studentName?: string;
  detectedCareer?: string;
  detectedFaculty?: string;
  carnetImageUrl?: string;
  qrProfileUrl?: string;
  approvedCourses: UnifiedSyncCoursePayload[];
  inProgressCourses: UnifiedSyncCoursePayload[];
  historicalFailedAttempts?: HistoricalCourseAttempt[];
  art140Hours?: Art140Areas | null;
  voaeLinked?: boolean;
  voaeActivities?: Array<{
    title: string;
    ambit: string;
    hours: number;
    status: string;
    date: string;
  }>;
  registroSync?: { status: string; message: string };
  campusSync?: { status: string; message: string };
  voaeSync?: { status: string; message: string };
  qrSync?: { status: string; message: string; url?: string };
}

export interface InstitutionalLoginResult {
  instId: string;
  institutionalToken: string;
  email: string;
  accountNumber: string;
  identityNumber?: string;
  extraction: UnifiedUnahExtractionPayload;
}

export interface InternalAuthLoginResult {
  uid: string;
  email: string;
  displayName: string;
  accountNumber: string;
  authToken: string;
}

interface AuthViewProps {
  onInstitutionalLoginSuccess: (result: InstitutionalLoginResult) => void;
  onInternalLoginSuccess?: (result: InternalAuthLoginResult) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function AuthView({
  onInstitutionalLoginSuccess,
  isDark,
  onToggleTheme,
}: AuthViewProps) {
  const [accountInput, setAccountInput] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [phase, setPhase] = useState<'idle' | 'sweeping' | 'loading'>('idle');
  const [error, setError] = useState<string | null>(null);
  const sweepTimerRef = useRef<number | null>(null);

  const loading = phase !== 'idle';
  const isSweeping = phase === 'sweeping';

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current !== null) {
        window.clearTimeout(sweepTimerRef.current);
      }
    };
  }, []);

  const getMotionStyle = (enterDelayMs: number, sweepDelayMs: number): CSSProperties =>
    ({
      '--login-delay': `${enterDelayMs}ms`,
      '--sweep-delay': `${sweepDelayMs}ms`,
    }) as CSSProperties;

  const motionClass = isSweeping ? 'login-sweep-left-out' : 'login-ascend-in';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    unlockHarpAudio();
    setError(null);

    const cleanLogin = accountInput.trim().toLowerCase();
    if (!cleanLogin) {
      setError('Ingresa tu cuenta de UNAH (número de cuenta o correo @unah.hn).');
      return;
    }
    if (password.length < 4) {
      setError('Ingresa tu contraseña UNAH.');
      return;
    }

    const digitsOnly = cleanLogin.replace(/\D+/g, '');
    const effectiveAcct = /^\d{8,15}$/.test(cleanLogin)
      ? cleanLogin
      : /^\d{8,15}$/.test(digitsOnly)
        ? digitsOnly
        : '';

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sweepDurationMs = prefersReducedMotion ? 0 : 700;

    const sweepDone = new Promise<void>((resolve) => {
      if (sweepDurationMs === 0) {
        setPhase('loading');
        resolve();
        return;
      }
      setPhase('sweeping');
      sweepTimerRef.current = window.setTimeout(() => {
        sweepTimerRef.current = null;
        setPhase('loading');
        resolve();
      }, sweepDurationMs);
    });

    try {
      const fetchPromise = (async () => {
        const resp = await fetch('/api/unah/institutional-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            institutionalEmail: cleanLogin,
            password,
            accountNumber: effectiveAcct,
            existingCourses: [],
          }),
        });

        const data = (await resp.json()) as UnifiedUnahExtractionPayload & {
          instId?: string;
          institutionalToken?: string;
          error?: string;
        };

        if (!resp.ok || !data.institutionalToken || !data.instId) {
          throw new Error(
            data.error || 'No se pudo iniciar sesión con tu cuenta de UNAH y contraseña.'
          );
        }

        return data;
      })();

      const [data] = await Promise.all([fetchPromise, sweepDone]);

      onInstitutionalLoginSuccess({
        instId: data.instId!,
        institutionalToken: data.institutionalToken!,
        email: data.institutionalEmail || (cleanLogin.includes('@') ? cleanLogin : ''),
        accountNumber: data.accountNumber || effectiveAcct,
        identityNumber: data.identityNumber || '',
        extraction: data,
      });
    } catch (err) {
      if (sweepTimerRef.current !== null) {
        window.clearTimeout(sweepTimerRef.current);
        sweepTimerRef.current = null;
      }
      setPhase('idle');
      setError(
        err instanceof Error
          ? err.message
          : 'Error al iniciar sesión en los portales de la UNAH.'
      );
    }
  };

  if (phase === 'loading') {
    return (
      <AppLoadingSplash
        message="Cargando tu espacio académico UNAH..."
        notice="LA VINCULACIÓN PUEDE TARDAR UNOS MINUTOS"
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-between p-4 sm:p-6 transition-colors overflow-x-hidden">
      <div
        className={`w-full max-w-md mx-auto flex justify-end ${motionClass}`}
        style={getMotionStyle(0, 20)}
      >
        <button
          type="button"
          onClick={onToggleTheme}
          disabled={isSweeping}
          aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{isDark ? 'Tema Claro' : 'Tema Oscuro'}</span>
        </button>
      </div>

      <div className="relative w-full max-w-md mx-auto my-6">
        <div
          className={`relative z-10 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5 overflow-hidden shadow-lg shadow-slate-900/5 dark:shadow-black/30 ${motionClass}`}
          style={getMotionStyle(30, 340)}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className={`min-w-0 ${motionClass}`} style={getMotionStyle(80, 0)}>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                UNAH Score
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inicia sesión con tu cuenta institucional UNAH
              </p>
            </div>
            <img
              src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
              alt="Escudo UNAH"
              className={`w-12 h-12 object-contain shrink-0 rounded-lg bg-white/90 p-1 border border-slate-200 dark:border-slate-700 ${motionClass}`}
              style={getMotionStyle(140, 50)}
            />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className={motionClass} style={getMotionStyle(200, 100)}>
              <label
                htmlFor="unah-account-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Cuenta de UNAH
              </label>
              <input
                id="unah-account-input"
                type="text"
                autoComplete="username"
                value={accountInput}
                onChange={(e) => setAccountInput(e.target.value)}
                placeholder="Ej. 20211001234"
                required
                disabled={isSweeping}
                className="w-full px-3 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600 transition-shadow disabled:opacity-80"
              />
            </div>

            <div className={motionClass} style={getMotionStyle(270, 155)}>
              <label
                htmlFor="unah-password-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="unah-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  disabled={isSweeping}
                  className="w-full pl-3 pr-10 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600 transition-shadow disabled:opacity-80"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={isSweeping}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p
                className={`mt-1 text-[11px] text-slate-500 dark:text-slate-400 ${motionClass}`}
                style={getMotionStyle(330, 205)}
              >
                Cualquier estudiante puede ingresar con su número de cuenta o correo @unah.hn / @unah.edu.hn. Los portales de la UNAH se vinculan automáticamente y tu información se guarda localmente en este dispositivo.
              </p>
            </div>

            {error && (
              <div
                className={`text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2 ${motionClass}`}
                style={getMotionStyle(0, 230)}
              >
                {error}
              </div>
            )}

            <div className={motionClass} style={getMotionStyle(390, 255)}>
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 active:scale-[0.99] disabled:opacity-75 rounded-lg transition-all cursor-pointer"
              >
                {loading ? (
                  <UnahSpinningCircle size="sm" label="Iniciando sesión" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                {loading ? 'Iniciando sesión...' : 'Iniciar Sesión'}
              </button>
            </div>
          </form>
        </div>
      </div>

      <p
        className={`text-center text-[11px] text-slate-400 dark:text-slate-500 ${motionClass}`}
        style={getMotionStyle(460, 300)}
      >
        UNAH Score · Asistente Académico Universitario
      </p>
    </div>
  );
}
