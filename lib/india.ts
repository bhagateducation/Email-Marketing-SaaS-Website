// State names as Appx and students write them, matched to the map's state ids. Pure: no DB, no React.
import { INDIA_STATES } from "./india-paths.ts";

// Letters only, without "and", "state" and the like: "Tamilnadu", "tamil-nadu" and "TAMIL NADU" are the same word.
const FILLER = new Set(["and", "the", "state", "ut", "union", "territory"]);
const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean);
const squash = (s: string) => { const w = words(s); return (w.length > 1 ? w.filter((x) => !FILLER.has(x)) : w).join(""); };
const BY_NAME = new Map<string, string>(INDIA_STATES.flatMap(([name, id]): [string, string][] => [[squash(name), id], [id, id]]));
// Other spellings and short forms in use.
const ALIAS: Record<string, string> = {
  uk: "ut", ua: "ut", uttaranchal: "ut", uttrakhand: "ut", uttarkhand: "ut", uttrakhnad: "ut", cg: "ct", chattisgarh: "ct", chhatisgarh: "ct", chattishgarh: "ct", chhattishgarh: "ct",
  od: "or", orissa: "or", odisa: "or", ts: "tg", tl: "tg", telengana: "tg", pondicherry: "py", pondichery: "py", puduchery: "py", bengal: "wb", westbangal: "wb", tamilnad: "tn",
  nctofdelhi: "dl", nct: "dl", newdelhi: "dl", delhincr: "dl", delhinct: "dl", delhinctof: "dl", jk: "jk", jammu: "jk", kashmir: "jk", jammukasmir: "jk", ladakh: "jk", la: "jk", jammukashmirladakh: "jk",
  andamannicobar: "an", andaman: "an", lakshadeep: "ld", lakshdweep: "ld", dd: "dn", dh: "dn", damandiu: "dn", daman: "dn", diu: "dn", dadranagarhaveli: "dn", damandiudadranagarhaveli: "dn",
  maharastra: "mh", maharashtara: "mh", rajsthan: "rj", rajastan: "rj", hariyana: "hr", harayana: "hr", panjab: "pb", gujrat: "gj", gujarath: "gj", karnatak: "ka", karnatka: "ka", kerela: "kl", keral: "kl",
  uttarpradesh: "up", utterpradesh: "up", uttarpardesh: "up", madhyapardesh: "mp", madhyapradhesh: "mp", himachal: "hp", himachalpardesh: "hp", andhra: "ap", andhrapardesh: "ap", arunachal: "ar", jharkhnad: "jh", chandigadh: "ch", asam: "as",
};
/** The map id for a state name or tag slug ("Uttar Pradesh", "uttar-pradesh", "UP"), or null when it is not an Indian state. */
export function stateId(text: string): string | null {
  const s = squash(text);
  return BY_NAME.get(s) ?? ALIAS[s] ?? null;
}
export const stateName = (id: string) => INDIA_STATES.find((s) => s[1] === id)?.[0] ?? id;

/** A point well inside each state on the map (viewBox units), for the live dots. Worked out once from the outlines. */
export const STATE_AT: Record<string, [number, number]> = { an: [516, 572], ap: [224, 527], ar: [555, 214], as: [522, 268], br: [377, 281], ch: [180, 160], ct: [312, 344], dn: [101, 405], dl: [187, 210], ga: [124, 510], gj: [76, 331], hr: [169, 201], hp: [191, 130], jk: [160, 66], jh: [351, 329], ka: [157, 507], kl: [181, 641], ld: [95, 609], mp: [242, 340], mh: [153, 424], mn: [536, 305], ml: [470, 283], mz: [517, 327], nl: [554, 270], or: [345, 393], py: [243, 607], pb: [153, 161], rj: [119, 251], sk: [424, 238], tn: [212, 610], tg: [226, 457], tr: [490, 326], up: [259, 251], ut: [233, 173], wb: [405, 339] };

/** Places so small on the map that they get a wider, invisible edge to point at or tap. */
export const SMALL_STATES = new Set(["ch", "dl", "dn", "ga", "py", "ld", "an", "sk"]);
