"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CircleUserRound, ExternalLink, FileText, History, MessageCircle, Save, Search, Trash2 } from "@/components/ico";
import { Badge, Card, Check, Field } from "@/components/ui";
import { chatLink, readDrafts, readLaunches, starters, waPreview, whatsAppPhone, type Contact, type Launch, type WaDraft } from "@/lib/whatsapp";
import { findRecipients } from "./actions";

const testContact = { name: "Asha", course: "Foundation course", phone: "" };
const blank = { name: "", course: "", phone: "" };

export function WhatsAppComposer({ scope, slug, institute, canContact }: {
  scope: string; slug: string; institute: string; canContact: boolean;
}) {
  const [drafts, setDrafts] = useState<WaDraft[]>([]);
  const [activity, setActivity] = useState<Launch[]>([]);
  const [mode, setMode] = useState<Launch["mode"]>("test");
  const [contact, setContact] = useState<Contact>(testContact);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Contact[] | null>(null);
  const [busy, search] = useTransition();
  const [notice, setNotice] = useState("");
  const [storageIssue, setStorageIssue] = useState(false);
  const [draft, setDraft] = useState<WaDraft>(starters[0]);
  const [consent, setConsent] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const library = [...starters, ...drafts];
  const current = library.find((d) => d.id === draft.id);
  const changed = !current || current.text !== draft.text || current.name !== draft.name;
  const preview = waPreview(draft.text, { ...contact, institute });
  const phone = whatsAppPhone(contact.phone);
  const link = chatLink(contact.phone, preview, consent);
  const test = mode === "test";

  useEffect(() => {
    try {
      setDrafts(readDrafts(JSON.parse(localStorage.getItem(scope + ":drafts") || "[]")));
      setActivity(readLaunches(JSON.parse(localStorage.getItem(scope + ":activity") || "[]")));
    } catch { setStorageIssue(true); }
  }, [scope]);

  const persist = (key: string, data: unknown) => {
    try { localStorage.setItem(scope + ":" + key, JSON.stringify(data)); }
    catch { setStorageIssue(true); }
  };
  function edit(next: WaDraft) {
    setDraft(next); setConsent(false); setConfirmDelete(false); setNotice("");
  }
  function choose(next: Contact) {
    setContact(next); setMatches(null); setConsent(false); setNotice("");
  }
  function save() {
    const id = draft.id.startsWith("local-") ? draft.id : "local-" + crypto.randomUUID();
    const saved = { ...draft, id, name: draft.name.trim(), text: draft.text.trim() };
    const next = [saved, ...drafts.filter((d) => d.id !== id)];
    if (next.length > 20) { setNotice("Remove a saved draft to free one of the 20 slots."); return; }
    setDrafts(next); persist("drafts", next); edit(saved); setNotice("Draft saved.");
  }
  function remove() {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    const next = drafts.filter((d) => d.id !== draft.id);
    setDrafts(next); persist("drafts", next); edit(starters[0]); setNotice("Draft removed.");
  }
  function insert(key: string) {
    const el = editor.current;
    if (!el) return;
    const token = "{{" + key + "}}", at = el.selectionStart;
    const text = draft.text.slice(0, at) + token + draft.text.slice(el.selectionEnd);
    if (text.length > 1000) return;
    edit({ ...draft, text });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + token.length, at + token.length); });
  }
  function launch() {
    const rows = readLaunches([{ at: Date.now(), mode, template: changed ? "custom" : draft.id }, ...activity]);
    setActivity(rows); persist("activity", rows);
    // Keep the anchor mounted until the browser starts its default navigation.
    setTimeout(() => setConsent(false), 0);
  }

  return <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
    <div className="grid min-w-0 gap-3">
      <Card title="Recipient" icon={<CircleUserRound />}
        actions={<div className="flex flex-wrap gap-1">{(["test", "student"] as const).map((m) =>
          <button key={m} className={m === mode ? "btn-primary btn-sm" : "btn btn-sm"} disabled={busy || (m === "student" && !canContact)}
            aria-pressed={m === mode} onClick={() => { setMode(m); choose(m === "test" ? testContact : blank); setQuery(""); }}>
            {m === "test" ? "Test sender" : "Student"}
          </button>)}</div>}>
        {!canContact && <p className="mb-3 text-xs text-mute">Student messaging requires lead access and campaign send permission outside a support session.</p>}
        {test ? <Field label="Your WhatsApp number" type="tel" autoComplete="off" placeholder="+91 98765 43210" maxLength={26} value={contact.phone}
          onChange={(e) => choose({ ...contact, phone: e.target.value })} hint="Use a 10-digit Indian mobile number or include + and the country code." /> :
          <form onSubmit={(e) => {
            e.preventDefault();
            if (busy || query.trim().length < 3) return;
            choose(blank);
            search(async () => {
              try { setMatches(await findRecipients(slug, query)); }
              catch { setNotice("Student search failed. Refresh and try again."); }
            });
          }}>
            <label className="label" htmlFor="wa-search">Find a student</label>
            <div className="flex gap-2">
              <input id="wa-search" className="input min-w-0 flex-1" placeholder="Name, email or phone" value={query} maxLength={120} disabled={busy}
                onChange={(e) => { setQuery(e.target.value); choose(blank); }} />
              <button className="btn" disabled={busy || query.trim().length < 3}><Search className="size-4" />{busy ? "Searching" : "Find"}</button>
            </div>
            {matches && <div className="mt-2 max-h-52 divide-y divide-line overflow-auto rounded-lg border border-line">
              {matches.length === 0 && <p className="p-3 text-[13px]">No matching students with a valid phone number. Unsubscribed students are excluded.</p>}
              {matches.map((m, i) => <button type="button" key={i} className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left text-[13px] hover:bg-page"
                onClick={() => { choose(m); setQuery(""); }}>
                <span className="min-w-0 break-words"><b>{m.name || "Unnamed student"}</b><span className="block text-xs text-mute">{m.course}</span></span>
                <span>+{whatsAppPhone(m.phone)}</span>
              </button>)}
            </div>}
          </form>}
        {contact.phone && !phone && <p role="alert" className="mt-1 text-xs text-red-700">Check the phone number and country code.</p>}
        {(test || phone) && <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Name" maxLength={120} value={contact.name} onChange={(e) => choose({ ...contact, name: e.target.value })} />
          <Field label="Course" maxLength={160} value={contact.course} onChange={(e) => choose({ ...contact, course: e.target.value })} />
        </div>}
      </Card>
      <Card title="Message template" icon={<FileText />} actions={<button className="btn btn-sm" onClick={() => edit({ id: "", name: "", text: "" })}>New draft</button>}>
        <div className="grid gap-3">
          <label><span className="label">Choose a template</span>
            <select className="input" value={draft.id} onChange={(e) => edit(library.find((d) => d.id === e.target.value)!)}>
              {!draft.id && <option value="" disabled>New draft</option>}
              {library.map((d) => <option key={d.id} value={d.id}>{d.name}{d.id.startsWith("local-") ? " · Saved" : ""}</option>)}
            </select>
          </label>
          <Field label="Draft name" maxLength={60} value={draft.name} onChange={(e) => edit({ ...draft, name: e.target.value })} />
          <label><span className="label">Message</span><textarea ref={editor} className="input min-h-36" rows={6} maxLength={1000} value={draft.text}
            onChange={(e) => edit({ ...draft, text: e.target.value })} /></label>
          <div className="flex flex-wrap items-center gap-1.5">{["name", "course", "institute"].map((key) =>
            <button key={key} className="btn btn-sm" onClick={() => insert(key)}>{"{{" + key + "}}"}</button>)}
            <span className="ml-auto text-xs text-mute">{draft.text.length}/1,000</span>
          </div>
          <p className="text-xs text-mute">Drafts are saved in this browser. Use placeholders for personal details.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-sm" disabled={!draft.name.trim() || !draft.text.trim() || !changed} onClick={save}>
              <Save className="size-4" />{draft.id.startsWith("local-") ? "Save changes" : "Save draft"}
            </button>
            {draft.id.startsWith("local-") && <button className="btn btn-sm text-red-700" onClick={remove}><Trash2 className="size-4" />{confirmDelete ? "Confirm removal" : "Remove"}</button>}
            {confirmDelete && <button className="btn btn-sm" onClick={() => setConfirmDelete(false)}>Cancel</button>}
            <span role="status" className="text-xs text-mute">{notice}</span>
          </div>
        </div>
      </Card>
    </div>
    <div className="grid min-w-0 gap-3">
      <Card title="Preview" icon={<MessageCircle />} actions={<Badge tone={test ? "blue" : "green"}>{test ? "Test" : "Student"}</Badge>}>
        <div className="mb-4 rounded-xl bg-page p-3">
          <p className="mb-3 text-xs font-semibold text-mute">{phone ? "+" + phone : test ? "Enter your number" : "Select a student"}</p>
          <p dir="auto" className="ml-auto w-fit max-w-[94%] rounded-xl rounded-tr-sm border border-line bg-surface px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{preview.message || "Your message will appear here."}</p>
        </div>
        {preview.error && <p role="alert" className="mb-2 text-[13px] text-red-700">{preview.error}</p>}
        <Check checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={!phone || !!preview.error}
          label={test ? "This is my own WhatsApp number." : "This student opted in to WhatsApp messages and has not withdrawn consent."} />
        {link ? <a className="btn-primary mt-3 w-full" target="_blank" rel="noreferrer noopener" href={link} onClick={launch}>Open WhatsApp<ExternalLink className="size-4" /></a>
          : <button className="btn-primary mt-3 w-full" disabled>Open WhatsApp<ExternalLink className="size-4" /></button>}
        <p className="mt-2 text-xs text-mute">Opening WhatsApp shares the number and message with WhatsApp. Press Send there after reviewing.</p>
      </Card>
      <Card title="Template activity" icon={<History />} sub="Last 50 handoffs in this browser. Delivery and replies are unavailable."
        actions={activity.length ? <button className="btn btn-sm" onClick={() => { setActivity([]); persist("activity", []); }}>Clear history</button> : undefined}>
        {!activity.length && <p className="text-[13px] text-mute">No WhatsApp handoffs yet.</p>}
        <ul className="max-h-72 divide-y divide-line overflow-auto">
          {activity.map((entry, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[13px]">
            <span className="min-w-0 break-words">{library.find((d) => d.id === entry.template)?.name || "Custom draft"} · {entry.mode === "test" ? "Test" : "Student"}</span>
            <time className="text-xs text-mute">{new Date(entry.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</time>
          </li>)}
        </ul>
        {storageIssue && <p role="alert" className="mt-2 text-xs text-amber-700">Browser storage unavailable. Changes may be lost on refresh.</p>}
      </Card>
    </div>
  </div>;
}
