import { Injectable } from '@angular/core';
import ExcelJS from 'exceljs';
import type { AppData } from '../models/crew.models';
import { PPLAN_UKC_TEMPLATE_URL } from '../models/pplan.paths';
import { fillPplanUkcWorkbook, pplanUkcFileName } from '../utils/pplan-ukc-excel.util';

@Injectable({ providedIn: 'root' })
export class PplanUkcExcelService {
  private templateBytes: Uint8Array | null = null;

  fileName(data: AppData): string {
    return pplanUkcFileName(data);
  }

  async build(data: AppData): Promise<Uint8Array> {
    const template = await this.loadTemplate();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template as unknown as ExcelJS.Buffer);
    fillPplanUkcWorkbook(wb, data);
    const buf = await wb.xlsx.writeBuffer();
    return new Uint8Array(buf as ArrayBuffer);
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
