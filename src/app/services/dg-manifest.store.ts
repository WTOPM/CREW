// Feature store for the dangerous-goods (DG) domain: the CMA CGM onboard inventory +
// import manifests, the UNIFEEDER (DP WORLD) onboard inventory + manifests, inventory
// transfer between the two carriers, CMA prestow, and DP WORLD Dagos position apply.
//
// State is shared via AppStateStore. The `dgLibrary` read selector stays on
// StorageService for backward compatibility; this store owns DG mutations.

import { Injectable, inject } from '@angular/core';
import { resolveKnownPortName, resolveManifestPortName } from '../models/crew.models';
import {
  createDgCargoLine,
  createDgManifestDocument,
  createDgOnboardContainer,
  dgDefaultVoyageFromShip,
  formatDgManifestSourceName,
  normalizeDgLibrary,
  onboardContainersFromImportRows,
  findDgManifestDuplicate,
  type DgCargoLine,
  type DgLibrarySettings,
  type DgManifestDocument,
  type DgOnboardContainer,
} from '../models/dg-manifest.models';
import type { DgManifestImportResult } from './dg-manifest-import.service';
import { normalizeDgDualWeightFields } from '../utils/dg-weight-tonnage.util';
import {
  createDgUnifeederRow,
  createDgUnifeederManifestDocument,
  findUnifeederManifestDuplicate,
  resolveUnifeederRowPort,
  type DgUnifeederLibrarySettings,
  type DgUnifeederRow,
} from '../models/dg-unifeeder.models';
import { normalizeUnNumber } from '../utils/dg-un-number.util';
import {
  cmaContainersToUnifeederRows,
  unifeederRowsToCmaContainers,
} from '../utils/dg-inventory-transfer.util';
import type { UnifeederPdfParseResult } from '../utils/dg-unifeeder-pdf.util';
import { resolveUnifeederTerminalAbbrev } from '../utils/dg-port-terminal-match.util';
import type { UnifeederDagosLineRow } from '../utils/dg-unifeeder-dagos-pdf.util';
import { normalizeReeferLibrary } from '../models/reefer.models';
import { resolveDgPageContextFromSnapshot } from '../utils/page-ship-context.util';
import { coerceIsoDate } from '../utils/date.util';
import { AppStateStore } from './app-state.store';

@Injectable({ providedIn: 'root' })
export class DgManifestStore {
  private readonly state = inject(AppStateStore);
  private readonly data = this.state.data;

  setActiveDgDocument(_id: string): void {
    /* deprecated — manifests are import log only */
  }

  updateDgShowDischarged(showDischarged: boolean): void {
    this.updateDgManifestView({ showDischarged });
  }

