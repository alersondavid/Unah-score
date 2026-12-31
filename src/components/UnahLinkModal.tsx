import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlink2,
  X,
} from 'lucide-react';
import type {
  Art140Areas,
  CourseRecord,
  CourseType,
  DifficultyLevel,
  HistoricalCourseAttempt,
  UserProfile,
} from '../types/academic';
import type { VoaeActivitySummary } from './Art140Card';
import { OfficialPortalLogo, type OfficialPortalId } from './OfficialPortalLogo';
import type {
  InstitutionalLoginResult,
  UnifiedUnahExtractionPayload,
} from './AuthView';
import { LinkingWaitNotice } from './AppLoadingSplash';
import { QrEnrollmentPanel, type QrProfileExtractedInfo } from './QrEnrollmentPanel';

export interface SyncCoursePayload {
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

export interface UnifiedSyncCompletedPayload {
  accountNumber: string;
  identityNumber?: string;
  institutionalEmail?: string;
  studentName?: string;
  approvedCourses: SyncCoursePayload[];
  inProgressCourses: SyncCoursePayload[];
  historicalFailedAttempts?: HistoricalCourseAttempt[];
  detectedCareer?: string;
  detectedFaculty?: string;
  carnetImageUrl?: string;
  qrProfileUrl?: string;
  art140Hours?: Art140Areas | null;
  voaeActivities?: VoaeActivitySummary[];
  voaeLinked?: boolean;
  registroSync?: { status: string; message: string };
  campusSync?: { status: string; message: string };
  voaeSync?: { status: string; message: string };
  qrSync?: { status: string; message: string; url?: string };
  syncedAt: string;
}

interface UnahLinkModalProps {
  isOpen: boolean;
  initialTab?: 'qr' | 'credentials';
  profile: UserProfile | null;
  courses: CourseRecord[];
  accountEmailLabel?: string;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onClose: () => void;
  onSyncCompleted: (payload: UnifiedSyncCompletedPayload) => Promise<void>;
  onUnlinked: () => Promise<void>;
  onSaveQrProfileUrl?: (url: string) => Promise<void>;
  onSyncQrCourses?: (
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
  onQrProfileDataDetected?: (info: QrProfileExtractedInfo) => Promise<void>;
  onSwitchAccount?: () => Promise<void> | void;
  onInstitutionalSwitch?: (result: InstitutionalLoginResult) => void;
}

interface LinkStatusResponse {
  linked: boolean;
  hasAccountNumber?: boolean;
  hasRegistroPassword?: boolean;
  hasCampusPassword?: boolean;
  unahUserMasked?: string;
  campusUser?: string;
  campusUserMasked?: string;
  accountNumber?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  qrProfileUrl?: string;
  linkedAt?: string;
  lastSyncAt?: string;
}

interface SyncApiResponse {
  ok: boolean;
  linked: boolean;
  unahUserMasked?: string;
  accountNumber: string;
  identityNumber?: string;
  institutionalEmail?: string;
  studentName?: string;
  syncedAt: string;
  registroSync?: { status: string; message: string };
  campusSync?: { status: string; message: string };
  voaeSync?: { status: string; message: string };
  qrSync?: { status: string; message: string; url?: string };
  approvedCourses: SyncCoursePayload[];
  inProgressCourses: SyncCoursePayload[];
  historicalFailedAttempts?: HistoricalCourseAttempt[];
  detectedCareer?: string;
  detectedFaculty?: string;
  carnetImageUrl?: string;
  qrProfileUrl?: string;
  art140Hours?: Art140Areas | null;
  voaeLinked?: boolean;
  voaeActivities?: VoaeActivitySummary[];
  error?: string;
}

export function UnahLinkModal({
  isOpen,
  initialTab = 'credentials',
  profile,
  courses,
  accountEmailLabel,
  getAuthHeaders,
  onClose,
  onSyncCompleted,
  onUnlinked,
  onSaveQrProfileUrl,
  onSyncQrCourses,
  onQrProfileDataDetected,
  onSwitchAccount,
  onInstitutionalSwitch,
}: UnahLinkModalProps) {
  const [activeAccessTab, setActiveAccessTab] = useState<'qr' | 'credentials'>(initialTab);
  const [accountNumber, setAccountNumber] = useState(() => {
    const d = (profile?.studentAccountNumber || '').replace(/\D/g, '').trim();
    return d.length >= 8 ? d : '';
  });
  const [registroPassword, setRegistroPassword] = useState('');
  const [unahUser, setUnahUser] = useState(profile?.institutionalEmail || '');
  const [separateCampusPass, setSeparateCampusPass] = useState(false);
  const [campusPassword, setCampusPassword] = useState('');
  const [voaePassword, setVoaePassword] = useState('');
  const [showRegistroPass, setShowRegistroPass] = useState(false);
  const [showCampusPass, setShowCampusPass] = useState(false);
  const [editingCredentials, setEditingCredentials] = useState(false);
  const [linkStatus, setLinkStatus] = useState<LinkStatusResponse | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountConflict, setAccountConflict] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncApiResponse | null>(null);

