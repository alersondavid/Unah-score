import { jsPDF } from 'jspdf';
import type { VoaeActivitySummary } from '../components/Art140Card';
import { EMPTY_ART140_HOURS, type Art140Areas, type UserProfile } from '../types/academic';
import { resolveStatementHeaderIdentity } from './accountStatementPdf';
import { drawSunWatermarkOnAllPages, loadSunWatermarkDataUrl } from './pdfWatermark';
import { isCompletedVoaeActivity, isExcludedNonVoaeActivity } from './voaeFilter';

export { isCompletedVoaeActivity };

const TARGET_TOTAL_HOURS = 60;
const SUGGESTED_AREA_TARGET = 15;

interface Art140AreaSummaryRow {
  key: keyof Art140Areas;
  label: string;
  description: string;
  hours: number;
  suggestedTarget: number;
  percentOfTarget: number;
}

function resolveProxiedImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname.toLowerCase().endsWith('.unah.edu.hn') ||
      parsed.hostname.toLowerCase() === 'unah.edu.hn'
    ) {
      return `/api/unah/faculty-logo-image?url=${encodeURIComponent(trimmed)}`;
    }
  } catch {
    return trimmed;
  }
  return trimmed;
}

async function loadImageAsDataUrl(
  src?: string,
  options?: { preferPng?: boolean; preserveTransparency?: boolean }
): Promise<{
  dataUrl: string;
  format: 'JPEG' | 'PNG';
  width: number;
  height: number;
} | null> {
  const clean = (src || '').trim();
  if (!clean) return null;
  const loadSrc = resolveProxiedImageUrl(clean);
  const keepRawPng = clean.startsWith('data:image/png');
  const keepRawJpeg =
    clean.startsWith('data:image/jpeg') || clean.startsWith('data:image/jpg');
  const preferPng = Boolean(options?.preferPng || options?.preserveTransparency);
  const preserveTransparency = Boolean(options?.preserveTransparency);

  return new Promise((resolve) => {
    const img = new Image();
    if (!loadSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const natW = img.naturalWidth || 300;
      const natH = img.naturalHeight || 360;
      if (keepRawPng) {
        return resolve({
          dataUrl: clean,
          format: 'PNG',
          width: natW,
          height: natH,
        });
      }
      if (keepRawJpeg && !preferPng) {
        return resolve({
          dataUrl: clean,
          format: 'JPEG',
          width: natW,
          height: natH,
        });
      }
      try {
        const canvas = document.createElement('canvas');
        canvas.width = natW;
        canvas.height = natH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        if (preserveTransparency) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0);
        if (preferPng) {
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            format: 'PNG',
            width: canvas.width,
            height: canvas.height,
          });
        } else {
          resolve({
            dataUrl: canvas.toDataURL('image/jpeg', 0.92),
            format: 'JPEG',
            width: canvas.width,
            height: canvas.height,
          });
        }
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = loadSrc;
  });
}

async function loadFirstAvailableLogo(candidates: Array<string | undefined>) {
  const unique = Array.from(
    new Set(candidates.map((u) => (u || '').trim()).filter(Boolean))
  );
  for (const candidate of unique) {
    const loaded = await loadImageAsDataUrl(candidate, { preferPng: true });
    if (loaded) return loaded;
  }
  return null;
}

function formatActivityDate(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '—';
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  return clean.slice(0, 14);
}

