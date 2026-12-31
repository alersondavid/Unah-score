import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { DifficultyText } from './DifficultyText';
import { OfficialPortalLogo } from './OfficialPortalLogo';
import type { UnifiedSyncCompletedPayload } from './UnahLinkModal';
import type { ImportGradesSummary } from '../services/internalStorageService';
import type { CourseRecord, CourseType, DifficultyLevel } from '../types/academic';
import { calculateUnahWeightedIndex } from '../utils/unahIndexFormula';

export const CAMPUS_VIRTUAL_GRADES_URL =
  'https://campusvirtualtrimestral.unah.edu.hn/grade/report/overview/index.php';

export const HISTORIAL_ACADEMICO_URL =
  'https://serviciosestudiantiles.unah.edu.hn/Estudiantes/HistorialEstudiante.aspx';

export interface ParsedCampusGrade {
  code: string;
  name: string;
  grade: number | null;
  uv: number;
  period: string;
  observation: string;
  courseType?: CourseType;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  matchedExistingCode: string;
  selected: boolean;
}

export interface GradeImportItem {
  code: string;
  name: string;
  grade: number;
  uv: number;
  courseType?: CourseType;
  period?: string;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  matchedExistingCode: string;
  instructorName?: string;
}

interface PortalProbeInfo {
  label: string;
  url: string;
  online: boolean;
  statusCode: number;
  latencyMs: number;
  message: string;
}

interface UnahStatusResponse {
  checkedAt: string;
  registro: PortalProbeInfo;
  campus: PortalProbeInfo;
  anyOnline: boolean;
}

interface CampusImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingCourses: CourseRecord[];
  defaultTargetMode?: 'approved' | 'in_progress';
  defaultAccountNumber?: string;
  defaultInstitutionalEmail?: string;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  onSyncCompleted?: (payload: UnifiedSyncCompletedPayload) => Promise<void>;
  onSaveCampusGrades: (
    items: GradeImportItem[],
    fallbackPeriodLabel: string,
    detectedCareer?: string,
    detectedStudentName?: string
  ) => Promise<ImportGradesSummary>;
  onSaveInProgressGrades: (
    items: GradeImportItem[],
    fallbackPeriodLabel: string,
    detectedCareer?: string,
    detectedStudentName?: string
  ) => Promise<ImportGradesSummary>;
  onOpenUnahLink?: () => void;
}

interface AutoCompletedState {
  summary: ImportGradesSummary;
  registeredRows: ParsedCampusGrade[];
  skippedCount: number;
  detectedCareer: string;
  targetMode: 'approved' | 'in_progress';
  computedPeriodIndex: number;
}

function isApprovedRow(row: { grade: number | null; observation: string }): boolean {
  const obs = (row.observation || '').toUpperCase();
  const failedObs = obs === 'RPB' || obs === 'NSP' || obs === 'ABD' || obs === 'REP';
  return typeof row.grade === 'number' && row.grade >= 65 && !failedObs;
}

function isInProgressSelectableRow(row: { grade: number | null }): boolean {
  return typeof row.grade === 'number' && row.grade >= 0 && row.grade <= 100;
}

function deduplicateApprovedRows(rows: ParsedCampusGrade[]): ParsedCampusGrade[] {
  const byKey = new Map<string, ParsedCampusGrade>();
  for (const row of rows) {
    if (!isApprovedRow(row)) continue;
    const key = (row.matchedExistingCode || row.code).replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const prev = byKey.get(key);
    if (!prev || (row.grade ?? 0) >= (prev.grade ?? 0)) {
      byKey.set(key, row);
    }
  }
  return Array.from(byKey.values());
}

function deduplicateInProgressRows(rows: ParsedCampusGrade[]): ParsedCampusGrade[] {
  const byKey = new Map<string, ParsedCampusGrade>();
  for (const row of rows) {
    if (!isInProgressSelectableRow(row)) continue;
    const key = (row.matchedExistingCode || row.code).replace(/[^A-Z0-9]/gi, '').toUpperCase();
    byKey.set(key, row);
  }
  return Array.from(byKey.values());
}

