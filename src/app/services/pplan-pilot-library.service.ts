import { Injectable, computed, signal } from '@angular/core';
import type { PplanPilotCatalog, PplanPilotPort } from '../models/pplan-pilot-library.models';
import type { PplanRouteFeatureCatalog } from '../models/pplan-route-features.models';
import { parsePilotCatalog } from '../utils/pplan-pilot-library.util';
import { parsePplanRouteFeatureCatalog } from '../utils/pplan-route-features.util';

const CATALOG_URLS = ['/pilot-library/port-picks.json', './pilot-library/port-picks.json'];
const ROUTE_URLS = ['/pilot-library/route-features.json', './pilot-library/route-features.json'];

@Injectable({ providedIn: 'root' })
export class PplanPilotLibraryService {
  private readonly catalog = signal<PplanPilotCatalog | null>(null);
  private readonly routeCatalogState = signal<PplanRouteFeatureCatalog | null>(null);
  private readonly loadError = signal('');
  private loading: Promise<void> | null = null;

  readonly ready = computed(() => !!this.catalog());
  readonly error = this.loadError.asReadonly();
  readonly ports = computed(() => this.catalog()?.ports ?? []);
  readonly routeCatalog = this.routeCatalogState.asReadonly();

  ensureLoaded(): Promise<void> {
    if (this.catalog()) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = this.load().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  portById(id: string): PplanPilotPort | null {
    if (!id) return null;
    return this.ports().find((p) => p.id === id) ?? null;
  }

  private async load(): Promise<void> {
    await Promise.all([this.loadPorts(), this.loadRouteFeatures()]);
  }

  private async loadPorts(): Promise<void> {
    let lastError = 'Pilot library not found';
    for (const url of CATALOG_URLS) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) {
          lastError = `Pilot library HTTP ${res.status}`;
          continue;
        }
        const parsed = parsePilotCatalog(await res.json());
        if (!parsed?.ports.length) {
          lastError = 'Pilot library is empty';
          continue;
        }
        this.catalog.set(parsed);
        this.loadError.set('');
        return;
      } catch (e) {
        lastError = e instanceof Error ? e.message : 'Pilot library load failed';
      }
    }
    this.loadError.set(lastError);
  }

  private async loadRouteFeatures(): Promise<void> {
    for (const url of ROUTE_URLS) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const parsed = parsePplanRouteFeatureCatalog(await res.json());
        if (!parsed?.reporting.length && !parsed?.bridges.length) continue;
        this.routeCatalogState.set(parsed);
        return;
      } catch {
        /* try the next shipped path */
      }
    }
  }
}
