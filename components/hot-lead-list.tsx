"use client";
import Link from "@/components/panel-link";
import { MessageCircle, Phone } from "@/components/ico";
import { Badge, ScoreBadge } from "@/components/ui";
import { LinkSpinner } from "@/components/client";

type Candidate = {
  id: number; href: string; name: string; phone: string | null; whatsapp: string;
  course: string; score: number; activity: string; lastCall: string;
  outcome?: { label: string; tone: string };
};

export function Contact({ phone, whatsapp, big }: { phone: string | null; whatsapp: string; big?: boolean }) {
  if (!phone) return <span className="text-xs text-mute">No phone number</span>;
  const button = big ? "btn flex-1" : "btn btn-sm max-sm:flex-1";
  return (
    <span className={`flex min-w-0 flex-wrap gap-1.5 ${big ? "w-full" : "max-sm:w-full"}`}>
      <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={big ? "btn-primary min-w-0 flex-1 whitespace-normal break-all" : button} title={`Call ${phone}`}>
        <Phone className="size-3.5 shrink-0" aria-hidden />{big ? `Call ${phone}` : "Call"}
      </a>
      <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className={button}>
        <MessageCircle className="size-3.5 shrink-0" aria-hidden />WhatsApp
      </a>
    </span>
  );
}

export function HotLeadList({ rows, picked }: { rows: Candidate[]; picked: number }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-l-2 px-3 py-2.5 ${r.id === picked ? "border-l-brand bg-brand/5" : "border-l-transparent hover:bg-page"}`}>
          <Link href={r.href} className="group min-w-0 flex-1 basis-[230px]" aria-current={r.id === picked ? "true" : undefined}>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <b className="min-w-0 break-words text-[13.5px] text-ink group-hover:text-brand">{r.name}</b>
              <ScoreBadge score={r.score} /><LinkSpinner />
            </span>
            {r.course && <span className="mt-0.5 block break-words text-[12.5px] font-medium text-copy">{r.course}</span>}
            <span className="block break-words text-[12px] text-mute">{r.activity}</span>
            {r.outcome && <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-mute">
              <Badge tone={r.outcome.tone}>{r.outcome.label}</Badge>{r.lastCall}
            </span>}
          </Link>
          <Contact phone={r.phone} whatsapp={r.whatsapp} />
        </li>
      ))}
    </ul>
  );
}