function computeRowsWeightedIndex(
  rows: Array<{ grade: number | null; uv: number; observation?: string }>
): number {
  return calculateUnahWeightedIndex(rows).index;
}

export function CampusImportModal({
  isOpen,
  onClose,
  existingCourses,
  defaultTargetMode = 'approved',
  defaultAccountNumber = '',
  defaultInstitutionalEmail = '',
  getAuthHeaders,
  onSyncCompleted,
  onSaveCampusGrades,
  onSaveInProgressGrades,
  onOpenUnahLink,
}: CampusImportModalProps) {
  const [importTargetMode, setImportTargetMode] = useState<'approved' | 'in_progress'>(
    defaultTargetMode
  );
  const [inputMode, setInputMode] = useState<'paste' | 'file'>('paste');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fallbackPeriod, setFallbackPeriod] = useState('2026 - III PAC');
  const [autoRegister, setAutoRegister] = useState(true);

  const [statusLoading, setStatusLoading] = useState(false);
  const [portalStatus, setPortalStatus] = useState<UnahStatusResponse | null>(null);

  // Direct Registro UNAH & Campus Virtual credential login state
  const [portalPanelOpen, setPortalPanelOpen] = useState(true);
  const [portalAccount, setPortalAccount] = useState(defaultAccountNumber);
  const [portalRegPass, setPortalRegPass] = useState('');
  const [portalSeparateCampus, setPortalSeparateCampus] = useState(false);
  const [portalCampusUser, setPortalCampusUser] = useState(defaultInstitutionalEmail);
  const [portalCampusPass, setPortalCampusPass] = useState('');
  const [showPortalRegPass, setShowPortalRegPass] = useState(false);
  const [showPortalCampusPass, setShowPortalCampusPass] = useState(false);
  const [savePortalCreds, setSavePortalCreds] = useState(true);
  const [portalExtracting, setPortalExtracting] = useState(false);
  const [portalOutcome, setPortalOutcome] = useState<{
    registroSync?: { status: string; message: string };
    campusSync?: { status: string; message: string };
    approvedCount: number;
    inProgressCount: number;
  } | null>(null);

  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectedCareer, setDetectedCareer] = useState('');
  const [detectedStudentName, setDetectedStudentName] = useState('');
  const [parsedList, setParsedList] = useState<ParsedCampusGrade[] | null>(null);
  const [autoCompleted, setAutoCompleted] = useState<AutoCompletedState | null>(null);

  const checkUnahStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const resp = await fetch('/api/unah/status');
      if (resp.ok) {
        const data = (await resp.json()) as UnahStatusResponse;
        setPortalStatus(data);
      } else {
        setPortalStatus(null);
      }
    } catch {
      setPortalStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setImportTargetMode(defaultTargetMode);
      void checkUnahStatus();
      if (defaultAccountNumber && !portalAccount) {
        setPortalAccount(defaultAccountNumber);
      }
      if (defaultInstitutionalEmail && !portalCampusUser) {
        setPortalCampusUser(defaultInstitutionalEmail);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, defaultTargetMode, checkUnahStatus]);

  const pastedLineCount = useMemo(() => {
    if (!rawText.trim()) return 0;
    return rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0).length;
  }, [rawText]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setError(null);
    setParsedList(null);
    setAutoCompleted(null);
    setPortalOutcome(null);
    setPortalRegPass('');
    setPortalCampusPass('');
    setDetectedCareer('');
    setDetectedStudentName('');
    setRawText('');
    setSelectedFile(null);
    onClose();
  };

  const handleDirectPortalAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPortalOutcome(null);

    const cleanAcct = portalAccount.replace(/\D+/g, '').trim();
    const cleanCampusUserInput = portalCampusUser.trim();
    const effectiveCampusUser = portalSeparateCampus
      ? cleanCampusUserInput || cleanAcct
      : cleanCampusUserInput || cleanAcct;
    const effectiveCampusPass = portalSeparateCampus
      ? portalCampusPass || portalRegPass
      : portalRegPass;

    if (!cleanAcct && !effectiveCampusUser) {
      setError('Ingresa tu número de cuenta UNAH (11 dígitos) o usuario de Campus Virtual.');
      return;
    }
    if (portalRegPass.length < 4 && effectiveCampusPass.length < 4) {
      setError('Ingresa tu contraseña para acceder a Registro UNAH y/o Campus Virtual.');
      return;
    }

    setPortalExtracting(true);
    try {
      const authHeaders = getAuthHeaders ? await getAuthHeaders() : {};
      const resp = await fetch('/api/unah/portal-extract', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          accountNumber: cleanAcct,
          registroPassword: portalRegPass,
          campusUser: effectiveCampusUser,
          campusPassword: effectiveCampusPass,
          saveCredentials: savePortalCreds,
          existingCourses: existingCourses.map((c) => ({ code: c.code, name: c.name })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'No se pudo acceder a Registro UNAH / Campus Virtual.');
      }

      const approvedCourses = Array.isArray(data.approvedCourses) ? data.approvedCourses : [];
      const inProgressCourses = Array.isArray(data.inProgressCourses) ? data.inProgressCourses : [];

      if (onSyncCompleted) {
        await onSyncCompleted({
          accountNumber: data.accountNumber || cleanAcct,
          identityNumber: data.identityNumber,
          institutionalEmail: data.institutionalEmail,
          studentName: data.studentName,
          approvedCourses,
          inProgressCourses,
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
          syncedAt: data.syncedAt || new Date().toISOString(),
        });
      }

      setPortalOutcome({
        registroSync: data.registroSync,
        campusSync: data.campusSync,
        approvedCount: approvedCourses.length,
        inProgressCount: inProgressCourses.length,
      });
      setPortalRegPass('');
      setPortalCampusPass('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al ingresar a los portales de Registro y Campus Virtual.'
      );
    } finally {
      setPortalExtracting(false);
    }
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.readAsDataURL(file);
    });

  const runAnalysisPayload = async (payload: {
    text?: string;
    fileBase64?: string;
    mimeType?: string;
  }) => {
    setError(null);
    setParsing(true);
    try {
      const response = await fetch('/api/campus-grades/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: payload.text,
          fileBase64: payload.fileBase64,
          mimeType: payload.mimeType,
          existingCourses: existingCourses.map((c) => ({
            code: c.code,
            name: c.name,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudieron leer las calificaciones oficiales.');
      }

      const careerFromDoc = String(data.detectedCareer || '').trim();
      const studentNameFromDoc = String(data.studentName || '').trim();
      setDetectedCareer(careerFromDoc);
      setDetectedStudentName(studentNameFromDoc);

      const effectiveTargetMode: 'approved' | 'in_progress' =
        data.detectedTarget === 'in_progress' || data.source === 'campus-virtual'
          ? 'in_progress'
          : data.detectedTarget === 'approved' && data.source === 'registro-unah'
            ? 'approved'
            : importTargetMode;
      if (effectiveTargetMode !== importTargetMode) {
        setImportTargetMode(effectiveTargetMode);
      }

      const rows: ParsedCampusGrade[] = (data.grades || []).map(
        (g: Omit<ParsedCampusGrade, 'selected'>) => {
          const selectable =
            effectiveTargetMode === 'in_progress'
              ? isInProgressSelectableRow(g)
              : isApprovedRow(g);
          return {
            ...g,
            period: g.period || fallbackPeriod,
            selected: selectable,
          };
        }
      );

      if (autoRegister) {
        if (effectiveTargetMode === 'in_progress') {
          const uniqueInProgress = deduplicateInProgressRows(rows);
          const skippedCount = rows.filter((r) => !isInProgressSelectableRow(r)).length;

          if (uniqueInProgress.length === 0) {
            setParsedList(rows);
            setError(
              'Se leyó el documento oficial pero no se encontraron puntajes acumulados de Campus Virtual.'
            );
            return;
          }

          const summary = await onSaveInProgressGrades(
            uniqueInProgress.map((r) => ({
              code: r.code,
              name: r.name,
              grade: r.grade as number,
              uv: r.uv,
              courseType: r.courseType,
              period: r.period || fallbackPeriod,
              difficulty: r.difficulty,
              difficultyScore: r.difficultyScore,
              difficultyReason: r.difficultyReason,
              matchedExistingCode: r.matchedExistingCode,
            })),
            fallbackPeriod,
            careerFromDoc,
            studentNameFromDoc
          );

          setAutoCompleted({
            summary,
            registeredRows: uniqueInProgress,
            skippedCount,
            detectedCareer: careerFromDoc,
            targetMode: 'in_progress',
            computedPeriodIndex: computeRowsWeightedIndex(uniqueInProgress),
          });
          return;
        }

        const uniqueApproved = deduplicateApprovedRows(rows);
        const skippedCount = rows.filter((r) => !isApprovedRow(r)).length;

        if (uniqueApproved.length === 0) {
          setParsedList(rows);
          setError(
            'Se leyó el documento pero no se encontraron clases aprobadas (nota ≥ 65% o estado APR).'
          );
          return;
        }

        const summary = await onSaveCampusGrades(
          uniqueApproved.map((r) => ({
            code: r.code,
            name: r.name,
            grade: r.grade as number,
            uv: r.uv,
            courseType: r.courseType,
            period: r.period || fallbackPeriod,
            difficulty: r.difficulty,
            difficultyScore: r.difficultyScore,
            difficultyReason: r.difficultyReason,
            matchedExistingCode: r.matchedExistingCode,
          })),
          fallbackPeriod,
          careerFromDoc,
          studentNameFromDoc
        );

        setAutoCompleted({
          summary,
          registeredRows: uniqueApproved,
          skippedCount,
          detectedCareer: careerFromDoc,
          targetMode: 'approved',
          computedPeriodIndex: computeRowsWeightedIndex(uniqueApproved),
        });
        return;
      }

      setParsedList(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al analizar el registro de calificaciones.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (inputMode === 'paste' && rawText.trim().length < 5) {
      setError(
        'Copia y pega la tabla oficial de tu Historial Académico del Sistema de Registro UNAH o Campus Virtual.'
      );
      return;
    }
    if (inputMode === 'file' && !selectedFile) {
      setError(
        'Selecciona el PDF, página web guardada (.html), CSV o captura de tu Historial o Campus UNAH.'
      );
      return;
    }

    if (inputMode === 'file' && selectedFile) {
      try {
        const fileBase64 = await fileToBase64(selectedFile);
        let mimeType = selectedFile.type || 'image/png';
        const lowerName = selectedFile.name.toLowerCase();
        if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) mimeType = 'text/html';
        if (lowerName.endsWith('.txt')) mimeType = 'text/plain';
        if (lowerName.endsWith('.csv')) mimeType = 'text/csv';
        if (lowerName.endsWith('.pdf')) mimeType = 'application/pdf';
        await runAnalysisPayload({ fileBase64, mimeType });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error al leer el archivo.');
      }
      return;
    }

    await runAnalysisPayload({ text: rawText });
  };

  const handlePasteFromClipboard = async () => {
    setError(null);
    if (!navigator.clipboard?.readText) {
      setError('Tu navegador no permite leer el portapapeles directamente. Pega con Ctrl+V abajo.');
      return;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || clipText.trim().length < 5) {
        setError('El portapapeles está vacío o no contiene texto oficial de UNAH.');
        return;
      }
      setInputMode('paste');
      setRawText(clipText);
      await runAnalysisPayload({ text: clipText });
    } catch {
      setError('Permiso denegado para leer el portapapeles. Pega directamente con Ctrl+V abajo.');
    }
  };

  const handleSwitchTargetInPreview = (nextMode: 'approved' | 'in_progress') => {
    setImportTargetMode(nextMode);
    if (!parsedList) return;
    setParsedList(
      parsedList.map((row) => ({
        ...row,
        selected:
          nextMode === 'in_progress'
            ? isInProgressSelectableRow(row)
            : isApprovedRow(row),
      }))
    );
  };

  const handleToggleRow = (idx: number) => {
    if (!parsedList) return;
    const next = [...parsedList];
    const row = next[idx];
    if (importTargetMode === 'approved') {
      if (row.grade === null || row.grade < 65) return;
    } else if (row.grade === null) {
      return;
    }
    next[idx] = { ...row, selected: !row.selected };
    setParsedList(next);
  };

  const selectedToImport =
    parsedList?.filter((r) =>
      importTargetMode === 'in_progress'
        ? r.selected && isInProgressSelectableRow(r)
        : r.selected && r.grade !== null && r.grade >= 65
    ) ?? [];

  const handleConfirmImport = async () => {
    if (selectedToImport.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const uniqueSelected =
        importTargetMode === 'in_progress'
          ? deduplicateInProgressRows(selectedToImport)
          : deduplicateApprovedRows(selectedToImport);
      const saveFn =
        importTargetMode === 'in_progress' ? onSaveInProgressGrades : onSaveCampusGrades;
      const summary = await saveFn(
        uniqueSelected.map((r) => ({
          code: r.code,
          name: r.name,
          grade: r.grade as number,
          uv: r.uv,
          courseType: r.courseType,
          period: r.period || fallbackPeriod,
          difficulty: r.difficulty,
          difficultyScore: r.difficultyScore,
          difficultyReason: r.difficultyReason,
          matchedExistingCode: r.matchedExistingCode,
        })),
        fallbackPeriod,
        detectedCareer,
        detectedStudentName
      );
      setAutoCompleted({
        summary,
        registeredRows: uniqueSelected,
        skippedCount: (parsedList?.length ?? 0) - uniqueSelected.length,
        detectedCareer,
        targetMode: importTargetMode,
        computedPeriodIndex: computeRowsWeightedIndex(uniqueSelected),
      });
      setParsedList(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los registros oficiales.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="campus-import-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="campus-import-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Sincronizar Notas Oficiales (Registro UNAH y Campus Virtual)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Importación fiel de portales oficiales UNAH sin edición manual de notas.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Cerrar"
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {autoCompleted ? (
            <div className="space-y-5">
              <div
                className={`border rounded-xl p-5 flex items-start gap-3.5 ${
                  autoCompleted.targetMode === 'in_progress'
                    ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/70'
                    : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
                }`}
              >
                <CheckCircle2
                  className={`w-6 h-6 shrink-0 mt-0.5 ${
                    autoCompleted.targetMode === 'in_progress'
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {autoCompleted.targetMode === 'in_progress'
                      ? `Clases en Curso (Campus Virtual) actualizadas: promedio acumulado ${autoCompleted.computedPeriodIndex.toFixed(2)}%`
                      : `Sincronización completada: ${autoCompleted.summary.totalSaved} clases aprobadas en Registro`}
                  </h3>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed tabular-nums">
                    Se guardaron <strong>{autoCompleted.summary.totalSaved} clases</strong> ({autoCompleted.summary.totalUvSaved} UV):{' '}
                    <strong>{autoCompleted.summary.updatedCount}</strong> actualizadas y{' '}
                    <strong>{autoCompleted.summary.createdCount}</strong> agregadas.
                    {autoCompleted.targetMode === 'in_progress' &&
                      ' Permanecerán visibles en Clases en Curso con sus puntos acumulados esperando aprobación a partir del 65%.'}
                    {autoCompleted.detectedCareer && ` · Carrera detectada: ${autoCompleted.detectedCareer}.`}
                  </p>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="max-h-[42vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3">Código</th>
                        <th className="py-2.5 px-3">Asignatura</th>
                        <th className="py-2.5 px-3 text-right">UV</th>
                        <th className="py-2.5 px-3">Período (PAC)</th>
                        <th className="py-2.5 px-3">Dificultad</th>
                        <th className="py-2.5 px-3 text-right">
                          {autoCompleted.targetMode === 'in_progress' ? 'Puntos Acumulados' : 'Nota Oficial'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {autoCompleted.registeredRows.map((row, idx) => (
                        <tr key={`${row.code}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {row.code}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">{row.name}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {row.uv}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {row.period}
                          </td>
                          <td className="py-2.5 px-3">
                            <DifficultyText difficulty={row.difficulty} showIcon={false} />
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                              autoCompleted.targetMode === 'in_progress'
                                ? (row.grade ?? 0) >= 65
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-indigo-700 dark:text-indigo-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {autoCompleted.targetMode === 'in_progress'
                              ? `${row.grade ?? 0} / 100 pts (${row.grade ?? 0}%)`
                              : `${row.grade}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAutoCompleted(null);
                    setRawText('');
                    setSelectedFile(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Importar otro reporte
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
                >
                  <Check className="w-4 h-4" />
                  Listo, Ver Mis Notas
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Live UNAH Portal Connectivity & Direct Link */}
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Portales Oficiales UNAH
                  </p>
                  <div className="flex items-center gap-2">
                    {onOpenUnahLink && (
                      <button
                        type="button"
                        onClick={() => {
                          resetAndClose();
                          onOpenUnahLink();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-md transition-colors"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        Sincronizar Cuenta Vinculada
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={statusLoading}
                      onClick={() => void checkUnahStatus()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 rounded-md transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
                      Verificar portales
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <OfficialPortalLogo portal="registro" size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            Sistema de Registro UNAH
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {statusLoading
                              ? 'Comprobando conexión...'
                              : portalStatus?.registro.message || 'Estado pendiente'}
                          </p>
                        </div>
                      </div>
                      {!statusLoading && portalStatus && (
                        portalStatus.registro.online ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <WifiOff className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        )
                      )}
                    </div>
                    <a
                      href={HISTORIAL_ACADEMICO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>Abrir Historial en Registro</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <OfficialPortalLogo portal="campus" size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            Campus Virtual UNAH (Moodle)
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {statusLoading
                              ? 'Comprobando conexión...'
                              : portalStatus?.campus.message || 'Estado pendiente'}
                          </p>
                        </div>
                      </div>
                      {!statusLoading && portalStatus && (
                        portalStatus.campus.online ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <WifiOff className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        )
                      )}
                    </div>
                    <a
                      href={CAMPUS_VIRTUAL_GRADES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>Abrir Campus Virtual</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {/* Direct Account Number & Password Access Form for Registro UNAH & Campus Virtual */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      Acceso directo con Número de Cuenta y Contraseña (Registro y Campus Virtual)
                    </span>
                    <button
                      type="button"
                      onClick={() => setPortalPanelOpen((v) => !v)}
                      className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                    >
                      {portalPanelOpen ? 'Ocultar formulario' : 'Ingresar cuenta y contraseña'}
                    </button>
                  </div>

                  {portalPanelOpen && (
                    <form onSubmit={handleDirectPortalAccess} className="space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Número de Cuenta UNAH (11 dígitos)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={portalAccount}
                            onChange={(e) => setPortalAccount(e.target.value)}
                            placeholder="Ej. 20211001234"
                            className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Contraseña Registro UNAH / Campus
                          </label>
                          <div className="relative">
                            <input
                              type={showPortalRegPass ? 'text' : 'password'}
                              value={portalRegPass}
                              onChange={(e) => setPortalRegPass(e.target.value)}
                              placeholder="Tu contraseña oficial UNAH"
                              className="w-full pl-3 pr-8 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPortalRegPass((v) => !v)}
                              aria-label={showPortalRegPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              {showPortalRegPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={portalSeparateCampus}
                            onChange={(e) => setPortalSeparateCampus(e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-600 text-sky-600"
                          />
                          <span>Usar usuario o clave distinta en Campus Virtual UNAH</span>
                        </label>
                        <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={savePortalCreds}
                            onChange={(e) => setSavePortalCreds(e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-600 text-sky-600"
                          />
                          <span>Guardar credenciales cifradas para auto-sincronizar</span>
                        </label>
                      </div>

                      {portalSeparateCampus && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Cuenta o Correo @unah.hn (Campus Virtual)
                            </label>
                            <input
                              type="text"
                              value={portalCampusUser}
                              onChange={(e) => setPortalCampusUser(e.target.value)}
                              placeholder="Ej. 20211001234 o nombre@unah.hn"
                              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Contraseña Campus Virtual
                            </label>
                            <div className="relative">
                              <input
                                type={showPortalCampusPass ? 'text' : 'password'}
                                value={portalCampusPass}
                                onChange={(e) => setPortalCampusPass(e.target.value)}
                                placeholder="Solo si es distinta"
                                className="w-full pl-3 pr-8 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPortalCampusPass((v) => !v)}
                                aria-label={showPortalCampusPass ? 'Ocultar clave Campus' : 'Mostrar clave Campus'}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                {showPortalCampusPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {portalOutcome && (
                        <div className="space-y-1.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px]">
                          {portalOutcome.registroSync && (
                            <p
                              className={
                                portalOutcome.registroSync.status === 'synced'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : portalOutcome.registroSync.status === 'invalid_credentials'
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : 'text-amber-700 dark:text-amber-300'
                              }
                            >
                              <strong className="text-slate-900 dark:text-white">Registro UNAH:</strong>{' '}
                              {portalOutcome.registroSync.message}
                            </p>
                          )}
                          {portalOutcome.campusSync && (
                            <p
                              className={
                                portalOutcome.campusSync.status === 'synced'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : portalOutcome.campusSync.status === 'invalid_credentials'
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : 'text-amber-700 dark:text-amber-300'
                              }
                            >
                              <strong className="text-slate-900 dark:text-white">Campus Virtual:</strong>{' '}
                              {portalOutcome.campusSync.message}
                            </p>
                          )}
                          {(portalOutcome.approvedCount > 0 || portalOutcome.inProgressCount > 0) && (
                            <p className="font-semibold text-emerald-700 dark:text-emerald-400 pt-0.5 tabular-nums">
                              Sincronizadas: {portalOutcome.approvedCount} aprobadas y {portalOutcome.inProgressCount} en curso.
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={portalExtracting}
                          className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
                        >
                          {portalExtracting ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Ingresando a Portales UNAH...
                            </>
                          ) : (
                            <>
                              <KeyRound className="w-3.5 h-3.5" />
                              Entrar a Registro y Campus Virtual
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>

              {/* Legal notice */}
              <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>
                  Las calificaciones extraídas respetan estrictamente los datos oficiales de Registro UNAH y Campus Virtual (no se permite edición manual).
                </span>
              </div>

              {/* Target Destination Selector */}
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
                    Destino oficial del reporte:
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Campus Virtual va siempre a Clases en Curso (acumulando hasta Registro ≥65%).
                  </span>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg">
                  <button
                    type="button"
                    onClick={() => handleSwitchTargetInPreview('approved')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      importTargetMode === 'approved'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Aprobadas Oficiales (Registro)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTargetInPreview('in_progress')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      importTargetMode === 'in_progress'
                        ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Clases en Curso (Campus Virtual)
                  </button>
                </div>
              </div>

              {parsedList ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      Se detectaron <strong className="font-mono text-slate-900 dark:text-slate-100">{parsedList.length}</strong> asignaturas ·{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">{selectedToImport.length}</strong> seleccionadas
                    </p>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="max-h-[40vh] overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3">Incluir</th>
                            <th className="py-2.5 px-3">Asignatura</th>
                            <th className="py-2.5 px-3 text-right">UV</th>
                            <th className="py-2.5 px-3">Período (PAC)</th>
                            <th className="py-2.5 px-3">Dificultad</th>
                            <th className="py-2.5 px-3 text-right">
                              {importTargetMode === 'in_progress' ? 'Puntos Acumulados' : 'Nota Oficial'}
                            </th>
                            <th className="py-2.5 px-3">Estado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                          {parsedList.map((row, idx) => {
                            const isPassed = isApprovedRow(row);
                            const canSelect =
                              importTargetMode === 'in_progress'
                                ? isInProgressSelectableRow(row)
                                : isPassed;
                            return (
                              <tr key={`${row.code}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="py-2.5 px-3">
                                  <input
                                    type="checkbox"
                                    checked={row.selected}
                                    disabled={!canSelect}
                                    onChange={() => handleToggleRow(idx)}
                                    className="rounded border-slate-300 dark:border-slate-600 text-slate-900 disabled:opacity-40"
                                  />
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    <span className="font-mono mr-1.5">{row.code}</span>
                                    {row.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {row.matchedExistingCode
                                      ? `Vinculada con ${row.matchedExistingCode}`
                                      : 'Se agregará a tu pensum'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {row.uv}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                  {row.period}
                                </td>
                                <td className="py-2.5 px-3">
                                  <DifficultyText difficulty={row.difficulty} />
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                  {row.grade !== null
                                    ? importTargetMode === 'in_progress'
                                      ? `${row.grade} pts (${row.grade}%)`
                                      : `${row.grade}%`
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  {row.grade === null ? (
                                    <span className="text-slate-400">Sin nota</span>
                                  ) : importTargetMode === 'in_progress' ? (
                                    row.grade >= 65 ? (
                                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                        Aprobada ≥65% · Pasa a Aprobadas
                                      </span>
                                    ) : (
                                      <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                                        Acumulando (faltan {65 - row.grade} pts)
                                      </span>
                                    )
                                  ) : isPassed ? (
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                      Aprobada {row.observation ? `(${row.observation})` : ''}
                                    </span>
                                  ) : (
                                    <span className="font-semibold text-amber-700 dark:text-amber-400">
                                      {row.observation || 'En progreso'}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setParsedList(null)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      Volver atrás
                    </button>
                    <button
                      type="button"
                      disabled={saving || selectedToImport.length === 0}
                      onClick={handleConfirmImport}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg"
                    >
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                      {importTargetMode === 'in_progress'
                        ? `Sincronizar ${selectedToImport.length} Clases en Curso`
                        : `Guardar ${selectedToImport.length} Clases Aprobadas`}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAnalyze} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('paste');
                          setError(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          inputMode === 'paste'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Pegar Reporte Oficial
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('file');
                          setError(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          inputMode === 'file'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Subir PDF / HTML / Captura
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <label htmlFor="campus-period-input" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Período PAC:
                      </label>
                      <input
                        id="campus-period-input"
                        type="text"
                        value={fallbackPeriod}
                        onChange={(e) => setFallbackPeriod(e.target.value)}
                        className="w-32 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={parsing}
                      onClick={() => void handlePasteFromClipboard()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                      Pegar del Portapapeles y Sincronizar
                    </button>
                  </div>

                  {inputMode === 'paste' ? (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="campus-paste-area" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Copia en Registro UNAH o Campus Virtual (<span className="font-mono">Ctrl+A</span>, <span className="font-mono">Ctrl+C</span>) y pega aquí
                        </label>
                        {pastedLineCount > 0 && (
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {pastedLineCount} líneas
                          </span>
                        )}
                      </div>
                      <textarea
                        id="campus-paste-area"
                        rows={6}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder={'Ejemplo de Registro UNAH o Campus Virtual:\nEG011\tESPAÑOL GENERAL\t4\t0800\t2024\t1\t88\tAPR\nMM110\tMATEMÁTICA I\t5\t1100\t2024\t2\t78\tAPR'}
                        className="w-full px-3.5 py-2.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
                      />
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 rounded-xl p-7 cursor-pointer bg-slate-50/70 dark:bg-slate-800/50">
                      <Upload className="w-7 h-7 text-slate-500 dark:text-slate-400" />
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {selectedFile
                          ? selectedFile.name
                          : 'Sube el PDF de tu Historial Académico, página guardada (.html) o captura'}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Soporta PDF, HTML, CSV, TXT, PNG, JPG y WEBP
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,.pdf,.html,.htm,.csv,.txt"
                        className="sr-only"
                        onChange={(e) => {
                          setSelectedFile(e.target.files?.[0] || null);
                          setError(null);
                        }}
                      />
                    </label>
                  )}

                  <label className="flex items-start gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRegister}
                      onChange={(e) => setAutoRegister(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-slate-900"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Sincronizar automáticamente al verificar
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {importTargetMode === 'in_progress'
                          ? 'Guarda tus puntos acumulados en Clases en Curso esperando la aprobación en Registro a partir del 65%.'
                          : 'Filtra clases aprobadas (≥65% / APR) desde Registro UNAH.'}
                      </span>
                    </div>
                  </label>

                  {error && (
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={resetAndClose}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={parsing}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg"
                    >
                      {parsing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Verificando...
                        </>
                      ) : (
                        <>
                          <FileSpreadsheet className="w-4 h-4" />
                          {autoRegister ? 'Verificar y Sincronizar' : 'Previsualizar Reporte'}
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
