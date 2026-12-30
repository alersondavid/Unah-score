import { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, FileDown, Info, Link2, Loader2, RefreshCw } from 'lucide-react';
import {
  Art140Card,
  type SyncVoaeInput,
  type SyncVoaeResponse,
  type VoaeActivitySummary,
} from '../components/Art140Card';
import { useInViewScroll, useScrollAnimatedNumber } from '../hooks/useInViewScroll';
import { EMPTY_ART140_HOURS, type Art140Areas, type UserProfile } from '../types/academic';
import { exportArt140HistoryPdf } from '../utils/art140Pdf';
import { filterCompletedVoaeActivities } from '../utils/voaeFilter';

interface Art140ViewProps {
  profile: UserProfile | null;
  fallbackDisplayName?: string;
  voaeActivities?: VoaeActivitySummary[];
  onSaveArt140: (
    hours: Art140Areas,
    options?: { voaeLinked?: boolean; art140LastSyncAt?: string }
  ) => Promise<void>;
  onSyncVoae: (input?: SyncVoaeInput) => Promise<SyncVoaeResponse>;
  onOpenUnahLink: () => void;
}

const TARGET_TOTAL_HOURS = 60;

export function Art140View({
  profile,
  fallbackDisplayName,
  voaeActivities,
  onSaveArt140,
  onSyncVoae,
  onOpenUnahLink,
}: Art140ViewProps) {
  const autoSyncedRef = useRef(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [autoSyncFeedback, setAutoSyncFeedback] = useState<{
    ok: boolean;
    text: string;
    openPortalForm?: boolean;
  } | null>(null);

  const hours = profile?.art140Hours ?? EMPTY_ART140_HOURS;
  const totalHours = hours.cientifico + hours.cultural + hours.deportivo + hours.social;
  const remainingHours = Math.max(0, TARGET_TOTAL_HOURS - totalHours);
  const progressPct = Math.min(100, (totalHours / TARGET_TOTAL_HOURS) * 100);
  const areasCompleted = [
    hours.cientifico,
    hours.cultural,
    hours.deportivo,
    hours.social,
  ].filter((v) => v > 0).length;

  const {
    ref: metricsRef,
    inView: metricsInView,
    prefersReducedMotion,
  } = useInViewScroll<HTMLElement>({ threshold: 0.2, replayOnReenter: true });

  const animatedTotalHours = Math.round(
    useScrollAnimatedNumber(totalHours, metricsInView, 820, prefersReducedMotion)
  );
  const animatedProgressPct = Math.round(
    useScrollAnimatedNumber(progressPct, metricsInView, 850, prefersReducedMotion)
  );
  const animatedAreasCompleted = Math.round(
    useScrollAnimatedNumber(areasCompleted, metricsInView, 750, prefersReducedMotion)
  );

  const completedVoaeActivities = filterCompletedVoaeActivities(voaeActivities);

  const handleDownloadHistoryPdf = async () => {
    setExportingPdf(true);
    try {
      let rawActivitiesForPdf: VoaeActivitySummary[] = Array.isArray(voaeActivities)
        ? voaeActivities
        : [];
      if (rawActivitiesForPdf.length === 0) {
        try {
          const raw = localStorage.getItem(`unah-voae-activities-${profile?.uid || 'anon'}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              rawActivitiesForPdf = parsed as VoaeActivitySummary[];
            }
          }
        } catch {
          // Ignore storage error
        }
      }
      await exportArt140HistoryPdf({
        profile,
        fallbackDisplayName,
        hours,
        activities: rawActivitiesForPdf,
      });
    } catch (err) {
      setAutoSyncFeedback({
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

  useEffect(() => {
    if (autoSyncedRef.current) return;
    if (!profile?.unahLinked && !profile?.voaeLinked) return;
    if (profile?.voaeLinked && profile?.art140LastSyncAt && totalHours > 0) return;

    autoSyncedRef.current = true;
    void onSyncVoae()
      .then((res) => {
        if (!res.voaeLinked || res.requiresVoaeCredentials) {
          setAutoSyncFeedback({
            ok: false,
            text: res.message,
            openPortalForm: true,
          });
        }
      })
      .catch((err) => {
        setAutoSyncFeedback({
          ok: false,
          text:
            err instanceof Error
              ? err.message
              : 'Ingresa tu número de cuenta y contraseña de Registro DIPP para vincular Artículo 140.',
          openPortalForm: true,
        });
      });
  }, [profile?.unahLinked, profile?.voaeLinked, profile?.art140LastSyncAt, totalHours, onSyncVoae]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center shrink-0">
            <Award className="w-6 h-6 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Horas Artículo 140 · VOAE UNAH
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Control independiente y vinculación automática desde tu perfil de{' '}
              <span className="font-mono">Registro UNAH</span> y{' '}
              <span className="font-mono">articulo140-voae.unah.edu.hn</span> para el requisito institucional de graduación.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleDownloadHistoryPdf()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            Descargar Historial PDF
          </button>

          <button
            type="button"
            onClick={onOpenUnahLink}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {profile?.voaeLinked || profile?.unahLinked ? (
              <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Link2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            )}
            {profile?.voaeLinked || profile?.unahLinked
              ? 'Gestionar Vinculación UNAH'
              : 'Vincular Cuenta UNAH'}
          </button>
        </div>
      </section>

      {/* Summary Metrics */}
      <section ref={metricsRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Horas Acumuladas</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {animatedTotalHours}
            <span className="text-base font-normal text-slate-400 dark:text-slate-500">
              {' '}
              / {TARGET_TOTAL_HOURS}h
            </span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {remainingHours === 0
              ? 'Meta institucional completada'
              : `Faltan ${remainingHours} horas para graduación`}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avance Global</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {animatedProgressPct}%
          </p>
          <div className="mt-2.5 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-800 ease-out ${
                totalHours >= TARGET_TOTAL_HOURS ? 'bg-emerald-500' : 'bg-sky-600'
              }`}
              style={{ width: `${metricsInView || prefersReducedMotion ? progressPct : 0}%` }}
            />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Áreas Participadas</p>
          <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {animatedAreasCompleted}
            <span className="text-base font-normal text-slate-400 dark:text-slate-500"> / 4</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Científica, Cultural, Deportiva y Social
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Estado de Vinculación
          </p>
          <p className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            {profile?.voaeLinked ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Portal VOAE Vinculado</span>
              </>
            ) : (
              <span>Pendiente de vincular</span>
            )}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedVoaeActivities.length > 0
              ? `${completedVoaeActivities.length} actividades realizadas`
              : 'Sincronización automática con cuenta UNAH'}
          </p>
        </div>
      </section>

      {/* Main Art 140 Card with Portal Sync, Area Controls & Activities */}
      <Art140Card
        profile={profile}
        fallbackDisplayName={fallbackDisplayName}
        voaeActivities={completedVoaeActivities}
        autoSyncFeedback={autoSyncFeedback}
        onSaveArt140={onSaveArt140}
        onSyncVoae={onSyncVoae}
        onOpenUnahLink={onOpenUnahLink}
      />

      {/* Normative Guidance */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-start gap-3">
        <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 leading-relaxed">
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            Acerca del Artículo 140 (Normas Académicas UNAH)
          </p>
          <p>
            Todo estudiante de pregrado debe acumular un mínimo de <strong>60 horas</strong> distribuidas en ámbitos científico/académico, cultural/artístico, deportivo y social/voluntariado. Al vincular tu cuenta UNAH, este módulo consulta automáticamente tus horas y actividades desde VOAE y las guarda en tu perfil interno.
          </p>
        </div>
      </section>
    </div>
  );
}
