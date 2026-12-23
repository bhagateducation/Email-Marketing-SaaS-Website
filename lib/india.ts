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

/** A point well inside each state on the map (viewBox units), for the live dots. Worked out once from the outlines. */
export const STATE_AT: Record<string, [number, number]> = { an: [516, 572], ap: [224, 527], ar: [555, 214], as: [522, 268], br: [377, 281], ch: [180, 160], ct: [312, 344], dn: [101, 405], dd: [55, 389], dl: [187, 210], ga: [124, 510], gj: [76, 331], hr: [169, 201], hp: [191, 130], jk: [160, 66], jh: [351, 329], ka: [157, 507], kl: [181, 641], mp: [242, 340], mh: [153, 424], mn: [536, 305], ml: [470, 283], mz: [517, 327], nl: [554, 270], or: [345, 393], py: [243, 607], pb: [153, 161], rj: [119, 251], sk: [424, 238], tn: [212, 610], tg: [226, 457], tr: [490, 326], up: [259, 251], ut: [233, 173], wb: [405, 339] };
