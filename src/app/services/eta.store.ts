import { Injectable, inject } from '@angular/core';
import {
  applyEtaGpsByWaypointName,
  cloneEtaPlan,
  createDefaultEtaPlan,
  createEtaLeg,
  createEtaWaypointGpsEntry,
  etaWaypointGpsKey,
  findEtaWaypointByName,
  hydrateEtaPlanWaypointGps,
  normalizeEtaLibrary,
  pickEtaGpsForRenamedWaypoint,
  removeEtaWaypoint,
  reorderEtaWaypoints,
  resolveEtaWaypointGps,
  upsertEtaWaypoint,
  type EtaGpsCoords,
  type EtaImportedRoute,
  type EtaLeg,
  type EtaLibrarySettings,
  type EtaPlan,
  type EtaWaypointGpsEntry,
} from '../models/eta.models';
import {
  canBindRouteCsvIndex,
  computeBoundLegDistancesNm,
  etaRouteCsvPointCoords,
  type EtaRouteCsvPoint,
} from '../utils/eta-route-csv.util';
import { AppStateStore } from './app-state.store';

@Injectable({ providedIn: 'root' })
export class EtaStore {
  private readonly state = inject(AppStateStore);
  private readonly data = this.state.data;

  private touchDraft(draft: EtaPlan): EtaPlan {
    return { ...draft, updatedAt: new Date().toISOString() };
  }

  /**
   * Update etaLibrary in memory immediately. Disk write only on 'saved' (SAVE)
   * or an explicit flushPersist (Save / Done / Quit).
   */
  private updateLibrary(
    mutator: (lib: EtaLibrarySettings) => EtaLibrarySettings,
    notify: 'silent' | 'saved' | 'memory' = 'memory',
  ): void {
    this.data.update((d) => ({
      ...d,
      etaLibrary: mutator(d.etaLibrary),
    }));
    if (notify === 'saved') {
      void this.state.persist('saved');
      return;
    }
    void this.state.persist('memory');
  }

  /** Flush pending ETA (+ rest of AppData) to disk. */
  flushPersist(notify: 'silent' | 'saved' = 'silent'): void {
    void this.state.flushPersist(notify);
  }

  updateDraft(partial: Partial<EtaPlan>, notify: 'silent' | 'saved' = 'silent'): void {
    this.updateLibrary(
      (lib) => ({
        ...lib,
        draft: this.touchDraft({ ...lib.draft, ...partial }),
      }),
      notify,
    );
  }

  setDraftField<K extends keyof EtaPlan>(field: K, value: EtaPlan[K]): void {
    this.updateDraft({ [field]: value } as Partial<EtaPlan>);
  }

  addLeg(): void {
    this.updateLibrary((lib) => ({
      ...lib,
      draft: this.touchDraft({
        ...lib.draft,
        legs: [...lib.draft.legs, createEtaLeg()],
      }),
    }));
  }

  setShipUtcOffsetHours(hours: number): void {
    this.updateLibrary((lib) => ({
      ...lib,
      shipUtcOffsetHours: hours,
    }));
  }

  removeLeg(legId: string): void {
    this.updateLibrary((lib) => {
      const legs = lib.draft.legs.filter((l) => l.id !== legId);
      return {
        ...lib,
        draft: this.touchDraft({
          ...lib.draft,
          legs: legs.length ? legs : [createEtaLeg()],
        }),
      };
    });
  }

  updateLeg(
    legId: string,
    partial: Partial<
      Pick<
        EtaLeg,
        'distanceNm' | 'speedKnots' | 'toLabel' | 'etaUtcOffsetHours' | 'toGps'
      >
    >,
  ): void {
    this.updateLibrary((lib) => ({
      ...lib,
      draft: this.touchDraft({
        ...lib.draft,
        legs: lib.draft.legs.map((leg) => (leg.id === legId ? { ...leg, ...partial } : leg)),
      }),
    }));
  }

