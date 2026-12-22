import { randomBytes } from "node:crypto";
import { Ban, CheckCircle2, PhoneCall, PhoneMissed, ThumbsUp } from "@/components/ico";
import { ActionForm, Submit } from "@/components/client";
import { Badge } from "@/components/ui";
import { OUTCOME_LABEL, type Outcome } from "@/lib/calls";
import type { CallRow } from "@/lib/calls-db";
import { fmtDate } from "@/lib/pure";
import { saveCall } from "./actions";

const TONE: Record<Outcome, string> = { interested: "green", no_answer: "amber", not_interested: "red", bought: "blue" };
const ICON: Record<Outcome, typeof ThumbsUp> = { interested: ThumbsUp, no_answer: PhoneMissed, not_interested: Ban, bought: CheckCircle2 };

/** Calls to one student: the latest results, a note and the four result buttons. */
export function CallCard({ slug, leadId, courseId, calls, tz, canEdit }: { slug: string; leadId: number; courseId: number | null; calls: CallRow[]; tz: string; canEdit: boolean }) {
  // A fresh key every time the page is drawn: a double click sends the same key twice and the second is ignored.
  const idem = randomBytes(16).toString("hex");
  const recent = [...calls].reverse().slice(0, 5);
  return (
    <section className="rounded-xl border border-line p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink"><PhoneCall className="h-4 w-4 text-brand" />Calls</h3>
      {recent.length === 0 ? <p className="mt-1 text-xs text-mute">No call yet</p> : (
        <ul className="mt-1.5 space-y-1.5">
          {recent.map((c) => (
            <li key={c.id} className="text-xs">
              <div className="flex flex-wrap items-center gap-1.5"><Badge tone={TONE[c.outcome]}>{OUTCOME_LABEL[c.outcome]}</Badge><span className="text-mute">{fmtDate(c.at, tz, true)}{c.userName ? ` · ${c.userName}` : ""}</span></div>
              {c.note && <p className="mt-0.5 break-words text-copy">{c.note}</p>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <ActionForm action={saveCall.bind(null, slug)} reset className="mt-2.5 space-y-2">
          <input type="hidden" name="lead_id" value={leadId} />
          <input type="hidden" name="course_id" value={courseId ?? ""} />
          <input type="hidden" name="idem" value={idem} />
          <label className="block"><span className="sr-only">Note</span><input name="note" maxLength={500} placeholder="Note (optional), e.g. call back tomorrow" className="input" /></label>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(OUTCOME_LABEL) as Outcome[]).map((o) => { const I = ICON[o]; return <Submit key={o} name="outcome" value={o} className="btn btn-sm justify-center"><I className="h-3.5 w-3.5" />{OUTCOME_LABEL[o]}</Submit>; })}
          </div>
          <p className="text-xs text-mute">Interested: no automatic message for 7 days. No answer: hidden for a day, the offer may still go; after 3 no answers it stops. Not interested or Bought: this course is not offered again.</p>
        </ActionForm>
      )}
    </section>
  );
}
