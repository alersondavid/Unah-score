import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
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
  Trash2,
} from 'lucide-react';
import { isPlaceholderStudentName } from '../services/internalStorageService';
import type { CourseRecord, CourseType } from '../types/academic';
import {
  compressImageFileToDataUrl,
  compressImageSourceToDataUrl,
} from '../utils/imageCompression';
import { decodeQrImageFile } from '../utils/qrImageDecoder';

export interface QrProfileExtractedInfo {
  qrUrl?: string;
  studentName?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  studentAccountNumber?: string;
  detectedCareer?: string;
  detectedFaculty?: string;
  carnetImageUrl?: string;
}

interface QrEnrollmentPanelProps {
  qrProfileUrl?: string;
  boundAccountNumber?: string;
  currentCarnetImageUrl?: string;
  studentName?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  careerName?: string;
  facultyName?: string;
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
  onSwitchAccount?: () => Promise<void> | void;
  onJumpToInProgress?: () => void;
  getAuthHeaders?: () => Promise<Record<string, string>>;
}

export function QrEnrollmentPanel({
  qrProfileUrl = '',
  boundAccountNumber = '',
  currentCarnetImageUrl = '',
  studentName = '',
  identityNumber = '',
  institutionalEmail = '',
  careerName = '',
  facultyName = '',
  existingCourses,
  currentPeriodLabel,
  compact = false,
  onSaveQrProfileUrl,
  onSyncQrCourses,
  onCarnetDetected,
  onQrProfileDataDetected,
  onSwitchAccount,
  onJumpToInProgress,
  getAuthHeaders,
}: QrEnrollmentPanelProps) {
  const [qrInput, setQrInput] = useState(qrProfileUrl);
  const [guideOpen, setGuideOpen] = useState(!qrProfileUrl && !compact);
  const [decoding, setDecoding] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [attachingCarnet, setAttachingCarnet] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [accountConflict, setAccountConflict] = useState(false);
  const [qrImagePreview, setQrImagePreview] = useState<string | null>(null);
  const [qrImagePayload, setQrImagePayload] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [manualCarnetUrl, setManualCarnetUrl] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [lastExtracted, setLastExtracted] = useState<{
    studentName?: string;
    identityNumber?: string;
    institutionalEmail?: string;
    studentAccountNumber?: string;
    detectedCareer?: string;
    detectedFaculty?: string;
    carnetImageUrl?: string;
    courseCount: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const carnetFileInputRef = useRef<HTMLInputElement | null>(null);
  const carnetCameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (qrProfileUrl && !qrInput) {
      setQrInput(qrProfileUrl);
    }
  }, [qrProfileUrl, qrInput]);

  const resolvedCarnetUrl =
    manualCarnetUrl ?? lastExtracted?.carnetImageUrl ?? currentCarnetImageUrl ?? '';
  const resolvedStudentName =
    (lastExtracted?.studentName && !isPlaceholderStudentName(lastExtracted.studentName)
      ? lastExtracted.studentName
      : '') ||
    (studentName && !isPlaceholderStudentName(studentName) ? studentName : '');
  const resolvedIdentityNumber = lastExtracted?.identityNumber || identityNumber || '';
  const resolvedInstitutionalEmail = lastExtracted?.institutionalEmail || institutionalEmail || '';
  const resolvedAccountNumber = lastExtracted?.studentAccountNumber || boundAccountNumber || '';
  const resolvedCareer = lastExtracted?.detectedCareer || careerName || '';
  const resolvedFaculty = lastExtracted?.detectedFaculty || facultyName || '';

  const persistCarnetUrl = async (compressedUrl: string) => {
    setManualCarnetUrl(compressedUrl);
    if (onCarnetDetected) {
      await onCarnetDetected(compressedUrl);
    } else if (onQrProfileDataDetected) {
      await onQrProfileDataDetected({ carnetImageUrl: compressedUrl });
    }
  };

  const handleCarnetFileSelected = async (file: File) => {
    setAttachingCarnet(true);
    setErrorMessage(null);
    setAccountConflict(false);
    try {
      const compressed = await compressImageFileToDataUrl(file, 640);
      let extracted: {
        studentName?: string;
        identityNumber?: string;
        institutionalEmail?: string;
        studentAccountNumber?: string;
        detectedCareer?: string;
        detectedFaculty?: string;
      } | null = null;

      if (getAuthHeaders) {
        try {
          const customHeaders = await getAuthHeaders();
          const resp = await fetch('/api/unah/carnet-extract', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              ...customHeaders,
            },
            body: JSON.stringify({ imageBase64: compressed }),
          });
          if (resp.ok) {
            extracted = (await resp.json()) as {
              studentName?: string;
              identityNumber?: string;
              institutionalEmail?: string;
              studentAccountNumber?: string;
              detectedCareer?: string;
              detectedFaculty?: string;
            };
          }
        } catch {
          // Non-fatal: still save the carnet photo below
        }
      }

      const normBound = boundAccountNumber.replace(/\D/g, '').trim();
      const normIncoming = String(extracted?.studentAccountNumber || '').replace(/\D/g, '').trim();
      if (normBound && normIncoming && normBound !== normIncoming) {
        setAccountConflict(true);
        throw new Error(
          `Este carnet pertenece a la cuenta universitaria ${normIncoming}, distinta a la sesión actual (${normBound}). Para no cruzar datos personales, cambia de cuenta e inicia con ${normIncoming}.`
        );
      }

      if (onQrProfileDataDetected) {
        await onQrProfileDataDetected({
          carnetImageUrl: compressed,
          studentName: extracted?.studentName,
          identityNumber: extracted?.identityNumber,
          institutionalEmail: extracted?.institutionalEmail,
          studentAccountNumber: extracted?.studentAccountNumber || undefined,
          detectedCareer: extracted?.detectedCareer,
          detectedFaculty: extracted?.detectedFaculty,
        });
        setManualCarnetUrl(compressed);
      } else {
        await persistCarnetUrl(compressed);
      }

      const detectedSummary: string[] = [];
      if (extracted?.studentName) detectedSummary.push(`nombre (${extracted.studentName})`);
      if (extracted?.identityNumber) detectedSummary.push(`identidad ${extracted.identityNumber}`);
      if (extracted?.institutionalEmail) detectedSummary.push(extracted.institutionalEmail);
      if (extracted?.studentAccountNumber) {
        detectedSummary.push(`cuenta ${extracted.studentAccountNumber}`);
      }

      if (detectedSummary.length > 0) {
        setLastExtracted((prev) => ({
          ...(prev || { courseCount: 0 }),
          carnetImageUrl: compressed,
          studentName: extracted?.studentName || prev?.studentName,
          identityNumber: extracted?.identityNumber || prev?.identityNumber,
          institutionalEmail: extracted?.institutionalEmail || prev?.institutionalEmail,
          studentAccountNumber: extracted?.studentAccountNumber || prev?.studentAccountNumber,
          detectedCareer: extracted?.detectedCareer || prev?.detectedCareer,
          detectedFaculty: extracted?.detectedFaculty || prev?.detectedFaculty,
        }));
        setStatusMessage(
          `Carnet guardado y datos extraídos automáticamente: ${detectedSummary.join(', ')}.`
        );
      } else {
        setStatusMessage('Credencial / Carnet estudiantil adjuntado y guardado junto al QR.');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen del carnet.'
      );
    } finally {
      setAttachingCarnet(false);
    }
  };

  const handleUseQrImageAsCarnet = async () => {
    if (!qrImagePreview) return;
    setAttachingCarnet(true);
    setErrorMessage(null);
    try {
      const compressed = await compressImageSourceToDataUrl(qrImagePreview, 480);
      if (!compressed) {
        throw new Error('No se pudo convertir la imagen seleccionada en carnet.');
      }
      await persistCarnetUrl(compressed);
      setStatusMessage('Imagen del QR guardada como foto de tu credencial / carnet.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo usar la imagen como carnet.'
      );
    } finally {
      setAttachingCarnet(false);
    }
  };

  const inspectAndSyncUrl = async (
    targetValue: string,
    overrideImagePayload?: { base64: string; mimeType: string } | null
  ) => {
    const clean = targetValue.trim();
    const activeImagePayload =
      overrideImagePayload !== undefined ? overrideImagePayload : qrImagePayload;
    if (!clean && !activeImagePayload?.base64) {
      setErrorMessage(
        'Pega una imagen QR, escanéalo con cámara o escribe el enlace del código QR de Registro UNAH.'
      );
      return;
    }

    setInspecting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setAccountConflict(false);

    try {
      const customHeaders = getAuthHeaders ? await getAuthHeaders() : {};

      const resp = await fetch('/api/unah/qr-inspect', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...customHeaders,
        },
        body: JSON.stringify({
          qrUrl: clean,
          ...(activeImagePayload?.base64
            ? {
                qrImageBase64: activeImagePayload.base64,
                qrImageMimeType: activeImagePayload.mimeType,
              }
            : {}),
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
        identityNumber?: string;
        institutionalEmail?: string;
        studentAccountNumber?: string;
        detectedCareer?: string;
        detectedFaculty?: string;
        carnetImageUrl?: string;
        url?: string;
        message?: string;
        error?: string;
        requiresAccountSwitch?: boolean;
      };

      if (!resp.ok) {
        if (resp.status === 409 || data.requiresAccountSwitch) {
          setAccountConflict(true);
        }
        throw new Error(data.error || 'No se pudo consultar el código QR en Registro UNAH.');
      }

      const normBound = boundAccountNumber.replace(/\D/g, '').trim();
      const normIncoming = String(data.studentAccountNumber || '').replace(/\D/g, '').trim();
      if (normBound && normIncoming && normBound !== normIncoming) {
        setAccountConflict(true);
        throw new Error(
          `Esta sesión ya está asociada a la cuenta universitaria ${normBound}. Para usar la cuenta universitaria ${normIncoming}, cierra sesión e inicia con su propia cuenta.`
        );
      }

      const effectiveCarnetUrl =
        manualCarnetUrl !== null
          ? manualCarnetUrl
          : data.carnetImageUrl || currentCarnetImageUrl || '';

      if (onQrProfileDataDetected) {
        await onQrProfileDataDetected({
          qrUrl: data.url || (/^https?:\/\/.+/i.test(clean) ? clean : undefined),
          studentName: data.studentName,
          identityNumber: data.identityNumber,
          institutionalEmail: data.institutionalEmail,
          studentAccountNumber: data.studentAccountNumber,
          detectedCareer: data.detectedCareer,
          detectedFaculty: data.detectedFaculty,
          carnetImageUrl: effectiveCarnetUrl || undefined,
        });
      } else {
        if (/^https?:\/\/.+/i.test(clean)) {
          await onSaveQrProfileUrl(clean);
        }
        if (effectiveCarnetUrl && onCarnetDetected) {
          await onCarnetDetected(effectiveCarnetUrl);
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
      if (effectiveCarnetUrl) filledItems.push('foto de credencial');
      if (data.studentName) filledItems.push(`nombre (${data.studentName})`);
      if (data.identityNumber) filledItems.push(`identidad ${data.identityNumber}`);
      if (data.institutionalEmail) filledItems.push(data.institutionalEmail);
      if (data.studentAccountNumber) filledItems.push(`cuenta ${data.studentAccountNumber}`);
      if (data.detectedCareer) filledItems.push(`carrera`);
      if (foundCourses.length > 0) filledItems.push(`${foundCourses.length} clases en curso`);

      setLastExtracted({
        studentName: data.studentName,
        identityNumber: data.identityNumber,
        institutionalEmail: data.institutionalEmail,
        studentAccountNumber: data.studentAccountNumber,
        detectedCareer: data.detectedCareer,
        detectedFaculty: data.detectedFaculty,
        carnetImageUrl: effectiveCarnetUrl || undefined,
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
      if (msg.toLowerCase().includes('otra cuenta interna') || msg.toLowerCase().includes('propia sesión')) {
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
      let preparedPayload: { base64: string; mimeType: string } | null = null;
      try {
        const compressedSource = await compressImageSourceToDataUrl(
          await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          }),
          1280
        );
        const commaIdx = compressedSource.indexOf(',');
        if (commaIdx > 0) {
          const mimeMatch = compressedSource.slice(0, commaIdx).match(/^data:([^;]+);/);
          preparedPayload = {
            base64: compressedSource.slice(commaIdx + 1),
            mimeType: mimeMatch?.[1] || 'image/jpeg',
          };
          setQrImagePayload(preparedPayload);
        }
      } catch {
        setQrImagePayload(null);
      }

      let decodedText = '';
      let previewDataUrl = '';
      try {
        const decodedRes = await decodeQrImageFile(blob);
        decodedText = decodedRes.decodedText;
        previewDataUrl = decodedRes.previewDataUrl;
      } catch {
        // Fallback to server image inspection even if QR pattern itself wasn't decodable
      }
      if (previewDataUrl) {
        setQrImagePreview(previewDataUrl);
      }

      if (!decodedText && !preparedPayload?.base64) {
        throw new Error('No se detectó ningún código QR legible en la imagen.');
      }
      if (decodedText) {
        setQrInput(decodedText);
      }
      setStatusMessage(
        decodedText
          ? 'Código QR leído desde la imagen. Extrayendo nombre y datos de Registro UNAH...'
          : 'Analizando imagen del Carnet / Forma 03 para extraer nombre y datos...'
      );
      await inspectAndSyncUrl(decodedText, preparedPayload);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo decodificar la imagen QR.'
      );
    } finally {
      setDecoding(false);
    }
  };

  const handleImageDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingImage(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await handleImageBlob(file);
    } else if (file) {
      setErrorMessage('Arrastra un archivo de imagen válido (PNG, JPG, WebP, etc.) que contenga tu código QR.');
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

  const hasExtractedSummary = Boolean(
    lastExtracted &&
      (lastExtracted.carnetImageUrl ||
        lastExtracted.studentName ||
        lastExtracted.identityNumber ||
        lastExtracted.institutionalEmail ||
        lastExtracted.studentAccountNumber ||
        lastExtracted.detectedCareer ||
        lastExtracted.courseCount > 0)
  );

  return (
    <div
      onPaste={handlePaste}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingImage(true);
      }}
      onDragLeave={() => setIsDraggingImage(false)}
      onDrop={handleImageDrop}
      className={
        compact
          ? `space-y-3.5 rounded-xl transition-colors ${isDraggingImage ? 'ring-2 ring-sky-500 bg-sky-50/40 dark:bg-sky-950/20 p-2' : ''}`
          : `bg-white dark:bg-slate-900 border-2 shadow-sm rounded-xl p-5 space-y-4 transition-colors ${
              isDraggingImage
                ? 'border-sky-500 bg-sky-50/30 dark:bg-sky-950/20'
                : 'border-sky-300 dark:border-sky-700/80'
            }`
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
        <div className="flex items-center gap-2.5">
          {qrImagePreview && (
            <img
              src={qrImagePreview}
              alt="Imagen QR cargada"
              className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
            />
          )}
          <div className="relative flex-1 flex items-center">
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Arrastra una imagen QR aquí, pégala con Ctrl+V o escribe el enlace..."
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
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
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
            disabled={decoding || inspecting || (!qrInput.trim() && !qrImagePayload?.base64)}
            onClick={() => void inspectAndSyncUrl(qrInput)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors ml-auto"
          >
            {inspecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Sincronizar Registro QR
          </button>
        </div>
      </div>

      <input
        ref={carnetFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleCarnetFileSelected(f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={carnetCameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleCarnetFileSelected(f);
          }
          e.target.value = '';
        }}
      />

      {/* Credencial / Carnet Estudiantil Card attached to QR linking */}
      <div
        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-3.5 ${
          hasExtractedSummary || resolvedCarnetUrl
            ? 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
            : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
        }`}
      >
        {resolvedCarnetUrl ? (
          <img
            src={resolvedCarnetUrl}
            alt="Credencial / Carnet estudiantil UNAH"
            referrerPolicy="no-referrer"
            className="w-16 h-20 object-cover rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 shrink-0"
          />
        ) : (
          <div className="w-16 h-20 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 shrink-0 gap-1">
            <IdCard className="w-6 h-6" />
            <span className="text-[9px] font-semibold uppercase tracking-wide">Carnet</span>
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              {resolvedCarnetUrl || hasExtractedSummary ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <IdCard className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              )}
              Credencial / Carnet Estudiantil UNAH
            </p>
            {resolvedAccountNumber && (
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                Cuenta {resolvedAccountNumber}
              </span>
            )}
          </div>

          <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            {resolvedStudentName ? (
              <p className="truncate">
                Estudiante: <strong className="text-slate-900 dark:text-slate-100">{resolvedStudentName}</strong>
              </p>
            ) : (
              <p>
                Coloca o verifica la foto de tu carnet universitario al vincular tu código QR para mantener tu credencial siempre disponible.
              </p>
            )}
            {(resolvedIdentityNumber || resolvedInstitutionalEmail) && (
              <p className="truncate font-mono text-slate-700 dark:text-slate-300">
                {resolvedIdentityNumber ? `Identidad: ${resolvedIdentityNumber}` : ''}
                {resolvedIdentityNumber && resolvedInstitutionalEmail ? ' · ' : ''}
                {resolvedInstitutionalEmail || ''}
              </p>
            )}
            {(resolvedCareer || resolvedFaculty) && (
              <p className="truncate text-slate-600 dark:text-slate-400">
                {resolvedCareer}
                {resolvedCareer && resolvedFaculty ? ' · ' : ''}
                {resolvedFaculty}
              </p>
            )}
            {lastExtracted && lastExtracted.courseCount > 0 && (
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                {lastExtracted.courseCount} asignaturas en curso actualizadas desde el QR
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={attachingCarnet}
              onClick={() => carnetFileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 rounded-md transition-colors"
            >
              {attachingCarnet ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <ImagePlus className="w-3 h-3 text-sky-600 dark:text-sky-400" />
              )}
              {resolvedCarnetUrl ? 'Cambiar Carnet' : 'Subir Carnet'}
            </button>

            <button
              type="button"
              disabled={attachingCarnet}
              onClick={() => carnetCameraInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 rounded-md transition-colors"
            >
              <Camera className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              Tomar Foto
            </button>

            {qrImagePreview && !resolvedCarnetUrl && (
              <button
                type="button"
                disabled={attachingCarnet}
                onClick={() => void handleUseQrImageAsCarnet()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-60 rounded-md transition-colors"
              >
                <IdCard className="w-3 h-3" />
                Usar imagen del QR
              </button>
            )}

            {manualCarnetUrl && (
              <button
                type="button"
                onClick={() => setManualCarnetUrl(null)}
                title="Restaurar vista anterior"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 rounded-md transition-colors"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {statusMessage && (
        <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2.5 space-y-2">
          <p>{errorMessage}</p>
          {accountConflict && onSwitchAccount && (
            <button
              type="button"
              onClick={() => void onSwitchAccount()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-600 rounded-md transition-colors"
            >
              Cerrar sesión para usar otra cuenta
            </button>
          )}
        </div>
      )}
    </div>
  );
}
