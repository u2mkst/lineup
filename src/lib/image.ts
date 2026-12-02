/** Where to cut a source picture so it has the wanted shape: the biggest centred rectangle with that aspect ratio. */
export function planCrop(width: number, height: number, aspect: number | null): { sx: number; sy: number; sw: number; sh: number } {
  if (!aspect || width <= 0 || height <= 0) return { sx: 0, sy: 0, sw: width, sh: height };
  const ratio = width / height;
  if (ratio > aspect) { const sw = Math.round(height * aspect); return { sx: Math.round((width - sw) / 2), sy: 0, sw, sh: height }; }
  const sh = Math.round(width / aspect);
  return { sx: 0, sy: Math.round((height - sh) / 2), sw: width, sh };
}

/** Output size: never bigger than the cut, never wider than `maxWidth` (so small pictures are not blown up). */
export function fitWidth(sw: number, sh: number, maxWidth: number): { w: number; h: number } {
  if (sw <= maxWidth) return { w: sw, h: sh };
  return { w: maxWidth, h: Math.max(1, Math.round((sh * maxWidth) / sw)) };
}

export interface ResizeOptions {
  /** width / height of the result; null keeps the picture's own shape */
  aspect: number | null;
  maxWidth: number;
  type: 'image/jpeg' | 'image/png';
  quality?: number;
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Crops (optionally), shrinks and re-encodes a picture in the browser, so a 12-megapixel phone photo uploads as ~60 KB. */
export async function resizeImage(file: Blob, opt: ResizeOptions): Promise<Blob> {
  const img = await decode(file).catch(() => { throw new Error('이미지를 읽을 수 없어요. 사진 파일(JPG·PNG)을 골라 주세요'); });
  try {
    const { sx, sy, sw, sh } = planCrop(img.width, img.height, opt.aspect);
    const { w, h } = fitWidth(sw, sh, opt.maxWidth);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이 브라우저에서는 사진을 줄일 수 없어요');
    if (opt.type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); } // transparent PNG -> white, not black
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.source, sx, sy, sw, sh, 0, 0, w, h);
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, opt.type, opt.quality));
    if (!blob) throw new Error('사진을 변환하지 못했어요');
    return blob;
  } finally {
    img.close();
  }
}
