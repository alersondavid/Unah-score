import React from 'react';
import {
  Award,
  BookCheck,
  BookOpen,
  Bookmark,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  LayoutDashboard,
  Lock,
  Menu,
  MoreVertical,
  MousePointerClick,
  PlusSquare,
  RefreshCw,
  Share,
  Sparkles,
  Square,
  Star,
} from 'lucide-react';

export type MobileInstallVisualStep =
  | 'android-open'
  | 'android-menu'
  | 'android-confirm'
  | 'android-home'
  | 'ios-safari'
  | 'ios-sheet'
  | 'ios-confirm'
  | 'ios-home';

interface MobileInstallStepVisualProps {
  step: MobileInstallVisualStep;
}

export const MobileInstallStepVisual: React.FC<MobileInstallStepVisualProps> = ({
  step,
}) => {
  /* ==================== ANDROID (Chrome / Edge) ==================== */
  if (step === 'android-open') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-gradient-to-br from-slate-100 via-emerald-50/50 to-sky-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-3 flex items-center justify-center gap-3 overflow-hidden select-none"
      >
        {/* Android Chrome phone frame */}
        <div className="w-[62%] max-w-[235px] h-full rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex flex-col overflow-hidden">
          {/* Android status strip */}
          <div className="px-3 py-1 bg-slate-100 dark:bg-slate-800 flex items-center justify-between text-[8px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">9:41</span>
            <span>Chrome · Android</span>
          </div>

          {/* Chrome address bar with highlighted 3-dot menu */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
            <div className="flex-1 flex items-center gap-1 rounded-full bg-slate-200/75 dark:bg-slate-900 px-2 py-0.5 text-[8.5px] text-slate-600 dark:text-slate-300 min-w-0">
              <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate font-mono">unah-score</span>
            </div>
            <div className="relative shrink-0">
              <div className="w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-950/60 ring-2 ring-amber-400 flex items-center justify-center text-slate-900 dark:text-amber-300 shadow-sm">
                <MoreVertical className="w-3.5 h-3.5" />
              </div>
              <MousePointerClick className="w-3.5 h-3.5 text-slate-900 dark:text-white absolute -bottom-2.5 -right-1 drop-shadow" />
            </div>
          </div>

          {/* Real mobile app header preview */}
          <div className="flex-1 p-2.5 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-950/40">
            <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200/70 dark:border-slate-800">
              <Menu className="w-3 h-3 text-slate-500 shrink-0" />
              <img
                src="/unah-pumas-rounded.png"
                alt=""
                className="w-4 h-4 rounded object-cover shrink-0"
              />
              <span className="text-[9.5px] font-bold text-slate-900 dark:text-white truncate">
                UNAH Score
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 my-1">
              <div className="h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800" />
              <div className="h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800" />
            </div>
            <div className="h-2.5 w-3/4 rounded bg-slate-200/80 dark:bg-slate-800" />
          </div>
        </div>

        {/* Short callout */}
        <div className="hidden sm:flex flex-col gap-1.5 max-w-[130px] text-left">
          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-400">
            <MoreVertical className="w-3.5 h-3.5 shrink-0" />
            <span>Menú (3 puntos)</span>
          </div>
          <p className="text-[9.5px] text-slate-600 dark:text-slate-300 leading-snug">
            Toca el ícono arriba a la derecha en Google Chrome o Microsoft Edge.
          </p>
        </div>
      </div>
    );
  }

  if (step === 'android-menu') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-gradient-to-br from-slate-100 via-slate-50 to-emerald-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-3 flex items-center justify-center overflow-hidden select-none"
      >
        <div className="w-full max-w-[260px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
          {/* Quick Chrome action icons row */}
          <div className="flex items-center justify-around px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400">
            <ChevronRight className="w-3.5 h-3.5" />
            <Star className="w-3.5 h-3.5" />
            <Download className="w-3.5 h-3.5" />
            <RefreshCw className="w-3.5 h-3.5" />
          </div>

          <div className="p-1.5 space-y-1 text-[10px] text-slate-600 dark:text-slate-300">
            <div className="px-2.5 py-1 flex items-center gap-2 opacity-60">
              <Share className="w-3 h-3" />
              <span>Compartir</span>
            </div>

            {/* Highlighted real option */}
            <div className="relative px-2.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-400/90 flex items-center justify-between gap-2 text-slate-900 dark:text-amber-100 font-bold shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src="/unah-pumas-rounded.png"
                  alt=""
                  className="w-4 h-4 rounded object-cover shrink-0 bg-white"
                />
                <span className="truncate">Instalar aplicación</span>
              </div>
              <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <MousePointerClick className="w-3.5 h-3.5 text-slate-900 dark:text-white absolute -bottom-2 right-2 drop-shadow" />
            </div>

            <div className="px-2.5 py-1 flex items-center gap-2 opacity-55">
              <Square className="w-3 h-3" />
              <span className="truncate">Agregar a pantalla principal</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'android-confirm') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-slate-900/20 dark:bg-slate-950/75 p-3 flex items-center justify-center overflow-hidden select-none"
      >
        {/* Native-style Android install prompt */}
        <div className="w-full max-w-[270px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3.5 space-y-3">
          <div className="space-y-1">
            <p className="text-[11px] font-bold text-slate-900 dark:text-white">
              ¿Instalar aplicación?
            </p>
            <p className="text-[9px] text-slate-500 dark:text-slate-400">
              Se añadirá a tu pantalla de inicio y cajón de apps.
            </p>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-9 h-9 rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-amber-400/70 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold text-slate-900 dark:text-white truncate">
                UNAH Score
              </p>
              <p className="text-[8.5px] text-slate-500 dark:text-slate-400 truncate">
                Actualizaciones automáticas
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <span className="px-2.5 py-1 text-[9.5px] font-semibold text-slate-500 dark:text-slate-400">
              Cancelar
            </span>
            <div className="relative">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#0F2744] dark:bg-sky-600 text-white px-3.5 py-1 text-[9.5px] font-bold shadow ring-2 ring-amber-400/80">
                <Download className="w-2.5 h-2.5 text-amber-400" />
                <span>Instalar</span>
              </span>
              <MousePointerClick className="w-3.5 h-3.5 text-slate-900 dark:text-white absolute -bottom-2.5 right-0 drop-shadow" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'android-home') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-gradient-to-br from-[#0F2744] via-[#173a64] to-[#0c2038] p-3 flex items-center justify-center gap-3 overflow-hidden select-none"
      >
        {/* Android home screen preview */}
        <div className="w-[46%] max-w-[165px] h-full rounded-2xl border-2 border-white/20 bg-white/10 backdrop-blur-xs p-2.5 flex flex-col justify-between">
          <div className="text-[8px] font-semibold text-white/80 flex justify-between">
            <span className="tabular-nums">9:42</span>
            <span>Inicio</span>
          </div>

          <div className="grid grid-cols-3 gap-2 place-items-center my-auto">
            <span className="w-7 h-7 rounded-xl bg-white/15" />
            <div className="flex flex-col items-center gap-0.5">
              <div className="w-9 h-9 rounded-xl bg-white p-0.5 shadow-lg ring-2 ring-amber-400">
                <img
                  src="/unah-pumas-rounded.png"
                  alt=""
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
              <span className="text-[7.5px] font-bold text-white whitespace-nowrap">
                UNAH Score
              </span>
            </div>
            <span className="w-7 h-7 rounded-xl bg-white/15" />
            <span className="w-7 h-7 rounded-xl bg-white/10" />
            <span className="w-7 h-7 rounded-xl bg-white/10" />
            <span className="w-7 h-7 rounded-xl bg-white/10" />
          </div>

          <div className="flex items-center justify-center gap-1 text-[8px] font-semibold text-emerald-300">
            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
            <span className="truncate">Instalada</span>
          </div>
        </div>

        {/* Standalone mobile view badge */}
        <div className="flex-1 max-w-[165px] rounded-xl border border-white/20 bg-white/95 dark:bg-slate-900 p-2.5 shadow-xl space-y-2">
          <div className="flex items-center gap-1.5">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-5 h-5 rounded-md object-cover bg-white shrink-0"
            />
            <span className="text-[9.5px] font-bold text-slate-900 dark:text-white truncate">
              UNAH Score
            </span>
          </div>
          <div className="flex items-center justify-around py-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
            <LayoutDashboard className="w-3 h-3 text-sky-600 dark:text-sky-400" />
            <BookCheck className="w-3 h-3" />
            <CalendarRange className="w-3 h-3" />
            <Award className="w-3 h-3" />
          </div>
          <div className="flex items-center gap-1 text-[8.5px] font-semibold text-emerald-700 dark:text-emerald-400 leading-tight">
            <Sparkles className="w-2.5 h-2.5 shrink-0" />
            <span>Pantalla completa y al día</span>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== iOS (iPhone / iPad — Safari) ==================== */
  if (step === 'ios-safari') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-gradient-to-br from-slate-100 via-sky-50/70 to-indigo-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-3 flex items-center justify-center gap-3 overflow-hidden select-none"
      >
        <div className="w-[62%] max-w-[235px] h-full rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex flex-col overflow-hidden">
          <div className="px-3 py-1 bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-[8px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">9:41</span>
            <span>Safari · iPhone</span>
          </div>

          {/* Real app mini preview */}
          <div className="flex-1 p-2.5 flex flex-col justify-between bg-slate-50/60 dark:bg-slate-950/40">
            <div className="flex items-center gap-2 pb-1.5 border-b border-slate-200/70 dark:border-slate-800">
              <img
                src="/unah-pumas-rounded.png"
                alt=""
                className="w-4 h-4 rounded object-cover shrink-0"
              />
              <span className="text-[9.5px] font-bold text-slate-900 dark:text-white truncate">
                UNAH Score
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 my-1">
              <div className="h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800" />
              <div className="h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800" />
            </div>
          </div>

          {/* Safari bottom address bar + toolbar with highlighted Share */}
          <div className="border-t border-slate-200 dark:border-slate-700 bg-slate-100/95 dark:bg-slate-800/95 px-2.5 py-1.5 space-y-1">
            <div className="rounded-md bg-white dark:bg-slate-900 px-2 py-0.5 text-[8px] text-center text-slate-500 dark:text-slate-400 font-mono truncate border border-slate-200/80 dark:border-slate-700">
              unah-score
            </div>
            <div className="flex items-center justify-around text-sky-600 dark:text-sky-400">
              <ChevronLeft className="w-3 h-3 opacity-45" />
              <ChevronRight className="w-3 h-3 opacity-45" />
              <div className="relative">
                <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-950/60 ring-2 ring-amber-400 flex items-center justify-center text-sky-700 dark:text-amber-300 shadow-sm">
                  <Share className="w-3.5 h-3.5" />
                </span>
                <MousePointerClick className="w-3.5 h-3.5 text-slate-900 dark:text-white absolute -top-2 -right-2.5 drop-shadow" />
              </div>
              <BookOpen className="w-3 h-3 opacity-60" />
              <Copy className="w-3 h-3 opacity-60" />
            </div>
          </div>
        </div>

        <div className="hidden sm:flex flex-col gap-1.5 max-w-[130px] text-left">
          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 dark:text-sky-400">
            <Share className="w-3.5 h-3.5 shrink-0" />
            <span>Botón Compartir</span>
          </div>
          <p className="text-[9.5px] text-slate-600 dark:text-slate-300 leading-snug">
            En Safari, toca el ícono inferior de Compartir.
          </p>
        </div>
      </div>
    );
  }

  if (step === 'ios-sheet') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-slate-900/15 dark:bg-slate-950/70 p-3 flex items-center justify-center overflow-hidden select-none"
      >
        <div className="w-full max-w-[268px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 shadow-xl p-2.5 space-y-2">
          {/* iOS Share Sheet header */}
          <div className="flex items-center gap-2 px-1">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-7 h-7 rounded-lg bg-white p-0.5 shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-900 dark:text-white truncate">
                UNAH Score
              </p>
              <p className="text-[8px] text-slate-500 dark:text-slate-400 truncate">
                Control Académico · Safari
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700 text-[9.5px]">
            <div className="px-2.5 py-1.5 flex items-center justify-between text-slate-500 dark:text-slate-400 opacity-70">
              <span>Copiar</span>
              <Copy className="w-3 h-3" />
            </div>
            <div className="px-2.5 py-1.5 flex items-center justify-between text-slate-500 dark:text-slate-400 opacity-70">
              <span>Agregar marcador</span>
              <Bookmark className="w-3 h-3" />
            </div>
            {/* Highlighted iOS action */}
            <div className="relative px-2.5 py-2 flex items-center justify-between bg-amber-50 dark:bg-amber-950/35 text-slate-900 dark:text-amber-100 font-bold ring-2 ring-amber-400 rounded-b-xl">
              <span className="truncate">Agregar a pantalla de inicio</span>
              <PlusSquare className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <MousePointerClick className="w-3.5 h-3.5 text-slate-900 dark:text-white absolute -bottom-2 right-2 drop-shadow" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'ios-confirm') {
    return (
      <div
        aria-hidden="true"
        className="relative w-full h-full bg-slate-900/20 dark:bg-slate-950/75 p-3 flex items-center justify-center overflow-hidden select-none"
      >
        <div className="w-full max-w-[270px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 shadow-2xl overflow-hidden">
          {/* iOS modal top bar */}
          <div className="flex items-center justify-between px-3 py-2 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[9.5px]">
            <span className="text-sky-600 dark:text-sky-400 font-medium">
              Cancelar
            </span>
            <span className="font-bold text-slate-900 dark:text-white truncate mx-1">
              Pantalla de inicio
            </span>
            <div className="relative shrink-0">
              <span className="inline-flex items-center rounded-md bg-sky-600 text-white px-2 py-0.5 font-bold ring-2 ring-amber-400">
                Agregar
              </span>
              <MousePointerClick className="w-3.5 h-3.5 text-slate-900 dark:text-white absolute -bottom-2.5 right-0 drop-shadow" />
            </div>
          </div>

          <div className="p-3 flex items-center gap-3">
            <img
              src="/unah-pumas-rounded.png"
              alt=""
              className="w-11 h-11 rounded-[12px] bg-white p-0.5 shadow-md ring-1 ring-slate-200 dark:ring-slate-700 shrink-0"
            />
            <div className="flex-1 min-w-0 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 space-y-1">
              <p className="text-[10.5px] font-bold text-slate-900 dark:text-white truncate">
                UNAH Score
              </p>
              <p className="text-[8px] font-mono text-slate-400 truncate border-t border-slate-100 dark:border-slate-700 pt-1">
                unah-score · Web App
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ios-home
  return (
    <div
      aria-hidden="true"
      className="relative w-full h-full bg-gradient-to-br from-[#0F2744] via-[#1c3d69] to-[#0a1c33] p-3 flex items-center justify-center gap-3 overflow-hidden select-none"
    >
      <div className="w-[46%] max-w-[165px] h-full rounded-2xl border-2 border-white/20 bg-white/10 backdrop-blur-xs p-2.5 flex flex-col justify-between">
        <div className="text-[8px] font-semibold text-white/80 flex justify-between">
          <span className="tabular-nums">9:42</span>
          <span>iPhone</span>
        </div>

        <div className="grid grid-cols-3 gap-2 place-items-center my-auto">
          <span className="w-7 h-7 rounded-[9px] bg-white/15" />
          <span className="w-7 h-7 rounded-[9px] bg-white/15" />
          <div className="flex flex-col items-center gap-0.5">
            <div className="w-9 h-9 rounded-[11px] bg-white p-0.5 shadow-lg ring-2 ring-amber-400">
              <img
                src="/unah-pumas-rounded.png"
                alt=""
                className="w-full h-full object-contain rounded-[9px]"
              />
            </div>
            <span className="text-[7.5px] font-bold text-white whitespace-nowrap">
              UNAH Score
            </span>
          </div>
          <span className="w-7 h-7 rounded-[9px] bg-white/10" />
          <span className="w-7 h-7 rounded-[9px] bg-white/10" />
          <span className="w-7 h-7 rounded-[9px] bg-white/10" />
        </div>

        {/* iOS Dock */}
        <div className="h-5 rounded-full bg-white/15 px-2 flex items-center justify-around">
          <span className="w-3 h-3 rounded bg-white/40" />
          <span className="w-3 h-3 rounded bg-white/40" />
          <span className="w-3 h-3 rounded bg-white/40" />
        </div>
      </div>

      <div className="flex-1 max-w-[165px] rounded-xl border border-white/20 bg-white/95 dark:bg-slate-900 p-2.5 shadow-xl space-y-2">
        <div className="flex items-center gap-1.5">
          <img
            src="/unah-pumas-rounded.png"
            alt=""
            className="w-5 h-5 rounded-md object-cover bg-white shrink-0"
          />
          <span className="text-[9.5px] font-bold text-slate-900 dark:text-white truncate">
            UNAH Score
          </span>
        </div>
        <div className="flex items-center justify-around py-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
          <LayoutDashboard className="w-3 h-3 text-sky-600 dark:text-sky-400" />
          <BookCheck className="w-3 h-3" />
          <CalendarRange className="w-3 h-3" />
          <Award className="w-3 h-3" />
        </div>
        <div className="flex items-center gap-1 text-[8.5px] font-semibold text-emerald-700 dark:text-emerald-400 leading-tight">
          <Sparkles className="w-2.5 h-2.5 shrink-0" />
          <span>Sin barras de Safari · Al día</span>
        </div>
      </div>
    </div>
  );
};
