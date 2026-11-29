/** Workspace rewrites expose /w/... during SSR and /... in the browser. */
export function publicPathname(path: string): string {
  return path.replace(/^\/w(?=\/)/, "");
}
