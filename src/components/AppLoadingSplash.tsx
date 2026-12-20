import React from 'react';
import { UnahSpinningCircle } from './UnahSpinningCircle';

interface AppLoadingSplashProps {
  message?: string;
}

export const AppLoadingSplash: React.FC<AppLoadingSplashProps> = ({
  message = 'Cargando tu espacio académico UNAH...',
}) => {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-6 py-10 transition-colors">
      <div className="dash-scale-in relative flex flex-col items-center">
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

        <p className="mt-6 text-center text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">
          {message}
        </p>
      </div>
    </div>
  );
};
