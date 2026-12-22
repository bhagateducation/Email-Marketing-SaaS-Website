import { TriangleAlert } from "@/components/ico";
import { q, type Row } from "@/lib/db";
import { APPX_EVENTS, normalize, parseBody, rejectFix, type AppxEvent } from "@/lib/appx-map";
import { fmtDate } from "@/lib/pure";
import { Card, Table } from "@/components/ui";

/** Refused webhook calls with the reason and the fix. Separate from the event log, where newer events soon push them out. Shows nothing when there are none. */
export async function RejectedEvents({ ws, source }: { ws: Row; source: "appx" | "webhook" | "razorpay" }) {
  const rows = await q("SELECT id, event, note, payload, created_at FROM inbound_events WHERE workspace_id=? AND source=? AND status='rejected' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY) ORDER BY id DESC LIMIT 50", [ws.id, source]);
  if (!rows.length) return null;
  return (
    <Card title="Rejected events" icon={<TriangleAlert />} sub="Last 7 days, latest 50. These were not saved in the panel." pad={false} className="mb-3">
      <Table head={["Received", "Event", "Student", "Course or test", "Why it was rejected", "How to fix"]}>
        {rows.map((e) => {
          const d = normalize(parseBody(String(e.payload ?? "")));
          return (
            <tr key={e.id}>
              <td className="whitespace-nowrap">{fmtDate(e.created_at, ws.timezone, true)}</td>
              <td className="whitespace-nowrap">{APPX_EVENTS[e.event as AppxEvent]?.label ?? e.event}</td>
              <td>{[d.name, d.phone, d.email].filter(Boolean).join(" · ") || "—"}</td>
              <td>{d.course || d.test || "—"}</td>
              <td className="text-red-700">{e.note}</td>
              <td className="min-w-[220px]">{rejectFix(String(e.note ?? ""))}</td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}