  const resolveHeaders = async (): Promise<Record<string, string>> => {
    if (getAuthHeaders) {
      return getAuthHeaders();
    }
    return {};
  };

  useEffect(() => {
    setActiveAccessTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSyncResult(null);
    const needsRegistroVerification = !profile?.registroLinked;
    setEditingCredentials(needsRegistroVerification);
    const validProfileAcct = (profile?.studentAccountNumber || '').replace(/\D/g, '').trim();
    if (validProfileAcct.length >= 8 && !accountNumber) {
      setAccountNumber(validProfileAcct);
    }
    if (profile?.institutionalEmail && !unahUser) {
      setUnahUser(profile.institutionalEmail);
    }

    const loadStatus = async () => {
      setCheckingStatus(true);
      try {
        const headers = await resolveHeaders();
        const resp = await fetch('/api/unah/link-status', {
          headers,
          credentials: 'same-origin',
        });
        if (resp.ok) {
          const data = (await resp.json()) as LinkStatusResponse;
          setLinkStatus(data);
          const validDataAcct = (data.accountNumber || '').replace(/\D/g, '').trim();
          if (validDataAcct.length >= 8) {
            setAccountNumber((prev) => (prev.replace(/\D/g, '').length >= 8 ? prev : validDataAcct));
          }
          if (data.campusUser || data.institutionalEmail) {
            setUnahUser((prev) => prev || data.campusUser || data.institutionalEmail || '');
          }
          if (data.campusUser && validDataAcct.length >= 8 && data.campusUser !== validDataAcct) {
            setSeparateCampusPass(true);
          }
          if (!data.linked || !data.hasAccountNumber || !profile?.registroLinked) {
            setEditingCredentials(true);
          }
        }
      } catch {
        // Ignore transient status fetch failure
      } finally {
        setCheckingStatus(false);
      }
    };

    void loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const statusAcctDigits = (linkStatus?.accountNumber || '').replace(/\D/g, '').trim();
  const profileAcctDigits = (profile?.studentAccountNumber || '').replace(/\D/g, '').trim();
  const savedValidAccount =
    statusAcctDigits.length >= 8
      ? statusAcctDigits
      : profileAcctDigits.length >= 8
        ? profileAcctDigits
        : '';
  const hasSavedAccount = Boolean(savedValidAccount);
  const isRegistroVerified = Boolean(
    profile?.registroLinked || syncResult?.registroSync?.status === 'synced'
  );
  const isLinked = Boolean((linkStatus?.linked ?? profile?.unahLinked) && hasSavedAccount);
  const showCredentialsForm = !isLinked || editingCredentials;
  const displayEmail = accountEmailLabel || profile?.institutionalEmail || '';

  const handleLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setAccountConflict(false);

    const headers = await resolveHeaders();

    const cleanAcct = accountNumber.replace(/\D/g, '').trim();
    const cleanCampusUser = unahUser.trim();
    const campusDigits = cleanCampusUser.replace(/\D/g, '').trim();
    const effectiveRegAcct = cleanAcct || (/^\d{8,15}$/.test(campusDigits) ? campusDigits : '');

    if (!/^\d{8,15}$/.test(effectiveRegAcct)) {
      setError('Ingresa un número de cuenta UNAH válido (11 dígitos, ej. 20211001234).');
      return;
    }

    const rawBoundAcct = (profile?.studentAccountNumber || '').replace(/\D/g, '').trim();
    const boundAcct = rawBoundAcct.length >= 8 ? rawBoundAcct : '';
    const hasVerifiedBinding = Boolean(
      boundAcct &&
        (profile?.registroLinked || profile?.campusLinked || (linkStatus?.linked && linkStatus?.hasAccountNumber))
    );
    if (hasVerifiedBinding && boundAcct !== effectiveRegAcct) {
      setAccountConflict(true);
      setError(
        `Esta sesión pertenece a la cuenta universitaria ${boundAcct}. Para evitar cruzar datos personales, puedes abrir la cuenta ${effectiveRegAcct} en su propio perfil independiente.`
      );
      return;
    }

    const hasSavedPasswords = Boolean(linkStatus?.hasRegistroPassword || linkStatus?.hasCampusPassword);
    const hasTypedAnyPassword =
      registroPassword.length >= 4 || campusPassword.length >= 4 || voaePassword.length >= 4;
    if (!hasSavedPasswords && !hasTypedAnyPassword) {
      setError('Ingresa tu contraseña UNAH para Registro y/o Campus Virtual.');
      return;
    }

    setSubmitting(true);
    try {
      const effectiveCampusUserToSend = separateCampusPass
        ? cleanCampusUser || effectiveRegAcct
        : cleanCampusUser || effectiveRegAcct;
      const effectiveCampusPassToSend = separateCampusPass
        ? campusPassword.length >= 4
          ? campusPassword
          : registroPassword
        : registroPassword;

      const resp = await fetch('/api/unah/link', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          unahUser: effectiveCampusUserToSend,
          unahPassword: effectiveCampusPassToSend || registroPassword,
          ...(registroPassword.length >= 4 ? { registroPassword } : {}),
          campusUser: effectiveCampusUserToSend,
          ...(effectiveCampusPassToSend.length >= 4
            ? { campusPassword: effectiveCampusPassToSend }
            : {}),
          ...(separateCampusPass && voaePassword.length >= 4 ? { voaePassword } : {}),
          accountNumber: effectiveRegAcct,
          qrProfileUrl: profile?.qrProfileUrl || '',
          existingCourses: courses.map((c) => ({ code: c.code, name: c.name })),
        }),
      });
      const data = (await resp.json()) as SyncApiResponse & {
        requiresAccountSwitch?: boolean;
        registroRejectedPassword?: boolean;
        campusRejectedPassword?: boolean;
        campusUserMasked?: string;
      };
      if (!resp.ok) {
        if (resp.status === 409 || data.requiresAccountSwitch) {
          setAccountConflict(true);
        }
        if (data.registroRejectedPassword || data.campusRejectedPassword) {
          setSeparateCampusPass(true);
        }
        throw new Error(data.error || 'No se pudo vincular tu cuenta con Registro UNAH.');
      }

