import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { DifficultyText } from './DifficultyText';
import type { ImportGradesSummary } from '../services/firestoreService';
import type { CourseRecord, DifficultyLevel } from '../types/academic';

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
  period?: string;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  matchedExistingCode: string;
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
  onSaveCampusGrades: (
    items: GradeImportItem[],
    fallbackPeriodLabel: string,
    detectedCareer?: string
  ) => Promise<ImportGradesSummary>;
  onSaveInProgressGrades: (
    items: GradeImportItem[],
    fallbackPeriodLabel: string,
    detectedCareer?: string
  ) => Promise<ImportGradesSummary>;
}

interface AutoCompletedState {
  summary: ImportGradesSummary;
  registeredRows: ParsedCampusGrade[];
  skippedCount: number;
  detectedCareer: string;
  targetMode: 'approved' | 'in_progress';
  computedPeriodIndex: number;
}

interface ManualRowState {
  courseId: string;
  code: string;
  name: string;
  uv: number;
  difficulty: DifficultyLevel;
  difficultyScore: number;
  difficultyReason: string;
  checked: boolean;
  grade: number;
  period: string;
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

function computeRowsWeightedIndex(rows: Array<{ grade: number | null; uv: number }>): number {
  const totalUv = rows.reduce((s, r) => s + (r.uv || 0), 0);
  if (totalUv <= 0) return 0;
  const weighted = rows.reduce((s, r) => s + (r.grade ?? 0) * (r.uv || 0), 0);
  return weighted / totalUv;
}

export function CampusImportModal({
  isOpen,
  onClose,
  existingCourses,
  onSaveCampusGrades,
  onSaveInProgressGrades,
}: CampusImportModalProps) {
  const [sectionMode, setSectionMode] = useState<'auto' | 'manual'>('auto');
  const [importTargetMode, setImportTargetMode] = useState<'approved' | 'in_progress'>('approved');
  const [inputMode, setInputMode] = useState<'paste' | 'file'>('paste');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fallbackPeriod, setFallbackPeriod] = useState('2026 - III PAC');
  const [autoRegister, setAutoRegister] = useState(true);

