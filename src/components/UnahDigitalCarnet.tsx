import { GraduationCap } from 'lucide-react';

interface UnahDigitalCarnetProps {
  studentName: string;
  studentAccountNumber?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  careerName?: string;
  facultyName?: string;
  currentPeriodLabel?: string;
  carnetImageUrl?: string;
  facultyLogoUrl?: string;
  isLinked?: boolean;
  isRegistroLinked?: boolean;
  size?: 'card' | 'expanded';
  side?: 'front' | 'back';
}

const OFFICIAL_FRONT_TEMPLATE_URL = '/assets/aistudio/Front_Estudiantes_2e6247b4.jpg';

function getStudentInitials(fullName: string): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 'UN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Official UNAH Digital Student ID Card (Carné Digital).
 * Front uses the exact official yellow UNAH student card template supplied by the user,
 * overlaying only real student profile fields inside the open lower area without
 * covering the crest/wordmark (top-left) or diagonal amber graphic (top-right).
 * Never embeds QR codes outside Sincronización.
 */
export function UnahDigitalCarnet({
  studentName,
  studentAccountNumber,
  identityNumber,
  institutionalEmail,
  careerName,
  facultyName,
  currentPeriodLabel,
  carnetImageUrl,
  facultyLogoUrl,
  isLinked: _isLinked = false,
  isRegistroLinked: _isRegistroLinked = false,
  size = 'card',
  side = 'front',
}: UnahDigitalCarnetProps) {
  const isExpanded = size === 'expanded';
  const cleanName = (studentName || '').trim() || 'Estudiante UNAH';
  const cleanCareer = (careerName || '').trim() || 'Carrera Universitaria';
  const cleanFaculty = (facultyName || '').trim();
  const cleanAccount = (studentAccountNumber || '').trim();
  const cleanIdentity = (identityNumber || '').trim();
  const cleanEmail = (institutionalEmail || '').trim();
  const cleanPeriod = (currentPeriodLabel || '').trim();
  const initials = getStudentInitials(cleanName);

  // Cohesive Horizontal Official Back Side (Reverso) matching 1004x651 aspect ratio
  if (side === 'back') {
    return (
      <div
        className={`@container relative w-full ${
          isExpanded ? 'max-w-[620px] mx-auto shadow-xl' : 'shadow-sm'
        } aspect-[1004/651] overflow-hidden rounded-xl border border-[#003287]/25 bg-gradient-to-br from-[#ffd60a] via-[#ffcf00] to-[#ffc200] text-[#00224b] select-none flex flex-col carnet-diagonal-sheen`}
      >
        {/* Top UNAH official navy bar */}
        <div className="bg-[#003287] text-white px-[4.5%] py-[2.4%] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-[1.8cqw] min-w-0">
            <div className="w-[6.2cqw] h-[6.2cqw] rounded-md bg-white p-[0.4cqw] flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
                alt="Escudo UNAH"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="text-[clamp(10px,2.7cqw,16px)] font-black tracking-wider uppercase text-white">
                UNAH
              </p>
              <p className="text-[clamp(7px,1.45cqw,9.5px)] text-sky-100 uppercase tracking-wide truncate">
                Registro Estudiantil · DIPP
              </p>
            </div>
          </div>
          <span className="px-[2cqw] py-[0.7cqw] rounded bg-[#ffd200] text-[#00224b] text-[clamp(7px,1.5cqw,10px)] font-black uppercase tracking-wider shrink-0">
            Reverso
          </span>
        </div>

        {/* Center content */}
        <div className="relative flex-1 min-h-0 px-[5%] py-[3.2%] flex flex-col justify-between">
          <img
            src="/assets/aistudio/UNAH-escudo_0e4d8520.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute right-[5%] top-1/2 -translate-y-1/2 w-[30cqw] h-[30cqw] opacity-[0.07] object-contain"
          />

          <div className="relative z-10 space-y-[1.2cqw]">
            <p className="text-[clamp(8px,1.9cqw,12px)] font-black uppercase tracking-wider text-[#003287]">
              Universidad Nacional Autónoma de Honduras
            </p>
            <p className="text-[clamp(8px,1.8cqw,11.5px)] font-medium text-[#00224b]/90 leading-snug max-w-[92%]">
              Este carné estudiantil digital acredita al titular como estudiante matriculado de la
              Universidad Nacional Autónoma de Honduras. Es de uso personal e intransferible.
            </p>
          </div>

          <div className="relative z-10 rounded-lg border border-[#003287]/20 bg-white/75 backdrop-blur-[2px] px-[3%] py-[2%] grid grid-cols-2 gap-x-[3cqw] gap-y-[1.3cqw]">
            <div className="min-w-0">
              <p className="text-[clamp(6.5px,1.35cqw,9px)] font-bold uppercase tracking-wider text-[#003287]/75">
                No. de Cuenta
              </p>
              <p className="text-[clamp(8.5px,2.2cqw,13.5px)] font-mono font-black text-[#00224b] tabular-nums truncate">
                {cleanAccount || 'No vinculada'}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[clamp(6.5px,1.35cqw,9px)] font-bold uppercase tracking-wider text-[#003287]/75">
                {cleanPeriod ? 'Período Académico' : 'Identidad'}
              </p>
              <p className="text-[clamp(8.5px,2cqw,12.5px)] font-mono font-bold text-[#00224b] tabular-nums truncate">
                {cleanPeriod || cleanIdentity || 'No registrada'}
              </p>
            </div>
            {cleanPeriod && cleanIdentity && (
              <div className="min-w-0">
                <p className="text-[clamp(6.5px,1.35cqw,9px)] font-bold uppercase tracking-wider text-[#003287]/75">
                  Identidad
                </p>
                <p className="text-[clamp(8px,1.9cqw,11.5px)] font-mono font-bold text-[#00224b] tabular-nums truncate">
                  {cleanIdentity}
                </p>
              </div>
            )}
            {cleanEmail && (
              <div className={`min-w-0 ${cleanPeriod && cleanIdentity ? '' : 'col-span-2'}`}>
                <p className="text-[clamp(6.5px,1.35cqw,9px)] font-bold uppercase tracking-wider text-[#003287]/75">
                  Correo Institucional
                </p>
                <p
                  className="text-[clamp(7.5px,1.8cqw,11px)] font-mono font-semibold text-[#003287] truncate"
                  title={cleanEmail}
                >
                  {cleanEmail}
                </p>
              </div>
            )}
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 text-[clamp(7px,1.45cqw,9.5px)] font-bold text-[#00224b]/80">
            <span className="truncate">Dirección de Ingreso, Permanencia y Promoción</span>
            <span className="shrink-0 font-semibold text-[#003287]">
              serviciosestudiantiles.unah.edu.hn
            </span>
          </div>
        </div>

        {/* Bottom navy accent strip */}
        <div className="bg-[#00224b] text-white px-[4.5%] py-[1.6%] flex items-center justify-between gap-2 shrink-0 text-[clamp(7px,1.45cqw,9.5px)]">
          <span className="font-semibold uppercase tracking-wider text-sky-100 truncate">
            Carné Estudiantil Digital
          </span>
          <span className="font-black text-[#ffd200] shrink-0">DIPP · UNAH</span>
        </div>
      </div>
    );
  }

  // Official Horizontal UNAH Digital Student Card Front Face
  // Matches the official UNAH layout: white-framed portrait in top-right corner,
  // left-aligned CUENTA / NOMBRE / IDENTIDAD stack below the crest, preserving all current fields.
  return (
    <div
      className={`@container relative w-full ${
        isExpanded ? 'max-w-[620px] mx-auto shadow-xl' : 'shadow-sm'
      } aspect-[1004/651] overflow-hidden rounded-[clamp(12px,2.4cqw,20px)] border border-[#003287]/20 bg-[#ffd200] text-[#0b0f19] select-none carnet-diagonal-sheen`}
    >
      {/* Official UNAH Yellow Background Template (1004x651) */}
      <img
        src={OFFICIAL_FRONT_TEMPLATE_URL}
        alt="Formato oficial de carné digital estudiantil UNAH"
        className="w-full h-full object-cover object-center pointer-events-none"
      />

      {/* Top-Right Student Portrait Frame (official position) */}
      <div className="absolute top-[5.2%] right-[4.6%] w-[23%] h-[49.5%] rounded-[clamp(8px,1.8cqw,14px)] border-[clamp(2.5px,0.65cqw,4.5px)] border-white bg-white shadow-md overflow-hidden flex items-center justify-center z-10">
        {carnetImageUrl ? (
          <img
            src={carnetImageUrl}
            alt={`Fotografía de ${cleanName}`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
        ) : facultyLogoUrl ? (
          <img
            src={facultyLogoUrl}
            alt={cleanCareer}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain p-[10%] bg-white"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-b from-[#003287]/10 to-[#003287]/20 flex flex-col items-center justify-center gap-[4%] text-[#003287]">
            <span className="text-[clamp(16px,5.6cqw,34px)] font-black tracking-tight leading-none">
              {initials}
            </span>
            <GraduationCap className="w-[4.5cqw] h-[4.5cqw] opacity-80" />
          </div>
        )}
      </div>

      {/* Official Left-Aligned Student Information Zone */}
      <div className="absolute inset-x-[5.5%] top-[46.5%] bottom-[4.2%] flex flex-col justify-between z-10">
        {/* Top stack: CUENTA → NOMBRE (larger) → IDENTIDAD */}
        <div className="space-y-[0.85cqw]">
          <div className="w-[69%] min-w-0">
            <p className="text-[clamp(6.5px,1.5cqw,9.5px)] font-extrabold uppercase tracking-[0.08em] text-[#4c4b27] leading-none">
              Cuenta
            </p>
            <p className="mt-[0.25cqw] text-[clamp(15px,5.2cqw,33px)] font-black tracking-tight text-[#0b0f19] tabular-nums leading-none truncate">
              {cleanAccount || 'No vinculada'}
            </p>
          </div>

          <div className="w-[69%] min-w-0">
            <p className="text-[clamp(6.5px,1.5cqw,9.5px)] font-extrabold uppercase tracking-[0.08em] text-[#4c4b27] leading-none">
              Nombre
            </p>
            <p
              className="mt-[0.3cqw] text-[clamp(11px,3.25cqw,20.5px)] font-black uppercase tracking-tight text-[#0b0f19] leading-[1.06] line-clamp-2"
              title={cleanName}
            >
              {cleanName}
            </p>
          </div>

          {(cleanIdentity || cleanPeriod) && (
            <div className="grid grid-cols-12 gap-x-[2.5cqw] items-end">
              {cleanIdentity ? (
                <div className="col-span-7 min-w-0">
                  <p className="text-[clamp(6px,1.45cqw,9.5px)] font-extrabold uppercase tracking-[0.08em] text-[#4c4b27] leading-none">
                    Identidad
                  </p>
                  <p className="mt-[0.25cqw] text-[clamp(9px,2.45cqw,15.5px)] font-black text-[#0b0f19] tabular-nums leading-tight truncate">
                    {cleanIdentity}
                  </p>
                </div>
              ) : (
                <div className="col-span-7" />
              )}
              {cleanPeriod && (
                <div className="col-span-5 min-w-0 text-right">
                  <p className="text-[clamp(6px,1.35cqw,8.5px)] font-extrabold uppercase tracking-[0.08em] text-[#4c4b27] leading-none">
                    Período
                  </p>
                  <p
                    className="mt-[0.25cqw] text-[clamp(7.5px,1.85cqw,11.5px)] font-extrabold text-[#00224b] leading-tight truncate"
                    title={cleanPeriod}
                  >
                    {cleanPeriod}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Lower full-width band: Carrera, Facultad & Correo with slightly larger readable type */}
        <div className="border-t border-[#0b0f19]/15 pt-[0.8cqw] space-y-[0.35cqw]">
          <p
            className="text-[clamp(8.5px,2.35cqw,15px)] font-extrabold text-[#00224b] leading-tight truncate"
            title={cleanCareer}
          >
            <span className="font-extrabold uppercase tracking-[0.06em] text-[#4c4b27] text-[clamp(6.5px,1.5cqw,9.5px)] mr-[0.7cqw]">
              Carrera
            </span>
            {cleanCareer}
          </p>

          {cleanFaculty && (
            <p
              className="text-[clamp(7.5px,1.85cqw,12px)] font-bold uppercase tracking-wide text-[#0b0f19]/80 leading-tight truncate"
              title={cleanFaculty}
            >
              {cleanFaculty}
            </p>
          )}

          {cleanEmail && (
            <p
              className="text-[clamp(7px,1.6cqw,10.5px)] font-mono font-bold text-[#003287] leading-tight truncate"
              title={cleanEmail}
            >
              {cleanEmail}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
