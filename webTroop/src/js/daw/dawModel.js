/* dawModel.js — lecture du document #@ en "arrangement" (sections × pistes)
 * et opérations d'écriture qui renvoient des modifications de lignes.
 *
 * Le code reste la seule source de vérité : le mode DAW relit le texte à
 * chaque changement et n'écrit que des lignes FoxDot normales. Pas de format
 * caché, pas de métadonnées : on peut repasser en mode code à tout moment.
 *
 * Fonctions pures (aucun accès DOM / CodeMirror) — testables avec node.
 */

const SPECIAL = { end: "end", endfade: "endfade", loop: "loop", clear: "clear" };

// joueur FoxDot : lettre + chiffres (p1, d12) ou 2 lettres (nr, fh)
const PLAYER_RE = "([a-zA-Z]\\d+|[a-zA-Z]{2})";
const PLAYER_LINE = new RegExp(`^(\\s*)((?:[#_]\\s*)?)(~?\\s*)${PLAYER_RE}\\s*>>\\s*([A-Za-z_][\\w.]*)\\s*\\(`);
const PLAYER_STOP = new RegExp(`^\\s*${PLAYER_RE}\\s*\\.\\s*stop\\s*\\(\\s*\\)\\s*$`);
const PLAYER_ATTR = new RegExp(`^\\s*${PLAYER_RE}\\s*\\.\\s*\\w+`);
const CLOCK_CLEAR = /^\s*Clock\s*\.\s*clear\s*\(\s*\)/;

// ───────────────────────── section tags ─────────────────────────

export function parseSectionTag(lineText) {
    const t = lineText.trim();
    if (t.startsWith("#@#@")) return null;
    let m = t.match(/^#@(\w+)\(([^)]*)\)(.*)$/);
    if (m) {
        const name = m[1];
        const parts = m[2].split(",").map((p) => p.trim()).filter(Boolean);
        let beats = null;
        let beatsRaw = null;
        if (parts.length) {
            const first = parts[0];
            const v = first.includes("/")
                ? first.split("/").reduce((a, b) => parseFloat(a) / parseFloat(b))
                : parseFloat(first);
            if (!isNaN(v)) { beats = v; beatsRaw = first; parts.shift(); }
        }
        return { name, beats, beatsRaw, type: SPECIAL[name] || "section", targets: parts, trailing: m[3] };
    }
    m = t.match(/^#@(\w+)(.*)$/);
    if (m && !/^\w/.test(m[2])) {
        return { name: m[1], beats: null, beatsRaw: null, type: SPECIAL[m[1]] || "section", targets: [], trailing: m[2] };
    }
    return null;
}

export function formatSectionTag({ name, beatsRaw, beats, targets = [], trailing = "" }) {
    const b = beatsRaw ?? (beats != null ? fmtNum(beats) : null);
    const args = [];
    if (b != null) args.push(b);
    args.push(...targets);
    return `#@${name}${args.length ? `(${args.join(", ")})` : ""}${trailing || ""}`;
}

// ───────────────────────── appels synth ─────────────────────────

/** Index du caractère fermant correspondant à l'ouvrant en `open` (ou -1). */
export function matchClose(s, open) {
    const pairs = { "(": ")", "[": "]", "{": "}" };
    const stack = [];
    let quote = null;
    for (let i = open; i < s.length; i++) {
        const c = s[i];
        if (quote) {
            if (c === "\\") { i++; continue; }
            if (c === quote) quote = null;
            continue;
        }
        if (c === '"' || c === "'") { quote = c; continue; }
        if (c === "#") return -1; // commentaire en fin de ligne avant fermeture
        if (pairs[c]) stack.push(pairs[c]);
        else if (c === ")" || c === "]" || c === "}") {
            if (stack.pop() !== c) return -1;
            if (!stack.length) return i;
        }
    }
    return -1;
}

/** Découpe aux virgules de premier niveau (crochets / chaînes respectés). */
export function splitTop(s) {
    const out = [];
    let depth = 0, quote = null, cur = "";
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (quote) {
            cur += c;
            if (c === "\\" && i + 1 < s.length) { cur += s[++i]; continue; }
            if (c === quote) quote = null;
            continue;
        }
        if (c === '"' || c === "'") { quote = c; cur += c; continue; }
        if ("([{".includes(c)) depth++;
        else if (")]}".includes(c)) depth--;
        if (c === "," && depth === 0) { out.push(cur); cur = ""; continue; }
        cur += c;
    }
    if (cur.trim() || out.length) out.push(cur);
    return out.map((a) => a.trim()).filter((a, i, arr) => a !== "" || i < arr.length - 1);
}

/**
 * Analyse une ligne joueur : `p1 >> pluck([0,2], dur=1/2).every(4, "reverse")`
 * → { indent, prefix, tilde, player, synth, args:[{key,value}], suffix, stopped }
 * Renvoie null si la ligne n'est pas un appel joueur analysable.
 */
export function parsePlayerLine(line) {
    const m = line.match(PLAYER_LINE);
    if (!m) return null;
    const open = m[0].length - 1;
    const close = matchClose(line, open);
    if (close < 0) return null;
    const inner = line.slice(open + 1, close);
    const args = splitTop(inner).filter((a) => a !== "").map((a) => {
        const km = a.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]*)$/);
        return km ? { key: km[1], value: km[2].trim() } : { key: null, value: a };
    });
    return {
        indent: m[1],
        prefix: m[2],
        tilde: m[3],
        player: m[4],
        synth: m[5],
        args,
        suffix: line.slice(close + 1),
        stopped: m[2].trim() !== "",
    };
}

