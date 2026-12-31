/**
 * A line of notes written the FoxDot way instead of as long lists, each rewrite only if it plays exactly the same:
 *   - notes held for a while (by time)       -> var([0, 3, 4], [8, 4, 4])
 *   - a cell moved bar after bar (arps…)     -> [0, 2, 4, 7] + var([0, -2, -1], [8, 4, 4])
 *   - runs of one note                        -> PStutter([0, 2, 1], [16, 8, 8])
 *   - an even (Euclidean) rhythm              -> PDur(3, 8)   (FoxDot's own table, tools/pdurTable.py)
 * Each list (notes, dur, sus, amp) is written once if it repeats: FoxDot cycles each on its own.
 * var() runs on the clock from beat 0, so it is only used when the line lasts whole bars.
 */
import { PDUR } from "./pdurTable.js";

export const fmt = (x) => {
  for (const q of [1, 2, 3, 4, 8, 16, 6, 12]) { const n = Math.round(x * q); if (Math.abs(n / q - x) < 1e-4) return q === 1 ? `${n}` : `${n}/${q}`; }
  return `${Math.round(x * 100) / 100}`;
};
/** the shortest repeat that fills the list exactly */
export const period = (xs) => { for (let p = 1; p < xs.length; p++) if (xs.length % p === 0 && xs.every((x, i) => x === xs[i % p])) return xs.slice(0, p); return xs; };
export const listText = (xs) => { const q = period(xs); return q.length === 1 ? `${q[0]}` : `[${q.join(", ")}]`; };
const notesList = (xs) => { const q = period(xs); return `[${q.join(", ")}]`; };
const isNum = (s) => /^-?\d+(?:\.\d+)?$/.test(s);
const isChord = (s) => /^\(.*\)$/.test(s);
const shift = (s, o) => (isNum(s) ? `${+s + o}` : `(${s.slice(1, -1).split(",").map((x) => +x.trim() + o).join(", ")})`);

/** dur as PDur(n, k[, start][, dur=1/2]) when it is one, exactly as FoxDot builds it */
export function pdur(durs) {
  const q = period(durs);
  for (const [unit, suffix] of [[0.25, ""], [0.5, ", dur=1/2"]]) {
    const steps = q.map((d) => d / unit);
    if (!steps.every((s) => Math.abs(s - Math.round(s)) < 1e-6 && s >= 1)) continue;
    const st = steps.map((s) => Math.round(s)), k = st.reduce((a, b) => a + b, 0), n = st.length;
    const t = PDUR[`${n},${k}`];
    if (!t || n === k || n < 2) continue;   // all equal, or one hit: a single value says it better
    for (let r = 0; r < n; r++) {   // FoxDot's rotate(r): starts from item r
      if (!st.every((s, i) => s === t[(i + r) % n])) continue;
      const text = `PDur(${n}, ${k}${r ? `, ${r}` : ""}${suffix})`;
      // rotated it says less than the list: only when much shorter
      return !r || text.length < listText(q.map(fmt)).length * 0.6 ? text : null;
    }
  }
  return null;
}

function stutter(deg) {
  const q = period(deg);
  const runs = [];
  for (const d of q) { const r = runs[runs.length - 1]; if (r && r[0] === d && d !== "_") r[1]++; else runs.push([d, 1]); }
  if (runs.length > q.length / 3) return null;
  const n = runs.map((r) => r[1]);
  return `PStutter([${runs.map((r) => r[0]).join(", ")}], ${new Set(n).size === 1 ? n[0] : `[${n.join(", ")}]`})`;
}

/** notes held for spans of time -> var(values, beats); the line must last whole bars */
function heldVar(deg, durs) {
  const total = durs.reduce((a, b) => a + b, 0);
  if (deg.includes("_") || Math.abs(total % 4) > 1e-6 || total < 4) return null;
  const runs = [];
  deg.forEach((d, i) => { const r = runs[runs.length - 1]; if (r && r[0] === d) r[1] += durs[i]; else runs.push([d, durs[i]]); });
  if (runs.length > 1 && runs[0][0] === runs[runs.length - 1][0]) return null;   // wraps round: the var would split it
  if (runs.length > Math.max(1, deg.length / 3)) return null;
  if (runs.length === 1) return runs[0][0];
  const beats = runs.map((r) => fmt(r[1]));
  return `var([${runs.map((r) => r[0]).join(", ")}], ${new Set(beats).size === 1 ? beats[0] : `[${beats.join(", ")}]`})`;
}

/** the same cell each bar, moved -> [cell] + var(offsets, beats); dur/sus/amp must repeat with the cell */
function cellVar(deg, durs, others) {
  const total = durs.reduce((a, b) => a + b, 0);
  if (deg.includes("_") || Math.abs(total % 4) > 1e-6 || total < 8) return null;
  const bars = [];
  let t = 0;
  deg.forEach((d, i) => { const b = Math.floor(t / 4 + 1e-6); (bars[b] ??= []).push(i); t += durs[i]; });
  if (bars.length < 2 || Array.from(bars).some((b) => !b)) return null;   // a bar with no note of its own (held over): no
  const m = bars[0].length;
  if (!bars.every((b) => b.length === m)) return null;
  // the same rhythm (and sus, amp) in each bar
  for (const b of bars) for (let j = 0; j < m; j++) {
    if (Math.abs(durs[b[j]] - durs[bars[0][j]]) > 1e-6) return null;
    for (const xs of others) if (xs && xs[b[j]] !== xs[bars[0][j]]) return null;
  }
  const cell = bars[0].map((i) => deg[i]);
  if (!cell.every((c) => isNum(c) || isChord(c))) return null;
  const offs = [];
  for (const b of bars) {
    const o = +(isNum(deg[b[0]]) ? deg[b[0]] : deg[b[0]].slice(1).split(",")[0]) - +(isNum(cell[0]) ? cell[0] : cell[0].slice(1).split(",")[0]);
    if (!b.every((i, j) => shift(cell[j], o) === shift(deg[i], 0))) return null;
    offs.push(o);
  }
  if (offs.every((o) => o === 0)) return null;
  const runs = [];
  offs.forEach((o) => { const r = runs[runs.length - 1]; if (r && r[0] === o) r[1] += 4; else runs.push([o, 4]); });
  const beats = runs.map((r) => fmt(r[1]));
  return { deg: `${notesList(cell)} + var([${runs.map((r) => r[0]).join(", ")}], ${new Set(beats).size === 1 ? beats[0] : `[${beats.join(", ")}]`})`, n: m };
}

/**
 * deg: note strings ("0", "(0, 2, 4)", "_"), durs: beats, sus/amp: strings or null (left out).
 * Returns { deg, dur, sus?, amp? } as FoxDot text.
 */
export function foxStyle(deg, durs, sus = null, amp = null) {
  const out = {};
  const cv = cellVar(deg, durs, [sus, amp]);
  if (cv) {
    out.deg = cv.deg;
    const cut = (xs) => xs.slice(0, cv.n);
    out.dur = pdur(cut(durs)) ?? listText(cut(durs).map(fmt));
    if (sus) out.sus = listText(cut(sus));
    if (amp) out.amp = listText(cut(amp));
    return out;
  }
  const options = [notesList(deg), stutter(deg), heldVar(deg, durs)].filter(Boolean);
  out.deg = options.sort((a, b) => a.length - b.length)[0];
  out.dur = pdur(durs) ?? listText(durs.map(fmt));
  if (sus) out.sus = listText(sus);
  if (amp) out.amp = listText(amp);
  return out;
}
