import { redirect } from "next/navigation";
import { one, q } from "@/lib/db";
import { guessCategory } from "@/lib/insights";
import { courseKind } from "@/lib/pure";
import { ActionForm, Submit } from "@/components/client";

export const metadata = { title: "Choose your exam", robots: { index: false } };

/** Hosted page behind {{exam_link}}: the student picks their course; only that button press saves it, so link scanners change nothing. */
export default async function PickExam({ params }: { params: Promise<{ track: string }> }) {
  const { track } = await params;
  const m = await one("SELECT m.workspace_id, m.lead_id, w.name FROM messages m JOIN workspaces w ON w.id = m.workspace_id WHERE m.track=? AND m.workspace_id IS NOT NULL AND m.lead_id IS NOT NULL", [track]);
  const courses = m ? await q("SELECT id, name, description FROM courses WHERE workspace_id=? AND active=1 ORDER BY name LIMIT 300", [m.workspace_id]) : [];
  const groups = new Map<string, { id: number; name: string }[]>();
  for (const c of courses) {
    if (courseKind(String(c.name)) !== "course") continue;
    const cat = String(c.description ?? "").match(/^Category:\s*(.+)$/m)?.[1]?.trim() || guessCategory(String(c.name)) || "Other";
    groups.set(cat, [...(groups.get(cat) ?? []), { id: c.id, name: String(c.name) }]);
  }
  async function choose(_p: unknown, fd: FormData) {
    "use server";
    const row = await one("SELECT workspace_id, lead_id FROM messages WHERE track=? AND workspace_id IS NOT NULL AND lead_id IS NOT NULL", [track]);
    const course = row && (await one("SELECT id, name, purchase_url FROM courses WHERE id=? AND workspace_id=? AND active=1", [Number(fd.get("course")), row.workspace_id]));
    if (!row || !course) return { error: "This link is no longer valid." };
    const { run } = await import("@/lib/db");
    await run("UPDATE leads SET course_id=?, tags=IF(FIND_IN_SET('exam-chosen', COALESCE(tags,'')), tags, CONCAT_WS(',', NULLIF(tags,''), 'exam-chosen')) WHERE id=? AND workspace_id=?", [course.id, row.lead_id, row.workspace_id]);
    await run("INSERT INTO lead_activities (workspace_id, lead_id, type, detail) VALUES (?,?,?,?)", [row.workspace_id, row.lead_id, "exam_chosen", String(course.name).slice(0, 480)]);
    if (/^https?:\/\//.test(String(course.purchase_url ?? ""))) redirect(String(course.purchase_url));
    return { ok: `Thank you. We will send you updates for ${course.name}.` };
  }
  return (
    <div className="min-h-screen bg-[#f5f6fb] px-4 py-8">
      <div className="mx-auto w-full max-w-[560px] rounded-2xl border border-line bg-white p-5 shadow-sm">
        <h1 className="text-center text-[20px] font-bold text-ink">{m ? "Which exam are you preparing for?" : "Link not valid"}</h1>
        <p className="mb-4 mt-1 text-center text-[13px] text-mute">{m ? `Pick one and ${m.name} will show you the right batch.` : "This link is not valid any more."}</p>
        {[...groups].map(([cat, list]) => (
          <section key={cat} className="mb-4">
            <h2 className="mb-1.5 text-[12px] font-semibold text-mute">{cat}</h2>
            <div className="space-y-1.5">
              {list.map((c) => (
                <ActionForm key={c.id} action={choose}>
                  <input type="hidden" name="course" value={c.id} />
                  <Submit className="btn w-full justify-start text-left">{c.name}</Submit>
                </ActionForm>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
