import { Injectable, inject } from '@angular/core';
import type { AppData } from '../models/crew.models';
import { normalizePplanApprovalSignatureLayouts } from '../models/pplan.models';
import { PPLAN_VOYAGE_TEMPLATE_URL } from '../models/pplan.paths';
import { pplanApprovalSignatureSlots } from '../utils/pplan-approval-crew.util';
import { crewSignaturePngBytes, pngPixelSize } from '../utils/pplan-signature-image.util';
import { fillPplanVoyagePlanDocx, pplanVoyageFileName } from '../utils/pplan-voyage-docx.util';
import type { PplanVoyageSignatureImage } from '../utils/pplan-voyage-signature.util';
import { CrewSignatureService } from './crew-signature.service';

@Injectable({ providedIn: 'root' })
export class PplanVoyageDocxService {
  private readonly crewSignatures = inject(CrewSignatureService);
  private templateBytes: Uint8Array | null = null;

  fileName(data: AppData): string {
    return pplanVoyageFileName(data);
  }

  async build(data: AppData): Promise<Uint8Array> {
    const template = await this.loadTemplate();
    const signatures = await this.loadApprovalSignatures(data);
    return fillPplanVoyagePlanDocx(template, data, signatures);
  }

  private async loadApprovalSignatures(data: AppData): Promise<PplanVoyageSignatureImage[]> {
    const slots = pplanApprovalSignatureSlots(data);
    const flags = data.pplanLibrary.draft.approvalSignatures;
    const draft = data.pplanLibrary.draft as typeof data.pplanLibrary.draft & {
      approvalSignatureLayout?: unknown;
    };
    const layouts = normalizePplanApprovalSignatureLayouts(
      draft.approvalSignatureLayouts,
      draft.approvalSignatureLayout,
    );
    const pngByCrew = new Map<string, Uint8Array>();
    const out: PplanVoyageSignatureImage[] = [];
    for (const slot of slots) {
      if (flags?.[slot.key] === false) continue;
      let png = pngByCrew.get(slot.crewId);
      if (!png) {
        const raw = await this.crewSignatures.loadBytes(slot.crewId);
        const converted = raw?.length ? await crewSignaturePngBytes(raw) : null;
        if (!converted?.length || !pngPixelSize(converted)) continue;
        png = converted;
        pngByCrew.set(slot.crewId, png);
      }
      out.push({ field: slot.field, occ: slot.occ, png, layout: layouts[slot.key] });
    }
    return out;
  }

  private async loadTemplate(): Promise<Uint8Array> {
    if (this.templateBytes) return this.templateBytes;
    const res = await fetch(PPLAN_VOYAGE_TEMPLATE_URL, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('Voyage Plan template not found (public/templates/pplan/2M-0101_Voyage_Plan.docx)');
    }
    this.templateBytes = new Uint8Array(await res.arrayBuffer());
    return this.templateBytes;
  }
}
