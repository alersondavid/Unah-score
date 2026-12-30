import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BookMarked,
  Building2,
  Check,
  FileText,
  Globe,
  Loader2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  getCareersForFaculty,
  resolveCareerVisualIdentity,
} from '../data/careerLogos';
import {
  resolveBuiltInFacultyPlan,
  SAMPLE_PENSUMS,
  type SampleCourseSeed,
  type SamplePensum,
} from '../data/samplePensums';
import { deduplicateSeedCourses } from '../services/internalStorageService';
import { searchUnahFaculties } from '../services/unahFacultyService';
import {
  getCourseTypeLabel,
  inferCourseType,
  type CourseType,
} from '../types/academic';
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
      careerLogoUrl?: string;
    }
  ) => Promise<void>;
}

type UploadMode = 'file' | 'web' | 'text' | 'template' | 'faculty';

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
  const [lastPensumMode, setLastPensumMode] = useState<'file' | 'web' | 'text' | 'template'>('file');
  const [careerHint, setCareerHint] = useState(initialCareerName);
  const [sourceUrl, setSourceUrl] = useState('');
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
  const [templateFacultyFilter, setTemplateFacultyFilter] = useState<string>('all');
  const [templateSearch, setTemplateSearch] = useState<string>('');
  const [selectedCareerPlanId, setSelectedCareerPlanId] = useState<string>('');
  const [previewBeforeLoad, setPreviewBeforeLoad] = useState<boolean>(false);
  const [replacePendingOnCareerSwitch, setReplacePendingOnCareerSwitch] = useState<boolean>(true);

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

    const visual = resolveCareerVisualIdentity(careerLabel, fallbackFacultyName);
    if (visual.autoCareerLogoUrl) {
      if (fallbackFacultyName || visual.facultyDefault) {
        setSelectedFacultyName(fallbackFacultyName || visual.facultyDefault);
      }
      setSelectedFacultyImageUrl(visual.autoCareerLogoUrl);
      return;
    }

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
      if (!selectedFacultyImageUrl) {
        setSelectedFacultyImageUrl(visual.logoUrl);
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
      setError('Selecciona un archivo PDF, página HTML/Web (.html, .htm, .mhtml), imagen, CSV o TXT.');
      return;
    }
    if (mode === 'web' && !sourceUrl.trim()) {
      setError('Ingresa el enlace oficial (*.unah.edu.hn) del plan de estudios de tu facultad.');
      return;
    }
    if (mode === 'text' && rawText.trim().length < 10) {
      setError('Pega el listado de asignaturas, talleres y prácticas para analizarlo.');
      return;
    }

    if (mode === 'file' && selectedFile && selectedFile.size > 15 * 1024 * 1024) {
      setError('El archivo supera el límite de 15 MB. Comprímelo o usa el enlace web / texto del pensum.');
      return;
    }

    setAnalyzing(true);
    try {
      let fileBase64: string | undefined;
      let mimeType: string | undefined;

      if (mode === 'file' && selectedFile) {
        fileBase64 = await fileToBase64(selectedFile);
        mimeType = selectedFile.type || 'application/pdf';
        const lower = selectedFile.name.toLowerCase();
        if (lower.endsWith('.csv')) mimeType = 'text/csv';
        if (lower.endsWith('.txt')) mimeType = 'text/plain';
        if (lower.endsWith('.html') || lower.endsWith('.htm')) mimeType = 'text/html';
        if (lower.endsWith('.mhtml') || lower.endsWith('.mht')) mimeType = 'message/rfc822';
        if (lower.endsWith('.pdf')) mimeType = 'application/pdf';
      }

      const response = await fetch('/api/pensum/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64,
          mimeType,
          sourceUrl: mode === 'web' ? sourceUrl.trim() : undefined,
          rawText: mode === 'text' ? rawText : undefined,
          careerHint: careerHint.trim() || undefined,
        }),
      });

      const rawResponseText = await response.text();
      let data: {
        error?: string;
        careerName?: string;
        facultyName?: string;
        courses?: SampleCourseSeed[];
      } = {};
      try {
        data = rawResponseText ? JSON.parse(rawResponseText) : {};
      } catch {
        throw new Error(
          response.status === 413
            ? 'El archivo es demasiado pesado para procesarse. Usa un PDF más liviano o pega el texto del pensum.'
            : 'El servidor devolvió una respuesta no válida al analizar el pensum. Intenta con otro formato o pega el listado de clases.'
        );
      }

      if (!response.ok) {
        throw new Error(data.error || 'Error al analizar el pensum.');
      }

      const resolvedCareer = data.careerName || careerHint || 'Carrera UNAH';
      const resolvedFaculty = String(data.facultyName || '').trim();
      const rawCourses = Array.isArray(data.courses) ? data.courses : [];
      const normalizedCourses: SampleCourseSeed[] = deduplicateSeedCourses(
        rawCourses.map((c: SampleCourseSeed) => ({
          ...c,
          courseType: inferCourseType(c.name, c.courseType),
          prerequisites: Array.from(
            new Set(
              (c.prerequisites || [])
                .map((p) => String(p ?? '').trim().toUpperCase())
                .filter(Boolean)
            )
          ),
        }))
      );
      if (normalizedCourses.length === 0) {
        throw new Error(
          'No se detectaron asignaturas válidas en el documento. Verifica que el archivo o enlace contenga el listado oficial de clases.'
        );
      }
      setDetectedCareer(resolvedCareer);
      setPreviewCourses(normalizedCourses);
      void autoMatchFacultyForCareer(resolvedCareer, resolvedFaculty || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error al procesar el pensum.');
    } finally {
      setAnalyzing(false);
    }
  };

  const loadBuiltInCareerPlanImmediately = async (
    plan: SamplePensum,
    overrides?: {
      careerName?: string;
      facultyName?: string;
      facultyImageUrl?: string;
    }
  ) => {
    if (saving || analyzing) return;
    const careerLabel = overrides?.careerName?.trim() || plan.careerName;
    const facultyLabel = overrides?.facultyName?.trim() || plan.faculty;
    const visual = resolveCareerVisualIdentity(
      careerLabel,
      facultyLabel,
      overrides?.facultyImageUrl
    );
    const finalLogo =
      overrides?.facultyImageUrl?.trim() || visual.autoCareerLogoUrl || visual.logoUrl;
    const cleanSeeds = deduplicateSeedCourses(
      plan.courses.map((c) => ({
        ...c,
        prerequisites: Array.from(new Set((c.prerequisites || []).map((p) => String(p).trim().toUpperCase()).filter(Boolean))),
      }))
    );

    setSaving(true);
    setError(null);
    try {
      await onSaveCourses(
        cleanSeeds,
        careerLabel,
        hasExistingCourses ? replacePendingOnCareerSwitch : true,
        {
          facultyName: facultyLabel || visual.facultyDefault || visual.matchedLabel,
          facultyImageUrl: finalLogo,
          careerLogoUrl: finalLogo,
        }
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al cargar automáticamente las clases de la carrera.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSelectTemplate = (templateId: string) => {
    if (saving || analyzing) return;
    const found = SAMPLE_PENSUMS.find((t) => t.id === templateId);
    if (!found) return;
    setError(null);
    setDetectedCareer(found.careerName);
    setSelectedFacultyName(found.faculty);
    const visual = resolveCareerVisualIdentity(found.careerName, found.faculty);
    const autoLogo = visual.autoCareerLogoUrl || visual.logoUrl;
    setSelectedFacultyImageUrl(autoLogo);

    if (!previewBeforeLoad) {
      void loadBuiltInCareerPlanImmediately(found, {
        careerName: found.careerName,
        facultyName: found.faculty,
        facultyImageUrl: autoLogo,
      });
      return;
    }

    setPreviewCourses(deduplicateSeedCourses(found.courses.map((c) => ({ ...c }))));
    void autoMatchFacultyForCareer(found.careerName, found.faculty);
  };

  const handleTypeOverride = (index: number, courseType: CourseType) => {
    if (!previewCourses) return;
    const next = [...previewCourses];
    next[index] = { ...next[index], courseType };
    setPreviewCourses(next);
  };

  const handleRemoveFromPreview = (index: number) => {
    if (!previewCourses) return;
    setPreviewCourses(previewCourses.filter((_, i) => i !== index));
  };

  const handleConfirmSave = async () => {
    if (saving || analyzing) return;
    if (!previewCourses || previewCourses.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const visual = resolveCareerVisualIdentity(
        detectedCareer,
        selectedFacultyName,
        selectedFacultyImageUrl
      );
      const finalLogo = selectedFacultyImageUrl.trim() || visual.autoCareerLogoUrl || visual.logoUrl;
      await onSaveCourses(previewCourses, detectedCareer, replaceExisting, {
        facultyName: selectedFacultyName.trim() || visual.facultyDefault || visual.matchedLabel,
        facultyImageUrl: finalLogo,
        careerLogoUrl: finalLogo,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar el pensum en el almacenamiento interno.');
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
  const specialCount =
    previewCourses?.filter((c) => c.courseType && c.courseType !== 'asignatura').length ?? 0;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pensum-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="pensum-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Subir Plan de Estudio UNAH (PDF, Web o Texto)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Incluye asignaturas, talleres, prácticas y unipersonales · Detecta automáticamente tu facultad y logo de carrera.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {!previewCourses ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => switchMode('file')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === 'file'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Subir PDF / Archivo Web
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('web')}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === 'web'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    URL Facultad UNAH
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('text')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === 'text'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Pegar Texto
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('template')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === 'template'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Planes por Facultad
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('faculty')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === 'faculty'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Facultad y Logo
                  </button>
                </div>

                {mode !== 'faculty' && (selectedFacultyName || selectedFacultyImageUrl) && (
                  <button
                    type="button"
                    onClick={() => switchMode('faculty')}
                    className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 whitespace-nowrap"
                  >
                    <FacultyEmblem
                      imageUrl={selectedFacultyImageUrl}
                      facultyName={selectedFacultyName}
                      sizeClass="w-5 h-5 rounded"
                      iconClass="w-3 h-3"
                    />
                    <span className="max-w-[200px] truncate font-medium">
                      {selectedFacultyName || 'Facultad'}
                    </span>
                  </button>
                )}
              </div>

              {mode === 'faculty' ? (
                <div className="space-y-3">
                  <UnahFacultySearchPanel
                    careerHint={careerHint || detectedCareer}
                    selectedFacultyName={selectedFacultyName}
                    selectedFacultyImageUrl={selectedFacultyImageUrl}
                    selectedCareerName={careerHint}
                    onSelectFaculty={(facName, facImgUrl) => {
                      setSelectedFacultyName(facName);
                      setSelectedFacultyImageUrl(facImgUrl);
                      setManualFacultyPicked(true);
                      const careers = getCareersForFaculty(facName);
                      if (careers.length === 1) {
                        const single = careers[0];
                        setCareerHint(single.name);
                        setDetectedCareer(single.name);
                        setSelectedFacultyImageUrl(single.logoUrl);
                        const plan =
                          (single.planId && SAMPLE_PENSUMS.find((p) => p.id === single.planId)) ||
                          resolveBuiltInFacultyPlan(single.name, single.facultyName);
                        setSelectedCareerPlanId(plan?.id || '');
                        if (plan && !previewBeforeLoad) {
                          void loadBuiltInCareerPlanImmediately(plan, {
                            careerName: single.name,
                            facultyName: single.facultyName,
                            facultyImageUrl: single.logoUrl,
                          });
                        }
                      }
                    }}
                    onSelectCareer={(career) => {
                      setSelectedFacultyName(career.facultyName);
                      setSelectedFacultyImageUrl(career.logoUrl);
                      setCareerHint(career.name);
                      setDetectedCareer(career.name);
                      setManualFacultyPicked(true);
                      const plan =
                        (career.planId && SAMPLE_PENSUMS.find((p) => p.id === career.planId)) ||
                        resolveBuiltInFacultyPlan(career.name, career.facultyName);
                      setSelectedCareerPlanId(plan?.id || '');
                      if (plan && !previewBeforeLoad) {
                        void loadBuiltInCareerPlanImmediately(plan, {
                          careerName: career.name,
                          facultyName: career.facultyName,
                          facultyImageUrl: career.logoUrl,
                        });
                      }
                    }}
                    actionButtonLabel={(() => {
                      const activePlan =
                        (selectedCareerPlanId && SAMPLE_PENSUMS.find((p) => p.id === selectedCareerPlanId)) ||
                        resolveBuiltInFacultyPlan(careerHint, selectedFacultyName);
                      return activePlan
                        ? `Cargar ${deduplicateSeedCourses(activePlan.courses).length} Clases de esta Carrera`
                        : 'Continuar al Pensum';
                    })()}
                    onActionAfterSelect={() => {
                      const activePlan =
                        (selectedCareerPlanId && SAMPLE_PENSUMS.find((p) => p.id === selectedCareerPlanId)) ||
                        resolveBuiltInFacultyPlan(careerHint, selectedFacultyName);
                      if (activePlan) {
                        if (!previewBeforeLoad) {
                          void loadBuiltInCareerPlanImmediately(activePlan, {
                            careerName: careerHint || activePlan.careerName,
                            facultyName: selectedFacultyName || activePlan.faculty,
                            facultyImageUrl: selectedFacultyImageUrl,
                          });
                        } else {
                          setDetectedCareer(careerHint || activePlan.careerName);
                          setPreviewCourses(deduplicateSeedCourses(activePlan.courses.map((c) => ({ ...c }))));
                        }
                      } else {
                        setMode(lastPensumMode);
                      }
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={previewBeforeLoad}
                        onChange={(e) => setPreviewBeforeLoad(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-600 text-slate-900"
                      />
                      <span>Revisar listado antes de guardar</span>
                    </label>
                    {hasExistingCourses && (
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={replacePendingOnCareerSwitch}
                          onChange={(e) => setReplacePendingOnCareerSwitch(e.target.checked)}
                          className="rounded border-slate-300 dark:border-slate-600 text-slate-900"
                        />
                        <span>Reemplazar pendientes de otra carrera (conserva aprobadas y en curso)</span>
                      </label>
                    )}
                  </div>
                </div>
              ) : mode === 'template' ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={templateSearch}
                        onChange={(e) => setTemplateSearch(e.target.value)}
                        placeholder="Buscar carrera (ej. Eléctrica, Arquitectura, Nutrición...)"
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    </div>
                    <select
                      value={templateFacultyFilter}
                      onChange={(e) => setTemplateFacultyFilter(e.target.value)}
                      aria-label="Filtrar planes por facultad"
                      className="px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    >
                      <option value="all">Todas las facultades ({SAMPLE_PENSUMS.length} carreras)</option>
                      {Array.from(
                        new Map(SAMPLE_PENSUMS.map((p) => [p.facultyId, p.faculty])).entries()
                      ).map(([fid, fname]) => (
                        <option key={fid} value={fid}>
                          {fname}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={previewBeforeLoad}
                        onChange={(e) => setPreviewBeforeLoad(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-600 text-slate-900"
                      />
                      <span>Revisar materias antes de guardar</span>
                    </label>
                    {hasExistingCourses && (
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={replacePendingOnCareerSwitch}
                          onChange={(e) => setReplacePendingOnCareerSwitch(e.target.checked)}
                          className="rounded border-slate-300 dark:border-slate-600 text-slate-900"
                        />
                        <span>Reemplazar pendientes de otra carrera (conserva aprobadas y en curso)</span>
                      </label>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-h-[44vh] overflow-y-auto pr-1">
                    {SAMPLE_PENSUMS.filter((tpl) => {
                      if (templateFacultyFilter !== 'all' && tpl.facultyId !== templateFacultyFilter) {
                        return false;
                      }
                      const q = templateSearch
                        .trim()
                        .toLowerCase()
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '');
                      if (!q) return true;
                      const hay = `${tpl.careerName} ${tpl.faculty} ${tpl.keywords.join(' ')}`
                        .toLowerCase()
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '');
                      return hay.includes(q);
                    }).map((tpl) => {
                      const visual = resolveCareerVisualIdentity(tpl.careerName, tpl.faculty);
                      const dedupedCount = deduplicateSeedCourses(tpl.courses).length;
                      return (
                        <div
                          key={tpl.id}
                          className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3.5 hover:border-slate-300 dark:hover:border-slate-700"
                        >
                          <div className="flex items-start gap-3">
                            <FacultyEmblem
                              imageUrl={visual.logoUrl}
                              facultyName={tpl.faculty}
                              careerName={tpl.careerName}
                              sizeClass="w-11 h-11 rounded-lg"
                              iconClass="w-5 h-5"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <BookMarked className="w-3 h-3 shrink-0 text-slate-600 dark:text-slate-300" />
                                <span className="truncate">{tpl.faculty}</span>
                              </div>
                              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                                {tpl.careerName}
                              </h3>
                              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                                {dedupedCount} unidades curriculares · {tpl.totalUv} UV
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSelectTemplate(tpl.id)}
                            className="w-full py-2 px-4 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors"
                          >
                            {previewBeforeLoad
                              ? 'Revisar y Vincular Plan'
                              : `Seleccionar y Cargar ${dedupedCount} Clases`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAnalyze} className="space-y-4">
                  <div>
                    <label htmlFor="career-hint" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nombre de tu carrera (opcional)
                    </label>
                    <input
                      id="career-hint"
                      type="text"
                      value={careerHint}
                      onChange={(e) => setCareerHint(e.target.value)}
                      placeholder="Ej. Ingeniería en Sistemas, Pedagogía, Música..."
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                    />
                  </div>

                  {mode === 'file' ? (
                    <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 cursor-pointer bg-slate-50/70 dark:bg-slate-800/50">
                      <Upload className="w-7 h-7 text-slate-500 dark:text-slate-400" />
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 text-center">
                        {selectedFile ? selectedFile.name : 'Sube el PDF o página web (.html) del Plan de Estudio'}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 text-center">
                        {selectedFile
                          ? `${(selectedFile.size / 1024).toFixed(0)} KB · Listo para extraer`
                          : 'Soporta PDF, HTML/MHTML de Registro UNAH, PNG, JPG, CSV o TXT'}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.html,.htm,.mhtml,.mht,image/png,image/jpeg,image/webp,.csv,.txt"
                        className="sr-only"
                        onChange={(e) => {
                          setSelectedFile(e.target.files?.[0] || null);
                          setError(null);
                        }}
                      />
                    </label>
                  ) : mode === 'web' ? (
                    <div>
                      <label htmlFor="pensum-source-url" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Enlace oficial del Plan de Estudio (página de tu Facultad o Registro UNAH)
                      </label>
                      <input
                        id="pensum-source-url"
                        type="url"
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder="https://ingenieria.unah.edu.hn/plan-de-estudios"
                        className="w-full px-3.5 py-2.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                        required
                      />
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="pensum-raw-text" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Pega el texto completo de tu plan de estudios
                      </label>
                      <textarea
                        id="pensum-raw-text"
                        rows={8}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder={'Ejemplo:\nEG-011 Español General 4 UV\nTL-101 Taller de Diseño 3 UV\nPP-401 Práctica Profesional Supervisada 6 UV'}
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                      />
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={analyzing}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg"
                    >
                      {analyzing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Extrayendo pensum y talleres...
                        </>
                      ) : (
                        <>
                          <FileText className="w-4 h-4" />
                          Analizar Plan de Estudio
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-[220px] flex-1">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">Carrera detectada</label>
                  <input
                    type="text"
                    value={detectedCareer}
                    onChange={(e) => setDetectedCareer(e.target.value)}
                    className="mt-0.5 w-full max-w-md text-base font-bold text-slate-900 dark:text-slate-100 bg-transparent border-b border-slate-300 dark:border-slate-700 focus:outline-hidden pb-0.5"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {previewCourses.length} unidades
                  </span>
                  {specialCount > 0 && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-sky-700 dark:text-sky-400 font-semibold">
                        {specialCount} talleres/prácticas/unip.
                      </span>
                    </>
                  )}
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{easyCount} Fáciles</span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">{mediumCount} Medias</span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-rose-700 dark:text-rose-400 font-semibold">{hardCount} Difíciles</span>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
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
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {matchingFaculty
                          ? 'Detectando facultad y logo de carrera UNAH...'
                          : 'Facultad y logo oficial de carrera'}
                      </p>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {selectedFacultyName || 'Asignación automática según carrera'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFacultySearchInPreview((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {showFacultySearchInPreview ? 'Ocultar buscador' : 'Cambiar Facultad'}
                  </button>
                </div>

                {showFacultySearchInPreview && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                    <UnahFacultySearchPanel
                      careerHint={detectedCareer}
                      selectedFacultyName={selectedFacultyName}
                      selectedFacultyImageUrl={selectedFacultyImageUrl}
                      selectedCareerName={detectedCareer}
                      onSelectFaculty={(facName, facImgUrl) => {
                        setSelectedFacultyName(facName);
                        setSelectedFacultyImageUrl(facImgUrl);
                        setManualFacultyPicked(true);
                      }}
                      onSelectCareer={(career) => {
                        setSelectedFacultyName(career.facultyName);
                        setSelectedFacultyImageUrl(career.logoUrl);
                        setDetectedCareer(career.name);
                        setManualFacultyPicked(true);
                      }}
                    />
                  </div>
                )}
              </div>

              {hasExistingCourses && (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-slate-900"
                  />
                  <span>
                    Reemplazar mi pensum actual por completo (si se deja sin marcar, se combinan manteniendo tus notas oficiales).
                  </span>
                </label>
              )}

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="max-h-[38vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-2.5 px-3">Código</th>
                        <th className="py-2.5 px-3">Unidad Curricular</th>
                        <th className="py-2.5 px-3">Tipo</th>
                        <th className="py-2.5 px-3 text-right">UV</th>
                        <th className="py-2.5 px-3">Dificultad</th>
                        <th className="py-2.5 px-3 text-right">Quitar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {previewCourses.map((course, idx) => (
                        <tr key={`${course.code}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {course.code}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{course.name}</div>
                            {course.prerequisites.length > 0 && (
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                                Req: {course.prerequisites.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              value={course.courseType || 'asignatura'}
                              onChange={(e) => handleTypeOverride(idx, e.target.value as CourseType)}
                              aria-label={`Tipo de ${course.code}`}
                              className="px-2 py-1 text-[11px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded"
                            >
                              <option value="asignatura">{getCourseTypeLabel('asignatura')}</option>
                              <option value="taller">{getCourseTypeLabel('taller')}</option>
                              <option value="practica">{getCourseTypeLabel('practica')}</option>
                              <option value="unipersonal">{getCourseTypeLabel('unipersonal')}</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {course.uv}
                          </td>
                          <td className="py-2.5 px-3">
                            <DifficultyText difficulty={course.difficulty} score={course.difficultyScore} />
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
                <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetPreview}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Volver atrás
                </button>
                <button
                  type="button"
                  disabled={saving || previewCourses.length === 0}
                  onClick={handleConfirmSave}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Guardar {previewCourses.length} Unidades en Mi Pensum
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
