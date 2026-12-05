import { useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Database,
  GraduationCap,
  IdCard,
  ImagePlus,
  KeyRound,
  Loader2,
  Moon,
  QrCode,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import type { Art140Areas, CourseType, DifficultyLevel } from '../types/academic';
import {
  compressImageFileToDataUrl,
  compressImageSourceToDataUrl,
} from '../utils/imageCompression';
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
}

export interface UnifiedUnahExtractionPayload {
  ok: boolean;
  syncedAt: string;
  accountNumber: string;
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
  extraction: UnifiedUnahExtractionPayload;
}

export interface InternalAuthLoginResult {
  uid: string;
  email: string;
  displayName: string;
  accountNumber: string;
  authToken: string;
}

interface QrInspectPreview {
  studentName?: string;
  studentAccountNumber?: string;
  detectedCareer?: string;
  carnetImageUrl?: string;
  requiresLogin?: boolean;
  coursesCount: number;
  message: string;
}

interface AuthViewProps {
  onInstitutionalLoginSuccess: (result: InstitutionalLoginResult) => void;
  onInternalLoginSuccess: (result: InternalAuthLoginResult) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

type PrimaryTab = 'institutional' | 'qr' | 'internal';
type InternalSubMode = 'login' | 'register';

export function AuthView({
  onInstitutionalLoginSuccess,
  onInternalLoginSuccess,
  isDark,
  onToggleTheme,
}: AuthViewProps) {
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>('institutional');

  // Direct UNAH account login state
  const [instEmail, setInstEmail] = useState('');
  const [instPassword, setInstPassword] = useState('');
  const [instRegistroPassword, setInstRegistroPassword] = useState('');
  const [instAccountNumber, setInstAccountNumber] = useState('');
  const [instQrUrl, setInstQrUrl] = useState('');
  const [showAdvancedUnah, setShowAdvancedUnah] = useState(false);
  const [decodingQr, setDecodingQr] = useState(false);
  const [instLoading, setInstLoading] = useState(false);

  // Dedicated QR login state
  const [qrUrlInput, setQrUrlInput] = useState('');
  const [qrAccountInput, setQrAccountInput] = useState('');
  const [qrPasswordInput, setQrPasswordInput] = useState('');
  const [qrInspecting, setQrInspecting] = useState(false);
  const [qrLoginLoading, setQrLoginLoading] = useState(false);
  const [qrPreview, setQrPreview] = useState<QrInspectPreview | null>(null);
  const [qrNeedsPassword, setQrNeedsPassword] = useState(false);
  const [qrImagePreview, setQrImagePreview] = useState<string | null>(null);
  const [qrDecodedText, setQrDecodedText] = useState<string | null>(null);
  const [qrCarnetImageUrl, setQrCarnetImageUrl] = useState('');
  const [attachingCarnet, setAttachingCarnet] = useState(false);
  const [qrDragging, setQrDragging] = useState(false);

  // Internal local account state
  const [internalMode, setInternalMode] = useState<InternalSubMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [internalUsernameOrEmail, setInternalUsernameOrEmail] = useState('');
  const [internalPassword, setInternalPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [internalLoading, setInternalLoading] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const qrFileRef = useRef<HTMLInputElement | null>(null);
  const qrTabFileRef = useRef<HTMLInputElement | null>(null);
  const qrTabCameraRef = useRef<HTMLInputElement | null>(null);
  const qrCarnetFileRef = useRef<HTMLInputElement | null>(null);
  const qrCarnetCameraRef = useRef<HTMLInputElement | null>(null);

  const inspectQrPreview = async (targetUrl: string, keepNotice = false) => {
    const clean = targetUrl.trim();
    if (!clean) return;
    setQrInspecting(true);
    setError(null);
    if (!keepNotice) {
      setNotice(null);
    }
    try {
      const resp = await fetch('/api/unah/qr-inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ qrUrl: clean, existingCourses: [] }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        studentName?: string;
        studentAccountNumber?: string;
        detectedCareer?: string;
        carnetImageUrl?: string;
        requiresLogin?: boolean;
        courses?: unknown[];
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'No se pudo consultar el enlace del código QR.');
      }
      if (data.studentAccountNumber) {
        setQrAccountInput((prev) => prev || data.studentAccountNumber || '');
        setInstAccountNumber((prev) => prev || data.studentAccountNumber || '');
        setInstEmail((prev) => prev || data.studentAccountNumber || '');
      }
      const coursesCount = Array.isArray(data.courses) ? data.courses.length : 0;
      const hasPublic =
        Boolean(data.studentAccountNumber) ||
        Boolean(data.studentName) ||
        Boolean(data.carnetImageUrl) ||
        coursesCount > 0;
      setQrNeedsPassword(Boolean(data.requiresLogin) && !hasPublic);
      setQrPreview({
        studentName: data.studentName,
        studentAccountNumber: data.studentAccountNumber,
        detectedCareer: data.detectedCareer,
        carnetImageUrl: data.carnetImageUrl,
        requiresLogin: data.requiresLogin,
        coursesCount,
        message: data.message || 'Código QR UNAH válido.',
      });
    } catch (err) {
      setQrPreview(null);
      setError(err instanceof Error ? err.message : 'No se pudo validar el código QR.');
    } finally {
      setQrInspecting(false);
    }
  };

  const handleInstitutionalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanLogin = instEmail.trim().toLowerCase();
    if (!cleanLogin) {
      setError('Ingresa tu número de cuenta UNAH (11 dígitos) o tu correo institucional.');
      return;
    }
    if (instPassword.length < 4) {
      setError('Ingresa tu contraseña UNAH.');
      return;
    }

    const typedDigits = /^\d{8,15}$/.test(cleanLogin) ? cleanLogin : '';
    const effectiveAcct = instAccountNumber.replace(/\D+/g, '') || typedDigits;

    setInstLoading(true);
    try {
      const resp = await fetch('/api/unah/institutional-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          institutionalEmail: cleanLogin,
          password: instPassword,
          ...(instRegistroPassword.trim() ? { registroPassword: instRegistroPassword } : {}),
          accountNumber: effectiveAcct,
          qrProfileUrl: instQrUrl.trim(),
          existingCourses: [],
        }),
      });

      const data = (await resp.json()) as UnifiedUnahExtractionPayload & {
        instId?: string;
        institutionalToken?: string;
        registroRejectedPassword?: boolean;
        error?: string;
      };

      if (!resp.ok || !data.institutionalToken || !data.instId) {
        if (data.registroRejectedPassword) {
          setShowAdvancedUnah(true);
        }
        throw new Error(
          data.error || 'No se pudo iniciar sesión con tu cuenta y contraseña UNAH.'
        );
      }

      onInstitutionalLoginSuccess({
        instId: data.instId,
        institutionalToken: data.institutionalToken,
        email: data.institutionalEmail || (cleanLogin.includes('@') ? cleanLogin : ''),
        accountNumber: data.accountNumber || effectiveAcct,
        extraction: {
          ...data,
          carnetImageUrl: qrCarnetImageUrl || data.carnetImageUrl || undefined,
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al conectar con Registro UNAH y Campus Virtual.'
      );
    } finally {
      setInstLoading(false);
    }
  };

  const handleQrLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanQr = qrUrlInput.trim();
    if (!cleanQr) {
      setError('Sube una imagen de tu código QR UNAH o pega el enlace.');
      return;
    }

    setQrLoginLoading(true);
    try {
      const cleanLogin = qrAccountInput.trim().toLowerCase();
      const digitsOnly = /^\d{8,15}$/.test(cleanLogin) ? cleanLogin : cleanLogin.replace(/\D+/g, '');

      const effectiveCarnet = qrCarnetImageUrl || qrPreview?.carnetImageUrl || '';
      const resp = await fetch('/api/unah/qr-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          qrProfileUrl: cleanQr,
          unahUser: cleanLogin,
          accountNumber: /^\d{8,15}$/.test(digitsOnly) ? digitsOnly : '',
          password: qrPasswordInput,
          carnetImageUrl: effectiveCarnet || undefined,
          existingCourses: [],
        }),
      });

      const data = (await resp.json()) as UnifiedUnahExtractionPayload & {
        instId?: string;
        institutionalToken?: string;
        requiresPassword?: boolean;
        detectedAccount?: string;
        error?: string;
      };

      if (!resp.ok || !data.institutionalToken || !data.instId) {
        if (data.requiresPassword) {
          setQrNeedsPassword(true);
        }
        if (data.detectedAccount) {
          setQrAccountInput((prev) => prev || data.detectedAccount || '');
        }
        throw new Error(
          data.error || 'No se pudo iniciar sesión mediante el código QR.'
        );
      }

      onInstitutionalLoginSuccess({
        instId: data.instId,
        institutionalToken: data.institutionalToken,
        email: data.institutionalEmail || (cleanLogin.includes('@') ? cleanLogin : ''),
        accountNumber: data.accountNumber || digitsOnly,
        extraction: {
          ...data,
          carnetImageUrl: qrCarnetImageUrl || data.carnetImageUrl || qrPreview?.carnetImageUrl || undefined,
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la vinculación con el código QR.'
      );
    } finally {
      setQrLoginLoading(false);
    }
  };

  const handleInternalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanLogin = internalUsernameOrEmail.trim().toLowerCase();
    if (cleanLogin.length < 3) {
      setError('Ingresa un usuario o correo válido (mínimo 3 caracteres).');
      return;
    }
    if (!internalPassword) {
      setError('Ingresa tu contraseña.');
      return;
    }

    if (internalMode === 'register') {
      if (displayName.trim().length < 2) {
        setError('Ingresa tu nombre completo para tu perfil académico.');
        return;
      }
      if (internalPassword.length < 6) {
        setError('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (internalPassword !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
    }

    setInternalLoading(true);
    try {
      const endpoint = internalMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(
          internalMode === 'register'
            ? {
                displayName: displayName.trim().slice(0, 120),
                usernameOrEmail: cleanLogin,
                password: internalPassword,
              }
            : {
                usernameOrEmail: cleanLogin,
                password: internalPassword,
              }
        ),
      });

      const data = (await resp.json()) as Partial<InternalAuthLoginResult> & { error?: string };
      if (!resp.ok || !data.uid || !data.authToken) {
        throw new Error(data.error || 'No se pudo completar el acceso con tu cuenta interna.');
      }

      onInternalLoginSuccess({
        uid: data.uid,
        email: data.email || cleanLogin,
        displayName: data.displayName || displayName.trim() || cleanLogin,
        accountNumber: data.accountNumber || '',
        authToken: data.authToken,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión internamente.');
    } finally {
      setInternalLoading(false);
    }
  };

  const handleQrImagePick = async (blob: Blob, target: 'advanced' | 'tab') => {
    setDecodingQr(true);
    setError(null);
    setNotice(null);
    try {
      const { decodedText, previewDataUrl } = await decodeQrImageFile(blob);
      setQrImagePreview(previewDataUrl || null);
      setQrDecodedText(decodedText);
      setInstQrUrl(decodedText);
      setQrUrlInput(decodedText);
      setNotice('Código QR leído correctamente desde la imagen.');
      if (target === 'tab') {
        await inspectQrPreview(decodedText, true);
      }
    } catch (err) {
      setQrDecodedText(null);
      setError(err instanceof Error ? err.message : 'No se pudo leer el código QR de la imagen.');
    } finally {
      setDecodingQr(false);
    }
  };

  const handleQrTabPaste = async (e: ClipboardEvent<HTMLFormElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) {
          await handleQrImagePick(file, 'tab');
        }
        return;
      }
    }
  };

  const handleQrTabDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setQrDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await handleQrImagePick(file, 'tab');
    } else if (file) {
      setError('Selecciona o arrastra un archivo de imagen válido (PNG, JPG, WebP, etc.).');
    }
  };

  const handleQrClipboardRead = async () => {
    setError(null);
    setNotice(null);
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const clip of items) {
          const imgType = clip.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clip.getType(imgType);
            await handleQrImagePick(blob, 'tab');
            return;
          }
          if (clip.types.includes('text/plain')) {
            const textBlob = await clip.getType('text/plain');
            const txt = (await textBlob.text()).trim();
            if (txt) {
              setQrUrlInput(txt);
              setQrDecodedText(txt);
              await inspectQrPreview(txt);
              return;
            }
          }
        }
      }
      const txt = (await navigator.clipboard.readText()).trim();
      if (txt) {
        setQrUrlInput(txt);
        setQrDecodedText(txt);
        await inspectQrPreview(txt);
      }
    } catch {
      setError('Tu navegador bloqueó el portapapeles. Pega con Ctrl+V o sube la imagen del QR.');
    }
  };

  const handleCarnetFilePick = async (file: File) => {
    setAttachingCarnet(true);
    setError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 480);
      setQrCarnetImageUrl(compressed);
      setNotice('Credencial / Carnet estudiantil adjuntado para vincularlo con tu QR.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen del carnet.'
      );
    } finally {
      setAttachingCarnet(false);
    }
  };

  const handleUseQrAsCarnet = async () => {
    if (!qrImagePreview) return;
    setAttachingCarnet(true);
    setError(null);
    try {
      const compressed = await compressImageSourceToDataUrl(qrImagePreview, 480);
      if (!compressed) {
        throw new Error('No se pudo usar esta imagen como credencial.');
      }
      setQrCarnetImageUrl(compressed);
      setNotice('Imagen del QR colocada como foto de tu credencial / carnet.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo convertir la imagen en credencial.'
      );
    } finally {
      setAttachingCarnet(false);
    }
  };

  const effectiveQrCarnet = qrCarnetImageUrl || qrPreview?.carnetImageUrl || '';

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
        {/* Title + UNAH Shield */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              UNAH Score
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Portal Único Interno · Registro, Campus Virtual, Art. 140 y QR
            </p>
          </div>
          <img
            src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
            alt="Escudo UNAH"
            className="w-12 h-12 object-contain shrink-0 rounded-lg bg-white/90 p-1 border border-slate-200 dark:border-slate-700"
          />
        </div>

        {/* Primary access method selector */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setPrimaryTab('institutional');
              setError(null);
              setNotice(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-1.5 text-xs font-semibold rounded-md transition-colors ${
              primaryTab === 'institutional'
                ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span>Cuenta UNAH</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPrimaryTab('qr');
              setError(null);
              setNotice(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-1.5 text-xs font-semibold rounded-md transition-colors ${
              primaryTab === 'qr'
                ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span>Código QR</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPrimaryTab('internal');
              setError(null);
              setNotice(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-1.5 text-xs font-semibold rounded-md transition-colors ${
              primaryTab === 'internal'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>Interna</span>
          </button>
        </div>

        {primaryTab === 'institutional' ? (
          <form onSubmit={handleInstitutionalSubmit} className="space-y-3.5">
            <div className="p-3 rounded-lg bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
              <p className="font-semibold text-sky-900 dark:text-sky-300">
                Ingreso único y vinculación automática
              </p>
              <p className="mt-0.5">
                Solo se solicita una vez: ingresa tu <strong>número de cuenta (11 dígitos)</strong> o correo <strong>@unah.hn</strong> y contraseña para unificar <strong>Registro UNAH</strong>, <strong>Campus Virtual</strong> y <strong>horas del Artículo 140</strong>. En tus siguientes sesiones todo cargará vinculado automáticamente.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Número de Cuenta UNAH (11 dígitos) o Correo @unah.hn
              </label>
              <input
                type="text"
                value={instEmail}
                onChange={(e) => setInstEmail(e.target.value)}
                placeholder="Ej. 20211001234 o usuario@unah.hn"
                required
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
              />
            </div>

            {instEmail.includes('@') && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Número de Cuenta UNAH (11 dígitos)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={instAccountNumber}
                  onChange={(e) => setInstAccountNumber(e.target.value)}
                  placeholder="Ej. 20211001234 (necesario para Registro UNAH y Art. 140)"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contraseña UNAH (Registro, Campus y Art. 140)
              </label>
              <input
                type="password"
                value={instPassword}
                onChange={(e) => setInstPassword(e.target.value)}
                placeholder="••••••••••••"
                required
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedUnah((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-amber-500" />
                Adjuntar QR o clave distinta de Registro (opcional)
              </span>
              {showAdvancedUnah ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showAdvancedUnah && (
              <div className="space-y-3 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                {!instEmail.includes('@') && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Número de Cuenta UNAH (11 dígitos)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={instAccountNumber}
                      onChange={(e) => setInstAccountNumber(e.target.value)}
                      placeholder="Ej. 20211001234 (necesario para Registro y Art. 140)"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Contraseña de Registro UNAH (opcional si es distinta)
                  </label>
                  <input
                    type="password"
                    value={instRegistroPassword}
                    onChange={(e) => setInstRegistroPassword(e.target.value)}
                    placeholder="Dejar vacío si es igual a la de Campus Virtual"
                    className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Código QR UNAH (Carnet / Forma 03)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={instQrUrl}
                      onChange={(e) => setInstQrUrl(e.target.value)}
                      placeholder="https://serviciosestudiantiles.unah.edu.hn/..."
                      className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                    />
                    <input
                      ref={qrFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleQrImagePick(f, 'advanced');
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={decodingQr}
                      onClick={() => qrFileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg shrink-0"
                    >
                      {decodingQr ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      Subir QR
                    </button>
                  </div>
                </div>

                <div className="pt-1 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center gap-2.5">
                  {effectiveQrCarnet ? (
                    <img
                      src={effectiveQrCarnet}
                      alt="Credencial / Carnet estudiantil"
                      className="w-10 h-12 rounded-md object-cover border border-emerald-300 dark:border-emerald-700 bg-white shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-12 rounded-md border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-400 shrink-0">
                      <IdCard className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Credencial / Carnet Estudiantil
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={attachingCarnet}
                        onClick={() => qrCarnetFileRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-md"
                      >
                        <ImagePlus className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                        {effectiveQrCarnet ? 'Cambiar Carnet' : 'Colocar Carnet'}
                      </button>
                      {qrCarnetImageUrl && (
                        <button
                          type="button"
                          onClick={() => setQrCarnetImageUrl('')}
                          className="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] text-slate-500 hover:text-rose-600"
                          title="Quitar imagen adjunta"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
            {notice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={instLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
            >
              {instLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              {instLoading
                ? 'Vinculando Registro, Campus y Art. 140...'
                : 'Entrar y Vincular Portales UNAH'}
            </button>
          </form>
        ) : primaryTab === 'qr' ? (
          <form onSubmit={handleQrLoginSubmit} onPaste={handleQrTabPaste} className="space-y-3.5">
            <div className="p-3 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
              <p className="font-semibold text-amber-900 dark:text-amber-300">
                Lectura de Código QR desde Imagen
              </p>
              <p className="mt-0.5">
                Sube o arrastra la foto/captura de tu <strong>QR del Carnet o Forma 03</strong> (o pégala con <kbd className="px-1 py-0.5 bg-white/80 dark:bg-slate-800 rounded text-[10px] font-mono">Ctrl+V</kbd>) para leer su enlace automáticamente y vincular tus portales UNAH.
              </p>
            </div>

            <input
              ref={qrTabFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleQrImagePick(f, 'tab');
                e.target.value = '';
              }}
            />
            <input
              ref={qrTabCameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleQrImagePick(f, 'tab');
                e.target.value = '';
              }}
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setQrDragging(true);
              }}
              onDragLeave={() => setQrDragging(false)}
              onDrop={handleQrTabDrop}
              className={`rounded-xl border-2 border-dashed p-3.5 transition-colors ${
                qrDragging
                  ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/40'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
              }`}
            >
              <div className="flex items-center gap-3">
                {qrImagePreview ? (
                  <img
                    src={qrImagePreview}
                    alt="Vista previa de imagen QR"
                    className="w-16 h-16 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 shrink-0 p-0.5"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-amber-100/80 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
                    {decodingQr ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      <QrCode className="w-6 h-6" />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="text-xs">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      {decodingQr
                        ? 'Analizando imagen y leyendo código QR...'
                        : qrDecodedText
                          ? 'Imagen QR leída'
                          : 'Arrastra o selecciona la imagen del QR'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {qrDecodedText || 'Soporta capturas de pantalla, fotos o recortes PNG/JPG'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={decodingQr || qrInspecting}
                      onClick={() => qrTabFileRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      Subir imagen
                    </button>
                    <button
                      type="button"
                      disabled={decodingQr || qrInspecting}
                      onClick={() => qrTabCameraRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg"
                    >
                      <Camera className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      Cámara
                    </button>
                    <button
                      type="button"
                      disabled={decodingQr || qrInspecting}
                      onClick={() => void handleQrClipboardRead()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Pegar
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Contenido / Enlace leído del Código QR
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={qrUrlInput}
                  onChange={(e) => setQrUrlInput(e.target.value)}
                  placeholder="https://serviciosestudiantiles.unah.edu.hn/..."
                  className="flex-1 px-2.5 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="button"
                  disabled={qrInspecting || !qrUrlInput.trim()}
                  onClick={() => void inspectQrPreview(qrUrlInput)}
                  title="Validar enlace QR"
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 rounded-lg shrink-0"
                >
                  {qrInspecting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Validar
                </button>
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border flex items-center gap-3 ${
                qrPreview || effectiveQrCarnet
                  ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40'
              }`}
            >
              {effectiveQrCarnet ? (
                <img
                  src={effectiveQrCarnet}
                  alt="Credencial / Carnet estudiantil"
                  className="w-14 h-16 rounded-lg object-cover border border-emerald-300 dark:border-emerald-700 bg-white shrink-0"
                />
              ) : (
                <div className="w-14 h-16 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 shrink-0 gap-0.5">
                  <IdCard className="w-5 h-5" />
                  <span className="text-[8px] font-semibold uppercase tracking-wide">Carnet</span>
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1 text-[11px]">
                <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                  {qrPreview || effectiveQrCarnet ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <IdCard className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {qrPreview?.studentName || 'Credencial / Carnet Estudiantil UNAH'}
                  </span>
                </p>

                {(qrPreview?.studentAccountNumber || qrAccountInput.trim()) && (
                  <p className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                    Cuenta: {qrPreview?.studentAccountNumber || qrAccountInput.trim()}
                  </p>
                )}
                {qrPreview?.detectedCareer && (
                  <p className="truncate text-[10px] text-slate-600 dark:text-slate-300">
                    {qrPreview.detectedCareer}
                  </p>
                )}
                {qrPreview && qrPreview.coursesCount > 0 && (
                  <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                    {qrPreview.coursesCount} clases en curso detectadas en Forma 03
                  </p>
                )}
                {!qrPreview && !effectiveQrCarnet && (
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Coloca o sube la foto de tu carnet aquí al vincular el código QR.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={attachingCarnet}
                    onClick={() => qrCarnetFileRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-md"
                  >
                    {attachingCarnet ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    )}
                    {effectiveQrCarnet ? 'Cambiar Carnet' : 'Subir Carnet'}
                  </button>
                  <button
                    type="button"
                    disabled={attachingCarnet}
                    onClick={() => qrCarnetCameraRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-md"
                  >
                    <Camera className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    Foto Carnet
                  </button>
                  {qrImagePreview && !effectiveQrCarnet && (
                    <button
                      type="button"
                      disabled={attachingCarnet}
                      onClick={() => void handleUseQrAsCarnet()}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 rounded-md"
                    >
                      <IdCard className="w-3 h-3" />
                      Usar foto QR
                    </button>
                  )}
                  {qrCarnetImageUrl && (
                    <button
                      type="button"
                      onClick={() => setQrCarnetImageUrl('')}
                      title="Quitar carnet adjuntado"
                      className="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] text-slate-500 hover:text-rose-600 rounded-md"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Cuenta o Correo UNAH {qrNeedsPassword ? '' : '(opcional)'}
                </label>
                <input
                  type="text"
                  value={qrAccountInput}
                  onChange={(e) => setQrAccountInput(e.target.value)}
                  placeholder="20211001234"
                  required={qrNeedsPassword}
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contraseña UNAH {qrNeedsPassword ? '' : '(para Art. 140 y Campus)'}
                </label>
                <input
                  type="password"
                  value={qrPasswordInput}
                  onChange={(e) => setQrPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  required={qrNeedsPassword}
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            {error && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                {error}
              </div>
            )}
            {notice && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={qrLoginLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500 disabled:opacity-60 rounded-lg transition-colors"
            >
              {qrLoginLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <QrCode className="w-4 h-4" />
              )}
              {qrLoginLoading
                ? 'Vinculando QR y Portales UNAH...'
                : qrPasswordInput.trim().length >= 4
                  ? 'Entrar y Vincular QR + Portales UNAH'
                  : 'Entrar con Código QR UNAH'}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setInternalMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  internalMode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Iniciar Sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setInternalMode('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  internalMode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Crear Cuenta Interna
              </button>
            </div>

            <form onSubmit={handleInternalSubmit} className="space-y-3.5">
              {internalMode === 'register' && (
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
                  Usuario o correo electrónico
                </label>
                <input
                  type="text"
                  value={internalUsernameOrEmail}
                  onChange={(e) => setInternalUsernameOrEmail(e.target.value)}
                  placeholder="Ej. 20211001234 o tu@correo.com"
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contraseña de acceso interno
                </label>
                <input
                  type="password"
                  value={internalPassword}
                  onChange={(e) => setInternalPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                />
              </div>

              {internalMode === 'register' && (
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
                <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2 space-y-2">
                  <p>{error}</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (internalUsernameOrEmail) setInstEmail(internalUsernameOrEmail);
                      if (internalPassword) setInstPassword(internalPassword);
                      setPrimaryTab('institutional');
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 underline"
                  >
                    Ir a Cuenta UNAH para entrar con Registro / Campus
                  </button>
                </div>
              )}
              {notice && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                  {notice}
                </p>
              )}

              <button
                type="submit"
                disabled={internalLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
              >
                {internalLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {internalMode === 'login' ? 'Iniciar Sesión Interna' : 'Crear Cuenta y Entrar'}
              </button>
            </form>
          </div>
        )}

        <input
          ref={qrCarnetFileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleCarnetFilePick(f);
            e.target.value = '';
          }}
        />
        <input
          ref={qrCarnetCameraRef}
          type="file"
          accept="image/*"
          capture="user"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleCarnetFilePick(f);
            e.target.value = '';
          }}
        />

        <div className="space-y-1 border-t border-slate-100 dark:border-slate-800 pt-3.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          <p className="font-semibold text-slate-700 dark:text-slate-300">
            Almacenamiento 100% interno y sesión persistente
          </p>
          <p>
            Tu información académica y tus accesos vinculados se guardan de forma interna y cifrada (AES-256-GCM en el servidor) para que no tengas que volver a ingresar tus credenciales en las siguientes sesiones.
          </p>
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
        UNAH Score · Asistente Académico Universitario
      </p>
    </div>
  );
}
