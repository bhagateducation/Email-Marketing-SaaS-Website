// State names as Appx and students write them, matched to the map's state ids. Pure: no DB, no React.
import { INDIA_STATES } from "./india-paths.ts";

const slug = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const BY_SLUG = new Map<string, string>(INDIA_STATES.map(([name, id]) => [slug(name), id]));
// Other spellings in use. The old map has Daman and Diu and Dadra and Nagar Haveli apart; they are one territory now.
const ALIAS: Record<string, string> = {
  orissa: "or", uttaranchal: "ut", pondicherry: "py", "nct-of-delhi": "dl", "new-delhi": "dl", "delhi-ncr": "dl", "j-k": "jk", "jammu-kashmir": "jk", ladakh: "jk",
  "andaman-nicobar-islands": "an", "andaman-and-nicobar": "an", "dadra-and-nagar-haveli-and-daman-and-diu": "dn", "daman-and-diu": "dd", "dadra-nagar-haveli": "dn",
  up: "up", mp: "mp", hp: "hp", uk: "ut", wb: "wb", tn: "tn", ap: "ap", br: "br", rj: "rj", hr: "hr", pb: "pb", mh: "mh", gj: "gj", ka: "ka", kl: "kl", jh: "jh", ct: "ct", cg: "ct",
};
/** The map id for a state name or tag slug ("Uttar Pradesh", "uttar-pradesh", "UP"), or null when it is not an Indian state. */
export function stateId(text: string): string | null {
  const s = slug(text);
  return BY_SLUG.get(s) ?? ALIAS[s] ?? null;
}
export const stateName = (id: string) => INDIA_STATES.find((s) => s[1] === id)?.[0] ?? id;
