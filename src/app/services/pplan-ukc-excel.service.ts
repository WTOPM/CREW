import { Injectable, inject } from '@angular/core';
import ExcelJS from 'exceljs';
import type { AppData } from '../models/crew.models';
import { normalizePplanApprovalSignatureLayouts } from '../models/pplan.models';
import { PPLAN_UKC_TEMPLATE_URL } from '../models/pplan.paths';
import {
  findPplanApprovalCrew,
  pplanApprovalCrewList,
} from '../utils/pplan-approval-crew.util';
import { crewSignaturePngBytes, pngPixelSize } from '../utils/pplan-signature-image.util';
import {
  fillPplanUkcWorkbook,
  pplanUkcFileName,
  type PplanUkcSignatureImage,
} from '../utils/pplan-ukc-excel.util';
import { CrewSignatureService } from './crew-signature.service';

const UKC_SIGNATURE_ROLES = [
  { key: 'prepared', role: 'secondOfficer' },
  { key: 'master', role: 'master' },
  { key: 'thirdOfficer', role: 'thirdOfficer' },
  { key: 'chiefOfficer', role: 'chiefOfficer' },
] as const;

@Injectable({ providedIn: 'root' })
export class PplanUkcExcelService {
  private readonly crewSignatures = inject(CrewSignatureService);
  private templateBytes: Uint8Array | null = null;

  fileName(data: AppData): string {
    return pplanUkcFileName(data);
  }

  async build(data: AppData): Promise<Uint8Array> {
    const template = await this.loadTemplate();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template as unknown as ExcelJS.Buffer);
    const signatures = await this.loadApprovalSignatures(data);
    fillPplanUkcWorkbook(wb, data, signatures);
    const buf = await wb.xlsx.writeBuffer();
    return new Uint8Array(buf as ArrayBuffer);
  }

  private async loadApprovalSignatures(data: AppData): Promise<PplanUkcSignatureImage[]> {
    const crew = pplanApprovalCrewList(data);
    const flags = data.pplanLibrary.draft.approvalSignatures;
    const draft = data.pplanLibrary.draft as typeof data.pplanLibrary.draft & {
      approvalSignatureLayout?: unknown;
    };
    const layouts = normalizePplanApprovalSignatureLayouts(
      draft.approvalSignatureLayouts,
      draft.approvalSignatureLayout,
    );
    const out: PplanUkcSignatureImage[] = [];
    for (const slot of UKC_SIGNATURE_ROLES) {
      if (flags?.[slot.key] === false) continue;
      const member = findPplanApprovalCrew(crew, slot.role);
      if (!member) continue;
      const raw = await this.crewSignatures.loadBytes(member.id);
      const png = raw?.length ? await crewSignaturePngBytes(raw) : null;
      if (!png?.length || !pngPixelSize(png)) continue;
      out.push({ key: slot.key, png, heightMm: layouts[slot.key].heightMm });
    }
    return out;
  }

  private async loadTemplate(): Promise<Uint8Array> {
    if (this.templateBytes) return this.templateBytes;
    const res = await fetch(PPLAN_UKC_TEMPLATE_URL, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('UKC template not found (public/templates/pplan/2M-0103_UKC_Calculation.xlsx)');
    }
    this.templateBytes = new Uint8Array(await res.arrayBuffer());
    return this.templateBytes;
  }
}