  const [statusLoading, setStatusLoading] = useState(false);
  const [portalStatus, setPortalStatus] = useState<UnahStatusResponse | null>(null);

  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectedCareer, setDetectedCareer] = useState('');
  const [parsedList, setParsedList] = useState<ParsedCampusGrade[] | null>(null);
  const [autoCompleted, setAutoCompleted] = useState<AutoCompletedState | null>(null);

  // Manual fallback state
  const [manualSearch, setManualSearch] = useState('');
  const [manualEdits, setManualEdits] = useState<Record<string, { checked: boolean; grade: number; period: string }>>({});
  const [customRows, setCustomRows] = useState<ManualRowState[]>([]);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newUv, setNewUv] = useState(4);
  const [newGrade, setNewGrade] = useState(80);
  const [newPeriod, setNewPeriod] = useState('2026 - III PAC');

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
      void checkUnahStatus();
    }
  }, [isOpen, checkUnahStatus]);

  const pastedLineCount = useMemo(() => {
    if (!rawText.trim()) return 0;
    return rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0).length;
  }, [rawText]);

  const pendingCourses = useMemo(
    () => existingCourses.filter((c) => !c.approved),
    [existingCourses]
  );

  const filteredPendingManual = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return pendingCourses.filter(
      (c) =>
        !q ||
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q)
    );
  }, [pendingCourses, manualSearch]);

  const minAllowedGrade = importTargetMode === 'in_progress' ? 1 : 65;

  const manualSelectedItems = useMemo(() => {
    const minG = importTargetMode === 'in_progress' ? 1 : 65;
    const fromPensum: GradeImportItem[] = pendingCourses
      .filter((c) => manualEdits[c.id]?.checked)
      .map((c) => {
        const edit = manualEdits[c.id];
        return {
          code: c.code,
          name: c.name,
          grade: Math.min(100, Math.max(minG, Math.round(edit?.grade ?? 75))),
          uv: c.uv,
          period: edit?.period || fallbackPeriod,
          difficulty: c.difficulty,
          difficultyScore: c.difficultyScore,
          difficultyReason: c.difficultyReason,
          matchedExistingCode: c.code,
        };
      });

    const fromCustom: GradeImportItem[] = customRows
      .filter((r) => r.checked)
      .map((r) => ({
        code: r.code,
        name: r.name,
        grade: Math.min(100, Math.max(minG, Math.round(r.grade))),
        uv: r.uv,
        period: r.period || fallbackPeriod,
        difficulty: r.difficulty,
        difficultyScore: r.difficultyScore,
        difficultyReason: r.difficultyReason,
        matchedExistingCode: '',
      }));

    return [...fromPensum, ...fromCustom];
  }, [pendingCourses, manualEdits, customRows, fallbackPeriod, importTargetMode]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setError(null);
    setParsedList(null);
    setAutoCompleted(null);
    setDetectedCareer('');
    setRawText('');
    setSelectedFile(null);
    setManualEdits({});
    setCustomRows([]);
    setSectionMode('auto');
    onClose();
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
        throw new Error(data.error || 'No se pudieron leer las calificaciones.');
      }

      const careerFromDoc = String(data.detectedCareer || '').trim();
      setDetectedCareer(careerFromDoc);

      const rows: ParsedCampusGrade[] = (data.grades || []).map(
        (g: Omit<ParsedCampusGrade, 'selected'>) => {
          const selectable =
            importTargetMode === 'in_progress'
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
        if (importTargetMode === 'in_progress') {
          const uniqueInProgress = deduplicateInProgressRows(rows);
          const skippedCount = rows.filter((r) => !isInProgressSelectableRow(r)).length;

          if (uniqueInProgress.length === 0) {
            setParsedList(rows);
            setError(
              'Se leyó el documento pero no se encontraron notas numéricas para calcular el índice del período.'
            );
            return;
          }

          const summary = await onSaveInProgressGrades(
            uniqueInProgress.map((r) => ({
              code: r.code,
              name: r.name,
              grade: r.grade as number,
              uv: r.uv,
              period: r.period || fallbackPeriod,
              difficulty: r.difficulty,
              difficultyScore: r.difficultyScore,
              difficultyReason: r.difficultyReason,
              matchedExistingCode: r.matchedExistingCode,
            })),
            fallbackPeriod,
            careerFromDoc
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
            'Se leyó el documento pero no se encontraron clases aprobadas (nota ≥ 65% o estado APR). Cambia a "Período en Curso" si quieres calcular el índice anticipado.'
          );
          return;
        }

        const summary = await onSaveCampusGrades(
          uniqueApproved.map((r) => ({
            code: r.code,
            name: r.name,
            grade: r.grade as number,
            uv: r.uv,
            period: r.period || fallbackPeriod,
            difficulty: r.difficulty,
            difficultyScore: r.difficultyScore,
            difficultyReason: r.difficultyReason,
            matchedExistingCode: r.matchedExistingCode,
          })),
          fallbackPeriod,
          careerFromDoc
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
        'Copia y pega la tabla de tu Historial Académico del Sistema de Registro UNAH o Campus Virtual.'
      );
      return;
    }
    if (inputMode === 'file' && !selectedFile) {
      setError(
        'Selecciona el PDF, página HTML guardada (.html), CSV o captura de pantalla de tu Historial UNAH.'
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
      setError('Tu navegador no permite leer el portapapeles directamente. Pega con Ctrl+V en el cuadro.');
      return;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || clipText.trim().length < 5) {
        setError('El portapapeles está vacío o no contiene texto del historial UNAH.');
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

  const handleRowChange = (
    idx: number,
    patch: Partial<Pick<ParsedCampusGrade, 'grade' | 'uv' | 'period'>>
  ) => {
    if (!parsedList) return;
    const next = [...parsedList];
    const updated = { ...next[idx], ...patch };
    if ('grade' in patch) {
      updated.selected =
        importTargetMode === 'in_progress'
          ? isInProgressSelectableRow(updated)
          : updated.grade !== null && updated.grade >= 65;
    }
    next[idx] = updated;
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
          period: r.period || fallbackPeriod,
          difficulty: r.difficulty,
          difficultyScore: r.difficultyScore,
          difficultyReason: r.difficultyReason,
          matchedExistingCode: r.matchedExistingCode,
        })),
        fallbackPeriod,
        detectedCareer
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
      setError(err instanceof Error ? err.message : 'No se pudieron guardar las notas.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomManualRow = () => {
    const cleanCode = newCode.trim().toUpperCase().slice(0, 24);
    const cleanName = newName.trim().slice(0, 160);
    if (cleanCode.length < 2 || cleanName.length < 2) {
      setError('Ingresa el código y el nombre completo de la asignatura para agregarla.');
      return;
    }
    setError(null);
    setCustomRows((prev) => [
      ...prev,
      {
        courseId: `custom-${cleanCode}-${Date.now()}`,
        code: cleanCode,
        name: cleanName,
        uv: Math.min(12, Math.max(1, Math.round(newUv || 4))),
        difficulty: 'media',
        difficultyScore: 5,
        difficultyReason: 'Registrada manualmente por el estudiante.',
        checked: true,
        grade: Math.min(100, Math.max(minAllowedGrade, Math.round(newGrade || 75))),
        period: newPeriod.trim() || fallbackPeriod,
      },
    ]);
    setNewCode('');
    setNewName('');
  };

  const handleSaveManualBatch = async () => {
    if (manualSelectedItems.length === 0) {
      setError('Marca al menos una clase para guardar.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saveFn =
        importTargetMode === 'in_progress' ? onSaveInProgressGrades : onSaveCampusGrades;
      const summary = await saveFn(manualSelectedItems, fallbackPeriod);
      const registeredRows: ParsedCampusGrade[] = manualSelectedItems.map((m) => ({
        code: m.code,
        name: m.name,
        grade: m.grade,
        uv: m.uv,
        period: m.period || fallbackPeriod,
        observation: importTargetMode === 'in_progress' ? 'PARCIAL' : 'MANUAL',
        difficulty: m.difficulty,
        difficultyScore: m.difficultyScore,
        difficultyReason: m.difficultyReason,
        matchedExistingCode: m.matchedExistingCode,
        selected: true,
      }));
      setAutoCompleted({
        summary,
        registeredRows,
        skippedCount: 0,
        detectedCareer: '',
        targetMode: importTargetMode,
        computedPeriodIndex: computeRowsWeightedIndex(registeredRows),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar las notas manuales.');
    } finally {
      setSaving(false);
    }
  };

  const bothSystemsDown = portalStatus !== null && !portalStatus.anyOnline;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="campus-import-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="campus-import-title" className="text-lg font-bold text-slate-900">
              Actualizar y Verificar Clases Aprobadas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verifica el estado de Sistema de Registro y Campus Virtual UNAH o registra tus clases manualmente si hay caída del sistema.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Cerrar"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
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
                    ? 'bg-indigo-50 border-indigo-200'
                    : 'bg-emerald-50 border-emerald-200'
                }`}
              >
                <CheckCircle2
                  className={`w-6 h-6 shrink-0 mt-0.5 ${
                    autoCompleted.targetMode === 'in_progress'
                      ? 'text-indigo-700'
                      : 'text-emerald-700'
                  }`}
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3
                    className={`text-sm font-bold ${
                      autoCompleted.targetMode === 'in_progress'
                        ? 'text-indigo-950'
                        : 'text-emerald-950'
                    }`}
                  >
                    {autoCompleted.targetMode === 'in_progress'
                      ? `Período en curso actualizado: índice anticipado ${autoCompleted.computedPeriodIndex.toFixed(2)}%`
                      : `Actualización completada: ${autoCompleted.summary.totalSaved} clases aprobadas guardadas`}
                  </h3>
                  <p
                    className={`text-xs leading-relaxed tabular-nums ${
                      autoCompleted.targetMode === 'in_progress'
                        ? 'text-indigo-900'
                        : 'text-emerald-900'
                    }`}
                  >
                    Se registraron <strong>{autoCompleted.summary.totalSaved} clases</strong> ({autoCompleted.summary.totalUvSaved} UV):{' '}
                    <strong>{autoCompleted.summary.updatedCount}</strong> actualizadas en tu pensum y{' '}
                    <strong>{autoCompleted.summary.createdCount}</strong> agregadas.
                    {autoCompleted.skippedCount > 0 && (
                      <span>
                        {' '}Se omitieron {autoCompleted.skippedCount} filas sin nota válida o repetidas.
                      </span>
                    )}
                    {autoCompleted.detectedCareer && (
                      <span> · Carrera detectada: {autoCompleted.detectedCareer}.</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="max-h-[42vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3">Código</th>
                        <th className="py-2.5 px-3">Asignatura</th>
                        <th className="py-2.5 px-3 text-right">UV</th>
                        <th className="py-2.5 px-3">Período (PAC)</th>
                        <th className="py-2.5 px-3">Dificultad</th>
                        <th className="py-2.5 px-3 text-right">Nota</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {autoCompleted.registeredRows.map((row, idx) => (
                        <tr key={`${row.code}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {row.code}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">{row.name}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {row.uv}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {row.period}
                          </td>
                          <td className="py-2.5 px-3">
                            <DifficultyText difficulty={row.difficulty} showIcon={false} />
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                            {row.grade}%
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
                    setManualEdits({});
                    setCustomRows([]);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Actualizar otros registros
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  <Check className="w-4 h-4" />
                  Listo, Ver Mis Notas
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Live UNAH Portal Connectivity Check Bar */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">
                    Estado en vivo de portales UNAH
                  </p>
                  <button
                    type="button"
                    disabled={statusLoading}
                    onClick={() => void checkUnahStatus()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-60 rounded-md transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
                    {statusLoading ? 'Verificando portales...' : 'Volver a verificar'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Registro UNAH Card */}
                  <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Sistema de Registro UNAH
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          {statusLoading
                            ? 'Comprobando conexión...'
                            : portalStatus?.registro.message || 'Estado pendiente'}
                        </p>
                      </div>
                      {!statusLoading && portalStatus && (
                        portalStatus.registro.online ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-label="En línea" />
                        ) : (
                          <WifiOff className="w-4 h-4 text-rose-600 shrink-0" aria-label="Sin respuesta" />
                        )
                      )}
                    </div>
                    <a
                      href={HISTORIAL_ACADEMICO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        portalStatus && !portalStatus.registro.online
                          ? 'text-slate-500 bg-slate-100 border border-slate-200 hover:bg-slate-200'
                          : 'text-white bg-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      <span>Abrir Historial en Registro</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  {/* Campus Virtual Card */}
                  <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Campus Virtual UNAH (Moodle)
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                          {statusLoading
                            ? 'Comprobando conexión...'
                            : portalStatus?.campus.message || 'Estado pendiente'}
                        </p>
                      </div>
                      {!statusLoading && portalStatus && (
                        portalStatus.campus.online ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-label="En línea" />
                        ) : (
                          <WifiOff className="w-4 h-4 text-rose-600 shrink-0" aria-label="Sin respuesta" />
                        )
                      )}
                    </div>
                    <a
                      href={CAMPUS_VIRTUAL_GRADES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>Abrir Campus Virtual</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                {bothSystemsDown && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="text-xs text-amber-950">
                        <p className="font-semibold">
                          El sistema de la universidad parece estar caído o sin respuesta en este momento.
                        </p>
                        <p className="text-amber-800 mt-0.5">
                          Puedes registrar tus clases aprobadas manualmente ahora o subir un PDF/HTML guardado previamente.
                        </p>
                      </div>
                    </div>
                    {sectionMode !== 'manual' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSectionMode('manual');
                          setError(null);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg whitespace-nowrap"
                      >
                        Cambiar a Registro Manual
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Mode Switcher: Automatic Portal Verification vs Manual Fallback */}
              {!parsedList && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setSectionMode('auto');
                        setError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        sectionMode === 'auto'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Verificar con Registro / Campus
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSectionMode('manual');
                        setError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        sectionMode === 'manual'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Registro Manual (Respaldo)
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="campus-period-input"
                      className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                    >
                      Período PAC:
                    </label>
                    <input
                      id="campus-period-input"
                      type="text"
                      value={fallbackPeriod}
                      onChange={(e) => setFallbackPeriod(e.target.value)}
                      placeholder="2026 - III PAC"
                      className="w-36 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>
              )}

              {/* Target Destination Selector: Official Approved vs Current In-Progress Period */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-800">
                  Destino de las calificaciones:
                </span>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => handleSwitchTargetInPreview('approved')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      importTargetMode === 'approved'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aprobadas Oficiales (≥65%)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTargetInPreview('in_progress')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      importTargetMode === 'in_progress'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Período en Curso (Calcular Índice Anticipado)
                  </button>
                </div>
              </div>

              {parsedList ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-600 tabular-nums">
                      Se detectaron <strong className="font-mono text-slate-900">{parsedList.length}</strong> asignaturas ·{' '}
                      <strong className="font-mono text-emerald-700">{selectedToImport.length}</strong> seleccionadas
                      {importTargetMode === 'in_progress' && selectedToImport.length > 0 && (
                        <span>
                          {' '}· Índice anticipado:{' '}
                          <strong className="font-mono text-indigo-700">
                            {computeRowsWeightedIndex(selectedToImport).toFixed(2)}%
                          </strong>
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="max-h-[40vh] overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3">Guardar</th>
                            <th className="py-2.5 px-3">Asignatura</th>
                            <th className="py-2.5 px-3 text-right">UV</th>
                            <th className="py-2.5 px-3">Período (PAC)</th>
                            <th className="py-2.5 px-3">Dificultad</th>
                            <th className="py-2.5 px-3 text-right">Nota (%)</th>
                            <th className="py-2.5 px-3">Estado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {parsedList.map((row, idx) => {
                            const isPassed = isApprovedRow(row);
                            const canSelect =
                              importTargetMode === 'in_progress'
                                ? isInProgressSelectableRow(row)
                                : isPassed;
                            return (
                              <tr key={`${row.code}-${idx}`} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-3">
                                  <input
                                    type="checkbox"
                                    checked={row.selected}
                                    disabled={!canSelect}
                                    onChange={() => handleToggleRow(idx)}
                                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 disabled:opacity-40"
                                  />
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-900">
                                    <span className="font-mono mr-1.5">{row.code}</span>
                                    {row.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {row.matchedExistingCode
                                      ? `Vinculada con ${row.matchedExistingCode} en tu pensum`
                                      : 'Se agregará a tu registro académico'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <input
                                    type="number"
                                    min={1}
                                    max={12}
                                    value={row.uv}
                                    onChange={(e) =>
                                      handleRowChange(idx, {
                                        uv: Math.min(12, Math.max(1, Number(e.target.value) || 4)),
                                      })
                                    }
                                    className="w-12 px-1.5 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded"
                                  />
                                </td>
                                <td className="py-2.5 px-3">
                                  <input
                                    type="text"
                                    value={row.period}
                                    onChange={(e) =>
                                      handleRowChange(idx, { period: e.target.value })
                                    }
                                    className="w-28 px-2 py-1 text-xs border border-slate-300 rounded"
                                  />
                                </td>
                                <td className="py-2.5 px-3">
                                  <DifficultyText difficulty={row.difficulty} />
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    value={row.grade ?? ''}
                                    placeholder="—"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const num = Number(val);
                                      const valid = !Number.isNaN(num) && val.trim() !== '';
                                      handleRowChange(idx, {
                                        grade: valid
                                          ? Math.min(100, Math.max(0, Math.round(num)))
                                          : null,
                                      });
                                    }}
                                    className="w-16 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded"
                                  />
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  {row.grade === null ? (
                                    <span className="text-slate-400">
                                      {row.observation || 'Sin nota'}
                                    </span>
                                  ) : isPassed ? (
                                    <span className="font-semibold text-emerald-700">
                                      Aprobada {row.observation ? `(${row.observation})` : ''}
                                    </span>
                                  ) : (
                                    <span className="font-semibold text-rose-700">
                                      {row.observation || 'Menor a 65%'}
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
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setParsedList(null)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
                    >
                      Volver atrás
                    </button>
                    <button
                      type="button"
                      disabled={saving || selectedToImport.length === 0}
                      onClick={handleConfirmImport}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                      {importTargetMode === 'in_progress'
                        ? `Calcular con ${selectedToImport.length} Clases en Curso`
                        : `Guardar ${selectedToImport.length} Clases Aprobadas`}
                    </button>
                  </div>
                </div>
              ) : sectionMode === 'auto' ? (
                <form onSubmit={handleAnalyze} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('paste');
                          setError(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          inputMode === 'paste'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Pegar Tabla (Ctrl+V)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('file');
                          setError(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          inputMode === 'file'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Subir PDF / HTML / Captura
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={parsing}
                      onClick={() => void handlePasteFromClipboard()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-amber-700" />
                      Pegar del Portapapeles y Verificar
                    </button>
                  </div>

                  {inputMode === 'paste' ? (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="campus-paste-area"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Copia en Registro UNAH o Campus Virtual (<span className="font-mono">Ctrl+A</span>, <span className="font-mono">Ctrl+C</span>) y pega aquí
                        </label>
                        {pastedLineCount > 0 && (
                          <span className="text-[11px] font-mono tabular-nums text-slate-500">
                            {pastedLineCount} líneas detectadas
                          </span>
                        )}
                      </div>
                      <textarea
                        id="campus-paste-area"
                        rows={6}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder={'Ejemplo directo de Registro UNAH (HistorialEstudiante.aspx):\nEG011\tESPAÑOL GENERAL\t4\t0800\t2024\t1\t88\tAPR\nMM110\tMATEMÁTICA I\t5\t1100\t2024\t2\t78\tAPR'}
                        className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 hover:border-slate-400 rounded-xl p-7 cursor-pointer bg-slate-50/70">
                      <Upload className="w-7 h-7 text-slate-500" aria-hidden="true" />
                      <span className="text-sm font-semibold text-slate-800">
                        {selectedFile
                          ? selectedFile.name
                          : 'Sube el PDF de tu Historial Académico, página guardada (.html) o captura'}
                      </span>
                      <span className="text-xs text-slate-500">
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

                  <label className="flex items-start gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRegister}
                      onChange={(e) => setAutoRegister(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-xs font-semibold text-slate-900">
                        {importTargetMode === 'in_progress'
                          ? 'Guardar notas del período en curso y calcular índice automáticamente'
                          : 'Registrar notas aprobadas automáticamente al verificar'}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {importTargetMode === 'in_progress'
                          ? 'Lee todas las notas parciales o finales (0–100%) para calcular tu índice del período antes de Registro.'
                          : 'Filtra clases aprobadas (≥65% / APR), omite RPB/NSP/ABD y actualiza tu registro al instante.'}
                      </span>
                    </div>
                  </label>

                  {error && (
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSectionMode('manual');
                        setError(null);
                      }}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2"
                    >
                      ¿Sistema caído? Registrar manualmente
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={resetAndClose}
                        className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={parsing}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg"
                      >
                        {parsing ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Verificando y guardando...
                          </>
                        ) : (
                          <>
                            <FileSpreadsheet className="w-4 h-4" />
                            {autoRegister
                              ? importTargetMode === 'in_progress'
                                ? 'Verificar y Calcular Índice'
                                : 'Verificar y Registrar Aprobadas'
                              : 'Verificar y Previsualizar'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                /* Manual Fallback Registration Mode */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-600">
                      {importTargetMode === 'in_progress'
                        ? 'Marca tus clases en curso e ingresa su nota parcial (1%–100%) para calcular tu índice antes de Registro.'
                        : 'Marca las clases que ya aprobaste e ingresa su nota (65%–100%).'}
                    </p>
                    {pendingCourses.length > 0 && (
                      <input
                        type="search"
                        value={manualSearch}
                        onChange={(e) => setManualSearch(e.target.value)}
                        placeholder="Filtrar clase pendiente..."
                        className="w-56 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    )}
                  </div>

                  {pendingCourses.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="max-h-[30vh] overflow-y-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 sticky top-0">
                            <tr>
                              <th className="py-2 px-3">
                                {importTargetMode === 'in_progress' ? 'En Curso' : 'Aprobada'}
                              </th>
                              <th className="py-2 px-3">Asignatura</th>
                              <th className="py-2 px-3 text-right">UV</th>
                              <th className="py-2 px-3">Período</th>
                              <th className="py-2 px-3 text-right">Nota (%)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {filteredPendingManual.map((c) => {
                              const state = manualEdits[c.id] || {
                                checked: false,
                                grade: 80,
                                period: fallbackPeriod,
                              };
                              return (
                                <tr key={c.id} className="hover:bg-slate-50/70">
                                  <td className="py-2 px-3">
                                    <input
                                      type="checkbox"
                                      checked={state.checked}
                                      onChange={(e) =>
                                        setManualEdits((prev) => ({
                                          ...prev,
                                          [c.id]: { ...state, checked: e.target.checked },
                                        }))
                                      }
                                      className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <span className="font-mono font-semibold text-slate-900 mr-1.5">
                                      {c.code}
                                    </span>
                                    <span className="text-slate-700">{c.name}</span>
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                    {c.uv}
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      value={state.period}
                                      onChange={(e) =>
                                        setManualEdits((prev) => ({
                                          ...prev,
                                          [c.id]: {
                                            ...state,
                                            checked: true,
                                            period: e.target.value,
                                          },
                                        }))
                                      }
                                      className="w-28 px-2 py-1 text-xs border border-slate-300 rounded"
                                    />
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <input
                                      type="number"
                                      min={minAllowedGrade}
                                      max={100}
                                      value={state.grade}
                                      onChange={(e) =>
                                        setManualEdits((prev) => ({
                                          ...prev,
                                          [c.id]: {
                                            ...state,
                                            checked: true,
                                            grade: Math.min(
                                              100,
                                              Math.max(
                                                minAllowedGrade,
                                                Number(e.target.value) || minAllowedGrade
                                              )
                                            ),
                                          },
                                        }))
                                      }
                                      className="w-16 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded"
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Quick Add Manual Course Row */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-800">
                      Agregar otra asignatura manualmente
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                      <input
                        type="text"
                        value={newCode}
                        onChange={(e) => setNewCode(e.target.value)}
                        placeholder="Código (MM-110)"
                        className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Nombre de la clase"
                        className="sm:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={newUv}
                        onChange={(e) => setNewUv(Number(e.target.value) || 4)}
                        placeholder="UV"
                        aria-label="UV"
                        className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="number"
                        min={minAllowedGrade}
                        max={100}
                        value={newGrade}
                        onChange={(e) => setNewGrade(Number(e.target.value) || 75)}
                        placeholder="Nota %"
                        aria-label="Nota"
                        className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomManualRow}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="manual-new-period" className="text-[11px] text-slate-600">
                        Período para nueva clase:
                      </label>
                      <input
                        id="manual-new-period"
                        type="text"
                        value={newPeriod}
                        onChange={(e) => setNewPeriod(e.target.value)}
                        className="w-32 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                      />
                    </div>

                    {customRows.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 space-y-1">
                        {customRows.map((row) => (
                          <div
                            key={row.courseId}
                            className="flex items-center justify-between text-xs bg-white px-3 py-1.5 rounded border border-slate-200"
                          >
                            <span>
                              <strong className="font-mono mr-1.5">{row.code}</strong>
                              {row.name} ({row.uv} UV · {row.period})
                            </span>
                            <div className="flex items-center gap-3">
                              <span className="font-mono font-bold text-emerald-700 tabular-nums">
                                {row.grade}%
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomRows((prev) =>
                                    prev.filter((r) => r.courseId !== row.courseId)
                                  )
                                }
                                className="text-rose-600 hover:text-rose-800"
                              >
                                Quitar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {error && (
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={resetAndClose}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={saving || manualSelectedItems.length === 0}
                      onClick={handleSaveManualBatch}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                      {importTargetMode === 'in_progress'
                        ? `Calcular con ${manualSelectedItems.length} Clases en Curso`
                        : `Guardar ${manualSelectedItems.length} Clases Aprobadas`}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
