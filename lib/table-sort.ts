// Server-side sorting of paged lists from `?sort=&dir=`. Pure (no DB imports) so it is unit-tested with node --test.

export type SortDir = "asc" | "desc";
/** A page's whitelist: sort key -> [SQL expression, direction used when the URL gives none]. Only these reach ORDER BY. */
export type SortCols = Record<string, readonly [sql: string, dir: SortDir]>;
export type Sort = { key: string; dir: SortDir; sql: string };

/** The list's sort from the URL, or null when `sort` is not one of the page's columns (the page keeps its default order). */
export function pickSort(cols: SortCols, sort?: string, dir?: string): Sort | null {
  if (!sort || !Object.prototype.hasOwnProperty.call(cols, sort)) return null;
  const [sql, d0] = cols[sort];
  const d: SortDir = dir === "asc" || dir === "desc" ? dir : d0;
  return { key: sort, dir: d, sql: `${sql} ${d.toUpperCase()}` };
}

/** One entry per table column: a link that sorts by it (flipping direction when it is already the sort), or null. */
export type SortLink = { href: string; on?: SortDir } | null;
export function sortLinks(keys: (string | null)[], cols: SortCols, cur: Sort | null, href: (sort: string, dir: SortDir) => string): SortLink[] {
  return keys.map((k) => {
    if (!k || !Object.prototype.hasOwnProperty.call(cols, k)) return null;
    const on = cur?.key === k ? cur.dir : undefined;
    return { href: href(k, on ? (on === "asc" ? "desc" : "asc") : cols[k][1]), on };
  });
}
