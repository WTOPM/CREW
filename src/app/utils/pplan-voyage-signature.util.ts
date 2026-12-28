import type JSZip from 'jszip';
import {
  createDefaultPplanApprovalSignatureLayout,
  normalizePplanApprovalSignatureLayout,
  type PplanApprovalSignatureLayout,
} from '../models/pplan.models';
import { pngPixelSize } from './pplan-signature-image.util';

export type PplanVoyageSignatureImage = {
  field: string;
  occ: number;
  png: Uint8Array;
  layout?: PplanApprovalSignatureLayout;
};

const EMU_PER_MM = 36000;
const EMU_PER_TWIP = 635;
/** Approval name cell, from the Voyage Plan table grid. */
const NAME_CELL_TWIPS = 7183;
/** Name cell is about 127 mm. A wide signature keeps the requested height up to this width. */
const MAX_WIDTH_MM = 120;

export function mmToEmu(mm: number): number {
  return Math.round(mm * EMU_PER_MM);
}

export function pplanSignatureExtent(
  widthPx: number,
  heightPx: number,
  heightMm: number,
): { cx: number; cy: number } {
  const aspect = widthPx / heightPx;
  let cy = mmToEmu(heightMm);
  let cx = Math.round(cy * aspect);
  const maxCx = mmToEmu(MAX_WIDTH_MM);
  if (cx > maxCx) {
    cx = maxCx;
    cy = Math.round(cx / aspect);
  }
  return { cx: Math.max(cx, 1), cy: Math.max(cy, 1) };
}

/** Left and top offsets inside the name cell. Offset 0 keeps the signature on the right of the name line. */
export function pplanSignatureCellOffset(
  cx: number,
  layout: PplanApprovalSignatureLayout,
): { x: number; y: number } {
  const cell = NAME_CELL_TWIPS * EMU_PER_TWIP;
  const x = cell - cx + mmToEmu(layout.offsetXMm);
  const y = mmToEmu(layout.offsetYMm);
  return { x, y };
}

function nextRelId(relsXml: string): number {
  let max = 0;
  for (const match of relsXml.matchAll(/Id="rId(\d+)"/g)) {
    max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

function ensureDrawingNamespaces(xml: string): string {
  let out = xml;
  if (!out.includes('xmlns:a=')) {
    out = out.replace(
      '<w:document ',
      '<w:document xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ',
    );
  }
  if (!out.includes('xmlns:pic=')) {
    out = out.replace(
      '<w:document ',
      '<w:document xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ',
    );
  }
  return out;
}

function drawingRun(
  relId: string,
  docPrId: number,
  name: string,
  cx: number,
  cy: number,
  x: number,
  y: number,
): string {
  return (
    `<w:r><w:drawing>` +
    `<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">` +
    `<wp:simplePos x="0" y="0"/>` +
    `<wp:positionH relativeFrom="column"><wp:posOffset>${x}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="paragraph"><wp:posOffset>${y}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:wrapNone/>` +
    `<wp:docPr id="${docPrId}" name="${name}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${name}"/><pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic>` +
    `</wp:anchor></w:drawing></w:r>`
  );
}

function insertAfterField(
  xml: string,
  fieldName: string,
  occurrence: number,
  runXml: string,
): string {
  const nameToken = `<w:name w:val="${fieldName}"/>`;
  let searchFrom = 0;
  let found = -1;
  let nameAt = -1;
  while (found < occurrence) {
    nameAt = xml.indexOf(nameToken, searchFrom);
    if (nameAt < 0) return xml;
    found += 1;
    searchFrom = nameAt + nameToken.length;
  }
  const paraEnd = xml.indexOf('</w:p>', nameAt);
  if (paraEnd < 0) return xml;
  return xml.slice(0, paraEnd) + runXml + xml.slice(paraEnd);
}

/** Place each signature to the right of its §1.24 name line. */
export async function insertPplanApprovalSignatures(
  zip: JSZip,
  documentXml: string,
  signatures: readonly PplanVoyageSignatureImage[],
): Promise<string> {
  const usable = signatures.filter((item) => item.png.length && pngPixelSize(item.png));
  if (!usable.length) return documentXml;

  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (!relsFile) return documentXml;
  let relsXml = await relsFile.async('string');
  let xml = ensureDrawingNamespaces(documentXml);
  const relByPng = new Map<Uint8Array, string>();
  let mediaIndex = 1;
  let docPrId = 2401;

  for (const item of usable) {
    const size = pngPixelSize(item.png)!;
    let relId = relByPng.get(item.png);
    if (!relId) {
      const relNum = nextRelId(relsXml);
      relId = `rId${relNum}`;
      const fileName = `pplan-sig-${mediaIndex}.png`;
      mediaIndex += 1;
      zip.file(`word/media/${fileName}`, item.png);
      relsXml = relsXml.replace(
        '</Relationships>',
        `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fileName}"/></Relationships>`,
      );
      relByPng.set(item.png, relId);
    }
    const layout = normalizePplanApprovalSignatureLayout(
      item.layout ?? createDefaultPplanApprovalSignatureLayout(),
    );
    const extent = pplanSignatureExtent(size.width, size.height, layout.heightMm);
    const offset = pplanSignatureCellOffset(extent.cx, layout);
    xml = insertAfterField(
      xml,
      item.field,
      item.occ,
      drawingRun(relId, docPrId, `Signature ${item.field}`, extent.cx, extent.cy, offset.x, offset.y),
    );
    docPrId += 1;
  }

  zip.file('word/_rels/document.xml.rels', relsXml);
  return xml;
}
