// Fair sharing of the job runner between businesses. Pure (no database), so it is unit-tested.

/** Which businesses get this round: in id order starting after `last`, wrapping around, at most `take` of them. */
export function rotate(ids: number[], last: number, take: number) {
  const sorted = [...new Set(ids)].sort((a, b) => a - b), i = sorted.findIndex((x) => x > last);
  return (i < 0 ? sorted : [...sorted.slice(i), ...sorted.slice(0, i)]).slice(0, take);
}
/** Interleaves each business's ranked jobs (the 1st of every business, then the 2nd...) and caps the total. */
export function interleave<T>(lanes: T[][], max: number) {
  const out: T[] = [];
  for (let r = 0; out.length < max && lanes.some((l) => r < l.length); r++) for (const l of lanes) if (r < l.length && out.length < max) out.push(l[r]);
  return out;
}
