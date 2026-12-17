export type Contact = { name: string; course: string; phone: string };
export type WaDraft = { id: string; name: string; text: string };
export type Launch = { at: number; template: string; mode: "test" | "student" };
export const starters: WaDraft[] = [
  { id: "welcome", name: "Welcome", text: "Hi {{name}}, welcome to {{institute}}! What would you like help with as you start preparing?" },
  { id: "demo", name: "Demo follow-up", text: "Hi {{name}}, how was the demo for {{course}}? Let us know if you have questions about the classes or study material.\n\nTeam {{institute}}" },
  { id: "checkout", name: "Checkout help", text: "Hi {{name}}, do you need help completing your admission to {{course}}? If you have already enrolled, please ignore this message.\n\nTeam {{institute}}" },
  { id: "hindi", name: "स्वागत संदेश", text: "नमस्ते {{name}}, {{institute}} में आपका स्वागत है। आप किस परीक्षा की तैयारी कर रहे हैं? हम आपकी कैसे मदद कर सकते हैं?" },
];

export function whatsAppPhone(input: string) {
  const raw = input.trim();
  if (!/^\+?[\d ()-]+$/.test(raw)) return "";
  let digits = raw.replace(/\D/g, "");
  if (!raw.startsWith("+") && digits.length === 10) digits = "91" + digits;
  else if (!raw.startsWith("+") && !digits.startsWith("91")) return "";
  if (digits.startsWith("91") && !/^91[6-9]\d{9}$/.test(digits)) return "";
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : "";
}

export function waPreview(text: string, fields: Record<"name" | "course" | "institute", string>) {
  const message = text.trim().replace(/\{\{\s*(name|course|institute)\s*\}\}/g, (token, key: keyof typeof fields) => fields[key].trim() || token);
  const error = !message ? "Write a message first." : /\{\{|\}\}/.test(message) ? "Fill in or remove unresolved placeholders." :
    message.length > 1000 ? "Shorten the preview to 1,000 characters." : "";
  return { message, error };
}

export function chatLink(phone: string, preview: ReturnType<typeof waPreview>, confirmed: boolean) {
  const number = whatsAppPhone(phone);
  if (!number || !confirmed || preview.error || !preview.message) return "";
  return `https://wa.me/${number}?${new URLSearchParams({ text: preview.message })}`;
}

const customId = /^local-[a-f0-9-]{36}$/;
export function readDrafts(value: unknown): WaDraft[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x) => x && typeof x.id === "string" && customId.test(x.id) &&
    typeof x.name === "string" && x.name.trim() && x.name.length <= 60 &&
    typeof x.text === "string" && x.text.trim() && x.text.length <= 1000)
    .slice(0, 20).map(({ id, name, text }) => ({ id, name, text }));
}

// Keep only a known template identifier, the time and handoff type. Recipients,
// student IDs, message text and links do not belong in the activity history.
export function readLaunches(value: unknown): Launch[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x) => x && Number.isSafeInteger(x.at) && x.at > 0 && x.at <= 8640000000000000 &&
    ["test", "student"].includes(x.mode) && typeof x.template === "string" &&
    (x.template === "custom" || customId.test(x.template) || starters.some((s) => s.id === x.template)))
    .slice(0, 50).map(({ at, mode, template }) => ({ at, mode, template }));
}
