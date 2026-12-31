import React from 'react';
import {
  Award,
  BookCheck,
  CalendarRange,
  CheckCircle2,
  Download,
  Laptop,
  LayoutDashboard,
  MonitorDown,
  Moon,
  MousePointerClick,
  RefreshCw,
  Share2,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { LempiraBillIcon } from './LempiraBillIcon';

export type WindowsInstallVisualStep = 'bar' | 'modal' | 'wizard' | 'desktop';

interface WindowsInstallStepVisualProps {
  step: WindowsInstallVisualStep;
}

export const WindowsInstallStepVisual: React.FC<WindowsInstallStepVisualProps> = ({
  step,
}) => {
  if (step === 'bar') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-gradient-to-br from-slate-100 via-sky-50/70 to-amber-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-3 sm:p-4 flex flex-col justify-between overflow-hidden select-none"
      >
        {/* Browser window chrome (Edge / Chrome) */}
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 shadow-sm overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200/80 dark:border-slate-700/70">
            <div className="flex items-center gap-1 shrink-0">
              <span className="w-2 h-2 rounded-full bg-rose-400/80" />
              <span className="w-2 h-2 rounded-full bg-amber-400/80" />
              <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
            </div>
            <div className="flex-1 flex items-center justify-between gap-2 rounded-md bg-white dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-700 px-2.5 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="truncate font-mono">unah-score · Edge / Chrome</span>
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold shrink-0 ring-1 ring-amber-400/80 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 rounded">
                <MonitorDown className="w-2.5 h-2.5" />
                <span className="hidden sm:inline">Instalar</span>
              </span>
            </div>
          </div>

          {/* Faithful mini replica of the real Liquid Glass toolbar */}
          <div className="p-2.5 sm:p-3 bg-slate-50/70 dark:bg-slate-950/40">
            <div className="liquid-glass-bar w-full justify-between px-1 py-1 gap-0.5 text-[9px] sm:text-[10px]">
              <div className="liquid-glass-btn flex-1 px-1.5 py-1 text-[9px] opacity-80">
                <Moon className="w-3 h-3 shrink-0" />
                <span className="hidden sm:inline">Oscuro</span>
              </div>
              <span className="liquid-glass-divider h-4" />
              <div className="liquid-glass-btn liquid-glass-btn-accent flex-1 px-1.5 py-1 text-[9px] opacity-85">
                <LempiraBillIcon className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline truncate">Cuenta</span>
              </div>
              <span className="liquid-glass-divider h-4" />

              {/* Real highlighted "Instalar App" button */}
              <div className="relative flex-[1.35] min-w-0">
                <div className="liquid-glass-btn liquid-glass-btn-amber w-full px-1.5 py-1 text-[9px] sm:text-[10px] font-bold ring-2 ring-amber-400 shadow-md shadow-amber-400/30">
                  <img
                    src="/unah-pumas-rounded.png"
                    alt=""
                    className="w-3.5 h-3.5 rounded object-cover shrink-0"
                  />
                  <span className="truncate">Instalar App</span>
                  <Download className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                </div>
                <MousePointerClick className="w-4 h-4 text-slate-900 dark:text-white drop-shadow-sm absolute -bottom-3.5 right-1.5" />
              </div>

              <span className="liquid-glass-divider h-4 hidden sm:block" />
              <div className="liquid-glass-btn flex-1 px-1.5 py-1 text-[9px] opacity-80 hidden sm:inline-flex">
                <Share2 className="w-3 h-3 shrink-0" />
                <span>Compartir</span>
              </div>
              <span className="liquid-glass-divider h-4" />
              <div className="liquid-glass-btn flex-1 px-1.5 py-1 text-[9px] opacity-80">
                <RefreshCw className="w-3 h-3 shrink-0" />
                <span className="hidden sm:inline truncate">UNAH</span>
              </div>
              <span className="liquid-glass-divider h-4" />
              <div className="liquid-glass-btn liquid-glass-btn-primary flex-1 px-1.5 py-1 text-[9px] opacity-90">
                <Upload className="w-3 h-3 shrink-0" />
                <span className="hidden sm:inline truncate">Pensum</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom legend anchored to the real icons */}
        <div className="flex items-center justify-between gap-2 pt-2 text-[10px] text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-4 h-4 rounded object-cover border border-slate-200 dark:border-slate-700 bg-white"
            />
            <span>Haz clic en &quot;Instalar App&quot; en la barra superior</span>
          </span>
          <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
            o en <MonitorDown className="inline w-3 h-3 mx-0.5 text-amber-600 dark:text-amber-400" /> arriba a la derecha
          </span>
        </div>
      </div>
    );
  }

  if (step === 'modal') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-slate-900/15 dark:bg-slate-950/70 p-2.5 sm:p-3 flex items-center justify-center overflow-hidden select-none"
      >
        <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
          {/* Real modal header */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src="/unah-pumas-rounded.png"
                alt=""
                className="w-7 h-7 rounded-lg ring-2 ring-amber-400/70 bg-white p-0.5 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-900 dark:text-white truncate leading-tight">
                  Instalar UNAH Score y Actualizaciones
                </p>
                <p className="text-[8.5px] text-slate-500 dark:text-slate-400 truncate">
                  Windows 10, Windows 11 · Ícono oficial Pumas UNAH
                </p>
              </div>
            </div>
            <X className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>

          <div className="p-2.5 space-y-2">
            {/* Auto-update strip */}
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 px-2.5 py-1.5">
              <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-[9.5px] font-bold text-emerald-900 dark:text-emerald-200 truncate">
                Actualizaciones automáticas activas
              </span>
            </div>

            {/* Option A & Option B side by side */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/60 dark:bg-amber-950/20 p-2 flex flex-col justify-between gap-1.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1 text-[9px] font-bold text-slate-900 dark:text-white">
                    <Laptop className="w-3 h-3 text-amber-600 shrink-0" />
                    <span>Opción A · 1 clic</span>
                  </div>
                  <p className="text-[8.5px] text-slate-600 dark:text-slate-300 leading-tight">
                    Directo desde Edge o Chrome.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-1 rounded-md bg-[#0F2744] text-white py-1 px-1.5 text-[9px] font-bold">
                  <Download className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                  <span className="truncate">Instalar ahora</span>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/50 p-2 flex flex-col justify-between gap-1.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1 text-[9px] font-bold text-slate-900 dark:text-white">
                    <MonitorDown className="w-3 h-3 text-[#0F2744] dark:text-amber-400 shrink-0" />
                    <span>Opción B · .exe</span>
                  </div>
                  <p className="text-[8.5px] text-slate-600 dark:text-slate-300 leading-tight">
                    Asistente local Windows 10/11.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-1 rounded-md bg-amber-400 text-slate-950 py-1 px-1.5 text-[9px] font-bold">
                  <Download className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">Descargar .exe</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'wizard') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-gradient-to-br from-sky-50 via-slate-100 to-slate-200/70 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-3 flex items-center justify-center gap-2.5 overflow-hidden select-none"
      >
        {/* SmartScreen mini card */}
        <div className="w-[44%] rounded-lg border border-sky-700/30 bg-[#0067b8] text-white p-2.5 shadow-md space-y-1.5 self-start mt-1">
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-200 shrink-0" />
            <span className="text-[9.5px] font-bold leading-tight">
              Windows SmartScreen
            </span>
          </div>
          <p className="text-[8.5px] text-sky-100 leading-snug">
            Si aparece el aviso preventivo:
          </p>
          <div className="space-y-1 pt-0.5 text-[8.5px]">
            <div className="underline text-white/95 font-medium">
              1. Más información
            </div>
            <div className="rounded bg-white/20 border border-white/40 px-1.5 py-0.5 text-center font-bold text-white">
              2. Ejecutar de todas formas
            </div>
          </div>
        </div>

        {/* Real Setup Wizard card */}
        <div className="w-[56%] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2.5 space-y-2 self-end mb-1">
          <div className="flex items-center gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-7 h-7 rounded-lg bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[9.5px] font-bold text-slate-900 dark:text-white truncate">
                Asistente UNAH Score
              </p>
              <p className="text-[8px] font-mono text-slate-500 dark:text-slate-400 truncate">
                UNAH-Score-Setup.exe
              </p>
            </div>
          </div>

          <div className="space-y-1 text-[8.5px] text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">Escritorio y Menú Inicio</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">Sin permisos de administrador</span>
            </div>
          </div>

          <div className="space-y-1 pt-0.5">
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div className="h-full w-full rounded-full bg-emerald-500" />
            </div>
            <p className="text-[8.5px] font-semibold text-emerald-700 dark:text-emerald-400 text-right">
              Instalación completada
            </p>
          </div>
        </div>
      </div>
    );
  }

  // step === 'desktop'
  return (
    <div
      aria-hidden="true"
      className="relative w-full h-full bg-gradient-to-br from-[#0F2744] via-[#163a66] to-[#0b1c30] flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Desktop area: shortcut + standalone app window */}
      <div className="flex-1 flex items-center gap-3 p-3 min-h-0">
        {/* Real desktop shortcut icon */}
        <div className="flex flex-col items-center gap-1 w-14 shrink-0">
          <div className="w-11 h-11 rounded-xl bg-white p-1 shadow-lg ring-2 ring-amber-400/80">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <span className="text-[9px] font-semibold text-white text-center leading-tight drop-shadow">
            UNAH Score
          </span>
        </div>

        {/* Standalone app window (no browser bars) */}
        <div className="flex-1 h-full min-h-[104px] rounded-lg border border-white/20 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col">
          {/* Minimal native window title bar */}
          <div className="flex items-center justify-between px-2 py-1 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-1.5 min-w-0">
              <img
                src="/unah-pumas-rounded.png"
                alt=""
                className="w-3.5 h-3.5 rounded object-cover shrink-0"
              />
              <span className="text-[9px] font-bold text-slate-800 dark:text-slate-100 truncate">
                UNAH Score
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400 text-[9px] leading-none">
              <span>—</span>
              <span>□</span>
              <X className="w-2.5 h-2.5" />
            </div>
          </div>

          {/* Mini app body using real sidebar icons */}
          <div className="flex-1 flex min-h-0">
            <div className="w-9 border-r border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex flex-col items-center gap-2 py-2 text-slate-500 dark:text-slate-400">
              <LayoutDashboard className="w-3 h-3 text-sky-600 dark:text-sky-400" />
              <BookCheck className="w-3 h-3" />
              <CalendarRange className="w-3 h-3" />
              <Award className="w-3 h-3" />
            </div>
            <div className="flex-1 p-2 flex flex-col justify-between gap-1.5">
              <div className="space-y-1">
                <div className="h-2 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                  <div className="h-7 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-800/60" />
                  <div className="h-7 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60" />
                  <div className="h-7 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60" />
                </div>
              </div>
              <div className="flex items-center gap-1 text-[8.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                <Sparkles className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">Ventana independiente · Auto-actualizable</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Realistic Windows 11-style taskbar */}
      <div className="h-8 bg-slate-950/75 backdrop-blur-md border-t border-white/15 px-3 flex items-center justify-between">
        <span className="text-[8.5px] text-white/70 hidden sm:inline">
          Anclado en barra de tareas
        </span>
        <div className="flex items-center gap-2 mx-auto sm:mx-0">
          <span className="w-4 h-4 rounded-sm bg-sky-400/90 grid grid-cols-2 gap-[1px] p-[2px]">
            <span className="bg-white/90 rounded-[1px]" />
            <span className="bg-white/90 rounded-[1px]" />
            <span className="bg-white/90 rounded-[1px]" />
            <span className="bg-white/90 rounded-[1px]" />
          </span>
          <span className="w-4 h-4 rounded bg-white/15" />
          <div className="relative flex flex-col items-center">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-5 h-5 rounded bg-white p-[1px] shadow ring-1 ring-amber-400/90"
            />
            <span className="w-2.5 h-[2px] rounded-full bg-amber-400 mt-[1px]" />
          </div>
          <span className="w-4 h-4 rounded bg-white/15" />
        </div>
        <span className="text-[8.5px] text-white/60 tabular-nums hidden sm:inline">
          Win 10/11
        </span>
      </div>
    </div>
  );
};
