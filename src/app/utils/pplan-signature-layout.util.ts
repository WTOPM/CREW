import type { AppData } from '../models/crew.models';
import {
  createDefaultPplanApprovalSignatureLayout,
  normalizePplanApprovalSignatureLayout,
  PPLAN_APPROVAL_SIGNATURE_KEYS,
  type PplanApprovalSignatureKey,
  type PplanApprovalSignatureLayout,
  type PplanLibrarySettings,
  type PplanVoyageDraft,
} from '../models/pplan.models';
import { pplanApprovalCrewList, resolvePplanApprovalCrew } from './pplan-approval-crew.util';

export type PplanSignatureDoc = 'plan' | 'ukc';

/** One person's line layouts. Prepared by and 2nd Officer stay separate. */
export type PplanCrewLineLayouts = Partial<Record<PplanApprovalSignatureKey, PplanApprovalSignatureLayout>>;

export interface PplanCrewSignatureLayouts {
  plan: PplanCrewLineLayouts;
  ukc: PplanCrewLineLayouts;
}

export type PplanSignatureLayoutsByCrewId = Record<string, PplanCrewSignatureLayouts>;

function isLayout(raw: unknown): raw is Partial<PplanApprovalSignatureLayout> {
  return !!raw && typeof raw === 'object' && 'heightMm' in raw;
}

function normalizeLineLayouts(raw: unknown): PplanCrewLineLayouts {
  if (!raw || typeof raw !== 'object') return {};
  if (isLayout(raw)) {
    const layout = normalizePplanApprovalSignatureLayout(raw);
    const lines: PplanCrewLineLayouts = {};
    for (const key of PPLAN_APPROVAL_SIGNATURE_KEYS) lines[key] = { ...layout };
    return lines;
  }
  const src = raw as Record<string, unknown>;
  const lines: PplanCrewLineLayouts = {};
  for (const key of PPLAN_APPROVAL_SIGNATURE_KEYS) {
    if (src[key]) lines[key] = normalizePplanApprovalSignatureLayout(src[key]);
  }
  return lines;
}

function normalizeCrewLayouts(raw: unknown): PplanCrewSignatureLayouts | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PplanCrewSignatureLayouts> & Partial<PplanApprovalSignatureLayout>;
  if (isLayout(raw) && !('plan' in r) && !('ukc' in r)) {
    const lines = normalizeLineLayouts(raw);
    return { plan: lines, ukc: { ...lines } };
  }
  return {
    plan: normalizeLineLayouts(r.plan),
    ukc: normalizeLineLayouts(r.ukc ?? r.plan),
  };
}

export function normalizePplanSignatureLayoutsByCrewId(raw: unknown): PplanSignatureLayoutsByCrewId {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: PplanSignatureLayoutsByCrewId = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const crewId = id.trim();
    const layouts = normalizeCrewLayouts(value);
    if (!crewId || !layouts) continue;
    out[crewId] = layouts;
  }
  return out;
}

/** Saved placement for this person on this document line. Untuned lines keep the default. */
export function pplanSignatureLayoutForCrew(
  byCrew: PplanSignatureLayoutsByCrewId | undefined,
  crewId: string,
  doc: PplanSignatureDoc,
  key: PplanApprovalSignatureKey,
): PplanApprovalSignatureLayout {
  const saved = crewId.trim() ? byCrew?.[crewId.trim()]?.[doc]?.[key] : undefined;
  return saved
    ? normalizePplanApprovalSignatureLayout(saved)
    : createDefaultPplanApprovalSignatureLayout();
}

export function writePplanCrewSignatureLayout(
  byCrew: PplanSignatureLayoutsByCrewId,
  crewId: string,
  doc: PplanSignatureDoc,
  key: PplanApprovalSignatureKey,
  layout: PplanApprovalSignatureLayout,
): PplanSignatureLayoutsByCrewId {
  const id = crewId.trim();
  if (!id) return byCrew;
  const prev = byCrew[id] ?? { plan: {}, ukc: {} };
  return {
    ...byCrew,
    [id]: {
      plan: { ...prev.plan },
      ukc: { ...prev.ukc },
      [doc]: {
        ...prev[doc],
        [key]: normalizePplanApprovalSignatureLayout(layout),
      },
    },
  };
}

export function clearPplanCrewSignatureLayout(
  byCrew: PplanSignatureLayoutsByCrewId,
  crewId: string,
  doc: PplanSignatureDoc,
  key: PplanApprovalSignatureKey,
): PplanSignatureLayoutsByCrewId {
  const id = crewId.trim();
  const prev = byCrew[id];
  if (!id || !prev) return byCrew;
  const lines = { ...prev[doc] };
  delete lines[key];
  const next = {
    plan: doc === 'plan' ? lines : { ...prev.plan },
    ukc: doc === 'ukc' ? lines : { ...prev.ukc },
  };
  const out = { ...byCrew };
  if (!Object.keys(next.plan).length && !Object.keys(next.ukc).length) delete out[id];
  else out[id] = next;
  return out;
}

function sameLayout(a: PplanApprovalSignatureLayout, b: PplanApprovalSignatureLayout): boolean {
  return a.heightMm === b.heightMm && a.offsetXMm === b.offsetXMm && a.offsetYMm === b.offsetYMm;
}

function draftLayouts(draft: PplanVoyageDraft, doc: PplanSignatureDoc) {
  return doc === 'ukc'
    ? (draft.ukcApprovalSignatureLayouts ?? draft.approvalSignatureLayouts)
    : draft.approvalSignatureLayouts;
}

/**
 * First load after the line layouts lived on the voyage: copy each tuned line
 * onto the person who signed that line.
 */
export function seedPplanSignatureLayoutsFromDraft(
  lib: PplanLibrarySettings,
  data: AppData,
): PplanLibrarySettings {
  const crew = pplanApprovalCrewList(data);
  let byCrew: PplanSignatureLayoutsByCrewId = {};
  const defaults = createDefaultPplanApprovalSignatureLayout();
  for (const key of PPLAN_APPROVAL_SIGNATURE_KEYS) {
    const member = resolvePplanApprovalCrew(crew, key, lib.draft.approvalCrewIds);
    if (!member) continue;
    for (const doc of ['plan', 'ukc'] as const) {
      const layout = normalizePplanApprovalSignatureLayout(draftLayouts(lib.draft, doc)?.[key]);
      if (sameLayout(layout, defaults)) continue;
      byCrew = writePplanCrewSignatureLayout(byCrew, member.id, doc, key, layout);
    }
  }
  return { ...lib, signatureLayoutsByCrewId: byCrew };
}
