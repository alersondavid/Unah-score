export type OfficialPortalId = 'registro' | 'campus' | 'voae';

interface OfficialPortalLogoProps {
  portal: OfficialPortalId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Renders the genuine official UNAH portal logos fetched from the live
 * institutional portals:
 * - Registro UNAH (`registro.unah.edu.hn`)
 * - Campus Virtual UNAH (`campusvirtualtrimestral.unah.edu.hn`)
 * - Artículo 140 VOAE (`articulo140-voae.unah.edu.hn`)
 */
export function OfficialPortalLogo({
  portal,
  size = 'md',
  className = '',
}: OfficialPortalLogoProps) {
  if (portal === 'registro') {
    const dims =
      size === 'xs'
        ? 'h-5 px-1.5 py-0.5 rounded'
        : size === 'sm'
          ? 'h-7 px-2 py-0.5 rounded-md'
          : size === 'lg'
            ? 'h-11 px-2.5 py-1.5 rounded-xl'
            : 'h-9 px-2 py-1 rounded-lg';

    return (
      <span
        className={`inline-flex items-center justify-center bg-white dark:bg-[#0F2744] border border-slate-200 dark:border-sky-900/60 shrink-0 ${dims} ${className}`}
      >
        <img
          src="/portals/registro-logo.png"
          alt="Logo oficial Registro UNAH"
          className="h-full w-auto object-contain dark:hidden"
        />
        <img
          src="/portals/registro-logo-blanco.png"
          alt="Logo oficial Registro UNAH"
          className="h-full w-auto object-contain hidden dark:block"
        />
      </span>
    );
  }

  if (portal === 'campus') {
    const dims =
      size === 'xs'
        ? 'h-5 px-1.5 py-0.5 rounded'
        : size === 'sm'
          ? 'h-7 px-2 py-0.5 rounded-md'
          : size === 'lg'
            ? 'h-11 px-2.5 py-1.5 rounded-xl'
            : 'h-9 px-2 py-1 rounded-lg';

    return (
      <span
        className={`inline-flex items-center justify-center bg-[#0F2744] border border-[#1d3e69] shrink-0 ${dims} ${className}`}
      >
        <img
          src="/portals/campus-cv-white.png"
          alt="Logo oficial Campus Virtual UNAH"
          className="h-full w-auto object-contain"
        />
      </span>
    );
  }

  // portal === 'voae' (Artículo 140 VOAE)
  const dims =
    size === 'xs'
      ? 'h-5 px-1.5 py-0.5 rounded'
      : size === 'sm'
        ? 'h-7 px-2 py-0.5 rounded-md'
        : size === 'lg'
          ? 'h-11 px-2.5 py-1.5 rounded-xl'
          : 'h-9 px-2 py-1 rounded-lg';

  return (
    <span
      className={`inline-flex items-center justify-center bg-white border border-slate-200 dark:border-slate-700 shrink-0 ${dims} ${className}`}
    >
      <img
        src="/portals/art140-logo.png"
        alt="Logo oficial Artículo 140 VOAE UNAH"
        className="h-full w-auto object-contain"
      />
    </span>
  );
}
