import jsQR from 'jsqr';

export interface DecodedQrImageResult {
  decodedText: string;
  previewDataUrl: string;
  method: 'barcode-detector' | 'jsqr' | 'server';
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorConstructorLike {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

type FilterMode = 'normal' | 'contrast' | 'binary_128' | 'binary_96' | 'binary_160' | 'adaptive';

interface LoadedImageSource {
  width: number;
  height: number;
  drawTo: (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ) => void;
  rawSource: ImageBitmap | HTMLImageElement;
  cleanup: () => void;
}

async function loadImageSource(blob: Blob): Promise<LoadedImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        rawSource: bitmap,
        drawTo: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
          ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
        },
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below (e.g., SVG in some browsers)
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      rawSource: img,
      drawTo: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      },
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function createPreviewDataUrl(source: LoadedImageSource): string {
  const maxThumb = 240;
  const scale = Math.min(1, maxThumb / Math.max(source.width, source.height, 1));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  source.drawTo(ctx, 0, 0, source.width, source.height, 0, 0, w, h);
  try {
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return '';
  }
}

function renderRegionToCanvas(
  source: LoadedImageSource,
  region: { x: number; y: number; w: number; h: number },
  targetMaxDim: number,
  quietZonePx: number,
  filter: FilterMode
): HTMLCanvasElement | null {
  const sx = Math.max(0, Math.floor(region.x));
  const sy = Math.max(0, Math.floor(region.y));
  const sw = Math.max(1, Math.min(source.width - sx, Math.ceil(region.w)));
  const sh = Math.max(1, Math.min(source.height - sy, Math.ceil(region.h)));

  const maxSide = Math.max(sw, sh, 1);
  // Upscale very small QR crops so finder patterns have enough pixels for jsQR
  const desiredScale =
    maxSide < 280 ? Math.min(3, 520 / maxSide) : Math.min(1, targetMaxDim / maxSide);

  const innerW = Math.max(1, Math.round(sw * desiredScale));
  const innerH = Math.max(1, Math.round(sh * desiredScale));
  const canvas = document.createElement('canvas');
  canvas.width = innerW + quietZonePx * 2;
  canvas.height = innerH + quietZonePx * 2;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // White background + quiet zone fixes transparent PNGs and tight screenshots
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = desiredScale <= 1;
  source.drawTo(ctx, sx, sy, sw, sh, quietZonePx, quietZonePx, innerW, innerH);

  if (filter !== 'normal') {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyImageFilter(imgData.data, canvas.width, canvas.height, filter);
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}

function applyImageFilter(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mode: Exclude<FilterMode, 'normal'>
): void {
  const pixelCount = width * height;
  const gray = new Uint8Array(pixelCount);
  let minL = 255;
  let maxL = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    gray[p] = lum;
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }

  if (mode === 'contrast') {
    const span = Math.max(1, maxL - minL);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const stretched = Math.min(255, Math.max(0, Math.round(((gray[p] - minL) / span) * 255)));
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
      data[i + 3] = 255;
    }
    return;
  }

  if (mode === 'adaptive') {
    // Fast integral image local-mean thresholding for uneven lighting/shadows
    const integral = new Int32Array((width + 1) * (height + 1));
    const stride = width + 1;
    for (let y = 0; y < height; y += 1) {
      let rowSum = 0;
      const rowOffset = y * width;
      const intRow = (y + 1) * stride;
      const prevRow = y * stride;
      for (let x = 0; x < width; x += 1) {
        rowSum += gray[rowOffset + x];
        integral[intRow + x + 1] = integral[prevRow + x + 1] + rowSum;
      }
    }

    const radius = Math.max(8, Math.min(28, Math.round(Math.min(width, height) / 24)));
    for (let y = 0; y < height; y += 1) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(height - 1, y + radius);
      for (let x = 0; x < width; x += 1) {
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(width - 1, x + radius);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[(y2 + 1) * stride + (x2 + 1)] -
          integral[y1 * stride + (x2 + 1)] -
          integral[(y2 + 1) * stride + x1] +
          integral[y1 * stride + x1];
        const mean = sum / area;
        const idx = (y * width + x) * 4;
        const val = gray[y * width + x] < mean - 9 ? 0 : 255;
        data[idx] = val;
        data[idx + 1] = val;
        data[idx + 2] = val;
        data[idx + 3] = 255;
      }
    }
    return;
  }

  const threshold = mode === 'binary_96' ? 96 : mode === 'binary_160' ? 160 : 128;
  const span = Math.max(1, maxL - minL);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const normalized = ((gray[p] - minL) / span) * 255;
    const val = normalized >= threshold ? 255 : 0;
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
    data[i + 3] = 255;
  }
}

function tryJsQrCanvas(canvas: HTMLCanvasElement | null): string | null {
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  const text = code?.data?.trim();
  return text || null;
}

