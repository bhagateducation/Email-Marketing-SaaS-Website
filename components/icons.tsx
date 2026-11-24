// Picks an icon from a heading or label's words, so every title and field gets a fitting symbol without each page choosing one.
import {
  AtSign, HardDrive, Upload, BadgeIndianRupee, BarChart3, BookOpen, Building2, CalendarDays, ChevronRight, Clock, Code2, Contact, CreditCard, FileText, Globe, GraduationCap, Hash, Image, Inbox,
  KeyRound, Layers, Link2, ListChecks, Lock, Mail, MapPin, Megaphone, MessageSquare, Palette, Percent, Phone, Plug, Receipt, Repeat, Rocket, Search, Send, Settings, ShieldCheck,
  ShoppingCart, Sparkles, MousePointerClick, MailOpen, Radio, Zap, Activity, Gift, LogIn, Gauge, Crown, Eye, Tag, Target, Ticket, Timer, ToggleRight, TrendingUp, Type, UserRound, Users, UsersRound, Wallet, Workflow, XCircle,
  History, RefreshCw, ListFilter, LayoutTemplate, BadgeCheck, Cpu, LayoutGrid, type LucideIcon,
} from "lucide-react";

const MAP: [RegExp, LucideIcon][] = [
  // Table columns and short labels first, so they beat the broader rules below.
  [/^(mail|mailable|can email)$/i, Mail], [/click/i, MousePointerClick], [/\bopen(ed|s)?\b|open rate/i, MailOpen], [/\bsent\b|\bsends?\b/i, Send], [/\bviews?\b|impression|\breach/i, Eye],
  [/source|channel|platform|utm/i, Radio], [/\breturn|\broas\b|\broi\b|profit|growth|expected/i, TrendingUp], [/cost per|\bcpl\b|\bcpa\b/i, Wallet], [/enrol|bought|buyer|paying/i, GraduationCap],
  [/offer|scholarship/i, Gift], [/added|joined|\bsince\b|created|last seen|last day/i, CalendarDays], [/\bruns?\b|in progress|activity/i, Activity], [/\baction\b|\bactor\b|\bevents?\b/i, Zap],
  [/owner|client|institute/i, Building2], [/sign ?in|login/i, LogIn], [/health|speed|usage|\bused\b/i, Gauge], [/\btop\b|\bbest\b|\bvip\b/i, Crown],
  [/password|secret|token|mfa|two-step/i, KeyRound], [/e-?mail|inbox|sender|reply-to|from (name|email)|smtp|mailbox/i, Mail], [/phone|mobile|whats ?app|call/i, Phone],
  [/contact/i, Contact], [/tests?|scores?|exams?/i, GraduationCap], [/upload|files?/i, Upload], [/storage|free up|clean/i, HardDrive], [/profile|your panel|account/i, UserRound], [/signature|footer/i, FileText], [/team|staff|member|seat/i, UsersRound], [/student|lead|audience|customer|people|buyer/i, Users], [/name\b|first name|full name/i, UserRound],
  [/price|fee|amount|revenue|sales|spend|paid|value|mrp|₹/i, BadgeIndianRupee], [/plan|billing|invoice|subscription|payment/i, CreditCard], [/coupon|code/i, Ticket],
  [/discount|percent|%|rate/i, Percent], [/course|batch|catalogue|catalog/i, BookOpen], [/test|score|exam/i, GraduationCap], [/category|product|type/i, Layers],
  [/date|day|month|year|schedule|starts|ends|expir|valid/i, CalendarDays], [/time|hour|when/i, Clock], [/trial|duration|wait/i, Timer], [/tag/i, Tag],
  [/status|switch|on\/off|active/i, ToggleRight], [/campaign|announcement|broadcast/i, Megaphone], [/automation|workflow|step|trigger/i, Workflow],
  [/template|content|html|body|description|about|message|note/i, FileText], [/subject|heading|title|tagline|headline/i, Type], [/logo|image|icon|photo/i, Image],
  [/colou?r|design|brand|style/i, Palette], [/website|domain|url|link/i, Link2], [/address|place|state|district|city|location/i, MapPin], [/timezone|country|language/i, Globe],
  [/institute|company|workspace|organi[sz]ation/i, Building2], [/integration|webhook|appx|api/i, Plug], [/goal|target/i, Target], [/growth|boost|launch/i, Rocket],
  [/report|analytics|metric|chart|funnel/i, BarChart3], [/trend|sales by|by month|last \d+ days/i, TrendingUp], [/order|purchase|bought/i, ShoppingCart], [/receipt|entries/i, Receipt],
  [/repeat|renewal|recur/i, Repeat], [/cancel|fail|refund|bounce/i, XCircle], [/search|filter/i, Search], [/permission|role|security|access/i, ShieldCheck], [/lock|private/i, Lock],
  [/send|deliver/i, Send], [/sort|order of|rank/i, ListChecks], [/feature|bullet|highlight|new/i, Sparkles], [/slug|id\b|number/i, Hash], [/settings|option/i, Settings],
  [/comment|feedback|reply/i, MessageSquare], [/count|total|limit/i, ListChecks], [/wallet|balance/i, Wallet], [/script|code snippet/i, Code2], [/handle|username/i, AtSign], [/queue|waiting/i, Inbox],
  // Last, so they only catch headings nothing above fits.
  [/connect/i, Plug], [/audit|history|\blog\b/i, History], [/reconcile|sync/i, RefreshCw], [/segment/i, ListFilter], [/group/i, UsersRound],
  [/landing|\bpages?\b/i, LayoutTemplate], [/conversion|convert/i, Percent], [/complete|setup|ready/i, BadgeCheck], [/\bjobs?\b|runner|worker/i, Cpu],
];

// Solid, full-colour icon tiles (white icon on a gradient), the same look as the Overview stat icons. Never pale tints.
const TONES = [
  "from-indigo-500 to-indigo-700", "from-emerald-500 to-teal-600", "from-amber-500 to-orange-600", "from-pink-500 to-rose-600", "from-sky-500 to-blue-600",
  "from-[#9b4a8a] to-[#6d2f61]", "from-teal-500 to-cyan-600", "from-rose-500 to-red-600", "from-orange-500 to-amber-600", "from-blue-500 to-indigo-600",
];
/** Gradient classes for an icon tile, stable for the same text. */
export function toneOf(text: unknown) {
  const t = typeof text === "string" ? text : "";
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;
  return `bg-gradient-to-br ${TONES[h % TONES.length]} text-white shadow-sm`;
}

/** The icon for a piece of text, or a small arrow when nothing fits. */
export function iconFor(text: unknown): LucideIcon {
  const t = typeof text === "string" ? text : "";
  return MAP.find(([re]) => re.test(t))?.[1] ?? ChevronRight;
}
/** Icon for a heading, tab or popup title: like iconFor, but a neutral grid instead of the arrow when nothing fits, so a title never shows a chevron. */
export function headIcon(text: unknown): LucideIcon {
  const I = iconFor(text);
  return I === ChevronRight ? LayoutGrid : I;
}

/** Small icon shown before a form label. */
export function LabelIcon({ text }: { text: unknown }) {
  const I = iconFor(text);
  return <I className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-ink" strokeWidth={2.2} aria-hidden />;
}
