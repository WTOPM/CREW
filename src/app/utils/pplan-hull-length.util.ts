function positive(raw: string | null | undefined): number | null {
  const n = Number(String(raw ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * LOA and LBP are both ship lengths.
 * A length is usable when it is longer than breadth and draught, and not longer than LOA.
 */
export function pplanShipLengthUsable(
  lengthM: string,
  loaM: string,
  breadthM: string,
  draftM: string,
): boolean {
  const length = positive(lengthM);
  if (length == null) return false;
  const loa = positive(loaM);
  const breadth = positive(breadthM);
  const draft = positive(draftM);
  if (loa != null && length > loa) return false;
  if (breadth != null && length <= breadth) return false;
  if (draft != null && length <= draft) return false;
  return true;
}
