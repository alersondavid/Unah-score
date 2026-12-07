import { useEffect, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { isOfficialUnahPortalLogoUrl } from '../data/careerLogos';

interface FacultyEmblemProps {
  imageUrl?: string;
  facultyName?: string;
  careerName?: string;
  sizeClass?: string;
  iconClass?: string;
}

export function FacultyEmblem({
  imageUrl,
  facultyName,
  careerName,
  sizeClass = 'w-14 h-14 rounded-xl',
  iconClass = 'w-6 h-6',
}: FacultyEmblemProps) {
  const [loadFailed, setLoadFailed] = useState(false);
  const [directFallbackAttempted, setDirectFallbackAttempted] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
    setDirectFallbackAttempted(false);
  }, [imageUrl]);

  const cleanUrl = (imageUrl || '').trim();
  const isOfficialUnah = isOfficialUnahPortalLogoUrl(cleanUrl);
  const isHttpOnlyFaces = cleanUrl.startsWith('http://faces.unah.edu.hn/');

  // Proxy official *.unah.edu.hn career/faculty logos through our same-origin server endpoint
  // to guarantee clean rendering (handles mixed-content HTTP & cross-origin headers).
  const displaySrc =
    isOfficialUnah && (!directFallbackAttempted || isHttpOnlyFaces)
      ? `/api/unah/faculty-logo-image?url=${encodeURIComponent(cleanUrl)}`
      : cleanUrl;

  const hasValidImage = cleanUrl.length > 0 && !loadFailed;

  if (hasValidImage) {
    return (
      <img
        src={displaySrc}
        alt={
          careerName && careerName !== 'Carrera UNAH'
            ? `Logo oficial de ${careerName}`
            : facultyName
              ? `Escudo de ${facultyName}`
              : 'Logo oficial UNAH'
        }
        referrerPolicy="no-referrer"
        onError={() => {
          if (isOfficialUnah && !directFallbackAttempted && !isHttpOnlyFaces) {
            setDirectFallbackAttempted(true);
          } else {
            setLoadFailed(true);
          }
        }}
        className={`${sizeClass} object-contain p-0.5 border border-slate-200 dark:border-slate-700 bg-white shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      <GraduationCap className={iconClass} />
    </div>
  );
}
