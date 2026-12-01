import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  ImagePlus,
  Link2,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FacultyEmblem } from './FacultyEmblem';
import { UnahFacultySearchPanel } from './UnahFacultySearchPanel';
import type { UserProfile } from '../types/academic';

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
  profile: UserProfile | null;
  onClose: () => void;
  onSave: (input: {
    careerName: string;
    facultyName: string;
    facultyImageUrl: string;
  }) => Promise<void>;
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
      image.src = objectUrl;
    });

    const maxSize = 256;
    const scale = Math.min(1, maxSize / Math.max(img.width || maxSize, img.height || maxSize));
    const targetW = Math.max(1, Math.round((img.width || maxSize) * scale));
    const targetH = Math.max(1, Math.round((img.height || maxSize) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo procesar la imagen en el navegador.');
    }

    // White background ensures transparent PNG/SVG logos render cleanly
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    if (dataUrl.length > 65000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 68000) {
      throw new Error('La imagen sigue siendo demasiado pesada. Intenta con una imagen más pequeña.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function FacultyImageModal({
  isOpen,
  profile,
  onClose,
  onSave,
}: FacultyImageModalProps) {
  const [careerName, setCareerName] = useState(profile?.careerName || '');
  const [facultyName, setFacultyName] = useState(profile?.facultyName || '');
  const [facultyImageUrl, setFacultyImageUrl] = useState(profile?.facultyImageUrl || '');
  const [imageSourceMode, setImageSourceMode] = useState<'unah' | 'file' | 'url'>('unah');
  const [urlInput, setUrlInput] = useState(
    profile?.facultyImageUrl?.startsWith('https://') ? profile.facultyImageUrl : ''
  );
  const [processingImage, setProcessingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setProcessingImage(true);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setFacultyImageUrl(compressed);
      setUrlInput('');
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
    if (!/^https:\/\/.+/i.test(trimmed)) {
      return;
    }
    setFacultyImageUrl(trimmed);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (imageSourceMode === 'url' && urlInput.trim() && !/^https:\/\/.+/i.test(urlInput.trim())) {
      setError('El enlace de imagen debe comenzar con https://');
      return;
    }

    if (facultyImageUrl.length > 70000) {
      setError('La imagen excede el tamaño máximo permitido.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        careerName: careerName.trim() || 'Carrera UNAH',
        facultyName: facultyName.trim(),
        facultyImageUrl: facultyImageUrl.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la imagen de la facultad.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="faculty-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="faculty-modal-title" className="text-lg font-bold text-slate-900">
              Carrera e Imagen de la Facultad
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Personaliza tu perfil académico buscando el logo oficial en UNAH o subiendo una imagen propia.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Live Preview Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <FacultyEmblem
                imageUrl={facultyImageUrl}
                facultyName={facultyName}
                careerName={careerName}
                sizeClass="w-16 h-16 rounded-xl"
                iconClass="w-7 h-7"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {careerName.trim() || 'Tu Carrera UNAH'}
                </p>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {facultyName.trim() || 'Selecciona o busca el nombre de tu facultad'}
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Quitar imagen
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="faculty-career-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Carrera Universitaria
              </label>
              <input
                id="faculty-career-input"
                type="text"
                maxLength={160}
                value={careerName}
                onChange={(e) => setCareerName(e.target.value)}
                placeholder="Ej. Ingeniería en Sistemas"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="faculty-name-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Facultad de la Carrera
              </label>
              <input
                id="faculty-name-input"
                type="text"
                maxLength={120}
                value={facultyName}
                onChange={(e) => setFacultyName(e.target.value)}
                placeholder="Ej. Facultad de Ingeniería"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          {/* Quick UNAH Faculty Selector */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Facultades UNAH (selección rápida)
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
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {fac.replace('Facultad de ', '')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Image Source Tabs */}
          <div className="space-y-3 pt-1">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setImageSourceMode('unah');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  imageSourceMode === 'unah'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Buscar en Registro UNAH
              </button>
              <button
                type="button"
                onClick={() => {
                  setImageSourceMode('file');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  imageSourceMode === 'file'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Subir Imagen
              </button>
              <button
                type="button"
                onClick={() => {
                  setImageSourceMode('url');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  imageSourceMode === 'url'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                Pegar URL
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
              <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 hover:border-slate-400 rounded-xl p-6 cursor-pointer bg-slate-50/70">
                {processingImage ? (
                  <Loader2 className="w-6 h-6 animate-spin text-slate-600" />
                ) : (
                  <Upload className="w-6 h-6 text-slate-500" aria-hidden="true" />
                )}
                <span className="text-xs font-semibold text-slate-800">
                  {processingImage
                    ? 'Optimizando imagen de facultad...'
                    : 'Haz clic para subir el logo o imagen de tu facultad'}
                </span>
                <span className="text-[11px] text-slate-500">
                  PNG, JPG, WEBP o SVG · Se ajusta y optimiza automáticamente
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </label>
            ) : (
              <div>
                <label
                  htmlFor="faculty-url-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Enlace directo de la imagen (HTTPS)
                </label>
                <input
                  id="faculty-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => handleApplyUrl(e.target.value)}
                  placeholder="https://ejemplo.unah.edu.hn/escudo-facultad.png"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || processingImage}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Guardar Imagen y Facultad
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
