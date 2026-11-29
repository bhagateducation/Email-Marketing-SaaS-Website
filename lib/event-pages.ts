import { q, type Row } from "./db";

/** Read the entire ordered event range without silently dropping high-volume days. */
export async function eventPages(sql: string, params: unknown[]): Promise<Row[]> {
  const rows: Row[] = [];
  let cursor = 0;
  for (;;) {
    const page = await q(`${sql} AND id > ? ORDER BY id LIMIT 5000`, [...params, cursor]);
    rows.push(...page);
    if (page.length < 5000) return rows;
    cursor = Number(page[page.length - 1].id);
  }
}
