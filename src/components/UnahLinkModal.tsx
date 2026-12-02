import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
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
import { auth } from '../firebase';
import type { Art140Areas, CourseRecord, CourseType, DifficultyLevel, UserProfile } from '../types/academic';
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
}

interface UnahLinkModalProps {
  isOpen: boolean;
  initialTab?: 'qr' | 'credentials';
  profile: UserProfile | null;
  courses: CourseRecord[];
  onClose: () => void;
  onSyncCompleted: (payload: {
    accountNumber: string;
    approvedCourses: SyncCoursePayload[];
    inProgressCourses: SyncCoursePayload[];
    detectedCareer?: string;
    carnetImageUrl?: string;
    art140Hours?: Art140Areas | null;
    syncedAt: string;
  }) => Promise<void>;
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
  onSwitchFirestoreAccount?: () => Promise<void> | void;
}

interface LinkStatusResponse {
  linked: boolean;
  unahUserMasked?: string;
  accountNumber?: string;
  linkedAt?: string;
  lastSyncAt?: string;
}

interface SyncApiResponse {
  ok: boolean;
  linked: boolean;
  unahUserMasked?: string;
  accountNumber: string;
  syncedAt: string;
  registroSync?: { status: string; message: string };
  campusSync?: { status: string; message: string };
  approvedCourses: SyncCoursePayload[];
  inProgressCourses: SyncCoursePayload[];
  detectedCareer?: string;
  carnetImageUrl?: string;
  art140Hours?: Art140Areas | null;
  error?: string;
}

