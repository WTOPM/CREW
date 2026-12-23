import { Injectable } from '@angular/core';
import type { AppData } from '../models/crew.models';
import { PPLAN_VOYAGE_TEMPLATE_URL } from '../models/pplan.paths';
import { fillPplanVoyagePlanDocx, pplanVoyageFileName } from '../utils/pplan-voyage-docx.util';

@Injectable({ providedIn: 'root' })
export class PplanVoyageDocxService {
  private templateBytes: Uint8Array | null = null;

  fileName(data: AppData): string {
    return pplanVoyageFileName(data);
  }

  async build(data: AppData): Promise<Uint8Array> {
    const template = await this.loadTemplate();
    return fillPplanVoyagePlanDocx(template, data);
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
