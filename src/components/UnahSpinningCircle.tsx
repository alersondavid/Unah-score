interface UnahSpinningCircleProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showShield?: boolean;
  label?: string;
}

const SIZE_CLASSES: Record<NonNullable<UnahSpinningCircleProps['size']>, string> = {
  sm: 'w-4 h-4',
  md: 'w-12 h-12',
  lg: 'w-20 h-20',
  xl: 'w-48 h-48 sm:w-52 sm:h-52',
};

const STROKE_WIDTH: Record<NonNullable<UnahSpinningCircleProps['size']>, number> = {
  sm: 9,
  md: 7,
  lg: 6,
  xl: 4.5,
};

export function UnahSpinningCircle({
  size = 'lg',
  showShield = false,
  label = 'Cargando...',
}: UnahSpinningCircleProps) {
  const strokeWidth = STROKE_WIDTH[size];

  return (
    <div
      role="status"
      aria-label={label}
      className={`relative inline-flex items-center justify-center shrink-0 ${SIZE_CLASSES[size]}`}
    >
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="w-full h-full animate-unah-circle-spin"
      >
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-slate-200/80 dark:stroke-slate-800/90"
        />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray="175 95"
          className="animate-unah-circle-color"
        />
      </svg>

      {showShield && size !== 'sm' && (
        <div
          className={`absolute rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 shadow-xs flex items-center justify-center overflow-hidden ${
            size === 'md'
              ? 'inset-2 p-1'
              : size === 'lg'
                ? 'inset-3 p-1.5'
                : 'inset-5 p-3'
          }`}
        >
          <img
            src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
            alt="Escudo UNAH"
            className="w-full h-full object-contain"
          />
        </div>
      )}
    </div>
  );
}
