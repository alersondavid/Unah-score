import { useEffect, useState } from 'react';
import { GraduationCap } from 'lucide-react';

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
  const [proxyAttempted, setProxyAttempted] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setProxyAttempted(false);
    setLoadFailed(false);
  }, [imageUrl]);

  const cleanUrl = (imageUrl || '').trim();
  const isUnahHttps =
    cleanUrl.startsWith('https://www.unah.edu.hn/') ||
    cleanUrl.startsWith('https://serviciosestudiantiles.unah.edu.hn/');

  const displaySrc =
    proxyAttempted && isUnahHttps
      ? `/api/unah/faculty-logo-image?url=${encodeURIComponent(cleanUrl)}`
      : cleanUrl;

  const hasValidImage = cleanUrl.length > 0 && !loadFailed;

  if (hasValidImage) {
    return (
      <img
        src={displaySrc}
        alt={facultyName ? `Escudo de ${facultyName}` : `Imagen de ${careerName || 'la facultad'}`}
        referrerPolicy="no-referrer"
        onError={() => {
          if (!proxyAttempted && isUnahHttps) {
            setProxyAttempted(true);
          } else {
            setLoadFailed(true);
          }
        }}
        className={`${sizeClass} object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0`}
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
