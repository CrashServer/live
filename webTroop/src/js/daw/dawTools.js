/* dawTools.js — catalogues pour le mode DAW, tirés des mêmes sources que
 * l'autocomplétion (foxdotAutocomplete, rempli par FoxDot au démarrage) :
 * synths et leurs paramètres, FX par catégorie, générateurs, méthodes de
 * joueur, motifs de batterie / mélodies / accords, loops, attacks.
 */

import { foxdotAutocomplete as AC } from "../foxdotAutocomplete.js";
import { getDefinition } from "../foxdotDefinitions.js";
import { splitTop, matchClose, parseNum, fmtNum, parseNumList } from "./dawModel.js";

export const doc = (name) => {
    const d = getDefinition(name);
    return typeof d === "string" ? d.replace(/\r/g, "") : "";
};

/** "a=1, b=0.5" ou "nom(a=1, b=0.5)" → [{ key, value }] */
export function parseSignature(text) {
    if (!text) return [];
    let t = String(text).trim();
    const open = t.indexOf("(");
    if (open >= 0 && /^[\w.]+\s*\(/.test(t)) {
        const close = matchClose(t, open);
        t = t.slice(open + 1, close < 0 ? undefined : close);
    }
    return splitTop(t).filter(Boolean).map((a) => {
        const m = a.match(/^([A-Za-z_]\w*)\s*[=:]\s*(.*)$/);
        return m ? { key: m[1], value: m[2].trim() } : null;
    }).filter(Boolean);
}

/** Tous les synths connus : [{ name, tag, params }] */
export function synthCatalog() {
    const seen = new Map();
    const cats = AC.getSynthCategories ? AC.getSynthCategories() : {};
    const all = [...(AC.synths || []), ...Object.values(cats).flat()];
    for (const s of all) {
        if (!s?.displayText || seen.has(s.displayText)) continue;
        seen.set(s.displayText, { name: s.displayText, tag: s.tag || "", params: parseSignature(s.text) });
    }
    if (!seen.has("play")) seen.set("play", { name: "play", tag: "sample", params: [{ key: "sample", value: "0" }] });
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function synthParams(name) {
    const s = synthCatalog().find((x) => x.name === name);
    if (s && s.params.length) return s.params;
    return parseSignature(doc(name));
}

/** FX : [{ name, tag, params:[{key,value}] }] — le premier paramètre déclenche l'effet. */
export function fxCatalog() {
    const out = [];
    const seen = new Set();
    for (const f of AC.fxList || []) {
        const name = String(f.displayText || "").replace(/_$/, "");
        if (!name || seen.has(name)) continue;
        seen.add(name);
        let params = parseSignature(f.text);
        if (!params.length) params = parseSignature(doc(name));
        if (!params.length) params = [{ key: name, value: "0" }];
        out.push({ name, tag: f.tag || "autre", params: params.filter((p) => p.key !== "sus") });
    }
    return out;
}

export const PLAYER_ATTRS = ["degree", "amp", "dur", "sus", "pan", "oct", "lpf", "hpf", "cutoff", "room", "shape", "pitch", "freq"];

/** Valeurs modulées proposées pour un paramètre (à partir de sa valeur actuelle). */
export function modTemplates(value, key) {
    const list = parseNumList(value);
    let lo, hi;
    if (list && list.length > 1) { lo = Math.min(...list); hi = Math.max(...list); }
    else {
        const v = list ? list[0] : 0;
        lo = v === 0 ? 0 : v / 2;
        hi = v === 0 ? 1 : v * 2;
        if (key === "lpf" || key === "cutoff") { lo = Math.max(200, lo); hi = Math.max(hi, 4000); }
        if (key === "pan") { lo = -1; hi = 1; }
        if (key === "amp") { lo = 0; hi = Math.max(1, hi / 2); }
    }
    const a = fmtNum(lo), b = fmtNum(hi), m = fmtNum((lo + hi) / 2);
    const t = [
        { label: "var", value: `var([${a}, ${b}], 8)`, info: "paliers" },
        { label: "linvar", value: `linvar([${a}, ${b}], 16)`, info: "rampe" },
        { label: "sinvar", value: `sinvar([${a}, ${b}], 16)`, info: "sinus" },
        { label: "expvar", value: `expvar([${a}, ${b}], 16)`, info: "exponentielle" },
        { label: "respire", value: `var([${a}, ${m}, ${a}, ${b}], [8, 4, 12, 4])`, info: "respiration" },
        { label: "PWhite", value: `PWhite(${a}, ${b})`, info: "aléatoire continu" },
        { label: "PRand", value: `PRand([${a}, ${m}, ${b}])`, info: "aléatoire dans la liste" },
                { label: "fb", value: `fb(16, ${a}, ${b})`, info: "linvar aller-retour" },
        { label: "fi", value: `fi(16, ${a}, ${b})`, info: "fade in une fois" },
        { label: "fo", value: `fo(16, ${a}, ${b})`, info: "fade out une fois" },
        { label: "fs", value: `fs(16, ${a}, ${b})`, info: "sinvar" },
        { label: "fr", value: `fr(8, ${a}, ${b})`, info: "PWhite sur 8 pas" },
                { label: "fperlin", value: `fperlin(32, ${a}, ${b})`, info: "bruit de Perlin" },
    ];
    if (key === "dur") {
        t.unshift(
            { label: "PDur", value: "PDur(3, 8)", info: "euclidien" },
            { label: "PDur var", value: "PDur(var([3, 5], 8), 8)", info: "euclidien qui change" },
            { label: "PFDur", value: "PFDur((3, 8), (5, 16))", info: "euclidiens superposés" },
            { label: "PBal", value: "PBal(5, 16, style=1)", info: "rythme équilibré (style 0-7)" },
            { label: "ù", value: "ù", info: "PDur(var([4, PRand(8)]), 8)" },
        );
    }
    if (key === "delay") t.unshift({ label: "PSwing", value: "PSwing(0.1)", info: "swing" });
    if (key === "amp") t.unshift({ label: "Pacc", value: 'Pacc("backbeat")', info: "accents" }, { label: "é (fade in 16)", value: "é", info: "linvar([0, 1], [16, 0])" }, { label: "è (fade out 16)", value: "è", info: "linvar([1, 0], [16, 0])" });
    if (key === "degree" || key === 0) {
        t.unshift(
            { label: "PRand", value: "PRand(0, 7)", info: "notes au hasard" },
            { label: "PWalk", value: "PWalk()", info: "marche aléatoire" },
            { label: "melody", value: "melody()", info: "chaîne de Markov" },
            { label: "fw", value: "fw(16, 1, 7)", info: "marche bornée" },
            { label: "PLife", value: "PLife(0.5, 0, 7)", info: "automate cellulaire (chaos, bas, haut)" },
            { label: "PChords", value: "PChords()", info: "accords" },
            { label: "arp", value: 'arp("trance1")', info: "arpège" },
            { label: "var", value: `var([0, 3, 5, 4], 8)`, info: "progression" },
        );
    }
    return t;
}

/** Tous les mots-clés générateurs de l'autocomplétion (PSine, PTime…). */
export function patternKeywords() {
    const seen = new Set();
    return [...(AC.foxKeyword || []), ...(AC.fFamily || [])].map((k) => {
        const name = String(k.displayText || "").split(" ")[0];
        if (!name || seen.has(name)) return null;
        seen.add(name);
        return { name, value: k.text, info: String(k.displayText).split(" - ")[1] || "" };
    }).filter(Boolean);
}

// ── méthodes chaînées : .every(4, "reverse").unison(3) ──

export function parseChain(suffix) {
    const calls = [];
    let s = suffix || "";
    let i = 0;
    for (;;) {
        const m = s.slice(i).match(/^\s*\.\s*([A-Za-z_]\w*)\s*\(/);
        if (!m) break;
        const open = i + m[0].length - 1;
        const close = matchClose(s, open);
        if (close < 0) break;
        calls.push({ name: m[1], args: s.slice(open + 1, close) });
        i = close + 1;
    }
    return { calls, rest: s.slice(i) };
}

export function formatChain({ calls, rest }) {
    return calls.map((c) => `.${c.name}(${c.args})`).join("") + (rest || "");
}

export const PLAYER_METHODS = [
    { name: "every", args: '4, "reverse"', info: "tous les N temps, applique une méthode" },
    { name: "often", args: '"stutter"', info: "souvent (~75%)" },
    { name: "sometimes", args: '"stutter"', info: "parfois (~50%)" },
    { name: "rarely", args: '"stutter"', info: "rarement (~25%)" },
    { name: "unison", args: "3", info: "voix désaccordées" },
    { name: "spread", args: "", info: "étalement stéréo" },
    { name: "offbeat", args: "", info: "contretemps" },
    { name: "follow", args: "p1", info: "suit les notes d'un autre joueur" },
    { name: "accompany", args: "p1", info: "accompagne un autre joueur" },
    { name: "solar", args: "6, 2", info: "respire : on, pause" },
    { name: "enter", args: "0.5", info: "joue quand Energy >= valeur" },
    { name: "human", args: "", info: "humanise" },
    { name: "start", args: "32", info: "démarre dans N temps" },
    { name: "once", args: "", info: "une seule fois" },
    { name: "lclip", args: "", info: "coupe la loop à la mesure" },
];

export const EVERY_METHODS = ["reverse", "rotate", "shuffle", "stutter", "palindrome", "jump", "mirror", "trim", "offadd", "offmul", "amen", "bubble", "renv", "rnd", "brk", "fill", "porta", "chroma", "morph", "switch"];

// ── motifs, mélodies, loops, attacks ──

// les valeurs complètes ne sont pas gardées par l'autocomplétion : on relit les JSON
let _pat = null;
export function loadPatternFiles() {
    if (!_pat) {
        _pat = Promise.all([
            fetch("/drumPatterns.json").then((r) => r.json()).catch(() => ({ patterns: [] })),
            fetch("/synthPatterns.json").then((r) => r.json()).catch(() => ({ melodies: [], chords: [], envelopes: [] })),
        ]).then(([d, s]) => ({
            drums: (d.patterns || []).map((p) => ({ name: p.code, cat: p.category, pattern: p.pattern })),
            melodies: (s.melodies || []).map((p) => ({ name: p.code, cat: p.category, values: p.values })),
            chords: (s.chords || []).map((p) => ({ name: p.code, values: p.values })),
            envelopes: (s.envelopes || []).map((p) => ({ name: p.code, cat: p.category, values: p.values })),
        }));
    }
    return _pat;
}
export function loops() {
    return (AC.loopList || []).map((l) => ({ name: l.displayText, text: l.text }));
}
export function attacks() {
    return (AC.attackList || []).map((a) => ({ name: a.displayText, cat: a.category || "", sections: a.sections || [] }));
}
export function scales() {
    return (AC.scales || []).map((s) => s.text);
}

export { parseNum };
