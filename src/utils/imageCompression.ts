async function compressHtmlImageToDataUrl(
  img: HTMLImageElement,
  maxSize = 360
): Promise<string> {
  let dim = maxSize;
  for (let attempt = 0; attempt < 3; attempt++) {
    const scale = Math.min(1, dim / Math.max(img.width || dim, img.height || dim));
    const targetW = Math.max(1, Math.round((img.width || dim) * scale));
    const targetH = Math.max(1, Math.round((img.height || dim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo procesar la imagen en el navegador.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const quality of [0.85, 0.72, 0.58]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 65000) {
        return dataUrl;
      }
    }
    dim = Math.round(dim * 0.75);
  }
  throw new Error(
    'La imagen sigue siendo demasiado pesada. Intenta con una imagen más pequeña.'
  );
}

export async function compressImageFileToDataUrl(file: File, maxSize = 320): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
      image.src = objectUrl;
    });
    return await compressHtmlImageToDataUrl(img, maxSize);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageSourceToDataUrl(
  rawSource?: string,
  maxSize = 360
): Promise<string> {
  const trimmed = (rawSource || '').trim();
  if (!trimmed) return '';

  const normalizedDataUrl = trimmed.startsWith('data:image/')
    ? trimmed.replace(/\s+/g, '')
    : trimmed;

  if (
    normalizedDataUrl.length <= 68000 &&
    (/^https:\/\/.+/i.test(normalizedDataUrl) ||
      normalizedDataUrl.startsWith('/api/') ||
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(normalizedDataUrl))
  ) {
    return normalizedDataUrl;
  }

  if (normalizedDataUrl.startsWith('data:image/')) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('No se pudo cargar la imagen del carnet.'));
        image.src = normalizedDataUrl;
      });
      return await compressHtmlImageToDataUrl(img, maxSize);
    } catch {
      if (
        normalizedDataUrl.length <= 175000 &&
        /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(normalizedDataUrl)
      ) {
        return normalizedDataUrl;
      }
      return '';
    }
  }

  return '';
}
