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
import { getFacultyPlansForFaculty } from '../data/samplePensums';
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
    void runSearch(careerHint, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(searchText, false);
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
            placeholder="Buscar facultad o carrera (ej. Pedagogía, Ingeniería, Derecho...)"
            className="w-full pl-9 pr-3.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-900 dark:focus:ring-sky-500"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Buscar
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runSearch(searchText, true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </form>

      {result && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Registro UNAH:{' '}
              <strong className={result.registroOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {result.registroOnline ? 'En línea' : 'Respaldo'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Portal de Facultades:{' '}
              <strong className={result.facultadesPortalOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {result.facultadesPortalOnline ? 'Sincronizado' : 'Catálogo'}
              </strong>
            </span>
          </div>
          <span className="tabular-nums">{faculties.length} resultados</span>
        </div>
      )}

      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <FacultyEmblem
            imageUrl={selectedFacultyImageUrl}
            facultyName={selectedFacultyName}
            careerName={careerHint}
            sizeClass="w-12 h-12 rounded-lg"
            iconClass="w-5 h-5"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              {selectedFacultyName || 'Selecciona una facultad para asociar su logo y plan de estudio'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {(() => {
                const plans = getFacultyPlansForFaculty(selectedFacultyName);
                if (selectedFacultyImageUrl && plans.length > 0) {
                  return `Logo oficial y plan incorporado listo (${plans[0].careerName})`;
                }
                if (selectedFacultyImageUrl) {
                  return 'Logo oficial UNAH listo';
                }
                return 'Elige "Usar facultad" para vincular su logo y pensum';
              })()}
            </p>
          </div>
        </div>

        {actionButtonLabel && onActionAfterSelect && selectedFacultyImageUrl && (
          <button
            type="button"
            onClick={onActionAfterSelect}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            {actionButtonLabel}
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading && faculties.length === 0 ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          Consultando facultades UNAH...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[34vh] overflow-y-auto pr-1">
          {faculties.map((item) => {
            const isSelected =
              selectedFacultyImageUrl === item.imageUrl &&
              (item.id === 'registro-unah' ||
                selectedFacultyName.toLowerCase() === item.name.toLowerCase());
            const isRecommended = result?.recommendedId === item.id;
            const builtInPlans =
              item.id === 'registro-unah' ? [] : getFacultyPlansForFaculty(item.name);

            return (
              <div
                key={item.id}
                className={`border rounded-xl p-3 flex items-center gap-3 transition-colors ${
                  isSelected
                    ? 'border-slate-900 dark:border-sky-500 bg-slate-50 dark:bg-slate-800'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <FacultyEmblem
                  imageUrl={item.imageUrl}
                  facultyName={item.name}
                  sizeClass="w-12 h-12 rounded-lg"
                  iconClass="w-5 h-5"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate" title={item.name}>
                    {item.name}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {isRecommended && (
                      <>
                        <span className="font-semibold text-amber-700 dark:text-amber-400">Recomendada</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <a
                      href={item.portalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200 truncate"
                    >
                      <span>{item.shortName}</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                    </a>
                  </div>
                  {builtInPlans.length > 0 && (
                    <p
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate mt-0.5"
                      title={builtInPlans.map((p) => p.careerName).join(', ')}
                    >
                      Plan: {builtInPlans[0].careerName}
                      {builtInPlans.length > 1 ? ` (+${builtInPlans.length - 1})` : ''} · {builtInPlans[0].courses.length} clases
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleChoose(item)}
                  className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {isSelected ? 'Seleccionada' : 'Usar facultad'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
