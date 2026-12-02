import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  IdCard,
  ImagePlus,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { resolveCareerVisualIdentity } from '../data/careerLogos';
import type { UserProfile } from '../types/academic';
import { compressImageFileToDataUrl } from '../utils/imageCompression';
import { FacultyEmblem } from './FacultyEmblem';
import { UnahFacultySearchPanel } from './UnahFacultySearchPanel';

const UNAH_FACULTIES = [
  'Facultad de Ingeniería',
  'Facultad de Ciencias Económicas, Administrativas y Contables',
  'Facultad de Ciencias Médicas',
  'Facultad de Ciencias Jurídicas',
  'Facultad de Humanidades y Artes',
  'Facultad de Ciencias',
  'Facultad de Ciencias Sociales',
  'Facultad de Química y Farmacia',
  'Facultad de Odontología',
  'Facultad de Ciencias Espaciales',
];

interface FacultyImageModalProps {
  isOpen: boolean;
  initialTab?: 'unah' | 'file' | 'url' | 'carnet';
  profile: UserProfile | null;
  onClose: () => void;
  onSave: (input: {
    careerName: string;
    facultyName: string;
    facultyImageUrl: string;
    careerLogoUrl?: string;
    carnetImageUrl?: string;
  }) => Promise<void>;
  onAutoSyncCarnet?: () => Promise<{ found: boolean; message: string }>;
  onOpenUnahLink?: () => void;
  onOpenQrAccess?: () => void;
}