function normalizeStatusText(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function mapAmbitToArt140Key(rawAmbit: string): keyof Art140Areas | null {
  const norm = normalizeStatusText(rawAmbit);
  if (/cientif|academ|investig/.test(norm)) return 'cientifico';
  if (/cultur|artist/.test(norm)) return 'cultural';
  if (/deport|recrea/.test(norm)) return 'deportivo';
  if (/social|volunt|comunit/.test(norm)) return 'social';
  return null;
}

function deriveAreaHoursFromActivities(activities: VoaeActivitySummary[]): Art140Areas {
  const acc: Art140Areas = { cientifico: 0, cultural: 0, deportivo: 0, social: 0 };
  for (const act of activities) {
    const h = Math.max(0, Math.round(Number(act.hours) || 0));
    if (h <= 0) continue;
    const parts = String(act.ambit || '')
      .split(/[,/|;]+/)
      .map((p) => mapAmbitToArt140Key(p))
      .filter((k): k is keyof Art140Areas => Boolean(k));
    const uniqueKeys = Array.from(new Set(parts));
    if (uniqueKeys.length === 1) {
      acc[uniqueKeys[0]] += h;
    } else if (uniqueKeys.length > 1) {
      const base = Math.floor(h / uniqueKeys.length);
      let rem = h - base * uniqueKeys.length;
      for (const key of uniqueKeys) {
        acc[key] += base + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
      }
    }
  }
  return acc;
}

export async function exportArt140HistoryPdf(params: {
  profile: UserProfile | null;
  fallbackDisplayName?: string;
  hours?: Art140Areas | null;
  activities?: VoaeActivitySummary[];
}): Promise<void> {
  const { profile, fallbackDisplayName } = params;
  const rawInputActivities = Array.isArray(params.activities) ? params.activities : [];
  const removedNonVoaeActivities = rawInputActivities.filter((act) =>
    isExcludedNonVoaeActivity(act)
  );
  const allActivities = rawInputActivities.filter(
    (act) => !isExcludedNonVoaeActivity(act)
  );
  const completedActivities = allActivities.filter(isCompletedVoaeActivity);
  const excludedActivitiesCount = Math.max(0, allActivities.length - completedActivities.length);
  const completedActivitiesHoursSum = completedActivities.reduce(
    (sum, act) => sum + Math.max(0, Math.round(Number(act.hours) || 0)),
    0
  );

  const rawResolvedHours: Art140Areas = params.hours ?? profile?.art140Hours ?? EMPTY_ART140_HOURS;
  const sanitizedRawHours: Art140Areas = {
    cientifico: Math.max(0, Math.round(Number(rawResolvedHours.cientifico) || 0)),
    cultural: Math.max(0, Math.round(Number(rawResolvedHours.cultural) || 0)),
    deportivo: Math.max(0, Math.round(Number(rawResolvedHours.deportivo) || 0)),
    social: Math.max(0, Math.round(Number(rawResolvedHours.social) || 0)),
  };
  const rawResolvedSum =
    sanitizedRawHours.cientifico +
    sanitizedRawHours.cultural +
    sanitizedRawHours.deportivo +
    sanitizedRawHours.social;

  let adjustedHours: Art140Areas = { ...sanitizedRawHours };
  const removedSum = removedNonVoaeActivities.reduce(
    (sum, act) => sum + Math.max(0, Math.round(Number(act.hours) || 0)),
    0
  );
  if (
    removedNonVoaeActivities.length > 0 &&
    removedSum > 0 &&
    rawResolvedSum === completedActivitiesHoursSum + removedSum
  ) {
    const removedByArea = deriveAreaHoursFromActivities(removedNonVoaeActivities);
    let excess = removedSum;
    for (const key of ['cientifico', 'cultural', 'deportivo', 'social'] as const) {
      if (excess <= 0) break;
      const deduct = Math.min(adjustedHours[key], removedByArea[key], excess);
      if (deduct > 0) {
        adjustedHours[key] -= deduct;
        excess -= deduct;
      }
    }
  }

  const adjustedSum =
    adjustedHours.cientifico +
    adjustedHours.cultural +
    adjustedHours.deportivo +
    adjustedHours.social;

  const resolvedHours: Art140Areas =
    adjustedSum === 0 && completedActivities.length > 0
      ? deriveAreaHoursFromActivities(completedActivities)
      : adjustedHours;

  const areaRows: Art140AreaSummaryRow[] = [
    {
      key: 'cientifico',
      label: 'Científico / Académico',
      description: 'Congresos, seminarios, tutorías e investigación',
      hours: Math.max(0, Math.round(Number(resolvedHours.cientifico) || 0)),
      suggestedTarget: SUGGESTED_AREA_TARGET,
      percentOfTarget: Math.min(
        100,
        Math.round(((Number(resolvedHours.cientifico) || 0) / SUGGESTED_AREA_TARGET) * 100)
      ),
    },
    {
      key: 'cultural',
      label: 'Cultural / Artístico',
      description: 'Talleres, eventos artísticos y representación cultural',
      hours: Math.max(0, Math.round(Number(resolvedHours.cultural) || 0)),
      suggestedTarget: SUGGESTED_AREA_TARGET,
      percentOfTarget: Math.min(
        100,
        Math.round(((Number(resolvedHours.cultural) || 0) / SUGGESTED_AREA_TARGET) * 100)
      ),
    },
    {
      key: 'deportivo',
      label: 'Deportivo',
      description: 'Torneos, disciplinas y ligas universitarias UNAH',
      hours: Math.max(0, Math.round(Number(resolvedHours.deportivo) || 0)),
      suggestedTarget: SUGGESTED_AREA_TARGET,
      percentOfTarget: Math.min(
        100,
        Math.round(((Number(resolvedHours.deportivo) || 0) / SUGGESTED_AREA_TARGET) * 100)
      ),
    },
    {
      key: 'social',
      label: 'Social / Voluntariado',
      description: 'Vinculación universidad-sociedad y servicio comunitario',
      hours: Math.max(0, Math.round(Number(resolvedHours.social) || 0)),
      suggestedTarget: SUGGESTED_AREA_TARGET,
      percentOfTarget: Math.min(
        100,
        Math.round(((Number(resolvedHours.social) || 0) / SUGGESTED_AREA_TARGET) * 100)
      ),
    },
  ];

  const areasHoursSum = areaRows.reduce((sum, r) => sum + r.hours, 0);
  const totalHours = areasHoursSum > 0 ? areasHoursSum : completedActivitiesHoursSum;
  const remainingHours = Math.max(0, TARGET_TOTAL_HOURS - totalHours);
  const progressPct = Math.min(100, Math.round((totalHours / TARGET_TOTAL_HOURS) * 100));
  const areasParticipated = areaRows.filter((r) => r.hours > 0).length;

  const {
    resolvedStudentName,
    resolvedInstitutionalEmail,
    resolvedIdentityNumber,
    careerVisual,
    resolvedCareerLogoUrl,
  } = resolveStatementHeaderIdentity(profile, fallbackDisplayName);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // 1. Official UNAH dark navy + gold top banner
  doc.setFillColor(15, 39, 68);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 34, pageWidth, 1.8, 'F');

  const bannerLogoSize = 22;
  const bannerLogoX = pageWidth - margin - bannerLogoSize;
  const bannerLogoY = 6;
  const [careerLogoLoaded, unahWhiteLogoLoaded, sunWatermark] = await Promise.all([
    loadFirstAvailableLogo([
      resolvedCareerLogoUrl,
      careerVisual.autoCareerLogoUrl,
      profile?.facultyImageUrl,
      '/assets/aistudio/UNAH-escudo_0e4d8520.png',
    ]),
    loadImageAsDataUrl('/assets/aistudio/unah-escudo-blanco.png', {
      preferPng: true,
      preserveTransparency: true,
    }),
    loadSunWatermarkDataUrl(0.24),
  ]);

  let logosLeftEdgeX = bannerLogoX;

  // White line-art UNAH university logo (no background) placed next to career logo
  if (unahWhiteLogoLoaded) {
    try {
      const unahMaxH = 24;
      const unahMaxW = 18;
      const ratio = Math.min(
        unahMaxW / unahWhiteLogoLoaded.width,
        unahMaxH / unahWhiteLogoLoaded.height
      );
      const unahDrawW = unahWhiteLogoLoaded.width * ratio;
      const unahDrawH = unahWhiteLogoLoaded.height * ratio;
      const unahX = bannerLogoX - 4 - unahDrawW;
      const unahY = (34 - unahDrawH) / 2;
      doc.addImage(
        unahWhiteLogoLoaded.dataUrl,
        unahWhiteLogoLoaded.format,
        unahX,
        unahY,
        unahDrawW,
        unahDrawH
      );
      logosLeftEdgeX = unahX;
    } catch {
      logosLeftEdgeX = bannerLogoX;
    }
  }

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(245, 158, 11);
  doc.roundedRect(bannerLogoX, bannerLogoY, bannerLogoSize, bannerLogoSize, 2.5, 2.5, 'FD');

  if (careerLogoLoaded) {
    try {
      const pad = 1.6;
      const innerSize = bannerLogoSize - pad * 2;
      const ratio = Math.min(
        innerSize / careerLogoLoaded.width,
        innerSize / careerLogoLoaded.height
      );
      const drawW = careerLogoLoaded.width * ratio;
      const drawH = careerLogoLoaded.height * ratio;
      const dx = bannerLogoX + (bannerLogoSize - drawW) / 2;
      const dy = bannerLogoY + (bannerLogoSize - drawH) / 2;
      doc.addImage(
        careerLogoLoaded.dataUrl,
        careerLogoLoaded.format,
        dx,
        dy,
        drawW,
        drawH
      );
    } catch {
      doc.setTextColor(15, 39, 68);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(
        careerVisual.badgeCode || 'UNAH',
        bannerLogoX + bannerLogoSize / 2,
        bannerLogoY + 12.5,
        { align: 'center' }
      );
    }
  } else {
    doc.setTextColor(15, 39, 68);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(
      careerVisual.badgeCode || 'UNAH',
      bannerLogoX + bannerLogoSize / 2,
      bannerLogoY + 12.5,
      { align: 'center' }
    );
  }

  const bannerTextMaxW = logosLeftEdgeX - margin - 6;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.6);
  doc.text('HISTORIAL DE HORAS VOAE · ARTÍCULO 140', margin, 14, {
    maxWidth: bannerTextMaxW,
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.text(
    `Generado el ${new Date().toLocaleDateString('es-HN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })}`,
    margin,
    21,
    { maxWidth: bannerTextMaxW }
  );
  doc.text('UNAH · VOAE · Solo actividades realizadas y acreditadas', margin, 27, {
    maxWidth: bannerTextMaxW,
  });

  // 2. Student Identity Card + Carnet Photo
  const cardTop = 41;
  const photoBoxW = 26;
  const photoBoxH = 34;
  const photoX = pageWidth - margin - photoBoxW - 3;
  const infoX = margin + 4;
  const infoMaxW = photoX - infoX - 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  const careerLines = (
    doc.splitTextToSize(
      `Carrera: ${profile?.careerName || 'Carrera UNAH'}`,
      infoMaxW
    ) as string[]
  ).slice(0, 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  const studentLines = (
    doc.splitTextToSize(`Estudiante: ${resolvedStudentName}`, infoMaxW) as string[]
  ).slice(0, 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  const idAccountText = `Identidad: ${resolvedIdentityNumber || 'No registrada'}   ·   Cuenta: ${profile?.studentAccountNumber || 'No registrada'}`;
  const idAccountLines = (
    doc.splitTextToSize(idAccountText, infoMaxW) as string[]
  ).slice(0, 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const emailLines = (
    doc.splitTextToSize(
      `Correo institucional: ${resolvedInstitutionalEmail || 'No registrado'}`,
      infoMaxW
    ) as string[]
  ).slice(0, 2);

  const facultyLines = profile?.facultyName
    ? (doc.splitTextToSize(`Facultad: ${profile.facultyName}`, infoMaxW) as string[]).slice(0, 1)
    : [];

  const syncDateText = profile?.art140LastSyncAt
    ? new Date(profile.art140LastSyncAt).toLocaleDateString('es-HN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Registro interno';
  const voaeStatusLines = (
    doc.splitTextToSize(
      `Estado VOAE: ${profile?.voaeLinked ? 'Vinculado oficialmente' : 'Control interno'} · Actualizado: ${syncDateText}`,
      infoMaxW
    ) as string[]
  ).slice(0, 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  const statusDetail =
    remainingHours === 0
      ? 'Meta reglamentaria completada'
      : `Faltan ${remainingHours} h para completar`;
  const summaryLines = (
    doc.splitTextToSize(
      `Avance Art. 140: ${totalHours} / ${TARGET_TOTAL_HOURS} horas (${progressPct}%) · ${areasParticipated}/4 áreas · ${statusDetail}`,
      infoMaxW
    ) as string[]
  ).slice(0, 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  const completedSummaryLines =
    allActivities.length > 0
      ? (
          doc.splitTextToSize(
            `Actividades realizadas: ${completedActivities.length} (${completedActivitiesHoursSum} h acreditadas)${
              excludedActivitiesCount > 0
                ? ` · ${excludedActivitiesCount} inscrita(s) sin realizar omitida(s)`
                : ''
            }`,
            infoMaxW
          ) as string[]
        ).slice(0, 2)
      : [];

  const computedInfoHeight =
    6.5 +
    careerLines.length * 4.2 +
    1.0 +
    studentLines.length * 4.6 +
    1.0 +
    idAccountLines.length * 4.1 +
    0.8 +
    emailLines.length * 4.0 +
    0.8 +
    (facultyLines.length > 0 ? facultyLines.length * 4.0 + 0.8 : 0) +
    voaeStatusLines.length * 4.0 +
    0.8 +
    summaryLines.length * 4.0 +
    (completedSummaryLines.length > 0 ? 0.6 + completedSummaryLines.length * 3.8 : 0) +
    3.5;

  const cardHeight = Math.max(48, computedInfoHeight);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, cardTop, contentWidth, cardHeight, 2.5, 2.5, 'FD');

  const carnetLoaded = await loadImageAsDataUrl(profile?.carnetImageUrl);
  const photoY = cardTop + Math.max(3.5, (cardHeight - (photoBoxH + 4.5)) / 2);

  if (carnetLoaded) {
    try {
      const ratio = Math.min(
        photoBoxW / carnetLoaded.width,
        photoBoxH / carnetLoaded.height
      );
      const drawW = carnetLoaded.width * ratio;
      const drawH = carnetLoaded.height * ratio;
      const dx = photoX + (photoBoxW - drawW) / 2;
      const dy = photoY + (photoBoxH - drawH) / 2;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(photoX, photoY, photoBoxW, photoBoxH, 1.5, 1.5, 'FD');
      doc.addImage(
        carnetLoaded.dataUrl,
        carnetLoaded.format,
        dx,
        dy,
        drawW,
        drawH
      );
    } catch {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(photoX, photoY, photoBoxW, photoBoxH, 1.5, 1.5, 'FD');
      doc.setTextColor(148, 163, 184);
      doc.setFontSize(6.5);
      doc.text('FOTO', photoX + photoBoxW / 2, photoY + 16, { align: 'center' });
      doc.text('ESTUDIANTE', photoX + photoBoxW / 2, photoY + 20.5, { align: 'center' });
    }
  } else {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(photoX, photoY, photoBoxW, photoBoxH, 1.5, 1.5, 'FD');
    doc.setTextColor(148, 163, 184);
    doc.setFontSize(6.5);
    doc.text('SIN FOTO', photoX + photoBoxW / 2, photoY + 16, { align: 'center' });
    doc.text('CARNET', photoX + photoBoxW / 2, photoY + 20.5, { align: 'center' });
  }
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.text('Fotografía', photoX + photoBoxW / 2, photoY + photoBoxH + 3.2, {
    align: 'center',
  });

  let cursorY = cardTop + 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 39, 68);
  doc.text(careerLines, infoX, cursorY);
  cursorY += careerLines.length * 4.2 + 1.0;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(studentLines, infoX, cursorY);
  cursorY += studentLines.length * 4.6 + 1.0;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 39, 68);
  doc.text(idAccountLines, infoX, cursorY);
  cursorY += idAccountLines.length * 4.1 + 0.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(emailLines, infoX, cursorY);
  cursorY += emailLines.length * 4.0 + 0.8;

  if (facultyLines.length > 0) {
    doc.setTextColor(71, 85, 105);
    doc.text(facultyLines, infoX, cursorY);
    cursorY += facultyLines.length * 4.0 + 0.8;
  }

  doc.setTextColor(30, 41, 59);
  doc.text(voaeStatusLines, infoX, cursorY);
  cursorY += voaeStatusLines.length * 4.0 + 0.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  if (remainingHours === 0) {
    doc.setTextColor(5, 150, 105);
  } else {
    doc.setTextColor(180, 83, 9);
  }
  doc.text(summaryLines, infoX, cursorY);
  if (completedSummaryLines.length > 0) {
    cursorY += summaryLines.length * 4.0 + 0.6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.0);
    doc.setTextColor(51, 65, 85);
    doc.text(completedSummaryLines, infoX, cursorY);
  }

  let y = cardTop + cardHeight + 6;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      y = 16;
    }
  };

  // 3. Visual Global Progress Strip
  ensureSpace(16);
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentWidth, 12.5, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 39, 68);
  doc.text('PROGRESO REGLAMENTARIO ARTÍCULO 140 (META: 60 HORAS)', margin + 3.5, y + 4.8);
  doc.text(`${totalHours} / ${TARGET_TOTAL_HOURS} h (${progressPct}%)`, pageWidth - margin - 3.5, y + 4.8, {
    align: 'right',
  });

  const barX = margin + 3.5;
  const barW = contentWidth - 7;
  const barY = y + 7.2;
  doc.setFillColor(226, 232, 240);
  doc.roundedRect(barX, barY, barW, 2.8, 1.4, 1.4, 'F');
  if (progressPct > 0) {
    const fillW = Math.max(2.8, (barW * progressPct) / 100);
    if (remainingHours === 0) {
      doc.setFillColor(16, 185, 129);
    } else {
      doc.setFillColor(245, 158, 11);
    }
    doc.roundedRect(barX, barY, Math.min(barW, fillW), 2.8, 1.4, 1.4, 'F');
  }
  y += 17;

  // 4. Consolidated Summary Table by Area (4 Ámbitos)
  ensureSpace(44);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 39, 68);
  doc.text('RESUMEN CONSOLIDADO POR ÁMBITO VOAE', margin, y + 3.5);
  y += 6;

  doc.setFillColor(15, 39, 68);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('Ámbito / Área', margin + 2.5, y + 4.7);
  doc.text('Descripción', margin + 52, y + 4.7);
  doc.text('Ref.', margin + 144, y + 4.7, { align: 'right' });
  doc.text('Horas', margin + 164, y + 4.7, { align: 'right' });
  doc.text('Avance', margin + contentWidth - 2.5, y + 4.7, { align: 'right' });
  y += 7;

  areaRows.forEach((row, idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, 6.8, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 6.8, pageWidth - margin, y + 6.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(row.label, margin + 2.5, y + 4.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    doc.text(row.description, margin + 52, y + 4.6, { maxWidth: 82 });

    doc.setFontSize(7.8);
    doc.text(`${row.suggestedTarget} h`, margin + 144, y + 4.6, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 39, 68);
    doc.text(`${row.hours} h`, margin + 164, y + 4.6, { align: 'right' });

    if (row.hours >= row.suggestedTarget) {
      doc.setTextColor(5, 150, 105);
    } else if (row.hours > 0) {
      doc.setTextColor(2, 132, 199);
    } else {
      doc.setTextColor(148, 163, 184);
    }
    doc.text(`${row.percentOfTarget}%`, margin + contentWidth - 2.5, y + 4.6, {
      align: 'right',
    });

    y += 6.8;
  });

  // Grand total strip for areas table
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 7.2, 'F');
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, y + 7.2, pageWidth - margin, y + 7.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 39, 68);
  doc.text('TOTAL ACUMULADO ARTÍCULO 140', margin + 2.5, y + 4.9);
  doc.text(
    remainingHours === 0 ? 'Requisito de graduación cumplido' : `Restan ${remainingHours} horas`,
    margin + 52,
    y + 4.9
  );
  doc.text(`${TARGET_TOTAL_HOURS} h`, margin + 144, y + 4.9, { align: 'right' });
  if (remainingHours === 0) {
    doc.setTextColor(5, 150, 105);
  } else {
    doc.setTextColor(15, 39, 68);
  }
  doc.text(`${totalHours} h`, margin + 164, y + 4.9, { align: 'right' });
  doc.text(`${progressPct}%`, margin + contentWidth - 2.5, y + 4.9, { align: 'right' });
  y += 12;

  // 5. Detailed VOAE Completed Activities History Table (only taken/accredited activities)
  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 39, 68);
  doc.text(
    `ACTIVIDADES REALIZADAS Y ACREDITADAS (${completedActivities.length})`,
    margin,
    y + 3.5
  );
  y += 6;

  if (completedActivities.length === 0) {
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentWidth, 15.5, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const emptyMsg =
      excludedActivitiesCount > 0
        ? `No se registran actividades realizadas con horas acreditadas. Se omitieron ${excludedActivitiesCount} actividad(es) inscritas sin realizar o pendientes para mostrar únicamente las actividades efectivamente completadas.`
        : 'No hay actividades individuales realizadas sincronizadas todavía. El resumen superior refleja el total consolidado de tus horas Artículo 140 por ámbito.';
    doc.text(emptyMsg, margin + 4, y + 6, { maxWidth: contentWidth - 8 });
    y += 19.5;
  } else {
    const drawActivitiesHeader = (currY: number) => {
      doc.setFillColor(15, 39, 68);
      doc.rect(margin, currY, contentWidth, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text('#', margin + 2.5, currY + 4.7);
      doc.text('Actividad Realizada / Evento', margin + 10, currY + 4.7);
      doc.text('Ámbito', margin + 108, currY + 4.7);
      doc.text('Fecha', margin + 144, currY + 4.7);
      doc.text('Estado', margin + 165, currY + 4.7);
      doc.text('Horas', margin + contentWidth - 2.5, currY + 4.7, { align: 'right' });
      return currY + 7;
    };

    y = drawActivitiesHeader(y);

    completedActivities.forEach((act, idx) => {
      const actHours = Math.max(0, Math.round(Number(act.hours) || 0));
      const titleText = (act.title || 'Actividad VOAE').trim();
      const ambitText = (act.ambit || 'General').trim();
      const statusText = (act.status || 'Realizada').trim();
      const dateText = formatActivityDate(act.date);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const titleLines = (doc.splitTextToSize(titleText, 94) as string[]).slice(0, 3);
      const rowHeight = Math.max(6.8, titleLines.length * 3.7 + 3.1);

      if (y + rowHeight > pageHeight - 18) {
        doc.addPage();
        y = drawActivitiesHeader(16);
      }

      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(100, 116, 139);
      doc.text(String(idx + 1), margin + 2.5, y + 4.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(titleLines, margin + 10, y + 4.4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(51, 65, 85);
      doc.text(ambitText.slice(0, 22), margin + 108, y + 4.5);
      doc.text(dateText, margin + 144, y + 4.5);

      doc.setTextColor(5, 150, 105);
      doc.setFont('helvetica', 'bold');
      doc.text(statusText.slice(0, 13), margin + 165, y + 4.5);

      doc.setTextColor(15, 39, 68);
      doc.text(`${actHours} h`, margin + contentWidth - 2.5, y + 4.5, { align: 'right' });

      y += rowHeight;
    });

    ensureSpace(excludedActivitiesCount > 0 ? 15 : 8);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 7.2, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.line(margin, y + 7.2, pageWidth - margin, y + 7.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.7);
    doc.setTextColor(15, 39, 68);
    doc.text(
      `TOTAL DE HORAS EN ACTIVIDADES REALIZADAS (${completedActivities.length})`,
      margin + 2.5,
      y + 4.9
    );
    doc.setTextColor(5, 150, 105);
    doc.text(`${completedActivitiesHoursSum} h`, margin + contentWidth - 2.5, y + 4.9, {
      align: 'right',
    });
    y += 9.5;

    if (excludedActivitiesCount > 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.1);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `* Nota: Este historial incluye únicamente actividades tomadas y acreditadas. Se omitieron ${excludedActivitiesCount} actividad(es) inscritas sin realizar o sin horas acreditadas.`,
        margin,
        y + 2,
        { maxWidth: contentWidth }
      );
      y += 6;
    }
  }

  // 6. Footer on all pages
  const pageCount = doc.getNumberOfPages();
  const footerLeftBits = [
    'UNAH Score',
    resolvedStudentName,
    resolvedIdentityNumber ? `Identidad ${resolvedIdentityNumber}` : '',
    profile?.studentAccountNumber ? `Cuenta ${profile.studentAccountNumber}` : '',
    'Artículo 140 VOAE',
  ]
    .filter(Boolean)
    .join(' · ');

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${footerLeftBits} · Pág. ${i}/${pageCount}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center', maxWidth: contentWidth }
    );
  }

  drawSunWatermarkOnAllPages(doc, sunWatermark);

  const acctFile = (profile?.studentAccountNumber || 'unah').replace(
    /[^0-9a-zA-Z_-]/g,
    ''
  );
  doc.save(`historial_horas_voae_art140_${acctFile || 'unah'}.pdf`);
}
