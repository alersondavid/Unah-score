import type { jsPDF } from 'jspdf';

export const SUN_WATERMARK_URL = '/assets/aistudio/sol_5f050acc.png';

export interface WatermarkImageAsset {
  dataUrl: string;
  width: number;
  height: number;
}

const watermarkCache = new Map<number, Promise<WatermarkImageAsset | null>>();

/**
 * Loads the UNAH sun watermark PNG and pre-applies subtle alpha transparency
 * on an offscreen canvas so it renders identically across every PDF viewer.
 */
export function loadSunWatermarkDataUrl(alpha = 0.24): Promise<WatermarkImageAsset | null> {
  const safeAlpha = Math.min(1, Math.max(0.05, Number(alpha) || 0.24));
  const cached = watermarkCache.get(safeAlpha);
  if (cached) return cached;

  const promise = new Promise<WatermarkImageAsset | null>((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 247;
        const h = img.naturalHeight || 255;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.globalAlpha = safeAlpha;
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: w,
          height: h,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = SUN_WATERMARK_URL;
  });

  watermarkCache.set(safeAlpha, promise);
  return promise;
}

/**
 * Draws the enlarged, ultra-subtle UNAH sun watermark aligned flush to the right
 * edge of every page in a jsPDF document (keeping text fully readable).
 */
export function drawSunWatermarkOnAllPages(
  doc: jsPDF,
  watermark: WatermarkImageAsset | null,
  options?: { firstPageTopMm?: number; nextPageTopMm?: number; bottomMarginMm?: number }
): void {
  if (!watermark) return;
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const firstTop = options?.firstPageTopMm ?? 42;
  const nextTop = options?.nextPageTopMm ?? 18;
  const bottomMargin = options?.bottomMarginMm ?? 16;
  const aspect = watermark.width / Math.max(1, watermark.height);

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    const topY = i === 1 ? firstTop : nextTop;
    const availH = Math.max(60, pageHeight - topY - bottomMargin);
    // Enlarge gracefully so the half-sun frames the right edge of the document
    const drawH = Math.min(availH, 195);
    const drawW = drawH * aspect;
    const x = pageWidth - drawW;
    const y = topY + (availH - drawH) / 2;
    try {
      doc.addImage(
        watermark.dataUrl,
        'PNG',
        x,
        y,
        drawW,
        drawH,
        'unah-sun-watermark',
        'FAST'
      );
    } catch {
      // Ignore image embedding failure so PDF export still succeeds
    }
  }
}