export function UnahLinkModal({
  isOpen,
  initialTab = 'qr',
  profile,
  courses,
  onClose,
  onSyncCompleted,
  onUnlinked,
  onSaveQrProfileUrl,
  onSyncQrCourses,
  onQrProfileDataDetected,
  onSwitchFirestoreAccount,
}: UnahLinkModalProps) {
  const [activeAccessTab, setActiveAccessTab] = useState<'qr' | 'credentials'>(initialTab);
  const [unahUser, setUnahUser] = useState('');
  const [accountNumber, setAccountNumber] = useState(profile?.studentAccountNumber || '');
  const [unahPassword, setUnahPassword] = useState('');
  const [linkStatus, setLinkStatus] = useState<LinkStatusResponse | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountConflict, setAccountConflict] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncApiResponse | null>(null);

  useEffect(() => {
    setActiveAccessTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSyncResult(null);

    const loadStatus = async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      setCheckingStatus(true);
      try {
        const token = await currentUser.getIdToken();
        const resp = await fetch('/api/unah/link-status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.ok) {
          const data = (await resp.json()) as LinkStatusResponse;
          setLinkStatus(data);
        }
      } catch {
        // Ignore transient status fetch failure
      } finally {
        setCheckingStatus(false);
      }
    };

    void loadStatus();
  }, [isOpen]);

  if (!isOpen) return null;

  const isLinked = Boolean(linkStatus?.linked ?? profile?.unahLinked);

  const handleLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setAccountConflict(false);
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setError('Debes iniciar sesión primero.');
      return;
    }

    const cleanAcct = accountNumber.replace(/\D/g, '').trim();
    if (!/^\d{8,15}$/.test(cleanAcct)) {
      setError('Ingresa un número de cuenta UNAH válido (entre 8 y 15 dígitos).');
      return;
    }

    const boundAcct = (profile?.studentAccountNumber || '').replace(/\D/g, '').trim();
    if (boundAcct && boundAcct !== cleanAcct) {
      setAccountConflict(true);
      setError(
        `Esta cuenta de Firestore (${currentUser.email || 'actual'}) ya está asignada a la cuenta universitaria ${boundAcct}. Cada cuenta universitaria debe crear su propia cuenta de Firestore con correo electrónico o Gmail.`
      );
      return;
    }

    if (unahUser.trim().length < 3 || unahPassword.length < 4) {
      setError('Ingresa tu usuario institucional y tu contraseña de Campus/Registro UNAH.');
      return;
    }

    setSubmitting(true);
    try {
      const token = await currentUser.getIdToken();
      const resp = await fetch('/api/unah/link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          unahUser: unahUser.trim(),
          unahPassword,
          accountNumber: cleanAcct,
          existingCourses: courses.map((c) => ({ code: c.code, name: c.name })),
        }),
      });
      const data = (await resp.json()) as SyncApiResponse & {
        requiresSeparateFirestoreAccount?: boolean;
      };
      if (!resp.ok) {
        if (resp.status === 409 || data.requiresSeparateFirestoreAccount) {
          setAccountConflict(true);
        }
        throw new Error(data.error || 'No se pudo vincular tu cuenta UNAH.');
      }

      await onSyncCompleted({
        accountNumber: data.accountNumber,
        approvedCourses: data.approvedCourses || [],
        inProgressCourses: data.inProgressCourses || [],
        detectedCareer: data.detectedCareer,
        carnetImageUrl: data.carnetImageUrl,
        art140Hours: data.art140Hours ?? null,
        syncedAt: data.syncedAt,
      });

      setSyncResult(data);
      setLinkStatus({
        linked: true,
        unahUserMasked: data.unahUserMasked,
        accountNumber: data.accountNumber,
        lastSyncAt: data.syncedAt,
      });
      setUnahPassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al vincular cuenta UNAH.';
      if (msg.toLowerCase().includes('otra cuenta de firestore') || msg.toLowerCase().includes('propia cuenta de firestore')) {
        setAccountConflict(true);
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSync = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    setSyncing(true);
    setError(null);
    try {
      const token = await currentUser.getIdToken();
      const resp = await fetch('/api/unah/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          existingCourses: courses.map((c) => ({ code: c.code, name: c.name })),
        }),
      });
      const data = (await resp.json()) as SyncApiResponse;
      if (!resp.ok) {
        if ((data as { requiresLink?: boolean }).requiresLink) {
          setLinkStatus({ linked: false });
        }
        throw new Error(data.error || 'No se pudo sincronizar con UNAH.');
      }

      setSyncResult(data);
      await onSyncCompleted({
        accountNumber: data.accountNumber,
        approvedCourses: data.approvedCourses || [],
        inProgressCourses: data.inProgressCourses || [],
        detectedCareer: data.detectedCareer,
        carnetImageUrl: data.carnetImageUrl,
        art140Hours: data.art140Hours ?? null,
        syncedAt: data.syncedAt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al sincronizar notas.');
    } finally {
      setSyncing(false);
    }
  };

  const handleUnlink = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    setUnlinking(true);
    setError(null);
    try {
      const token = await currentUser.getIdToken();
      const resp = await fetch('/api/unah/unlink', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        throw new Error('No se pudo desvincular la cuenta UNAH.');
      }
      setLinkStatus({ linked: false });
      setSyncResult(null);
      await onUnlinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al desvincular.');
    } finally {
      setUnlinking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unah-link-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <div>
              <h2 id="unah-link-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                Acceso a Registro UNAH y Campus Virtual
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Código QR (Credencial, Cuenta, Carrera, Forma 03) o Vinculación de Cuenta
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
              Usuario y Contraseña UNAH
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
          {auth.currentUser?.email && (
            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0 text-slate-600 dark:text-slate-300 truncate">
                Cuenta Firestore: <strong className="text-slate-900 dark:text-slate-100">{auth.currentUser.email}</strong>
                {profile?.studentAccountNumber ? (
                  <span className="ml-2 font-mono text-sky-700 dark:text-sky-400">
                    · UNAH {profile.studentAccountNumber}
                  </span>
                ) : null}
              </div>
              {onSwitchFirestoreAccount && (
                <button
                  type="button"
                  onClick={() => void onSwitchFirestoreAccount()}
                  className="font-semibold text-sky-700 dark:text-sky-400 hover:underline shrink-0"
                >
                  Cambiar / crear otra cuenta
                </button>
              )}
            </div>
          )}

          {activeAccessTab === 'qr' ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex gap-2.5">
                <QrCode className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>
                  Escanea o sube el código QR de tu <strong>Carnet Estudiantil</strong> o <strong>Forma 03</strong> de Registro UNAH para completar automáticamente tu fotografía de credencial, nombre, número de cuenta, carrera y clases matriculadas en esta cuenta Firestore.
                </span>
              </div>

              {onSaveQrProfileUrl && onSyncQrCourses ? (
                <QrEnrollmentPanel
                  compact
                  qrProfileUrl={profile?.qrProfileUrl}
                  boundAccountNumber={profile?.studentAccountNumber}
                  existingCourses={courses}
                  currentPeriodLabel="2026 - III PAC"
                  onSaveQrProfileUrl={onSaveQrProfileUrl}
                  onSyncQrCourses={onSyncQrCourses}
                  onQrProfileDataDetected={onQrProfileDataDetected}
                  onSwitchFirestoreAccount={onSwitchFirestoreAccount}
                />
              ) : null}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveAccessTab('credentials')}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                >
                  ¿Tu QR pide inicio de sesión? Vincular Usuario y Contraseña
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
          ) : isLinked ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <ShieldCheck className="w-4 h-4" />
                    Cuenta UNAH Vinculada Permanentemente
                  </span>
                  <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
                    Cuenta {linkStatus?.accountNumber || profile?.studentAccountNumber || 'UNAH'}
                  </span>
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/90 leading-relaxed">
                  No necesitas volver a ingresar usuario, contraseña ni número de cuenta. Cada sincronización consulta automáticamente tus notas aprobadas, carnet universitario y puntajes actuales del Campus Virtual (incluyendo consultas protegidas por QR).
                </p>
                {linkStatus?.unahUserMasked && (
                  <p className="text-[11px] font-mono text-emerald-700/80 dark:text-emerald-400/80">
                    Usuario guardado cifrado: {linkStatus.unahUserMasked}
                  </p>
                )}
              </div>

              {syncResult && (
                <div className="space-y-2 text-xs border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50 dark:bg-slate-800/50">
                  {syncResult.registroSync && (
                    <div className="flex items-start gap-2">
                      {syncResult.registroSync.status === 'synced' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">Registro UNAH</p>
                        <p className="text-slate-600 dark:text-slate-400">{syncResult.registroSync.message}</p>
                      </div>
                    </div>
                  )}
                  {syncResult.campusSync && (
                    <div className="flex items-start gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                      {syncResult.campusSync.status === 'synced' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">Campus Virtual UNAH</p>
                        <p className="text-slate-600 dark:text-slate-400">{syncResult.campusSync.message}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {error && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={unlinking || syncing}
                  onClick={handleUnlink}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                >
                  {unlinking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlink2 className="w-3.5 h-3.5" />}
                  Desvincular cuenta
                </button>

                <button
                  type="button"
                  disabled={syncing || unlinking}
                  onClick={handleManualSync}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Sincronizar Notas Ahora
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleLinkSubmit} className="space-y-4">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex gap-2.5">
                <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>
                  Ingresa tus credenciales UNAH <strong>una sola vez</strong>. Se cifran en el servidor para mantener sincronizadas tus notas aprobadas de Registro, tu foto de carnet y tus puntajes del Campus Virtual.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Número de Cuenta UNAH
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
                  Usuario Institucional / Campus Virtual UNAH
                </label>
                <input
                  type="text"
                  value={unahUser}
                  onChange={(e) => setUnahUser(e.target.value)}
                  placeholder="Ej. maria.lopez@unah.hn o tu número de cuenta"
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contraseña oficial UNAH
                </label>
                <input
                  type="password"
                  value={unahPassword}
                  onChange={(e) => setUnahPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                />
              </div>

              {error && (
                <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg px-3 py-2.5 space-y-2">
                  <p>{error}</p>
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

              <div className="flex items-center justify-end gap-2 pt-2">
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
                  Vincular y Sincronizar
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
