import { Injectable, inject } from '@angular/core';
import ExcelJS from 'exceljs';
import type { AppData } from '../models/crew.models';
import { pplanSignatureLayoutForCrew } from '../utils/pplan-signature-layout.util';
import { PPLAN_UKC_TEMPLATE_URL } from '../models/pplan.paths';
import {
  pplanApprovalCrewList,
  resolvePplanApprovalCrew,
} from '../utils/pplan-approval-crew.util';
import { crewSignaturePngBytes, pngPixelSize } from '../utils/pplan-signature-image.util';
import {
  fillPplanUkcWorkbook,
  pplanUkcFileName,
  type PplanUkcSignatureImage,
} from '../utils/pplan-ukc-excel.util';
import { CrewSignatureService } from './crew-signature.service';

const UKC_SIGNATURE_KEYS = ['prepared', 'master', 'thirdOfficer', 'chiefOfficer'] as const;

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
    const flags =
      data.pplanLibrary.draft.ukcApprovalSignatures ?? data.pplanLibrary.draft.approvalSignatures;
    const draft = data.pplanLibrary.draft;
    const out: PplanUkcSignatureImage[] = [];
    for (const key of UKC_SIGNATURE_KEYS) {
      if (flags?.[key] === false) continue;
      const member = resolvePplanApprovalCrew(crew, key, draft.approvalCrewIds);
      if (!member) continue;
      const raw = await this.crewSignatures.loadBytes(member.id);
      const png = raw?.length ? await crewSignaturePngBytes(raw) : null;
      if (!png?.length || !pngPixelSize(png)) continue;
      const layout = pplanSignatureLayoutForCrew(
        data.pplanLibrary.signatureLayoutsByCrewId,
        member.id,
        'ukc',
        key,
      );
      out.push({
        key,
        png,
        heightMm: layout.heightMm,
        offsetXMm: layout.offsetXMm,
        offsetYMm: layout.offsetYMm,
      });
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
