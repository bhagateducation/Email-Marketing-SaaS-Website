"use server";
import { revalidatePath } from "next/cache";
import { one, run } from "@/lib/db";
import { act, adminCtx, audit, Fail, s, wsAction, type Result } from "@/lib/auth";
import { UNLIMITED } from "@/lib/billing";
import { fmtMb, setStorageOverride, storageAll } from "@/lib/storage";

/** Client: delete one uploaded file of their own to free space. */
export const deleteFile = act(async (slug: string, _p: Result, fd: FormData) => {
  const ctx = await wsAction(slug, "settings.manage", "storage.delete_file", { allowReadonly: true });
  const hash = s(fd, "hash");
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Fail("File not found.");
  const r = await run("DELETE FROM assets WHERE hash=? AND workspace_id=?", [hash, ctx.ws.id]);
  if (!r.affectedRows) throw new Fail("File not found.");
  await audit({ actor: ctx.user.id, ws: ctx.ws.id, action: "storage.file_deleted", target: hash });
  await storageAll(true);
  revalidatePath(`/${slug}/storage`);
  return { ok: "File deleted. Emails or pages that used it now show no image." };
});

/** Owner: set a client's storage. mode = plan (follow the plan) | unlimited | custom (size in GB). */
export const setClientStorage = act(async (wsId: number, _p: Result, fd: FormData) => {
  const { user } = await adminCtx("clients.manage");
  const reason = s(fd, "reason").slice(0, 250);
  if (reason.length < 5) throw new Fail("Enter a reason (at least 5 characters). It is stored in the audit log.");
  if (!(await one("SELECT id FROM workspaces WHERE id=?", [wsId]))) throw new Fail("Client not found.");
  const mode = s(fd, "mode");
  let mb: number | null = null;
  if (mode === "unlimited") mb = UNLIMITED;
  else if (mode === "custom") {
    const gb = Number(s(fd, "gb"));
    if (!Number.isFinite(gb) || gb < 0.1 || gb > 10000) throw new Fail("Enter a size between 0.1 and 10,000 GB.");
    mb = Math.round(gb * 1024);
  } else if (mode !== "plan") throw new Fail("Choose how much storage to give.");
  await setStorageOverride(wsId, mb);
  await audit({ actor: user.id, type: "platform", ws: wsId, action: "storage.limit_set", reason, meta: { mb } });
  revalidatePath("/admin/storage");
  revalidatePath(`/admin/clients/${wsId}`);
  return { ok: mb == null ? "Storage now follows the client's plan." : `Storage set to ${fmtMb(mb)}.` };
});