      await onSyncCompleted({
        accountNumber: data.accountNumber,
        identityNumber: data.identityNumber,
        institutionalEmail: data.institutionalEmail,
        studentName: data.studentName,
        approvedCourses: data.approvedCourses || [],
        inProgressCourses: data.inProgressCourses || [],
        historicalFailedAttempts: data.historicalFailedAttempts,
        detectedCareer: data.detectedCareer,
        detectedFaculty: data.detectedFaculty,
        carnetImageUrl: data.carnetImageUrl,
        qrProfileUrl: data.qrProfileUrl,
        art140Hours: data.art140Hours ?? null,
        voaeActivities: data.voaeActivities,
        voaeLinked: data.voaeLinked,
        registroSync: data.registroSync,
        campusSync: data.campusSync,
        voaeSync: data.voaeSync,
        qrSync: data.qrSync,
        syncedAt: data.syncedAt,
      });

      setSyncResult(data);
      setLinkStatus({
        linked: true,
        hasAccountNumber: true,
        hasRegistroPassword: true,
        hasCampusPassword: true,
        unahUserMasked: data.unahUserMasked,
        campusUser: effectiveCampusUserToSend,
        campusUserMasked: data.campusUserMasked || data.unahUserMasked,
        accountNumber: data.accountNumber,
        identityNumber: data.identityNumber,
        institutionalEmail: data.institutionalEmail,
        qrProfileUrl: data.qrProfileUrl,
        lastSyncAt: data.syncedAt,
      });
      setEditingCredentials(false);
      setRegistroPassword('');
      setCampusPassword('');
      setVoaePassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al vincular cuenta UNAH.';
      if (
        msg.toLowerCase().includes('otra cuenta interna') ||
        msg.toLowerCase().includes('propia sesión')
      ) {
        setAccountConflict(true);
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const headers = await resolveHeaders();
      const resp = await fetch('/api/unah/sync-all', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          qrProfileUrl: profile?.qrProfileUrl || linkStatus?.qrProfileUrl || '',
          existingCourses: courses.map((c) => ({ code: c.code, name: c.name })),
        }),
      });
      const data = (await resp.json()) as SyncApiResponse;
      if (!resp.ok) {
        if ((data as { requiresLink?: boolean }).requiresLink) {
          setLinkStatus({ linked: false });
          setEditingCredentials(true);
        }
        throw new Error(data.error || 'No se pudo sincronizar con UNAH.');
      }

      setSyncResult(data);
      await onSyncCompleted({
        accountNumber: data.accountNumber,
        identityNumber: data.identityNumber,
        institutionalEmail: data.institutionalEmail,
        studentName: data.studentName,
        approvedCourses: data.approvedCourses || [],
        inProgressCourses: data.inProgressCourses || [],
        historicalFailedAttempts: data.historicalFailedAttempts,
        detectedCareer: data.detectedCareer,
        detectedFaculty: data.detectedFaculty,
        carnetImageUrl: data.carnetImageUrl,
        qrProfileUrl: data.qrProfileUrl,
        art140Hours: data.art140Hours ?? null,
        voaeActivities: data.voaeActivities,
        voaeLinked: data.voaeLinked,
        registroSync: data.registroSync,
        campusSync: data.campusSync,
        voaeSync: data.voaeSync,
        qrSync: data.qrSync,
        syncedAt: data.syncedAt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al sincronizar notas.');
    } finally {
      setSyncing(false);
    }
  };

  const handleUnlink = async () => {
    setUnlinking(true);
    setError(null);
    try {
      const headers = await resolveHeaders();
      const resp = await fetch('/api/unah/unlink', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers,
      });
      if (!resp.ok) {
        throw new Error('No se pudo desvincular la cuenta UNAH.');
      }
      setLinkStatus({ linked: false });
      setSyncResult(null);
      setEditingCredentials(true);
      await onUnlinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al desvincular.');
    } finally {
      setUnlinking(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unah-link-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <div>
              <h2 id="unah-link-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                Sincronización UNAH · Registro, Campus, Art. 140 y QR
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Extrae y concentra automáticamente tu historial de Registro, Art. 140 VOAE y Campus Virtual
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveAccessTab('credentials')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors ${
                activeAccessTab === 'credentials'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Registro y Credenciales UNAH
            </button>
            <button
              type="button"
              onClick={() => setActiveAccessTab('qr')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors ${
                activeAccessTab === 'qr'
                  ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              Acceso por Código QR
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 flex-1 min-h-0 overflow-y-auto">
          {(displayEmail || profile?.studentAccountNumber) && (
            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0 text-slate-600 dark:text-slate-300 truncate">
                Sesión:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {displayEmail || `Cuenta UNAH ${profile?.studentAccountNumber}`}
                </strong>
                {displayEmail && profile?.studentAccountNumber ? (
                  <span className="ml-2 font-mono text-sky-700 dark:text-sky-400">
                    · UNAH {profile.studentAccountNumber}
                  </span>
                ) : null}
              </div>
              {onSwitchAccount && (
                <button
                  type="button"
                  onClick={() => void onSwitchAccount()}
                  className="font-semibold text-sky-700 dark:text-sky-400 hover:underline shrink-0"
                >
                  Cambiar cuenta
                </button>
              )}
            </div>
          )}

          {activeAccessTab === 'qr' ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex gap-2.5">
                <QrCode className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>
                  Escanea o sube el código QR de tu <strong>Carnet Estudiantil</strong> o <strong>Forma 03</strong> de Registro UNAH para extraer automáticamente tu fotografía de credencial, nombre, número de cuenta, carrera y clases matriculadas, dejándolo listo para actualizaciones automáticas.
                </span>
              </div>

              {onSaveQrProfileUrl && onSyncQrCourses ? (
                <QrEnrollmentPanel
                  compact
                  qrProfileUrl={profile?.qrProfileUrl}
                  boundAccountNumber={profile?.studentAccountNumber}
                  currentCarnetImageUrl={profile?.carnetImageUrl}
                  studentName={profile?.displayName}
                  identityNumber={profile?.identityNumber}
                  institutionalEmail={profile?.institutionalEmail}
                  careerName={profile?.careerName}
                  facultyName={profile?.facultyName}
                  existingCourses={courses}
                  currentPeriodLabel="2026 - III PAC"
                  getAuthHeaders={resolveHeaders}
                  onSaveQrProfileUrl={onSaveQrProfileUrl}
                  onSyncQrCourses={onSyncQrCourses}
                  onCarnetDetected={
                    onQrProfileDataDetected
                      ? async (carnetImageUrl) => {
                          await onQrProfileDataDetected({ carnetImageUrl });
                        }
                      : undefined
                  }
                  onQrProfileDataDetected={onQrProfileDataDetected}
                  onSwitchAccount={onSwitchAccount}
                />
              ) : null}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveAccessTab('credentials')}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                >
                  Ir a Registro y Credenciales UNAH
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
                >
                  Listo
                </button>
              </div>
            </div>
          ) : checkingStatus ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              Verificando vinculación segura...
            </div>
          ) : !showCredentialsForm ? (
            <div className="space-y-4">
              {isRegistroVerified ? (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      <ShieldCheck className="w-4 h-4" />
                      Registro UNAH Verificado y Auto-Sincronizable
                    </span>
                    <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {savedValidAccount ? `Cuenta ${savedValidAccount}` : 'UNAH'}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300/90 leading-relaxed">
                    Registro UNAH, Campus Virtual y Código QR se sincronizan automáticamente.{' '}
                    {profile?.voaeLinked
                      ? 'El portal Artículo 140 (VOAE) también está vinculado.'
                      : 'Si Artículo 140 (VOAE) usa una clave distinta o aún no muestra horas, usa "Editar claves" o el menú Artículo 140.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <OfficialPortalLogo portal="registro" size="sm" />
                    <OfficialPortalLogo portal="campus" size="sm" />
                    <OfficialPortalLogo portal="voae" size="sm" />
                  </div>
                  {(linkStatus?.unahUserMasked || linkStatus?.campusUserMasked) && (
                    <p className="text-[11px] font-mono text-emerald-700/80 dark:text-emerald-400/80">
                      Credenciales cifradas: Registro ({savedValidAccount || linkStatus.unahUserMasked}) · Campus ({linkStatus.campusUserMasked || linkStatus.unahUserMasked})
                    </p>
                  )}
                  {(linkStatus?.institutionalEmail || profile?.institutionalEmail) && (
                    <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 font-mono">
                      {linkStatus?.institutionalEmail || profile?.institutionalEmail || ''}
                    </p>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <ShieldAlert className="w-4 h-4" />
                      Registro UNAH pendiente de verificar contraseña
                    </span>
                    <span className="font-mono text-xs text-amber-700 dark:text-amber-400 tabular-nums">
                      {savedValidAccount ? `Cuenta ${savedValidAccount}` : 'Sin cuenta 11 dígitos'}
                    </span>
                  </div>
                  <p className="text-xs text-amber-800 dark:text-amber-300/90 leading-relaxed">
                    {profile?.lastSyncSummary && profile.lastSyncSummary !== 'Sincronización completada'
                      ? `Estado actual: ${profile.lastSyncSummary}. `
                      : ''}
                    Para extraer tu nombre completo, clases aprobadas y carnet desde Registro UNAH, actualiza tu contraseña oficial de DIPP en «Editar claves».
                  </p>
                </div>
              )}

              {syncResult && (
                <div className="space-y-2 text-xs border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50 dark:bg-slate-800/50">
                  {(
                    [
                      { key: 'registro', label: 'Registro UNAH', portal: 'registro' as OfficialPortalId, item: syncResult.registroSync },
                      { key: 'campus', label: 'Campus Virtual UNAH', portal: 'campus' as OfficialPortalId, item: syncResult.campusSync },
                      { key: 'voae', label: 'Artículo 140 VOAE', portal: 'voae' as OfficialPortalId, item: syncResult.voaeSync },
                      { key: 'qr', label: 'Código QR UNAH', portal: null, item: syncResult.qrSync },
                    ]
                  )
                    .filter((row) => Boolean(row.item))
                    .map((row, idx) => (
                      <div
                        key={row.key}
                        className={`flex items-start gap-2.5 ${
                          idx > 0 ? 'pt-2.5 border-t border-slate-200 dark:border-slate-700' : ''
                        }`}
                      >
                        {row.portal ? (
                          <OfficialPortalLogo portal={row.portal} size="sm" className="mt-0.5" />
                        ) : row.item?.status === 'synced' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                            <span>{row.label}</span>
                            {row.portal &&
                              (row.item?.status === 'synced' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : (
                                <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              ))}
                          </p>
                          <p className="text-slate-600 dark:text-slate-400">{row.item?.message}</p>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {error && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={unlinking || syncing}
                    onClick={handleUnlink}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                  >
                    {unlinking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlink2 className="w-3.5 h-3.5" />}
                    Desvincular
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCredentials(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Editar claves
                  </button>
                </div>

                <button
                  type="button"
                  disabled={syncing || unlinking}
                  onClick={handleManualSync}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Sincronizar Todo Ahora
                </button>
              </div>
              {syncing && (
                <LinkingWaitNotice text="LA VINCULACIÓN PUEDE TARDAR UNOS MINUTOS" />
              )}
            </div>
          ) : (
            <form onSubmit={handleLinkSubmit} className="space-y-4">
              {!isRegistroVerified ? (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 leading-relaxed flex gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {profile?.lastSyncSummary?.toLowerCase().includes('clave incorrecta') ? (
                      <>
                        <strong>Registro UNAH indicó contraseña incorrecta.</strong> Ingresa tu número de cuenta (11 dígitos) y tu contraseña oficial vigente de{' '}
                        <strong>serviciosestudiantiles.unah.edu.hn</strong> para extraer tu nombre completo, carnet y calificaciones automáticamente.
                      </>
                    ) : (
                      <>
                        Completa tu acceso directo con <strong>Registro UNAH</strong> y <strong>Artículo 140 VOAE</strong> usando tu número de cuenta (11 dígitos) y tu contraseña oficial de Registro (DIPP) para extraer automáticamente tu nombre completo, fotografía de carnet, clases aprobadas y horas VOAE. Si tu clave de correo @unah.hn / Campus Virtual es distinta, márcala abajo.
                      </>
                    )}
                  </span>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex gap-2.5">
                  <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  <div className="space-y-2">
                    <span>
                      Conecta <strong>Registro UNAH</strong>, <strong>Campus Virtual</strong> y <strong>Artículo 140 VOAE</strong> usando tu número de cuenta (11 dígitos) y tu contraseña de Registro para extraer automáticamente tu nombre completo, clases aprobadas, en curso y horas realizadas.
                    </span>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <OfficialPortalLogo portal="registro" size="sm" />
                      <OfficialPortalLogo portal="campus" size="sm" />
                      <OfficialPortalLogo portal="voae" size="sm" />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Número de Cuenta UNAH · Registro (11 dígitos)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Ej. 20211001234"
                  required
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contraseña UNAH · Registro y Art. 140
                  {linkStatus?.hasRegistroPassword && (
                    <span className="ml-1.5 font-normal text-emerald-600 dark:text-emerald-400">
                      (guardada · dejar vacío para conservar)
                    </span>
                  )}
                </label>
                <div className="relative">
                  <input
                    type={showRegistroPass ? 'text' : 'password'}
                    value={registroPassword}
                    onChange={(e) => setRegistroPassword(e.target.value)}
                    placeholder={
                      linkStatus?.hasRegistroPassword
                        ? '•••••••• (opcional si no la cambias)'
                        : 'Tu contraseña oficial de Registro UNAH'
                    }
                    required={!linkStatus?.hasRegistroPassword && (!separateCampusPass || campusPassword.length < 4)}
                    className="w-full pl-3 pr-9 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegistroPass((v) => !v)}
                    aria-label={showRegistroPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showRegistroPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 font-medium select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={separateCampusPass}
                  onChange={(e) => setSeparateCampusPass(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
                />
                <span>Ingresar cuenta/usuario o contraseña distinta para Campus Virtual UNAH o Art. 140</span>
              </label>

              {separateCampusPass ? (
                <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Número de Cuenta o Correo @unah.hn · Campus Virtual
                    </label>
                    <input
                      type="text"
                      value={unahUser}
                      onChange={(e) => setUnahUser(e.target.value)}
                      placeholder="Ej. 20211001234 o nombre.apellido@unah.hn"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Contraseña Campus Virtual
                      </label>
                      <div className="relative">
                        <input
                          type={showCampusPass ? 'text' : 'password'}
                          value={campusPassword}
                          onChange={(e) => setCampusPassword(e.target.value)}
                          placeholder={linkStatus?.hasCampusPassword ? 'Dejar vacío si no cambia' : 'Solo si es distinta'}
                          className="w-full pl-3 pr-8 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCampusPass((v) => !v)}
                          aria-label={showCampusPass ? 'Ocultar clave Campus' : 'Mostrar clave Campus'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          {showCampusPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Contraseña Artículo 140 (opcional)
                      </label>
                      <input
                        type="password"
                        value={voaePassword}
                        onChange={(e) => setVoaePassword(e.target.value)}
                        placeholder="Solo si es distinta"
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Usuario o Correo @unah.hn para Campus Virtual <span className="font-normal text-slate-400">(opcional · por defecto usa tu número de cuenta)</span>
                  </label>
                  <input
                    type="text"
                    value={unahUser}
                    onChange={(e) => setUnahUser(e.target.value)}
                    placeholder="Opcional: nombre.apellido@unah.hn"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                  />
                </div>
              )}

              {error && (
                <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2.5 space-y-2">
                  <p>{error}</p>
                  {accountConflict && (onInstitutionalSwitch || onSwitchAccount) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {onInstitutionalSwitch &&
                        /^\d{8,15}$/.test(accountNumber.replace(/\D/g, '').trim()) &&
                        (registroPassword.length >= 4 || campusPassword.length >= 4) && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={async () => {
                              setError(null);
                              setSubmitting(true);
                              try {
                                const cleanAcct = accountNumber.replace(/\D/g, '').trim();
                                const cleanPass = registroPassword || campusPassword;
                                const prevEmail = (profile?.institutionalEmail || '').trim().toLowerCase();
                                const typedCampusUser = unahUser.trim();
                                const safeCampusUser =
                                  typedCampusUser && typedCampusUser.toLowerCase() !== prevEmail
                                    ? typedCampusUser
                                    : cleanAcct;
                                const resp = await fetch('/api/unah/institutional-login', {
                                  method: 'POST',
                                  credentials: 'same-origin',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    institutionalEmail: cleanAcct,
                                    password: cleanPass,
                                    registroPassword: registroPassword || cleanPass,
                                    campusUser: safeCampusUser,
                                    campusPassword: campusPassword || cleanPass,
                                    ...(separateCampusPass && voaePassword.length >= 4
                                      ? { voaePassword }
                                      : {}),
                                    accountNumber: cleanAcct,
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
                                    data.error ||
                                      'No se pudo verificar la cuenta UNAH ingresada.'
                                  );
                                }
                                onClose();
                                onInstitutionalSwitch({
                                  instId: data.instId,
                                  institutionalToken: data.institutionalToken,
                                  email: data.institutionalEmail || '',
                                  accountNumber: data.accountNumber || cleanAcct,
                                  identityNumber: data.identityNumber || '',
                                  extraction: data,
                                });
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'No se pudo abrir la otra cuenta UNAH.'
                                );
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-sky-700 hover:bg-sky-600 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
                          >
                            {submitting ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Link2 className="w-3 h-3" />
                            )}
                            Abrir en su propio perfil
                          </button>
                        )}
                      {onSwitchAccount && (
                        <button
                          type="button"
                          onClick={() => void onSwitchAccount()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-600 rounded-md transition-colors cursor-pointer"
                        >
                          Cambiar a la otra cuenta
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div>
                  {isLinked && (
                    <button
                      type="button"
                      onClick={() => setEditingCredentials(false)}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      Volver al resumen
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                    {isLinked ? 'Actualizar y Sincronizar' : 'Vincular Portales y Sincronizar'}
                  </button>
                </div>
              </div>
              {submitting && (
                <LinkingWaitNotice text="LA VINCULACIÓN PUEDE TARDAR UNOS MINUTOS" />
              )}
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