export function FacultyImageModal({
  isOpen,
  initialTab = 'unah',
  profile,
  onClose,
  onSave,
  onAutoSyncCarnet,
  onOpenUnahLink,
  onOpenQrAccess,
}: FacultyImageModalProps) {
  const [careerName, setCareerName] = useState(profile?.careerName || '');
  const [facultyName, setFacultyName] = useState(profile?.facultyName || '');
  const [facultyImageUrl, setFacultyImageUrl] = useState(profile?.facultyImageUrl || '');
  const [carnetImageUrl, setCarnetImageUrl] = useState(profile?.carnetImageUrl || '');
  const [imageSourceMode, setImageSourceMode] = useState<'unah' | 'file' | 'url' | 'carnet'>(initialTab);
  const [urlInput, setUrlInput] = useState(
    profile?.facultyImageUrl?.startsWith('https://') ? profile.facultyImageUrl : ''
  );
  const [carnetUrlInput, setCarnetUrlInput] = useState(
    profile?.carnetImageUrl?.startsWith('https://') ? profile.carnetImageUrl : ''
  );
  const [processingImage, setProcessingImage] = useState(false);
  const [syncingCarnet, setSyncingCarnet] = useState(false);
  const [carnetStatusNote, setCarnetStatusNote] = useState<{ found: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, target: 'faculty' | 'carnet') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCarnetStatusNote(null);
    setProcessingImage(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, target === 'carnet' ? 640 : 256);
      if (target === 'carnet') {
        setCarnetImageUrl(compressed);
        setCarnetUrlInput('');
        setCarnetStatusNote({
          found: true,
          text: 'Imagen de credencial cargada. Haz clic en "Guardar Facultad y Credencial" para aplicarla.',
        });
      } else {
        setFacultyImageUrl(compressed);
        setUrlInput('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar la imagen.');
    } finally {
      setProcessingImage(false);
      e.target.value = '';
    }
  };

  const handleApplyUrl = (nextUrl: string) => {
    setUrlInput(nextUrl);
    setError(null);
    const trimmed = nextUrl.trim();
    if (!trimmed) {
      setFacultyImageUrl('');
      return;
    }
    if (!/^https:\/\/.+/i.test(trimmed)) return;
    setFacultyImageUrl(trimmed);
  };

  const handleApplyCarnetUrl = (nextUrl: string) => {
    setCarnetUrlInput(nextUrl);
    setError(null);
    setCarnetStatusNote(null);
    const trimmed = nextUrl.trim();
    if (!trimmed) {
      if (carnetImageUrl.startsWith('https://')) {
        setCarnetImageUrl('');
      }
      return;
    }
    if (!/^https:\/\/.+/i.test(trimmed)) return;
    setCarnetImageUrl(trimmed);
  };

  const handleAutoSyncCarnetClick = async () => {
    if (!onAutoSyncCarnet) return;
    setError(null);
    setCarnetStatusNote(null);
    setSyncingCarnet(true);
    try {
      const res = await onAutoSyncCarnet();
      setCarnetStatusNote({ found: res.found, text: res.message });
    } catch (err) {
      setCarnetStatusNote({
        found: false,
        text: err instanceof Error ? err.message : 'No se pudo obtener el carnet automáticamente.',
      });
    } finally {
      setSyncingCarnet(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (imageSourceMode === 'url' && urlInput.trim() && !/^https:\/\/.+/i.test(urlInput.trim())) {
      setError('El enlace de imagen de facultad debe comenzar con https://');
      return;
    }

    if (
      imageSourceMode === 'carnet' &&
      carnetUrlInput.trim() &&
      !/^https:\/\/.+/i.test(carnetUrlInput.trim())
    ) {
      setError('El enlace de imagen del carnet debe comenzar con https://');
      return;
    }

    const visual = resolveCareerVisualIdentity(careerName, facultyName, facultyImageUrl);

    setSaving(true);
    try {
      await onSave({
        careerName: careerName.trim() || 'Carrera UNAH',
        facultyName: facultyName.trim(),
        facultyImageUrl: facultyImageUrl.trim(),
        careerLogoUrl: visual.logoUrl,
        carnetImageUrl: carnetImageUrl.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la información académica.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="faculty-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="faculty-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Carrera, Facultad y Carnet Universitario
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Asocia el escudo de tu facultad, logo de carrera y tu credencial estudiantil de Registro UNAH.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 flex-1">
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <FacultyEmblem
                imageUrl={facultyImageUrl}
                facultyName={facultyName}
                careerName={careerName}
                sizeClass="w-16 h-16 rounded-xl"
                iconClass="w-7 h-7"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {careerName.trim() || 'Tu Carrera UNAH'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {facultyName.trim() || 'Selecciona el nombre de tu facultad'}
                </p>
              </div>
            </div>

            {facultyImageUrl && (
              <button
                type="button"
                onClick={() => {
                  setFacultyImageUrl('');
                  setUrlInput('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-lg shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Quitar logo
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="faculty-career-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Carrera Universitaria
              </label>
              <input
                id="faculty-career-input"
                type="text"
                maxLength={160}
                value={careerName}
                onChange={(e) => setCareerName(e.target.value)}
                placeholder="Ej. Ingeniería en Sistemas"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="faculty-name-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Facultad de la Carrera
              </label>
              <input
                id="faculty-name-input"
                type="text"
                maxLength={120}
                value={facultyName}
                onChange={(e) => setFacultyName(e.target.value)}
                placeholder="Ej. Facultad de Ingeniería"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Facultades UNAH
            </p>
            <div className="flex flex-wrap gap-1.5">
              {UNAH_FACULTIES.map((fac) => {
                const active = facultyName.trim().toLowerCase() === fac.toLowerCase();
                return (
                  <button
                    key={fac}
                    type="button"
                    onClick={() => setFacultyName(fac)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {fac.replace('Facultad de ', '')}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setImageSourceMode('unah')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  imageSourceMode === 'unah'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Portal UNAH
              </button>
              <button
                type="button"
                onClick={() => setImageSourceMode('file')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  imageSourceMode === 'file'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Logo Propio
              </button>
              <button
                type="button"
                onClick={() => setImageSourceMode('url')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  imageSourceMode === 'url'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                URL Logo
              </button>
              <button
                type="button"
                onClick={() => setImageSourceMode('carnet')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  imageSourceMode === 'carnet'
                    ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <IdCard className="w-3.5 h-3.5" />
                Credencial / Carnet
              </button>
            </div>

            {imageSourceMode === 'unah' ? (
              <UnahFacultySearchPanel
                careerHint={careerName || facultyName}
                selectedFacultyName={facultyName}
                selectedFacultyImageUrl={facultyImageUrl}
                onSelectFaculty={(facName, facImgUrl) => {
                  setFacultyName(facName);
                  setFacultyImageUrl(facImgUrl);
                  setUrlInput(facImgUrl.startsWith('https://') ? facImgUrl : '');
                }}
              />
            ) : imageSourceMode === 'file' ? (
              <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-6 cursor-pointer bg-slate-50/70 dark:bg-slate-800/50">
                {processingImage ? (
                  <Loader2 className="w-6 h-6 animate-spin text-slate-600 dark:text-slate-300" />
                ) : (
                  <Upload className="w-6 h-6 text-slate-500 dark:text-slate-400" />
                )}
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Subir escudo o logo de facultad / carrera
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(e) => void handleFileChange(e, 'faculty')}
                />
              </label>
            ) : imageSourceMode === 'carnet' ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row items-start gap-4 bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                  <div className="flex flex-col items-center gap-2 shrink-0 w-full sm:w-60">
                    {carnetImageUrl ? (
                      <img
                        src={carnetImageUrl}
                        alt="Carnet universitario"
                        referrerPolicy="no-referrer"
                        className="w-full h-56 sm:h-64 object-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 p-1.5"
                      />
                    ) : (
                      <div className="w-full h-56 sm:h-64 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-col items-center justify-center text-slate-400 gap-2">
                        <IdCard className="w-12 h-12" />
                        <span className="text-xs">Vista de Credencial</span>
                      </div>
                    )}
                    {carnetImageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setCarnetImageUrl('');
                          setCarnetUrlInput('');
                          setCarnetStatusNote(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md"
                      >
                        <Trash2 className="w-3 h-3" />
                        Quitar
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-3 w-full">
                    {/* Option 1: Automatic UNAH / QR */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            Opción 1 · Automática (Registro / QR UNAH)
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Obtiene tu fotografía estudiantil directamente desde tu cuenta UNAH vinculada o tu QR de matrícula.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {onOpenQrAccess && (
                            <button
                              type="button"
                              onClick={onOpenQrAccess}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-lg"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              Código QR UNAH
                            </button>
                          )}
                          {onAutoSyncCarnet && (profile?.unahLinked || profile?.qrProfileUrl) ? (
                            <button
                              type="button"
                              disabled={syncingCarnet}
                              onClick={() => void handleAutoSyncCarnetClick()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 rounded-lg"
                            >
                              {syncingCarnet ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5" />
                              )}
                              Obtener automático
                            </button>
                          ) : onOpenUnahLink ? (
                            <button
                              type="button"
                              onClick={onOpenUnahLink}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              Vincular UNAH
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Option 2: Manual Image Upload or URL */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-2.5">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          Opción 2 · Integración Manual de Credencial
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Sube la foto o captura de tu carnet universitario desde tu dispositivo o pega un enlace HTTPS.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg cursor-pointer">
                          {processingImage ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          {carnetImageUrl ? 'Cargar nueva imagen manual' : 'Cargar imagen de carnet (PNG / JPG / WebP)'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="sr-only"
                            onChange={(e) => void handleFileChange(e, 'carnet')}
                          />
                        </label>
                      </div>

                      <div>
                        <label htmlFor="carnet-url-input" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          O ingresa un enlace HTTPS de tu credencial (opcional)
                        </label>
                        <input
                          id="carnet-url-input"
                          type="url"
                          value={carnetUrlInput}
                          onChange={(e) => handleApplyCarnetUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                        />
                      </div>
                    </div>

                    {carnetStatusNote && (
                      <p
                        className={`text-xs leading-snug ${
                          carnetStatusNote.found
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {carnetStatusNote.text}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label htmlFor="faculty-url-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Enlace directo de imagen (HTTPS)
                </label>
                <input
                  id="faculty-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => handleApplyUrl(e.target.value)}
                  placeholder="https://www.unah.edu.hn/..."
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || processingImage}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Guardar Facultad y Credencial
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
