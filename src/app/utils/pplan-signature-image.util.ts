import { loadPdfJs } from './crew-list-pdfjs.util';

function isPdf(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function pngPixelSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (!isPng(bytes) || bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!width || !height) return null;
  return { width, height };
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(null);
        return;
      }
      void blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
    }, 'image/png');
  });
}

/** Drop near-white paper so the Word signature line stays visible. */
function knockOutWhite(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i]! >= 245 && px[i + 1]! >= 245 && px[i + 2]! >= 245) px[i + 3] = 0;
  }
  ctx.putImageData(image, 0, 0);
}

async function rasterizeToPng(bytes: Uint8Array, mime: string): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return null;
  const blob = new Blob([bytes.slice()], { type: mime });
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return null;
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  knockOutWhite(canvas);
  return canvasToPng(canvas);
}

async function pdfFirstPageToPng(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true });
  const doc = await loadingTask.promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(480 / base.width, 240 / base.height, 3);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    knockOutWhite(canvas);
    return canvasToPng(canvas);
  } finally {
    await loadingTask.destroy();
  }
}

/** PNG bytes for a stored crew signature (PNG, JPEG, or first PDF page). */
export async function crewSignaturePngBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (!bytes.length) return null;
  try {
    if (isPdf(bytes)) return await pdfFirstPageToPng(bytes);
    if (isPng(bytes)) {
      const cleaned = await rasterizeToPng(bytes, 'image/png');
      return cleaned ?? bytes;
    }
    if (isJpeg(bytes)) return await rasterizeToPng(bytes, 'image/jpeg');
  } catch {
    return isPng(bytes) ? bytes : null;
  }
  return null;
}
