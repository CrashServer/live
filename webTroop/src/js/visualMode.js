/**
 * VisualMode — lights up, on each player's line, the value of every list being played now: the note, its dur,
 * its amp, its lpf… each list on its own cycle, as FoxDot reads them (event n takes item n % length).
 *
 * In time without polling each step: FoxDot sends (every 0.1 s, with the beat) the step each player plays next
 * and the beat it falls on; between messages the page keeps its own clock and walks on through the dur values
 * written on the line, so sixteenths are not skipped. A line edited since it was sent is left alone (its text is
 * not what plays). Only the player whose step changed is redrawn. Nothing runs when it is off.
 */

const num = (s) => {
    const t = s.trim();
    if (/^-?\d+(?:\.\d+)?$/.test(t)) return +t;
    const f = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(t);
    return f ? +f[1] / +f[2] : null;
};

class VisualMode {
    constructor() {
        this.editor = null;
        this.enabled = false;
        this.players = {};        // the 'players' message (kept for others)
        this.next = {};           // { name: [event_n, beat of that event] } from the 'beat' message
        this.steps = {};          // { name: event_n } (older FoxDot, without playerNext)
        this.lat = 0;             // Clock latency in beats: a note sounds that long after its beat comes round
        this.bpm = 120;
        this.clock = null;        // { beat, t } : the beat at performance.now() t
        this.lines = null;        // { name: line } cache, rebuilt after an edit
        this.parsed = new Map();  // line text -> what can be lit on it
        this.state = {};          // { name: { k, marks: [] } }
        this._raf = null;
        this._onChanges = () => { this.lines = null; };
    }

    init(editor) {
        this.editor = editor;
    }

    enable() {
        if (this.enabled) return;
        this.enabled = true;
        this.editor?.on("changes", this._onChanges);
        this.lines = null;
        this._loop();
    }

    disable() {
        this.enabled = false;
        this.editor?.off("changes", this._onChanges);
        if (this._raf) cancelAnimationFrame(this._raf);
        this._raf = null;
        for (const name of Object.keys(this.state)) this._clear(name);
    }

    toggle() {
        if (this.enabled) this.disable();
        else this.enable();
        return this.enabled;
    }

    setPlayers(playersData) { this.players = playersData; }
    setPlayerSteps(steps) { this.steps = steps || {}; }
    setBpm(bpm) { const b = parseFloat(bpm); if (b > 0) this.bpm = b; }

    /** The beat message: FoxDot's beat (real time), the next step of each player, the latency. */
    setBeat(beat, next, lat) {
        const now = performance.now();
        if (next) this.next = next;
        if (typeof lat === "number") this.lat = lat;
        const b = +beat;
        if (!Number.isFinite(b)) return;
        // a steady clock: big jumps are taken at once, small differences (network jitter) a little at a time
        const est = this._beat(now);
        if (!this.clock || Math.abs(b - est) > 0.5) this.clock = { beat: b, t: now };
        else this.clock = { beat: est + (b - est) * 0.2, t: now };
    }

    _beat(now) {
        return this.clock ? this.clock.beat + ((now - this.clock.t) / 1000) * (this.bpm / 60) : 0;
    }

    _loop() {
        if (!this.enabled) return;
        this._raf = requestAnimationFrame(() => { this._raf = null; this._frame(); this._loop(); });
    }

    _frame() {
        const cm = this.editor;
        if (!cm || !this.clock) return;
        if (!this.lines) this._findLines();
        const B = this._beat(performance.now()) - this.lat;
        const names = new Set([...Object.keys(this.next), ...Object.keys(this.steps)]);
        for (const name of Object.keys(this.state)) if (!names.has(name) || this.lines[name] === undefined) this._clear(name);
        for (const name of names) {
            const line = this.lines[name];
            if (line === undefined) continue;
            const text = cm.getLine(line);
            const info = cm.lineInfo(line);
            if (info && /\bwt-line-dirty\b/.test(info.wrapClass || "")) { this._clear(name); continue; }   // edited: not what plays
            const p = this._parse(text);
            if (!p.lists.length) { this._clear(name); continue; }
            const k = this._step(name, p, B);
            if (k === null) continue;
            const st = this.state[name];
            if (st && st.k === k && st.text === text) continue;
            this._clear(name);
            const marks = [];
            for (const l of p.lists) {
                const v = this._item(l.items, k);
                if (v) marks.push(cm.markText({ line, ch: v.start }, { line, ch: v.end }, { className: l.degree ? "playing-note" : "playing-param" }));
            }
            this.state[name] = { k, text, marks };
        }
    }

    /** The step playing at beat B: from the next step FoxDot gave, walking through the line's durations. */
    _step(name, p, B) {
        const nx = this.next[name];
        if (!nx) return this.steps[name] !== undefined ? Math.max(0, this.steps[name] - 1) : null;
        const [n, at] = nx;
        const dur = (k) => (p.dur ? this._value(p.dur, k) : p.defaultDur);
        if (!p.durOk) return Math.max(0, n - 1);   // durations not plain numbers: the step FoxDot gave, as it comes
        let k = n, t = at;
        if (B >= t) {
            for (let guard = 0; guard < 1024; guard++) { const d = dur(k); if (!(d > 0) || t + d > B + 1e-6) break; t += d; k++; }
        } else {
            for (let guard = 0; guard < 1024 && k > 0 && B < t; guard++) { k--; t -= dur(k); }
        }
        return k;
    }

