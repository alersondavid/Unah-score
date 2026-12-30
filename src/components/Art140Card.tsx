import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  FileDown,
  FlaskConical,
  HeartHandshake,
  KeyRound,
  Link2,
  Loader2,
  Minus,
  Palette,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import { EMPTY_ART140_HOURS, type Art140Areas, type UserProfile } from '../types/academic';
import { useInViewScroll, useScrollAnimatedNumber } from '../hooks/useInViewScroll';
import { exportArt140HistoryPdf } from '../utils/art140Pdf';
import { filterCompletedVoaeActivities } from '../utils/voaeFilter';

export interface VoaeActivitySummary {
  title: string;
  ambit: string;
  hours: number;
  status: string;
  date: string;
}

export type SyncVoaeInput =
  | string
  | {
      rawText?: string;
      accountNumber?: string;
      voaePassword?: string;
    };

export interface SyncVoaeResponse {
  found: boolean;
  voaeLinked: boolean;
  art140Hours: Art140Areas | null;
  activities?: VoaeActivitySummary[];
  requiresVoaeCredentials?: boolean;
  syncedAt?: string;
  message: string;
}

interface Art140CardProps {
  profile: UserProfile | null;
  fallbackDisplayName?: string;
  voaeActivities?: VoaeActivitySummary[];
  autoSyncFeedback?: { ok: boolean; text: string; openPortalForm?: boolean } | null;
  onSaveArt140: (
    hours: Art140Areas,
    options?: { voaeLinked?: boolean; art140LastSyncAt?: string }
  ) => Promise<void>;
  onSyncVoae: (input?: SyncVoaeInput) => Promise<SyncVoaeResponse>;
  onOpenUnahLink: () => void;
}

const ART140_AREAS: Array<{
  key: keyof Art140Areas;
  label: string;
  subtitle: string;
  suggestedTarget: number;
  barClass: string;
  iconBg: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: 'cientifico',
    label: 'Científico / Académico',
    subtitle: 'Congresos, seminarios, tutorías e investigación',
    suggestedTarget: 15,
    barClass: 'bg-sky-500',
    iconBg: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400',
    Icon: FlaskConical,
  },
  {
    key: 'cultural',
    label: 'Cultural / Artístico',
    subtitle: 'Talleres, eventos artísticos y representación cultural',
    suggestedTarget: 15,
    barClass: 'bg-violet-500',
    iconBg: 'bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400',
    Icon: Palette,
  },
  {
    key: 'deportivo',
    label: 'Deportivo',
    subtitle: 'Torneos, disciplinas y ligas universitarias UNAH',
    suggestedTarget: 15,
    barClass: 'bg-amber-500',
    iconBg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
    Icon: Trophy,
  },
  {
    key: 'social',
    label: 'Social / Voluntariado',
    subtitle: 'Vinculación universidad-sociedad y servicio comunitario',
    suggestedTarget: 15,
    barClass: 'bg-emerald-500',
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
    Icon: HeartHandshake,
  },
];

const TARGET_TOTAL_HOURS = 60;

