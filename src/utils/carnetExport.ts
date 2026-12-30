import { jsPDF } from 'jspdf';

export interface CarnetExportData {
  studentName: string;
  studentAccountNumber?: string;
  identityNumber?: string;
  institutionalEmail?: string;
  careerName?: string;
  facultyName?: string;
  currentPeriodLabel?: string;
  carnetImageUrl?: string;
  facultyLogoUrl?: string;
}

const OFFICIAL_FRONT_TEMPLATE_URL = '/assets/aistudio/Front_Estudiantes_2e6247b4.jpg';
const UNAH_CREST_URL = '/assets/aistudio/UNAH-escudo_0e4d8520.png';

const CARD_W = 2008; // 2x of 1004
const CARD_H = 1302; // 2x of 651

function getStudentInitials(fullName: string): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 'UN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function safeFileSlug(value?: string): string {
  const cleaned = String(value || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '')
    .trim();
  return cleaned || 'estudiante';
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImageTop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = 0; // object-top framing for portraits
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawContainImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let dw = w;
  let dh = h;
  let dx = x;
  let dy = y;
  if (imgRatio > boxRatio) {
    dh = w / imgRatio;
    dy = y + (h - dh) / 2;
  } else {
    dw = h * imgRatio;
    dx = x + (w - dw) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        current = truncateToWidth(ctx, rest, maxWidth);
        break;
      }
    }
  }
  lines.push(truncateToWidth(ctx, current, maxWidth));
  return lines.slice(0, maxLines);
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trim()}…`;
}

export async function renderCarnetFrontCanvas(data: CarnetExportData): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el lienzo de exportación.');

  const cleanName = (data.studentName || '').trim() || 'Estudiante UNAH';
  const cleanCareer = (data.careerName || '').trim() || 'Carrera Universitaria';
  const cleanFaculty = (data.facultyName || '').trim();
  const cleanAccount = (data.studentAccountNumber || '').trim() || 'No vinculada';
  const cleanIdentity = (data.identityNumber || '').trim();
  const cleanEmail = (data.institutionalEmail || '').trim();
  const cleanPeriod = (data.currentPeriodLabel || '').trim();
  const initials = getStudentInitials(cleanName);

  const [bgImg, photoImg, logoImg] = await Promise.all([
    loadImage(OFFICIAL_FRONT_TEMPLATE_URL),
    data.carnetImageUrl ? loadImage(data.carnetImageUrl) : Promise.resolve(null),
    data.facultyLogoUrl ? loadImage(data.facultyLogoUrl) : Promise.resolve(null),
  ]);

  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, CARD_W, CARD_H, 48);
  ctx.clip();

  // Official yellow background template
  ctx.fillStyle = '#ffd200';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (bgImg) {
    ctx.drawImage(bgImg, 0, 0, CARD_W, CARD_H);
  }

  // Top-right white-framed student portrait
  const photoW = CARD_W * 0.23;
  const photoH = CARD_H * 0.495;
  const photoX = CARD_W - CARD_W * 0.046 - photoW;
  const photoY = CARD_H * 0.052;
  const photoRadius = 36;
  const borderWidth = 13;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#ffffff';
  drawRoundedRectPath(ctx, photoX, photoY, photoW, photoH, photoRadius);
  ctx.fill();
  ctx.restore();

  const innerX = photoX + borderWidth;
  const innerY = photoY + borderWidth;
  const innerW = photoW - borderWidth * 2;
  const innerH = photoH - borderWidth * 2;

  ctx.save();
  drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, photoRadius - 10);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(innerX, innerY, innerW, innerH);

  if (photoImg) {
    drawCoverImageTop(ctx, photoImg, innerX, innerY, innerW, innerH);
  } else if (logoImg) {
    drawContainImage(ctx, logoImg, innerX + 24, innerY + 24, innerW - 48, innerH - 48);
  } else {
    const grad = ctx.createLinearGradient(0, innerY, 0, innerY + innerH);
    grad.addColorStop(0, 'rgba(0, 50, 135, 0.10)');
    grad.addColorStop(1, 'rgba(0, 50, 135, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(innerX, innerY, innerW, innerH);
    ctx.fillStyle = '#003287';
    ctx.font = '900 128px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, innerX + innerW / 2, innerY + innerH / 2);
  }
  ctx.restore();

  // Left-aligned student information block (starting at top: 46.5%)
  const leftX = CARD_W * 0.055;
  const fullW = CARD_W - leftX * 2;
  const topBlockW = fullW * 0.69;
  let y = CARD_H * 0.465;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // CUENTA
  ctx.fillStyle = '#4c4b27';
  ctx.font = '800 30px system-ui, -apple-system, sans-serif';
  ctx.fillText('CUENTA', leftX, y);
  y += 38;

  ctx.fillStyle = '#0b0f19';
  ctx.font = '900 104px system-ui, -apple-system, sans-serif';
  ctx.fillText(truncateToWidth(ctx, cleanAccount, topBlockW), leftX, y);
  y += 116;

  // NOMBRE
  ctx.fillStyle = '#4c4b27';
  ctx.font = '800 30px system-ui, -apple-system, sans-serif';
  ctx.fillText('NOMBRE', leftX, y);
  y += 38;

  ctx.fillStyle = '#0b0f19';
  ctx.font = '900 66px system-ui, -apple-system, sans-serif';
  const nameLines = wrapLines(ctx, cleanName.toUpperCase(), topBlockW, 2);
  for (const line of nameLines) {
    ctx.fillText(line, leftX, y);
    y += 72;
  }
  y += 14;

  // IDENTIDAD & PERÍODO
  if (cleanIdentity || cleanPeriod) {
    if (cleanIdentity) {
      ctx.fillStyle = '#4c4b27';
      ctx.font = '800 28px system-ui, -apple-system, sans-serif';
      ctx.fillText('IDENTIDAD', leftX, y);
      ctx.fillStyle = '#0b0f19';
      ctx.font = '900 49px system-ui, -apple-system, sans-serif';
      ctx.fillText(cleanIdentity, leftX, y + 34);
    }
    if (cleanPeriod) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#4c4b27';
      ctx.font = '800 26px system-ui, -apple-system, sans-serif';
      ctx.fillText('PERÍODO', leftX + fullW, y);
      ctx.fillStyle = '#00224b';
      ctx.font = '800 37px system-ui, -apple-system, sans-serif';
      ctx.fillText(truncateToWidth(ctx, cleanPeriod, fullW * 0.4), leftX + fullW, y + 34);
      ctx.textAlign = 'left';
    }
  }

  // Lower band (bottom-aligned)
  const bottomLimit = CARD_H - CARD_H * 0.042;
  const emailH = cleanEmail ? 40 : 0;
  const facultyH = cleanFaculty ? 46 : 0;
  const careerH = 56;
  const lowerStartY = bottomLimit - emailH - facultyH - careerH - 18;

  ctx.strokeStyle = 'rgba(11, 15, 25, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftX, lowerStartY);
  ctx.lineTo(leftX + fullW, lowerStartY);
  ctx.stroke();

  let by = lowerStartY + 18;
  ctx.fillStyle = '#4c4b27';
  ctx.font = '800 30px system-ui, -apple-system, sans-serif';
  const careerLabel = 'CARRERA  ';
  ctx.fillText(careerLabel, leftX, by + 10);
  const labelW = ctx.measureText(careerLabel).width;

  ctx.fillStyle = '#00224b';
  ctx.font = '800 47px system-ui, -apple-system, sans-serif';
  ctx.fillText(truncateToWidth(ctx, cleanCareer, fullW - labelW), leftX + labelW, by);
  by += careerH;

  if (cleanFaculty) {
    ctx.fillStyle = 'rgba(11, 15, 25, 0.82)';
    ctx.font = '700 37px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateToWidth(ctx, cleanFaculty.toUpperCase(), fullW), leftX, by);
    by += facultyH;
  }

  if (cleanEmail) {
    ctx.fillStyle = '#003287';
    ctx.font = '700 32px "Public Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(truncateToWidth(ctx, cleanEmail, fullW), leftX, by);
  }

  ctx.restore();
  return canvas;
}

export async function renderCarnetBackCanvas(data: CarnetExportData): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo inicializar el lienzo de exportación.');

  const crestImg = await loadImage(UNAH_CREST_URL);
  const cleanAccount = (data.studentAccountNumber || '').trim() || 'No vinculada';
  const cleanIdentity = (data.identityNumber || '').trim();
  const cleanEmail = (data.institutionalEmail || '').trim();
  const cleanPeriod = (data.currentPeriodLabel || '').trim();

  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, CARD_W, CARD_H, 48);
  ctx.clip();

  // Official yellow gradient body
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bgGrad.addColorStop(0, '#ffd60a');
  bgGrad.addColorStop(0.5, '#ffcf00');
  bgGrad.addColorStop(1, '#ffc200');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle watermark crest
  if (crestImg) {
    ctx.save();
    ctx.globalAlpha = 0.08;
    drawContainImage(ctx, crestImg, CARD_W - 680, CARD_H / 2 - 280, 560, 560);
    ctx.restore();
  }

  // Top navy bar
  const topBarH = 190;
  ctx.fillStyle = '#003287';
  ctx.fillRect(0, 0, CARD_W, topBarH);

  // Crest box in top bar
  drawRoundedRectPath(ctx, 90, 33, 124, 124, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  if (crestImg) {
    drawContainImage(ctx, crestImg, 102, 45, 100, 100);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px system-ui, -apple-system, sans-serif';
  ctx.fillText('UNAH', 246, 42);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('REGISTRO ESTUDIANTIL · DIPP', 246, 114);

  // Reverso pill
  drawRoundedRectPath(ctx, CARD_W - 290, 62, 200, 66, 16);
  ctx.fillStyle = '#ffd200';
  ctx.fill();
  ctx.fillStyle = '#00224b';
  ctx.font = '900 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('REVERSO', CARD_W - 190, 96);

  // Center disclaimer
  const padX = 100;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#003287';
  ctx.font = '900 38px system-ui, -apple-system, sans-serif';
  ctx.fillText('UNIVERSIDAD NACIONAL AUTÓNOMA DE HONDURAS', padX, 250);

  ctx.fillStyle = 'rgba(0, 34, 75, 0.90)';
  ctx.font = '500 36px system-ui, -apple-system, sans-serif';
  const disclaimer =
    'Este carné estudiantil digital acredita al titular como estudiante matriculado de la Universidad Nacional Autónoma de Honduras. Es de uso personal e intransferible.';
  const dLines = wrapLines(ctx, disclaimer, CARD_W - padX * 2 - 40, 3);
  let dy = 318;
  for (const line of dLines) {
    ctx.fillText(line, padX, dy);
    dy += 52;
  }

  // Frosted white info card
  const boxX = padX;
  const boxY = 530;
  const boxW = CARD_W - padX * 2;
  const boxH = 440;
  drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.80)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 50, 135, 0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const col1X = boxX + 60;
  const col2X = boxX + boxW / 2 + 20;

  ctx.fillStyle = 'rgba(0, 50, 135, 0.78)';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('NO. DE CUENTA', col1X, boxY + 52);
  ctx.fillStyle = '#00224b';
  ctx.font = '900 48px "Public Sans", ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(cleanAccount, col1X, boxY + 90);

  ctx.fillStyle = 'rgba(0, 50, 135, 0.78)';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(cleanPeriod ? 'PERÍODO ACADÉMICO' : 'IDENTIDAD', col2X, boxY + 52);
  ctx.fillStyle = '#00224b';
  ctx.font = '800 44px "Public Sans", ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(cleanPeriod || cleanIdentity || 'No registrada', col2X, boxY + 92);

  if (cleanPeriod && cleanIdentity) {
    ctx.fillStyle = 'rgba(0, 50, 135, 0.78)';
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('IDENTIDAD', col1X, boxY + 230);
    ctx.fillStyle = '#00224b';
    ctx.font = '800 40px "Public Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(cleanIdentity, col1X, boxY + 268);
  }

  if (cleanEmail) {
    const emailX = cleanPeriod && cleanIdentity ? col2X : col1X;
    const emailW = cleanPeriod && cleanIdentity ? boxW / 2 - 80 : boxW - 120;
    ctx.fillStyle = 'rgba(0, 50, 135, 0.78)';
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('CORREO INSTITUCIONAL', emailX, boxY + 230);
    ctx.fillStyle = '#003287';
    ctx.font = '700 36px "Public Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(truncateToWidth(ctx, cleanEmail, emailW), emailX, boxY + 270);
  }

  // Footer text line
  ctx.fillStyle = 'rgba(0, 34, 75, 0.85)';
  ctx.font = '700 30px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Dirección de Ingreso, Permanencia y Promoción', padX, 1068);

  ctx.fillStyle = '#003287';
  ctx.textAlign = 'right';
  ctx.fillText('serviciosestudiantiles.unah.edu.hn', CARD_W - padX, 1068);

  // Bottom strip
  const botH = 110;
  ctx.fillStyle = '#00224b';
  ctx.fillRect(0, CARD_H - botH, CARD_W, botH);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('CARNÉ ESTUDIANTIL DIGITAL', 90, CARD_H - botH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd200';
  ctx.font = '900 30px system-ui, -apple-system, sans-serif';
  ctx.fillText('DIPP · UNAH', CARD_W - 90, CARD_H - botH / 2);

  ctx.restore();
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo generar la imagen PNG del carné.'));
      },
      'image/png',
      1
    );
  });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadCarnetPng(
  data: CarnetExportData,
  side: 'front' | 'back'
): Promise<void> {
  const canvas =
    side === 'back' ? await renderCarnetBackCanvas(data) : await renderCarnetFrontCanvas(data);
  const blob = await canvasToBlob(canvas);
  const slug = safeFileSlug(data.studentAccountNumber || data.studentName);
  const filename = `carne-unah-${slug}-${side === 'back' ? 'reverso' : 'frente'}.png`;
  triggerBlobDownload(blob, filename);
}

export async function downloadCarnetPdf(data: CarnetExportData): Promise<void> {
  const [frontCanvas, backCanvas] = await Promise.all([
    renderCarnetFrontCanvas(data),
    renderCarnetBackCanvas(data),
  ]);
  const frontDataUrl = frontCanvas.toDataURL('image/png', 1);
  const backDataUrl = backCanvas.toDataURL('image/png', 1);

  // Exact CR80-matched 1004:651 card dimensions in millimeters
  const widthMm = 85.6;
  const heightMm = Number(((widthMm * 651) / 1004).toFixed(2));
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [widthMm, heightMm],
  });
  pdf.addImage(frontDataUrl, 'PNG', 0, 0, widthMm, heightMm, undefined, 'FAST');
  pdf.addPage([widthMm, heightMm], 'landscape');
  pdf.addImage(backDataUrl, 'PNG', 0, 0, widthMm, heightMm, undefined, 'FAST');

  const slug = safeFileSlug(data.studentAccountNumber || data.studentName);
  pdf.save(`carne-unah-${slug}.pdf`);
}

export async function shareCarnetPng(
  data: CarnetExportData
): Promise<'shared' | 'downloaded'> {
  const canvas = await renderCarnetFrontCanvas(data);
  const blob = await canvasToBlob(canvas);
  const slug = safeFileSlug(data.studentAccountNumber || data.studentName);
  const filename = `carne-unah-${slug}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `Carné Digital UNAH — ${data.studentName || 'Estudiante'}`,
        text: data.studentAccountNumber
          ? `Carné digital estudiantil UNAH · Cuenta ${data.studentAccountNumber}`
          : 'Carné digital estudiantil UNAH',
        files: [file],
      });
      return 'shared';
    } catch {
      // User cancelled share sheet or platform refused; fall back cleanly to download
    }
  }

  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export async function renderCarnetThumbnailPngDataUrl(
  imageUrl?: string
): Promise<string | undefined> {
  const cleanUrl = (imageUrl || '').trim();
  if (!cleanUrl) return undefined;
  const img = await loadImage(cleanUrl);
  if (!img) return undefined;
  try {
    const size = 180;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    drawRoundedRectPath(ctx, 0, 0, size, size, 18);
    ctx.clip();
    drawCoverImageTop(ctx, img, 0, 0, size, size);
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.startsWith('data:image/png;base64,') ? dataUrl : undefined;
  } catch {
    // CORS-tainted canvas or decoding issue — gracefully omit thumbnail
    return undefined;
  }
}

