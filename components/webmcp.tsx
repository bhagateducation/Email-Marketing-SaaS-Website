"use client";
import { useEffect } from "react";

// WebMCP: gives an AI agent running in the browser a few tools to read this site and open its pages. Does nothing where the browser has no modelContext.
const PAGES = ["features", "pricing", "faq", "about", "contact", "demo", "signup"];
const text = (t: string) => ({ content: [{ type: "text", text: t }] });
const md = (path: string) => fetch(path, { headers: { accept: "text/markdown" } }).then((r) => r.text());
const NONE = { type: "object", properties: {}, additionalProperties: false };

export function WebMcp() {
  useEffect(() => {
    // The spec now puts modelContext on document; older browsers and some checkers still use navigator. The Set drops a shared object.
    type Host = { modelContext?: { registerTool?: (t: object, o: { signal: AbortSignal }) => unknown } };
    const contexts = new Set([(document as unknown as Host).modelContext, (navigator as unknown as Host).modelContext].filter((c) => c?.registerTool));
    if (!contexts.size) return;
    const ac = new AbortController(); // aborting unregisters the tools when the visitor leaves the public pages
    const tools = [
      { name: "get_overview", description: "What this product does, its plans and page links", inputSchema: NONE, execute: async () => text(await md("/")) },
      { name: "get_pricing", description: "Plans and prices, with what each plan includes", inputSchema: NONE, execute: async () => text(await md("/pricing")) },
      { name: "get_faqs", description: "Frequently asked questions and answers", inputSchema: NONE, execute: async () => text(await md("/faq")) },
      { name: "open_page", description: "Open a page of this site in the browser", inputSchema: { type: "object", properties: { page: { type: "string", enum: PAGES } }, required: ["page"] },
        execute: async (a: { page?: string }) => { if (!a?.page || !PAGES.includes(a.page)) return text("Unknown page."); location.assign(`/${a.page}`); return text(`Opened /${a.page}`); } },
    ];
    // Async so a throw (old API) and a rejected promise (current API) are both caught.
    for (const mc of contexts) for (const t of tools) (async () => mc!.registerTool!(t, { signal: ac.signal }))().catch(() => { /* already registered */ });
    return () => ac.abort();
  }, []);
  return null;
}
