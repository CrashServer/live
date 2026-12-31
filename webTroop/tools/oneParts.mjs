// One's parts (soundDesign/one/src/core/fills.ts) -> src/js/oneParts.js: each bass line, riff, arp, tune, chord comp
// and drum part written out as FoxDot text, for Alt+M "One parts…" / "One drums…" (the notes on the line, editable).
// Run again when One's fills change:  node tools/oneParts.mjs [path/to/fills.ts]
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { transform } from "esbuild";
import { foxStyle } from "../src/js/foxStyle.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.argv[2] || "/run/media/svdk/storage/DRIVE/500_Apps/SVDKAPP/soundDesign/one/src/core/fills.ts";
let ts = fs.readFileSync(SRC, "utf8");

// the FILLS array: each entry remembers how it was made (kind, args), to know its length and forced scale
const a = ts.indexOf("export const FILLS: Fill[] = ["), b = ts.indexOf("\n];", a);
ts = ts.slice(0, a) + `const REC = (kind: string, f: any) => (...args: any[]) => Object.assign(f(...(args as [any])), { kind, args });
const R_riff = REC('riff', riff), R_euclid = REC('euclid', euclid), R_arp = REC('arp', arp), R_made = REC('made', made), R_chordFill = REC('chordFill', chordFill);
` + ts.slice(a, b).replace(/\b(riff|euclid|arp|made|chordFill)\(/g, "R_$1(") + ts.slice(b)
  + "\nexport { lengthOf, rng, home };\n";
const { code } = await transform(ts, { loader: "ts", format: "esm" });
const tmp = path.join(here, ".oneFills.tmp.mjs");
fs.writeFileSync(tmp, code);
const one = await import(tmp + "?" + Date.now());
fs.unlinkSync(tmp);

// ---- FoxDot text
const fmt = (x) => {
  for (const q of [1, 2, 3, 4, 8, 16, 6, 12]) { const n = Math.round(x * q); if (Math.abs(n / q - x) < 1e-4) return q === 1 ? `${n}` : `${n}/${q}`; }
  return `${Math.round(x * 100) / 100}`;
};
const r2 = (x) => `${Math.round(x * 100) / 100}`;
/** the shortest repeat that fills the line exactly: FoxDot cycles each list on its own, so they stay in step */
const period = (xs) => { for (let p = 1; p < xs.length; p++) if (xs.length % p === 0 && xs.every((x, i) => x === xs[i % p])) return xs.slice(0, p); return xs; };
const list = (xs) => { const q = period(xs); return q.length === 1 ? q[0] : `[${q.join(", ")}]`; };
/** semitones above the root -> the scale degree, a half for a note between two (FoxDot plays it in between) */
const degree = (x, scale) => {
  const o = Math.floor(x / 12), r = x - 12 * o, i = scale.indexOf(r);
  if (i >= 0) return 7 * o + i;
  let j = 6; while (j > 0 && scale[j] > r) j--;
  return 7 * o + j + 0.5;
};
/** the notes: a list, or PStutter(notes, counts) when long runs of one note make that much shorter */
const notesText = (deg) => {
  const q = period(deg), plain = `[${q.join(", ")}]`;
  const runs = []; for (const d of q) { const r = runs[runs.length - 1]; if (r && r[0] === d && d !== "_") r[1]++; else runs.push([d, 1]); }
  if (runs.length > q.length / 3) return plain;
  const n = runs.map((r) => r[1]), allSame = new Set(n).size === 1;
  const st = `PStutter([${runs.map((r) => r[0]).join(", ")}], ${allSame ? n[0] : `[${n.join(", ")}]`})`;
  return st.length < plain.length * 0.6 ? st : plain;
};
const gcd = (x, y) => (y ? gcd(y, x % y) : x);

function cycle16(f) {
  const [x0, x1, x2, x3, x4, x5, x6] = f.args;
  switch (f.kind) {
    case "riff": return one.lengthOf(x4);
    case "euclid": return x4 * x5.length / gcd(x3, x5.length) * 1;      // steps × the laps until the notes come round
    case "arp": return x5.length * 16;
    case "chordFill": return x2.length * (f.args[5] ?? 1) * 16;
    case "made": return 64;
  }
}
const SCALE_NAMES = { minor: "minor", major: "major", phrygian: "phrygian", dorian: "dorian", "harmonic minor": "harmonicMinor", locrian: "locrian" };

const parts = [];
for (const f of one.FILLS) {
  const forced = f.kind === "riff" ? f.args[6] : undefined;
  const scaleName = forced ?? "minor", scale = one.SCALES[scaleName];
  const L = cycle16(f), bars = Math.max(1, Math.ceil(L / 16));
  const k = { root: 0, scale: scaleName }, h = one.home(k, f.role);
  const notes = f.make(k, bars, one.rng(1 * 7919 + 13)).filter((n) => n.s * 4 < L - 1e-6);
  if (!notes.length) continue;
  const at = [...new Set(notes.map((n) => +n.s.toFixed(4)))].sort((p, q) => p - q);
  const deg = [], dur = [], sus = [], amp = [];
  if (at[0] > 1e-6) { deg.push("_"); dur.push(fmt(at[0])); sus.push(null); amp.push(null); }
  at.forEach((s, i) => {
    const here = notes.filter((n) => Math.abs(n.s - s) < 1e-4);
    const ds = [...new Set(here.map((n) => degree(n.p - h, scale)))].sort((p, q) => p - q).map(String);
    deg.push(ds.length === 1 ? ds[0] : `(${ds.join(", ")})`);
    dur.push(fmt((i + 1 < at.length ? at[i + 1] : L / 4) - s));
    sus.push(Math.max(...here.map((n) => n.d)));
    amp.push(Math.max(...here.map((n) => n.v)));
  });
  const mode = (xs) => { const c = {}; xs.forEach((x) => (c[x] = (c[x] || 0) + 1)); return Object.keys(c).sort((p, q) => c[q] - c[p])[0]; };
  // a rest's sus and amp do nothing: they take the commonest value, so the lists repeat sooner
  let susV = sus.map((x) => (x === null ? null : `${Math.max(0.05, Math.round(x * 20) / 20)}`));
  let ampV = amp.map((x) => (x === null ? null : `${Math.round(Math.min(1.2, x / 0.78) * 10) / 10}`));
  const sm = mode(susV.filter(Boolean)), am = mode(ampV.filter(Boolean));
  susV = susV.map((x) => x ?? sm); ampV = ampV.map((x) => x ?? am);
  const args = { dur: list(dur) };
  // sus left out when each note simply lasts to the next (FoxDot's default)
  if (susV.some((x, i) => Math.abs(+x - +eval(dur[i])) > 0.02)) args.sus = list(susV);
  if (new Set(ampV).size > 1) args.amp = list(ampV);
  if (forced) args.scale = `Scale.${SCALE_NAMES[forced]}`;
  // the same, the FoxDot way (var, PDur, PStutter): written when the list is set to it
  const durN = dur.map((d) => +eval(d));
  const fs = foxStyle(deg, durN, args.sus ? susV : null, args.amp ? ampV : null);
  const fox = { deg: fs.deg, args: { dur: fs.dur, ...(fs.sus ? { sus: fs.sus } : {}), ...(fs.amp ? { amp: fs.amp } : {}), ...(args.scale ? { scale: args.scale } : {}) } };
  const plain = { deg: notesText(deg), args };
  const same = fox.deg === plain.deg && JSON.stringify(fox.args) === JSON.stringify(plain.args);
  parts.push({ name: f.name, group: f.group, role: f.role, blurb: f.blurb, ...plain, ...(same ? {} : { fox }) });
}

// ---- drums: One's rows (k s c h o r y t f) -> a play() string in layers, and a kit() string (drill.py)
const PLAY = { k: "x", s: "o", c: "*", h: "-", o: "=", r: "~", y: "#", t: "m", f: "m" };
const KIT = { k: "x", s: "o", c: "*", h: "-", o: "=", r: "y", y: "c", t: "m", f: "f" };
const drums = one.DRUMS.map((d) => {
  const rows = Object.entries(d.rows), n = Math.max(...rows.map(([, r]) => r.length));
  const layers = rows.map(([v, r]) => r.replace(/[Xx-]/g, PLAY[v]));
  const steps = Array.from({ length: n }, (_, i) => {
    const hits = rows.map(([v, r]) => [KIT[v], r[i % r.length]]).filter(([, c]) => c !== ".");
    if (!hits.length) return ".";
    return [...new Map(hits.map(([s, c]) => [s, c === "X" ? (/[a-z]/.test(s) ? s.toUpperCase() : "!" + s) : s])).values()].join("+");
  });
  return { name: d.name, blurb: d.blurb, play: `<${layers.join("><")}>`, kit: steps.join("") };
});

// ---- one drum voice (a kick, a hat… as its own player): One's lines for it, by voice letter
const LABELS = { k: "kick", s: "snare", c: "clap", h: "c_hat", o: "o_hat", r: "ride", y: "crash", t: "tom", f: "floor" };
const lines = Object.fromEntries(Object.entries(LABELS).map(([v, label]) => [v, one.linesFor(label).filter((l) => !l.group.startsWith("made for")).map((l) => ({ group: l.group, name: l.name, row: l.row }))]));

const out = path.join(here, "..", "src", "js", "oneParts.js");
fs.writeFileSync(out, `// Generated by tools/oneParts.mjs from One's fills.ts: do not edit, run it again.\n`
  + `export const PARTS = ${JSON.stringify(parts)};\nexport const DRUMS = ${JSON.stringify(drums)};\nexport const LINES = ${JSON.stringify(lines)};\n`);
console.log(parts.length, "parts,", drums.length, "drum parts,", Object.values(lines).reduce((a, l) => a + l.length, 0), "voice lines ->", out, fs.statSync(out).size, "bytes");
