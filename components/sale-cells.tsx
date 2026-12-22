import { CornerUpRight, MousePointerClick, Target } from "@/components/ico";
import { fmtDate } from "@/lib/pure";
import { gap } from "@/lib/fmt";
import { matchLabel, saleSource, type SaleEmail } from "@/lib/sales-report";

/** Was it the course the email was about? "Direct" = the student clicked no email in the 7 days before paying. */
export function SaleType({ sale }: { sale: SaleEmail }) {
  if (!sale.relation) return <span className="chip tone-gray">Direct</span>;
  const [tone, Icon] = ({ same: ["tone-green", Target], other: ["tone-amber", CornerUpRight], unknown: ["tone-blue", MousePointerClick] } as const)[sale.relation];
  return <span className={`chip whitespace-nowrap ${tone}`}><Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />{matchLabel[sale.relation]}</span>;
}

/** The email the student clicked last before paying: its name, when it went out, and how soon they bought. `subject` only for people who may see students: it can hold their name. */
export function SaleEmailCell({ sale, tz, subject }: { sale: SaleEmail; tz: string; subject: boolean }) {
  if (!sale.relation || !sale.clicked) return <span className="text-mute">No email clicked before this sale</span>;
  return (
    <div className="min-w-[200px] max-w-[320px]">
      <div className="break-words font-semibold text-ink">{saleSource(sale)}</div>
      <div className="text-[12px] text-mute">{sale.sent && <>{fmtDate(sale.sent, tz, true)}, </>}bought <b className="text-ink">{gap(sale.clicked, sale.purchased)}</b> after the click</div>
      {subject && sale.subject && <div className="break-words text-[12px] text-mute">Subject: {sale.subject}</div>}
    </div>
  );
}