export function formatPlayerLine(p) {
    const args = p.args.map((a) => (a.key ? `${a.key}=${a.value}` : a.value)).join(", ");
    return `${p.indent}${p.prefix}${p.tilde}${p.player} >> ${p.synth}(${args})${p.suffix}`;
}

export function getArg(p, key) {
    if (typeof key === "number") return p.args.filter((a) => !a.key)[key]?.value ?? null;
    return p.args.find((a) => a.key === key)?.value ?? null;
}

/** Fixe (ou retire si value === null) un argument nommé ou positionnel. */
export function setArg(p, key, value) {
    const args = p.args.map((a) => ({ ...a }));
    if (typeof key === "number") {
        let n = -1;
        const idx = args.findIndex((a) => !a.key && ++n === key);
        if (idx >= 0) {
            if (value === null) args.splice(idx, 1);
            else args[idx].value = value;
        } else if (value !== null) {
            const firstKw = args.findIndex((a) => a.key);
            args.splice(firstKw < 0 ? args.length : firstKw, 0, { key: null, value });
        }
    } else {
        const idx = args.findIndex((a) => a.key === key);
        if (idx >= 0) {
            if (value === null) args.splice(idx, 1);
            else args[idx].value = value;
        } else if (value !== null) args.push({ key, value });
    }
    return { ...p, args };
}

// ───────────────────────── nombres ─────────────────────────

export function parseNum(s) {
    if (s == null) return NaN;
    const t = String(s).trim();
    if (/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(t)) return parseFloat(t);
    const f = t.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (f) return parseFloat(f[1]) / parseFloat(f[2]);
    return NaN;
}

export function fmtNum(v) {
    if (!isFinite(v)) return "0";
    const r = Math.round(v * 1000) / 1000;
    return String(r);
}

// ───────────────────────── patterns éditables ─────────────────────────

/**
 * Chaîne play() éditable en grille. Un pas = un jeton :
 *   " "      silence
 *   "x"      un son
 *   "x-"     plusieurs sons en même temps (écrit en couches <..><..>)
 *   "[xx]"   sous-division : affichée, non éditable au clic
 * Formes lues : simple `"x-o-"` ou couches `"<x   x   ><- - - - >"` (FoxDot joue ensemble
 * les couches consécutives, chacune bouclant sur sa longueur).
 *   "(x-)"   alternance, "{xo}" hasard, "|x2|" échantillon : affichés, remplacés au clic
 * Renvoie { quote, steps:[string], layered } ou null si trop complexe.
 */