async function tryNativeBarcodeDetector(
  source: LoadedImageSource,
  paddedCanvas: HTMLCanvasElement | null
): Promise<string | null> {
  const DetectorCtor = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorConstructorLike }
  ).BarcodeDetector;
  if (!DetectorCtor) return null;

  try {
    const detector = new DetectorCtor({ formats: ['qr_code'] });
    const rawHits = await detector.detect(source.rawSource);
    const hit = rawHits.find((b) => b.rawValue && b.rawValue.trim().length > 0);
    if (hit?.rawValue) return hit.rawValue.trim();

    if (paddedCanvas) {
      const paddedHits = await detector.detect(paddedCanvas);
      const paddedHit = paddedHits.find((b) => b.rawValue && b.rawValue.trim().length > 0);
      if (paddedHit?.rawValue) return paddedHit.rawValue.trim();
    }
  } catch {
    // Browser may not support BarcodeDetector for qr_code in this context
  }
  return null;
}

async function decodeViaServerFallback(
  blob: Blob,
  source: LoadedImageSource
): Promise<string> {
  // Normalize large/unusual images to a clean PNG under 1600px for server fallback
  const canvas = renderRegionToCanvas(
    source,
    { x: 0, y: 0, w: source.width, h: source.height },
    1600,
    24,
    'normal'
  );

  let base64 = '';
  let mimeType = blob.type || 'image/png';

  if (canvas) {
    const dataUrl = canvas.toDataURL('image/png');
    const commaIdx = dataUrl.indexOf(',');
    base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    mimeType = 'image/png';
  } else {
    base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  const resp = await fetch('/api/qr/decode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ fileBase64: base64, mimeType }),
  });
  const data = (await resp.json()) as { decodedText?: string; error?: string };
  if (!resp.ok || !data.decodedText) {
    throw new Error(
      data.error ||
        'No se detectó un código QR legible en la imagen. Asegúrate de que el cuadro QR se vea completo y nítido.'
    );
  }
  return data.decodedText.trim();
}

export async function decodeQrImageFile(blob: Blob): Promise<DecodedQrImageResult> {
  const source = await loadImageSource(blob);
  try {
    const previewDataUrl = createPreviewDataUrl(source);
    const fullRegion = { x: 0, y: 0, w: source.width, h: source.height };

    // 1. Fast native canvas with white background + quiet zone (fixes tight crops & transparent PNGs)
    const primaryCanvas = renderRegionToCanvas(source, fullRegion, 1600, 28, 'normal');

    const nativeHit = await tryNativeBarcodeDetector(source, primaryCanvas);
    if (nativeHit) {
      return { decodedText: nativeHit, previewDataUrl, method: 'barcode-detector' };
    }

    const primaryHit = tryJsQrCanvas(primaryCanvas);
    if (primaryHit) {
      return { decodedText: primaryHit, previewDataUrl, method: 'jsqr' };
    }

    // 2. Multi-scale full-frame passes (anti-aliased high-res QRs often decode better at ~960px or ~640px)
    for (const dim of [960, 640, 2200]) {
      const scaledHit = tryJsQrCanvas(
        renderRegionToCanvas(source, fullRegion, dim, 28, 'normal')
      );
      if (scaledHit) {
        return { decodedText: scaledHit, previewDataUrl, method: 'jsqr' };
      }
    }

    // 3. Contrast enhancement & thresholding passes (handles photos of screens, glare, low contrast, shadows)
    const filters: Exclude<FilterMode, 'normal'>[] = [
      'contrast',
      'binary_128',
      'adaptive',
      'binary_96',
      'binary_160',
    ];
    for (const filter of filters) {
      const filteredCanvas = renderRegionToCanvas(source, fullRegion, 1400, 28, filter);
      const hit = tryJsQrCanvas(filteredCanvas);
      if (hit) {
        return { decodedText: hit, previewDataUrl, method: 'jsqr' };
      }
    }

    // 4. Regional crops for full-page Forma 03 / Carnet / mobile screenshots where QR occupies one area
    const w = source.width;
    const h = source.height;
    const regions = [
      { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }, // Center
      { x: w * 0.45, y: 0, w: w * 0.55, h: h * 0.55 }, // Top-right
      { x: 0, y: 0, w: w * 0.55, h: h * 0.55 }, // Top-left
      { x: w * 0.45, y: h * 0.45, w: w * 0.55, h: h * 0.55 }, // Bottom-right
      { x: 0, y: h * 0.45, w: w * 0.55, h: h * 0.55 }, // Bottom-left
      { x: 0, y: 0, w, h: h * 0.55 }, // Top half
      { x: 0, y: h * 0.45, w, h: h * 0.55 }, // Bottom half
    ];

    for (const region of regions) {
      for (const mode of ['normal', 'contrast', 'binary_128'] as const) {
        const cropCanvas = renderRegionToCanvas(source, region, 1200, 28, mode);
        const cropHit = tryJsQrCanvas(cropCanvas);
        if (cropHit) {
          return { decodedText: cropHit, previewDataUrl, method: 'jsqr' };
        }
      }
    }

    // 5. Server fallback if local passes did not decode
    const serverText = await decodeViaServerFallback(blob, source);
    return { decodedText: serverText, previewDataUrl, method: 'server' };
  } finally {
    source.cleanup();
  }
}