  updateDgManifestView(
    partial: Partial<
      Pick<
        DgLibrarySettings,
        | 'showDischarged'
        | 'manifestMergeLines'
        | 'manifestUseGrossWeight'
        | 'manifestRoundWeights'
        | 'activeInventoryTab'
        | 'inventoryViewMode'
      >
    >,
  ): void {
    this.data.update((d) => ({
      ...d,
      dgLibrary: { ...normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship), ...partial },
    }));
    void this.state.persist('silent');
  }

  updateDgPageContext(
    partial: Partial<import('../utils/page-ship-context.util').DgPageContext>,
  ): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      const next = { ...partial };
      if (next.dateOfDeparture != null) next.dateOfDeparture = coerceIsoDate(next.dateOfDeparture);
      if (next.dateOfArrival != null) next.dateOfArrival = coerceIsoDate(next.dateOfArrival);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          pageContext: { ...lib.pageContext, ...next },
        },
      };
    });
    void this.state.persist('silent');
  }

  applyDgPageSnapshot(
    dgLibrary: DgLibrarySettings,
    shipCtx: import('../models/dg-page-archive.models').DgPageShipContext,
  ): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(structuredClone(dgLibrary), undefined, d.ports);
      const pageContext = resolveDgPageContextFromSnapshot(lib.pageContext, shipCtx);
      return {
        ...d,
        dgLibrary: { ...lib, pageContext },
      };
    });
    void this.state.persist('silent');
  }

  addDgOnboardContainer(partial?: Partial<Omit<DgOnboardContainer, 'id' | 'lines'>>): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      const loadPort = resolveKnownPortName(
        partial?.loadPort ?? lib.pageContext.portOfCall ?? '',
        d.ports,
      );
      const dischargePort = resolveKnownPortName(
        partial?.dischargePort ?? lib.pageContext.nextPortOfCall ?? '',
        d.ports,
      );
      return {
        ...d,
        dgLibrary: {
          ...lib,
          onboard: [
            ...lib.onboard,
            createDgOnboardContainer({
              ...partial,
              loadPort,
              dischargePort,
              status: 'onboard',
              lines: [createDgCargoLine()],
            }),
          ],
        },
      };
    });
    void this.state.persist('silent');
  }

  /** Replace CMA + DP WORLD onboard lists (session undo / restore). */
  restoreDgOnboardInventories(input: {
    cmaOnboard: DgOnboardContainer[];
    unifeederOnboard: DgUnifeederRow[];
  }): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          onboard: structuredClone(input.cmaOnboard),
          unifeeder: {
            ...lib.unifeeder,
            onboard: structuredClone(input.unifeederOnboard),
          },
        },
      };
    });
    void this.state.persist('silent');
  }

  updateDgOnboardContainer(
    containerId: string,
    partial: Partial<Omit<DgOnboardContainer, 'id' | 'lines' | 'sourceManifestId'>>,
  ): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      const resolved: typeof partial = { ...partial };
      if ('loadPort' in partial) {
        resolved.loadPort = resolveKnownPortName(partial.loadPort ?? '', d.ports);
      }
      if ('dischargePort' in partial) {
        resolved.dischargePort = resolveKnownPortName(partial.dischargePort ?? '', d.ports);
      }
      return {
        ...d,
        dgLibrary: {
          ...lib,
          onboard: lib.onboard.map((c) => (c.id === containerId ? { ...c, ...resolved } : c)),
        },
      };
    });
    void this.state.persist('silent');
  }

  setDgOnboardContainerStatus(containerId: string, status: 'onboard' | 'discharged'): void {
    this.updateDgOnboardContainer(containerId, { status });
  }

  removeDgOnboardContainer(containerId: string): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          onboard: lib.onboard.filter((c) => c.id !== containerId),
        },
      };
    });
    void this.state.persist('silent');
  }

  updateDgOnboardCargoLine(
    containerId: string,
    lineId: string,
    partial: Partial<Omit<DgCargoLine, 'id'>>,
  ): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          onboard: lib.onboard.map((c) =>
            c.id === containerId
              ? {
                  ...c,
                  lines: c.lines.map((l) => (l.id === lineId ? { ...l, ...partial } : l)),
                }
              : c,
          ),
        },
      };
    });
    void this.state.persist('silent');
  }

  addDgOnboardCargoLine(containerId: string, partial?: Partial<Omit<DgCargoLine, 'id'>>): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          onboard: lib.onboard.map((c) =>
            c.id === containerId ? { ...c, lines: [...c.lines, createDgCargoLine(partial)] } : c,
          ),
        },
      };
    });
    void this.state.persist('silent');
  }

  removeDgOnboardCargoLine(containerId: string, lineId: string): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          onboard: lib.onboard.map((c) =>
            c.id === containerId ? { ...c, lines: c.lines.filter((l) => l.id !== lineId) } : c,
          ),
        },
      };
    });
    void this.state.persist('silent');
  }

  removeDgManifest(id: string): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          manifests: lib.manifests.filter((m) => m.id !== id),
          onboard: lib.onboard.filter((c) => c.sourceManifestId !== id),
        },
      };
    });
    void this.state.persist('silent');
  }

  /** Relink / remember absolute path to the CMA source PDF on this PC. */
  setDgManifestSourcePdfPath(id: string, sourcePdfPath: string): void {
    const path = sourcePdfPath.trim();
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          manifests: lib.manifests.map((m) =>
            m.id === id ? { ...m, sourcePdfPath: path } : m,
          ),
        },
      };
    });
    this.state.markSectionsDirty(['dg']);
    void this.state.persist('silent');
  }

  updateUnifeederViewSettings(
    partial: Partial<
      Pick<
        DgUnifeederLibrarySettings,
        | 'showDischarged'
        | 'mergeLines'
        | 'useGrossWeight'
        | 'roundWeights'
        | 'showByTerminals'
        | 'sizeColumnMode'
      >
    >,
  ): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: { ...lib.unifeeder, ...partial },
        },
      };
    });
    void this.state.persist('silent');
  }

  /** Replace UNIFEEDER inventory with a copy of the CMA CGM onboard list. */
  transferCmaDgInventoryToUnifeeder(): number {
    let count = 0;
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      const rows = cmaContainersToUnifeederRows(lib.onboard);
      count = rows.length;
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            manifests: [],
            onboard: rows,
            showDischarged: lib.showDischarged,
            mergeLines: lib.manifestMergeLines,
            useGrossWeight: lib.manifestUseGrossWeight,
            roundWeights: lib.manifestRoundWeights,
            showByTerminals: lib.unifeeder.showByTerminals,
            sizeColumnMode: lib.unifeeder.sizeColumnMode,
          },
        },
      };
    });
    void this.state.persist('silent');
    return count;
  }

  /** Replace CMA CGM inventory with a copy of the UNIFEEDER onboard list. */
  transferUnifeederDgInventoryToCma(): number {
    let count = 0;
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      const containers = unifeederRowsToCmaContainers(lib.unifeeder.onboard);
      count = containers.length;
      return {
        ...d,
        dgLibrary: {
          ...lib,
          manifests: [],
          onboard: containers,
          showDischarged: lib.unifeeder.showDischarged,
          manifestMergeLines: lib.unifeeder.mergeLines,
          manifestUseGrossWeight: lib.unifeeder.useGrossWeight,
          manifestRoundWeights: lib.unifeeder.roundWeights,
        },
      };
    });
    void this.state.persist('silent');
    return count;
  }

  /** Clear CMA CGM onboard list and import history. */
  clearCmaDgInventory(): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          manifests: [],
          onboard: [],
        },
      };
    });
    void this.state.persist('silent');
  }

  /** Clear UNIFEEDER onboard list and import history. */
  clearUnifeederDgInventory(): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            manifests: [],
            onboard: [],
          },
        },
      };
    });
    void this.state.persist('silent');
  }

  addUnifeederRow(partial?: Partial<Omit<DgUnifeederRow, 'id' | 'sourceManifestId'>>): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      const ctx = lib.pageContext;
      const loadPort = resolveUnifeederRowPort(partial?.loadPort ?? ctx.portOfCall ?? '', d.ports);
      const dischargePort = resolveUnifeederRowPort(
        partial?.dischargePort ?? ctx.nextPortOfCall ?? '',
        d.ports,
      );
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            onboard: [
              ...lib.unifeeder.onboard,
              createDgUnifeederRow({
                ...partial,
                loadPort,
                dischargePort,
                status: 'onboard',
              }),
            ],
          },
        },
      };
    });
    void this.state.persist('silent');
  }

  updateUnifeederRow(
    rowId: string,
    partial: Partial<Omit<DgUnifeederRow, 'id' | 'sourceManifestId'>>,
  ): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      const resolved: typeof partial = { ...partial };
      if ('loadPort' in partial) {
        resolved.loadPort = resolveUnifeederRowPort(partial.loadPort ?? '', d.ports);
      }
      if ('dischargePort' in partial) {
        resolved.dischargePort = resolveUnifeederRowPort(partial.dischargePort ?? '', d.ports);
      }
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            onboard: lib.unifeeder.onboard.map((row) => {
              if (row.id !== rowId) return row;
              const next: typeof resolved & { id: string } = { ...row, ...resolved, id: row.id };
              if (
                'unNo' in resolved &&
                normalizeUnNumber(resolved.unNo ?? '') !== normalizeUnNumber(row.unNo)
              ) {
                next.referenceKeepManifest = undefined;
              }
              return createDgUnifeederRow(next);
            }),
          },
        },
      };
    });
    void this.state.persist('silent');
  }

  /** Apply the same patch to many Unifeeder rows (e.g. Fix all identical DG Reference mismatches). */
  updateUnifeederRows(
    updates: ReadonlyArray<{
      id: string;
      partial: Partial<Omit<DgUnifeederRow, 'id' | 'sourceManifestId'>>;
    }>,
  ): void {
    if (!updates.length) return;
    const byId = new Map(updates.map((u) => [u.id, u.partial]));
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            onboard: lib.unifeeder.onboard.map((row) => {
              const partial = byId.get(row.id);
              if (!partial) return row;
              const resolved: typeof partial = { ...partial };
              if ('loadPort' in partial) {
                resolved.loadPort = resolveUnifeederRowPort(partial.loadPort ?? '', d.ports);
              }
              if ('dischargePort' in partial) {
                resolved.dischargePort = resolveUnifeederRowPort(
                  partial.dischargePort ?? '',
                  d.ports,
                );
              }
              const next = { ...row, ...resolved, id: row.id };
              if (
                'unNo' in resolved &&
                normalizeUnNumber(resolved.unNo ?? '') !== normalizeUnNumber(row.unNo)
              ) {
                next.referenceKeepManifest = undefined;
              }
              return createDgUnifeederRow(next);
            }),
          },
        },
      };
    });
    void this.state.persist('silent');
  }

  setUnifeederRowStatus(rowId: string, status: 'onboard' | 'discharged'): void {
    this.updateUnifeederRow(rowId, { status });
  }

  removeUnifeederRow(rowId: string): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            onboard: lib.unifeeder.onboard.filter((row) => row.id !== rowId),
          },
        },
      };
    });
    void this.state.persist('silent');
  }

  removeUnifeederManifest(id: string): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            manifests: lib.unifeeder.manifests.filter((m) => m.id !== id),
            onboard: lib.unifeeder.onboard.filter((row) => row.sourceManifestId !== id),
          },
        },
      };
    });
    void this.state.persist('silent');
  }

  /**
   * Relink DP WORLD source PDF and optionally refresh Grand Total weights
   * (GROSS/NET checks) without re-importing cargo rows.
   */
  patchUnifeederManifestSourcePdf(
    id: string,
    patch: {
      sourcePdfPath?: string;
      pdfImoNetWeightKg?: number;
      pdfImoGrossWeightKg?: number;
      pdfBytesFingerprint?: string;
    },
  ): void {
    this.data.update((d) => {
      const lib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      return {
        ...d,
        dgLibrary: {
          ...lib,
          unifeeder: {
            ...lib.unifeeder,
            manifests: lib.unifeeder.manifests.map((m) => {
              if (m.id !== id) return m;
              return {
                ...m,
                ...(patch.sourcePdfPath != null
                  ? { sourcePdfPath: patch.sourcePdfPath.trim() }
                  : {}),
                ...(patch.pdfImoNetWeightKg != null
                  ? { pdfImoNetWeightKg: Number(patch.pdfImoNetWeightKg) || 0 }
                  : {}),
                ...(patch.pdfImoGrossWeightKg != null
                  ? { pdfImoGrossWeightKg: Number(patch.pdfImoGrossWeightKg) || 0 }
                  : {}),
                ...(patch.pdfBytesFingerprint != null
                  ? { pdfBytesFingerprint: patch.pdfBytesFingerprint.trim() }
                  : {}),
              };
            }),
          },
        },
      };
    });
    this.state.markSectionsDirty(['dg']);
    void this.state.persist('silent');
  }

  applyUnifeederImport(
    result: UnifeederPdfParseResult,
    sourceName: string,
    fingerprints?: { contentFingerprint?: string; pdfBytesFingerprint?: string },
    sourcePdfPath?: string,
  ): import('../models/dg-unifeeder.models').DgUnifeederManifestDocument | null {
    const lib = normalizeDgLibrary(
      this.data().dgLibrary,
      undefined,
      this.data().ports,
      this.data().ship,
    );
    const duplicate = findUnifeederManifestDuplicate(lib.unifeeder.manifests, fingerprints ?? {});
    if (duplicate) return duplicate;

    this.data.update((d) => {
      const libInner = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      const loadPort = resolveUnifeederRowPort(result.header.portOfDeparture ?? '', d.ports);
      const dischargePort = resolveUnifeederRowPort(result.header.portOfArrival ?? '', d.ports);
      const documentDate = coerceIsoDate(result.header.departureDate);
      const doc = createDgUnifeederManifestDocument({
        sourceName: formatDgManifestSourceName(loadPort, documentDate, sourceName),
        rowCount: result.rows.length,
        contentFingerprint: fingerprints?.contentFingerprint?.trim() ?? '',
        pdfBytesFingerprint: fingerprints?.pdfBytesFingerprint?.trim() ?? '',
        sourcePdfPath: (sourcePdfPath ?? '').trim(),
      });
      const imported = result.rows
        .filter((row) => row.containerNo.trim())
        .map((row) => {
          const rowLoad = resolveUnifeederRowPort(
            row.loadPort || result.header.portOfDeparture || '',
            d.ports,
          );
          const rowDischarge = resolveUnifeederRowPort(
            row.dischargePort || result.header.portOfArrival || '',
            d.ports,
          );
          // Terminals follow the page that owned the container (not only page-1 header).
          const loadTerminal = resolveUnifeederTerminalAbbrev(
            rowLoad,
            (row.loadTerminal || result.header.terminalOfDeparture || '').trim(),
            d.ports,
          );
          const dischargeTerminal = resolveUnifeederTerminalAbbrev(
            rowDischarge,
            (row.dischargeTerminal || result.header.terminalOfArrival || '').trim(),
            d.ports,
          );
          return createDgUnifeederRow({
            ...row,
            loadPort: rowLoad,
            dischargePort: rowDischarge,
            loadTerminal,
            dischargeTerminal,
            status: 'onboard',
            sourceManifestId: doc.id,
          });
        });
      const containerCount = new Set(imported.map((row) => row.containerNo).filter(Boolean)).size;
      const docWithCount = {
        ...doc,
        rowCount: imported.length,
        containerCount,
        voyageNumber: (result.header.voyageNumber ?? '').trim(),
        documentDate,
        loadPort,
        dischargePort,
        pdfImoNetWeightKg: result.summary?.totalImoNetWeightKg ?? 0,
        pdfImoGrossWeightKg: result.summary?.totalImoGrossWeightKg ?? 0,
      };
      const pageContext = { ...libInner.pageContext };
      if (loadPort) pageContext.portOfCall = loadPort;
      if (dischargePort) pageContext.nextPortOfCall = dischargePort;
      if (documentDate) {
        pageContext.dateOfDeparture = documentDate;
      }
      return {
        ...d,
        dgLibrary: {
          ...libInner,
          pageContext,
          unifeeder: {
            ...libInner.unifeeder,
            manifests: [docWithCount, ...libInner.unifeeder.manifests],
            onboard: [...libInner.unifeeder.onboard, ...imported],
          },
        },
      };
    });
    void this.state.persist('silent');
    return null;
  }

  applyDgManifestImport(
    result: DgManifestImportResult,
    sourceName: string,
    fingerprints?: { contentFingerprint?: string; pdfBytesFingerprint?: string },
    sourcePdfPath?: string,
  ): DgManifestDocument | null {
    const lib = normalizeDgLibrary(this.data().dgLibrary, undefined, this.data().ports);
    const duplicate = findDgManifestDuplicate(lib.manifests, fingerprints ?? {});
    if (duplicate) return duplicate;

    this.data.update((d) => {
      const libInner = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      const loadPort = resolveManifestPortName(result.header.portOfDeparture ?? '', d.ports);
      const dischargePort = resolveManifestPortName(result.header.portOfArrival ?? '', d.ports);
      const documentDate = result.header.departureDate?.trim() ?? '';
      const doc = createDgManifestDocument({
        sourceName: formatDgManifestSourceName(loadPort, documentDate, sourceName),
        voyageNumber: result.header.voyageNumber?.trim() || dgDefaultVoyageFromShip(d.ship),
        documentDate,
        loadPort,
        dischargePort,
        contentFingerprint: fingerprints?.contentFingerprint?.trim() ?? '',
        pdfBytesFingerprint: fingerprints?.pdfBytesFingerprint?.trim() ?? '',
        sourcePdfPath: (sourcePdfPath ?? '').trim(),
      });
      const normalizedRows = result.rows.map((row) => ({
        ...row,
        ...normalizeDgDualWeightFields(row, libInner.manifestUseGrossWeight),
      }));
      const added = onboardContainersFromImportRows(
        normalizedRows,
        doc.id,
        loadPort,
        dischargePort,
        d.ports,
      );
      return {
        ...d,
        dgLibrary: {
          ...libInner,
          manifests: [{ ...doc, containerCount: added.length }, ...libInner.manifests],
          onboard: [...libInner.onboard, ...added],
        },
      };
    });
    void this.state.persist('silent');
    return null;
  }

  applyCmaPrestowPositions(positions: readonly { containerNo: string; position: string }[]): {
    dgUpdated: number;
    reeferUpdated: number;
    unmatched: string[];
  } {
    const byContainer = new Map(
      positions.map((row) => [row.containerNo.trim().toUpperCase(), row.position.trim()]),
    );
    const matched = new Set<string>();
    let dgUpdated = 0;
    let reeferUpdated = 0;

    this.data.update((d) => {
      const dgLib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports);
      const reeferLib = normalizeReeferLibrary(d.reeferLibrary, d.ports);

      const onboardDg = dgLib.onboard.map((container) => {
        const key = container.containerNo.trim().toUpperCase();
        const position = byContainer.get(key);
        if (!position || container.status !== 'onboard') return container;
        matched.add(key);
        if (container.stowage.trim() === position) return container;
        dgUpdated += 1;
        return { ...container, stowage: position };
      });

      const onboardReefer = reeferLib.onboard.map((unit) => {
        const key = unit.containerNo.trim().toUpperCase();
        const position = byContainer.get(key);
        if (!position || unit.status !== 'onboard') return unit;
        matched.add(key);
        if (unit.position.trim() === position) return unit;
        reeferUpdated += 1;
        return { ...unit, position };
      });

      return {
        ...d,
        dgLibrary: { ...dgLib, onboard: onboardDg },
        reeferLibrary: { ...reeferLib, onboard: onboardReefer },
      };
    });

    void this.state.persist('silent');
    return {
      dgUpdated,
      reeferUpdated,
      unmatched: [...byContainer.keys()].filter((key) => !matched.has(key)).sort(),
    };
  }

  /**
   * Apply MACS3 “Dagos on Board” onto DP WORLD inventory:
   * - matched onboard → overwrite `stow` when different
   * - onboard absent from Dagos → mark discharged
   * - Dagos-only containers → create onboard rows from cargo lines
   */
  applyUnifeederDagosPositions(lines: readonly UnifeederDagosLineRow[]): {
    checked: number;
    replaced: number;
    unchanged: number;
    updatedLines: number;
    discharged: number;
    dischargedContainers: string[];
    added: number;
    addedRowIds: string[];
    replacedContainers: string[];
    /** @deprecated Always empty — Dagos-only containers are added instead. */
    unmatched: string[];
  } {
    const byContainer = new Map<string, string>();
    const linesByContainer = new Map<string, UnifeederDagosLineRow[]>();
    for (const line of lines) {
      const key = line.containerNo.trim().toUpperCase();
      const position = line.position.trim();
      if (!key || !position) continue;
      byContainer.set(key, position);
      const bucket = linesByContainer.get(key);
      if (bucket) bucket.push(line);
      else linesByContainer.set(key, [line]);
    }

    const matched = new Set<string>();
    const replaced = new Set<string>();
    const dischargedContainers = new Set<string>();
    const existingContainers = new Set<string>();
    const addedContainers = new Set<string>();
    const addedRowIds: string[] = [];
    let updatedLines = 0;

    this.data.update((d) => {
      const dgLib = normalizeDgLibrary(d.dgLibrary, undefined, d.ports, d.ship);
      for (const row of dgLib.unifeeder.onboard) {
        const key = row.containerNo.trim().toUpperCase();
        if (key) existingContainers.add(key);
      }

      const onboard = dgLib.unifeeder.onboard.map((row) => {
        const key = row.containerNo.trim().toUpperCase();
        if (!key || row.status !== 'onboard') return row;

        const position = byContainer.get(key);
        if (!position) {
          dischargedContainers.add(key);
          return { ...row, status: 'discharged' as const };
        }

        matched.add(key);
        if (row.stow.trim() === position) return row;
        replaced.add(key);
        updatedLines += 1;
        return { ...row, stow: position };
      });

      const addedRows: DgUnifeederRow[] = [];
      for (const [key, position] of byContainer) {
        if (matched.has(key) || existingContainers.has(key)) continue;
        const cargoLines = linesByContainer.get(key) ?? [];
        if (!cargoLines.length) {
          const blank = createDgUnifeederRow({
            containerNo: key,
            stow: position,
            status: 'onboard',
            sourceManifestId: '',
          });
          addedRows.push(blank);
          addedRowIds.push(blank.id);
          addedContainers.add(key);
          continue;
        }
        for (const line of cargoLines) {
          const loadPort = resolveUnifeederRowPort(line.loadPort ?? '', d.ports);
          const dischargePort = resolveUnifeederRowPort(line.dischargePort ?? '', d.ports);
          const loadTerminal = resolveUnifeederTerminalAbbrev(loadPort, '', d.ports);
          const dischargeTerminal = resolveUnifeederTerminalAbbrev(dischargePort, '', d.ports);
          const created = createDgUnifeederRow({
            containerNo: key,
            stow: position,
            loadPort: loadPort || (line.loadPort ?? '').trim(),
            dischargePort: dischargePort || (line.dischargePort ?? '').trim(),
            loadTerminal,
            dischargeTerminal,
            unNo: line.unNo ?? '',
            goodsDescription: line.goodsDescription ?? '',
            dgClass: line.dgClass ?? '',
            subRisk: line.subRisk ?? '',
            packingGroup: line.packingGroup ?? '',
            netWeightKg: line.netWeightKg ?? '',
            flashPoint: line.flashPoint ?? '',
            marinePollutant: line.marinePollutant ?? '',
            fire: line.fire ?? '',
            spillage: line.spillage ?? '',
            status: 'onboard',
            sourceManifestId: '',
          });
          addedRows.push(created);
          addedRowIds.push(created.id);
        }
        addedContainers.add(key);
        existingContainers.add(key);
      }

      return {
        ...d,
        dgLibrary: {
          ...dgLib,
          unifeeder: {
            ...dgLib.unifeeder,
            onboard: [...onboard, ...addedRows],
          },
        },
      };
    });

    void this.state.persist('silent');
    return {
      checked: matched.size,
      replaced: replaced.size,
      unchanged: matched.size - replaced.size,
      updatedLines,
      discharged: dischargedContainers.size,
      dischargedContainers: [...dischargedContainers].sort(),
      added: addedContainers.size,
      addedRowIds,
      replacedContainers: [...replaced].sort(),
      unmatched: [],
    };
  }
}
