import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { CheckCircle2, Loader2, LogOut, Mail, Moon, RefreshCw, ShieldCheck, Sun } from 'lucide-react';
import { auth, googleProvider } from '../firebase';

interface AuthViewProps {
  pendingVerificationUser: User | null;
  onVerificationComplete: () => Promise<void>;
  isDark: boolean;
  onToggleTheme: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const message = err instanceof Error ? err.message : String(err);

  if (code === 'auth/email-already-in-use') {
    return 'Ya existe una cuenta registrada con este correo. Intenta iniciar sesión.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.';
  }
  if (code === 'auth/weak-password') {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (code === 'auth/invalid-email') {
    return 'Ingresa un correo electrónico válido.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Demasiados intentos seguidos. Espera un momento antes de volver a intentarlo.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'El acceso con correo y contraseña aún no está habilitado en Firebase Authentication para este proyecto. Puedes crear tu cuenta al instante con Gmail abajo, o habilitar Correo/Contraseña en Firebase Console (Authentication > Sign-in method).';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Cerraste la ventana de Google/Gmail antes de completar el ingreso.';
  }
  return message || 'No se pudo completar la autenticación.';
}

export function AuthView({
  pendingVerificationUser,
  onVerificationComplete,
  isDark,
  onToggleTheme,
}: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Ingresa tu correo electrónico.');
      return;
    }

    if (mode === 'reset') {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setNotice(
          'Te enviamos un enlace a tu correo para restablecer tu contraseña. Revisa tu bandeja o spam.'
        );
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError('Ingresa tu contraseña.');
      return;
    }

    if (mode === 'register') {
      if (displayName.trim().length < 2) {
        setError('Ingresa tu nombre completo para tu perfil académico.');
        return;
      }
      if (password.length < 6) {
        setError('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }

      setLoading(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) });
        await sendEmailVerification(cred.user);
        setNotice(
          'Cuenta creada. Revisa tu correo y haz clic en el enlace de verificación para activar el acceso a tu perfil.'
        );
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    setCheckingVerify(true);
    setError(null);
    try {
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        await auth.currentUser.getIdToken(true);
        await onVerificationComplete();
      } else {
        setError(
          'Tu correo todavía figura como pendiente de verificación. Abre el enlace que enviamos a tu bandeja y vuelve a presionar el botón.'
        );
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setResendingVerify(true);
    setError(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setNotice('Reenviamos el correo de verificación. Revisa también tu carpeta de spam.');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setResendingVerify(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-between p-4 sm:p-6 transition-colors">
      <div className="w-full max-w-md mx-auto flex justify-end">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{isDark ? 'Tema Claro' : 'Tema Oscuro'}</span>
        </button>
      </div>

      <div className="w-full max-w-md mx-auto my-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
        {/* Title + UNAH Shield at opposite end */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              UNAH Score
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Control Académico Oficial · Planificador UNAH
            </p>
          </div>
          <img
            src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
            alt="Escudo UNAH"
            className="w-12 h-12 object-contain shrink-0 rounded-lg bg-white/90 p-1 border border-slate-200 dark:border-slate-700"
          />
        </div>

        {pendingVerificationUser ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 text-sm font-semibold">
                <Mail className="w-4 h-4 shrink-0" />
                <span>Verifica tu correo electrónico</span>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-200/90 leading-relaxed">
                Enviamos un enlace de verificación a{' '}
                <strong className="font-semibold">{pendingVerificationUser.email}</strong>. Por seguridad de tu historial académico, debes confirmar tu correo antes de continuar.
              </p>
            </div>

            {error && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
            {notice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                {notice}
              </p>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={checkingVerify}
                onClick={handleCheckVerification}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
              >
                {checkingVerify ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Ya verifiqué mi correo, entrar
              </button>
              <button
                type="button"
                disabled={resendingVerify}
                onClick={handleResendVerification}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                {resendingVerify ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Reenviar enlace de verificación
              </button>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                Usar otra cuenta
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="p-3 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
              <p className="font-semibold text-sky-900 dark:text-sky-300">
                Una cuenta Firestore por cada cuenta universitaria
              </p>
              <p className="mt-0.5">
                Cada estudiante o número de cuenta universitaria debe crear su propia cuenta personal en Firestore usando su <strong>correo electrónico</strong> o su <strong>cuenta de Gmail</strong>.
              </p>
            </div>

            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Iniciar Sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Crear Cuenta Firestore
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre completo del estudiante
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ej. María Fernanda López"
                    required
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Correo electrónico personal o institucional
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tucorreo@unah.hn o tu@correo.com"
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Contraseña
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setError(null);
                          setNotice(null);
                        }}
                        className="text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                  />
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Confirmar contraseña
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                  />
                </div>
              )}

              {error && (
                <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2 space-y-1.5">
                  <p>{error}</p>
                  {error.includes('Email/Password') && (
                    <button
                      type="button"
                      onClick={handleGoogleLogin}
                      className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 underline"
                    >
                      Crear o ingresar ahora con mi cuenta de Gmail
                    </button>
                  )}
                </div>
              )}
              {notice && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                  {notice}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === 'login'
                  ? 'Iniciar Sesión con Correo'
                  : mode === 'register'
                    ? 'Crear mi Cuenta en Firestore'
                    : 'Enviar enlace de recuperación'}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setNotice(null);
                  }}
                  className="w-full text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline py-1"
                >
                  Volver a Iniciar Sesión
                </button>
              )}
            </form>

            <div className="relative flex py-1 items-center">
              <div className="grow border-t border-slate-200 dark:border-slate-800" />
              <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                o con cuenta de Gmail
              </span>
              <div className="grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <button
              type="button"
              disabled={googleLoading}
              onClick={handleGoogleLogin}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors"
            >
              {googleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              )}
              {mode === 'register'
                ? 'Crear cuenta en Firestore con Gmail (Google)'
                : 'Continuar / Seleccionar cuenta de Gmail (Google)'}
            </button>
          </>
        )}

        <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-4 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          <p className="font-semibold text-slate-700 dark:text-slate-300">
            Aislamiento estricto por cuenta universitaria
          </p>
          <p>
            Cada cuenta universitaria UNAH queda vinculada a su propia cuenta privada de Firestore para que tu pensum, notas, carnet y código QR nunca se mezclen con los de otro estudiante.
          </p>
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
        UNAH Score · Asistente Académico Universitario
      </p>
    </div>
  );
}
