export interface VoaeActivityLike {
  title?: string | null;
  ambit?: string | null;
  hours?: number | string | null;
  status?: string | null;
}

function normalizeVoaeText(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const EXCLUDED_NON_VOAE_TEXT_RE =
  /\bintroduccion\s+(?:a\s+la|de\s+la|a|de)\s+est(?:adistica|a\b)/i;

const UNAH_COURSE_CODE_TITLE_RE = /^[a-z]{2,4}\s*-?\s*\d{3,4}$/i;

export function isExcludedNonVoaeActivity(
  input?: string | VoaeActivityLike | null
): boolean {
  if (!input) return false;
  if (typeof input === 'string') {
    const norm = normalizeVoaeText(input);
    return Boolean(
      norm && (EXCLUDED_NON_VOAE_TEXT_RE.test(norm) || UNAH_COURSE_CODE_TITLE_RE.test(norm))
    );
  }
  const normTitle = normalizeVoaeText(input.title);
  const normAmbit = normalizeVoaeText(input.ambit);
  if (normTitle && UNAH_COURSE_CODE_TITLE_RE.test(normTitle)) return true;
  if (normTitle && EXCLUDED_NON_VOAE_TEXT_RE.test(normTitle)) return true;
  if (normAmbit && EXCLUDED_NON_VOAE_TEXT_RE.test(normAmbit)) return true;
  return false;
}

const NON_COMPLETED_VOAE_STATUS_RE =
  /(?:^|\b)(inscri\w*|preinscri\w*|matricul\w*|pendiente\w*|en\s*curso|en\s*proceso|en\s*ejecucion|en\s*espera|programad\w*|por\s*realizar|por\s*iniciar|proxim\w*|publicad\w*|abiert\w*|disponibl\w*|vigente|borrador|no\s*asist\w*|ausent\w*|inasist\w*|sin\s*asist\w*|rechaz\w*|cancel\w*|anulad\w*|descart\w*|reprob\w*|no\s*aprob\w*|sin\s*aprob\w*|no\s*realiz\w*|sin\s*realiz\w*|no\s*complet\w*|sin\s*complet\w*|incomplet\w*|no\s*finaliz\w*|sin\s*finaliz\w*|sin\s*acredit\w*|retirad\w*|desinscri\w*|expirad\w*)/i;

const COMPLETED_VOAE_STATUS_RE =
  /(?:^|\b)(aprob\w*|finaliz\w*|complet\w*|valid\w*|certif\w*|constanc\w*|historic\w*|asisti\w*|realiz\w*|acredit\w*|conclui\w*|culmin\w*|cerrad\w*|otorgad\w*|asignad\w*|cumplid\w*|registrad\w*|tomad\w*)/i;

/**
 * Returns true only for VOAE Art. 140 activities that were actually taken
 * and accredited (hours > 0 and a completed/accredited status), excluding
 * unrelated academic courses (e.g. MM100 / Introducción a/de la Estadística)
 * and activities that were only enrolled in, pending, cancelled, or not attended.
 */
export function isCompletedVoaeActivity(act: VoaeActivityLike): boolean {
  if (isExcludedNonVoaeActivity(act)) return false;
  const actHours = Math.max(0, Math.round(Number(act.hours) || 0));
  if (actHours <= 0) return false;
  const normStatus = normalizeVoaeText(act.status);
  if (!normStatus) return false;
  if (NON_COMPLETED_VOAE_STATUS_RE.test(normStatus)) return false;
  return COMPLETED_VOAE_STATUS_RE.test(normStatus);
}

export function filterCompletedVoaeActivities<T extends VoaeActivityLike>(
  activities: T[] | null | undefined
): T[] {
  if (!Array.isArray(activities)) return [];
  return activities.filter((act) => Boolean(act) && isCompletedVoaeActivity(act));
}
