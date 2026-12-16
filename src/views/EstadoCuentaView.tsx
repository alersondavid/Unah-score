import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileDown,
  Loader2,
  Plus,
  Printer,
  ReceiptText,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { FacultyEmblem } from '../components/FacultyEmblem';
import {
  isCourseInProgress,
  sanitizeDocId,
  type AccountStatementEntry,
  type CourseRecord,
  type EnrollmentMovementType,
  type EnrollmentPaymentStatus,
  type UserProfile,
} from '../types/academic';
import {
  buildConsolidatedLedgerData,
  exportAccountStatementPdf,
  isAllowedPeriodOrRepositionType,
  resolveStatementHeaderIdentity,
} from '../utils/accountStatementPdf';

interface EstadoCuentaViewProps {
  profile: UserProfile | null;
  fallbackDisplayName?: string;
  courses: CourseRecord[];
  entries: AccountStatementEntry[];
  onSaveEntry: (entry: AccountStatementEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onToggleStatus: (entryId: string, nextStatus: EnrollmentPaymentStatus) => void;
  onBackToOverview?: () => void;
}

const MOVEMENT_TYPE_LABELS: Record<EnrollmentMovementType, string> = {
  matricula: 'Período Matriculado',
  laboratorio: 'Laboratorio / Taller',
  reposicion: 'Reposición de Examen',
  reposicion_actividad: 'Reposición de Actividad',
  actividad: 'Actividad Académica / Evento',
  adicion_cancelacion: 'Adición / Cancelación',
  abono: 'Abono / Pago',
  otro: 'Otro Arancel',
};

type CategoryFilter =
  | 'ALL'
  | 'matricula'
  | 'REPOSICIONES'
  | 'reposicion'
  | 'reposicion_actividad';

const BANK_OPTIONS = [
  'Banco Atlántida',
  'Banco Ficohsa',
  'BAC Credomatic',
  'Banpaís',
  'Banco Lafise',
  'Banco de Occidente',
  'Pago en Línea UNAH',
  'Tesorería UNAH',
  'Beca / Exoneración',
];

const FEE_PRESETS: Array<{
  label: string;
  concept: string;
  movementType: EnrollmentMovementType;
  amount: number;
}> = [
  {
    label: 'Matrícula Pregrado (L 270)',
    concept: 'Matrícula ordinaria de pregrado',
    movementType: 'matricula',
    amount: 270,
  },
  {
    label: 'Primer Ingreso (L 410)',
    concept: 'Matrícula de primer ingreso UNAH',
    movementType: 'matricula',
    amount: 410,
  },
  {
    label: 'Reposición de Examen (L 100)',
    concept: 'Reposición de examen parcial / final',
    movementType: 'reposicion',
    amount: 100,
  },
  {
    label: 'Reposición de Actividad (L 100)',
    concept: 'Reposición de actividad / práctica evaluada',
    movementType: 'reposicion_actividad',
    amount: 100,
  },
];

function formatLempiras(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `L ${safe.toLocaleString('es-HN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getCurrentPacLabel(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month <= 4) return `${year} - I PAC`;
  if (month <= 8) return `${year} - II PAC`;
  return `${year} - III PAC`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function csvEscape(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

interface FormDraft {
  id: string | null;
  period: string;
  concept: string;
  movementType: EnrollmentMovementType;
  amount: string;
  status: EnrollmentPaymentStatus;
  receiptNumber: string;
  paymentBank: string;
  date: string;
  notes: string;
  createdAt: string;
}

export function EstadoCuentaView({
  profile,
  fallbackDisplayName,
  courses,
  entries,
  onSaveEntry,
  onDeleteEntry,
  onToggleStatus,
  onBackToOverview,
}: EstadoCuentaViewProps) {
  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EnrollmentPaymentStatus>('ALL');
  const [viewMode, setViewMode] = useState<'movements' | 'consolidated'>('movements');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Only enrolled periods (matrícula) and reposiciones belong in Estado de Cuenta
  const ledgerEntries = useMemo(
    () => entries.filter((e) => isAllowedPeriodOrRepositionType(e.movementType)),
    [entries]
  );

  const inProgressCourses = useMemo(
    () => courses.filter(isCourseInProgress),
    [courses]
  );

  const activePeriodGuess = useMemo(() => {
    const firstPeriod = inProgressCourses.find((c) => c.approvedPeriod?.trim())?.approvedPeriod?.trim();
    if (firstPeriod && !/^en curso$/i.test(firstPeriod)) {
      return firstPeriod;
    }
    return getCurrentPacLabel();
  }, [inProgressCourses]);

  const historicalPeriods = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (!c.approved) continue;
      const p = c.approvedPeriod?.trim();
      if (!p || /^en curso$/i.test(p) || /^equivalencia$/i.test(p)) continue;
      set.add(p);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [courses]);

  const unregisteredHistoricalPeriods = useMemo(() => {
    const registeredPeriods = new Set(
      ledgerEntries
        .filter((e) => e.movementType === 'matricula')
        .map((e) => e.period.trim().toUpperCase())
    );
    return historicalPeriods.filter(
      (period) => !registeredPeriods.has(period.trim().toUpperCase())
    );
  }, [historicalPeriods, ledgerEntries]);

  const inProgressAlreadyLogged = useMemo(() => {
    if (inProgressCourses.length === 0) return false;
    const normActive = activePeriodGuess.trim().toUpperCase();
    return ledgerEntries.some(
      (e) =>
        e.movementType === 'matricula' &&
        e.period.trim().toUpperCase() === normActive
    );
  }, [ledgerEntries, inProgressCourses.length, activePeriodGuess]);

  const [draft, setDraft] = useState<FormDraft>(() => ({
    id: null,
    period: getCurrentPacLabel(),
    concept: 'Matrícula ordinaria de pregrado',
    movementType: 'matricula',
    amount: '270',
    status: 'pagado',
    receiptNumber: '',
    paymentBank: 'Banco Atlántida',
    date: getTodayIso(),
    notes: '',
    createdAt: '',
  }));

  const stats = useMemo(() => {
    let totalFacturado = 0;
    let totalPagado = 0;
    let totalExonerado = 0;
    let totalPendiente = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let exoneratedCount = 0;
    let totalReposExamen = 0;
    let reposExamenCount = 0;
    let totalReposActividad = 0;
    let reposActividadCount = 0;
    const uniquePeriods = new Set<string>();

    for (const e of ledgerEntries) {
      totalFacturado += e.amount;
      uniquePeriods.add(e.period.trim());
      if (e.status === 'pagado') {
        totalPagado += e.amount;
        paidCount += 1;
      } else if (e.status === 'pendiente') {
        totalPendiente += e.amount;
        pendingCount += 1;
      } else {
        totalExonerado += e.amount;
        exoneratedCount += 1;
      }
      if (e.movementType === 'reposicion') {
        totalReposExamen += e.amount;
        reposExamenCount += 1;
      } else if (e.movementType === 'reposicion_actividad') {
        totalReposActividad += e.amount;
        reposActividadCount += 1;
      }
    }

    return {
      totalFacturado,
      totalPagado,
      totalExonerado,
      totalPendiente,
      paidCount,
      pendingCount,
      exoneratedCount,
      uniquePeriodCount: uniquePeriods.size,
      totalReposExamen,
      reposExamenCount,
      totalReposActividad,
      reposActividadCount,
      totalReposiciones: totalReposExamen + totalReposActividad,
      reposicionesCount: reposExamenCount + reposActividadCount,
    };
  }, [ledgerEntries]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const e of ledgerEntries) {
      if (e.period.trim()) set.add(e.period.trim());
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [ledgerEntries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ledgerEntries.filter((e) => {
      if (periodFilter !== 'ALL' && e.period.trim() !== periodFilter) return false;
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (categoryFilter === 'REPOSICIONES') {
        if (e.movementType !== 'reposicion' && e.movementType !== 'reposicion_actividad') {
          return false;
        }
      } else if (categoryFilter !== 'ALL' && e.movementType !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        e.period,
        e.concept,
        MOVEMENT_TYPE_LABELS[e.movementType],
        e.receiptNumber,
        e.paymentBank,
        e.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [ledgerEntries, search, periodFilter, categoryFilter, statusFilter]);

  const filteredTotalAmount = useMemo(
    () => filteredEntries.reduce((acc, e) => acc + e.amount, 0),
    [filteredEntries]
  );

  const consolidatedLedger = useMemo(
    () => buildConsolidatedLedgerData(filteredEntries),
    [filteredEntries]
  );

  const headerIdentity = useMemo(
    () => resolveStatementHeaderIdentity(profile, fallbackDisplayName),
    [profile, fallbackDisplayName]
  );

  const handleExportPdf = async () => {
    if (filteredEntries.length === 0) return;
    setExportingPdf(true);
    try {
      await exportAccountStatementPdf({
        profile,
        fallbackDisplayName,
        entries: filteredEntries,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrint = () => {
    if (filteredEntries.length === 0) return;
    window.print();
  };

  const openCreateModal = (preset?: {
    period?: string;
    concept?: string;
    movementType?: EnrollmentMovementType;
    amount?: number;
    status?: EnrollmentPaymentStatus;
  }) => {
    setDraft({
      id: null,
      period: preset?.period || activePeriodGuess,
      concept: preset?.concept || 'Matrícula ordinaria de pregrado',
      movementType: preset?.movementType || 'matricula',
      amount: String(preset?.amount ?? 270),
      status: preset?.status || 'pagado',
      receiptNumber: '',
      paymentBank: 'Banco Atlántida',
      date: getTodayIso(),
      notes: '',
      createdAt: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (entry: AccountStatementEntry) => {
    setDraft({
      id: entry.id,
      period: entry.period,
      concept: entry.concept,
      movementType: entry.movementType,
      amount: String(entry.amount),
      status: entry.status,
      receiptNumber: entry.receiptNumber,
      paymentBank: entry.paymentBank || 'Banco Atlántida',
      date: entry.date || getTodayIso(),
      notes: entry.notes || '',
      createdAt: entry.createdAt,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitDraft = (e: FormEvent) => {
    e.preventDefault();
    const cleanPeriod = draft.period.trim();
    const cleanConcept = draft.concept.trim();
    const parsedAmount = Number(draft.amount.replace(/,/g, '.'));

    if (!cleanPeriod) {
      setFormError('Ingresa el período académico (ej. 2026 - I PAC).');
      return;
    }
    if (!cleanConcept) {
      setFormError('Ingresa un concepto o descripción del movimiento.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setFormError('Ingresa un monto válido en Lempiras.');
      return;
    }

    const nowIso = new Date().toISOString();
    const entry: AccountStatementEntry = {
      id:
        draft.id ||
        sanitizeDocId(`EC-${cleanPeriod}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`),
      ownerId: profile?.uid || '',
      period: cleanPeriod,
      concept: cleanConcept,
      movementType: draft.movementType,
      amount: Math.round(parsedAmount * 100) / 100,
      status: draft.status,
      courseCodes: [],
      courseCount: 0,
      totalUv: 0,
      receiptNumber: draft.receiptNumber.trim(),
      paymentBank: draft.paymentBank.trim(),
      date: draft.date || getTodayIso(),
      notes: draft.notes.trim(),
      createdAt: draft.createdAt || nowIso,
    };

    onSaveEntry(entry);
    setModalOpen(false);
  };

  const handleQuickSyncHistorical = (period: string) => {
    const nowIso = new Date().toISOString();
    onSaveEntry({
      id: sanitizeDocId(`EC-${period}-${Date.now().toString(36)}`),
      ownerId: profile?.uid || '',
      period,
      concept: `Matrícula de período (${period})`,
      movementType: 'matricula',
      amount: 270,
      status: 'pagado',
      courseCodes: [],
      courseCount: 0,
      totalUv: 0,
      receiptNumber: '',
      paymentBank: 'Registro UNAH',
      date: getTodayIso(),
      notes: 'Período importado desde tu historial académico.',
      createdAt: nowIso,
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'Período',
      'Fecha',
      'Tipo',
      'Concepto',
      'Banco / Canal',
      'No. Boleta / Referencia',
      'Estado',
      'Monto (L)',
      'Notas',
    ];
    const rows = filteredEntries.map((item) => [
      item.period,
      item.date,
      MOVEMENT_TYPE_LABELS[item.movementType],
      item.concept,
      item.paymentBank,
      item.receiptNumber,
      item.status === 'pagado' ? 'Pagado' : item.status === 'pendiente' ? 'Pendiente' : 'Exonerado',
      item.amount.toFixed(2),
      item.notes || '',
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `estado-de-cuenta-unah-${getTodayIso()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const periodSuggestions = useMemo(() => {
    const set = new Set<string>([
      activePeriodGuess,
      getCurrentPacLabel(),
      ...historicalPeriods,
      ...availablePeriods,
    ]);
    return Array.from(set).filter(Boolean).slice(0, 12);
  }, [activePeriodGuess, historicalPeriods, availablePeriods]);

  const renderStatusLabel = (status: EnrollmentPaymentStatus) => {
    if (status === 'pagado') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Pagado
        </span>
      );
    }
    if (status === 'pendiente') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Pendiente
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        Exonerado
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="space-y-5 print:hidden">
      {/* Header Banner */}
      <section className="dash-enter bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 flex items-center justify-center shrink-0">
            <ReceiptText className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Estado de Cuenta y Matrículas
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Registro histórico de períodos matriculados y reposiciones por período PAC.
              {profile?.studentAccountNumber ? (
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {' '}
                  · Cuenta {profile.studentAccountNumber}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBackToOverview && (
            <button
              type="button"
              onClick={onBackToOverview}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Resumen
            </button>
          )}
          {filteredEntries.length > 0 && (
            <>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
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
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() =>
              openCreateModal({
                period: activePeriodGuess,
                concept: 'Reposición de examen parcial / final',
                movementType: 'reposicion',
                amount: 100,
                status: 'pagado',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Reposición
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar Período
          </button>
        </div>
      </section>

      {/* 4-Column Financial KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="dash-enter dash-delay-1 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Facturado
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatLempiras(stats.totalFacturado)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {ledgerEntries.length} {ledgerEntries.length === 1 ? 'boleta' : 'boletas'} ·{' '}
            {stats.uniquePeriodCount} {stats.uniquePeriodCount === 1 ? 'período' : 'períodos'}
          </p>
        </div>

        <div className="dash-enter dash-delay-2 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Pagado
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatLempiras(stats.totalPagado)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.paidCount} pagadas
            {stats.exoneratedCount > 0
              ? ` · ${stats.exoneratedCount} exoneradas (${formatLempiras(stats.totalExonerado)})`
              : ''}
          </p>
        </div>

        <div className="dash-enter dash-delay-3 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Saldo Pendiente
          </p>
          <p
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              stats.totalPendiente > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {stats.totalPendiente > 0 ? formatLempiras(stats.totalPendiente) : 'L 0.00'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.pendingCount > 0
              ? `${stats.pendingCount} ${stats.pendingCount === 1 ? 'boleta por pagar' : 'boletas por pagar'}`
              : 'Sin saldos pendientes'}
          </p>
        </div>

        <div className="dash-enter dash-delay-4 dash-card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Reposiciones
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatLempiras(stats.totalReposiciones)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Exámenes: {formatLempiras(stats.totalReposExamen)} · Actividades:{' '}
            {formatLempiras(stats.totalReposActividad)}
          </p>
        </div>
      </section>

      {/* Active Period Quick Registration Strip */}
      {inProgressCourses.length > 0 && !inProgressAlreadyLogged && (
        <section className="dash-enter dash-delay-2 bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Período activo detectado: {activePeriodGuess}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              Registra la boleta de matrícula correspondiente a este período en tu estado de cuenta.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                openCreateModal({
                  period: activePeriodGuess,
                  concept: `Matrícula ${activePeriodGuess}`,
                  movementType: 'matricula',
                  amount: 270,
                  status: 'pagado',
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Registrar Período Actual
            </button>
          </div>
        </section>
      )}

      {/* Historical PAC quick import strip (from approved periods not yet in ledger) */}
      {unregisteredHistoricalPeriods.length > 0 && (
        <section className="dash-enter dash-delay-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Períodos cursados sin boleta registrada
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Agrega en un clic los períodos de tu historial académico (puedes editar el monto y número de boleta después).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {unregisteredHistoricalPeriods.slice(0, 6).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => handleQuickSyncHistorical(period)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-sky-400 dark:hover:border-sky-600 hover:text-sky-700 dark:hover:text-sky-300 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span className="font-semibold">{period}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Main Ledger Card */}
      <section className="dash-enter dash-delay-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Controls Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar período, boleta o banco..."
                aria-label="Buscar en estado de cuenta"
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
            </div>

            {availablePeriods.length > 0 && (
              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value)}
                aria-label="Filtrar por período"
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500"
              >
                <option value="ALL">Todos los períodos</option>
                {availablePeriods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            )}

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
              aria-label="Filtrar por tipo de cuenta"
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="ALL">Todos (Períodos y Reposiciones)</option>
              <option value="matricula">Períodos Matriculados</option>
              <option value="REPOSICIONES">Todas las Reposiciones</option>
              <option value="reposicion">Reposiciones de Exámenes</option>
              <option value="reposicion_actividad">Reposiciones de Actividades</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
            {/* View Mode Switch */}
            <div
              className="inline-flex items-center bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg"
              role="group"
              aria-label="Modo de visualización"
            >
              <button
                type="button"
                onClick={() => setViewMode('movements')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'movements'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Movimientos
              </button>
              <button
                type="button"
                onClick={() => setViewMode('consolidated')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  viewMode === 'consolidated'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Por Período
              </button>
            </div>

            {/* Segmented Status Filter */}
            <div
              className="inline-flex items-center bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg"
              role="group"
              aria-label="Filtrar por estado de pago"
            >
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'pagado', label: 'Pagados' },
                  { id: 'pendiente', label: 'Pendientes' },
                  { id: 'exonerado', label: 'Exonerados' },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Populated vs Empty States */}
        {ledgerEntries.length === 0 ? (
          <div className="px-6 py-12 text-center max-w-md mx-auto">
            <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto mb-3.5">
              <ReceiptText className="w-6 h-6 text-slate-500 dark:text-slate-400" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Aún no hay períodos ni reposiciones registradas
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              Lleva el control completo de tus períodos matriculados pagados y las cuentas por reposiciones de exámenes y actividades.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Registrar Primer Período
              </button>
            </div>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No se encontraron movimientos con los filtros actuales
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Prueba limpiando la búsqueda o cambiando el período seleccionado.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPeriodFilter('ALL');
                setCategoryFilter('ALL');
                setStatusFilter('ALL');
              }}
              className="mt-3 px-3 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
            >
              Restablecer filtros
            </button>
          </div>
        ) : viewMode === 'consolidated' ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {consolidatedLedger.sections.map((sec) => (
              <div key={sec.period} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono">
                      {sec.period}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {sec.entries.length} {sec.entries.length === 1 ? 'boleta' : 'boletas'}
                      {sec.matriculaTotal > 0 ? ` · Matrícula: ${formatLempiras(sec.matriculaTotal)}` : ''}
                      {sec.reposicionTotal > 0 ? ` · Reposiciones: ${formatLempiras(sec.reposicionTotal)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      Pagado: {formatLempiras(sec.totalPagado)}
                    </span>
                    {sec.totalPendiente > 0 && (
                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                        Pendiente: {formatLempiras(sec.totalPendiente)}
                      </span>
                    )}
                    <span className="text-slate-900 dark:text-slate-100 font-bold">
                      Total: {formatLempiras(sec.totalFacturado)}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-3">Fecha</th>
                        <th className="py-2 px-3">Concepto</th>
                        <th className="py-2 px-3">Boleta / Canal</th>
                        <th className="py-2 px-3">Estado</th>
                        <th className="py-2 px-3 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {sec.entries.map((entry) => (
                        <tr key={entry.id}>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {entry.date || '—'}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                            {entry.concept}
                            <span className="text-slate-400 dark:text-slate-500 font-normal">
                              {' '}· {MOVEMENT_TYPE_LABELS[entry.movementType]}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-300 font-mono text-[11px] whitespace-nowrap">
                            {entry.receiptNumber ? `Boleta ${entry.receiptNumber}` : 'Sin boleta'}
                            {entry.paymentBank ? ` · ${entry.paymentBank}` : ''}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {renderStatusLabel(entry.status)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatLempiras(entry.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            <div className="px-4 sm:px-5 py-3 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">
                {consolidatedLedger.sections.length} períodos · {consolidatedLedger.totalMovements} boletas
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                Total consolidado: {formatLempiras(consolidatedLedger.totalFacturado)}
              </span>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Período / Fecha</th>
                    <th className="py-3 px-4">Concepto</th>
                    <th className="py-3 px-4">Boleta / Canal</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Monto</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {filteredEntries.map((item) => {
                    const isDeleting = confirmDeleteId === item.id;
                    const nextQuickStatus: EnrollmentPaymentStatus =
                      item.status === 'pagado' ? 'pendiente' : 'pagado';
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.period}
                          </div>
                          <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.date || 'Sin fecha'}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top max-w-md">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.concept}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {MOVEMENT_TYPE_LABELS[item.movementType]}
                          </div>
                          {item.notes ? (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                              {item.notes}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="text-slate-800 dark:text-slate-200 font-medium">
                            {item.paymentBank || 'No especificado'}
                          </div>
                          <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.receiptNumber ? `Boleta ${item.receiptNumber}` : 'Sin boleta'}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onToggleStatus(item.id, nextQuickStatus)}
                            title={
                              item.status === 'pagado'
                                ? 'Marcar como pendiente'
                                : 'Marcar como pagado'
                            }
                            className="hover:opacity-80 transition-opacity text-left"
                          >
                            {renderStatusLabel(item.status)}
                          </button>
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatLempiras(item.amount)}
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteEntry(item.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded"
                              >
                                Eliminar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label={`Editar ${item.concept}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                aria-label={`Eliminar ${item.concept}`}
                                className="p-1.5 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEntries.map((item) => {
                const isDeleting = confirmDeleteId === item.id;
                const nextQuickStatus: EnrollmentPaymentStatus =
                  item.status === 'pagado' ? 'pendiente' : 'pagado';
                return (
                  <div key={item.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {item.concept}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.period} · {item.date || 'Sin fecha'}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-sm tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                        {formatLempiras(item.amount)}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {MOVEMENT_TYPE_LABELS[item.movementType]}
                      {item.paymentBank ? ` · ${item.paymentBank}` : ''}
                      {item.receiptNumber ? ` · Boleta ${item.receiptNumber}` : ''}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => onToggleStatus(item.id, nextQuickStatus)}
                      >
                        {renderStatusLabel(item.status)}
                      </button>

                      {isDeleting ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteEntry(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-600 rounded"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="text-xs font-medium text-rose-600 dark:text-rose-400"
                          >
                            Eliminar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Table Summary Footer */}
            <div className="px-4 sm:px-5 py-3 bg-slate-50/70 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">
                Mostrando {filteredEntries.length} de {ledgerEntries.length}{' '}
                {ledgerEntries.length === 1 ? 'registro' : 'registros'}
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                Total filtrado: {formatLempiras(filteredTotalAmount)}
              </span>
            </div>
          </>
        )}
      </section>

      {/* Add / Edit Enrollment Ledger Entry Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={draft.id ? 'Editar movimiento de estado de cuenta' : 'Registrar período o reposición'}
          onClick={() => setModalOpen(false)}
        >
          <div
            className="dash-scale-in bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 sticky top-0 bg-white dark:bg-slate-900 z-10">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {draft.id ? 'Editar Registro' : 'Registrar Período o Reposición'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Asocia el pago de matrícula de período o reposición a tu período académico.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitDraft} className="p-5 space-y-4">
              {formError && (
                <div className="px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg">
                  {formError}
                </div>
              )}

              {/* Quick Fee Presets */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Aranceles frecuentes UNAH
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {FEE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          concept: preset.concept,
                          movementType: preset.movementType,
                          amount: String(preset.amount),
                        }))
                      }
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 hover:text-sky-700 dark:hover:text-sky-300 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Período Académico (PAC)
                  </label>
                  <input
                    type="text"
                    list="unah-pac-suggestions"
                    value={draft.period}
                    onChange={(e) => setDraft((prev) => ({ ...prev, period: e.target.value }))}
                    placeholder="Ej. 2026 - I PAC"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                    required
                  />
                  <datalist id="unah-pac-suggestions">
                    {periodSuggestions.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Cuenta
                  </label>
                  <select
                    value={draft.movementType}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        movementType: e.target.value as EnrollmentMovementType,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  >
                    <option value="matricula">Período Matriculado</option>
                    <option value="reposicion">Reposición de Examen</option>
                    <option value="reposicion_actividad">Reposición de Actividad</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Concepto / Descripción
                  </label>
                  <input
                    type="text"
                    value={draft.concept}
                    onChange={(e) => setDraft((prev) => ({ ...prev, concept: e.target.value }))}
                    placeholder="Ej. Matrícula ordinaria I PAC 2026"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Monto (Lempiras L)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.amount}
                    onChange={(e) => setDraft((prev) => ({ ...prev, amount: e.target.value }))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estado del Pago
                  </label>
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        status: e.target.value as EnrollmentPaymentStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  >
                    <option value="pagado">Pagado</option>
                    <option value="pendiente">Pendiente de Pago</option>
                    <option value="exonerado">Exonerado / Beca</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Banco / Canal de Pago
                  </label>
                  <select
                    value={draft.paymentBank}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, paymentBank: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  >
                    {BANK_OPTIONS.map((bank) => (
                      <option key={bank} value={bank}>
                        {bank}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    No. Boleta / Referencia
                  </label>
                  <input
                    type="text"
                    value={draft.receiptNumber}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, receiptNumber: e.target.value }))
                    }
                    placeholder="Ej. 00492817"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={draft.date}
                    onChange={(e) => setDraft((prev) => ({ ...prev, date: e.target.value }))}
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Notas adicionales (opcional)
                  </label>
                  <input
                    type="text"
                    value={draft.notes}
                    onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Ej. Pago en ventanilla / comprobante confirmado"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors"
                >
                  {draft.id ? 'Guardar Cambios' : 'Guardar Registro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>

      {/* Consolidated Single-Document Printable View (using Historial de Clases official UNAH header, NO classes) */}
      <article className="hidden print:block bg-white text-slate-900 space-y-5">
        {/* Official UNAH Navy & Gold Top Banner */}
        <header className="bg-[#0f2744] text-white px-5 py-4 border-b-4 border-amber-500 flex items-center justify-between gap-4 rounded-t-lg">
          <div className="min-w-0 space-y-0.5">
            <h1 className="text-base font-bold tracking-tight">
              ESTADO DE CUENTA · PERÍODOS Y REPOSICIONES
            </h1>
            <p className="text-[11px] text-slate-200">
              Generado el{' '}
              {new Date().toLocaleDateString('es-HN', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}{' '}
              · Universidad Nacional Autónoma de Honduras (UNAH)
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <img
              src="/assets/aistudio/unah-escudo-blanco.png"
              alt="Escudo UNAH"
              className="h-14 w-auto object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="w-14 h-14 rounded-lg bg-white border-2 border-amber-500 p-1 flex items-center justify-center shrink-0">
              <FacultyEmblem
                imageUrl={headerIdentity.resolvedCareerLogoUrl}
                facultyName={profile?.facultyName}
                careerName={profile?.careerName}
                sizeClass="w-12 h-12 rounded-md"
                iconClass="w-5 h-5"
              />
            </div>
          </div>
        </header>

        {/* Student Identity Box + Carnet Photo */}
        <section className="border border-slate-300 bg-slate-50 rounded-lg p-4 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1 text-xs">
            <p className="font-bold text-[#0f2744]">
              Carrera: {profile?.careerName || 'Carrera UNAH'}
            </p>
            <p className="text-sm font-bold text-slate-900">
              Estudiante: {headerIdentity.resolvedStudentName}
            </p>
            <p className="font-mono text-[11px] font-semibold text-[#0f2744]">
              Identidad: {headerIdentity.resolvedIdentityNumber || 'No registrada'} · Cuenta:{' '}
              {profile?.studentAccountNumber || 'No registrada'}
            </p>
            <p className="font-mono text-[11px] text-slate-700">
              Correo institucional: {headerIdentity.resolvedInstitutionalEmail || 'No registrado'}
            </p>
            <p className="text-[11px] text-slate-800">
              <span className="font-semibold">Períodos:</span> {consolidatedLedger.periodRangeLabel}
              {profile?.facultyName ? ` · Facultad: ${profile.facultyName}` : ''}
            </p>
            <p className="text-[11px] font-bold text-emerald-700 tabular-nums">
              Resumen: {consolidatedLedger.sections.length} períodos ·{' '}
              {consolidatedLedger.totalMovements} boletas · Pagado{' '}
              {formatLempiras(consolidatedLedger.totalPagado)}
              {consolidatedLedger.totalReposiciones > 0
                ? ` · Reposiciones ${formatLempiras(consolidatedLedger.totalReposiciones)}`
                : ''}
              {consolidatedLedger.totalPendiente > 0
                ? ` · Pendiente ${formatLempiras(consolidatedLedger.totalPendiente)}`
                : ''}
            </p>
          </div>

          <div className="shrink-0 text-center">
            <div className="w-20 h-24 rounded-md border border-slate-300 bg-white overflow-hidden flex items-center justify-center">
              {profile?.carnetImageUrl ? (
                <img
                  src={profile.carnetImageUrl}
                  alt="Fotografía Carnet UNAH"
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-[9px] text-slate-400 font-semibold px-1 text-center">
                  SIN FOTO CARNET
                </span>
              )}
            </div>
            <span className="block text-[9px] text-slate-500 mt-0.5">Fotografía</span>
          </div>
        </section>

        {/* Summary by Period */}
        <section className="space-y-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#0f2744]">
            Resumen Consolidado por Período PAC
          </h2>
          <table className="w-full text-left border-collapse text-[11px] border border-slate-300">
            <thead>
              <tr className="bg-[#0f2744] text-white">
                <th className="py-1.5 px-2.5">Período</th>
                <th className="py-1.5 px-2 text-right">Boletas</th>
                <th className="py-1.5 px-2 text-right">Matrícula</th>
                <th className="py-1.5 px-2 text-right">Reposiciones</th>
                <th className="py-1.5 px-2 text-right">Pagado</th>
                <th className="py-1.5 px-2 text-right">Pendiente</th>
                <th className="py-1.5 px-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {consolidatedLedger.sections.map((sec) => (
                <tr key={`print-sum-${sec.period}`}>
                  <td className="py-1.5 px-2.5 font-semibold">{sec.period}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{sec.entries.length}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {formatLempiras(sec.matriculaTotal)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {formatLempiras(sec.reposicionTotal)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                    {formatLempiras(sec.totalPagado)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums text-amber-700">
                    {formatLempiras(sec.totalPendiente)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-bold">
                    {formatLempiras(sec.totalFacturado)}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold border-t border-slate-400">
                <td className="py-1.5 px-2.5">TOTAL CONSOLIDADO</td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                  {consolidatedLedger.totalMovements}
                </td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                  {formatLempiras(consolidatedLedger.totalMatricula)}
                </td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                  {formatLempiras(consolidatedLedger.totalReposiciones)}
                </td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums text-emerald-700">
                  {formatLempiras(consolidatedLedger.totalPagado)}
                </td>
                <td className="py-1.5 px-2 text-right font-mono tabular-nums text-amber-700">
                  {formatLempiras(consolidatedLedger.totalPendiente)}
                </td>
                <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                  {formatLempiras(consolidatedLedger.totalFacturado)}
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <footer className="pt-2 border-t border-slate-300 text-[10px] text-slate-500 text-center">
          UNAH Score · {headerIdentity.resolvedStudentName}
          {headerIdentity.resolvedIdentityNumber
            ? ` · Identidad ${headerIdentity.resolvedIdentityNumber}`
            : ''}
          {profile?.studentAccountNumber ? ` · Cuenta ${profile.studentAccountNumber}` : ''}
          {headerIdentity.resolvedInstitutionalEmail
            ? ` · ${headerIdentity.resolvedInstitutionalEmail}`
            : ''}
        </footer>
      </article>
    </div>
  );
}
