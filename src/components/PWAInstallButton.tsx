import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  MonitorDown,
  RefreshCw,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isWindows,
    needRefresh,
    checkingUpdate,
    install,
    applyUpdate,
    checkForUpdates,
  } = usePWAInstall();

  const [showModal, setShowModal] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [downloadingExe, setDownloadingExe] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handlePrimaryAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowModal(true);
      }
      return;
    }
    setShowModal(true);
  };

  const handleManualCheck = async () => {
    setUpdateStatus(null);
    const result = await checkForUpdates();
    if (result === 'updated') {
      setUpdateStatus('Nueva actualización lista. Haz clic en Aplicar ahora.');
    } else if (result === 'offline') {
      setUpdateStatus('Sin conexión. Se verificará automáticamente al reconectar.');
    } else {
      setUpdateStatus('Ya tienes la versión más reciente.');
    }
  };

  const handleDownloadExe = async () => {
    setDownloadingExe(true);
    setDownloadError(null);
    try {
      const response = await fetch(`/api/app/windows-installer-kit?t=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!response.ok) {
        throw new Error(`Error del servidor (${response.status})`);
      }
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength < 100000 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
        throw new Error('La respuesta recibida no es un ejecutable .exe válido.');
      }
      const blob = new Blob([buffer], { type: 'application/octet-stream' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'UNAH-Score-Setup-Windows-10-11.exe';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el instalador .exe. Intenta de nuevo.'
      );
    } finally {
      setDownloadingExe(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        {needRefresh && (
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="group flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-xs font-bold shadow-sm transition-all cursor-pointer"
            title="Nueva versión disponible — clic para actualizar automáticamente"
          >
            <RefreshCw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180" />
            <span>Actualizar</span>
          </button>
        )}

        {!isInstalled ? (
          <button
            type="button"
            onClick={() => void handlePrimaryAction()}
            className={`group flex items-center gap-2 rounded-xl border border-amber-300/70 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/35 hover:bg-amber-100 dark:hover:bg-amber-900/45 text-slate-900 dark:text-amber-100 transition-all shadow-sm cursor-pointer ${
              compact ? 'px-2.5 py-1.5 text-xs font-bold' : 'w-full px-3 py-2 text-xs font-bold'
            }`}
            title="Instalar UNAH Score en Windows 10/11 o móvil con actualizaciones automáticas"
          >
            <img
              src="/unah-pumas-rounded.png"
              alt="Icono UNAH Score"
              className="w-5 h-5 rounded-md object-cover shrink-0 shadow-xs transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6"
            />
            <span className="truncate">{isInstallable ? 'Instalar App' : 'Instalar Windows / App'}</span>
            <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 ml-auto transition-transform duration-200 group-hover:translate-y-0.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="group flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all cursor-pointer"
            title="Estado de instalación y actualizaciones automáticas"
          >
            <img
              src="/unah-pumas-rounded.png"
              alt="UNAH Score instalada"
              className="w-4 h-4 rounded object-cover transition-transform duration-200 group-hover:scale-110"
            />
            <span>Actualizaciones</span>
          </button>
        )}
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50">
              <div className="flex items-center gap-3">
                <img
                  src="/unah-pumas-rounded.png"
                  alt="Logo UNAH Pumas"
                  className="w-11 h-11 rounded-2xl shadow-md ring-2 ring-amber-400/70 bg-white p-0.5"
                />
                <div>
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                    Instalar UNAH Score y Actualizaciones Automáticas
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Windows 10, Windows 11, Android e iOS con ícono oficial Pumas UNAH
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Auto update status */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        Actualizaciones automáticas activas
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300/90">
                        Cada mejora se descarga en segundo plano al abrir o recargar la app.
                      </p>
                    </div>
                  </div>
                  {needRefresh ? (
                    <button
                      type="button"
                      onClick={() => void applyUpdate()}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      Aplicar ahora
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleManualCheck()}
                      disabled={checkingUpdate}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-50 cursor-pointer shrink-0 disabled:opacity-60"
                    >
                      {checkingUpdate ? 'Buscando...' : 'Buscar ahora'}
                    </button>
                  )}
                </div>
                {updateStatus && (
                  <p className="mt-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    {updateStatus}
                  </p>
                )}
              </div>

              {/* Direct install option */}
              {isInstallable && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Laptop className="w-4 h-4 text-amber-600" />
                        Instalación directa con 1 clic ({isWindows ? 'Windows 10/11' : 'Navegador'})
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        Instala UNAH Score como aplicación nativa en tu escritorio/menú Inicio con el ícono Pumas UNAH y actualizaciones automáticas.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl bg-[#0F2744] hover:bg-[#173a64] text-white py-2.5 px-4 text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-amber-400" />
                    Instalar UNAH Score ahora
                  </button>
                </div>
              )}

              {/* Local Windows 10 & Windows 11 .exe Installer Wizard */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <MonitorDown className="w-4 h-4 text-[#0F2744] dark:text-amber-400 shrink-0" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Instalador local .exe para Windows 10 y Windows 11
                  </h4>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Descarga el instalador local <code className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[11px]">.exe</code> compatible con Windows 10 y Windows 11. Incluye asistente gráfico paso a paso en español, ícono oficial Pumas UNAH, acceso directo en Escritorio y Menú Inicio, y actualizaciones automáticas.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleDownloadExe()}
                    disabled={downloadingExe}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-bold text-xs px-3.5 py-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingExe
                      ? 'Generando instalador .exe...'
                      : 'Descargar Instalador .exe (Windows 10/11)'}
                  </button>
                </div>
                {downloadError && (
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    {downloadError}
                  </p>
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ejecutable nativo <span className="font-mono">UNAH-Score-Setup-Windows-10-11.exe</span> con asistente de instalación gráfico y desinstalador integrado. No requiere permisos de administrador.
                </p>
              </div>

              {/* iOS instructions */}
              {isIOS && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-sky-600" />
                    Instalar en iPhone / iPad
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    1. Toca el botón <strong>Compartir</strong> en Safari.<br />
                    2. Selecciona <strong>Agregar a pantalla de inicio</strong> para instalar con el escudo Pumas UNAH.
                  </p>
                </div>
              )}

              {!isInstallable && !isIOS && !isInstalled && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sugerencia: En Microsoft Edge o Google Chrome (Windows 10/11), también puedes usar el ícono de instalar en la barra de direcciones o descargar el asistente local arriba.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
