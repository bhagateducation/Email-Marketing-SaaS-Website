"use server";

import { wsAction } from "@/lib/auth";
import { q } from "@/lib/db";
import { searchSql } from "@/lib/search";
import { whatsAppPhone, type Contact } from "@/lib/whatsapp";

export async function findRecipients(slug: string, query: string): Promise<Contact[]> {
  const ctx = await wsAction(slug, "campaigns.manage", "whatsapp.lookup");
  if (!ctx.can("leads.view") || !ctx.can("campaigns.send") || ctx.support || typeof query !== "string" || query.trim().length < 3) return [];
  const filter = searchSql(query);
  if (!filter) return [];
  const rows = await q<Contact>(
    `SELECT l.name, l.phone, COALESCE(c.name, '') course FROM leads l
     LEFT JOIN courses c ON c.id=l.course_id AND c.workspace_id=l.workspace_id
     WHERE l.workspace_id=? AND l.unsubscribed_at IS NULL AND l.phone IS NOT NULL AND l.phone<>'' AND (${filter.sql})
     ORDER BY l.id DESC LIMIT 20`, [ctx.ws.id, ...filter.params]);
  return rows.filter((r) => whatsAppPhone(r.phone));
}