export const Art140Card: React.FC<Art140CardProps> = ({
  profile,
  fallbackDisplayName,
  voaeActivities: externalActivities,
  autoSyncFeedback,
  onSaveArt140,
  onSyncVoae,
}) => {
  const [hours, setHours] = useState<Art140Areas>(
    profile?.art140Hours ?? EMPTY_ART140_HOURS
  );
  const [syncing, setSyncing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingArea, setSavingArea] = useState<keyof Art140Areas | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [portalLinkOpen, setPortalLinkOpen] = useState(() => !profile?.voaeLinked);
  const [voaeAccount, setVoaeAccount] = useState(profile?.studentAccountNumber || '');
  const [voaePassword, setVoaePassword] = useState('');
  const { ref: cardSectionRef, inView: cardInView, prefersReducedMotion } =
    useInViewScroll<HTMLElement>({ threshold: 0.14, replayOnReenter: true });
  const [rawConstanciaText, setRawConstanciaText] = useState('');
  const [activities, setActivities] = useState<VoaeActivitySummary[]>(() => {
    if (externalActivities && externalActivities.length > 0) {
      return filterCompletedVoaeActivities(externalActivities);
    }
    try {
      const storageKey = `unah-voae-activities-${profile?.uid || 'anon'}`;
      const raw = localStorage.getItem(storageKey);
      return raw ? filterCompletedVoaeActivities(JSON.parse(raw) as VoaeActivitySummary[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (profile?.art140Hours) {
      setHours(profile.art140Hours);
    }
  }, [profile?.art140Hours]);

  useEffect(() => {
    if (profile?.voaeLinked) {
      setPortalLinkOpen(false);
    }
  }, [profile?.voaeLinked]);

  useEffect(() => {
    if (!autoSyncFeedback) return;
    setStatusMessage({ ok: autoSyncFeedback.ok, text: autoSyncFeedback.text });
    if (autoSyncFeedback.openPortalForm) {
      setPortalLinkOpen(true);
    }
  }, [autoSyncFeedback]);

  useEffect(() => {
    if (profile?.studentAccountNumber && !voaeAccount) {
      setVoaeAccount(profile.studentAccountNumber);
    }
  }, [profile?.studentAccountNumber, voaeAccount]);

  useEffect(() => {
    if (externalActivities && externalActivities.length > 0) {
      setActivities(filterCompletedVoaeActivities(externalActivities));
      return;
    }
    if (!profile?.uid) return;
    try {
      const storageKey = `unah-voae-activities-${profile.uid}`;
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as VoaeActivitySummary[];
        const completedOnly = filterCompletedVoaeActivities(parsed);
        setActivities(completedOnly);
        if (Array.isArray(parsed) && completedOnly.length !== parsed.length) {
          localStorage.setItem(storageKey, JSON.stringify(completedOnly));
        }
      }
    } catch {
      // Ignore storage error
    }
  }, [profile?.uid, externalActivities]);

  const persistActivitiesCache = (items: VoaeActivitySummary[]) => {
    const completedOnly = filterCompletedVoaeActivities(items);
    setActivities(completedOnly);
    if (!profile?.uid) return;
    try {
      localStorage.setItem(`unah-voae-activities-${profile.uid}`, JSON.stringify(completedOnly));
    } catch {
      // Ignore storage quota error
    }
  };

  const totalHours =
    (hours.cientifico || 0) +
    (hours.cultural || 0) +
    (hours.deportivo || 0) +
    (hours.social || 0);
  const progressPct = Math.min(100, Math.round((totalHours / TARGET_TOTAL_HOURS) * 100));
  const remainingHours = Math.max(0, TARGET_TOTAL_HOURS - totalHours);
  const animatedTotalHours = Math.round(
    useScrollAnimatedNumber(totalHours, cardInView, 820, prefersReducedMotion)
  );
  const animatedProgressPct = Math.round(
    useScrollAnimatedNumber(progressPct, cardInView, 820, prefersReducedMotion)
  );

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    setStatusMessage(null);
    try {
      let rawActivitiesForPdf: VoaeActivitySummary[] = Array.isArray(externalActivities) && externalActivities.length > 0
        ? externalActivities
        : activities;
      try {
        const storageKey = `unah-voae-activities-${profile?.uid || 'anon'}`;
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > rawActivitiesForPdf.length) {
            rawActivitiesForPdf = parsed as VoaeActivitySummary[];
          }
        }
      } catch {
        // Ignore storage error
      }
      await exportArt140HistoryPdf({
        profile,
        fallbackDisplayName,
        hours,
        activities: rawActivitiesForPdf,
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo generar el PDF del historial de Horas VOAE Artículo 140.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const persistHours = async (next: Art140Areas, area?: keyof Art140Areas) => {
    setSavingArea(area ?? 'cientifico');
    setStatusMessage(null);
    try {
      await onSaveArt140(next);
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudieron guardar las horas del Art. 140.',
      });
    } finally {
      setSavingArea(null);
    }
  };

  const handleAdjust = (key: keyof Art140Areas, delta: number) => {
    const nextVal = Math.min(200, Math.max(0, Math.round((hours[key] || 0) + delta)));
    const next: Art140Areas = { ...hours, [key]: nextVal };
    setHours(next);
    void persistHours(next, key);
  };

  const handleDirectInput = (key: keyof Art140Areas, val: string) => {
    const parsed = Math.min(200, Math.max(0, Math.round(Number(val) || 0)));
    const next: Art140Areas = { ...hours, [key]: parsed };
    setHours(next);
  };

  const handleDirectAutoSync = async () => {
    setSyncing(true);
    setStatusMessage(null);
    try {
      const res = await onSyncVoae();
      if (res.art140Hours) {
        setHours(res.art140Hours);
      }
      if (Array.isArray(res.activities)) {
        persistActivitiesCache(res.activities);
      }
      const isOk = Boolean(res.voaeLinked || res.found);
      if (res.requiresVoaeCredentials || !isOk) {
        setPortalLinkOpen(true);
      }
      setStatusMessage({ ok: isOk, text: res.message });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo sincronizar VOAE automáticamente.';
      if (/vincula|articulo140|contrase/i.test(msg)) {
        setPortalLinkOpen(true);
      }
      setStatusMessage({ ok: false, text: msg });
    } finally {
      setSyncing(false);
    }
  };

  const handleConnectVoaePortal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDigits = voaeAccount.replace(/\D+/g, '');
    if (!/^\d{8,15}$/.test(cleanDigits)) {
      setStatusMessage({
        ok: false,
        text: 'Ingresa tu número de cuenta UNAH válido (11 dígitos, ej. 20211001234).',
      });
      return;
    }
    if (voaePassword.length < 4) {
      setStatusMessage({
        ok: false,
        text: 'Ingresa tu contraseña del portal Artículo 140 / Registro DIPP (mínimo 4 caracteres).',
      });
      return;
    }
    setSyncing(true);
    setStatusMessage(null);
    try {
      const res = await onSyncVoae({
        accountNumber: cleanDigits,
        voaePassword,
      });
      if (res.art140Hours) {
        setHours(res.art140Hours);
      }
      if (Array.isArray(res.activities)) {
        persistActivitiesCache(res.activities);
      }
      const linkedOk = Boolean(res.voaeLinked || res.found);
      setStatusMessage({ ok: linkedOk, text: res.message });
      if (linkedOk) {
        setVoaePassword('');
        setPortalLinkOpen(false);
      }
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo conectar con articulo140-voae.unah.edu.hn.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleParseConstancia = async () => {
    if (!rawConstanciaText.trim()) return;
    setSyncing(true);
    setStatusMessage(null);
    try {
      const res = await onSyncVoae({ rawText: rawConstanciaText });
      if (res.art140Hours) {
        setHours(res.art140Hours);
      }
      setStatusMessage({ ok: res.found, text: res.message });
      if (res.found) {
        setPasteOpen(false);
        setRawConstanciaText('');
      }
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo leer el reporte de horas VOAE.',
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section
      ref={cardSectionRef}
      aria-label="Horas Artículo 140 VOAE"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Award className="w-5 h-5 text-amber-500 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Horas Artículo 140 (VOAE) por Áreas
            </h2>
            {profile?.voaeLinked && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                Vinculación directa VOAE activa
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Requisito de graduación UNAH (60 horas en 4 áreas). Se actualiza automáticamente al sincronizar tu cuenta UNAH o al importar tu reporte VOAE.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(profile?.voaeLinked || profile?.unahLinked) && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleDirectAutoSync()}
              className="group inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180" />
              )}
              Actualizar Art. 140 automático
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setPortalLinkOpen((prev) => !prev);
              setPasteOpen(false);
            }}
            className={`group inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              profile?.voaeLinked
                ? 'text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                : 'text-white bg-sky-600 hover:bg-sky-500'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
            {profile?.voaeLinked ? 'Credenciales Art. 140' : 'Vincular Historial Art. 140'}
          </button>

          <button
            type="button"
            onClick={() => {
              setPasteOpen((prev) => !prev);
              setPortalLinkOpen(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Importar Constancia
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-950/70 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            Historial PDF
          </button>
        </div>
      </div>

      {/* Global progress bar */}
      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Progreso total Artículo 140
            </span>
            {totalHours >= TARGET_TOTAL_HOURS && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Meta completada
              </span>
            )}
          </div>
          <div className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-bold">
            {animatedTotalHours} / {TARGET_TOTAL_HOURS} horas ({animatedProgressPct}%)
          </div>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-800 ease-out ${
              totalHours >= TARGET_TOTAL_HOURS ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            style={{ width: `${cardInView || prefersReducedMotion ? progressPct : 0}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {remainingHours > 0
              ? `Te faltan ${remainingHours} horas para completar las 60h obligatorias.`
              : 'Has cumplido con las 60 horas requeridas por el Artículo 140.'}
          </span>
          {profile?.art140LastSyncAt && (
            <span className="font-mono">
              Última actualización VOAE:{' '}
              {new Date(profile.art140LastSyncAt).toLocaleDateString('es-HN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg px-3.5 py-2.5 text-xs border ${
            statusMessage.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {portalLinkOpen && (
        <form
          onSubmit={(e) => void handleConnectVoaePortal(e)}
          className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/50 dark:bg-sky-950/20 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Vincular Horas VOAE Artículo 140 (Perfil Registro UNAH)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Extrae automáticamente las horas VOAE desde tu perfil de{' '}
                <a
                  href="https://serviciosestudiantiles.unah.edu.hn/Estudiantes/LoginEstudiantes.aspx"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-700 dark:text-sky-400 font-semibold hover:underline inline-flex items-center gap-0.5"
                >
                  Registro UNAH
                  <ExternalLink className="w-3 h-3" />
                </a>{' '}
                y{' '}
                <a
                  href="https://articulo140-voae.unah.edu.hn/st/activities"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-700 dark:text-sky-400 font-semibold hover:underline inline-flex items-center gap-0.5"
                >
                  articulo140-voae.unah.edu.hn
                  <ExternalLink className="w-3 h-3" />
                </a>{' '}
                usando tu número de cuenta y contraseña de Registro DIPP.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPortalLinkOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
              aria-label="Cerrar vinculación Artículo 140"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cuenta UNAH
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={voaeAccount}
                onChange={(e) => setVoaeAccount(e.target.value)}
                placeholder="Ej. 20211001234"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contraseña de Artículo 140 / Registro DIPP
              </label>
              <input
                type="password"
                value={voaePassword}
                onChange={(e) => setVoaePassword(e.target.value)}
                placeholder="Contraseña de Registro DIPP o VOAE"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPortalLinkOpen(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              Conectar y Sincronizar Art. 140
            </button>
          </div>
        </form>
      )}

      {pasteOpen && (
        <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/50 dark:bg-sky-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Pega el texto o tabla de tu portal VOAE / Registro UNAH
            </p>
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
              aria-label="Cerrar panel de importación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            rows={4}
            value={rawConstanciaText}
            onChange={(e) => setRawConstanciaText(e.target.value)}
            placeholder="Ejemplo: Área Científica: 18 horas | Área Cultural: 12 horas | Área Deportiva: 10 horas | Área Social: 20 horas"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={syncing || !rawConstanciaText.trim()}
              onClick={() => void handleParseConstancia()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Detectar y Guardar Horas
            </button>
          </div>
        </div>
      )}

      {/* Areas Grid below */}

      {/* 4 Areas Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {ART140_AREAS.map((area, areaIdx) => {
          const val = hours[area.key] || 0;
          const pct = Math.min(100, Math.round((val / area.suggestedTarget) * 100));
          const Icon = area.Icon;
          const isSaving = savingArea === area.key;

          return (
            <div
              key={area.key}
              className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3 bg-white dark:bg-slate-900"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${area.iconBg}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {val} h
                  </span>
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {area.label}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {area.subtitle}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ease-out ${area.barClass}`}
                    style={{
                      width: `${cardInView || prefersReducedMotion ? pct : 0}%`,
                      transitionDelay: prefersReducedMotion ? undefined : `${areaIdx * 90}ms`,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    aria-label={`Restar 1 hora en ${area.label}`}
                    onClick={() => handleAdjust(area.key, -1)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={val}
                    aria-label={`Horas en ${area.label}`}
                    onChange={(e) => handleDirectInput(area.key, e.target.value)}
                    onBlur={() => void persistHours(hours, area.key)}
                    className="w-16 text-center font-mono text-xs font-semibold tabular-nums py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                  />
                  <button
                    type="button"
                    aria-label={`Sumar 1 hora en ${area.label}`}
                    onClick={() => handleAdjust(area.key, 1)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Plus className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {activities.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Actividades Realizadas Artículo 140 ({activities.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Resguardo exclusivo de actividades realizadas y acreditadas (se omiten inscripciones sin realizar).
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleDownloadPdf()}
                className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <FileDown className="w-3 h-3" />
                )}
                Descargar PDF
              </button>
              <a
                href="https://articulo140-voae.unah.edu.hn/st/activities"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
              >
                Ver en Portal VOAE
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {activities.map((act, idx) => (
              <div
                key={`${act.title}-${act.date}-${idx}`}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {act.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {act.ambit} · {act.status}
                    {act.date ? ` · ${act.date.slice(0, 10)}` : ''}
                  </p>
                </div>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100 shrink-0 tabular-nums">
                  {act.hours} h
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