    /** Item k of a list as FoxDot reads it: k % length, a list inside alternating on each lap. */
    _item(items, k) {
        if (!items.length) return null;
        const L = items.length, it = items[((k % L) + L) % L];
        return it.sub ? this._item(it.sub, Math.floor(k / L)) : it;
    }
    _value(items, k) { const it = this._item(items, k); return it ? it.value : null; }

    _findLines() {
        const cm = this.editor, out = {};
        for (let i = 0, n = cm.lineCount(); i < n; i++) {
            const m = /^\s*([A-Za-z_]\w*)\s*>>/.exec(cm.getLine(i));
            if (m && out[m[1]] === undefined) out[m[1]] = i;
        }
        this.lines = out;
    }

    _clear(name) {
        const st = this.state[name];
        if (!st) return;
        for (const m of st.marks) { try { m.clear(); } catch (_) {} }
        delete this.state[name];
    }

    /** What can be lit on a player line: each list (and a plain play() string), the durations for timing. */
    _parse(text) {
        const hit = this.parsed.get(text);
        if (hit) return hit;
        const m = /^(\s*[A-Za-z_]\w*\s*>>\s*)([A-Za-z_][\w.]*)\s*\(/.exec(text);
        const out = { lists: [], dur: null, durOk: true, defaultDur: 1 };
        if (m) {
            const synth = m[2];
            out.defaultDur = synth === "play" ? 0.5 : 1;
            const start = m[0].length;
            let depth = 1, end = text.length, str = null;
            for (let i = start; i < text.length; i++) {
                const c = text[i];
                if (str) { if (c === "\\") i++; else if (c === str) str = null; continue; }
                if (c === '"' || c === "'") str = c;
                else if ("([{".includes(c)) depth++;
                else if (")]}".includes(c) && --depth === 0) { end = i; break; }
            }
            let first = true;
            for (const a of this._split(text, start, end)) {
                const kw = /^([A-Za-z_]\w*)\s*=(?!=)\s*/.exec(a.text);
                const key = kw ? kw[1] : first ? "degree" : null;
                if (!kw) first = false;
                if (!key) continue;
                const vs = a.start + (kw ? kw[0].length : 0);
                const items = this._items(text, vs, a.end, key === "degree" && synth === "play");
                if (key === "dur") {
                    if (items) { out.dur = items; out.durOk = this._allNum(items); }
                    else { const d = num(text.slice(vs, a.end)); if (d !== null && d > 0) out.defaultDur = d; else out.durOk = false; }
                }
                if (items && items.length > 1) out.lists.push({ key, degree: key === "degree", items });
            }
        }
        if (this.parsed.size > 500) this.parsed.clear();
        this.parsed.set(text, out);
        return out;
    }

    _allNum(items) { return items.every((it) => (it.sub ? this._allNum(it.sub) : it.value !== null && it.value > 0)); }

    /** Top-level comma-separated pieces of text[from, to), trimmed, with their positions. */
    _split(text, from, to) {
        const out = [];
        let depth = 0, str = null, s = from;
        const push = (e) => {
            let a = s, b = e;
            while (a < b && /\s/.test(text[a])) a++;
            while (b > a && /\s/.test(text[b - 1])) b--;
            if (b > a) out.push({ start: a, end: b, text: text.slice(a, b) });
        };
        for (let i = from; i < to; i++) {
            const c = text[i];
            if (str) { if (c === "\\") i++; else if (c === str) str = null; continue; }
            if (c === '"' || c === "'") str = c;
            else if ("([{".includes(c)) depth++;
            else if (")]}".includes(c)) depth--;
            else if (c === "," && depth === 0) { push(i); s = i + 1; }
        }
        push(to);
        return out;
    }

    /** A list [..] / P[..] (nested lists kept as sub), or a plain play() string, char by char; else null. */
    _items(text, from, to, playString) {
        let a = from, b = to;
        while (a < b && /\s/.test(text[a])) a++;
        while (b > a && /\s/.test(text[b - 1])) b--;
        const t = text.slice(a, b);
        const open = t.startsWith("P[") ? a + 1 : t.startsWith("[") ? a : -1;
        if (open >= 0 && text[b - 1] === "]") {
            return this._split(text, open + 1, b - 1).map((p) => {
                const sub = p.text.startsWith("[") && p.text.endsWith("]") ? this._items(text, p.start, p.end, false) : null;
                return sub ? { start: p.start, end: p.end, sub } : { start: p.start, end: p.end, value: num(p.text) };
            });
        }
        if (playString && /^(["']).*\1$/.test(t) && !/[[\]<>(){}|]/.test(t)) {
            return Array.from({ length: t.length - 2 }, (_, i) => ({ start: a + 1 + i, end: a + 2 + i, value: null }));
        }
        return null;
    }
}

export const visualMode = new VisualMode();