  /** Rename intermediate waypoint (coords come from CSV binding / pin editor). */
  setLegToLabel(legId: string, value: string): void {
    this.updateLibrary((lib) => ({
      ...lib,
      draft: this.touchDraft({
        ...lib.draft,
        legs: lib.draft.legs.map((leg) =>
          leg.id !== legId ? leg : { ...leg, toLabel: value },
        ),
      }),
    }));
  }

  /** Set departure port. */
  setFromPort(value: string, extra?: Partial<Pick<EtaPlan, 'departureUtcOffsetHours'>>): void {
    this.updateLibrary((lib) => ({
      ...lib,
      draft: this.touchDraft({
        ...lib.draft,
        fromPort: value,
        ...extra,
      }),
    }));
  }

  /** Set arrival port. */
  setToPort(value: string, extra?: Partial<Pick<EtaPlan, 'arrivalUtcOffsetHours'>>): void {
    this.updateLibrary((lib) => ({
      ...lib,
      draft: this.touchDraft({
        ...lib.draft,
        toPort: value,
        ...extra,
      }),
    }));
  }

  /**
   * Save GPS under a waypoint/port name and sync every matching label in draft + all saved plans.
   * Persists immediately (Done from GPS panel) — not on every keystroke.
   */
  setWaypointGps(name: string, coords: EtaGpsCoords | null): void {
    const key = etaWaypointGpsKey(name);
    if (!key) return;
    this.updateLibrary((lib) => {
      let waypoints = [...(lib.waypoints ?? [])];
      if (coords) {
        waypoints = upsertEtaWaypoint(waypoints, name, coords);
      } else {
        const existing = findEtaWaypointByName(waypoints, name);
        if (existing) {
          waypoints = removeEtaWaypoint(waypoints, existing.id).waypoints;
        }
      }
      return {
        ...lib,
        waypoints,
        draft: this.touchDraft(applyEtaGpsByWaypointName(lib.draft, name, coords)),
        plans: lib.plans.map((plan) => applyEtaGpsByWaypointName(plan, name, coords)),
      };
    });
    void this.state.persist('memory');
  }

  /** Create or update a catalog entry (modal editor). Syncs matching route labels. */
  saveWaypointEntry(
    input: { id?: string; name: string; lat: number; lon: number },
  ): { ok: true } | { ok: false; error: string } {
    const entry = createEtaWaypointGpsEntry(input);
    if (!entry) return { ok: false, error: 'Enter a name and valid coordinates' };

    const lib = this.data().etaLibrary;
    const waypoints = lib.waypoints ?? [];
    const nameKey = etaWaypointGpsKey(entry.name);
    const nameClash = waypoints.find(
      (w) => etaWaypointGpsKey(w.name) === nameKey && w.id !== input.id,
    );
    if (nameClash) return { ok: false, error: `Name "${entry.name}" already exists` };

    const coordClash = waypoints.find(
      (w) =>
        w.id !== input.id &&
        w.lat.toFixed(6) === entry.lat.toFixed(6) &&
        w.lon.toFixed(6) === entry.lon.toFixed(6),
    );
    if (coordClash) {
      return { ok: false, error: `Coordinates already used by "${coordClash.name}"` };
    }

    this.updateLibrary((current) => {
      let nextList = [...(current.waypoints ?? [])];
      const idx = input.id ? nextList.findIndex((w) => w.id === input.id) : -1;
      const prevName = idx >= 0 ? nextList[idx]!.name : null;
      if (idx >= 0) {
        nextList[idx] = { ...entry, id: nextList[idx]!.id };
      } else {
        nextList = upsertEtaWaypoint(nextList, entry.name, {
          lat: entry.lat,
          lon: entry.lon,
        });
      }
      const coords = { lat: entry.lat, lon: entry.lon };
      let draft = current.draft;
      let plans = current.plans;
      if (prevName && etaWaypointGpsKey(prevName) !== nameKey) {
        draft = applyEtaGpsByWaypointName(draft, prevName, null);
        plans = plans.map((p) => applyEtaGpsByWaypointName(p, prevName, null));
      }
      draft = applyEtaGpsByWaypointName(draft, entry.name, coords);
      plans = plans.map((p) => applyEtaGpsByWaypointName(p, entry.name, coords));
      return {
        ...current,
        waypoints: nextList,
        draft: this.touchDraft(draft),
        plans,
      };
    });
    void this.state.persist('memory');
    return { ok: true };
  }

