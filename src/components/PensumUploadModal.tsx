import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Building2,
  Check,
  FileText,
  Loader2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { SAMPLE_PENSUMS, type SampleCourseSeed } from '../data/samplePensums';
import { searchUnahFaculties } from '../services/unahFacultyService';
import type { DifficultyLevel } from '../types/academic';
import { DifficultyText } from './DifficultyText';
import { FacultyEmblem } from './FacultyEmblem';
import { UnahFacultySearchPanel } from './UnahFacultySearchPanel';

interface PensumUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasExistingCourses: boolean;
  initialCareerName?: string;
  initialFacultyName?: string;
  initialFacultyImageUrl?: string;
  onSaveCourses: (
    courses: SampleCourseSeed[],
    detectedCareer: string,
    replaceExisting: boolean,
    facultyInfo?: {
      facultyName: string;
      facultyImageUrl: string;
    }
  ) => Promise<void>;
}

type UploadMode = 'file' | 'text' | 'template' | 'faculty';

export function PensumUploadModal({
  isOpen,
  onClose,
  hasExistingCourses,
  initialCareerName = '',
  initialFacultyName = '',
  initialFacultyImageUrl = '',
  onSaveCourses,
}: PensumUploadModalProps) {
  const [mode, setMode] = useState<UploadMode>('file');
  const [lastPensumMode, setLastPensumMode] = useState<'file' | 'text' | 'template'>('file');
  const [careerHint, setCareerHint] = useState(initialCareerName);
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewCourses, setPreviewCourses] = useState<SampleCourseSeed[] | null>(null);
  const [detectedCareer, setDetectedCareer] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);

  const [selectedFacultyName, setSelectedFacultyName] = useState(initialFacultyName);
  const [selectedFacultyImageUrl, setSelectedFacultyImageUrl] = useState(initialFacultyImageUrl);
  const [manualFacultyPicked, setManualFacultyPicked] = useState(false);
  const [matchingFaculty, setMatchingFaculty] = useState(false);
  const [showFacultySearchInPreview, setShowFacultySearchInPreview] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCareerHint((prev) => prev || initialCareerName);
      if (!manualFacultyPicked) {
        setSelectedFacultyName(initialFacultyName);
        setSelectedFacultyImageUrl(initialFacultyImageUrl);
      }
    }
  }, [isOpen, initialCareerName, initialFacultyName, initialFacultyImageUrl, manualFacultyPicked]);

  if (!isOpen) return null;

  const resetPreview = () => {
    setPreviewCourses(null);
    setShowFacultySearchInPreview(false);
    setError(null);
  };

  const autoMatchFacultyForCareer = async (careerLabel: string, fallbackFacultyName?: string) => {
    if (manualFacultyPicked && selectedFacultyImageUrl) return;
    const hint = (fallbackFacultyName || careerLabel || '').trim();
    if (!hint) return;

    setMatchingFaculty(true);
    try {
      const resp = await searchUnahFaculties({ career: hint });
      const rec =
        (resp.recommendedId && resp.faculties.find((f) => f.id === resp.recommendedId)) ||
        resp.faculties.find((f) => f.id !== 'registro-unah');
      if (rec) {
        setSelectedFacultyName(fallbackFacultyName || rec.name);
        setSelectedFacultyImageUrl(rec.imageUrl);
      }
    } catch {
      if (fallbackFacultyName && !selectedFacultyName) {
        setSelectedFacultyName(fallbackFacultyName);
      }
    } finally {
      setMatchingFaculty(false);
    }
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIndex = result.indexOf(',');
        resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.readAsDataURL(file);
    });

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'file' && !selectedFile) {
      setError('Selecciona un archivo PDF, imagen, CSV o TXT de tu pensum.');
      return;
    }
    if (mode === 'text' && rawText.trim().length < 10) {
      setError('Pega el listado de asignaturas o texto del pensum para analizarlo.');
      return;
    }

    setAnalyzing(true);
    try {
      let fileBase64: string | undefined;
      let mimeType: string | undefined;

      if (mode === 'file' && selectedFile) {
        fileBase64 = await fileToBase64(selectedFile);
        mimeType = selectedFile.type || 'application/pdf';
        if (selectedFile.name.toLowerCase().endsWith('.csv')) mimeType = 'text/csv';
        if (selectedFile.name.toLowerCase().endsWith('.txt')) mimeType = 'text/plain';
      }

      const response = await fetch('/api/pensum/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64,
          mimeType,
          rawText: mode === 'text' ? rawText : undefined,
          careerHint: careerHint.trim() || undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Error al analizar el pensum.');
      }

      const resolvedCareer = data.careerName || careerHint || 'Carrera UNAH';
      setDetectedCareer(resolvedCareer);
      setPreviewCourses(data.courses || []);
      void autoMatchFacultyForCareer(resolvedCareer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error al procesar el pensum.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectTemplate = (templateId: string) => {
    const found = SAMPLE_PENSUMS.find((t) => t.id === templateId);
    if (!found) return;
    setError(null);
    setDetectedCareer(found.careerName);
    setPreviewCourses(found.courses.map((c) => ({ ...c })));
    void autoMatchFacultyForCareer(found.careerName, found.faculty);
  };

  const handleDifficultyOverride = (index: number, difficulty: DifficultyLevel) => {
    if (!previewCourses) return;
    const next = [...previewCourses];
    next[index] = {
      ...next[index],
      difficulty,
      difficultyScore: difficulty === 'facil' ? 2 : difficulty === 'dificil' ? 8 : 5,
    };
    setPreviewCourses(next);
  };

  const handleRemoveFromPreview = (index: number) => {
    if (!previewCourses) return;
    setPreviewCourses(previewCourses.filter((_, i) => i !== index));
  };

  const handleConfirmSave = async () => {
    if (!previewCourses || previewCourses.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const hasFacultyData =
        selectedFacultyName.trim().length > 0 || selectedFacultyImageUrl.trim().length > 0;
      await onSaveCourses(
        previewCourses,
        detectedCareer,
        replaceExisting,
        hasFacultyData
          ? {
              facultyName: selectedFacultyName.trim(),
              facultyImageUrl: selectedFacultyImageUrl.trim(),
            }
          : undefined
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar el pensum en la nube.');
    } finally {
      setSaving(false);
    }
  };

  const switchMode = (nextMode: UploadMode) => {
    setMode(nextMode);
    if (nextMode !== 'faculty') {
      setLastPensumMode(nextMode);
    }
    resetPreview();
  };

  const easyCount = previewCourses?.filter((c) => c.difficulty === 'facil').length ?? 0;
  const mediumCount = previewCourses?.filter((c) => c.difficulty === 'media').length ?? 0;
  const hardCount = previewCourses?.filter((c) => c.difficulty === 'dificil').length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pensum-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="pensum-modal-title" className="text-lg font-bold text-slate-900">
              Subir e Identificar Pensum UNAH
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Extrae tus asignaturas, clasifica su dificultad y asocia tu facultad y logo oficial desde la UNAH.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {!previewCourses ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => switchMode('file')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      mode === 'file'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Subir PDF o Imagen
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('text')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      mode === 'text'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Pegar Listado de Clases
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('template')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      mode === 'template'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Plantillas UNAH
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('faculty')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      mode === 'faculty'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Facultad y Logo UNAH
                  </button>
                </div>

                {mode !== 'faculty' && (selectedFacultyName || selectedFacultyImageUrl) && (
                  <button
                    type="button"
                    onClick={() => switchMode('faculty')}
                    className="inline-flex items-center gap-2 text-xs text-slate-700 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 whitespace-nowrap shrink-0"
                  >
                    <FacultyEmblem
                      imageUrl={selectedFacultyImageUrl}
                      facultyName={selectedFacultyName}
                      sizeClass="w-5 h-5 rounded"
                      iconClass="w-3 h-3"
                    />
                    <span className="max-w-[200px] truncate font-medium">
                      {selectedFacultyName || 'Facultad seleccionada'}
                    </span>
                  </button>
                )}
              </div>

              {mode === 'faculty' ? (
                <div className="space-y-4">
                  <div className="text-xs text-slate-600">
                    Busca tu facultad en el Sistema de Registro y Portal de Facultades de la UNAH para obtener automáticamente su logo oficial antes de cargar tu pensum.
                  </div>
                  <UnahFacultySearchPanel
                    careerHint={careerHint || detectedCareer}
                    selectedFacultyName={selectedFacultyName}
                    selectedFacultyImageUrl={selectedFacultyImageUrl}
                    onSelectFaculty={(facName, facImgUrl) => {
                      setSelectedFacultyName(facName);
                      setSelectedFacultyImageUrl(facImgUrl);
                      setManualFacultyPicked(true);
                    }}
                    actionButtonLabel="Continuar a Cargar Pensum"
                    onActionAfterSelect={() => setMode(lastPensumMode)}
                  />
                </div>
              ) : mode === 'template' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {SAMPLE_PENSUMS.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <BookMarked className="w-3.5 h-3.5 text-slate-700" aria-hidden="true" />
                          <span>{tpl.faculty}</span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900">{tpl.careerName}</h3>
                        <p className="text-xs text-slate-600 tabular-nums">
                          {tpl.courses.length} asignaturas · {tpl.totalUv} UV incluidas · Requisitos y dificultad clasificados
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectTemplate(tpl.id)}
                        className="w-full py-2 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        Revisar y Cargar Plantilla
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <form onSubmit={handleAnalyze} className="space-y-4">
                  <div>
                    <label
                      htmlFor="career-hint"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Nombre de tu carrera (opcional)
                    </label>
                    <input
                      id="career-hint"
                      type="text"
                      value={careerHint}
                      onChange={(e) => setCareerHint(e.target.value)}
                      placeholder="Ej. Ingeniería en Sistemas, Pedagogía, Derecho, Medicina..."
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>

                  {mode === 'file' ? (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Documento o captura del Pensum (PDF, JPG, PNG, CSV o TXT)
                      </label>
                      <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 hover:border-slate-400 rounded-xl p-8 cursor-pointer bg-slate-50/70 transition-colors">
                        <Upload className="w-7 h-7 text-slate-500" aria-hidden="true" />
                        <span className="text-sm font-semibold text-slate-800 text-center">
                          {selectedFile ? selectedFile.name : 'Haz clic para seleccionar tu pensum'}
                        </span>
                        <span className="text-xs text-slate-500 text-center">
                          {selectedFile
                            ? `${(selectedFile.size / 1024).toFixed(0)} KB · Listo para analizar`
                            : 'Soporta plan de estudios en PDF, foto o captura de Registro UNAH'}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,image/png,image/jpeg,image/webp,.csv,.txt"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            setSelectedFile(f);
                            setError(null);
                          }}
                        />
                      </label>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="pensum-raw-text"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Pega el texto de tu plan de estudios o historial de clases
                      </label>
                      <textarea
                        id="pensum-raw-text"
                        rows={8}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder={'Ejemplo:\nEG-011 Español General 4 UV\nMM-110 Matemática I 5 UV\nMM-201 Cálculo I 5 UV (Req: MM-110, MM-111)\nIS-310 Algoritmos y Estructuras de Datos 4 UV (Req: IS-210)'}
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={analyzing}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      {analyzing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Analizando clases y dificultades...
                        </>
                      ) : (
                        <>
                          <FileText className="w-4 h-4" />
                          Analizar Pensum
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200">
                <div className="min-w-[220px] flex-1">
                  <label className="block text-xs text-slate-500">Carrera detectada</label>
                  <input
                    type="text"
                    value={detectedCareer}
                    onChange={(e) => setDetectedCareer(e.target.value)}
                    className="mt-0.5 w-full max-w-md text-base font-bold text-slate-900 bg-transparent border-b border-slate-300 focus:border-slate-900 focus:outline-none pb-0.5"
                  />
                </div>

                <div className="flex items-center gap-4 text-xs tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {previewCourses.length} clases
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-emerald-700 font-semibold">{easyCount} Fáciles</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-amber-700 font-semibold">{mediumCount} Medias</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-rose-700 font-semibold">{hardCount} Difíciles</span>
                </div>
              </div>

              {/* Faculty & Official UNAH Logo Bar inside Preview */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FacultyEmblem
                      imageUrl={selectedFacultyImageUrl}
                      facultyName={selectedFacultyName}
                      careerName={detectedCareer}
                      sizeClass="w-12 h-12 rounded-lg"
                      iconClass="w-5 h-5"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">
                        {matchingFaculty
                          ? 'Buscando facultad y logo en UNAH...'
                          : 'Facultad y logo oficial (UNAH)'}
                      </p>
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {selectedFacultyName || 'Sin facultad asignada'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFacultySearchInPreview((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {showFacultySearchInPreview ? 'Ocultar buscador UNAH' : 'Buscar Facultad y Logo UNAH'}
                  </button>
                </div>

                {showFacultySearchInPreview && (
                  <div className="pt-2 border-t border-slate-200">
                    <UnahFacultySearchPanel
                      careerHint={detectedCareer}
                      selectedFacultyName={selectedFacultyName}
                      selectedFacultyImageUrl={selectedFacultyImageUrl}
                      onSelectFaculty={(facName, facImgUrl) => {
                        setSelectedFacultyName(facName);
                        setSelectedFacultyImageUrl(facImgUrl);
                        setManualFacultyPicked(true);
                      }}
                    />
                  </div>
                )}
              </div>

              {hasExistingCourses && (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>
                    Reemplazar mi pensum actual por completo (si se deja sin marcar, se combinarán las clases manteniendo tus notas ya registradas).
                  </span>
                </label>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="max-h-[38vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Código</th>
                        <th className="py-2.5 px-3">Asignatura</th>
                        <th className="py-2.5 px-3 text-right">UV</th>
                        <th className="py-2.5 px-3">Clasificación Detectada</th>
                        <th className="py-2.5 px-3">Ajustar</th>
                        <th className="py-2.5 px-3 text-right">Quitar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {previewCourses.map((course, idx) => (
                        <tr key={`${course.code}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {course.code}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900">{course.name}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {course.difficultyReason}
                              {course.prerequisites.length > 0 && (
                                <span className="ml-1.5 font-mono text-slate-600">
                                  · Req: {course.prerequisites.join(', ')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                            {course.uv}
                          </td>
                          <td className="py-2.5 px-3">
                            <DifficultyText
                              difficulty={course.difficulty}
                              score={course.difficultyScore}
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="inline-flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-md">
                              {(['facil', 'media', 'dificil'] as const).map((lvl) => (
                                <button
                                  key={lvl}
                                  type="button"
                                  onClick={() => handleDifficultyOverride(idx, lvl)}
                                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                                    course.difficulty === lvl
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {lvl === 'facil' ? 'Fácil' : lvl === 'dificil' ? 'Difícil' : 'Media'}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveFromPreview(idx)}
                              aria-label={`Quitar ${course.code}`}
                              className="text-slate-400 hover:text-rose-600 p-1 rounded"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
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
                  onClick={resetPreview}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Volver atrás
                </button>
                <button
                  type="button"
                  disabled={saving || previewCourses.length === 0}
                  onClick={handleConfirmSave}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Guardando pensum...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      Guardar {previewCourses.length} Clases en Mi Pensum
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
