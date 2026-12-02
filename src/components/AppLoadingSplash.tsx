import React from 'react';

interface AppLoadingSplashProps {
  message?: string;
}

export const AppLoadingSplash: React.FC<AppLoadingSplashProps> = ({
  message = 'Cargando tu espacio académico UNAH...',
}) => {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-6 py-10 transition-colors">
      <div className="relative flex flex-col items-center">
        <div className="w-40 h-40 sm:w-44 sm:h-44 rounded-[2rem] overflow-hidden bg-white shadow-2xl shadow-[#0F2744]/20 dark:shadow-black/50 ring-4 ring-amber-400/80 p-2.5 flex items-center justify-center">
          <img
            src="/assets/aistudio/images__2__4b65ea4b.jpg"
            alt="Pumas UNAH"
            className="w-full h-full object-contain rounded-[1.5rem]"
          />
        </div>

        <div className="mt-6 w-60 max-w-full">
          <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shadow-inner">
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#0F2744] via-amber-400 to-[#0F2744] animate-unah-loading-bar" />
          </div>
          <p className="mt-3 text-center text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">
            {message}
          </p>
        </div>
      </div>
    </div>
  );
};
