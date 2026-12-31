// Alt+M: reshape the player under the cursor (after One's "change what is there", soundDesign/one
// src/core/fills.ts CHANGES). A list of what applies to that line; the pick rewrites its arguments in
// one undo step. Nothing is evaluated: Ctrl+Enter to hear it now, Ctrl+Shift+Enter on the next bar
// (the line shows as changed until it is sent).
//
// Works on the text of a call: p1 >> synth(degrees, dur=…, sus=…, amp=…, delay=…). Note-level changes
// need the degrees written as a list ([0, 2, _, 4]); time-level ones work with any dur.

// ── reading the call ─────────────────────────────────────────────────────────────────
/** Split at top-level `sep`, minding brackets and strings. */
function splitTop(s, sep = ",") {
  const out = []; let depth = 0, str = null, cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (str) { cur += c; if (c === "\\") { cur += s[++i] ?? ""; continue; } if (c === str) str = null; continue; }
    if (c === '"' || c === "'") { str = c; cur += c; continue; }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    if (c === sep && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim() !== "" || out.length) out.push(cur);
  return out.map((x) => x.trim());
}

/** The player call around `line`: its argument text and where it sits. */
function findCall(cm, line) {
  let start = line;
  while (start > 0 && !/>>/.test(cm.getLine(start)) && cm.getLine(start - 1).trim() !== "") start--;
  const head = /^(\s*~?\s*[A-Za-z_]\w*\s*>>\s*[A-Za-z_][\w.]*\s*\()/.exec(cm.getLine(start));
  if (!head) return null;
  let depth = 1, str = null;
  for (let l = start, ch = head[1].length; l < cm.lineCount(); l++, ch = 0) {
    const t = cm.getLine(l);
    if (l > start && t.trim() === "") return null;
    for (; ch < t.length; ch++) {
      const c = t[ch];
      if (str) { if (c === "\\") { ch++; continue; } if (c === str) str = null; continue; }
      if (c === '"' || c === "'") { str = c; continue; }
      if (c === "#") break;
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c) && --depth === 0) {
        if (line > l) return null;   // the cursor is below this call
        const from = { line: start, ch: head[1].length }, to = { line: l, ch };
        return { from, to, text: cm.getRange(from, to).replace(/\s*\n\s*/g, " ") };
      }
    }
  }
  return null;
}

const NUM = /^-?\d+(?:\.\d+)?$/;
const FRAC = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/;
function num(s) {
  s = String(s).trim();
  if (NUM.test(s)) return +s;
  const f = FRAC.exec(s);
  return f && +f[2] ? +f[1] / +f[2] : null;
}
/** A number as FoxDot code: 0.25 -> 1/4, 1.5 -> 3/2, 0.08 -> 0.08 */
function fmt(x) {
  if (Math.abs(x - Math.round(x)) < 1e-9) return String(Math.round(x));
  for (const d of [2, 3, 4, 8, 16, 6, 12]) {
    const n = x * d;
    if (Math.abs(n - Math.round(n)) < 1e-9 && Math.abs(Math.round(n)) < 64) return `${Math.round(n)}/${d}`;
  }
  return String(Math.round(x * 1000) / 1000);
}
/** "[a, b, c]" -> ["a", "b", "c"], else null */
function listItems(raw) {
  raw = (raw ?? "").trim();
  if (!raw.startsWith("[") || !raw.endsWith("]")) return null;
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {   // the first bracket must close at the end
    if ("([{".includes(raw[i])) depth++;
    else if (")]}".includes(raw[i]) && --depth === 0 && i < raw.length - 1) return null;
  }
  return splitTop(raw.slice(1, -1));
}
const listText = (items) => (items.length === 1 ? items[0] : `[${items.join(", ")}]`);

