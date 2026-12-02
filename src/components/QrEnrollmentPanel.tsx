import jsQR from 'jsqr';
import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  IdCard,
  ImagePlus,
  Loader2,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { auth } from '../firebase';
import type { CourseRecord, CourseType } from '../types/academic';

export interface QrProfileExtractedInfo {
  qrUrl?: string;
  studentName?: string;
  studentAccountNumber?: string;
  detectedCareer?: string;
  detectedFaculty?: string;
  carnetImageUrl?: string;
}

interface QrEnrollmentPanelProps {
  qrProfileUrl?: string;
  boundAccountNumber?: string;
  existingCourses: CourseRecord[];
  currentPeriodLabel: string;
  compact?: boolean;
  onSaveQrProfileUrl: (url: string) => Promise<void>;
  onSyncQrCourses: (
    items: Array<{
      code: string;
      name: string;
      uv: number;
      period?: string;
      grade?: number;
      courseType?: CourseType;
    }>,
    periodLabel: string,
    detectedCareer?: string
  ) => Promise<void>;
  onCarnetDetected?: (carnetUrl: string) => Promise<void>;
  onQrProfileDataDetected?: (info: QrProfileExtractedInfo) => Promise<void>;
  onSwitchFirestoreAccount?: () => Promise<void> | void;
  onJumpToInProgress?: () => void;
}

async function decodeQrImageBlob(blob: Blob): Promise<string | null> {
  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    const canvas = document.createElement('canvas');
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (code?.data) {
        return code.data.trim();
      }
    }
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }

  // Fallback to server Gemini Vision QR decoding if local canvas scan could not decode
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  const resp = await fetch('/api/qr/decode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileBase64: base64,
      mimeType: blob.type || 'image/png',
    }),
  });
  const payload = (await resp.json()) as { decodedText?: string; error?: string };
  if (!resp.ok || !payload.decodedText) {
    throw new Error(payload.error || 'No se pudo leer el código QR de la imagen.');
  }
  return payload.decodedText;
}

