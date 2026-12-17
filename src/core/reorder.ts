/** Pure list helpers for the reorder, rotate and delete controls. */

/** Moves an item; out-of-range targets clamp to the ends. Returns a new array. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  if (from < 0 || from >= next.length) return next;
  const target = Math.min(next.length - 1, Math.max(0, to));
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

/** Degrees to add for one 90° clockwise turn, kept in 0…359. */
export function turnedRight(degrees: number): number {
  return (((degrees + 90) % 360) + 360) % 360;
}

/** How many whole rows a drag of `distance` pixels covers, given the row pitch. */
export function rowsDragged(distance: number, pitch: number): number {
  if (pitch <= 0) return 0;
  return Math.round(distance / pitch);
}
