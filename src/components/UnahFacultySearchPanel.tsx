import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  searchUnahFaculties,
  type UnahFacultyOption,
  type UnahFacultySearchResponse,
} from '../services/unahFacultyService';
import { FacultyEmblem } from './FacultyEmblem';

interface UnahFacultySearchPanelProps {
  careerHint?: string;
  selectedFacultyName: string;
  selectedFacultyImageUrl: string;
  onSelectFaculty: (facultyName: string, facultyImageUrl: string) => void;
  actionButtonLabel?: string;
  onActionAfterSelect?: () => void;
}

export function UnahFacultySearchPanel({
  careerHint = '',
  selectedFacultyName,
  selectedFacultyImageUrl,
  onSelectFaculty,
  actionButtonLabel,
  onActionAfterSelect,
}: UnahFacultySearchPanelProps) {
  const [searchText, setSearchText] = useState(careerHint);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UnahFacultySearchResponse | null>(null);

  const runSearch = async (queryVal: string, refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await searchUnahFaculties({
        query: queryVal,
        career: careerHint,
        refresh,
      });
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error al buscar facultades en el portal de la UNAH.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch(careerHint, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(searchText, false);
  };

  const handleChoose = (item: UnahFacultyOption) => {
    const cleanName =
      item.id === 'registro-unah'
        ? selectedFacultyName || 'UNAH · Registro Estudiantil'
        : item.name;
    onSelectFaculty(cleanName, item.imageUrl);
  };

  const faculties = result?.faculties ?? [];

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Buscar facultad o carrera (ej. Pedagogía, Humanidades, Ingeniería, Derecho...)"
            className="w-full pl-9 pr-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Buscar en UNAH
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => runSearch(searchText, true)}
            title="Consultar nuevamente en Sistema de Registro y Portal UNAH"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </form>

      {/* Live Source Summary */}
      {result && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 border-b border-slate-100 pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Sistema de Registro UNAH:{' '}
              <strong className={result.registroOnline ? 'text-emerald-700' : 'text-amber-700'}>
                {result.registroOnline ? 'En línea' : 'Respaldo local'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Portal de Facultades UNAH:{' '}
              <strong className={result.facultadesPortalOnline ? 'text-emerald-700' : 'text-amber-700'}>
                {result.facultadesPortalOnline ? 'Logos sincronizados' : 'Catálogo oficial'}
              </strong>
            </span>
          </div>
          <span className="tabular-nums">{faculties.length} resultados</span>
        </div>
      )}

      {/* Active Selection Preview */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <FacultyEmblem
            imageUrl={selectedFacultyImageUrl}
            facultyName={selectedFacultyName}
            careerName={careerHint}
            sizeClass="w-12 h-12 rounded-lg"
            iconClass="w-5 h-5"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">
              {selectedFacultyName || 'Selecciona una facultad para asociar su logo'}
            </p>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {selectedFacultyImageUrl
                ? 'Logo oficial UNAH listo para guardar con tu pensum'
                : 'Haz clic en "Usar logo" en cualquiera de las facultades encontradas'}
            </p>
          </div>
        </div>

        {actionButtonLabel && onActionAfterSelect && selectedFacultyImageUrl && (
          <button
            type="button"
            onClick={onActionAfterSelect}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Check className="w-3.5 h-3.5" />
            {actionButtonLabel}
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading && faculties.length === 0 ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Consultando facultades y logos en el sistema UNAH...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[34vh] overflow-y-auto pr-1">
          {faculties.map((item) => {
            const isSelected =
              selectedFacultyImageUrl === item.imageUrl &&
              (item.id === 'registro-unah' ||
                selectedFacultyName.toLowerCase() === item.name.toLowerCase());
            const isRecommended = result?.recommendedId === item.id;

            return (
              <div
                key={item.id}
                className={`border rounded-xl p-3 flex items-center gap-3 transition-colors ${
                  isSelected
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <FacultyEmblem
                  imageUrl={item.imageUrl}
                  facultyName={item.name}
                  sizeClass="w-12 h-12 rounded-lg"
                  iconClass="w-5 h-5"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 truncate" title={item.name}>
                    {item.name}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                    {isRecommended && (
                      <>
                        <span className="font-semibold text-amber-700">Coincide con carrera</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <a
                      href={item.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-slate-800 truncate"
                    >
                      <span>{item.shortName}</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleChoose(item)}
                  className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isSelected ? 'Seleccionado' : 'Usar logo'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
