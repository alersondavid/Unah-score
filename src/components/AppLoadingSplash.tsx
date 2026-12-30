import React from 'react';
import { UnahSpinningCircle } from './UnahSpinningCircle';

export const LinkingWaitNotice: React.FC<{ text: string }> = ({ text }) => (
  <div className="mt-2 max-w-xs mx-auto text-center space-y-1">
    <p className="text-xs font-bold tracking-wide text-amber-700 dark:text-amber-400">
      {text}
    </p>
    <p className="inline-flex items-center justify-center gap-1 text-[11px] font-bold tracking-widest text-slate-600 dark:text-slate-300">
      <span>ESPERAR</span>
      <span aria-hidden="true" className="inline-flex items-end gap-0.5 pb-0.5">
        <span className="w-1 h-1 rounded-full bg-amber-600 dark:bg-amber-400 animate-bounce [animation-delay:0ms]" />
        <span className="w-1 h-1 rounded-full bg-amber-600 dark:bg-amber-400 animate-bounce [animation-delay:150ms]" />
        <span className="w-1 h-1 rounded-full bg-amber-600 dark:bg-amber-400 animate-bounce [animation-delay:300ms]" />
      </span>
    </p>
  </div>
);

interface AppLoadingSplashProps {
  message?: string;
  notice?: string;
}

export const AppLoadingSplash: React.FC<AppLoadingSplashProps> = ({
  message = 'Cargando tu espacio académico UNAH...',
  notice,
}) => {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-6 py-10 transition-colors overflow-hidden">
      <div className="dash-scale-in relative flex flex-col items-center">
        {/* Subtle yellow light-reflection shadow behind the loading box */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-yellow-300/35 via-amber-200/25 to-yellow-300/30 dark:from-yellow-400/22 dark:via-amber-300/16 dark:to-yellow-400/20 blur-2xl animate-unah-yellow-glow"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-3xl bg-yellow-300/20 dark:bg-yellow-400/12 blur-lg animate-unah-yellow-glow"
        />

        <div className="relative z-10 flex flex-col items-center rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-yellow-300/35 dark:border-yellow-400/20 px-10 py-8 shadow-[0_14px_38px_-14px_rgba(250,204,21,0.3)] dark:shadow-[0_14px_42px_-12px_rgba(250,204,21,0.2)] backdrop-blur-xs">
          <div className="relative flex items-center justify-center">
            <UnahSpinningCircle size="xl" label={message} />
            <div className="absolute inset-4 rounded-full overflow-hidden bg-white shadow-xl shadow-[#0F2744]/15 dark:shadow-black/50 p-3 flex items-center justify-center border border-slate-200/80 dark:border-slate-700/80">
              <img
                src="/assets/aistudio/images__2__4b65ea4b.jpg"
                alt="Pumas UNAH"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
          </div>

          <p className="mt-5 text-center text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">
            {message}
          </p>
          {notice && <LinkingWaitNotice text={notice} />}
        </div>
      </div>
    </div>
  );
};