/** Jeton de groupe : [..] sous-division, (..) alternance, {..} hasard, |x2| échantillon. */
export function isDrumGroup(t) { return /^[\[({|]/.test(t); }

/** Sons (lettres) contenus dans un jeton : "x-" → x,-  "(x[-o])" → x,-,o  "|x2|" → x. */
export function drumChars(t) {
    if (t === " " || t === ".") return [];
    if (t.startsWith("|")) return t[1] && !" .".includes(t[1]) ? [t[1]] : [];
    // "." n'est pas un son dans FoxDot (pas d'échantillon) : c'est un silence
    return [...new Set(t.replace(/[\[\](){}<>|.\s]|\d/g, ""))];
}

function tokenizeDrums(body) {
    const close = { "[": "]", "(": ")", "{": "}" };
    const steps = [];
    for (let i = 0; i < body.length; i++) {
        const c = body[i];
        if (close[c]) {
            // groupe imbriqué : on cherche la fermeture correspondante
            const stack = [close[c]];
            let j = i + 1;
            for (; j < body.length && stack.length; j++) {
                const ch = body[j];
                if (close[ch]) stack.push(close[ch]);
                else if (ch === stack[stack.length - 1]) stack.pop();
                else if ("])}<>".includes(ch)) return null;
            }
            if (stack.length) return null;
            steps.push(body.slice(i, j));
            i = j - 1;
        } else if (c === "|") {
            const j = body.indexOf("|", i + 1);
            if (j < 0) return null;
            steps.push(body.slice(i, j + 1));
            i = j;
        } else if ("])}<>".includes(c)) return null;
        else steps.push(c);
    }
    return steps;
}

export function parseDrumString(value) {
    if (!value) return null;
    const m = value.match(/^(["'])([\s\S]*)\1$/);
    if (!m) return null;
    const body = m[2];
    // silence : "." ou " " (FoxDot n'a pas d'échantillon pour ".") — on garde celui du code
    const rest = body.includes(".") && !body.includes(" ") ? "." : " ";
    const norm = (toks) => toks && toks.map((t) => (t === "." ? " " : t));
    if (!body.startsWith("<")) {
        const steps = norm(tokenizeDrums(body));
        return steps ? { quote: m[1], steps, layered: false, rest, layout: steps.map((t) => [t]) } : null;
    }
    // couches : uniquement des <..> collés, sans rien entre eux
    if (!/^(<[^<>]*>)+$/.test(body)) return null;
    const layers = [...body.matchAll(/<([^<>]*)>/g)].map((g) => norm(tokenizeDrums(g[1])));
    if (layers.some((l) => !l || !l.length)) return null;
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    const n = layers.reduce((acc, l) => (acc * l.length) / gcd(acc, l.length), 1);
    if (n > 64) return null;
    const steps = [];
    for (let i = 0; i < n; i++) {
        const toks = layers.map((l) => l[i % l.length]).filter((t) => t !== " ");
        if (toks.some(isDrumGroup)) {
            if (toks.length > 1) return null; // sous-division superposée : trop complexe pour la grille
            steps.push(toks[0]);
        } else steps.push(toks.length ? [...new Set(toks.join(""))].join("") : " ");
    }
    // layout[pas][couche] : où se trouve chaque coup dans le code, pour le garder en place à l'écriture
    const layout = Array.from({ length: n }, (_, i) => layers.map((l) => l[i % l.length]));
    return { quote: m[1], steps, layered: true, rest, layout };
}

/**
 * Écrit les pas : chaîne simple si aucun pas n'a plusieurs sons, sinon couches <..>.
 * `layout` (lu dans le code actuel) garde chaque coup dans sa couche : ajouter un charley
 * sur un kick crée/complète une 2e couche sans réécrire la 1re. Un nouveau coup va dans
 * la couche où ce son est le plus présent si elle est libre à ce pas, sinon dans la
 * première couche libre (ou une nouvelle). `order` = ordre des lignes de la grille.
 */
export function formatDrumString({ quote, steps, order = [], layout = [], rest = " " }) {
    const isChord = (s) => s.length > 1 && !isDrumGroup(s);
    const r = (t) => (t === " " ? rest : t);
    if (!steps.some(isChord)) return `${quote}${steps.map(r).join("")}${quote}`;
    let nL = Math.max(1, ...layout.map((l) => l.length));
    const count = new Map(); // son → [nombre de coups par couche]
    layout.forEach((row) => row.forEach((t, k) => {
        if (t === " " || isDrumGroup(t)) return;
        for (const c of t) { if (!count.has(c)) count.set(c, []); count.get(c)[k] = (count.get(c)[k] || 0) + 1; }
    }));
    const home = (c) => { const a = count.get(c) || []; let best = -1; a.forEach((v, k) => { if (v && (best < 0 || v > a[best])) best = k; }); return best; };
    const rank = (c) => (order.includes(c) ? order.indexOf(c) : order.length + c.charCodeAt(0));
    const grid = steps.map(() => Array(nL).fill(" "));
    steps.forEach((s, i) => {
        if (s === " ") return;
        if (isDrumGroup(s)) { grid[i][0] = s; return; }
        const left = [...new Set(s)];
        // coups déjà écrits : même couche
        (layout[i] || []).forEach((t, k) => {
            const j = left.indexOf(t);
            if (j >= 0) { grid[i][k] = t; left.splice(j, 1); }
        });
        left.sort((a, b) => rank(a) - rank(b));
        for (const c of left) {
            let k = home(c);
            if (k < 0 || grid[i][k] !== " ") k = grid[i].indexOf(" ");
            if (k < 0) { nL++; grid.forEach((r) => r.push(" ")); k = nL - 1; }
            grid[i][k] = c;
            // ce son reviendra de préférence dans cette couche aux pas suivants
            if (!count.has(c)) count.set(c, []);
            count.get(c)[k] = (count.get(c)[k] || 0) + 1;
        }
    });
    // couches vides retirées
    const keep = [...Array(nL).keys()].filter((k) => grid.some((r) => r[k] !== " "));
    return `${quote}${keep.map((k) => `<${grid.map((row) => r(row[k])).join("")}>`).join("")}${quote}`;
}

/**
 * Liste de degrés : `0`, `(0,4)`, `[0, 2, (0,4), _, -3]`, `P[0, 2, 4]`
 * → { list, prefix, steps: [ null (silence) | [degrés...] | {raw} ] } ou null.
 * Un pas qu'on ne sait pas éditer en grille (sous-liste [1, 2], flottant, var(), P*…)
 * reste du texte `{raw}` : affiché dans la grille, conservé tel quel à l'écriture.
 */
export function parseDegrees(value) {
    if (value == null) return null;
    const t = value.trim();
    const parseStep = (s, allowRaw) => {
        s = s.trim();
        if (s === "_" || s === "rest(0)" || s === "rest()") return null;
        const tm = s.match(/^\((.*)\)$/);
        if (tm && matchClose(s, 0) === s.length - 1) {
            const parts = splitTop(tm[1]).filter((x) => x !== "");
            const nums = parts.map(parseNum);
            if (nums.length && nums.every((n) => Number.isInteger(n))) return nums;
            return allowRaw ? { raw: s } : undefined;
        }
        const n = parseNum(s);
        if (Number.isInteger(n)) return [n];
        // sous-liste [1, 2] : FoxDot joue un élément différent à chaque tour du motif
        if (allowRaw && s.startsWith("[") && matchClose(s, 0) === s.length - 1) {
            const alt = splitTop(s.slice(1, -1)).filter((x) => x !== "").map((x) => parseStep(x, false));
            if (alt.length > 1 && alt.every((x) => x !== undefined)) return { alt };
        }
        return allowRaw && s ? { raw: s } : undefined;
    };
    const lm = t.match(/^(P?)\[/);
    if (lm && t.endsWith("]") && matchClose(t, lm[1].length) === t.length - 1) {
        const steps = splitTop(t.slice(lm[1].length + 1, -1)).filter((x) => x !== "").map((x) => parseStep(x, true));
        if (!steps.length) return null;
        // trop de texte brut : la grille n'aide plus, on laisse le champ texte
        if (steps.filter((x) => x && x.raw).length > steps.length / 2) return null;
        return { list: true, prefix: lm[1], steps };
    }
    const one = parseStep(t, false);
    if (one === undefined) return null;
    return { list: false, prefix: "", steps: [one] };
}

/** Notes d'un pas de degrés ([] pour un silence ou un pas texte ; toutes les notes d'un pas alterné). */
export function degNotes(s) { return Array.isArray(s) ? s : s && s.alt ? [...new Set(s.alt.flatMap(degNotes))] : []; }

/** Pas joué au tour `lap` (un pas alterné {alt} prend son élément lap % longueur). */
export function stepAt(s, lap) { return s && s.alt ? s.alt[lap % s.alt.length] : s; }

/** Nombre de tours avant que le motif se répète : ppcm des longueurs des pas alternés (borné à 16). */
export function lapCount(steps) {
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    let L = 1;
    for (const s of steps) {
        const n = s && s.alt ? s.alt.length : 1;
        L = (L * n) / gcd(L, n);
        if (L > 16) return 16;
    }
    return L;
}

/**
 * Change le pas `s` au tour `lap` seulement (sur `laps` tours) : un pas simple devient
 * alterné ; un pas alterné dont tous les éléments sont égaux redevient simple.
 */
export function setStepAt(s, lap, laps, v) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    let alt = s && s.alt ? [...s.alt] : Array.from({ length: laps }, () => s);
    // un pas [a, b] édité au tour 3 sur 4 : on l'étend pour garder l'ordre du cycle
    if (lap >= alt.length && laps % alt.length === 0) alt = Array.from({ length: laps }, (_, k) => alt[k % alt.length]);
    alt[lap % alt.length] = v;
    if (alt.every((x) => same(x, alt[0]))) return alt[0];
    // [a, b, a, b] → [a, b]
    for (let p = 1; p < alt.length; p++) {
        if (alt.length % p === 0 && alt.every((x, k) => same(x, alt[k % p]))) { alt = alt.slice(0, p); break; }
    }
    return { alt };
}

export function formatDegrees({ steps, prefix = "" }) {
    const f = (s) => (s === null ? "_" : s.raw != null ? s.raw : s.alt ? `[${s.alt.map(f).join(", ")}]` : s.length === 1 ? String(s[0]) : `(${s.join(", ")})`);
    if (steps.length === 1 && !prefix) return f(steps[0]);
    return `${prefix}[${steps.map(f).join(", ")}]`;
}

export function pyTuple(v) { return `(${v.map((x) => (Array.isArray(x) ? pyTuple(x) : fmtNum(x))).join(", ")})`; }
export function pyList(v) { return `[${v.map((x) => (Array.isArray(x) ? pyTuple(x) : fmtNum(x))).join(", ")}]`; }

/** Liste numérique simple (dur, sus, amp…) → [nombres] ou null. */
export function parseNumList(value) {
    if (value == null) return null;
    const t = value.trim();
    const n = parseNum(t);
    if (!isNaN(n)) return [n];
    if (t.startsWith("[") && t.endsWith("]") && matchClose(t, 0) === t.length - 1) {
        const parts = splitTop(t.slice(1, -1)).filter((x) => x !== "");
        const nums = parts.map(parseNum);
        if (nums.length && nums.every((x) => !isNaN(x))) return nums;
    }
    return null;
}

// ───────────────────────── document → arrangement ─────────────────────────

/**
 * lines : tableau des lignes du document.
 * Renvoie {
 *   header: { start, end, bpm, scale, root, bpmLine, scaleLine, rootLine },
 *   sections: [{ index, line, end, name, beats, type, tag, globals, misc:[lineIdx] }],
 *   tracks: [{ name, synth }],
 *   cells: { "secIdx:player": { state, line, parsed, extra:[lineIdx] } }
 * }
 * state : 'def' (défini ici) | 'stop' (arrêté ici) | 'carry' (joue depuis avant)
 */
/** Retire un commentaire # de fin de ligne (hors chaînes). */
function stripComment(line) {
    let q = null;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (q) { if (c === q && line[i - 1] !== "\\") q = null; }
        else if (c === '"' || c === "'") q = c;
        else if (c === "#") return line.slice(0, i).replace(/\s+$/, "");
    }
    return line;
}

export function parseDocument(lines) {
    const tagLines = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim().startsWith("#@")) tagLines.push(i);
    }
    const sectionTags = tagLines.filter((l) => parseSectionTag(lines[l]));
    // sans aucune section #@ : mode libre, tout le document est une seule colonne
    const free = sectionTags.length === 0;
    const firstTag = tagLines.length ? tagLines[0] : lines.length;

    const header = { start: 0, end: free ? -1 : firstTag - 1, bpm: null, scale: null, root: null, bpmLine: -1, scaleLine: -1, rootLine: -1 };
    for (let i = 0; i < (free ? lines.length : firstTag); i++) readGlobals(lines[i], i, header);

    const sections = [];
    for (let k = 0; k < tagLines.length; k++) {
        const line = tagLines[k];
        const tag = parseSectionTag(lines[line]);
        if (!tag) continue; // #@#@ en-tête de piste
        const end = (k + 1 < tagLines.length ? tagLines[k + 1] : lines.length) - 1;
        sections.push({ index: sections.length, line, end, name: tag.name, beats: tag.beats, type: tag.type, tag, globals: {}, misc: [] });
    }
    if (free) sections.push({ index: 0, line: -1, end: lines.length - 1, name: "code", beats: null, type: "free", free: true, tag: null, globals: {}, misc: [] });

    const tracks = [];
    const trackSet = new Map();
    const cells = {};
    let playing = new Map(); // player → synth

    const addTrack = (name, synth) => {
        if (!trackSet.has(name)) { trackSet.set(name, tracks.length); tracks.push({ name, synth }); }
        else if (synth) tracks[trackSet.get(name)].synth = synth;
    };

    for (const sec of sections) {
        const local = {};
        if (sec.type === "end" || sec.type === "clear" || sec.type === "endfade") {
            playing = new Map();
        }
        for (let i = sec.line + 1; i <= sec.end; i++) {
            const text = lines[i];
            const trimmed = text.trim();
            if (!trimmed) continue;
            if (CLOCK_CLEAR.test(trimmed)) {
                playing = new Map();
                sec.globals.clear = i;
                continue;
            }
            let p = parsePlayerLine(text);
            let cont = [];
            // appel sur plusieurs lignes : on réunit jusqu'à la parenthèse fermante (commentaires retirés)
            if (!p && PLAYER_LINE.test(text)) {
                // appel commenté en entier (arrêté) : on lit les lignes sans leur "#"
                const off = /^\s*#/.test(text);
                const unc = (l) => (off ? l.replace(/^(\s*)#\s?/, "$1") : l);
                let joined = (off ? "# " : "") + stripComment(unc(text)).trim();
                for (let j = i + 1; j <= Math.min(sec.end, i + 40); j++) {
                    if (off && !/^\s*#/.test(lines[j])) break;
                    joined += " " + stripComment(unc(lines[j])).trim();
                    cont.push(j);
                    p = parsePlayerLine(joined);
                    if (p) break;
                }
                if (p) i = cont[cont.length - 1]; else cont = [];
            }
            if (p) {
                addTrack(p.player, p.stopped ? null : p.synth);
                if (p.stopped) {
                    if (sec.free && local[p.player]?.state === "def") continue; // variante commentée
                    playing.delete(p.player);
                    local[p.player] = { state: "stop", line: cont.length ? cont[0] - 1 : i, parsed: p, extra: [...cont], multiline: cont.length ? cont : null };
                } else {
                    playing.set(p.player, p.synth);
                    const first = cont.length ? cont[0] - 1 : i;
                    // continuation lines first in extra: delete / eval keep the call whole
                    local[p.player] = { state: "def", line: first, parsed: p, extra: [...cont, ...(local[p.player]?.extra || [])], multiline: cont.length ? cont : null };
                }
                continue;
            }
            const sm = trimmed.match(PLAYER_STOP);
            if (sm) {
                addTrack(sm[1], null);
                playing.delete(sm[1]);
                local[sm[1]] = { state: "stop", line: i, parsed: null, extra: [] };
                continue;
            }
            const am = trimmed.match(PLAYER_ATTR);
            if (am && !trimmed.startsWith("#") && trackSet.has(am[1])) {
                if (!local[am[1]]) local[am[1]] = { state: playing.has(am[1]) ? "carry" : "stop", line: -1, parsed: null, extra: [] };
                local[am[1]].extra.push(i);
                continue;
            }
            if (!readGlobals(text, i, sec.globals)) sec.misc.push(i);
        }
        for (const [name] of playing) {
            if (!local[name]) local[name] = { state: "carry", line: -1, parsed: null, extra: [] };
        }
        for (const [name, cell] of Object.entries(local)) cells[`${sec.index}:${name}`] = cell;
    }

    return { header, sections, tracks, cells, free, lineCount: lines.length };
}

function readGlobals(text, i, into) {
    const t = text.trim();
    if (t.startsWith("#")) return false;
    let m = t.match(/^Clock\s*\.\s*bpm\s*=\s*(.+)$/);
    if (m) { into.bpm = m[1].trim(); into.bpmLine = i; return true; }
    m = t.match(/^Scale\s*\.\s*default\s*=\s*(.+)$/);
    if (m) { into.scale = m[1].trim(); into.scaleLine = i; return true; }
    m = t.match(/^Root\s*\.\s*default\s*=\s*(.+)$/);
    if (m) { into.root = m[1].trim(); into.rootLine = i; return true; }
    return false;
}

// ───────────────────────── opérations d'écriture ─────────────────────────
// Chaque opération renvoie une liste d'éditions { from, to, text } en indices
// de lignes : remplace les lignes [from, to) par `text` (tableau de lignes).
// À appliquer de la dernière à la première.

/** Dernière ligne non vide d'une section (ou la ligne du tag). */
function lastContentLine(lines, sec) {
    let i = sec.end;
    while (i > sec.line && !lines[i].trim()) i--;
    return i;
}

export function opSetLine(lineIdx, text) {
    return [{ from: lineIdx, to: lineIdx + 1, text: [text] }];
}

export function opDeleteLine(lineIdx) {
    return [{ from: lineIdx, to: lineIdx + 1, text: [] }];
}

export function opInsertInSection(lines, sec, text) {
    const at = lastContentLine(lines, sec) + 1;
    return [{ from: at, to: at, text: Array.isArray(text) ? text : [text] }];
}

/** Commente / décommente une ligne joueur (commenté = arrêt dans le séquenceur). */
export function opToggleStop(lines, lineIdx) {
    const text = lines[lineIdx];
    const p = parsePlayerLine(text);
    if (!p) return [];
    const np = p.stopped ? { ...p, prefix: "" } : { ...p, prefix: "# " };
    return opSetLine(lineIdx, formatPlayerLine(np));
}

export function opSetTag(sec, patch) {
    const tag = { ...sec.tag, ...patch };
    if ("beats" in patch) tag.beatsRaw = patch.beats == null ? null : fmtNum(patch.beats);
    return opSetLine(sec.line, formatSectionTag(tag));
}

/** Nouvelle section après `afterSec` (null → fin du document). */
export function opAddSection(lines, doc, afterSec, name, beats, body = []) {
    const at = afterSec ? afterSec.end + 1 : lines.length;
    const prevBlank = at > 0 && lines[at - 1] !== undefined && lines[at - 1].trim() === "";
    const block = [];
    if (!prevBlank && at > 0) block.push("");
    block.push(formatSectionTag({ name, beats, targets: [] }), ...body, "");
    return [{ from: at, to: at, text: block }];
}

export function opDuplicateSection(lines, doc, sec, newName) {
    const body = lines.slice(sec.line + 1, sec.end + 1);
    while (body.length && !body[body.length - 1].trim()) body.pop();
    const tag = formatSectionTag({ ...sec.tag, name: newName });
    const at = sec.end + 1;
    const block = [];
    if (lines[at - 1]?.trim()) block.push("");
    block.push(tag, ...body, "");
    return [{ from: at, to: at, text: block }];
}

export function opDeleteSection(sec) {
    return [{ from: sec.line, to: sec.end + 1, text: [] }];
}

/** Échange une section avec sa voisine (dir = -1 / +1). */
export function opMoveSection(lines, doc, sec, dir) {
    const other = doc.sections[sec.index + dir];
    if (!other) return [];
    const a = dir < 0 ? other : sec;
    const b = dir < 0 ? sec : other;
    const blockA = lines.slice(a.line, a.end + 1);
    const blockB = lines.slice(b.line, b.end + 1);
    const ensureBlank = (blk) => (blk.length && blk[blk.length - 1].trim() ? [...blk, ""] : blk);
    return [{ from: a.line, to: b.end + 1, text: [...ensureBlank(blockB), ...ensureBlank(blockA)] }];
}

/** Nom de section libre : base, base2, base3… */
export function uniqueSectionName(doc, base) {
    const names = new Set(doc.sections.map((s) => s.name));
    base = (base || "part").replace(/\d+$/, "") || "part";
    if (!names.has(base)) return base;
    for (let n = 2; ; n++) if (!names.has(`${base}${n}`)) return `${base}${n}`;
}

/** Nom de joueur libre pour une nouvelle piste : lettre + chiffre. */
export function uniquePlayerName(doc, letter = "p") {
    const used = new Set(doc.tracks.map((t) => t.name));
    for (let n = 1; n < 100; n++) if (!used.has(`${letter}${n}`)) return `${letter}${n}`;
    return `${letter}99`;
}

/** Durée totale (beats) des sections à durée fixe. */
/** Mode libre → première section : la balise se place avant le premier joueur. */
export function opFirstSection(lines, doc, name, beats) {
    let at = lines.length;
    for (const c of Object.values(doc.cells)) if (c.line >= 0) at = Math.min(at, c.line);
    if (at === lines.length) { at = lines.length; while (at > 0 && !lines[at - 1].trim()) at--; }
    const block = [];
    if (at > 0 && lines[at - 1].trim()) block.push("");
    block.push(formatSectionTag({ name, beats, targets: [] }));
    return [{ from: at, to: at, text: block }];
}

export function totalBeats(doc) {
    return doc.sections.reduce((a, s) => a + (s.beats || 0), 0);
}

// ───────────────────────── TimeVars ─────────────────────────

const TV_FNS = ["var", "linvar", "sinvar", "expvar", "Pvar", "xvar"];

/**
 * `linvar([400, 4000], [8, 4], start=now)` →
 *   { fn, values:[texte], durs:[nombre] | null, dursRaw, rest:[texte] }
 * values reste du texte (tuples, PRand… acceptés) ; durs = null si la durée n'est pas
 * une liste de nombres (alors dursRaw est conservé tel quel). null si pas une TimeVar à liste.
 */
export function parseTimeVar(value) {
    if (value == null) return null;
    const t = value.trim();
    const m = t.match(/^(\w+)\(/);
    if (!m || !TV_FNS.includes(m[1])) return null;
    const open = m[1].length;
    if (matchClose(t, open) !== t.length - 1) return null;
    const args = splitTop(t.slice(open + 1, -1)).filter((x) => x !== "");
    const first = args[0]?.trim();
    if (!first || !first.startsWith("[") || matchClose(first, 0) !== first.length - 1) return null;
    const values = splitTop(first.slice(1, -1)).filter((x) => x !== "");
    if (!values.length) return null;
    let k = 1, durs = null, dursRaw = null;
    if (args[1] != null && !/^\w+\s*=/.test(args[1])) {
        dursRaw = args[1].trim();
        durs = parseNumList(dursRaw);
        k = 2;
    }
    return { fn: m[1], values, durs, dursRaw, rest: args.slice(k) };
}

export function formatTimeVar({ fn, values, durs, dursRaw, rest = [] }) {
    let d = null;
    // durées non touchées (y compris la liste d'origine répétée pas à pas) : texte d'origine
    const orig = dursRaw ? parseNumList(dursRaw) : null;
    const same = durs && orig && orig.length && durs.length % orig.length === 0 && durs.every((x, i) => x === orig[i % orig.length]);
    if (same) d = dursRaw; // durées non touchées : texte d'origine
    else if (durs) d = durs.length > 1 && !durs.every((x) => x === durs[0]) ? `[${durs.map(fmtNum).join(", ")}]` : fmtNum(durs[0]);
    else if (dursRaw) d = dursRaw;
    return `${fn}([${values.join(", ")}]${d != null ? `, ${d}` : ""}${rest.length ? `, ${rest.join(", ")}` : ""})`;
}

/**
 * Partie éditable en tête + suite conservée :
 *   `P[0, 2, 4].stutter(2)` → { head: "P[0, 2, 4]", tail: ".stutter(2)" }
 *   `"v(..v.)".replace("v", "W")`, `(0, 4, 2) + var([2, 4])`, `"x-o-"[:8]`
 * Sans suite reconnue : { head: valeur, tail: "" }.
 */
export function splitHead(value) {
    if (value == null) return { head: value, tail: "" };
    const t = value.trim();
    let end = -1;
    if (t[0] === '"' || t[0] === "'") {
        for (let i = 1; i < t.length; i++) { if (t[i] === "\\") { i++; continue; } if (t[i] === t[0]) { end = i; break; } }
    } else if (t.startsWith("P[")) end = matchClose(t, 1);
    else if (t[0] === "[" || t[0] === "(") end = matchClose(t, 0);
    if (end < 0 || end === t.length - 1) return { head: t, tail: "" };
    const tail = t.slice(end + 1);
    if (!/^\s*(\.\w|\[|[+\-*/%|&]|<<|>>)/.test(tail)) return { head: t, tail: "" };
    return { head: t.slice(0, end + 1), tail };
}

/**
 * Appel de générateur : `PEuclid2(3, 8, "-", "X").rotate(1)` →
 *   { name, args:[{key|null, value}], tail } ; null si ce n'est pas `nom(...)`.
 */
export function parseCall(value) {
    if (value == null) return null;
    const t = value.trim();
    const m = t.match(/^([A-Za-z_][\w.]*)\(/);
    if (!m) return null;
    const close = matchClose(t, m[1].length);
    if (close < 0) return null;
    const tail = t.slice(close + 1);
    if (tail && !/^\s*(\.\w|\[|[+\-*/%|&]|<<|>>)/.test(tail)) return null;
    const args = splitTop(t.slice(m[1].length + 1, close)).filter((x) => x !== "").map((a) => {
        const k = a.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]*)$/);
        return k ? { key: k[1], value: k[2].trim() } : { key: null, value: a.trim() };
    });
    return { name: m[1], args, tail };
}

export function formatCall({ name, args, tail = "" }) {
    return `${name}(${args.map((a) => (a.key ? `${a.key}=${a.value}` : a.value)).join(", ")})${tail}`;
}

/** Rythme euclidien, même algorithme que FoxDot (EuclidsAlgorithm) : n coups sur k pas → [1|0]. */
export function euclid(n, k) {
    n = Math.max(0, Math.floor(n)); k = Math.max(1, Math.floor(k));
    if (n === 0) return Array(k).fill(0);
    if (n >= k) return Array(k).fill(1);
    let data = Array.from({ length: k }, (_, i) => [i < n ? 1 : 0]);
    let nn = n, kk = k;
    for (;;) {
        kk = kk - nn;
        if (kk <= 1) break;
        if (kk < nn) [nn, kk] = [kk, nn];
        for (let i = 0; i < nn; i++) { data[i] = data[i].concat(data[data.length - 1]); data.pop(); }
    }
    return data.flat();
}

// ── batterie : pas alterné "(x-)" = un son différent à chaque tour ──

/** Éléments d'un pas "(x-o)" → ["x", "-", "o"] ("." devient " ") ; null si ce n'est pas une alternance. */
export function drumAlt(tok) {
    if (typeof tok !== "string" || tok[0] !== "(" || !tok.endsWith(")")) return null;
    const inner = tokenizeDrums(tok.slice(1, -1));
    if (!inner || inner.length < 2 || tokenizeDrums(tok)?.length !== 1) return null;
    return inner.map((t) => (t === "." ? " " : t));
}

export function drumStepAt(tok, lap) { const a = drumAlt(tok); return a ? a[lap % a.length] : tok; }

export function drumLapCount(steps) {
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    let L = 1;
    for (const s of steps) { const n = drumAlt(s)?.length || 1; L = (L * n) / gcd(L, n); if (L > 16) return 16; }
    return L;
}

/** Change le pas au tour `lap` seulement ; `v` = un seul jeton (son, " " ou groupe). */
export function drumSetAt(tok, lap, laps, v, rest = " ") {
    let alt = drumAlt(tok) || Array.from({ length: laps }, () => tok);
    if (lap >= alt.length && laps % alt.length === 0) alt = Array.from({ length: laps }, (_, k) => alt[k % alt.length]);
    alt[lap % alt.length] = v;
    if (alt.every((x) => x === alt[0])) return alt[0];
    for (let p = 1; p < alt.length; p++) {
        if (alt.length % p === 0 && alt.every((x, k) => x === alt[k % p])) { alt = alt.slice(0, p); break; }
    }
    return `(${alt.map((t) => (t === " " ? rest : t)).join("")})`;
}
