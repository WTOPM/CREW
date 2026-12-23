import { loadPdfJs } from './crew-list-pdfjs.util';

/** Parsed MACS3 / seacos Condition Summary (PDF or plain text). */
export interface Macs3ConditionSummary {
  vesselName: string;
  voyageNo: string;
  currentPol: string;
  nextPod: string;
  densitySeawater: string;
  draftForeM: string;
  draftMidM: string;
  draftAftM: string;
  trimM: string;
  gmCorrectedM: string;
  freshWaterT: string;
  heavyFuelT: string;
  lubricOilT: string;
  marineDieselT: string;
  ballastWaterT: string;
  containerMt: string;
  teu: string;
  containerCount: string;
  deadweightT: string;
  lightShipT: string;
  displacementT: string;
  /** HFO + LO + MDO [t] — Voyage Plan Bunkers. */
  bunkersMt: string;
}

function copyPdfBytes(bytes: Uint8Array): Uint8Array {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

function matchNum(text: string, re: RegExp): string {
  const m = re.exec(text);
  if (!m?.[1]) return '';
  return m[1].trim();
}

function sumTons(...parts: string[]): string {
  let sum = 0;
  let any = false;
  for (const p of parts) {
    const raw = String(p ?? '').trim();
    if (!raw) continue;
    const n = Number(raw.replace(',', '.'));
    if (!Number.isFinite(n)) continue;
    sum += n;
    any = true;
  }
  if (!any) return '';
  return Number.isInteger(sum) ? String(sum) : String(Math.round(sum * 1000) / 1000);
}

/**
 * Parse MACS3 Condition Summary text (pdf.js space-joined page text works).
 * Sample: `20261211 DEBRV.pdf` / Judith / Displacement 21581 / bunkers 514.
 */
export function parseMacs3ConditionSummaryText(rawText: string): Macs3ConditionSummary {
  const text = String(rawText ?? '').replace(/\s+/g, ' ').trim();

  const heavyFuelT = matchNum(text, /HEAVY\s+FUEL\s+O\.?\s*([\d.,]+)/i);
  const lubricOilT = matchNum(text, /LUBRIC\.?\s*OIL\s*([\d.,]+)/i);
  const marineDieselT = matchNum(text, /MAR\.?\s*DIESEL\s+O\.?\s*([\d.,]+)/i);

  return {
    vesselName: matchNum(text, /Vessel\s+name:\s*([^\s]+)/i) || '',
    voyageNo: matchNum(text, /Voyage\s+No:\s*([\w-]+)/i),
    currentPol: matchNum(text, /Current\s+POL:\s*([A-Z0-9]+)/i),
    nextPod: matchNum(text, /Next\s+POD:\s*([A-Z0-9]+)/i),
    densitySeawater: matchNum(text, /Density\s+of\s+Seawater:\s*(-?\d+(?:[.,]\d+)?)/i),
    draftForeM: matchNum(text, /Draught\s+Fore\s*\(P\)\s*([\d.,]+)/i),
    draftMidM: matchNum(text, /Draught\s+Mid\s*\(P\)\s*([\d.,]+)/i),
    draftAftM: matchNum(text, /Draught\s+Aft\s*\(P\)\s*([\d.,]+)/i),
    trimM: matchNum(text, /Trim\s+(-?[\d.,]+)/i),
    gmCorrectedM: matchNum(text, /GM'?\s*\(corrected\)\s*([\d.,]+)/i),
    freshWaterT: matchNum(text, /FRESH\s+WATER\s*([\d.,]+)/i),
    heavyFuelT,
    lubricOilT,
    marineDieselT,
    ballastWaterT: matchNum(text, /BALLAST\s+WATER\s*([\d.,]+)/i),
    containerMt: matchNum(text, /Container\s*([\d.,]+)\s*t/i),
    teu: matchNum(text, /([\d.,]+)\s*TEU/i),
    containerCount: matchNum(text, /No\.\s*of\s+Containers\s*([\d.,]+)/i),
    deadweightT: matchNum(text, /Deadweight\s*([\d.,]+)/i),
    lightShipT: matchNum(text, /Light\s+Ship\s*([\d.,]+)/i),
    displacementT: matchNum(text, /Displacement\s*([\d.,]+)/i),
    bunkersMt: sumTons(heavyFuelT, lubricOilT, marineDieselT),
  };
}

export interface Macs3PdfTextItem {
  str: string;
  x: number;
  y: number;
}

function numericToken(raw: string): string {
  const m = String(raw ?? '')
    .trim()
    .match(/^-?\d+(?:[.,]\d+)?/);
  return m ? m[0].replace(',', '.') : '';
}

function groupPdfRows(items: Macs3PdfTextItem[]): Macs3PdfTextItem[][] {
  const sorted = items
    .filter((it) => String(it.str ?? '').trim())
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Macs3PdfTextItem[][] = [];
  for (const item of sorted) {
    const row = rows.find((r) => Math.abs((r[0]?.y ?? 0) - item.y) <= 2.5);
    if (row) row.push(item);
    else rows.push([item]);
  }
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  return rows;
}

/** Value printed to the right of a MACS3 label on the same visual row. */
function valueRightOfLabel(rows: Macs3PdfTextItem[][], label: RegExp): string {
  for (const row of rows) {
    const idx = row.findIndex((it) => label.test(it.str));
    if (idx < 0) continue;
    const own = numericToken(row[idx]!.str);
    if (own) return own;
    for (let i = idx + 1; i < row.length; i++) {
      const n = numericToken(row[i]!.str);
      if (n) return n;
    }
  }
  return '';
}

/**
 * Parse MACS3 Condition Summary from positioned PDF text.
 * Labels and values sit on one row; pdf.js stream order is not left-to-right.
 */
export function parseMacs3ConditionSummaryItems(
  items: Macs3PdfTextItem[],
): Macs3ConditionSummary {
  const rows = groupPdfRows(items);
  const joined = items.map((it) => it.str).join(' ');
  const textFallback = parseMacs3ConditionSummaryText(joined);
  const heavyFuelT = valueRightOfLabel(rows, /^HEAVY\s+FUEL/i);
  const lubricOilT = valueRightOfLabel(rows, /^LUBRIC/i);
  const marineDieselT = valueRightOfLabel(rows, /^MAR\.?\s*DIESEL/i);
  const positioned: Macs3ConditionSummary = {
    vesselName: matchNum(joined, /Vessel\s+name:\s*([^\s]+)/i),
    voyageNo: matchNum(joined, /Voyage\s+No:\s*([\w-]+)/i),
    currentPol: matchNum(joined, /Current\s+POL:\s*([A-Z0-9]+)/i),
    nextPod: matchNum(joined, /Next\s+POD:\s*([A-Z0-9]+)/i),
    densitySeawater: valueRightOfLabel(rows, /^Density\s+of\s+Seawater/i),
    draftForeM: valueRightOfLabel(rows, /^Draught\s+Fore/i),
    draftMidM: valueRightOfLabel(rows, /^Draught\s+Mid/i),
    draftAftM: valueRightOfLabel(rows, /^Draught\s+Aft/i),
    trimM: valueRightOfLabel(rows, /^Trim$/i),
    gmCorrectedM: valueRightOfLabel(rows, /^GM'?\s*\(corrected\)/i),
    freshWaterT: valueRightOfLabel(rows, /^FRESH\s+WATER/i),
    heavyFuelT,
    lubricOilT,
    marineDieselT,
    ballastWaterT: valueRightOfLabel(rows, /^BALLAST\s+WATER/i),
    containerMt: valueRightOfLabel(rows, /^Container$/i),
    teu: valueRightOfLabel(rows, /TEU/i),
    containerCount: valueRightOfLabel(rows, /^No\.\s*of\s+Containers/i),
    deadweightT: valueRightOfLabel(rows, /^Deadweight/i),
    lightShipT: valueRightOfLabel(rows, /^Light\s+Ship/i),
    displacementT: valueRightOfLabel(rows, /^Displacement/i),
    bunkersMt: sumTons(heavyFuelT, lubricOilT, marineDieselT),
  };

  const merged = { ...textFallback };
  for (const key of Object.keys(positioned) as Array<keyof Macs3ConditionSummary>) {
    if (positioned[key]) merged[key] = positioned[key];
  }
  merged.bunkersMt = sumTons(merged.heavyFuelT, merged.lubricOilT, merged.marineDieselT);
  return merged;
}

/** Extract plain text from every page, then parse Condition Summary fields. */
export async function parseMacs3ConditionSummaryPdf(
  bytes: Uint8Array,
): Promise<Macs3ConditionSummary> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: copyPdfBytes(bytes),
    useSystemFonts: true,
  });
  try {
    const doc = await loadingTask.promise;
    const items: Macs3PdfTextItem[] = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      for (const raw of content.items) {
        const it = raw as { str?: string; transform?: number[] };
        const t = it.transform ?? [];
        items.push({
          str: String(it.str ?? ''),
          x: Number(t[4] ?? 0),
          y: Number(t[5] ?? 0),
        });
      }
    }
    return parseMacs3ConditionSummaryItems(items);
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      /* already torn down */
    }
  }
}

/** True when at least one voyage-useful field was found. */
export function macs3ConditionHasUsefulFields(s: Macs3ConditionSummary): boolean {
  return !!(
    s.draftForeM ||
    s.draftAftM ||
    s.displacementT ||
    s.densitySeawater ||
    s.bunkersMt ||
    s.gmCorrectedM ||
    s.containerMt ||
    s.ballastWaterT ||
    s.freshWaterT
  );
}