export function QrEnrollmentPanel({
  qrProfileUrl = '',
  boundAccountNumber = '',
  existingCourses,
  currentPeriodLabel,
  compact = false,
  onSaveQrProfileUrl,
  onSyncQrCourses,
  onCarnetDetected,
  onQrProfileDataDetected,
  onSwitchFirestoreAccount,
  onJumpToInProgress,
}: QrEnrollmentPanelProps) {
  const [qrInput, setQrInput] = useState(qrProfileUrl);
  const [guideOpen, setGuideOpen] = useState(!qrProfileUrl && !compact);
  const [decoding, setDecoding] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accountConflict, setAccountConflict] = useState(false);
  const [lastExtracted, setLastExtracted] = useState<{
    studentName?: string;
    studentAccountNumber?: string;
    detectedCareer?: string;
    detectedFaculty?: string;
    carnetImageUrl?: string;
    courseCount: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (qrProfileUrl && !qrInput) {
      setQrInput(qrProfileUrl);
    }
  }, [qrProfileUrl, qrInput]);

  const inspectAndSyncUrl = async (targetValue: string) => {
    const clean = targetValue.trim();
    if (!clean) {
      setErrorMessage('Pega una imagen QR, escanéalo con cámara o escribe el enlace del código QR de Registro UNAH.');
      return;
    }

    setInspecting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setAccountConflict(false);

    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';

      const resp = await fetch('/api/unah/qr-inspect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          qrUrl: clean,
          existingCourses: existingCourses.map((c) => ({ code: c.code, name: c.name })),
        }),
      });
      const data = (await resp.json()) as {
        courses?: Array<{
          code: string;
          name: string;
          uv: number;
          period: string;
          grade?: number;
          courseType?: CourseType;
        }>;
        studentName?: string;
        studentAccountNumber?: string;
        detectedCareer?: string;
        detectedFaculty?: string;
        carnetImageUrl?: string;
        url?: string;
        message?: string;
        error?: string;
        requiresSeparateFirestoreAccount?: boolean;
      };

      if (!resp.ok) {
        if (resp.status === 409 || data.requiresSeparateFirestoreAccount) {
          setAccountConflict(true);
        }
        throw new Error(data.error || 'No se pudo consultar el código QR en Registro UNAH.');
      }

      const normBound = boundAccountNumber.replace(/\D/g, '').trim();
      const normIncoming = String(data.studentAccountNumber || '').replace(/\D/g, '').trim();
      if (normBound && normIncoming && normBound !== normIncoming) {
        setAccountConflict(true);
        throw new Error(
          `Esta cuenta de Firestore ya está asociada a la cuenta universitaria ${normBound}. Para usar la cuenta universitaria ${normIncoming}, cierra sesión y crea su propia cuenta de Firestore con correo electrónico o Gmail.`
        );
      }

      if (onQrProfileDataDetected) {
        await onQrProfileDataDetected({
          qrUrl: data.url || (/^https?:\/\/.+/i.test(clean) ? clean : undefined),
          studentName: data.studentName,
          studentAccountNumber: data.studentAccountNumber,
          detectedCareer: data.detectedCareer,
          detectedFaculty: data.detectedFaculty,
          carnetImageUrl: data.carnetImageUrl,
        });
      } else {
        if (/^https?:\/\/.+/i.test(clean)) {
          await onSaveQrProfileUrl(clean);
        }
        if (data.carnetImageUrl && onCarnetDetected) {
          await onCarnetDetected(data.carnetImageUrl);
        }
      }

      if (!onQrProfileDataDetected && /^https?:\/\/.+/i.test(clean)) {
        // Already saved above
      } else if (onQrProfileDataDetected && /^https?:\/\/.+/i.test(clean) && !data.url) {
        await onSaveQrProfileUrl(clean);
      }

      const foundCourses = Array.isArray(data.courses) ? data.courses : [];
      if (foundCourses.length > 0) {
        await onSyncQrCourses(foundCourses, currentPeriodLabel, data.detectedCareer);
        if (onJumpToInProgress) {
          onJumpToInProgress();
        }
      }

      const filledItems: string[] = [];
      if (data.carnetImageUrl) filledItems.push('foto de credencial');
      if (data.studentName) filledItems.push(`nombre (${data.studentName})`);
      if (data.studentAccountNumber) filledItems.push(`cuenta ${data.studentAccountNumber}`);
      if (data.detectedCareer) filledItems.push(`carrera`);
      if (foundCourses.length > 0) filledItems.push(`${foundCourses.length} clases en curso`);

      setLastExtracted({
        studentName: data.studentName,
        studentAccountNumber: data.studentAccountNumber,
        detectedCareer: data.detectedCareer,
        detectedFaculty: data.detectedFaculty,
        carnetImageUrl: data.carnetImageUrl,
        courseCount: foundCourses.length,
      });

      if (filledItems.length > 0) {
        setStatusMessage(
          `Información sincronizada automáticamente desde Registro UNAH QR: ${filledItems.join(', ')}.`
        );
      } else {
        setStatusMessage(
          data.message ||
            'Enlace QR guardado. Si el enlace requiere sesión activa en Registro, vincula tu usuario y contraseña UNAH para extraer tu credencial y clases automáticamente.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo verificar el código QR.';
      if (msg.toLowerCase().includes('otra cuenta de firestore') || msg.toLowerCase().includes('propia cuenta de firestore')) {
        setAccountConflict(true);
      }
      setErrorMessage(msg);
    } finally {
      setInspecting(false);
    }
  };

  const handleImageBlob = async (blob: Blob) => {
    setDecoding(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const decoded = await decodeQrImageBlob(blob);
      if (!decoded) {
        throw new Error('No se detectó ningún código QR legible en la imagen.');
      }
      setQrInput(decoded);
      await inspectAndSyncUrl(decoded);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo decodificar la imagen QR.'
      );
    } finally {
      setDecoding(false);
    }
  };

  const handlePaste = async (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) {
          await handleImageBlob(file);
        }
        return;
      }
    }
  };

  const handleClipboardButton = async () => {
    setErrorMessage(null);
    try {
      if (navigator.clipboard && 'read' in navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const clip of items) {
          const imgType = clip.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clip.getType(imgType);
            await handleImageBlob(blob);
            return;
          }
          if (clip.types.includes('text/plain')) {
            const textBlob = await clip.getType('text/plain');
            const txt = (await textBlob.text()).trim();
            if (txt) {
              setQrInput(txt);
              return;
            }
          }
        }
      }
      const txt = (await navigator.clipboard.readText()).trim();
      if (txt) {
        setQrInput(txt);
      }
    } catch {
      setErrorMessage(
        'Tu navegador bloqueó el acceso directo al portapapeles. Haz clic en la caja de texto y presiona Ctrl+V (o selecciona la imagen del QR).'
      );
    }
  };

  const handleCopyQr = async () => {
    if (!qrInput.trim()) return;
    try {
      await navigator.clipboard.writeText(qrInput.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard deny
    }
  };

  const hasExtractedSummary =
    lastExtracted &&
    (lastExtracted.carnetImageUrl ||
      lastExtracted.studentName ||
      lastExtracted.studentAccountNumber ||
      lastExtracted.detectedCareer ||
      lastExtracted.courseCount > 0);

  return (
    <div
      onPaste={handlePaste}
      className={
        compact
          ? 'space-y-3.5'
          : 'bg-white dark:bg-slate-900 border-2 border-sky-300 dark:border-sky-700/80 shadow-sm rounded-xl p-5 space-y-4'
      }
    >
      {!compact && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-3 rounded-xl bg-sky-600 text-white shadow-sm shrink-0">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Acceso Rápido por Código QR UNAH (Carnet / Forma 03)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Escanea con cámara, sube tu imagen o presiona <kbd className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-[10px] font-mono">Ctrl+V</kbd> sobre el QR de Registro para llenar tu credencial, cuenta, carrera y clases al instante.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 hover:bg-sky-100 dark:hover:bg-sky-900/50 rounded-lg transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Panel Guiado
            {guideOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      {guideOpen && !compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
          <div className="space-y-1">
            <p className="font-bold text-slate-900 dark:text-slate-100">1. Abre Registro UNAH</p>
            <p className="text-slate-600 dark:text-slate-400">
              Entra a tu Carnet Estudiantil o Forma 03 en <strong>serviciosestudiantiles.unah.edu.hn</strong>.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-bold text-slate-900 dark:text-slate-100">2. Toma foto o captura del QR</p>
            <p className="text-slate-600 dark:text-slate-400">
              Usa tu cámara o recorta el código QR de tu carnet / matrícula estudiantil.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-bold text-slate-900 dark:text-slate-100">3. Pega o sube aquí</p>
            <p className="text-slate-600 dark:text-slate-400">
              Usa <strong>Ctrl+V</strong>, <strong>Escanear QR</strong> o <strong>Subir Imagen QR</strong>.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-bold text-slate-900 dark:text-slate-100">4. Llenado automático</p>
            <p className="text-slate-600 dark:text-slate-400">
              Coloca automáticamente tu foto de credencial, cuenta, nombre, carrera y clases matriculadas.
            </p>
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        <div className="relative flex items-center">
          <input
            type="text"
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="https://serviciosestudiantiles.unah.edu.hn/... o pega aquí imagen Ctrl+V"
            className="w-full pl-3 pr-10 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
          />
          <button
            type="button"
            onClick={handleCopyQr}
            title="Copiar enlace QR"
            aria-label="Copiar enlace QR"
            className="absolute right-2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              void handleImageBlob(f);
            }
            e.target.value = '';
          }}
        />

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              void handleImageBlob(f);
            }
            e.target.value = '';
          }}
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={decoding || inspecting}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-60 rounded-lg transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            Escanear QR
          </button>

          <button
            type="button"
            disabled={decoding || inspecting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            Subir Imagen QR
          </button>

          <button
            type="button"
            disabled={decoding || inspecting}
            onClick={handleClipboardButton}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            {decoding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ClipboardPaste className="w-3.5 h-3.5" />}
            Pegar QR
          </button>

          <button
            type="button"
            disabled={decoding || inspecting || !qrInput.trim()}
            onClick={() => void inspectAndSyncUrl(qrInput)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors ml-auto"
          >
            {inspecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Sincronizar Registro QR
          </button>
        </div>
      </div>

      {hasExtractedSummary && lastExtracted && (
        <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-3.5">
          {lastExtracted.carnetImageUrl ? (
            <img
              src={lastExtracted.carnetImageUrl}
              alt="Credencial detectada por QR"
              referrerPolicy="no-referrer"
              className="w-16 h-20 object-contain rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-12 h-14 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <IdCard className="w-6 h-6" />
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-0.5 text-xs">
            <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Datos detectados desde Registro UNAH
            </p>
            {lastExtracted.studentName && (
              <p className="text-emerald-800 dark:text-emerald-300 truncate">
                Estudiante: <strong>{lastExtracted.studentName}</strong>
              </p>
            )}
            {lastExtracted.studentAccountNumber && (
              <p className="text-emerald-800 dark:text-emerald-300 font-mono tabular-nums">
                Cuenta: {lastExtracted.studentAccountNumber}
              </p>
            )}
            {(lastExtracted.detectedCareer || lastExtracted.detectedFaculty) && (
              <p className="text-emerald-800 dark:text-emerald-300 truncate">
                {lastExtracted.detectedCareer}
                {lastExtracted.detectedCareer && lastExtracted.detectedFaculty ? ' · ' : ''}
                {lastExtracted.detectedFaculty}
              </p>
            )}
            {lastExtracted.courseCount > 0 && (
              <p className="text-emerald-800 dark:text-emerald-300">
                {lastExtracted.courseCount} asignaturas en curso actualizadas
              </p>
            )}
          </div>
        </div>
      )}

      {statusMessage && (
        <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2.5 space-y-2">
          <p>{errorMessage}</p>
          {accountConflict && onSwitchFirestoreAccount && (
            <button
              type="button"
              onClick={() => void onSwitchFirestoreAccount()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-600 rounded-md transition-colors"
            >
              Cerrar sesión para crear cuenta Firestore con correo o Gmail
            </button>
          )}
        </div>
      )}
    </div>
  );
}