function readCall(text) {
  const args = splitTop(text).map((raw) => {
    const kw = /^([A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]*)$/.exec(raw);
    return kw ? { key: kw[1], raw: kw[2] } : { key: null, raw };
  });
  const call = {
    args,
    get: (k) => args.find((a) => a.key === k)?.raw,
    set: (k, v) => { const a = args.find((x) => x.key === k); if (a) a.raw = v; else args.push({ key: k, raw: v }); },
    del: (k) => { const i = args.findIndex((a) => a.key === k); if (i >= 0) args.splice(i, 1); },
  };
  const d = args.find((a) => a.key === null);
  call.degArg = d || null;
  call.degP = !!d && /^P\[/.test(d.raw.trim());       // P[0, 2, 4]: reshaped as a list, written back with its P
  call.deg = d ? listItems(call.degP ? d.raw.trim().slice(1) : d.raw) : null;   // the degrees, when written as a list
  if (d && !call.deg && (NUM.test(d.raw.trim()) || /^\(.*\)$/.test(d.raw.trim()))) call.deg = [d.raw.trim()];
  const durRaw = call.get("dur");
  const durItems = durRaw === undefined ? ["1"] : (listItems(durRaw) ?? [durRaw]);
  const durs = durItems.map(num);
  call.durs = durs.every((x) => x !== null && x > 0) ? durs : null;   // the durations, when they are plain numbers
  return call;
}
const writeCall = (call) => call.args.map((a) => (a.key ? `${a.key}=${a.raw}` : a.raw)).join(", ");

// ── helpers ──────────────────────────────────────────────────────────────────────────
const isRest = (x) => x === "_" || /^rest\(/.test(x);
const isNum = (x) => NUM.test(x);
/** a number or a tuple of numbers, each number through f */
const mapNotes = (x, f) => (isNum(x) ? fmt(f(+x)) : /^\(.*\)$/.test(x) ? x.replace(/-?\d+(?:\.\d+)?/g, (n) => fmt(f(+n))) : x);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
/** Each note's start over a cycle (until the durations come back round on a beat: at most 16 rounds). */
function starts(call, count) {
  const ds = call.durs, out = [];
  if (!ds) return null;
  let t = 0;
  for (let i = 0; i < count; i++) { out.push(t); t += ds[i % ds.length]; }
  return out;
}
/** The shortest repeat of a list ([0, .16, 0, .16] -> [0, .16]) */
function shortest(a) {
  for (let p = 1; p < a.length; p++) if (a.length % p === 0 && a.every((x, i) => x === a[i % p])) return a.slice(0, p);
  return a;
}
const onBeat = (t) => Math.abs(t - Math.round(t)) < 1e-6;
const noteCount = (call) => Math.max(call.deg ? call.deg.length : 1, call.durs ? call.durs.length : 1);
const scaleDur = (call, k) => {
  const raw = call.get("dur");
  if (call.durs) call.set("dur", listText(call.durs.map((d) => fmt(d * k))));
  else call.set("dur", `(${raw})*${fmt(k)}`);
};
const plainAmp = (call) => call.get("amp") === undefined || num(call.get("amp")) !== null;   // not a var(), a list...
const ampOf = (call) => { const a = num(call.get("amp") ?? "1"); return a === null ? 1 : a; };

// ── the changes ──────────────────────────────────────────────────────────────────────
const CHANGES = [
  { name: "twice as fast", cat: "time", blurb: "dur ×½", ok: () => true, f: (c) => scaleDur(c, 1 / 2) },
  { name: "half as fast", cat: "time", blurb: "dur ×2", ok: () => true, f: (c) => scaleDur(c, 2) },
  { name: "legato", cat: "lengths", blurb: "each held to the next (sus = dur)", ok: (c) => c.get("sus") !== undefined,
    f: (c) => c.del("sus") },
  { name: "staccato", cat: "lengths", blurb: "all short", ok: () => true,
    f: (c) => c.set("sus", c.durs ? fmt(Math.min(0.15, Math.min(...c.durs))) : "0.15") },
  { name: "vary the lengths", cat: "lengths", blurb: "some held over, some cut short", ok: () => true,
    f: (c) => { const n = Math.max(4, noteCount(c)); c.set("sus", listText(Array.from({ length: n }, (_, i) => fmt((c.durs ? c.durs[i % c.durs.length] : 1) * pick([0.3, 0.6, 1, 1.5, 2]))))); } },
  { name: "thin out", cat: "notes", blurb: "a third become rests, not those on the beat", ok: (c) => c.deg && c.deg.filter((x) => !isRest(x)).length > 2,
    f: (c) => {
      const t = starts(c, c.deg.length);
      let left = c.deg.filter((x) => !isRest(x)).length;
      c.deg = c.deg.map((x, i) => {
        const beat = t ? onBeat(t[i]) : i % 2 === 0;
        if (isRest(x) || beat || left <= 1 || Math.random() > 0.35) return x;
        left--; return "_";
      });
    } },
  { name: "ghost notes", cat: "notes", blurb: "the rests played back quietly", ok: (c) => plainAmp(c) && c.deg && c.deg.some(isRest) && c.deg.some((x) => !isRest(x)),
    f: (c) => {
      const a = ampOf(c), first = c.deg.find((x) => !isRest(x));
      let prev = first;
      const amp = [];
      c.deg = c.deg.map((x) => { if (isRest(x)) { amp.push(fmt(a * 0.3)); return prev; } prev = x; amp.push(fmt(a)); return x; });
      c.set("amp", listText(amp));
    } },
  { name: "backwards", cat: "notes", blurb: "the last first (durations too)", ok: (c) => c.deg && c.deg.length > 1,
    f: (c) => {
      c.deg = [...c.deg].reverse();
      for (const k of ["dur", "sus", "amp"]) { const it = listItems(c.get(k)); if (it && it.length > 1) c.set(k, listText(it.reverse())); }
    } },
  { name: "upside down", cat: "notes", blurb: "high notes low, low notes high, the same notes", ok: (c) => c.deg && new Set(c.deg.filter(isNum)).size > 1,
    f: (c) => {
      const ps = [...new Set(c.deg.filter(isNum).map(Number))].sort((a, b) => a - b);
      c.deg = c.deg.map((x) => (isNum(x) ? fmt(ps[ps.length - 1 - ps.indexOf(+x)]) : x));
    } },
  { name: "same rhythm, notes shuffled", cat: "notes", blurb: "what is played changes places, when stays", ok: (c) => c.deg && c.deg.filter((x) => !isRest(x)).length > 2,
    f: (c) => {
      const notes = c.deg.filter((x) => !isRest(x));
      for (let i = notes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [notes[i], notes[j]] = [notes[j], notes[i]]; }
      c.deg = c.deg.map((x) => (isRest(x) ? x : notes.shift()));
    } },
  { name: "some an octave up", cat: "notes", blurb: "one in four, +7", ok: (c) => c.deg && c.deg.some((x) => isNum(x) || /^\(/.test(x)),
    f: (c) => {
      const idx = c.deg.map((x, i) => (isRest(x) ? -1 : i)).filter((i) => i >= 0);
      const up = new Set(idx.filter(() => Math.random() < 0.25));
      if (!up.size) up.add(pick(idx));
      c.deg = c.deg.map((x, i) => (up.has(i) ? mapNotes(x, (n) => n + 7) : x));
    } },
  { name: "octave under", cat: "notes", blurb: "each note doubled below", ok: (c) => c.deg && c.deg.some(isNum),
    f: (c) => { c.deg = c.deg.map((x) => (isNum(x) ? `(${x}, ${fmt(+x - 7)})` : x)); } },
  { name: "swing", cat: "time", blurb: "the notes between the beats come late", ok: (c) => {
      const t = starts(c, Math.max(8, noteCount(c)));
      return !!t && t.some((s) => Math.abs((s % 0.5) - 0.25) < 1e-6 || Math.abs((s % 1) - 0.5) < 1e-6);
    },
    f: (c) => {
      const t = starts(c, 16 * c.durs.length);
      const sixteenths = t.some((s) => Math.abs((s % 0.5) - 0.25) < 1e-6);
      c.set("delay", listText(shortest(t.map((s) => (sixteenths ? (Math.abs((s % 0.5) - 0.25) < 1e-6 ? "0.08" : "0") : (Math.abs((s % 1) - 0.5) < 1e-6 ? "0.16" : "0"))))));
    } },
  { name: "accents in threes", cat: "accents", blurb: "loud, soft, soft, whatever the bar", ok: plainAmp,
    f: (c) => { const a = ampOf(c); c.set("amp", `[${fmt(a)}, ${fmt(a * 0.45)}, ${fmt(a * 0.45)}]`); } },
  { name: "loud and soft", cat: "accents", blurb: "on the beat loud, the others each their own", ok: (c) => !!c.durs && plainAmp(c) && starts(c, 16).some((t) => !onBeat(t)),
    f: (c) => { const a = ampOf(c), t = starts(c, Math.max(8, noteCount(c))); c.set("amp", listText(t.map((s) => fmt(a * (onBeat(s) ? 0.95 : 0.35 + Math.random() * 0.45))))); } },
  { name: "a sixteenth later", cat: "time", blurb: "the whole line shifted", ok: () => true,
    f: (c) => { const d = num(c.get("delay") ?? "0"); if (d !== null) c.set("delay", fmt(d + 0.25)); else c.set("delay", `(${c.get("delay")})+1/4`); } },
];

/** The changes that apply to the player under the cursor, as a hint list (null: not on a player). */
const CATS = [["time", "faster, slower, swing, shifted"], ["lengths", "legato, staccato, varied"], ["notes", "thinned, reversed, shuffled, octaves"], ["accents", "loud and soft"]];

/** Apply a change to the call on `line` (read again: the line may have changed while the list was open). */
function applyChange(cm, line, ch, ownUndoStep) {
  const now = findCall(cm, line);
  if (!now) return;
  const call = readCall(now.text);
  const before = call.deg ? call.deg.join("\u0000") : null;
  ch.f(call);
  if (call.deg && call.degArg && call.deg.join("\u0000") !== before) call.degArg.raw = (call.degP ? `P[${call.deg.join(", ")}]` : listText(call.deg));
  ownUndoStep?.();   // Yjs merges edits within 0.5 s into one undo: this change is its own (Ctrl+Z = just it)
  cm.operation(() => cm.replaceRange(writeCall(call), now.from, now.to, "+morph"));
  ownUndoStep?.();
}

/** Alt+M: what can be done to the player under the cursor, by category; null when the line is no player. */
export function openMorph(cm, ownUndoStep = null) {
  const line = cm.getCursor().line;
  const at = findCall(cm, line);
  if (!at) return false;
  const probe = readCall(at.text);
  const synth = /^\s*~?\s*[A-Za-z_]\w*\s*>>\s*([A-Za-z_][\w.]*)/.exec(cm.getLine(at.from.line))?.[1] || "";
  const drums = synth === "play" || synth === "kit";
  const ok = CHANGES.filter((ch) => { try { return ch.ok(probe); } catch { return false; } });
  const root = CATS.map(([cat, blurb]) => ({
    label: cat, blurb,
    children: () => ok.filter((ch) => ch.cat === cat).map((ch) => ({ label: ch.name, blurb: ch.blurb, run: () => applyChange(cm, line, ch, ownUndoStep) })),
  })).filter((c) => c.children().length);
  const voice = voiceOf(synth);
  if (voice) root.push({ label: "drum lines", blurb: `for a ${VOICE_NAMES[voice]}: its own lines, spreads, as in each drum part`, children: () => linesTree(cm, line, voice, ownUndoStep) });
  root.push({ label: drums ? "One drums" : "One parts", blurb: drums ? "a drum part from One, written out here" : "bass lines, riffs, arps, tunes, chords from One, written out here", children: () => partsTree(cm, line, synth, ownUndoStep) });
  partsData();   // load One's parts in the background: there when the list gets to them
  browse(cm, root);
  return true;
}

import { foxStyle } from "./foxStyle.js";

/** One's parts and drum lines written as plain lists, or the FoxDot way (var, PDur, PStutter): a switch, remembered */
const STYLE_KEY = "wt-morph-style";
const foxdotStyle = () => localStorage.getItem(STYLE_KEY) === "foxdot";
const styleSwitch = () => ({
  label: foxdotStyle() ? "written as FoxDot patterns" : "written as plain lists",
  blurb: foxdotStyle() ? "var, PDur, PStutter… (press to write plain lists)" : "(press to write FoxDot patterns: var, PDur, PStutter…)",
  stay: true,
  run: () => localStorage.setItem(STYLE_KEY, foxdotStyle() ? "lists" : "foxdot"),
});

let _parts = null;
const partsData = () => (_parts ??= import("./oneParts.js").then((m) => (_parts = m)));

function partsTree(cm, line, synth, ownUndoStep) {
  if (!_parts || _parts instanceof Promise) return [{ label: "loading…", blurb: "", run: () => {} }];
  const { PARTS, DRUMS } = _parts;
  const put = (x, write) => () => {
    const now = findCall(cm, line);
    if (!now) return;
    const call = readCall(now.text);
    write(call);
    ownUndoStep?.();
    cm.operation(() => cm.replaceRange(writeCall(call), now.from, now.to, "+morph"));
    ownUndoStep?.();
  };
  if (synth === "play" || synth === "kit") return DRUMS.map((d) => ({ label: d.name, blurb: d.blurb, run: put(d, (c) => writeDrums(c, d, synth)) }));
  const first = LOW.test(synth) ? "bass" : GTR.test(synth) ? "riff" : null;
  const groups = [...new Set(PARTS.map((p) => p.group))];
  const rank = (g) => (first && PARTS.find((p) => p.group === g).role === first ? 0 : 1);
  groups.sort((a, b) => rank(a) - rank(b));
  return [styleSwitch(), ...groups.map((g) => ({
    label: g, blurb: "",
    children: () => PARTS.filter((p) => p.group === g).map((p) => ({ label: p.name, blurb: p.blurb, run: put(p, (c) => writePart(c, foxdotStyle() && p.fox ? p.fox : p)) })),
  }))];
}

/* ---- one drum voice as its own player (kit_boom_kick, berlin_chat…): One's lines for that instrument ---- */

const VOICES = [["k", /kick|^bd/i], ["s", /snare|^sd/i], ["c", /clap/i], ["h", /c\.?hat|closed|^hh|^hat/i], ["o", /o\.?hat|open/i],
  ["r", /ride/i], ["y", /crash|cymb/i], ["t", /^tom|mid|stab/i], ["f", /floor|low|rim/i]];
const VOICE_NAMES = { k: "kick", s: "snare", c: "clap", h: "closed hat", o: "open hat", r: "ride", y: "crash", t: "tom", f: "floor tom / rim" };
/** The voice a synth is, by the last word of its name (kit_boom_kick -> k), else by the whole name. */
function voiceOf(synth) {
  if (!synth || synth === "play" || synth === "kit") return null;
  const last = synth.split("_").pop();
  for (const t of [last, synth]) for (const [v, re] of VOICES) if (re.test(t)) return v;
  return null;
}

/** A row of sixteenths ("X..x..-.") on the call: the player's note on each hit, dur between, amp by the mark. */
function writeLine(call, row, fox = false) {
  const n = row.length, hits = [...row].map((c, i) => (c === "." ? -1 : i)).filter((i) => i >= 0);
  if (!hits.length) return;
  const d0 = call.degArg?.raw.trim();
  const note = d0 && (NUM.test(d0) || /^\(.*\)$/.test(d0)) ? d0 : "0";
  const deg = [], dur = [], amp = [];
  const AMP = { X: "1.2", x: "0.9", "-": "0.5" };
  const period = (xs) => { for (let p = 1; p < xs.length; p++) if (xs.length % p === 0 && xs.every((x, i) => x === xs[i % p])) return xs.slice(0, p); return xs; };
  if (hits[0] > 0) { deg.push("_"); dur.push(hits[0] / 4); amp.push(null); }
  hits.forEach((i, j) => { deg.push(note); dur.push(((j + 1 < hits.length ? hits[j + 1] : n) - i) / 4); amp.push(AMP[row[i]] ?? "1"); });
  const common = amp.filter(Boolean).sort((a, b) => amp.filter((x) => x === b).length - amp.filter((x) => x === a).length)[0];
  const amps = amp.map((a) => a ?? common);
  const text = (xs) => { const q = period(xs); return q.length === 1 ? q[0] : `[${q.join(", ")}]`; };
  const accents = new Set(amps).size > 1;
  let args;
  if (fox) {
    const fs = foxStyle(deg, dur, null, accents ? amps : null);
    const d = /^\[/.test(fs.deg) && period(deg).length === 1 && !deg.includes("_") ? note : fs.deg;
    args = [{ key: null, raw: d }, { key: "dur", raw: fs.dur }, ...(fs.amp ? [{ key: "amp", raw: fs.amp }] : [])];
  } else {
    args = [{ key: null, raw: text(deg) }, { key: "dur", raw: text(dur.map(fmt)) }];
    if (accents) args.push({ key: "amp", raw: text(amps) });
  }
  // sus as a list would not match the new steps: it goes; the player's other settings stay (a single amp too, if the line has no accents)
  const isList = (a) => /^\[/.test(a.raw.trim());
  const keep = call.args.filter((a) => a.key && a.key !== "dur" && !(a.key === "sus" && isList(a)) && !(a.key === "amp" && (args.length > 2 || isList(a))));
  call.args.splice(0, call.args.length, ...args, ...keep);
}

function linesTree(cm, line, voice, ownUndoStep) {
  if (!_parts || _parts instanceof Promise) return [{ label: "loading…", blurb: "", run: () => {} }];
  const all = _parts.LINES[voice] || [];
  const groups = [...new Set(all.map((l) => l.group))];
  return [styleSwitch(), ...groups.map((g) => ({
    label: g, blurb: "",
    children: () => all.filter((l) => l.group === g).map((l) => ({
      label: l.name, blurb: l.row.length > 16 ? `${l.row.length / 16} bars` : l.row,
      run: () => {
        const now = findCall(cm, line);
        if (!now) return;
        const call = readCall(now.text);
        writeLine(call, l.row, foxdotStyle());
        ownUndoStep?.();
        cm.operation(() => cm.replaceRange(writeCall(call), now.from, now.to, "+morph"));
        ownUndoStep?.();
      },
    })),
  }))];
}

/**
 * A list to browse: a category opens its own (→), typing searches everything below where you are (the keys are
 * caught, the code does not change), Backspace with nothing typed goes back up, Esc closes.
 */
function browse(cm, root) {
  const stack = [{ label: "", children: () => root }];
  let typed = "", reopening = false;
  const keys = {};
  const refresh = () => cm.state.completionActive?.update?.();
  for (const c of "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -&'") keys[`'${c}'`] = () => { typed += c.toLowerCase(); refresh(); };
  keys.Backspace = () => {
    if (typed) { typed = typed.slice(0, -1); refresh(); }
    else if (stack.length > 1) { stack.pop(); show(); }
  };
  cm.addKeyMap(keys);
  const end = () => { if (reopening) return; cm.removeKeyMap(keys); cm.off("endCompletion", end); };
  cm.on("endCompletion", end);
  const leaves = (items, path) => items.flatMap((it) => (it.children ? leaves(it.children(), [...path, it.label]) : it.stay ? [] : [{ ...it, path }]));
  const show = () => {
    reopening = true;
    cm.state.completionActive?.close();
    typed = "";
    cm.showHint({ hint, completeSingle: false, closeCharacters: /[()\[\]{};:>,]/ });
    reopening = false;
  };
  const go = (fn) => { reopening = true; fn(); setTimeout(show, 0); };   // the pick closes the list: it opens again
  const row = (it, path = []) => ({
    text: "",
    displayText: it.children ? `${it.label} →${it.blurb ? `  ${it.blurb}` : ""}` : `${it.label}${it.blurb ? ` — ${it.blurb}` : ""}${path.length ? `  · ${path.join(" · ")}` : ""}`,
    hint: () => {
      if (it.children) go(() => stack.push(it));
      else if (it.stay) go(() => it.run());   // a switch: the list stays, redrawn
      else it.run();
    },
  });
  function hint(cm2) {
    const cur = cm2.getCursor();
    const here = stack[stack.length - 1].children();
    let list;
    if (typed.trim()) {
      const words = typed.trim().split(/\s+/);
      list = leaves(here, []).filter((it) => words.every((w) => `${it.label} ${it.blurb} ${it.path.join(" ")}`.toLowerCase().includes(w))).map((it) => row(it, it.path));
      if (!list.length) list = [{ text: "", displayText: `nothing with “${typed.trim()}”`, hint: () => {} }];
    } else {
      list = here.map((it) => row(it));
      if (stack.length > 1) list.unshift({ text: "", displayText: `← ${stack.map((s) => s.label).filter(Boolean).join(" · ")}`, hint: () => go(() => stack.pop()) });
    }
    return { list, from: cur, to: cur };
  }
  show();
}

/* ---- One's parts (oneParts.js, made by tools/oneParts.mjs): the notes written on the line, to edit as any code ---- */

const LOW = /bass|sub|808|reese|boom|kick/i, GTR = /riff|guitar|gtr|^h(guitar|slap)|power|dist/i;

/** Rewrite the call on `line` with a part: its notes, dur, sus, amp, scale first, the player's other settings kept. */
function writePart(call, p) {
  // the player's level stays unless the part has accents of its own; its scale unless the part needs one
  const own = ["dur", "sus", ...(p.args.amp ? ["amp"] : []), ...(p.args.scale ? ["scale"] : [])];
  const keep = call.args.filter((a) => a.key && !own.includes(a.key));
  const args = [{ key: null, raw: p.deg }, ...Object.entries(p.args).map(([key, raw]) => ({ key, raw })), ...keep];
  call.args.splice(0, call.args.length, ...args);
}
function writeDrums(call, d, synth) {
  if (synth === "kit") {
    const pos = call.args.filter((a) => !a.key), kit = pos[0] ? pos[0].raw : "kit_tight";
    call.args.splice(0, call.args.length, { key: null, raw: kit }, { key: null, raw: `"${d.kit}"` }, ...call.args.filter((a) => a.key));
  } else {
    const keep = call.args.filter((a) => a.key && a.key !== "dur");
    call.args.splice(0, call.args.length, { key: null, raw: `"${d.play}"` }, { key: "dur", raw: "1/4" }, ...keep);
  }
}

export const _test = { writeLine, voiceOf, writePart, writeDrums, splitTop, readCall, writeCall, findCall, fmt, CHANGES, listText, listItems };