  deleteWaypointEntry(id: string): void {
    this.updateLibrary((lib) => {
      const { waypoints, removed } = removeEtaWaypoint(lib.waypoints ?? [], id);
      if (!removed) return lib;
      return {
        ...lib,
        waypoints,
        draft: this.touchDraft(applyEtaGpsByWaypointName(lib.draft, removed.name, null)),
        plans: lib.plans.map((plan) => applyEtaGpsByWaypointName(plan, removed.name, null)),
      };
    });
  }

  reorderWaypoints(fromIndex: number, toIndex: number): void {
    this.updateLibrary((lib) => ({
      ...lib,
      waypoints: reorderEtaWaypoints(lib.waypoints ?? [], fromIndex, toIndex),
    }));
  }

  lookupWaypointGps(name: string): EtaGpsCoords | null {
    return resolveEtaWaypointGps(this.data().etaLibrary, name);
  }

  newDraft(): void {
    this.updateLibrary(
      (lib) => ({
        ...lib,
        draft: createDefaultEtaPlan(),
        activePlanId: null,
      }),
      'saved',
    );
  }

  /** Saves current draft as a new library entry, or overwrites an existing plan when overwritePlanId is set. */
  saveAs(name: string, options?: { overwritePlanId?: string }): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.updateLibrary((lib) => {
      const now = new Date().toISOString();
      const existing = options?.overwritePlanId
        ? lib.plans.find((p) => p.id === options.overwritePlanId)
        : undefined;

      if (existing) {
        const saved: EtaPlan = {
          ...cloneEtaPlan(lib.draft),
          id: existing.id,
          name: trimmed,
          createdAt: existing.createdAt,
          updatedAt: now,
        };
        return {
          ...lib,
          plans: lib.plans.map((p) => (p.id === existing.id ? saved : p)),
          activePlanId: lib.activePlanId === existing.id ? null : lib.activePlanId,
        };
      }

      const saved: EtaPlan = {
        ...cloneEtaPlan(lib.draft),
        id: crypto.randomUUID(),
        name: trimmed,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...lib,
        plans: [...lib.plans, saved],
        activePlanId: null,
      };
    }, 'saved');
  }

  findPlanByName(name: string): EtaPlan | undefined {
    const key = name.trim().toLowerCase();
    if (!key) return undefined;
    return normalizeEtaLibrary(this.data().etaLibrary).plans.find(
      (p) => p.name.trim().toLowerCase() === key,
    );
  }

  /** Loads a saved plan into the editor (new draft id — edits won't overwrite the saved copy). */
  loadPlan(planId: string): void {
    this.updateLibrary((lib) => {
      const plan = lib.plans.find((p) => p.id === planId);
      if (!plan) return lib;
      const draft = hydrateEtaPlanWaypointGps(cloneEtaPlan(plan), lib);
      draft.id = crypto.randomUUID();
      draft.name = '';
      return {
        ...lib,
        draft: this.touchDraft(draft),
        activePlanId: null,
      };
    });
  }

  deletePlan(planId: string): void {
    this.updateLibrary(
      (lib) => ({
        ...lib,
        plans: lib.plans.filter((p) => p.id !== planId),
        activePlanId: lib.activePlanId === planId ? null : lib.activePlanId,
      }),
      'saved',
    );
  }

  /** Replace imported ECDIS route CSV (keeps empty bindings). */
  setImportedRoute(route: Omit<EtaImportedRoute, 'bindings'> & { bindings?: EtaImportedRoute['bindings'] }): void {
    this.updateLibrary((lib) => ({
      ...lib,
      importedRoute: {
        sourceName: route.sourceName,
        importedAt: route.importedAt,
        points: route.points.map((p) => ({ ...p })),
        bindings: route.bindings ? route.bindings.map((b) => ({ ...b })) : [],
      },
    }));
  }

  clearImportedRoute(): void {
    this.updateLibrary((lib) => ({ ...lib, importedRoute: null }));
  }

  setRouteCsvBinding(legId: string, csvIndex: number): { ok: true } | { ok: false; reason: string } {
    const lib = this.data().etaLibrary;
    const route = lib.importedRoute;
    if (!route) return { ok: false, reason: 'No route CSV imported' };
    const legIds = lib.draft.legs.map((l) => l.id);
    const check = canBindRouteCsvIndex(legIds, route.bindings, legId, csvIndex);
    if (!check.ok) return check;

    this.updateLibrary((current) => {
      const cur = current.importedRoute;
      if (!cur) return current;
      const rest = cur.bindings.filter((b) => b.legId !== legId);
      return {
        ...current,
        importedRoute: {
          ...cur,
          bindings: [...rest, { legId, csvIndex }].sort(
            (a, b) => legIds.indexOf(a.legId) - legIds.indexOf(b.legId),
          ),
        },
      };
    });
    return { ok: true };
  }

  clearRouteCsvBinding(legId: string): void {
    this.updateLibrary((lib) => {
      const route = lib.importedRoute;
      if (!route) return lib;
      const lastId = lib.draft.legs[lib.draft.legs.length - 1]?.id;
      const legs = lib.draft.legs.map((leg) =>
        leg.id === legId && leg.id !== lastId ? { ...leg, toGps: null } : leg,
      );
      return {
        ...lib,
        importedRoute: {
          ...route,
          bindings: route.bindings.filter((b) => b.legId !== legId),
        },
        draft: this.touchDraft({
          ...lib.draft,
          legs,
          // Arrival TO lives on draft.toGps
          toGps: legId === lastId ? null : lib.draft.toGps,
        }),
      };
    });
  }

  /**
   * Apply bound CSV distances (and optional GPS updates) onto the draft.
   * `gpsUpdates`: legId → coords to set (caller resolves confirmations).
   */
  applyRouteCsvBindings(gpsUpdates: ReadonlyMap<string, EtaGpsCoords | null>): {
    distancesApplied: number;
  } {
    const lib = this.data().etaLibrary;
    const route = lib.importedRoute;
    if (!route?.bindings.length) return { distancesApplied: 0 };

    const points = route.points as EtaRouteCsvPoint[];
    const legIds = lib.draft.legs.map((l) => l.id);
    const distances = computeBoundLegDistancesNm(legIds, route.bindings, points);
    const distByLeg = new Map(distances.map((d) => [d.legId, d.distanceNm]));

    this.updateLibrary((current) => {
      const draft = current.draft;
      const lastId = draft.legs[draft.legs.length - 1]?.id;
      let nextToGps = draft.toGps;
      const nextLegs = draft.legs.map((leg) => {
        let next = leg;
        const nm = distByLeg.get(leg.id);
        if (nm != null) next = { ...next, distanceNm: nm };

        if (gpsUpdates.has(leg.id)) {
          const coords = gpsUpdates.get(leg.id) ?? null;
          if (leg.id === lastId) {
            nextToGps = coords;
          } else {
            next = { ...next, toGps: coords };
          }
        }
        return next;
      });

      return {
        ...current,
        draft: this.touchDraft({
          ...draft,
          legs: nextLegs,
          toGps: nextToGps,
        }),
      };
    });

    return { distancesApplied: distances.length };
  }

  /** Lookup CSV point for a bound leg (for GPS prompts). */
  importedRoutePointForLeg(legId: string): EtaRouteCsvPoint | null {
    const route = this.data().etaLibrary.importedRoute;
    if (!route) return null;
    const binding = route.bindings.find((b) => b.legId === legId);
    if (!binding) return null;
    return (route.points.find((p) => p.index === binding.csvIndex) as EtaRouteCsvPoint | undefined) ?? null;
  }

  importedRouteCoordsForLeg(legId: string): EtaGpsCoords | null {
    const point = this.importedRoutePointForLeg(legId);
    return point ? etaRouteCsvPointCoords(point) : null;
  }
}
