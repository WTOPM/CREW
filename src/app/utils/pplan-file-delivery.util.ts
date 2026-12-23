import { uint8ToBase64 } from './base64.util';

/** Save generated P.PLAN bytes (xlsx/docx) via Electron or browser download. */
export async function deliverPplanFile(
  bytes: Uint8Array,
  fileName: string,
  options?: { folderPath?: string; openAfter?: boolean },
): Promise<{ ok: boolean; path?: string; error?: string }> {
  const safeName = String(fileName || 'pplan-out').replace(/^.*[\\/]/, '');
  const electron = window.electronAPI;
  const openAfter = options?.openAfter !== false;

  if (electron?.writeFileBase64) {
    let target = '';
    const folder = (options?.folderPath ?? '').trim().replace(/[\\/]+$/, '');
    if (folder) {
      target = `${folder}\\${safeName}`;
    } else if (safeName.toLowerCase().endsWith('.xlsx') && electron.pickSaveExcelFile) {
      target = (await electron.pickSaveExcelFile(safeName)) || '';
    } else if (safeName.toLowerCase().endsWith('.docx') && electron.pickSaveDocxFile) {
      target = (await electron.pickSaveDocxFile(safeName)) || '';
    } else if (electron.pickSaveExcelFile && safeName.toLowerCase().endsWith('.xlsx')) {
      target = (await electron.pickSaveExcelFile(safeName)) || '';
    } else {
      return { ok: false, error: 'Choose an output folder in P.PLAN Generate, or use Save As.' };
    }
    if (!target) return { ok: false, error: 'Save cancelled' };

    const write = await electron.writeFileBase64(target, uint8ToBase64(bytes));
    if (!write.ok) return { ok: false, error: write.error || 'Write failed' };
    if (openAfter && electron.openFilePath) {
      void electron.openFilePath(target);
    }
    return { ok: true, path: target };
  }

  // Browser fallback — download
  const mime = safeName.toLowerCase().endsWith('.docx')
    ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true };
}
