import { useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Loader2,
  Moon,
  QrCode,
  Sun,
  Trash2,
} from 'lucide-react';
import type { Art140Areas, CourseType, DifficultyLevel } from '../types/academic';
import { unlockHarpAudio } from '../utils/harpSound';
import { decodeQrImageFile } from '../utils/qrImageDecoder';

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

  const [qrImagePreview, setQrImagePreview] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [decodingQr, setDecodingQr] = useState(false);
  const [qrDragging, setQrDragging] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const qrFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleQrImagePick = async (blob: Blob) => {
    setDecodingQr(true);
    setError(null);
    setNotice(null);
    try {
      const { decodedText, previewDataUrl } = await decodeQrImageFile(blob);
      setQrImagePreview(previewDataUrl || null);
      setQrUrl(decodedText);
      setNotice('Imagen del código QR cargada correctamente.');
    } catch (err) {
      setQrImagePreview(null);
      setQrUrl('');
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el código QR de la imagen seleccionada.'
      );
    } finally {
      setDecodingQr(false);
    }
  };

  const handleFormPaste = async (e: ClipboardEvent<HTMLFormElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) {
          await handleQrImagePick(file);
        }
        return;
      }
    }
  };

  const handleQrDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setQrDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await handleQrImagePick(file);
    } else if (file) {
      setError('Selecciona o arrastra una imagen válida del código QR (PNG, JPG o WEBP).');
    }
  };

  const clearQrImage = () => {
    setQrImagePreview(null);
    setQrUrl('');
    setNotice(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    unlockHarpAudio();
    setError(null);
    setNotice(null);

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

    setLoading(true);
    try {
      const resp = await fetch('/api/unah/institutional-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          institutionalEmail: cleanLogin,
          password,
          accountNumber: effectiveAcct,
          qrProfileUrl: qrUrl.trim(),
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

      onInstitutionalLoginSuccess({
        instId: data.instId,
        institutionalToken: data.institutionalToken,
        email: data.institutionalEmail || (cleanLogin.includes('@') ? cleanLogin : ''),
        accountNumber: data.accountNumber || effectiveAcct,
        identityNumber: data.identityNumber || '',
        extraction: data,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al iniciar sesión en los portales de la UNAH.'
      );
    } finally {
      setLoading(false);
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

      <div className="w-full max-w-md mx-auto my-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="min-w-0">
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
            className="w-12 h-12 object-contain shrink-0 rounded-lg bg-white/90 p-1 border border-slate-200 dark:border-slate-700"
          />
        </div>

        <form onSubmit={handleSubmit} onPaste={handleFormPaste} className="space-y-4">
          <div>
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
              className="w-full px-3 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div>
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
                className="w-full pl-3 pr-10 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Usa tu número de cuenta (11 dígitos) y tu contraseña oficial de Registro UNAH. También puedes adjuntar el QR de tu carnet o Forma 03.
            </p>
          </div>

          {/* Optional QR image upload */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Imagen del código QR <span className="font-normal text-slate-400">(opcional)</span>
              </span>
              {qrImagePreview && (
                <button
                  type="button"
                  onClick={clearQrImage}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  Quitar
                </button>
              )}
            </div>

            <input
              ref={qrFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleQrImagePick(file);
                e.target.value = '';
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setQrDragging(true);
              }}
              onDragLeave={() => setQrDragging(false)}
              onDrop={handleQrDrop}
              onClick={() => {
                if (!decodingQr) qrFileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !decodingQr) {
                  e.preventDefault();
                  qrFileInputRef.current?.click();
                }
              }}
              className={`flex items-center gap-3 p-3 rounded-xl border border-dashed cursor-pointer transition-colors ${
                qrDragging
                  ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                  : qrUrl
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              {qrImagePreview ? (
                <img
                  src={qrImagePreview}
                  alt="Imagen del código QR"
                  className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 shrink-0 p-0.5"
                />
              ) : (
                <div className="w-11 h-11 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                  {decodingQr ? (
                    <Loader2 className="w-5 h-5 animate-spin text-sky-600" />
                  ) : (
                    <QrCode className="w-5 h-5" />
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  {qrUrl && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                  <span className="truncate">
                    {decodingQr
                      ? 'Leyendo imagen del código QR...'
                      : qrUrl
                        ? 'Código QR adjuntado'
                        : 'Subir o arrastrar imagen del código QR'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {qrUrl
                    ? 'Se vinculará automáticamente al iniciar sesión'
                    : 'También puedes pegar una captura con Ctrl+V'}
                </p>
              </div>

              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0">
                <ImagePlus className="w-3.5 h-3.5" />
                {qrImagePreview ? 'Cambiar' : 'Subir'}
              </span>
            </div>
          </div>

          {error && (
            <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {notice && !error && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || decodingQr}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            {loading ? 'Iniciando sesión...' : 'Iniciar Sesión'}
          </button>
        </form>
      </div>

      <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
        UNAH Score · Asistente Académico Universitario
      </p>
    </div>
  );
}
