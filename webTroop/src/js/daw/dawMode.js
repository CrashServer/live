/* dawMode.js — mode DAW : vue "séquenceur / arrangement" du document #@.
 *
 *   Ctrl+Alt+D   bascule code ⇄ DAW (la sélection suit le curseur, et inversement)
 *
 * Principe : le code est la seule source de vérité. La vue relit le document
 * CodeMirror (donc Yjs : les modifs des autres joueurs apparaissent en direct)
 * et chaque geste DAW réécrit des lignes FoxDot ordinaires dans ce même
 * document. Rien n'est stocké à part ; Ctrl+Z annule aussi les gestes DAW.
 *
 *   colonnes = sections #@ (largeur = beats)     lignes = joueurs (p1, d1…)
 *   bloc plein  = le joueur est (re)défini dans la section
 *   bloc hachuré = il continue de jouer depuis une section précédente
 *   ■            = arrêté ici (ligne commentée ou p1.stop())
 *
 * Clavier (vue DAW) :
 *   ←↑↓→ naviguer · Entrée jouer la ligne · Maj+Entrée jouer la section (séquence)
 *   Espace jouer depuis la section / stop · Suppr effacer · S arrêt/réactiver
 *   Ctrl+C / Ctrl+V copier/coller un bloc · Ctrl+D dupliquer vers la section suivante
 *   Alt+←/→ déplacer la section · Ctrl+Z / Ctrl+Maj+Z annuler/refaire
 *   E éditer la ligne brute · Échap / Ctrl+Alt+D retour au code (sur la ligne)
 *   Ctrl+clic / Maj+clic sélection multiple · Ctrl+A blocs de la section (Maj : tout)
 *   → Entrée, S, Suppr, Ctrl+C/V/D et le glisser agissent sur tout le lot
 */

import CodeMirror from "codemirror";
import "../../css/daw.css";
import { EventEmitter } from "../eventBus.js";
import * as M from "./dawModel.js";
import * as T from "./dawTools.js";

const DRUM_PALETTE = ["x", "X", "o", "O", "-", "=", "s", "u", "U", "e", "m", "C", "*", "+", "~", "|"];
const COMMON_PARAMS = ["dur", "sus", "amp", "oct", "pan", "lpf", "hpf", "room", "mix", "echo", "echotime", "shape", "chop", "cutoff", "rate", "sample", "delay", "slide", "coarse", "crush", "bits", "tape", "tapedrive", "cheapverb", "cvdecay", "fbdelay", "fbtime", "fbfeed", "shimmer", "tubedrive", "lfophase", "formant", "glide", "bend", "atk", "rel", "blur", "spin"];
const SCALES = ["major", "minor", "dorian", "phrygian", "lydian", "mixolydian", "locrian", "harmonicMinor", "melodicMinor", "majorPentatonic", "minorPentatonic", "chromatic", "egyptian", "ryan", "zhi", "indian", "yu", "justMajor", "justMinor"];
const LS = "dawMode.";
const DUR_STEPS = [1 / 8, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 1.5, 2, 3, 4, 8];
// durée lisible en FoxDot : 1/4 plutôt que 0.25
function fmtDur(v) {
    for (const q of [2, 3, 4, 8, 16]) {
        const k = Math.round(v * q);
        if (Math.abs(k / q - v) < 1e-6 && v < 1 && k > 0) {
            const g = ((a, b) => { while (b) [a, b] = [b, a % b]; return a; })(k, q);
            return `${k / g}/${q / g}`;
        }
    }
    return M.fmtNum(v);
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// couleur stable par joueur
function trackColor(name) {
    let h = 0;
    for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `hsl(${h}, 55%, 52%)`;
}

class DawMode {
    constructor() {
        this.editor = null;
        this.api = null;
        this.active = false;
        this.doc = null;
        this.lines = [];
        this.sel = { sec: 0, track: null };
        this.clip = null;              // { line, player }
        this.pxPerBeat = parseFloat(localStorage.getItem(LS + "zoom")) || 7;
        this.live = localStorage.getItem(LS + "live") !== "0";
        this.seq = null;               // séquence #@ active (main.js)
        this.seqStartBeat = null;
        this.beat = 0;
        this.beatAt = 0;
        this.bpm = 120;
        this.playing = new Map();      // joueurs entendus en ce moment → données
        this.muted = new Set();
        this.msel = new Set();         // sélection multiple : clés "sec\ttrack" (vide = sélection simple)
        this._anchor = null;           // point de départ de Maj+clic
        this._raf = null;
        this._inspDirty = false;
        this._evalTimers = {};
        this._subs = [];             // éditeurs de code liés (inspecteur)
        this._patterns = null;       // drumPatterns.json / synthPatterns.json
    }

    // ───────────────────────── mise en place ─────────────────────────

    init(editor, api) {
        this.editor = editor;
        this.api = api;
        this._buildDom();

        editor.on("changes", () => { if (this.active) this._schedule(); });

        EventEmitter.on("seq_state", (seq) => {
            const changed = (seq?.id ?? null) !== (this.seq?.id ?? null) || seq?.currentIndex !== this.seq?.currentIndex;
            this.seq = seq ? { ...seq } : null;
            if (changed) this.seqStartBeat = seq ? this._nowBeat() : null;
            if (this.active) this._schedule();
        });
        EventEmitter.on("foxdot_beat", (beat) => {
            this.beat = beat;
            this.beatAt = performance.now();
        });
        EventEmitter.on("foxdot_bpm", (bpm) => { const b = parseFloat(bpm); if (b > 0) this.bpm = b; });
        EventEmitter.on("foxdot_players", (players) => {
            const next = new Map();
            for (const p of players) next.set(p.player, p);
            const before = [...this.playing.keys()].sort().join();
            this.playing = next;
            if (this.active && before !== [...next.keys()].sort().join()) this._schedule();
            else if (this.active) this._paintLeds();
        });

        // raccourci global : capture pour passer avant CodeMirror
        document.addEventListener("keydown", (e) => {
            if (e.ctrlKey && e.altKey && !e.shiftKey && (e.key === "d" || e.key === "D")) {
                e.preventDefault();
                e.stopPropagation();
                this.toggle();
            }
        }, true);
    }

    _buildDom() {
        const host = document.getElementById("editor-container");
        const view = document.createElement("div");
        view.id = "daw-view";
        view.tabIndex = 0;
        view.innerHTML = `
            <div class="daw-toolbar">
                <button class="daw-btn daw-mode-btn" data-act="code" title="retour au code (Ctrl+Alt+D / Échap)">⇄ CODE</button>
                <div class="daw-group daw-transport">
                    <button class="daw-btn icon" data-act="play" id="dawPlay" title="jouer depuis la section sélectionnée, enchaîne les suivantes (Espace)">▶</button>
                    <button class="daw-btn icon" data-act="next" title="section suivante">⏭</button>
                    <button class="daw-btn icon" data-act="stop" title="tout arrêter (Clock.clear)">■</button>
                    <span class="daw-seq" id="dawSeq">—</span>
                </div>
                <div class="daw-group daw-globals">
                    <label class="daw-field">BPM <input class="daw-in" id="dawBpm" size="4"></label>
                    <label class="daw-field">SCALE <input class="daw-in" id="dawScale" size="10" list="dawScales"></label>
                    <label class="daw-field">ROOT <input class="daw-in" id="dawRoot" size="3"></label>
                </div>
                <datalist id="dawScales">${SCALES.map((s) => `<option value='"${s}"'>`).join("")}</datalist>
                <span class="daw-spacer"></span>
                <label class="daw-toggle daw-live" title="les modifications d'un joueur qui joue sont envoyées tout de suite">
                    <input type="checkbox" id="dawLive"><span>LIVE</span></label>
                <div class="daw-group">
                    <button class="daw-btn icon" data-act="zoomout" title="zoom − (Ctrl+molette)">−</button>
                    <button class="daw-btn icon" data-act="zoomin" title="zoom +">+</button>
                </div>
                <div class="daw-group">
                    <button class="daw-btn" data-act="addsec" title="nouvelle section après la sélection">+ section</button>
                    <button class="daw-btn" data-act="addtrack" title="nouveau joueur synth dans la section">+ synth</button>
                    <button class="daw-btn" data-act="adddrum" title="nouveau joueur play() dans la section">+ drums</button>
                </div>
            </div>
            <div class="daw-main">
                <div class="daw-arrange" id="dawArrange"></div>
                <div class="daw-insp-handle" id="dawInspHandle" title="glisser : largeur du panneau · double-clic : réinitialiser"></div>
                <div class="daw-inspector" id="dawInspector"></div>
            </div>
            <datalist id="dawSynths"></datalist>
            <datalist id="dawParams"></datalist>`;
        host.insertBefore(view, host.firstChild);
        this.view = view;
        this.arrange = view.querySelector("#dawArrange");
        this.insp = view.querySelector("#dawInspector");

        const w = localStorage.getItem(LS + "inspW");
        if (w) this.insp.style.width = w;

        const liveBox = view.querySelector("#dawLive");
        liveBox.checked = this.live;
        liveBox.addEventListener("change", () => {
            this.live = liveBox.checked;
            localStorage.setItem(LS + "live", this.live ? "1" : "0");
        });

        view.querySelector(".daw-toolbar").addEventListener("click", (e) => {
            const b = e.target.closest("[data-act]");
            if (b) this._toolbar(b.dataset.act);
        });

        for (const [id, key, code] of [["dawBpm", "bpm", (v) => `Clock.bpm = ${v}`], ["dawScale", "scale", (v) => `Scale.default = ${v}`], ["dawRoot", "root", (v) => `Root.default = ${v}`]]) {
            const inp = view.querySelector("#" + id);
            const commit = () => {
                const v = inp.value.trim();
                if (!v || !this.doc || v === this.doc.header[key]) return;
                this._setHeaderGlobal(key, code(v));
                this.api.evalCode(code(v));
            };
            inp.addEventListener("change", commit);
            inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { commit(); inp.blur(); } e.stopPropagation(); });
        }

        view.addEventListener("keydown", (e) => this._onKey(e));
        this.arrange.addEventListener("wheel", (e) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            this._zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15);
        }, { passive: false });

        this._wireArrange();
        this._wireInspResize();
        this.insp.addEventListener("focusout", () => {
            setTimeout(() => { if (this.active && this._inspDirty && !this.insp.contains(document.activeElement)) this._renderInspector(); }, 0);
        });
    }

    // ───────────────────────── bascule ─────────────────────────

    toggle() { this.active ? this.close() : this.open(); }

    open() {
        if (this.active) return;
        this.active = true;
        this._parse();
        this._selectFromCursor();
        document.body.classList.add("daw-active");
        this._fillDatalists();
        this._render();
        this.view.focus();
        this._loop();
    }

    close(line = null) {
        if (!this.active) return;
        this.active = false;
        document.body.classList.remove("daw-active");
        cancelAnimationFrame(this._raf);
        this._raf = null;
        const target = line ?? this._selectedLine();
        // unlink the inspector's sub-editors: linked docs left behind kept receiving (and
        // highlighting) every edit of the shared doc until DAW mode was opened again.
        // The inspector's HTML stays (scroll kept per target); open() renders it anew.
        this._teardownSubs();
        this.editor.refresh();
        if (target != null && target >= 0) {
            this.editor.setCursor({ line: target, ch: 0 });
            this.editor.scrollIntoView({ line: target, ch: 0 }, 200);
        }
        this.editor.focus();
    }

    _selectFromCursor() {
        const cur = this.editor.getCursor().line;
        const secs = this.doc.sections;
        let sec = secs.length && cur < secs[0].line && this.doc.header.end >= 0 ? -1 : 0;
        for (const s of secs) if (s.line <= cur) sec = s.index;
        const p = M.parsePlayerLine(this.lines[cur] || "");
        const m = (this.lines[cur] || "").trim().match(/^([a-zA-Z]\d+|[a-zA-Z]{2})\s*[.>]/);
        this.sel = { sec, track: p ? p.player : m ? m[1] : null };
    }

    _selectedLine() {
        if (this.sel.sec < 0) return 0;
        const sec = this.doc?.sections[this.sel.sec];
        if (!sec) return null;
        const base = Math.max(0, sec.line);
        if (!this.sel.track) return base;
        const cell = this._cell(this.sel.sec, this.sel.track);
        return cell && cell.line >= 0 ? cell.line : base;
    }

    // ───────────────────────── modèle ─────────────────────────

    _parse() {
        this.lines = this.editor.getValue().split("\n");
        this.doc = M.parseDocument(this.lines);
        this._sortTracks();
        const n = this.doc.sections.length;
        if (this.sel.sec >= n) this.sel.sec = Math.max(0, n - 1);
        if (this.sel.track && !this.doc.tracks.some((t) => t.name === this.sel.track)) this.sel.track = null;
        for (const k of [...this.msel]) {
            const [ms, mt] = k.split("\t");
            if (+ms >= n || !this.doc.tracks.some((t) => t.name === mt)) this.msel.delete(k);
        }
        if (this.msel.size < 2) this.msel.clear();
    }

    // ───────────────────────── sélection multiple ─────────────────────────

    _mkey(sec, track) { return `${sec}\t${track}`; }
    _isMulti() { return this.msel.size > 1; }

    /** Blocs sélectionnés [{sec, track}] : la sélection multiple, sinon le bloc courant. */
    _selCells() {
        if (this._isMulti()) return [...this.msel].map((k) => { const [a, t] = k.split("\t"); return { sec: +a, track: t }; });
        return this.sel.track && this.sel.sec >= 0 ? [{ ...this.sel }] : [];
    }

    _clearMulti() { this.msel.clear(); }

    /** Ctrl+clic : ajoute / retire un bloc. */
    _toggleMulti(sec, track) {
        if (!this.msel.size && this.sel.track && this.sel.sec >= 0) this.msel.add(this._mkey(this.sel.sec, this.sel.track));
        const k = this._mkey(sec, track);
        if (this.msel.has(k) && this.msel.size > 1) this.msel.delete(k);
        else this.msel.add(k);
        this.sel = { sec, track };
        this._anchor = { sec, track };
        if (this.msel.size < 2) { const only = [...this.msel][0]; this.msel.clear(); if (only) { const [a, t] = only.split("\t"); this.sel = { sec: +a, track: t }; } }
        this._afterMulti();
    }

    /** Maj+clic : rectangle de blocs entre le point de départ et le bloc cliqué (ordre d'affichage des pistes). */
    _rangeMulti(sec, track) {
        const a = this._anchor || (this.sel.track ? { ...this.sel } : { sec, track });
        const names = this.doc.tracks.map((t) => t.name);
        const [t0, t1] = [names.indexOf(a.track), names.indexOf(track)].sort((x, y) => x - y);
        const [s0, s1] = [a.sec, sec].sort((x, y) => x - y);
        this.msel.clear();
        for (let i = s0; i <= s1; i++) for (let t = Math.max(0, t0); t <= t1; t++) this.msel.add(this._mkey(i, names[t]));
        this._anchor = a;
        this.sel = { sec, track };
        if (this.msel.size < 2) this.msel.clear();
        this._afterMulti();
    }

    /** Ctrl+A : tous les blocs écrits de la section ; Ctrl+Maj+A : de tout le document. */
    _selectAll(whole) {
        this.msel.clear();
        for (const [k, c] of Object.entries(this.doc.cells)) {
            const [a] = k.split(":");
            if (c.line < 0 || (!whole && +a !== this.sel.sec)) continue;
            this.msel.add(this._mkey(+a, k.slice(a.length + 1)));
        }
        if (this.msel.size < 2) {
            const only = [...this.msel][0];
            this.msel.clear();
            if (only) { const [a, t] = only.split("\t"); this.sel = { sec: +a, track: t }; }
        }
        this._afterMulti();
    }

    _afterMulti() {
        this._renderArrange();
        this._renderInspector();
        this.view.focus({ preventScroll: true });
    }

    /** Lignes (définition + lignes en plus) des blocs sélectionnés, sans doublon, du bas vers le haut. */
    _multiLines(cells, { extra = true } = {}) {
        const set = new Set();
        for (const { sec, track } of cells) {
            const c = this._cell(sec, track);
            if (!c) continue;
            if (c.line >= 0) set.add(c.line);
            if (extra) for (const l of c.extra) set.add(l);
        }
        return [...set].sort((a, b) => b - a);
    }

    _multiDelete() {
        const lines = this._multiLines(this._selCells());
        if (!lines.length) return;
        this._apply(lines.flatMap((l) => M.opDeleteLine(l)));
        this._clearMulti();
        this._schedule();
    }

    /** S sur plusieurs blocs : s'il y a au moins un bloc qui joue, on arrête tout ; sinon on réactive tout. */
    _multiStop() {
        const cells = this._selCells().map((x) => ({ ...x, c: this._cell(x.sec, x.track) }));
        const anyPlays = cells.some((x) => x.c && (x.c.state === "def" || x.c.state === "carry"));
        const ops = [];
        for (const { sec, track, c } of cells) {
            if (anyPlays) {
                if (c?.state === "def") ops.push(...(c.multiline ? this._opStopLines(c) : M.opToggleStop(this.lines, c.line)));
                else if (c?.state === "carry") ops.push(...M.opInsertInSection(this.lines, this.doc.sections[sec], `${track}.stop()`));
            } else if (c?.state === "stop" && c.parsed) ops.push(...M.opToggleStop(this.lines, c.line));
        }
        this._apply(ops);
    }

    _multiEval() {
        const lines = [];
        for (const { sec, track } of this._selCells()) {
            const c = this._cell(sec, track);
            if (c && c.state === "def") lines.push(c.line, ...c.extra);
        }
        if (!lines.length) return;
        this.api.evalCode([...new Set(lines)].sort((a, b) => a - b).map((l) => this.lines[l]).join("\n"));
        for (const { sec, track } of this._selCells()) this._flash(sec, track);
    }

    /** Presse-papiers : définitions des blocs, positions relatives (section, piste) au coin haut-gauche. */
    _copySel() {
        const names = this.doc.tracks.map((t) => t.name);
        const cells = this._selCells().map((x) => ({ ...x, c: this._cell(x.sec, x.track) })).filter((x) => x.c?.state === "def");
        if (!cells.length) return false;
        const s0 = Math.min(...cells.map((x) => x.sec));
        const t0 = Math.min(...cells.map((x) => names.indexOf(x.track)));
        this.clip = {
            track: cells.length === 1 ? cells[0].track : `${cells.length} blocs`,
            text: this.lines[cells[0].c.line],
            items: cells.map((x) => ({ ds: x.sec - s0, dt: names.indexOf(x.track) - t0, track: x.track, text: this._defText(x.c) })),
        };
        return true;
    }

    /**
     * Pose des définitions à partir d'un bloc de destination.
     * Une seule piste dans le lot → elle suit la piste visée ; plusieurs → chacune garde son joueur.
     * move : lignes source à supprimer (une cible qui est aussi une source est réécrite, pas supprimée).
     */
    _placeItems(items, dst, { remove = [] } = {}) {
        const names = this.doc.tracks.map((t) => t.name);
        const oneTrack = new Set(items.map((x) => x.track)).size === 1;
        const del = new Set(remove);
        const ops = [];
        const placed = [];
        const inserts = new Map();     // section → lignes à ajouter, dans l'ordre du lot
        const t0 = names.indexOf(dst.track);
        for (const it of items) {
            const sec = dst.sec + it.ds;
            if (!this.doc.sections[sec] || this.doc.sections[sec].free !== this.doc.sections[dst.sec].free) continue;
            const track = oneTrack ? dst.track : it.dtrack != null ? names[t0 + it.dtrack] : it.track;
            if (!track) continue;
            const p = M.parsePlayerLine(it.text);
            if (!p) continue;
            const text = M.formatPlayerLine({ ...p, indent: "", prefix: "", player: track });
            const c = this._cell(sec, track);
            if (c && c.line >= 0) { ops.push(...M.opSetLine(c.line, text)); del.delete(c.line); }
            else { if (!inserts.has(sec)) inserts.set(sec, []); inserts.get(sec).push(text); }
            placed.push(this._mkey(sec, track));
        }
        for (const [sec, texts] of inserts) ops.push(...M.opInsertInSection(this.lines, this.doc.sections[sec], texts));
        for (const l of del) ops.push(...M.opDeleteLine(l));
        if (!placed.length) return;
        this._apply(ops);
        this.msel = new Set(placed.length > 1 ? placed : []);
        this._renderArrange();
        this._renderInspector();
    }

    /** Ctrl+D sur plusieurs blocs : copie le lot juste après lui (décalé de sa largeur en sections). */
    _multiDup() {
        if (!this._copySel()) return;
        const items = this.clip.items;
        const cells = this._selCells();
        const s1 = Math.max(...cells.map((x) => x.sec));
        const names = this.doc.tracks.map((t) => t.name);
        const t0 = Math.min(...items.map((x) => names.indexOf(x.track)));
        this._placeItems(items.map((x) => ({ ...x, dtrack: x.dt })), { sec: s1 + 1, track: names[t0] });
    }


    _cell(sec, track) { return this.doc.cells[`${sec}:${track}`] || null; }

    /** Texte d'une définition sur une ligne (un appel sur plusieurs lignes est réuni). */
    _defText(c) {
        return c.multiline ? M.formatPlayerLine({ ...c.parsed, indent: "", prefix: "" }) : this.lines[c.line];
    }

    /** Toutes les lignes de l'appel joueur (1re + lignes de continuation). */
    _defLines(c) { return c.line < 0 ? [] : [c.line, ...(c.multiline || [])]; }

    // ordre des pistes : préférence d'affichage (localStorage), le code n'est pas réordonné.
    // Les joueurs inconnus de l'ordre gardent leur ordre d'apparition, après les autres.
    _trackOrder() {
        try { return JSON.parse(localStorage.getItem(LS + "order")) || []; } catch { return []; }
    }

    _sortTracks() {
        const ord = this._trackOrder();
        if (!ord.length) return;
        const rank = new Map(ord.map((n, i) => [n, i]));
        this.doc.tracks = this.doc.tracks
            .map((t, i) => ({ t, r: rank.has(t.name) ? rank.get(t.name) : ord.length + i }))
            .sort((a, b) => a.r - b.r)
            .map((x) => x.t);
    }

    _setTrackOrder(names) {
        // on garde aussi les noms absents du document courant (autre morceau, piste commentée)
        const rest = this._trackOrder().filter((n) => !names.includes(n));
        localStorage.setItem(LS + "order", JSON.stringify([...names, ...rest].slice(0, 200)));
        this._sortTracks();
        this._renderArrange();
    }

    _moveTrack(name, to) {
        const names = this.doc.tracks.map((t) => t.name).filter((n) => n !== name);
        names.splice(Math.max(0, Math.min(names.length, to)), 0, name);
        this._setTrackOrder(names);
    }

    _resetTrackOrder() {
        localStorage.removeItem(LS + "order");
        this._parse();
        this._renderArrange();
    }

    /** Dernière définition du joueur avant (ou dans) la section `sec`. */
    _lastDef(sec, track) {
        for (let i = sec; i >= 0; i--) {
            const c = this._cell(i, track);
            if (c && c.state === "def") return { sec: i, cell: c };
        }
        for (let i = sec + 1; i < this.doc.sections.length; i++) {
            const c = this._cell(i, track);
            if (c && c.state === "def") return { sec: i, cell: c };
        }
        return null;
    }

    _activeSecIdx() {
        if (!this.seq || !this.doc) return -1;
        const ci = this.seq.currentIndex;
        if (this.doc.sections[ci]?.name === this.seq.name) return ci;
        return this.doc.sections.findIndex((s) => s.name === this.seq.name);
    }

    _nowBeat() {
        if (!this.beatAt) return this.beat;
        return this.beat + ((performance.now() - this.beatAt) / 60000) * this.bpm;
    }

    // ───────────────────────── écriture ─────────────────────────

    _apply(ops, { merge = false } = {}) {
        if (!ops || !ops.length) return;
        const cm = this.editor;
        // "+…" : CodeMirror fusionne dans un seul pas d'annulation (glisser) ; sinon un pas par geste
        const origin = merge ? "+dawdrag" : "daw";
        // de bas en haut ; à ligne égale, remplacer/supprimer la ligne avant d'insérer au-dessus d'elle
        const sorted = [...ops].sort((a, b) => b.from - a.from || (b.to - b.from) - (a.to - a.from));
        cm.operation(() => {
            for (const op of sorted) {
                const n = cm.lineCount();
                const text = op.text;
                if (op.from === op.to) {
                    if (op.from < n) cm.replaceRange(text.join("\n") + "\n", { line: op.from, ch: 0 }, undefined, origin);
                    else cm.replaceRange("\n" + text.join("\n"), { line: n - 1, ch: cm.getLine(n - 1).length }, undefined, origin);
                } else if (op.to < n) {
                    cm.replaceRange(text.length ? text.join("\n") + "\n" : "", { line: op.from, ch: 0 }, { line: op.to, ch: 0 }, origin);
                } else {
                    const endPos = { line: n - 1, ch: cm.getLine(n - 1).length };
                    if (!text.length && op.from > 0) {
                        cm.replaceRange("", { line: op.from - 1, ch: cm.getLine(op.from - 1).length }, endPos, origin);
                    } else {
                        cm.replaceRange(text.join("\n"), { line: op.from, ch: 0 }, endPos, origin);
                    }
                }
            }
        });
        this._parse();
        this._schedule();
    }

    /** Réécrit une ligne joueur ; l'envoie à FoxDot si LIVE et que le joueur joue. */
    _writePlayer(lineIdx, parsed, { throttle = false } = {}) {
        const text = M.formatPlayerLine(parsed);
        if (this.lines[lineIdx] === text) return;
        this._apply(M.opSetLine(lineIdx, text), { merge: throttle });
        this._maybeLiveEval(parsed.player, this.sel.sec, text, throttle);
    }

    _maybeLiveEval(player, secIdx, text, throttle) {
        if (!this.live) return;
        const act = this._activeSecIdx();
        const audible = this.playing.has(player);
        if (!(audible && (act < 0 || act === secIdx))) return;
        if (!throttle) return this.api.evalCode(text);
        clearTimeout(this._evalTimers[player]);
        this._evalTimers[player] = setTimeout(() => this.api.evalCode(text), 90);
    }

    _setHeaderGlobal(key, code) {
        const h = this.doc.header;
        const lineIdx = h[key + "Line"];
        if (lineIdx >= 0) this._apply(M.opSetLine(lineIdx, code));
        else {
            const at = this.doc.sections.length ? this.doc.sections[0].line : this.lines.length;
            this._apply([{ from: at, to: at, text: [code] }]);
        }
    }

    // ───────────────────────── rendu ─────────────────────────

    _schedule() {
        if (this._pending) return;
        this._pending = true;
        requestAnimationFrame(() => {
            this._pending = false;
            if (!this.active) return;
            this._parse();
            this._render();
        });
    }

    _render() {
        this._renderToolbar();
        this._renderArrange();
        this._renderInspector();
    }

    _renderToolbar() {
        const h = this.doc.header;
        // valeur entière visible (expression comme lininf(120, 170, 128) : le champ s'élargit)
        const set = (id, v) => {
            const el = this.view.querySelector("#" + id);
            if (document.activeElement === el) return;
            el.value = v ?? "";
            el.size = Math.max(4, Math.min(22, String(v ?? "").length + 1));
            el.title = v ?? "";
        };
        set("dawBpm", h.bpm);
        set("dawScale", h.scale);
        set("dawRoot", h.root);
        if (h.bpm && !isNaN(parseFloat(h.bpm)) && !this.beatAt) this.bpm = parseFloat(h.bpm);
        const seqEl = this.view.querySelector("#dawSeq");
        seqEl.textContent = this.seq ? `● ${this.seq.name}` : this.doc?.free ? "libre" : "—";
        seqEl.classList.toggle("on", !!this.seq);
        this.view.querySelector("#dawPlay").classList.toggle("on", !!this.seq || (this.doc?.free && this.playing.size > 0));
    }

    _secWidth(s) {
        if (s.type === "end" || s.type === "clear" || s.type === "endfade") return Math.max(64, (s.beats || 0) * this.pxPerBeat);
        if (s.type === "loop") return 58;
        if (s.free) return Math.max(280, (this.arrange.clientWidth || 900) - 170);
        return Math.max(54, (s.beats ?? 16) * this.pxPerBeat);
    }

    _renderArrange() {
        const { sections, tracks } = this.doc;
        const scroll = { l: this.arrange.scrollLeft, t: this.arrange.scrollTop };
        if (!sections.length) {
            this.arrange.innerHTML = `<div class="daw-empty">
                <p>Aucune section <code>#@</code> dans le document.</p>
                <p>Le mode DAW range le code en sections : <code>#@intro(16)</code>, <code>#@drop(32)</code>…</p>
                <button class="daw-btn" data-act="addsec">+ créer une première section</button></div>`;
            this.arrange.querySelector("[data-act]").onclick = () => this._toolbar("addsec");
            return;
        }
        const act = this._activeSecIdx();
        let x = 0;
        const cols = sections.map((s) => { const w = this._secWidth(s); const c = { x, w }; x += w; return c; });
        this._cols = cols;
        const totalW = x;
        let html = `<div class="daw-grid" style="width:${totalW + 150}px;--ppb:${this.pxPerBeat}px">`;
        // fond de colonnes : traits de mesure (4 temps) propres à chaque section
        sections.forEach((s, i) => {
            const c = cols[i];
            html += `<div class="daw-colbg t-${s.type}${i === this.sel.sec ? " sel" : ""}${i === act ? " playing" : ""}" style="left:${150 + c.x}px;width:${c.w}px"></div>`;
        });

        // en-tête des sections
        html += `<div class="daw-row daw-head"><div class="daw-th daw-corner${this.sel.sec < 0 ? " sel" : ""}" data-header title="en-tête du document (code avant la 1re section)">${this.doc.free ? "code libre" : "en-tête"} · ${esc(this.doc.tracks.length)} joueurs${this.doc.free ? "" : ` · ${M.totalBeats(this.doc)} beats`}</div><div class="daw-lane">`;
        sections.forEach((s, i) => {
            const c = cols[i];
            const badges = [];
            if (s.globals.bpm) badges.push(`♩${esc(s.globals.bpm)}`);
            if (s.globals.root) badges.push(`R ${esc(s.globals.root.replace(/["']/g, ""))}`);
            if (s.globals.scale) badges.push(esc(s.globals.scale.replace(/["']/g, "")));
            if (s.globals.clear != null) badges.push("clear");
            const beats = s.free ? "libre" : s.type === "loop" ? `↺ ${s.tag.targets.join(" ") || "début"}` : s.beats != null ? `${M.fmtNum(s.beats)}` : "∞";
            const cls = ["daw-sec", `t-${s.type}`, i === act ? "playing" : "", i === this.sel.sec && !this.sel.track ? "sel" : i === this.sel.sec ? "selcol" : "", s.beats == null && s.type === "section" ? "open" : ""].join(" ");
            html += `<div class="${cls}" data-sec="${i}" style="left:${c.x}px;width:${c.w}px" title="${s.free ? "code libre (aucune section #@)" : esc(this.lines[s.line].trim())}\nclic : sélectionner · double-clic : aller au code · ▶ : jouer d'ici">
                <button class="daw-sec-play" data-play="${i}">▶</button>
                <span class="daw-sec-name">${esc(s.name)}</span>
                <span class="daw-sec-beats">${beats}${badges.length ? ` <span class="daw-sec-badges">${badges.join(" · ")}</span>` : ""}</span>
                ${s.type === "section" && s.beats != null ? `<span class="daw-sec-resize" data-resize="${i}" title="glisser : durée (Maj : au beat près)"></span>` : ""}
            </div>`;
        });
        html += `<div class="daw-playhead" id="dawPlayhead"></div></div></div>`;

        // pistes
        tracks.forEach((t) => {
            const col = trackColor(t.name);
            const pl = this.playing.get(t.name);
            html += `<div class="daw-row" data-track="${esc(t.name)}" style="--tc:${col}">
                <div class="daw-th${this.sel.track === t.name ? " sel" : ""}" data-trackhead="${esc(t.name)}">
                    <span class="daw-led${pl ? " on" : ""}" data-led="${esc(t.name)}"></span>
                    <span class="daw-tname">${esc(t.name)}</span>
                    <span class="daw-tsynth">${esc(t.synth || "")}</span>
                    <button class="daw-tbtn${this.muted.has(t.name) ? " on" : ""}" data-mute="${esc(t.name)}" title="mute (amplify)">M</button>
                    <button class="daw-tbtn${pl?.solo ? " on" : ""}" data-solo="${esc(t.name)}" title="solo">S</button>
                </div><div class="daw-lane">`;
            sections.forEach((s, i) => {
                const c = cols[i];
                const cell = this._cell(i, t.name);
                const multi = this._isMulti();
                const sel = multi ? this.msel.has(this._mkey(i, t.name)) : this.sel.sec === i && this.sel.track === t.name;
                const base = `data-sec="${i}" data-cell="${esc(t.name)}" style="left:${c.x}px;width:${c.w}px"${multi && sel ? ' data-msel="1"' : ""}`;
                if (!cell) {
                    html += `<div class="daw-cell empty${sel ? " sel" : ""}" ${base}></div>`;
                } else if (cell.state === "def") {
                    const p = cell.parsed;
                    html += `<div class="daw-cell def${sel ? " sel" : ""}${i === act ? " playing" : ""}${cell.multiline ? " multi" : ""}" ${base} draggable="true" title="${esc(this._defText(cell).trim())}${cell.multiline ? `\n(${cell.multiline.length + 1} lignes)` : ""}">
                        <span class="daw-clip-name">${esc(p.synth)}</span>${this._miniPreview(p, c.w)}${cell.extra.length ? `<span class="daw-clip-extra">+${cell.extra.length}</span>` : ""}</div>`;
                } else if (cell.state === "carry") {
                    html += `<div class="daw-cell carry${sel ? " sel" : ""}" ${base} title="continue depuis une section précédente${cell.extra.length ? " (+ modifs)" : ""}">${cell.extra.length ? `<span class="daw-clip-extra">+${cell.extra.length}</span>` : ""}</div>`;
                } else {
                    html += `<div class="daw-cell stop${sel ? " sel" : ""}" ${base} title="${cell.line >= 0 ? esc(this.lines[cell.line].trim()) : "arrêté"}"><span>■</span></div>`;
                }
            });
            html += `</div></div>`;
        });
        html += `<div class="daw-row daw-addrow"><div class="daw-th"><button class="daw-btn" data-act="addtrack">+ synth</button><button class="daw-btn" data-act="adddrum">+ drums</button></div><div class="daw-lane"></div></div>`;
        html += `</div>`;
        const hadFocus = this.view.contains(document.activeElement);
        this.arrange.innerHTML = html;
        if (hadFocus && !this.view.contains(document.activeElement)) this.view.focus({ preventScroll: true });
        this.arrange.scrollLeft = scroll.l;
        this.arrange.scrollTop = scroll.t;
        this._playhead = this.arrange.querySelector("#dawPlayhead");
        this.arrange.querySelectorAll(".daw-addrow [data-act]").forEach((b) => (b.onclick = () => this._toolbar(b.dataset.act)));
    }

    /** Aperçu dans le bloc : pas de batterie ou points de hauteur. */
    _miniPreview(p, w) {
        const raw = M.getArg(p, 0);
        const first = M.splitHead(raw).head; // `P[..].stutter(2)` → aperçu de P[..]
        if (p.synth === "play") {
            const d = M.parseDrumString(first);
            if (d) return `<span class="daw-mini-drum">${esc(d.steps.map((x) => (x.length > 1 && !M.isDrumGroup(x) ? x[0] : M.isDrumGroup(x) ? (M.drumChars(x)[0] || ".") : x)).join("").slice(0, Math.floor(w / 6)))}</span>`;
            return `<span class="daw-mini-drum">${esc((raw || "").slice(0, Math.floor(w / 6)))}</span>`;
        }
        const deg = M.parseDegrees(first || "0");
        if (!deg) return `<span class="daw-mini-txt">${esc((raw || "").slice(0, Math.floor(w / 7)))}</span>`;
        const flat = deg.steps.flatMap(M.degNotes);
        if (!flat.length) return "";
        const lo = Math.min(...flat), hi = Math.max(...flat);
        const span = Math.max(1, hi - lo);
        const n = deg.steps.length;
        const usable = Math.max(1, w - 8);
        let dots = "";
        deg.steps.forEach((s, k) => {
            for (const d of M.degNotes(s)) {
                const left = 4 + (k / n) * usable;
                const top = 78 - ((d - lo) / span) * 50;
                dots += `<i style="left:${left}px;top:${top}%;width:${Math.max(2, usable / n - 1)}px"></i>`;
            }
        });
        return `<span class="daw-mini-notes">${dots}</span>`;
    }

    _paintLeds() {
        this.arrange.querySelectorAll("[data-led]").forEach((el) => el.classList.toggle("on", this.playing.has(el.dataset.led)));
    }

    _loop() {
        const tick = () => {
            if (!this.active) return;
            this._raf = requestAnimationFrame(tick);
            this._tickGrid();
            const ph = this._playhead;
            if (!ph || !this._cols) return;
            if (this.doc?.free) {
                if (!this.playing.size || !this._cols[0]) { ph.style.display = "none"; return; }
                const c = this._cols[0];
                ph.style.display = "block";
                ph.style.left = `${c.x + (((this._nowBeat() % 16) + 16) % 16) / 16 * c.w}px`;
                return;
            }
            const act = this._activeSecIdx();
            if (act < 0 || !this._cols[act] || this.seqStartBeat == null) { ph.style.display = "none"; return; }
            const sec = this.doc.sections[act];
            const c = this._cols[act];
            const beats = sec.beats || 16;
            let frac = (this._nowBeat() - this.seqStartBeat) / beats;
            frac = sec.beats ? Math.min(1, Math.max(0, frac)) : ((frac % 1) + 1) % 1;
            ph.style.display = "block";
            ph.style.left = `${c.x + frac * c.w}px`;
        };
        tick();
    }

    // repère de pas dans la grille de l'inspecteur : pas courant estimé depuis le temps
    // global (FoxDot cale les joueurs sur la mesure), avec les dur du joueur
    _tickGrid() {
        const g = this._gridClock;
        let step = -1;
        if (g && this.playing.has(g.track)) {
            if (!g.ev) {
                // une période complète = ppcm(pas, longueur de dur), bornée
                const dl = g.durs.length;
                let L = g.n;
                while (L % dl && L < 512) L += g.n;
                let t = 0;
                g.ev = [];
                for (let k = 0; k < L; k++) { g.ev.push(t); t += g.durs[k % dl]; }
                g.T = t;
            }
            if (g.T > 0) {
                const t = ((this._nowBeat() % g.T) + g.T) % g.T;
                let k = g.ev.length - 1;
                while (k > 0 && g.ev[k] > t) k--;
                step = k % g.n;
            }
        }
        if (step === this._gridStep) return;
        this._gridStep = step;
        this.insp.querySelectorAll(".daw-pattern .now").forEach((x) => x.classList.remove("now"));
        if (step < 0) return;
        this.insp.querySelectorAll(`.daw-pattern [data-step="${step}"], .daw-pattern [data-i="${step}"], .daw-pattern [data-vi="${step}"], .daw-pattern [data-di="${step}"]`).forEach((x) => x.classList.add("now"));
    }

    // ───────────────────────── arrangement : souris ─────────────────────────

    _wireArrange() {
        const a = this.arrange;
        a.addEventListener("contextmenu", (e) => {
            const items = this._contextItems(e.target);
            if (!items) return;
            e.preventDefault();
            this._menu(e.clientX, e.clientY, items);
        });
        a.addEventListener("click", (e) => {
            if (this._noClick) return;
            const play = e.target.closest("[data-play]");
            if (play) { this.sel = { sec: +play.dataset.play, track: null }; this._playFrom(+play.dataset.play); return; }
            const mute = e.target.closest("[data-mute]");
            if (mute) return this._toggleMute(mute.dataset.mute);
            const solo = e.target.closest("[data-solo]");
            if (solo) return this._toggleSolo(solo.dataset.solo);
            if (e.target.closest("[data-header]")) { this._select(-1, null); return; }
            const th = e.target.closest("[data-trackhead]");
            if (th) { this._select(this.sel.sec, th.dataset.trackhead); return; }
            const cell = e.target.closest("[data-cell]");
            if (cell) {
                const cs = +cell.dataset.sec, ct = cell.dataset.cell;
                if (e.ctrlKey || e.metaKey) return this._toggleMulti(cs, ct);
                if (e.shiftKey) return this._rangeMulti(cs, ct);
                this._anchor = { sec: cs, track: ct };
                this._select(cs, ct);
                return;
            }
            const sec = e.target.closest(".daw-sec");
            if (sec) this._select(+sec.dataset.sec, null);
        });
        a.addEventListener("dblclick", (e) => {
            const th = e.target.closest("[data-trackhead]");
            if (th && !e.target.closest("button")) return this._renameTrack(th.dataset.trackhead);
            const cell = e.target.closest("[data-cell]");
            if (cell) {
                const c = this._cell(+cell.dataset.sec, cell.dataset.cell);
                if (c && c.line >= 0) return this.close(c.line);
                if (!c || c.state !== "def") { this._select(+cell.dataset.sec, cell.dataset.cell); return this._fillCell(); }
            }
            const sec = e.target.closest(".daw-sec");
            if (sec && !e.target.closest("[data-play]")) this.close(Math.max(0, this.doc.sections[+sec.dataset.sec].line));
        });

        // glisser-déposer des blocs (Alt / Ctrl = copier)
        a.addEventListener("dragstart", (e) => {
            const cell = e.target.closest(".daw-cell.def");
            if (!cell) return;
            this._drag = { sec: +cell.dataset.sec, track: cell.dataset.cell };
            // un bloc de la sélection multiple emmène tout le lot
            if (this._isMulti() && this.msel.has(this._mkey(this._drag.sec, this._drag.track))) {
                const names = this.doc.tracks.map((t) => t.name);
                const ti = names.indexOf(this._drag.track);
                const cells = this._selCells().map((x) => ({ ...x, c: this._cell(x.sec, x.track) })).filter((x) => x.c?.state === "def");
                this._drag.items = cells.map((x) => ({ ds: x.sec - this._drag.sec, dtrack: names.indexOf(x.track) - ti, track: x.track, text: this._defText(x.c), lines: this._defLines(x.c) }));
            }
            e.dataTransfer.effectAllowed = "copyMove";
            e.dataTransfer.setData("text/plain", this.lines[this._cell(this._drag.sec, this._drag.track).line]);
        });
        a.addEventListener("dragover", (e) => {
            const cell = e.target.closest("[data-cell]");
            if (!cell || !this._drag) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = e.altKey || e.ctrlKey ? "copy" : "move";
            a.querySelectorAll(".drop").forEach((el) => el.classList.remove("drop"));
            cell.classList.add("drop");
        });
        a.addEventListener("dragleave", (e) => e.target.closest?.("[data-cell]")?.classList.remove("drop"));
        a.addEventListener("drop", (e) => {
            const cell = e.target.closest("[data-cell]");
            if (!cell || !this._drag) return;
            e.preventDefault();
            const src = this._drag;
            this._drag = null;
            const dst = { sec: +cell.dataset.sec, track: cell.dataset.cell };
            if (src.sec === dst.sec && src.track === dst.track) return this._schedule();
            const copy = e.altKey || e.ctrlKey;
            if (src.items) return this._placeItems(src.items, dst, { remove: copy ? [] : src.items.flatMap((x) => x.lines) });
            this._copyCell(src, dst, !copy);
        });
        a.addEventListener("dragend", () => { this._drag = null; a.querySelectorAll(".drop").forEach((el) => el.classList.remove("drop")); });

        // redimensionner une section (durée en beats)
        // glisser un nom de piste pour la déplacer (ordre d'affichage)
        a.addEventListener("mousedown", (e) => {
            const th = e.target.closest("[data-trackhead]");
            if (!th || e.button !== 0 || e.target.closest("button")) return;
            const name = th.dataset.trackhead;
            const y0 = e.clientY;
            let mark = null, to = -1;
            const rows = () => [...a.querySelectorAll(".daw-row[data-track]")];
            const move = (ev) => {
                if (!mark && Math.abs(ev.clientY - y0) < 5) return;
                if (!mark) {
                    mark = document.createElement("div");
                    mark.className = "daw-dropline";
                    (a.querySelector(".daw-grid") || a).appendChild(mark);
                    th.closest(".daw-row").classList.add("dragging");
                    document.body.classList.add("daw-resizing");
                }
                const rs = rows();
                to = rs.length;
                for (let k = 0; k < rs.length; k++) {
                    const r = rs[k].getBoundingClientRect();
                    if (ev.clientY < r.top + r.height / 2) { to = k; break; }
                }
                const ref = rs[Math.min(to, rs.length - 1)].getBoundingClientRect();
                const host = mark.parentElement.getBoundingClientRect();
                mark.style.top = `${(to < rs.length ? ref.top : ref.bottom) - host.top - 1}px`;
            };
            const up = () => {
                document.removeEventListener("mousemove", move);
                document.removeEventListener("mouseup", up);
                if (!mark) return;
                mark.remove();
                document.body.classList.remove("daw-resizing");
                this._noClick = true;
                setTimeout(() => (this._noClick = false), 0);
                const from = this.doc.tracks.findIndex((t) => t.name === name);
                this._moveTrack(name, to > from ? to - 1 : to);
            };
            document.addEventListener("mousemove", move);
            document.addEventListener("mouseup", up);
        });
        a.addEventListener("mousedown", (e) => {
            const r = e.target.closest("[data-resize]");
            if (!r) return;
            e.preventDefault();
            e.stopPropagation();
            const sec = this.doc.sections[+r.dataset.resize];
            const el = r.parentElement;
            const x0 = e.clientX, b0 = sec.beats;
            let beats = b0;
            const move = (ev) => {
                const snap = ev.shiftKey ? 1 : 4;
                beats = Math.max(snap, Math.round((b0 + (ev.clientX - x0) / this.pxPerBeat) / snap) * snap);
                el.style.width = `${Math.max(54, beats * this.pxPerBeat)}px`;
                el.querySelector(".daw-sec-beats").textContent = beats;
            };
            const up = () => {
                document.removeEventListener("mousemove", move);
                document.removeEventListener("mouseup", up);
                if (beats !== b0) this._apply(M.opSetTag(sec, { beats }));
                else this._schedule();
            };
            document.addEventListener("mousemove", move);
            document.addEventListener("mouseup", up);
        });
    }

    _select(sec, track) {
        this.msel.clear();
        this.sel = { sec, track };
        this._renderArrange();
        this._renderInspector();
        this.view.focus({ preventScroll: true });
    }

    // ───────────────────────── menu contextuel ─────────────────────────

    /** Ouvre un menu (items : {label, key?, fn, danger?, off?} ou "-"). */
    _menu(x, y, items) {
        this._closeMenu();
        const m = document.createElement("div");
        m.className = "daw-menu";
        m.innerHTML = items.map((it, i) => it === "-" ? `<div class="daw-menu-sep"></div>`
            : `<button class="daw-menu-it${it.danger ? " danger" : ""}" data-i="${i}"${it.off ? " disabled" : ""}><span>${esc(it.label)}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ""}</button>`).join("");
        this.view.appendChild(m);
        const r = m.getBoundingClientRect(), vr = this.view.getBoundingClientRect();
        m.style.left = `${Math.min(x, window.innerWidth - r.width - 4) - vr.left}px`;
        m.style.top = `${Math.min(y, window.innerHeight - r.height - 4) - vr.top}px`;
        m.addEventListener("click", (e) => {
            const b = e.target.closest("[data-i]");
            if (!b) return;
            this._closeMenu();
            items[+b.dataset.i].fn();
        });
        this._menuEl = m;
        const off = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !m.contains(e.target)) { e.type === "keydown" && e.stopPropagation(); this._closeMenu(); } };
        this._menuOff = off;
        setTimeout(() => { document.addEventListener("mousedown", off, true); document.addEventListener("keydown", off, true); this.arrange.addEventListener("scroll", off, { once: true }); }, 0);
    }

    _closeMenu() {
        if (!this._menuEl) return;
        this._menuEl.remove();
        this._menuEl = null;
        document.removeEventListener("mousedown", this._menuOff, true);
        document.removeEventListener("keydown", this._menuOff, true);
        this.view.focus({ preventScroll: true });
    }

    _contextItems(target) {
        const th = target.closest("[data-trackhead]");
        if (th) {
            const t = th.dataset.trackhead;
            this._select(this.sel.sec < 0 ? 0 : this.sel.sec, t);
            const idx = this.doc.tracks.findIndex((x) => x.name === t);
            return [
                { label: `mute ${t}`, fn: () => this._toggleMute(t) },
                { label: `solo ${t}`, fn: () => this._toggleSolo(t) },
                "-",
                { label: "renommer partout…", fn: () => this._renameTrack(t) },
                { label: "dupliquer la piste (nouveau joueur)", fn: () => this._dupTrack(t) },
                "-",
                { label: "monter", key: "glisser", off: idx === 0, fn: () => this._moveTrack(t, idx - 1) },
                { label: "descendre", off: idx === this.doc.tracks.length - 1, fn: () => this._moveTrack(t, idx + 1) },
                { label: "ordre du code", off: !this._trackOrder().length, fn: () => this._resetTrackOrder() },
                "-",
                { label: "supprimer la piste (toutes ses lignes)", danger: true, fn: () => this._deleteTrack(t) },
            ];
        }
        const cell = target.closest("[data-cell]");
        if (cell && this._isMulti() && this.msel.has(this._mkey(+cell.dataset.sec, cell.dataset.cell))) return this._multiItems();
        if (cell) {
            const sec = +cell.dataset.sec, t = cell.dataset.cell;
            this._select(sec, t);
            const c = this._cell(sec, t);
            const free = this.doc.free;
            const paste = { label: `coller${this.clip ? ` (${this.clip.track})` : ""}`, key: "Ctrl+V", off: !this.clip, fn: () => this._paste() };
            if (c && c.state === "def") return [
                { label: "jouer la ligne", key: "Entrée", fn: () => this._evalCell() },
                { label: "arrêter ici (commenter)", key: "S", fn: () => this._toggleStopSel() },
                "-",
                { label: "copier", key: "Ctrl+C", fn: () => { this.clip = { sec, track: t, text: this._defText(c) }; } },
                paste,
                free ? { label: "variante commentée dessous", key: "Ctrl+D", fn: () => this._dupLine() }
                    : { label: "copier dans la section suivante", key: "Ctrl+D", off: sec >= this.doc.sections.length - 1, fn: () => this._copyCell(this.sel, { sec: sec + 1, track: t }, false) },
                { label: `+ ligne ${t}.every(…)`, fn: () => this._apply(M.opInsertInSection(this.lines, this.doc.sections[sec], `${t}.every(4, "stutter")`)) },
                "-",
                { label: "aller au code", key: "dbl-clic", fn: () => this.close(c.line) },
                { label: "supprimer", key: "Suppr", danger: true, fn: () => this._deleteSel() },
            ];
            return [
                { label: c?.state === "stop" && c.parsed ? "réactiver ici" : "définir ici (reprendre la dernière version)", key: "F", fn: () => this._fillCell() },
                { label: c?.state === "carry" ? "arrêter ici" : c?.state === "stop" ? "réactiver" : "arrêter ici", key: "S", off: !c && !this._lastDef(sec, t), fn: () => this._toggleStopSel() },
                paste,
                ...(c && c.line >= 0 ? ["-", { label: "aller au code", fn: () => this.close(c.line) }, { label: "supprimer", danger: true, fn: () => this._deleteSel() }] : []),
            ];
        }
        const secEl = target.closest(".daw-sec");
        if (secEl) {
            const i = +secEl.dataset.sec, s = this.doc.sections[i];
            this._select(i, null);
            if (s.free) return [
                { label: "tout jouer", key: "Espace", fn: () => this._playAll() },
                { label: "tout arrêter", fn: () => this.api.stop() },
                "-",
                { label: "arranger en sections (#@intro)", fn: () => this._toolbar("addsec") },
            ];
            return [
                { label: "jouer d'ici", key: "Maj+Entrée", fn: () => this._playFrom(i) },
                "-",
                { label: "renommer…", fn: () => { const n = prompt("Nom de la section :", s.name); const v = n && n.trim().replace(/\W/g, "_"); if (v) this._apply(M.opSetTag(s, { name: v })); } },
                { label: "nouvelle section après", fn: () => this._toolbar("addsec") },
                { label: "dupliquer", key: "Ctrl+D", fn: () => this._dupSection() },
                { label: "déplacer à gauche", key: "Alt+←", off: i === 0, fn: () => this._moveSection(-1) },
                { label: "déplacer à droite", key: "Alt+→", off: i >= this.doc.sections.length - 1, fn: () => this._moveSection(1) },
                "-",
                { label: "aller au code", fn: () => this.close(s.line) },
                { label: "supprimer la section", key: "Suppr", danger: true, fn: () => this._deleteSel() },
            ];
        }
        return null;
    }

    _multiItems() {
        const n = this.msel.size;
        return [
            { label: `jouer les ${n} blocs`, key: "Entrée", fn: () => this._multiEval() },
            { label: "arrêter / réactiver", key: "S", fn: () => this._multiStop() },
            "-",
            { label: "copier", key: "Ctrl+C", fn: () => this._copySel() },
            { label: "dupliquer après", key: "Ctrl+D", fn: () => this._multiDup() },
            "-",
            { label: "désélectionner", key: "Échap", fn: () => { this._clearMulti(); this._afterMulti(); } },
            { label: `supprimer les ${n} blocs`, key: "Suppr", danger: true, fn: () => this._multiDelete() },
        ];
    }

    /** Nouvelle piste : copie de toutes les lignes d'un joueur sous un nouveau nom, juste sous chaque ligne d'origine. */
    _dupTrack(t) {
        const name = M.uniquePlayerName(this.doc, t.replace(/\d+$/, "").slice(0, 1) || "p");
        const re = new RegExp(`\\b${t}\\b`, "g");
        const ops = [];
        // chaque définition (et ses lignes de continuation) recopiée juste dessous sous le nouveau nom
        for (const [k, c] of Object.entries(this.doc.cells)) {
            if (k.slice(k.indexOf(":") + 1) !== t || !c.parsed) continue;
            const ls = this._defLines(c);
            const at = Math.max(...ls) + 1;
            ops.push({ from: at, to: at, text: ls.map((l) => this.lines[l].replace(re, name)) });
        }
        this._apply(ops);
        this.sel.track = name;
        this._schedule();
    }

    _deleteTrack(t) {
        if (!confirm(`Supprimer toutes les lignes de ${t} ?`)) return;
        const re = new RegExp(`^\\s*(#\\s*)?${t}\\b\\s*(>>|\\.)`);
        const set = new Set(this.lines.map((l, i) => (re.test(l) ? i : -1)).filter((i) => i >= 0));
        for (const [k, c] of Object.entries(this.doc.cells)) if (k.slice(k.indexOf(":") + 1) === t) this._defLines(c).forEach((l) => set.add(l));
        this._apply([...set].sort((a, b) => b - a).flatMap((i) => M.opDeleteLine(i)));
        this.sel.track = null;
        this._schedule();
    }

    // ───────────────────────── actions ─────────────────────────

    _toolbar(act) {
        const sec = this.doc?.sections[this.sel.sec];
        switch (act) {
            case "code": return this.close();
            case "play": return this._playFrom(this.sel.sec);
            case "stop": return this.api.stop();
            case "next": {
                const cur = this._activeSecIdx();
                const n = (cur >= 0 ? cur : this.sel.sec - 1) + 1;
                if (this.doc.sections[n]) this._playFrom(n);
                return;
            }
            case "zoomin": return this._zoom(1.25);
            case "zoomout": return this._zoom(0.8);
            case "addsec": {
                if (this.doc.free) {
                    this._apply(M.opFirstSection(this.lines, this.doc, "intro", 16));
                    this.sel = { sec: 0, track: null };
                    return this._schedule();
                }
                const name = M.uniqueSectionName(this.doc, sec ? sec.name : "intro");
                const beats = sec?.beats || 16;
                this._apply(M.opAddSection(this.lines, this.doc, sec || null, name, beats));
                this.sel = { sec: sec ? sec.index + 1 : 0, track: null };
                return this._schedule();
            }
            case "addtrack":
            case "adddrum": {
                if (!sec) return this._toolbar("addsec");
                const drum = act === "adddrum";
                const name = M.uniquePlayerName(this.doc, drum ? "d" : "p");
                const line = drum ? `${name} >> play("x-o-", dur=1/2)` : `${name} >> pluck([0, 2, 4, 2], dur=1/2, oct=5)`;
                this._apply(M.opInsertInSection(this.lines, sec, line));
                this.sel = { sec: sec.index, track: name };
                return this._schedule();
            }
        }
    }

    _zoom(f) {
        this.pxPerBeat = Math.min(40, Math.max(2, this.pxPerBeat * f));
        localStorage.setItem(LS + "zoom", this.pxPerBeat);
        this._renderArrange();
    }

    _playFrom(i) {
        const s = this.doc.sections[i];
        if (!s) return;
        if (s.free) return this._playAll();
        this.api.evaluateSection(s.line);
    }

    /** Mode libre : envoie toutes les définitions actives (+ leurs lignes .attr). */
    _playAll() {
        const ls = [];
        for (const t of this.doc.tracks) {
            const c = this._cell(0, t.name);
            if (c && c.state === "def") ls.push(c.line, ...c.extra);
        }
        if (ls.length) this.api.evalCode(ls.sort((a, b) => a - b).map((l) => this.lines[l]).join("\n"));
    }

    _evalCell() {
        const c = this.sel.track && this._cell(this.sel.sec, this.sel.track);
        if (c && c.line >= 0) {
            const code = [c.line, ...c.extra].map((l) => this.lines[l]).join("\n");
            this.api.evalCode(code);
            this._flash(this.sel.sec, this.sel.track);
        } else if (!this.sel.track) this._playFrom(this.sel.sec);
    }

    _flash(sec, track) {
        const el = this.arrange.querySelector(`[data-sec="${sec}"][data-cell="${CSS.escape(track)}"]`);
        if (!el) return;
        el.classList.remove("flash");
        void el.offsetWidth;
        el.classList.add("flash");
    }

    _toggleMute(name) {
        const on = !this.muted.has(name);
        on ? this.muted.add(name) : this.muted.delete(name);
        this.api.evalCode(`${name}.amplify = ${on ? 0 : 1}`);
        this._renderArrange();
    }

    _toggleSolo(name) {
        const solo = this.playing.get(name)?.solo;
        this.api.evalCode(solo ? "unsolo()" : `${name}.solo()`);
    }

    /** Copie la définition (ligne joueur) d'un bloc vers un autre. */
    _copyCell(src, dst, move) {
        const sc = this._cell(src.sec, src.track);
        if (!sc || sc.state !== "def") return;
        let parsed = { ...sc.parsed, indent: "", prefix: "" }; // appel multiligne : réuni sur une ligne
        if (dst.track !== src.track) parsed.player = dst.track;
        const text = M.formatPlayerLine(parsed);
        const dc = this._cell(dst.sec, dst.track);
        const ops = [];
        if (dc && dc.line >= 0) ops.push(...M.opSetLine(dc.line, text));
        else ops.push(...M.opInsertInSection(this.lines, this.doc.sections[dst.sec], text));
        if (move && (dst.sec !== src.sec || dst.track !== src.track)) for (const l of this._defLines(sc)) ops.push(...M.opDeleteLine(l));
        // les lignes s'appliquent de bas en haut : une insertion et une suppression ne se gênent pas
        this._apply(ops);
        this.sel = dst;
        this._schedule();
    }

    /** Remplit un bloc vide / hérité / arrêté avec la dernière définition du joueur. */
    _fillCell() {
        const { sec, track } = this.sel;
        if (!track) return;
        const c = this._cell(sec, track);
        if (c && c.state === "stop" && c.parsed) return this._apply(c.multiline ? this._opStopLines(c) : M.opToggleStop(this.lines, c.line));
        const src = this._lastDef(sec, track);
        const text = src ? M.formatPlayerLine({ ...src.cell.parsed, indent: "", prefix: "" }) : `${track} >> pluck([0], dur=1)`;
        if (c && c.line >= 0) this._apply(M.opSetLine(c.line, text));
        else this._apply(M.opInsertInSection(this.lines, this.doc.sections[sec], text));
    }

    _deleteSel() {
        const { sec, track } = this.sel;
        if (sec < 0) return;
        if (!track) {
            const s = this.doc.sections[sec];
            if (!s || s.free) return;
            if (!confirm(`Supprimer la section « ${s.name} » et tout son code ?`)) return;
            return this._apply(M.opDeleteSection(s));
        }
        const c = this._cell(sec, track);
        if (!c) return;
        const idx = [c.line, ...c.extra].filter((l) => l >= 0).sort((a, b) => b - a);
        this._apply(idx.flatMap((l) => M.opDeleteLine(l)));
    }

    /** S : arrêter le joueur dans cette section, ou le réactiver. */
    /** Commenter / décommenter toutes les lignes d'un appel multiligne. */
    _opStopLines(c) {
        const ls = this._defLines(c);
        const stopped = /^\s*#/.test(this.lines[ls[0]]);
        return ls.flatMap((l) => M.opSetLine(l, stopped ? this.lines[l].replace(/^(\s*)#\s?/, "$1") : this.lines[l].replace(/^(\s*)/, "$1# ")));
    }

    _toggleStopSel() {
        const { sec, track } = this.sel;
        if (!track) return;
        const c = this._cell(sec, track);
        if (c?.multiline) return this._apply(this._opStopLines(c));
        if (c && c.parsed) return this._apply(M.opToggleStop(this.lines, c.line));
        if (c && c.state === "stop" && c.line >= 0) return this._fillCell(); // p1.stop() → redéfinir
        this._apply(M.opInsertInSection(this.lines, this.doc.sections[sec], `${track}.stop()`));
    }

    _onKey(e) {
        if (!this.active) return;
        const tag = e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
            if (e.key === "Escape") { e.target.blur(); this.view.focus(); }
            return;
        }
        const { sections, tracks } = this.doc;
        const ti = this.sel.track ? tracks.findIndex((t) => t.name === this.sel.track) : -1;
        const k = e.key;
        const ctrl = e.ctrlKey || e.metaKey;
        let handled = true;
        const multi = this._isMulti();
        if (k === "Escape" && multi) { this._clearMulti(); this._afterMulti(); }
        else if (k === "Escape") this.close();
        else if (ctrl && (k === "a" || k === "A")) this._selectAll(e.shiftKey);
        else if (multi && (k === "Delete" || k === "Backspace")) this._multiDelete();
        else if (multi && k === "Enter" && !e.shiftKey) this._multiEval();
        else if (multi && !ctrl && (k === "s" || k === "S")) this._multiStop();
        else if (multi && ctrl && k === "c") this._copySel();
        else if (multi && ctrl && k === "d") this._multiDup();
        else if (k === "ArrowLeft" && e.altKey) this._moveSection(-1);
        else if (k === "ArrowRight" && e.altKey) this._moveSection(1);
        else if (k === "ArrowLeft") this._select(this.sel.sec <= 0 ? (this.doc.header.end >= 0 ? -1 : 0) : this.sel.sec - 1, this.sel.sec <= 0 ? null : this.sel.track);
        else if (k === "ArrowRight") this._select(Math.min(sections.length - 1, this.sel.sec + 1), this.sel.track);
        else if (this.sel.sec < 0 && (k === "ArrowUp" || k === "ArrowDown")) { /* en-tête : rien */ }
        else if (k === "ArrowUp") this._select(this.sel.sec, ti <= 0 ? null : tracks[ti - 1].name);
        else if (k === "ArrowDown") this._select(this.sel.sec, tracks[Math.min(tracks.length - 1, ti + 1)]?.name ?? null);
        else if (k === "Enter" && e.shiftKey) this._playFrom(this.sel.sec);
        else if (k === "Enter") this._evalCell();
        else if (k === " ") (this.seq || (this.doc.free && this.playing.size)) ? this.api.stop() : this._playFrom(this.sel.sec);
        else if (k === "Delete" || k === "Backspace") this._deleteSel();
        else if (ctrl && (k === "z" || k === "Z")) { e.shiftKey ? this.editor.redo() : this.editor.undo(); this._schedule(); }
        else if (ctrl && k === "y") { this.editor.redo(); this._schedule(); }
        else if (ctrl && k === "c") this._copySel(); else if (ctrl && k === "v") this._paste();
        else if (ctrl && k === "d") {
            if (this.sel.track && this.doc.free) this._dupLine();
            else if (this.sel.track) this._copyCell(this.sel, { sec: Math.min(sections.length - 1, this.sel.sec + 1), track: this.sel.track }, false);
            else this._dupSection();
        } else if (!ctrl && (k === "s" || k === "S")) this._toggleStopSel();
        else if (!ctrl && (k === "e" || k === "E")) this.insp.querySelector(".daw-raw")?.focus();
        else if (!ctrl && (k === "f" || k === "F")) this._fillCell();
        else handled = false;
        if (handled) { e.preventDefault(); e.stopPropagation(); }
    }

    _paste() {
        if (!this.clip || !this.sel.track) return;
        if (this.clip.items?.length > 1) {
            // lot : coin haut-gauche sur le bloc courant, chaque définition garde son joueur
            const names = this.doc.tracks.map((t) => t.name);
            const t0 = Math.min(...this.clip.items.map((x) => names.indexOf(x.track)).filter((x) => x >= 0));
            const sameTrack = new Set(this.clip.items.map((x) => x.track)).size === 1;
            return this._placeItems(this.clip.items.map((x) => ({ ...x, dtrack: sameTrack ? null : x.dt })), { sec: this.sel.sec, track: sameTrack ? this.sel.track : names[isFinite(t0) ? t0 : 0] });
        }
        const p = M.parsePlayerLine(this.clip.text);
        if (!p) return;
        const text = M.formatPlayerLine({ ...p, indent: "", prefix: "", player: this.sel.track });
        const c = this._cell(this.sel.sec, this.sel.track);
        if (c && c.line >= 0) this._apply(M.opSetLine(c.line, text));
        else this._apply(M.opInsertInSection(this.lines, this.doc.sections[this.sel.sec], text));
    }

    _moveSection(dir) {
        const s = this.doc.sections[this.sel.sec];
        if (!s || s.free || !this.doc.sections[s.index + dir]) return;
        this._apply(M.opMoveSection(this.lines, this.doc, s, dir));
        this.sel.sec += dir;
        this._schedule();
    }

    /** Mode libre, Ctrl+D : duplique la ligne en variante commentée juste dessous. */
    _dupLine() {
        const c = this._cell(this.sel.sec, this.sel.track);
        if (!c || c.line < 0) return;
        const p = c.multiline ? c.parsed : M.parsePlayerLine(this.lines[c.line]);
        const text = p ? M.formatPlayerLine({ ...p, indent: "", prefix: "# " }) : "# " + this.lines[c.line];
        const after = Math.max(...this._defLines(c)) + 1;
        this._apply([{ from: after, to: after, text: [text] }]);
    }

    _dupSection() {
        const s = this.doc.sections[this.sel.sec];
        if (!s || s.free) return;
        this._apply(M.opDuplicateSection(this.lines, this.doc, s, M.uniqueSectionName(this.doc, s.name)));
        this.sel = { sec: s.index + 1, track: null };
        this._schedule();
    }

    // ───────────────────────── inspecteur ─────────────────────────

    _wireInspResize() {
        const h = this.view.querySelector("#dawInspHandle");
        h.addEventListener("mousedown", (e) => {
            e.preventDefault();
            const x0 = e.clientX, w0 = this.insp.offsetWidth;
            document.body.classList.add("daw-resizing");
            const move = (ev) => { this.insp.style.width = `${Math.max(300, Math.min(window.innerWidth - 360, w0 - (ev.clientX - x0)))}px`; };
            const up = () => {
                document.removeEventListener("mousemove", move);
                document.removeEventListener("mouseup", up);
                document.body.classList.remove("daw-resizing");
                localStorage.setItem(LS + "inspW", this.insp.style.width);
                if (this.doc?.free) this._renderArrange();
                this._subs.forEach((s) => s.refresh());
            };
            document.addEventListener("mousemove", move);
            document.addEventListener("mouseup", up);
        });
        h.addEventListener("dblclick", () => {
            this.insp.style.width = "";
            localStorage.removeItem(LS + "inspW");
            this._subs.forEach((s) => s.refresh());
        });
    }

    _fillDatalists() {
        this.view.querySelector("#dawSynths").innerHTML = T.synthCatalog().map((s) => `<option value="${esc(s.name)}">${esc(s.tag)}</option>`).join("");
        const fx = T.fxCatalog().flatMap((f) => f.params.map((p) => p.key));
        this.view.querySelector("#dawParams").innerHTML = [...new Set([...COMMON_PARAMS, ...fx])].map((s) => `<option value="${esc(s)}">`).join("");
        T.loadPatternFiles().then((p) => { this._patterns = p; if (this.active) this._renderInspector(); });
    }

    // ── éditeurs de code liés : une vue CodeMirror sur des lignes du document ──
    // (linkedDoc : chaque frappe va directement dans le document partagé, avec
    //  les mêmes raccourcis que le mode code : Ctrl+Entrée, Alt+I, Ctrl+Espace…)

    _teardownSubs() {
        for (const s of this._subs) {
            try { this.editor.getDoc().unlinkDoc(s.getDoc()); } catch (_) { /* déjà détaché */ }
        }
        this._subs = [];
    }

    _proxyKeys() {
        const main = this.editor.getOption("extraKeys") || {};
        const keys = {};
        for (const [k, fn] of Object.entries(main)) {
            if (typeof fn !== "function") { keys[k] = fn; continue; }
            // la commande s'exécute sur l'éditeur principal, aux mêmes positions
            keys[k] = (sub) => {
                const ed = this.editor;
                ed.setSelections(sub.listSelections());
                const r = fn(ed);
                const f = sub.firstLine(), l = sub.lastLine();
                const sels = ed.listSelections().filter((s) => [s.anchor, s.head].every((p) => p.line >= f && p.line <= l));
                if (sels.length) sub.setSelections(sels);
                this._schedule();
                return r;
            };
        }
        keys.Esc = (sub) => { sub.getInputField().blur(); this.view.focus(); };
        return keys;
    }

    _mountCode(el, from, to) {
        const sub = this.editor.getDoc().linkedDoc({ from, to: to + 1, sharedHist: true });
        const cm = CodeMirror(el, {
            mode: this.editor.getOption("mode"),
            theme: this.editor.getOption("theme"),
            lineNumbers: true,
            lineWrapping: true,
            matchBrackets: true,
            autoCloseBrackets: this.editor.getOption("autoCloseBrackets"),
            keyMap: this.editor.getOption("keyMap"),
            styleActiveLine: true,
            viewportMargin: Infinity,
        });
        cm.swapDoc(sub);
        cm.setOption("hintOptions", this.editor.getOption("hintOptions"));
        cm.setOption("extraKeys", this._proxyKeys());
        for (const ev of ["inputRead", "keyHandled"]) (this.editor._handlers?.[ev] || []).forEach((h) => cm.on(ev, h));
        cm.on("blur", () => setTimeout(() => { if (!this.insp.contains(document.activeElement)) this._schedule(); }, 0));
        this._subs.push(cm);
        requestAnimationFrame(() => cm.refresh());
        return cm;
    }

    _renderInspector() {
        if (this._hold) { this._inspDirty = true; return; }
        const ae = document.activeElement;
        if (this.insp.contains(ae) && /INPUT|TEXTAREA/.test(ae.tagName) && ae.type !== "checkbox") {
            this._inspDirty = true;
            return;
        }
        this._inspDirty = false;
        // garder la position de défilement tant qu'on reste sur la même cible
        const target = this._isMulti() ? `multi|${[...this.msel].sort().join(",")}` : `${this.sel.sec}|${this.sel.track || ""}|${this._tab || ""}`;
        const keep = target === this._inspTarget;
        const sc = { t: this.insp.scrollTop, l: this.insp.scrollLeft };
        this._inspTarget = target;
        this._renderInspectorInner();
        if (keep) { this.insp.scrollTop = sc.t; this.insp.scrollLeft = sc.l; }
        else { this.insp.scrollTop = 0; this.insp.scrollLeft = 0; }
    }

    _renderInspectorInner() {
        this._gridClock = null;
        this._gridStep = -1;
        this._teardownSubs();
        this.insp.style.setProperty("--tc", this.sel.track ? trackColor(this.sel.track) : "var(--border-col-1)");
        if (this.sel.sec < 0) return this._inspHeader();
        const sec = this.doc.sections[this.sel.sec];
        if (!sec) { this.insp.innerHTML = `<div class="daw-insp-body daw-hint">Ctrl+Alt+D : retour au code</div>`; return; }
        if (this._isMulti()) return this._inspMulti();
        if (!this.sel.track) return this._inspSection(sec);
        const c = this._cell(sec.index, this.sel.track);
        if (c && c.state === "def") return this._inspPlayer(sec, c);
        return this._inspOther(sec, c);
    }

    _bindActs(root, map) {
        root.querySelectorAll("[data-a]").forEach((b) => (b.onclick = (e) => { const f = map[b.dataset.a]; if (f) f(e, b); }));
    }

    // ── en-tête du document (avant le premier #@) ──

    _inspHeader() {
        const h = this.doc.header;
        this.insp.innerHTML = `
            <div class="daw-insp-head"><span class="daw-insp-title">en-tête</span>
                <span class="daw-hint">code avant la première section : tempo, gamme, master FX, fonctions… (évalué à la main : Ctrl+Entrée)</span>
                <span class="daw-spacer"></span>
                ${h.end < 0 ? `<button class="daw-btn" data-a="add">+ créer l'en-tête</button>` : `<button class="daw-btn" data-a="code">→ code</button>`}
            </div>
            <div class="daw-insp-body"><div class="daw-code" id="dawHeaderCode"></div></div>`;
        this._bindActs(this.insp, {
            add: () => this._apply([{ from: 0, to: 0, text: [`Clock.bpm = ${Math.round(this.bpm)}`, ""] }]),
            code: () => this.close(0),
        });
        if (h.end >= 0) this._mountCode(this.insp.querySelector("#dawHeaderCode"), 0, h.end);
    }

    // ── section ──

    _inspSection(sec) {
        if (sec.free) return this._inspFree(sec);
        const g = sec.globals;
        const defs = this.doc.tracks.filter((t) => this._cell(sec.index, t.name)?.state === "def").length;
        const atk = T.attacks();
        this.insp.innerHTML = `
            <div class="daw-insp-head">
                <span class="daw-insp-title">#@</span>
                <input class="daw-in" data-f="name" value="${esc(sec.name)}" size="12" title="nom">
                <label class="daw-field">beats <input class="daw-in" data-f="beats" value="${esc(sec.tag.beatsRaw ?? "")}" size="5" placeholder="∞"></label>
                ${sec.type === "loop" ? `<label class="daw-field">cibles <input class="daw-in" data-f="targets" value="${esc(sec.tag.targets.join(", "))}" size="18" placeholder="intro:2, drop"></label>` : ""}
                <label class="daw-field">bpm <input class="daw-in" data-g="bpm" value="${esc(g.bpm ?? "")}" size="5" placeholder="—"></label>
                <label class="daw-field">root <input class="daw-in" data-g="root" value="${esc(g.root ?? "")}" size="4" placeholder="—"></label>
                <label class="daw-field">scale <input class="daw-in" data-g="scale" value="${esc(g.scale ?? "")}" size="11" list="dawScales" placeholder="—"></label>
                <label class="daw-field"><input type="checkbox" data-a="clear" ${g.clear != null ? "checked" : ""}> Clock.clear()</label>
                <span class="daw-spacer"></span>
                <button class="daw-btn" data-a="play">▶ jouer d'ici</button>
                <button class="daw-btn" data-a="left" title="Alt+←">◀</button>
                <button class="daw-btn" data-a="right" title="Alt+→">▶▶</button>
                <button class="daw-btn" data-a="dup" title="Ctrl+D">dupliquer</button>
                <button class="daw-btn" data-a="code">→ code</button>
                <button class="daw-btn danger" data-a="del">suppr.</button>
            </div>
            <div class="daw-insp-body">
                <div class="daw-code" id="dawSecCode"></div>
                <div class="daw-kv">
                    <span class="daw-hint">${defs} joueur(s) défini(s) · ${g.clear != null ? "repart de zéro (Clock.clear)" : "les joueurs précédents continuent"} ·
                        <code>#@nom(beats)</code> enchaîne · <code>#@nom</code> reste · <code>#@loop(4, intro:2, drop)</code> · <code>#@end(8)</code> · <code>#@endfade(8)</code> · <code>#@clear</code></span>
                    <span class="daw-spacer"></span>
                    <select class="daw-in" data-a="type"><option value="">+ section spéciale après…</option><option>loop</option><option>end</option><option>endfade</option><option>clear</option></select>
                    ${atk.length ? `<select class="daw-in" data-a="attack"><option value="">+ insérer un attack…</option>${this._optGroups(atk, (a) => a.cat || "—", (a) => `<option value="${esc(a.name)}">${esc(a.name)}${a.sections.length ? ` (${a.sections.length} sections)` : ""}</option>`)}</select>` : ""}
                </div>
            </div>`;
        const ins = this.insp;
        this._bindActs(ins, {
            play: () => this._playFrom(sec.index),
            left: () => this._moveSection(-1),
            right: () => this._moveSection(1),
            dup: () => this._dupSection(),
            code: () => this.close(sec.line),
            del: () => this._deleteSel(),
        });
        ins.querySelector('[data-a="clear"]').onchange = (e) => {
            if (e.target.checked) this._apply([{ from: sec.line + 1, to: sec.line + 1, text: ["Clock.clear()"] }]);
            else this._apply(M.opDeleteLine(g.clear));
        };
        ins.querySelector('select[data-a="type"]').onchange = (e) => {
            const t = e.target.value;
            if (!t) return;
            const beats = t === "loop" ? 4 : t === "clear" ? null : 8;
            this._apply(M.opAddSection(this.lines, this.doc, sec, t, beats));
            this.sel = { sec: sec.index + 1, track: null };
            this._schedule();
        };
        ins.querySelector('select[data-a="attack"]')?.addEventListener("change", (e) => {
            const name = e.target.value;
            if (!name) return;
            // attack() colle le fichier sous le curseur de l'éditeur principal : on le place en fin de section
            const at = Math.max(sec.line, ...[...Array(sec.end - sec.line + 1).keys()].map((k) => sec.line + k).filter((l) => this.lines[l].trim()));
            this.editor.setCursor({ line: at, ch: this.lines[at].length });
            this.api.evalCode(`attack("${name.replace(/"/g, "")}")`);
            e.target.value = "";
        });
        ins.querySelectorAll("[data-f]").forEach((inp) => inp.addEventListener("change", () => {
            const f = inp.dataset.f, v = inp.value.trim();
            if (f === "name") { const name = v.replace(/\W/g, "_"); if (name) this._apply(M.opSetTag(sec, { name })); }
            else if (f === "beats") { const n = M.parseNum(v); this._apply(M.opSetLine(sec.line, M.formatSectionTag({ ...sec.tag, beatsRaw: v && !isNaN(n) ? v : null }))); }
            else if (f === "targets") this._apply(M.opSetTag(sec, { targets: v.split(",").map((s) => s.trim()).filter(Boolean) }));
            this.view.focus();
        }));
        ins.querySelectorAll("[data-g]").forEach((inp) => inp.addEventListener("change", () => {
            const key = inp.dataset.g, v = inp.value.trim();
            const code = { bpm: `Clock.bpm = ${v}`, root: `Root.default = ${v}`, scale: `Scale.default = ${v}` }[key];
            const lineIdx = g[key + "Line"];
            if (lineIdx >= 0) this._apply(v ? M.opSetLine(lineIdx, code) : M.opDeleteLine(lineIdx));
            else if (v) this._apply([{ from: sec.line + 1, to: sec.line + 1, text: [code] }]);
            this.view.focus();
        }));
        this._stopKeys(ins);
        this._mountCode(ins.querySelector("#dawSecCode"), sec.line, sec.end);
    }

    // ── mode libre (pas de #@) ──

    _inspFree(sec) {
        const n = this.doc.tracks.filter((t) => this._cell(0, t.name)?.state === "def").length;
        this.insp.innerHTML = `
            <div class="daw-insp-head">
                <span class="daw-insp-title">code libre</span>
                <span class="daw-hint">${n} joueur(s) actif(s) · une ligne commentée = variante en réserve</span>
                <span class="daw-spacer"></span>
                <button class="daw-btn" data-a="play" title="Espace">▶ tout jouer</button>
                <button class="daw-btn" data-a="stop">■ stop</button>
                <button class="daw-btn" data-a="sec" title="range le code sous une première section #@intro(16)">→ arranger en sections</button>
                <button class="daw-btn" data-a="code">→ code</button>
            </div>
            <div class="daw-insp-body"><div class="daw-code" id="dawSecCode"></div></div>`;
        this._bindActs(this.insp, {
            play: () => this._playAll(),
            stop: () => this.api.stop(),
            sec: () => this._toolbar("addsec"),
            code: () => this.close(0),
        });
        this._stopKeys(this.insp);
        if (this.lines.length) this._mountCode(this.insp.querySelector("#dawSecCode"), 0, this.lines.length - 1);
    }

    _optGroups(items, groupOf, render) {
        const groups = new Map();
        for (const it of items) { const g = groupOf(it); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(it); }
        return [...groups].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
            .map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(render).join("")}</optgroup>`).join("");
    }

    // ── bloc vide / hérité / arrêté ──

    _inspOther(sec, c) {
        const t = this.sel.track;
        const src = this._lastDef(sec.index, t);
        let msg, btn;
        if (!c) { msg = `${t} ne joue pas dans « ${sec.name} ».`; btn = src ? "ajouter ici (copie de la dernière version)" : "ajouter ici"; }
        else if (c.state === "carry") { msg = `${t} continue de jouer depuis « ${this.doc.sections[src?.sec]?.name ?? "?"} ».`; btn = "redéfinir ici (pour le varier)"; }
        else { msg = `${t} est arrêté dans « ${sec.name} ».`; btn = "réactiver"; }
        const extra = c?.extra || [];
        this.insp.innerHTML = `
            <div class="daw-insp-head">
                <span class="daw-insp-title daw-tc">${esc(t)}</span><span class="daw-hint">${msg}</span>
                <span class="daw-spacer"></span>
                <button class="daw-btn" data-a="fill" title="F / double-clic">${btn}</button>
                <button class="daw-btn" data-a="line" title="ajoute p1.methode(...) / p1.attr = … sans redéfinir le joueur">+ ligne ${esc(t)}.…</button>
                ${c && c.state !== "stop" ? `<button class="daw-btn" data-a="stop" title="S">arrêter ici</button>` : ""}
                ${c && (c.line >= 0 || extra.length) ? `<button class="daw-btn danger" data-a="del">suppr.</button>` : ""}
                <button class="daw-btn" data-a="rename" title="renommer le joueur dans tout le document">renommer</button>
            </div>
            <div class="daw-insp-body">
                ${c && c.line >= 0 ? `<div class="daw-code" data-code="${c.line}" data-to="${c.multiline ? c.multiline[c.multiline.length - 1] : c.line}"></div>` : ""}
                ${extra.filter((l) => !(c?.multiline || []).includes(l)).map((l) => `<div class="daw-code" data-code="${l}"></div>`).join("")}
                ${src ? `<div class="daw-hint">dernière version (${esc(this.doc.sections[src.sec].name)}) :</div><pre>${esc(this.lines[src.cell.line].trim())}</pre>` : ""}
            </div>`;
        this._bindActs(this.insp, {
            fill: () => this._fillCell(),
            stop: () => this._toggleStopSel(),
            del: () => this._deleteSel(),
            rename: () => this._renameTrack(t),
            line: () => this._apply(M.opInsertInSection(this.lines, sec, `${t}.every(4, "stutter")`)),
        });
        this.insp.querySelectorAll("[data-code]").forEach((el) => this._mountCode(el, +el.dataset.code, +(el.dataset.to ?? el.dataset.code)));
    }

    // ── appel joueur écrit sur plusieurs lignes : code + « réunir en une ligne » ──

    _inspMultiline(sec, c) {
        const t = this.sel.track;
        const ls = this._defLines(c);
        const hasComments = ls.some((l) => /#/.test(this.lines[l].replace(/(["'])(?:\\.|(?!\1).)*\1/g, "")));
        this.insp.innerHTML = `
            <div class="daw-insp-head"><span class="daw-insp-title daw-tc">${esc(t)}</span><span class="daw-tsynth">${esc(c.parsed.synth)}</span>
                <span class="daw-hint">appel sur ${ls.length} lignes : édité en code ici</span></div>
            <div class="daw-insp-acts">
                <button class="daw-btn icon" data-a="play" title="jouer (Entrée)">▶</button>
                <button class="daw-btn icon" data-a="stop" title="arrêter ici (S) : commente toutes les lignes">■</button>
                <span class="daw-sep"></span>
                <button class="daw-btn" data-a="join" title="${hasComments ? "les commentaires # dans l'appel seront perdus" : "pour utiliser la grille, les FX, MOD…"}">réunir en une ligne${hasComments ? " (sans commentaires)" : ""}</button>
                <span class="daw-spacer"></span>
                <button class="daw-btn" data-a="code">‹/› code</button>
            </div>
            <div class="daw-insp-body"><div class="daw-code" id="dawMultiCode"></div>
                ${c.extra.filter((l) => !ls.includes(l)).map((l) => `<div class="daw-code" data-code="${l}"></div>`).join("")}</div>`;
        this._bindActs(this.insp, {
            play: () => this._evalCell(),
            stop: () => this._toggleStopSel(),
            code: () => this.close(c.line),
            join: () => {
                const text = c.parsed.indent + M.formatPlayerLine({ ...c.parsed, indent: "" });
                this._apply([{ from: ls[0], to: ls[ls.length - 1] + 1, text: [text] }]);
            },
        });
        this._mountCode(this.insp.querySelector("#dawMultiCode"), ls[0], ls[ls.length - 1]);
        this.insp.querySelectorAll("[data-code]").forEach((el) => this._mountCode(el, +el.dataset.code, +(el.dataset.to ?? el.dataset.code)));
    }

    // ── plusieurs blocs : actions groupées + réglage commun ──

    _inspMulti() {
        const cells = this._selCells().map((x) => ({ ...x, c: this._cell(x.sec, x.track) }));
        // appels multilignes : pas de réécriture groupée (ils gardent leur mise en forme)
        const defs = cells.filter((x) => x.c?.state === "def" && !x.c.multiline);
        const ps = defs.map((x) => x.c.parsed);
        const keys = [...new Set(ps.flatMap((p) => p.args.filter((a) => a.key).map((a) => a.key)))].sort();
        const cat = T.fxCatalog();
        // valeur commune affichée seulement si tous les blocs l'ont à l'identique
        const common = (k) => { const v = ps.map((p) => M.getArg(p, k)); return v.every((x) => x === v[0]) ? v[0] : null; };
        const rows = keys.map((k) => {
            const v = common(k);
            const n = ps.filter((p) => M.getArg(p, k) != null).length;
            return `<div class="daw-param"><span class="daw-plabel">${esc(k)}</span><input class="daw-in" data-mk="${esc(k)}" value="${esc(v ?? "")}" placeholder="${v == null ? "≠ (varie)" : ""}" title="${v == null ? esc(ps.map((p) => M.getArg(p, k) ?? "—").join("  |  ")) : ""}" size="14"><span class="daw-hint">${n}/${ps.length}</span><button class="daw-rm" data-mrm="${esc(k)}" title="retirer de tous">×</button></div>`;
        }).join("");
        const bySec = new Map();
        for (const x of cells) { const n = this.doc.sections[x.sec]?.name ?? x.sec; if (!bySec.has(n)) bySec.set(n, []); bySec.get(n).push(x); }
        this.insp.innerHTML = `
            <div class="daw-insp-head"><span class="daw-insp-title">${cells.length} blocs</span>
                <span class="daw-hint">${defs.length} définis · Ctrl+clic : ajouter/retirer · Maj+clic : rectangle · Échap : désélectionner</span></div>
            <div class="daw-insp-acts">
                <button class="daw-btn icon" data-a="play" title="jouer (Entrée)">▶</button>
                <button class="daw-btn icon" data-a="stop" title="arrêter / réactiver (S)">■</button>
                <span class="daw-sep"></span>
                <button class="daw-btn" data-a="copy" title="Ctrl+C">copier</button>
                <button class="daw-btn" data-a="dup" title="Ctrl+D : copie le lot juste après">dupliquer →</button>
                <span class="daw-spacer"></span>
                <button class="daw-btn" data-a="none" title="Échap">désélectionner</button>
                <button class="daw-btn icon danger" data-a="del" title="supprimer (Suppr)">✕</button>
            </div>
            <div class="daw-insp-body">
                <div class="daw-mlist">${[...bySec].map(([n, xs]) => `<div><span class="daw-hint">${esc(n)}</span> ${xs.map((x) => `<span class="daw-mchip daw-st-${x.c?.state || "empty"}" style="--tc:${trackColor(x.track)}">${esc(x.track)}${x.c?.state === "def" ? ` <i>${esc(x.c.parsed.synth)}</i>` : ""}</span>`).join("")}</div>`).join("")}</div>
                ${ps.length ? `<div class="daw-hint">réglage commun : modifie le paramètre sur les ${ps.length} définitions</div>
                <div class="daw-params">${rows}
                    <div class="daw-param add"><input class="daw-in" data-add="k" list="dawParams" placeholder="+ param" size="9"><input class="daw-in" data-add="v" placeholder="valeur" size="14"></div></div>
                <div class="daw-kv">${this._dd("mfx", "+ effet sur tous…", cat.map((f) => ({ label: f.name, value: f.name, group: f.tag || "—", title: f.params.map((x) => `${x.key}=${x.value}`).join(", ") })))}
                    ${this._dd("mkv", "+ paramètre commun…", COMMON_PARAMS.filter((k) => !keys.includes(k)).map((k) => ({ label: k, value: k })))}</div>` : `<div class="daw-hint">aucun bloc défini dans la sélection</div>`}
            </div>`;
        this._bindActs(this.insp, {
            play: () => this._multiEval(),
            stop: () => this._multiStop(),
            copy: () => this._copySel(),
            dup: () => this._multiDup(),
            none: () => { this._clearMulti(); this._afterMulti(); },
            del: () => this._multiDelete(),
        });
        // écrit sur toutes les définitions en une seule étape d'annulation
        const writeAll = (fn) => {
            const ops = [];
            for (const x of defs) {
                const np = fn(x.c.parsed);
                if (np) ops.push(...M.opSetLine(x.c.line, M.formatPlayerLine(np)));
            }
            this._apply(ops);
            for (const x of defs) {
                if (!this.live || !this.playing.has(x.track)) continue;
                const c = this._cell(x.sec, x.track);
                if (c?.line >= 0 && this._activeSecIdx() === x.sec) this.api.evalCode(this.lines[c.line]);
            }
            this._renderInspector();
        };
        // Entrée = valider (le blur déclenche "change", une seule écriture)
        this.insp.querySelectorAll("[data-mk]").forEach((inp) => inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } }));
        this.insp.querySelectorAll("[data-mk]").forEach((inp) => inp.addEventListener("change", () => {
            const v = inp.value.trim();
            if (v && v !== common(inp.dataset.mk)) writeAll((p) => M.setArg(p, inp.dataset.mk, v));
        }));
        this.insp.querySelectorAll("[data-mrm]").forEach((b) => (b.onclick = () => writeAll((p) => M.setArg(p, b.dataset.mrm, null))));
        const ak = this.insp.querySelector('[data-add="k"]'), av = this.insp.querySelector('[data-add="v"]');
        const add = () => { const k = ak.value.trim(), v = av.value.trim(); if (/^\w+$/.test(k) && v) writeAll((p) => M.setArg(p, k, v)); };
        av?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); av.blur(); add(); } });
        ak?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); av.focus(); } });
        this._ddWire(this.insp, "mfx", (name) => {
            const f = cat.find((x) => x.name === name);
            writeAll((p) => { let np = p; for (const x of f.params) if (M.getArg(np, x.key) == null) np = M.setArg(np, x.key, x.value); return np; });
        });
        this._ddWire(this.insp, "mkv", (k) => {
            const v = { dur: "1", sus: "1", amp: "1", oct: "5", lpf: "2000", hpf: "200", room: "0.5", mix: "0.3", rate: "1", echotime: "4" }[k] ?? "0";
            writeAll((p) => (M.getArg(p, k) == null ? M.setArg(p, k, v) : null));
        });
        this._stopKeys(this.insp);
    }

    _renameTrack(old) {
        const name = prompt(`Nouveau nom pour ${old} (lettre + chiffres, ex. b2) :`, old);
        if (!name || name === old || !/^([a-zA-Z]\d+|[a-zA-Z]{2})$/.test(name)) return;
        if (this.doc.tracks.some((t) => t.name === name) && !confirm(`${name} existe déjà : fusionner ?`)) return;
        const re = new RegExp(`\\b${old}\\b`, "g");
        const ops = [];
        this.lines.forEach((l, i) => { if (re.test(l)) { re.lastIndex = 0; ops.push(...M.opSetLine(i, l.replace(re, name))); } re.lastIndex = 0; });
        this._apply(ops);
        this.sel.track = name;
        this._schedule();
    }

    // ── joueur défini dans la section ──

    _inspPlayer(sec, c) {
        if (c.multiline) return this._inspMultiline(sec, c);
        const p = c.parsed;
        const syn = T.synthCatalog();
        const tab = this._tab || "motif";
        const tabs = [["motif", "MOTIF"], ["params", "PARAMS"], ["fx", "FX"], ["mod", "MOD"], ["methods", "MÉTHODES"]];
        this.insp.innerHTML = `
            <div class="daw-insp-head">
                <span class="daw-insp-title daw-tc">${esc(p.player)}</span> <span class="daw-op">&gt;&gt;</span>
                <input class="daw-in daw-synth" value="${esc(p.synth)}" list="dawSynths" size="12" title="synth (taper ou choisir)">
                <select class="daw-in daw-synthcat" title="parcourir les synths par catégorie"><option value="">▾</option>${this._optGroups(syn, (s) => s.tag || "—", (s) => `<option value="${esc(s.name)}"${s.name === p.synth ? " selected" : ""}>${esc(s.name)}</option>`)}</select>
                <span class="daw-hint">« ${esc(sec.name)} »</span>
            </div>
            <div class="daw-insp-acts">
                <button class="daw-btn icon" data-a="eval" title="jouer la ligne (Entrée)">▶</button>
                <button class="daw-btn icon${this.playing.get(p.player)?.solo ? " on" : ""}" data-a="solo" title="solo / unsolo">S</button>
                <button class="daw-btn icon" data-a="stop" title="arrêter ici = commenter la ligne (S)">■</button>
                <span class="daw-sep"></span>
                <button class="daw-btn icon" data-a="next" title="copier dans la section suivante (Ctrl+D)">⇥</button>
                <button class="daw-btn icon" data-a="line" title="ajouter une ligne ${esc(p.player)}.… dans la section">+</button>
                <button class="daw-btn icon" data-a="rename" title="renommer le joueur partout">✎</button>
                <span class="daw-spacer"></span>
                <button class="daw-btn" data-a="code" title="aller à la ligne dans le code (double-clic sur le bloc)">‹/› code</button>
                <button class="daw-btn icon danger" data-a="del" title="supprimer (Suppr)">✕</button>
            </div>
            <div class="daw-insp-body">
                <div class="daw-code" data-code="${c.line}"></div>
                ${c.extra.map((l) => `<div class="daw-code" data-code="${l}"></div>`).join("")}
                <div class="daw-tabs">${tabs.map(([k, l]) => `<button class="daw-tab${k === tab ? " on" : ""}" data-tab="${k}">${l}</button>`).join("")}</div>
                <div class="daw-tabbody" id="dawTab"></div>
            </div>`;

        const ins = this.insp;
        const cur = () => this._cell(sec.index, p.player);
        const curP = () => cur()?.parsed || p;
        const write = (np, opts) => { const cc = cur(); if (cc && cc.line >= 0) this._writePlayer(cc.line, np, opts); };

        this._bindActs(ins, {
            eval: () => this._evalCell(),
            solo: () => this._toggleSolo(p.player),
            stop: () => this._toggleStopSel(),
            next: () => this._copyCell(this.sel, { sec: Math.min(this.doc.sections.length - 1, sec.index + 1), track: p.player }, false),
            line: () => this._apply(M.opInsertInSection(this.lines, sec, `${p.player}.every(4, "stutter")`)),
            rename: () => this._renameTrack(p.player),
            code: () => this.close(cur()?.line),
            del: () => this._deleteSel(),
        });
        ins.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { this._tab = b.dataset.tab; this._renderInspector(); }));
        const setSynth = (v) => { if (/^[A-Za-z_][\w.]*$/.test(v) && v !== curP().synth) write({ ...curP(), synth: v }); };
        ins.querySelector(".daw-synth").addEventListener("change", (e) => { setSynth(e.target.value.trim()); this.view.focus(); });
        ins.querySelector(".daw-synthcat").addEventListener("change", (e) => { if (e.target.value) setSynth(e.target.value); });
        this._stopKeys(ins);
        ins.querySelectorAll("[data-code]").forEach((el) => this._mountCode(el, +el.dataset.code, +(el.dataset.to ?? el.dataset.code)));

        const body = ins.querySelector("#dawTab");
        const ctx = { sec, p, curP, write, body };
        ({ motif: this._tabMotif, params: this._tabParams, fx: this._tabFx, mod: this._tabMod, methods: this._tabMethods })[tab].call(this, ctx);
        this._stopKeys(body);
    }

    // MOTIF : grille de pas / de notes + préréglages + générateurs
    _tabMotif({ p, curP, write, body }) {
        const first = M.getArg(p, 0);
        const isPlay = p.synth === "play";
        const isLoop = /^(loop|noloop|stretch|gsynth|splaffer|splitter|lclip)$/.test(p.synth);
        // `P[0, 2].stutter(2)`, `"x-o-".replace(..)`, `(0, 4) + var(..)` : la grille édite la tête, la suite reste
        const { head, tail } = M.splitHead(first ?? (isPlay || isLoop ? null : "0"));
        const drum = isPlay ? M.parseDrumString(head) : null;
        const deg = !isPlay && !isLoop ? M.parseDegrees(head ?? "0") : null;
        const pat = this._patterns || { drums: [], melodies: [], chords: [] };
        const tailHint = tail ? `<div class="daw-hint daw-tail">puis transformé par <code>${esc(tail.trim())}</code> (dans le champ ci-dessous)</div>` : "";
        let grid = "", gen = null;
        if (drum) grid = this._drumGridHtml(drum, p) + tailHint;
        else if (deg) grid = this._noteGridHtml(deg, p) + tailHint;
        else if (!isLoop && M.parseTimeVar(first)) grid = `<div class="daw-hint">change dans le temps (${esc(M.parseTimeVar(first).fn)}) :</div>${this._timeVarHtml(first)}`;
        else if (!isLoop && (gen = this._genInfo(first, p))) grid = gen.html;
        else grid = `<div class="daw-hint">motif généré / complexe : éditable ci-dessous ou dans le code</div>`;
        const firstRow = this._paramRow(isPlay ? "motif" : isLoop ? "loop" : "degrés", first ?? "", 0);
        let presets = "";
        if (isPlay) presets = `<select class="daw-in" data-preset="drum"><option value="">motifs de batterie…</option>${this._optGroups(pat.drums, (d) => d.cat, (d) => `<option value="${esc(d.pattern)}">${esc(d.name)} — ${esc(d.pattern)}</option>`)}</select>`;
        else if (isLoop) presets = `<select class="daw-in" data-preset="loop"><option value="">loops…</option>${T.loops().map((l) => `<option value="${esc(l.text)}">${esc(l.name)}</option>`).join("")}</select>`;
        else presets = `<select class="daw-in" data-preset="mel"><option value="">mélodies…</option>${this._optGroups(pat.melodies, (d) => d.cat, (d) => `<option value="${esc(JSON.stringify(d.values))}">${esc(d.name)}</option>`)}</select>
            <select class="daw-in" data-preset="chord"><option value="">accords…</option>${pat.chords.map((d) => `<option value="${esc(JSON.stringify(d.values))}">${esc(d.name)}</option>`).join("")}</select>`;
        const gens = isPlay
            ? [{ label: "pbuild", value: 'pbuild("techno")', info: "batterie générée" }, { label: "PDrum", value: "PDrum()", info: "motif aléatoire" }]
            : isLoop ? [] : T.modTemplates(first, 0).slice(0, 8);
        body.innerHTML = `
            <div class="daw-kv">${presets}${this._dd("gen", "générateurs…", gens.map((g) => ({ label: `${g.label} — ${g.value}`, value: g.value, title: g.info })))}</div>
            <div class="daw-pattern">${grid}</div>
            <div class="daw-params">${firstRow}${this._paramRow("dur", M.getArg(p, "dur") ?? "", "dur")}${this._paramRow("sus", M.getArg(p, "sus") ?? "", "sus")}${this._paramRow(isPlay ? "sample" : "oct", M.getArg(p, isPlay ? "sample" : "oct") ?? "", isPlay ? "sample" : "oct")}${this._paramRow("amp", M.getArg(p, "amp") ?? "", "amp")}</div>`;
        this._wireParamRows(body, curP, write, { keepEmpty: true });
        this._ddWire(body, "gen", (v) => write(M.setArg(curP(), 0, v)));
        body.querySelector('[data-preset="drum"]')?.addEventListener("change", (e) => e.target.value && write(M.setArg(curP(), 0, JSON.stringify(e.target.value))));
        body.querySelector('[data-preset="loop"]')?.addEventListener("change", (e) => {
            if (!e.target.value) return;
            const [name, ...rest] = M.splitTop(e.target.value);
            let np = M.setArg(curP(), 0, name);
            for (const r of rest) { const m = r.match(/^(\w+)\s*=\s*(.+)$/); if (m) np = M.setArg(np, m[1], m[2]); }
            write(np);
        });
        body.querySelector('[data-preset="mel"]')?.addEventListener("change", (e) => e.target.value && write(M.setArg(curP(), 0, M.pyList(JSON.parse(e.target.value)))));
        // accord simple → (0, 2, 4) ; progression [[..], [..]] → [(0, 2, 4), (3, 5, 7)]
        body.querySelector('[data-preset="chord"]')?.addEventListener("change", (e) => {
            if (!e.target.value) return;
            const v = JSON.parse(e.target.value);
            write(M.setArg(curP(), 0, v.some(Array.isArray) ? M.pyList(v) : M.pyTuple(v)));
        });
        if (drum) this._wireDrumGrid(drum, curP, write);
        if (deg) this._wireNoteGrid(deg, curP, write);
        if (!drum && !deg) this._wireTimeVar(body, () => M.getArg(curP(), 0), (v) => write(M.setArg(curP(), 0, v)));
        if (gen) gen.wire(body.querySelector(".daw-pattern"), curP, write);
        this._wireAmpLane(curP, write);
        const durs = M.parseNumList(M.getArg(p, "dur") ?? "1");
        const n = tail ? 0 : drum ? drum.steps.length : deg ? deg.steps.length : gen?.steps || 0;
        if (n && durs && durs.every((d) => d > 0)) this._gridClock = { track: this.sel.track, n, durs };
    }

    /** Tête éditable du 1er argument (sans sa suite `.stutter(2)`, `+ var(..)`…). */
    _firstHead(curP) { return M.splitHead(M.getArg(curP(), 0)).head; }
    /** Remplace la tête du 1er argument en gardant sa suite. */
    _putFirstHead(curP, head) { return M.setArg(curP(), 0, head + (M.splitHead(M.getArg(curP(), 0)).tail || "")); }

    /** 1er argument d'un autre joueur (sa définition la plus proche de la section courante). */
    _refFirst(name) {
        for (let s = Math.max(0, this.sel.sec); s >= 0; s--) {
            const c = this._cell(s, name);
            if (c?.parsed) return M.getArg(c.parsed, 0) ?? "0";
        }
        const any = Object.values(this.doc.cells).find((c) => c.track === name && c.parsed);
        return any ? M.getArg(any.parsed, 0) ?? "0" : null;
    }

    /**
     * 1er argument généré : lien vers un joueur (`a1.degree + 2`) ou appel de générateur
     * (`PEuclid2(3, 8, "-", "X")`, `pbuild("techno")`, `melody()`, `PRand([..])`…).
     * → { html, wire(root, curP, write), steps? } ou null.
     */
    _genInfo(first, p) {
        if (!first) return null;
        const isPlay = p.synth === "play";
        const names = this.doc.tracks.map((t) => t.name);
        const set0 = (curP, write, v) => write(M.setArg(curP(), 0, v));
        const r = first.trim().match(/^([A-Za-z_]\w*)\.([A-Za-z_]\w*)(?![\w(])([\s\S]*)$/);
        if (r && names.includes(r[1])) {
            const [, ref, attr, rtail] = r;
            const attrs = [...new Set([attr, ...T.PLAYER_ATTRS])];
            const src = attr === "degree" ? this._refFirst(ref) : null;
            const html = `<div class="daw-gen">
                <div class="daw-kv"><span class="daw-hint">suit</span>
                    <select class="daw-in" data-refp>${names.filter((n) => n !== p.player).map((n) => `<option${n === ref ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>
                    <span class="daw-hint">.</span>
                    <select class="daw-in" data-refa>${attrs.map((a) => `<option${a === attr ? " selected" : ""}>${esc(a)}</option>`).join("")}</select>
                    ${rtail.trim() ? `<code class="daw-tail">${esc(rtail.trim())}</code>` : ""}
                    <button class="daw-btn sm" data-refgo title="sélectionner ${esc(ref)}">→ ${esc(ref)}</button>
                    ${src != null ? `<button class="daw-btn sm" data-refcopy title="remplacer le lien par ses degrés : ${esc(src)}">détacher (copier ses degrés)</button>` : ""}
                </div>
                <div class="daw-hint">joue ce que joue ${esc(ref)} : modifier ${esc(ref)} change aussi ce joueur</div></div>`;
            return {
                html,
                wire: (root, curP, write) => {
                    const upd = () => set0(curP, write, `${root.querySelector("[data-refp]").value}.${root.querySelector("[data-refa]").value}${rtail}`);
                    root.querySelector("[data-refp]").onchange = upd;
                    root.querySelector("[data-refa]").onchange = upd;
                    root.querySelector("[data-refgo]").onclick = () => this._select(this.sel.sec, ref);
                    const cp = root.querySelector("[data-refcopy]");
                    if (cp) cp.onclick = () => set0(curP, write, rtail.trim() ? `${src}${rtail}` : src);
                },
            };
        }
        const c = M.parseCall(first);
        if (!c) return null;
        const docTxt = T.doc(c.name);
        // signature de la doc : "(n, k, lo, hi)" → noms des arguments positionnels
        const sig = (docTxt.match(/^\s*\(([^)\n]*)\)/) || [])[1];
        const sigArgs = sig ? M.splitTop(sig).map((a) => { const m = a.match(/^\**(\w+)\s*(?:=\s*(.*))?$/); return m && !a.startsWith("*") ? { key: m[1], def: m[2] } : null; }).filter(Boolean) : [];
        const genres = (docTxt.match(/Genres?\s*:\s*([^\n]+)/) || [])[1]?.split(/\s*,\s*/).filter((g) => /^\w+$/.test(g));
        const pos = c.args.filter((a) => !a.key).length;
        const label = (a, i) => a.key || sigArgs[i]?.key || `arg ${i + 1}`;
        const argRow = (a, i) => {
            const name = label(a, i);
            const unq = a.value.replace(/^["']|["']$/g, "");
            const input = name === "genre" && genres?.length
                ? `<select class="daw-in" data-carg="${i}" data-q="1">${[...new Set([unq, ...genres])].map((g) => `<option${g === unq ? " selected" : ""}>${esc(g)}</option>`).join("")}</select>`
                : `<input class="daw-in" data-carg="${i}" value="${esc(a.value)}" size="${Math.min(40, Math.max(4, a.value.length + 1))}">`;
            return `<div class="daw-param"><span class="daw-plabel">${esc(name)}</span>${input}<button class="daw-rm" data-cargrm="${i}" title="retirer">×</button></div>`;
        };
        const missing = sigArgs.filter((s, i) => i >= pos && s.def != null && !c.args.some((a) => a.key === s.key));
        // euclidien : aperçu des pas
        let eu = null;
        if (/^PEuclid(2|R)?$/.test(c.name) && pos >= 2) {
            const n = M.parseNum(c.args[0].value), k = M.parseNum(c.args[1].value);
            if (Number.isInteger(n) && Number.isInteger(k) && k >= 1 && k <= 64 && n >= 0) {
                let bits = M.euclid(n, k);
                if (c.name === "PEuclidR") { const rot = ((M.parseNum(c.args[2]?.value ?? "1") || 0) % k + k) % k; bits = [...bits.slice(rot), ...bits.slice(0, rot)]; }
                const two = c.name === "PEuclid2" && pos >= 4;
                const lo = two ? c.args[2].value : "0", hi = two ? c.args[3].value : "1";
                const show = (v) => v.replace(/^["']|["']$/g, "");
                eu = { n, k, bits, lo, hi, steps: k };
                // → grille : chaîne de batterie (lo / hi = un seul pas chacun) ou liste de degrés
                const one = (v) => /^["']/.test(v) && M.parseDrumString(v)?.steps.length === 1;
                eu.toGrid = isPlay ? (two && one(lo) && one(hi) ? `"${bits.map((b) => show(b ? hi : lo)).join("")}"` : null)
                    : two && !/^["']/.test(lo + hi) ? `[${bits.map((b) => (b ? hi : lo)).join(", ")}]` : null;
                eu.html = `<div class="daw-eu">${bits.map((b) => `<span class="${b ? "on" : ""}">${esc(show(b ? hi : lo)).slice(0, 4)}</span>`).join("")}</div>
                    <div class="daw-kv"><span class="daw-hint">coups</span><button class="daw-btn sm" data-eu="n-1">−</button><b>${n}</b><button class="daw-btn sm" data-eu="n+1">+</button>
                    <span class="daw-hint">pas</span><button class="daw-btn sm" data-eu="k-1">−</button><b>${k}</b><button class="daw-btn sm" data-eu="k+1">+</button>
                    ${eu.toGrid ? `<button class="daw-btn sm" data-eugrid title="${esc(eu.toGrid)}">→ grille éditable</button>` : ""}</div>`;
            }
        }
        const html = `<div class="daw-gen">
            <div class="daw-genhead"><b title="${esc(docTxt)}">${esc(c.name)}</b><span class="daw-hint">${esc((docTxt.split("\n")[1] || "").trim().slice(0, 90))}</span></div>
            ${eu ? eu.html : ""}
            <div class="daw-params">${c.args.map(argRow).join("")}
            ${c.tail.trim() ? `<div class="daw-param"><span class="daw-plabel">puis</span><input class="daw-in" data-ctail value="${esc(c.tail.trim())}" size="${Math.min(40, c.tail.length + 1)}"></div>` : ""}</div>
            ${missing.length ? `<div class="daw-kv">${this._dd("carg", "+ argument…", missing.map((s) => ({ label: `${s.key} = ${s.def}`, value: `${s.key}=${s.def}` })))}</div>` : ""}
        </div>`;
        return {
            html,
            steps: eu?.steps,
            wire: (root, curP, write) => {
                const cur = () => M.parseCall(M.getArg(curP(), 0)) || c;
                const commit = (fn) => { const nc = fn(cur()); if (nc) set0(curP, write, M.formatCall(nc)); };
                root.querySelectorAll("[data-carg]").forEach((inp) => {
                    if (inp.tagName === "INPUT") inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } });
                    inp.addEventListener("change", () => {
                        let v = inp.value.trim();
                        if (!v) return;
                        if (inp.dataset.q) v = JSON.stringify(v);
                        commit((cc) => ({ ...cc, args: cc.args.map((a, i) => (i === +inp.dataset.carg ? { ...a, value: v } : a)) }));
                    });
                });
                root.querySelectorAll("[data-cargrm]").forEach((b) => (b.onclick = () => commit((cc) => ({ ...cc, args: cc.args.filter((_, i) => i !== +b.dataset.cargrm) }))));
                const t = root.querySelector("[data-ctail]");
                if (t) {
                    t.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); t.blur(); } });
                    t.addEventListener("change", () => { const v = t.value.trim(); commit((cc) => ({ ...cc, tail: v ? (/^[.[]/.test(v) ? v : ` ${v}`) : "" })); });
                }
                this._ddWire(root, "carg", (kv) => { const [k, ...v] = kv.split("="); commit((cc) => ({ ...cc, args: [...cc.args, { key: k, value: v.join("=") }] })); });
                root.querySelectorAll("[data-eu]").forEach((b) => (b.onclick = () => commit((cc) => {
                    const [w, d] = [b.dataset.eu[0], +b.dataset.eu.slice(1)];
                    const i = w === "n" ? 0 : 1;
                    const v = M.parseNum(cc.args[i].value) + d;
                    const other = M.parseNum(cc.args[1 - i].value);
                    if (v < (i ? 1 : 0) || v > 64 || (i === 0 && v > other) || (i === 1 && v < other)) return null;
                    return { ...cc, args: cc.args.map((a, j) => (j === i ? { ...a, value: String(v) } : a)) };
                })));
                const g = root.querySelector("[data-eugrid]");
                if (g) g.onclick = () => set0(curP, write, eu.toGrid + (c.tail || ""));
            },
        };
    }

    // PARAMS : tous les arguments + paramètres propres au synth
    _tabParams({ p, curP, write, body }) {
        const fxKeys = new Set(T.fxCatalog().flatMap((f) => f.params.map((x) => x.key)));
        const pos = p.args.filter((a) => !a.key);
        const kw = p.args.filter((a) => a.key);
        const own = T.synthParams(p.synth).filter((x) => !kw.some((a) => a.key === x.key));
        const common = ["dur", "sus", "amp", "oct", "pan", "delay", "amplify", "atk", "rel", "blur", "slide", "bend", "vib", "chop", "coarse", "rate", "lpf", "hpf", "room", "mix"].filter((k) => !kw.some((a) => a.key === k) && !own.some((o) => o.key === k));
        body.innerHTML = `
            <div class="daw-params">
                ${pos.map((a, k) => this._paramRow(k === 0 ? "arg1" : `arg${k + 1}`, a.value, k)).join("")}
                ${kw.map((a) => this._paramRow(a.key, a.value, a.key, fxKeys.has(a.key) ? "fx" : "")).join("")}
                <div class="daw-param add"><input class="daw-in" data-add="k" list="dawParams" placeholder="+ param" size="9"><input class="daw-in" data-add="v" placeholder="valeur" size="14"></div>
            </div>
            <div class="daw-kv">
                ${this._dd("addkv", `+ paramètre de ${p.synth}…`, own.map((o) => ({ label: `${o.key} = ${o.value}`, value: `${o.key}=${o.value}` })))}
                ${this._dd("addkv", "+ paramètre commun…", common.map((k) => { const v = { dur: "1", sus: "1", amp: "1", oct: "5", amplify: "1", rate: "1", lpf: "2000", hpf: "200", room: "0.5", mix: "0.3" }[k] ?? "0"; return { label: `${k} = ${v}`, value: `${k}=${v}` }; }))}
            </div>`;
        this._wireParamRows(body, curP, write);
        this._wireAdd(body, curP, write);
    }

    // FX : catalogue par catégorie ; un FX actif montre ses réglages
    _tabFx({ p, curP, write, body }) {
        const cat = T.fxCatalog();
        const has = (k) => p.args.some((a) => a.key === k);
        const active = cat.filter((f) => f.params.length && has(f.params[0].key));
        const avail = cat.filter((f) => !active.includes(f));
        body.innerHTML = `
            ${active.length ? `<div class="daw-fxactive">${active.map((f) => `
                <div class="daw-fx"><div class="daw-fxname">${esc(f.name)} <button class="daw-rm" data-fxrm="${esc(f.name)}" title="retirer l'effet et ses réglages">×</button></div>
                <div class="daw-params">${f.params.filter((x) => has(x.key)).map((x) => this._paramRow(x.key, M.getArg(p, x.key), x.key)).join("")}
                ${this._dd("addkv", "+ réglage…", f.params.filter((x) => !has(x.key)).map((x) => ({ label: `${x.key} = ${x.value}`, value: `${x.key}=${x.value}` })))}</div></div>`).join("")}</div>` : `<div class="daw-hint">aucun effet sur ce joueur</div>`}
            <div class="daw-kv">${this._dd("fxadd", `+ ajouter un effet (${avail.length})…`, avail.map((f) => ({ label: f.name, value: f.name, group: f.tag || "—", title: `${f.params.map((x) => `${x.key}=${x.value}`).join(", ")}\n${T.doc(f.name) || ""}` })))}
                <span class="daw-hint">le 1er réglage déclenche l'effet : à 0 il est éteint</span></div>`;
        this._wireParamRows(body, curP, write);
        this._wireAdd(body, curP, write);
        body.querySelectorAll("[data-fxrm]").forEach((b) => (b.onclick = () => {
            const f = cat.find((x) => x.name === b.dataset.fxrm);
            let np = curP();
            for (const x of f.params) np = M.setArg(np, x.key, null);
            write(np);
        }));
        this._ddWire(body, "fxadd", (name) => {
            const f = cat.find((x) => x.name === name);
            let np = curP();
            for (const x of f.params) if (!np.args.some((a) => a.key === x.key)) np = M.setArg(np, x.key, x.value);
            write(np);
        });
    }

    /** Menu déroulant d'actions : items {label, value, title?, group?} ; choisi → fn(value), puis remis à zéro. */
    _dd(name, placeholder, items) {
        if (!items.length) return "";
        const opt = (it) => `<option value="${esc(it.value)}" title="${esc(it.title || "")}">${esc(it.label)}</option>`;
        const grouped = items.some((it) => it.group);
        const body = grouped ? this._optGroups(items, (it) => it.group || "—", opt) : items.map(opt).join("");
        return `<select class="daw-in daw-dd" data-dd="${name}"><option value="">${esc(placeholder)}</option>${body}</select>`;
    }

    _ddWire(root, name, fn) {
        root.querySelectorAll(`[data-dd="${name}"]`).forEach((sel) => sel.addEventListener("change", () => {
            const v = sel.value;
            sel.value = "";
            sel.blur();
            if (v) fn(v, sel);
        }));
    }

    _optGroupsDiv(items, groupOf, render) {
        const groups = new Map();
        for (const it of items) { const g = groupOf(it) || "—"; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(it); }
        return [...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([g, list]) => `<div class="daw-fxgroup"><span class="daw-fxtag">${esc(g)}</span>${list.map(render).join("")}</div>`).join("");
    }

    // MOD : moduler un paramètre (TimeVars, générateurs, liens entre joueurs)
    _tabMod({ p, curP, write, body }) {
        const keys = [["0", "degrés / motif"], ...p.args.filter((a) => a.key).map((a) => [a.key, a.key])];
        let target = this._modKey ?? "amp";
        if (!this._modKeyFresh && !keys.some(([k]) => k === String(target))) target = keys.find(([k]) => k === "amp")?.[0] ?? keys[keys.length - 1][0];
        this._modKeyFresh = false;
        if (!keys.some(([k]) => k === String(target))) keys.push([String(target), `${target} (nouveau)`]);
        const tkey = target === "0" || target === 0 ? 0 : target;
        const value = M.getArg(p, tkey) ?? "";
        const tpl = T.modTemplates(value, tkey);
        const kws = T.patternKeywords();
        const others = this.doc.tracks.filter((t) => t.name !== p.player);
        body.innerHTML = `
            <div class="daw-kv">
                <label class="daw-field">paramètre <select class="daw-in" data-modkey>${keys.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(target) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
                <input class="daw-in" data-modother list="dawParams" placeholder="autre param…" size="10">
                <div class="daw-params" style="flex:1">${this._paramRow("valeur", value, tkey)}</div>
            </div>
            ${this._timeVarHtml(value)}
            <div class="daw-kv">
                ${this._dd("set", "modulation…", tpl.map((t) => ({ label: `${t.label} — ${t.value}`, value: t.value, title: t.info })))}
                ${tkey === "amp" && this._patterns?.envelopes?.length ? `<select class="daw-in" data-env><option value="">enveloppes d'amp…</option>${this._optGroups(this._patterns.envelopes, (e) => e.cat, (e) => `<option value="${esc(JSON.stringify(e.values))}">${esc(e.name)}</option>`)}</select>` : ""}
                ${this._dd("set", `tous les générateurs (${kws.length})…`, kws.map((k) => ({ label: k.name, value: k.value, title: T.doc(k.name) || k.info })))}
            </div>
            <div class="daw-kv">
                <span class="daw-hint">lier à un autre joueur :</span>
                <select class="daw-in" data-linkp>${others.map((t) => `<option>${esc(t.name)}</option>`).join("")}</select>
                <select class="daw-in" data-linka>${T.PLAYER_ATTRS.map((a) => `<option>${a}</option>`).join("")}</select>
                <button class="daw-btn sm" data-link="v">= valeur</button>
                <input class="daw-in" data-cond size="4" value="0" title="valeur comparée">
                <button class="daw-btn sm" data-link="c" title="booléen : 1 quand l'attribut vaut la valeur (FX conditionnel)">= condition ==</button>
            </div>
`;
        this._wireParamRows(body, curP, write, { keepEmpty: true });
        const set = (v) => write(M.setArg(curP(), tkey, v));
        this._wireTimeVar(body, () => M.getArg(curP(), tkey), set);
        body.querySelector("[data-modkey]").onchange = (e) => { this._modKey = e.target.value; this._renderInspector(); };
        body.querySelector("[data-modother]").addEventListener("change", (e) => { const k = e.target.value.trim(); if (/^[A-Za-z_]\w*$/.test(k)) { this._modKey = k; this._modKeyFresh = true; e.target.blur(); this._renderInspector(); } });
        this._ddWire(body, "set", (v) => set(v));
        body.querySelector("[data-env]")?.addEventListener("change", (e) => { const v = e.target.value; e.target.value = ""; if (v) set(M.pyList(JSON.parse(v))); });
        body.querySelectorAll("[data-link]").forEach((b) => (b.onclick = () => {
            const pl = body.querySelector("[data-linkp]").value, at = body.querySelector("[data-linka]").value;
            if (!pl) return;
            set(b.dataset.link === "v" ? `${pl}.${at}` : `${pl}.${at}==${body.querySelector("[data-cond]").value.trim() || 0}`);
        }));
    }

    // ── éditeur de TimeVar : var / linvar / sinvar / expvar ([valeurs], [durées]) ──

    _timeVarHtml(value) {
        const tv = M.parseTimeVar(value);
        if (!tv) return "";
        const n = tv.values.length;
        const durs = tv.durs || (tv.dursRaw ? null : [4]); // FoxDot : 4 temps par défaut
        const dAt = (i) => (durs ? durs[i % durs.length] : 1);
        const total = durs ? tv.values.reduce((a, _, i) => a + dAt(i), 0) : null;
        const kinds = [["var", "paliers"], ["linvar", "rampes"], ["sinvar", "sinus"], ["expvar", "expo"]];
        const segs = tv.values.map((v, i) => `
            <div class="daw-tvseg" style="flex:${Math.max(0.6, dAt(i))} 1 0">
                <input class="daw-in" data-tvv="${i}" value="${esc(v.trim())}" title="valeur ${i + 1}">
                ${durs ? `<input class="daw-in daw-tvd" data-tvd="${i}" value="${esc(M.fmtNum(dAt(i)))}" title="durée en temps">` : ""}
                ${n > 1 ? `<button class="daw-rm" data-tvrm="${i}" title="retirer ce palier">×</button>` : ""}
            </div>`).join("");
        return `<div class="daw-tv">
            <div class="daw-tvhead">
                ${kinds.map(([k, l]) => `<button class="daw-btn sm${tv.fn === k ? " on" : ""}" data-tvfn="${k}" title="${k}">${l}</button>`).join("")}
                <span class="daw-sep"></span>
                <button class="daw-btn sm" data-tvop="add" title="ajouter un palier (copie du dernier)">+ palier</button>
                ${durs ? `<button class="daw-btn sm" data-tvop="slow" title="durées ×2">×2</button><button class="daw-btn sm" data-tvop="fast" title="durées ÷2">÷2</button>` : ""}
                <span class="daw-hint">${total != null ? `cycle ${M.fmtNum(total)} temps` : `durées : ${esc(tv.dursRaw)}`}${tv.rest.length ? ` · ${esc(tv.rest.join(", "))}` : ""}</span>
            </div>
            ${this._timeVarSvg(tv, durs)}
            <div class="daw-tvsegs">${segs}</div>
        </div>`;
    }

    /** Courbe de la TimeVar sur un cycle (valeurs numériques seulement). */
    _timeVarSvg(tv, durs) {
        const vals = tv.values.map((v) => M.parseNum(v));
        const ok = vals.filter((v) => !isNaN(v));
        if (ok.length < 1) return "";
        const n = vals.length;
        const dAt = (i) => (durs ? durs[i % durs.length] : 1);
        const T = vals.reduce((a, _, i) => a + dAt(i), 0) || 1;
        const lo = Math.min(...ok), hi = Math.max(...ok), span = hi - lo || 1;
        const W = 300, H = 40;
        const y = (v) => (H - 4 - ((v - lo) / span) * (H - 8)).toFixed(1);
        let t = 0, d = "";
        for (let i = 0; i < n; i++) {
            const a = vals[i], b = vals[(i + 1) % n], x0 = (t / T) * W, x1 = ((t + dAt(i)) / T) * W;
            t += dAt(i);
            if (isNaN(a)) continue;
            if (tv.fn === "var" || tv.fn === "Pvar" || isNaN(b)) { d += `M${x0.toFixed(1)},${y(a)}H${x1.toFixed(1)}`; continue; }
            // rampe / sinus / expo vers la valeur suivante
            d += `M${x0.toFixed(1)},${y(a)}`;
            for (let k = 1; k <= 12; k++) {
                const f = k / 12;
                const e = tv.fn === "sinvar" ? (1 - Math.cos(Math.PI * f)) / 2 : tv.fn === "expvar" ? f * f * f : f;
                d += `L${(x0 + (x1 - x0) * f).toFixed(1)},${y(a + (b - a) * e)}`;
            }
        }
        return `<svg class="daw-tvsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}"/>
            <text x="2" y="9">${esc(M.fmtNum(hi))}</text><text x="2" y="${H - 2}">${esc(M.fmtNum(lo))}</text></svg>`;
    }

    _wireTimeVar(root, getVal, set) {
        const box = root.querySelector(".daw-tv");
        if (!box) return;
        const cur = () => M.parseTimeVar(getVal());
        const fill = (tv) => {
            // durées par palier (FoxDot fait boucler la liste des durées)
            if (!tv.durs) return tv;
            return { ...tv, durs: tv.values.map((_, i) => tv.durs[i % tv.durs.length]) };
        };
        const commit = (fn) => { const tv = cur(); if (!tv) return; const nt = fn(tv); if (nt) set(M.formatTimeVar(nt)); };
        box.querySelectorAll("[data-tvfn]").forEach((b) => (b.onclick = () => commit((tv) => ({ ...tv, fn: b.dataset.tvfn }))));
        box.querySelectorAll("[data-tvop]").forEach((b) => (b.onclick = () => commit((tv) => {
            if (b.dataset.tvop === "add") {
                const f = fill(tv);
                return { ...f, values: [...f.values, f.values[f.values.length - 1]], durs: f.durs ? [...f.durs, f.durs[f.durs.length - 1]] : f.durs };
            }
            if (!tv.durs) return null;
            const k = b.dataset.tvop === "slow" ? 2 : 0.5;
            return { ...tv, durs: tv.durs.map((x) => x * k) };
        })));
        box.querySelectorAll("[data-tvrm]").forEach((b) => (b.onclick = () => commit((tv) => {
            const f = fill(tv), i = +b.dataset.tvrm;
            return { ...f, values: f.values.filter((_, k) => k !== i), durs: f.durs ? f.durs.filter((_, k) => k !== i) : f.durs };
        })));
        const onEdit = (inp, apply) => {
            inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } });
            inp.addEventListener("change", () => { const v = inp.value.trim(); if (v) commit((tv) => apply(fill(tv), v)); });
        };
        box.querySelectorAll("[data-tvv]").forEach((inp) => onEdit(inp, (tv, v) => { const values = [...tv.values]; values[+inp.dataset.tvv] = v; return { ...tv, values }; }));
        box.querySelectorAll("[data-tvd]").forEach((inp) => onEdit(inp, (tv, v) => {
            const x = M.parseNum(v);
            if (!(x > 0)) return null;
            const durs = [...(tv.durs || tv.values.map(() => 4))];
            durs[+inp.dataset.tvd] = x;
            return { ...tv, durs };
        }));
    }

    // MÉTHODES : .every(), .unison(), .follow()… et la suite de la ligne
    _tabMethods({ p, curP, write, body }) {
        const chain = T.parseChain(p.suffix);
        const others = this.doc.tracks.filter((t) => t.name !== p.player).map((t) => t.name);
        body.innerHTML = `
            <div class="daw-chain">${chain.calls.length ? chain.calls.map((c, i) => `
                <div class="daw-param"><span class="daw-plabel">.${esc(c.name)}(</span><input class="daw-in" data-callargs="${i}" value="${esc(c.args)}" size="${Math.max(4, c.args.length + 1)}"><span class="daw-plabel">)</span>
                <button class="daw-rm" data-callrm="${i}">×</button></div>`).join("") : `<span class="daw-hint">aucune méthode</span>`}</div>
            <div class="daw-kv">
                <span class="daw-hint">.every(</span><input class="daw-in" data-evn value="4" size="3">
                <select class="daw-in" data-evm>${T.EVERY_METHODS.map((m) => `<option>${m}</option>`).join("")}</select>
                <input class="daw-in" data-eva placeholder="args" size="6"><span class="daw-hint">)</span>
                <button class="daw-btn sm" data-a="every">+ every</button>
                <span class="daw-sep"></span>
                <label class="daw-field">reste de la ligne <input class="daw-in" data-rest value="${esc(chain.rest.trim())}" size="24" placeholder="+ (0, 2) · # commentaire"></label>
            </div>
            <div class="daw-kv">${this._dd("method", "+ méthode…", T.PLAYER_METHODS.map((m) => { const a = /^p1$/.test(m.args) && others[0] ? others[0] : m.args; return { label: `.${m.name}(${a}) — ${m.info}`, value: JSON.stringify([m.name, a]), title: T.doc(m.name) }; }))}</div>`;
        const put = (calls, rest = chain.rest) => write({ ...curP(), suffix: T.formatChain({ calls, rest }) });
        const now = () => T.parseChain(curP().suffix);
        body.querySelectorAll("[data-callargs]").forEach((inp) => inp.addEventListener("change", () => {
            const ch = now(); ch.calls[+inp.dataset.callargs].args = inp.value; put(ch.calls, ch.rest);
        }));
        body.querySelectorAll("[data-callrm]").forEach((b) => (b.onclick = () => { const ch = now(); ch.calls.splice(+b.dataset.callrm, 1); put(ch.calls, ch.rest); }));
        this._ddWire(body, "method", (v) => { const [name, args] = JSON.parse(v); const ch = now(); ch.calls.push({ name, args }); put(ch.calls, ch.rest); });
        body.querySelector('[data-a="every"]').onclick = () => {
            const ch = now();
            const n = body.querySelector("[data-evn]").value.trim() || "4";
            const a = body.querySelector("[data-eva]").value.trim();
            ch.calls.push({ name: "every", args: `${n}, "${body.querySelector("[data-evm]").value}"${a ? ", " + a : ""}` });
            put(ch.calls, ch.rest);
        };
        body.querySelector("[data-rest]").addEventListener("change", (e) => {
            const ch = now();
            const v = e.target.value.trim();
            put(ch.calls, v ? " " + v : "");
        });
    }

    _wireAdd(root, curP, write) {
        this._ddWire(root, "addkv", (kv) => {
            const [k, ...v] = kv.split("=");
            write(M.setArg(curP(), k, v.join("=") || "0"));
        });
        const addK = root.querySelector('[data-add="k"]'), addV = root.querySelector('[data-add="v"]');
        if (!addK) return;
        const doAdd = () => {
            const k = addK.value.trim(), v = addV.value.trim();
            if (/^[A-Za-z_]\w*$/.test(k) && v) { addK.blur(); addV.blur(); write(M.setArg(curP(), k, v)); this.view.focus(); }
        };
        addK.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addV.focus(); } });
        addV.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doAdd(); } });
    }

    /** Lignes de paramètres : texte + glisser ↕ / molette sur le nom pour les nombres. */
    _wireParamRows(root, curP, write, { keepEmpty = false } = {}) {
        root.querySelectorAll(".daw-param[data-key]").forEach((row) => {
            const key = row.dataset.pos ? +row.dataset.key : row.dataset.key;
            const inp = row.querySelector("input");
            inp.addEventListener("change", () => {
                const v = inp.value.trim();
                inp.blur();
                if (!v && keepEmpty && M.getArg(curP(), key) == null) return;
                write(M.setArg(curP(), key, v || null));
                this.view.focus();
            });
            inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.dispatchEvent(new Event("change")); } });
            row.querySelector("[data-rm]")?.addEventListener("click", () => write(M.setArg(curP(), key, null)));
            row.querySelector("[data-mod]")?.addEventListener("click", () => { this._modKey = String(key); this._tab = "mod"; this._renderInspector(); });
            const lab = row.querySelector(".daw-plabel");
            const scrub = (start, delta, fine) => {
                const a = Math.abs(start);
                const mag = a >= 1000 ? 50 : a >= 100 ? 5 : a >= 10 ? 0.5 : a >= 1 ? 0.05 : 0.01;
                return start + delta * mag * (fine ? 0.1 : 1);
            };
            const isInt = (s) => /^-?\d+$/.test(String(s).trim());
            lab.addEventListener("mousedown", (e) => {
                const v0 = M.parseNum(inp.value);
                if (isNaN(v0)) return;
                e.preventDefault();
                const y0 = e.clientY, int = isInt(inp.value);
                document.body.classList.add("daw-scrubbing");
                this._hold = true;
                const move = (ev) => {
                    let v = scrub(v0, y0 - ev.clientY, ev.shiftKey);
                    if (int && !ev.shiftKey) v = Math.round(v);
                    inp.value = M.fmtNum(v);
                    write(M.setArg(curP(), key, inp.value), { throttle: true });
                };
                const up = () => {
                    document.body.classList.remove("daw-scrubbing");
                    this._hold = false;
                    document.removeEventListener("mousemove", move);
                    document.removeEventListener("mouseup", up);
                    this._renderInspector();
                };
                document.addEventListener("mousemove", move);
                document.addEventListener("mouseup", up);
            });
            lab.addEventListener("wheel", (e) => {
                const v0 = M.parseNum(inp.value);
                if (isNaN(v0)) return;
                e.preventDefault();
                let v = scrub(v0, e.deltaY < 0 ? 1 : -1, e.shiftKey);
                if (isInt(inp.value) && !e.shiftKey) v = Math.round(v);
                inp.value = M.fmtNum(v);
                write(M.setArg(curP(), key, inp.value), { throttle: true });
            }, { passive: false });
        });
    }

    _stopKeys(root) {
        // les touches tapées dans les champs ne déclenchent pas les raccourcis DAW
        root.querySelectorAll("input, select").forEach((el) => el.addEventListener("keydown", (e) => {
            if (e.key === "Escape") { el.blur(); this.view.focus(); }
            e.stopPropagation();
        }));
    }

    _paramRow(label, value, key, kind = "") {
        const num = !isNaN(M.parseNum(value));
        const isPos = typeof key === "number";
        return `<div class="daw-param${kind ? " " + kind : ""}" data-key="${esc(key)}" ${isPos ? 'data-pos="1"' : ""}>
            <span class="daw-plabel${num ? " num" : ""}" title="${num ? "glisser ↕ / molette (Maj : fin)" : esc(T.doc(label))}">${esc(label)}</span>
            <input class="daw-in" value="${esc(value)}" size="${Math.min(48, Math.max(4, String(value).length + 1))}">
            <button class="daw-rm daw-modbtn" data-mod title="moduler (onglet MOD)">~</button>
            ${isPos ? "" : `<button class="daw-rm" data-rm title="retirer">×</button>`}</div>`;
    }

    // ── séquenceur pas-à-pas (play) ──

    _drumGridHtml(d, p) {
        // lignes stables : une ligne déjà affichée pour ce joueur ne bouge plus et ne disparaît pas
        const used = [...new Set(d.steps.flatMap(M.drumChars))];
        const mem = this._gridMem || (this._gridMem = new Map());
        const key = "drum:" + (this.sel.track || "");
        const rows = (mem.get(key) || []).slice();
        for (const c of used) if (!rows.includes(c)) rows.push(c);
        for (const c of DRUM_PALETTE) { if (rows.length >= 6) break; if (!rows.includes(c)) rows.push(c); }
        mem.set(key, rows);
        this._drumRows = rows;
        const dur = M.getArg(p, "dur") ?? "1";
        const poly = d.steps.some((s) => s.length > 1 && !M.isDrumGroup(s));
        const groups = d.steps.filter(M.isDrumGroup).length;
        const { L, lap } = this._laps(d.steps, M.drumLapCount(d.steps));
        let h = `<div class="daw-steps-ctl"><span class="daw-hint" title="clic : ajoute / retire le son (les sons se superposent) · Alt+clic : ce son seul sur le pas">${d.steps.length} pas · dur=${esc(dur)}${poly ? " · superposés &lt;..&gt;" : ""}${groups ? ` · ${groups} pas spéciaux (…) {…} […] : clic = remplacer` : ""} · Alt+clic = son seul</span>
            ${[4, 8, 16, 32].map((n) => `<button class="daw-btn sm" data-len="${n}">${n}</button>`).join("")}
            <button class="daw-btn sm" data-op="x2" title="doubler">×2</button>
            <button class="daw-btn sm" data-op="rot" title="décaler →">⟳</button>
            <button class="daw-btn sm" data-op="clr">vider</button>
            <select class="daw-in sm" data-op="addrow"><option value="">+ son</option>${DRUM_PALETTE.filter((c) => !rows.includes(c)).map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
            ${this._lapBarHtml(L, lap)}
            <div class="daw-steps" style="--n:${d.steps.length}">`;
        for (const r of rows) {
            h += `<div class="daw-srow"><span class="daw-skey">${esc(r)}</span>`;
            d.steps.forEach((s0, i) => {
                // vue d'un tour : "(x-)" montre le son joué à ce tour
                const altTok = lap >= 0 && !!M.drumAlt(s0);
                const s = lap >= 0 ? M.drumStepAt(s0, lap) : s0;
                // pas à plusieurs sons ("x-") : chaque son allumé sur sa ligne ; "[..]" : sous-division
                const group = M.isDrumGroup(s);
                const on = !group && s.includes(r);
                const sub = group && M.drumChars(s).includes(r);
                // pas spécial : la colonne entière porte la marque, le son concerné est en demi-teinte
                const kind = group ? ` grp g-${{ "[": "sq", "(": "alt", "{": "rnd", "|": "smp" }[s[0]]}` : "";
                h += `<span class="daw-step${on ? " on" : sub ? " sub" : ""}${kind}${altTok ? " altstep" : ""}${i % 4 === 0 ? " bar" : ""}" data-step="${i}" data-ch="${esc(r)}" title="${esc(group ? `${s} — ${{ "[": "sous-division", "(": "alternance à chaque tour", "{": "au hasard", "|": "son + numéro d'échantillon" }[s[0]]} (clic : remplacer par ce son)` : s)}"></span>`;
            });
            h += `</div>`;
        }
        // amp par pas : seulement si chaque pas est un seul évènement (pas de [..] qui subdivise)
        if (d.steps.every((s) => !s.includes("["))) h += this._ampLaneHtml(d.steps.length, p, true);
        return h + `</div>`;
    }

    // ── couloir de vélocité : amp par pas (amp=[…] aligné sur les pas) ──

    _ampLaneHtml(n, p, bars) { return this._laneHtml("amp", n, p, bars); }

    /**
     * Couloir par pas : amp=[…] ou sus=[…] aligné sur les pas, réglé à la souris.
     * sus absent = la durée de chaque pas (défaut FoxDot), affichée en pointillé.
     */
    _laneHtml(key, n, p, bars) {
        const raw = M.getArg(p, key);
        const durs = M.parseNumList(M.getArg(p, "dur") ?? "1") || [1];
        const list = raw == null ? (key === "sus" ? durs : [1]) : M.parseNumList(raw);
        if (!list) return `<div class="daw-srow daw-vel"><span class="daw-skey">${key}</span><span class="daw-hint" title="${esc(raw)}">${key} modulé (${esc(raw.length > 38 ? raw.slice(0, 36) + "…" : raw)}) : onglet MOD</span></div>`;
        // sus : de quoi tenir jusqu'à 2× le pas le plus long
        const scale = key === "sus" ? Math.max(1, 2 * Math.max(...durs), ...list) : Math.max(1, ...list);
        const show = key === "sus" ? fmtDur : M.fmtNum;
        const tip = key === "sus" ? "glisser pour régler la tenue (sus) de chaque note (Alt : toutes)" : "glisser pour régler l'amp de chaque pas (Alt : tous)";
        let h = `<div class="daw-srow daw-vel${raw == null ? " dflt" : ""}" data-lane="${key}" data-scale="${scale}" title="${tip}"><span class="daw-skey">${key}</span>`;
        for (let i = 0; i < n; i++) {
            const v = list[i % list.length];
            h += `<span class="daw-velc${bars && i % 4 === 0 ? " bar" : ""}" data-vi="${i}" data-v="${v}" title="${show(v)}"><i style="height:${Math.min(100, (v / scale) * 100)}%"></i></span>`;
        }
        return h + `</div>`;
    }

    _wireAmpLane(curP, write) {
        this.insp.querySelectorAll(".daw-vel[data-scale]").forEach((lane) => this._wireLane(lane, curP, write));
    }

    _wireLane(lane, curP, write) {
        const key = lane.dataset.lane || "amp";
        const scale = +lane.dataset.scale;
        const cells = [...lane.querySelectorAll(".daw-velc")];
        // amp au 1/20 ; sus au 1/16 de temps (écrit en fractions)
        const quant = (x) => (key === "sus" ? Math.max(1 / 16, Math.round(x * 16) / 16) : Math.round(x * 20) / 20);
        const show = key === "sus" ? fmtDur : M.fmtNum;
        const setAt = (el, ev, all) => {
            const r = el.getBoundingClientRect();
            const v = Math.max(0, Math.min(scale, quant(((r.bottom - ev.clientY) / r.height) * scale)));
            for (const c of all ? cells : [el]) {
                c.dataset.v = v;
                c.title = show(v);
                c.firstElementChild.style.height = `${(v / scale) * 100}%`;
            }
        };
        // glisser : chaque pas traversé prend la hauteur de la souris (même en allant vite)
        const idxAt = (x) => cells.findIndex((c) => { const r = c.getBoundingClientRect(); return x >= r.left - 2 && x <= r.right + 2; });
        cells.forEach((el, k) => {
            el.addEventListener("mousedown", (e) => {
                e.preventDefault();
                const all = e.altKey;
                let last = k;
                this._hold = true;
                setAt(el, e, all);
                const move = (ev) => {
                    const j = idxAt(ev.clientX);
                    if (j < 0 || all) return all && setAt(el, ev, true);
                    for (let q = Math.min(last, j); q <= Math.max(last, j); q++) setAt(cells[q], ev, false);
                    last = j;
                };
                const up = () => {
                    document.removeEventListener("mousemove", move);
                    document.removeEventListener("mouseup", up);
                    this._hold = false;
                    const vals = cells.map((c) => +c.dataset.v);
                    const txt = vals.every((v) => v === vals[0]) ? show(vals[0]) : `[${vals.map(show).join(", ")}]`;
                    write(M.setArg(curP(), key, txt));
                    this._renderInspector();
                };
                document.addEventListener("mousemove", move);
                document.addEventListener("mouseup", up);
            });
        });
    }

    _wireDrumGrid(d0, curP, write) {
        const ins = this.insp;
        const getD = () => M.parseDrumString(this._firstHead(curP)) || d0;
        // layout : place de chaque coup dans les couches du code actuel, conservée à l'écriture
        const put = (steps) => write(this._putFirstHead(curP, M.formatDrumString({ quote: d0.quote, steps, order: this._drumRows || [], layout: getD().layout || [], rest: getD().rest || " " })));
        // un pas peut porter plusieurs sons : clic = ajouter/retirer CE son, Alt = ce son seul
        const has = (st, c) => !M.isDrumGroup(st) && st.includes(c);
        const rows = this._drumRows || [];
        const sortCh = (str) => [...str].sort((a, b) => (rows.indexOf(a) + 1 || 99) - (rows.indexOf(b) + 1 || 99)).join("");
        const apply = (st, c, mode) => {
            if (mode.excl) return mode.add ? c : " ";
            if (mode.add) return st === " " || M.isDrumGroup(st) ? c : has(st, c) ? st : sortCh(st + c);
            return has(st, c) ? st.replace(c, "") || " " : st;
        };
        // tours : au tour `lap`, on ne change que le son joué à ce tour (un seul son par tour)
        const { L, lap } = this._laps(d0.steps, M.drumLapCount(d0.steps));
        this._wireLapBar(L, M.drumLapCount(d0.steps));
        const lapOk = (tok) => lap >= 0 && L > 1 && (M.drumAlt(tok) || tok.length === 1);
        const edit = (tok, c, mode) => {
            if (!lapOk(tok)) return apply(tok, c, mode);
            const cur = M.drumStepAt(tok, lap);
            const v = mode.add ? c : has(cur, c) ? " " : cur;
            return M.drumSetAt(tok, lap, L, v, getD().rest || " ");
        };
        const shown = (tok) => (lapOk(tok) ? M.drumStepAt(tok, lap) : tok);
        const showCol = (i, st0) => ins.querySelectorAll(`.daw-steps .daw-step[data-step="${i}"]`).forEach((x) => {
            const st = shown(st0);
            x.classList.toggle("on", has(st, x.dataset.ch));
            x.classList.remove("sub", "grp", "g-sq", "g-alt", "g-rnd", "g-smp");
            x.title = st;
        });
        let painting = null;
        ins.querySelectorAll(".daw-steps .daw-step").forEach((el) => {
            el.addEventListener("mousedown", (e) => {
                e.preventDefault();
                const d = getD();
                const i = +el.dataset.step, ch = el.dataset.ch;
                const cur = d.steps[i];
                const seen = shown(cur);
                painting = { excl: e.altKey, add: e.altKey ? seen !== ch : !has(seen, ch) };
                this._hold = true;
                d.steps[i] = edit(cur, ch, painting);
                showCol(i, d.steps[i]);
                put(d.steps);
            });
            el.addEventListener("mouseenter", () => {
                if (painting == null) return;
                const d = getD();
                const i = +el.dataset.step;
                const val = edit(d.steps[i], el.dataset.ch, painting);
                if (d.steps[i] === val) return;
                d.steps[i] = val;
                put(d.steps);
                showCol(i, val);
            });
        });
        const endPaint = () => {
            if (painting == null) return;
            painting = null;
            this._hold = false;
            document.removeEventListener("mouseup", endPaint);
            this._renderInspector();
        };
        ins.querySelector(".daw-steps").addEventListener("mousedown", () => document.addEventListener("mouseup", endPaint));
        ins.querySelectorAll("[data-len]").forEach((b) => (b.onclick = () => {
            const d = getD(), n = +b.dataset.len;
            const steps = d.steps.slice(0, n);
            while (steps.length < n) steps.push(" ");
            put(steps);
        }));
        ins.querySelectorAll("button[data-op]").forEach((b) => (b.onclick = () => {
            const d = getD();
            if (b.dataset.op === "x2") put([...d.steps, ...d.steps]);
            else if (b.dataset.op === "rot") put([d.steps[d.steps.length - 1], ...d.steps.slice(0, -1)]);
            else if (b.dataset.op === "clr") put(d.steps.map(() => " "));
        }));
        const addrow = ins.querySelector('select[data-op="addrow"]');
        addrow.addEventListener("change", () => {
            // ajoute une ligne vide à la grille (rien n'est écrit tant qu'on n'a pas cliqué un pas)
            if (!addrow.value) return;
            const key = "drum:" + (this.sel.track || "");
            const r = this._gridMem.get(key) || [];
            if (!r.includes(addrow.value)) r.push(addrow.value);
            this._gridMem.set(key, r);
            this._renderInspector();
        });
    }

    // ── grille de notes (degrés) ──

    // ── tours : un pas alterné ([0, 2] dans une liste, (x-) dans une batterie) change à chaque tour ──

    /** Nombre de tours affichés et tour édité (-1 = tous) pour la piste sélectionnée. */
    _laps(steps, code = M.lapCount(steps)) {
        const mem = this._lapMem || (this._lapMem = new Map());
        const key = this.sel.track || "";
        const m = mem.get(key) || { n: 1, lap: 0 };
        const gcd = (a, b) => (b ? gcd(b, a % b) : a);
        const L = Math.min(16, (code * m.n) / gcd(code, m.n));
        const lap = L > 1 ? Math.min(m.lap, L - 1) : -1;
        return { L, lap };
    }

    _lapBarHtml(L, lap) {
        if (L <= 1) return `<div class="daw-laps"><button class="daw-btn sm" data-lap="add" title="faire varier le motif d'un tour à l'autre : ajoute un 2e tour à éditer">+ tour</button></div>`;
        return `<div class="daw-laps"><span class="daw-hint">tour</span>${Array.from({ length: L }, (_, k) => `<button class="daw-btn sm${k === lap ? " on" : ""}" data-lap="${k}" title="voir / éditer ce que joue le tour ${k + 1}">${k + 1}</button>`).join("")}
            <button class="daw-btn sm${lap < 0 ? " on" : ""}" data-lap="all" title="éditer tous les tours à la fois (un clic remplace le pas alterné)">tous</button>
            ${L < 16 ? `<button class="daw-btn sm" data-lap="add" title="un tour de plus">+</button>` : ""}
            <span class="daw-hint">${L} tours avant de boucler</span></div>`;
    }

    _wireLapBar(L, code = 1) {
        const key = this.sel.track || "";
        this.insp.querySelectorAll("[data-lap]").forEach((b) => (b.onclick = () => {
            const m = this._lapMem.get(key) || { n: 1, lap: 0 };
            const v = b.dataset.lap;
            // un tour de plus, en restant un multiple des pas alternés déjà écrits
            if (v === "add") { m.n = code > 1 ? L + code : L + 1; m.lap = L; }
            else if (v === "all") m.lap = -1;
            else m.lap = +v;
            this._lapMem.set(key, m);
            this._renderInspector();
        }));
    }

    _noteGridHtml(deg, p) {
        const flat = deg.steps.flatMap(M.degNotes);
        // plage stable : elle ne fait que s'agrandir pour ce joueur (la grille ne saute pas)
        const mem = this._gridMem || (this._gridMem = new Map());
        const key = "note:" + (this.sel.track || "");
        // 1re fois : marge d'un degré autour des notes ; ensuite on ne grandit que pour contenir une note
        const prev = mem.get(key) || { lo: Math.min(-2, ...flat.map((x) => x - 1)), hi: Math.max(9, ...flat.map((x) => x + 1)) };
        const lo = Math.min(prev.lo, ...flat);
        const hi = Math.max(prev.hi, ...flat);
        mem.set(key, { lo, hi });
        const durs = M.parseNumList(M.getArg(p, "dur") ?? "1");
        const raws = deg.steps.filter((x) => x && x.raw != null);
        const { L, lap } = this._laps(deg.steps);
        const lapBar = this._lapBarHtml(L, lap);
        let h = `<div class="daw-steps-ctl"><span class="daw-hint">${deg.steps.length} pas · clic = note · Maj+clic = accord · clic droit = silence (_)${L > 1 ? (lap >= 0 ? ` · édition du tour ${lap + 1} seulement` : " · édition de tous les tours") : ""}${raws.length ? ` · ${raws.length} pas texte : ${esc(raws.slice(0, 3).map((x) => x.raw).join(" "))}${raws.length > 3 ? "…" : ""}` : ""}</span>
            <button class="daw-btn sm" data-nop="add" title="ajouter un pas">+ pas</button>
            <button class="daw-btn sm" data-nop="rm" title="retirer le dernier pas">− pas</button>
            <button class="daw-btn sm" data-nop="x2">×2</button>
            <button class="daw-btn sm" data-nop="rev">rev</button>
            <button class="daw-btn sm" data-nop="up">+1</button>
            <button class="daw-btn sm" data-nop="down">−1</button>
            <button class="daw-btn sm" data-nop="rnd" title="degrés au hasard 0..7">rnd</button>
            <span class="daw-sep"></span>
            <button class="daw-btn sm" data-nop="hi" title="agrandir la grille vers l'aigu">▲ plage</button>
            <button class="daw-btn sm" data-nop="lo" title="agrandir la grille vers le grave">▼ plage</button></div>
            ${lapBar}
            <div class="daw-notes" style="--n:${deg.steps.length}">`;
        for (let d = hi; d >= lo; d--) {
            h += `<div class="daw-nrow${d % 7 === 0 ? " root" : ""}"><span class="daw-skey">${d}</span>`;
            deg.steps.forEach((s0, i) => {
                // vue d'un tour : le pas alterné montre l'élément joué à ce tour
                const alt = !!(s0 && s0.alt);
                const s = lap >= 0 ? M.stepAt(s0, lap) : s0;
                const on = (alt && lap < 0 ? [] : M.degNotes(s)).includes(d);
                const sub = alt && lap < 0 && M.degNotes(s0).includes(d);
                // pas texte (var(), flottant…) : colonne marquée, clic = remplacer par une note
                const raw = s && s.raw != null;
                const tip = raw ? `${s.raw} (clic : remplacer par ${d})` : alt ? `${M.formatDegrees({ steps: [s0], prefix: "" })} : change à chaque tour` : "";
                h += `<span class="daw-step${on ? " on" : sub ? " sub" : ""}${s === null ? " rest" : ""}${raw ? " grp g-raw" : ""}${alt ? " altstep" : ""}" data-i="${i}" data-d="${d}"${tip ? ` title="${esc(tip)}"` : ""}></span>`;
            });
            h += `</div>`;
        }
        h += this._ampLaneHtml(deg.steps.length, p, false);
        h += this._laneHtml("sus", deg.steps.length, p, false);
        if (durs) {
            h += `<div class="daw-nrow daw-durs" title="durée de chaque pas : clic = plus long, clic droit = plus court, Alt+clic = choisir"><span class="daw-skey">dur</span>${deg.steps.map((_, i) => `<span class="daw-dur" data-di="${i}">${fmtDur(durs[i % durs.length])}</span>`).join("")}</div>`;
        } else {
            const dr = M.getArg(p, "dur");
            h += `<div class="daw-nrow daw-durs"><span class="daw-skey">dur</span><span class="daw-hint" title="${esc(dr)}">dur modulé (${esc(dr.length > 38 ? dr.slice(0, 36) + "…" : dr)}) : onglet MOD</span></div>`;
        }
        return h + `</div>`;
    }

    _wireNoteGrid(deg0, curP, write) {
        const ins = this.insp;
        const getDeg = () => M.parseDegrees(this._firstHead(curP) ?? "0") || deg0;
        const put = (steps) => write(this._putFirstHead(curP, M.formatDegrees({ steps, prefix: getDeg().prefix })));
        // tours : `lap` ≥ 0 → on ne change que le pas joué à ce tour
        const { L, lap } = this._laps(deg0.steps);
        const curAt = (s) => (lap >= 0 ? M.stepAt(s, lap) : s);
        const setAt = (steps, i, v) => { steps[i] = lap >= 0 && L > 1 ? M.setStepAt(steps[i], lap, L, v) : v; };
        this._wireLapBar(L, M.lapCount(deg0.steps));
        let paint = null;
        const showStep = (i, d) => ins.querySelectorAll(`.daw-notes .daw-step[data-i="${i}"]`).forEach((x) => { x.classList.toggle("on", +x.dataset.d === d); x.classList.remove("rest", "grp", "g-raw", "sub"); });
        ins.querySelectorAll(".daw-notes .daw-step").forEach((el) => {
            el.addEventListener("mousedown", (e) => {
                e.preventDefault();
                const g = getDeg(), i = +el.dataset.i, d = +el.dataset.d;
                if (e.button === 2) setAt(g.steps, i, null);
                else if (e.shiftKey) {
                    const c = curAt(g.steps[i]);
                    const s = Array.isArray(c) ? [...c] : [];
                    const k = s.indexOf(d);
                    if (k >= 0) s.splice(k, 1); else s.push(d);
                    s.sort((a, b) => a - b);
                    setAt(g.steps, i, s.length ? s : null);
                } else {
                    // clic simple : on peint en glissant (une note par pas), une seule écriture au relâchement
                    setAt(g.steps, i, [d]);
                    paint = g;
                    this._hold = true;
                    showStep(i, d);
                    const up = () => {
                        document.removeEventListener("mouseup", up);
                        const steps = paint.steps;
                        paint = null;
                        this._hold = false;
                        put(steps);
                        this._renderInspector();
                    };
                    document.addEventListener("mouseup", up);
                    return;
                }
                put(g.steps);
                this._renderInspector();
            });
            el.addEventListener("mouseenter", () => {
                if (!paint) return;
                const i = +el.dataset.i, d = +el.dataset.d;
                setAt(paint.steps, i, [d]);
                showStep(i, d);
            });
            el.addEventListener("contextmenu", (e) => e.preventDefault());
        });
        // couloir de durées : une dur par pas, écrite en liste (ou un seul nombre si tout est égal)
        const n = deg0.steps.length;
        const putDur = (i, v) => {
            const cur = M.parseNumList(M.getArg(curP(), "dur") ?? "1");
            if (!cur) return;
            const d = Array.from({ length: n }, (_, k) => cur[k % cur.length]);
            d[i] = v;
            write(M.setArg(curP(), "dur", d.every((x) => x === d[0]) ? fmtDur(d[0]) : `[${d.map(fmtDur).join(", ")}]`));
            this._renderInspector();
        };
        ins.querySelectorAll(".daw-dur[data-di]").forEach((el) => {
            const i = +el.dataset.di;
            const curV = () => { const c = M.parseNumList(M.getArg(curP(), "dur") ?? "1") || [1]; return c[i % c.length]; };
            // valeur voisine dans l'échelle des durées usuelles
            const stepTo = (dir) => {
                const v = curV();
                const next = dir > 0 ? DUR_STEPS.find((x) => x > v + 1e-6) : [...DUR_STEPS].reverse().find((x) => x < v - 1e-6);
                return next ?? v;
            };
            el.addEventListener("mousedown", (e) => {
                e.preventDefault();
                if (e.altKey || e.button === 1) {
                    const r = el.getBoundingClientRect();
                    return this._menu(r.left, r.bottom, DUR_STEPS.map((v) => ({ label: fmtDur(v), key: Math.abs(v - curV()) < 1e-6 ? "●" : "", fn: () => putDur(i, v) })));
                }
                putDur(i, stepTo(e.button === 2 ? -1 : 1));
            });
            el.addEventListener("contextmenu", (e) => e.preventDefault());
        });
        ins.querySelectorAll("[data-nop]").forEach((b) => (b.onclick = () => {
            const op = b.dataset.nop;
            if (op === "hi" || op === "lo") {
                const key = "note:" + (this.sel.track || "");
                const r = this._gridMem.get(key);
                if (r) { if (op === "hi") r.hi += 7; else r.lo -= 7; }
                return this._renderInspector();
            }
            const g = getDeg();
            let s = g.steps;
            const mapAlt = (x, fn) => (Array.isArray(x) ? fn(x) : x && x.alt ? { alt: x.alt.map((y) => (Array.isArray(y) ? fn(y) : y)) } : x);
            switch (b.dataset.nop) {
                // pas texte {raw} : copiés tels quels, jamais transposés ni tirés au hasard
                // pas alternés : l'opération s'applique à chacun de leurs éléments
                case "add": { const last = s[s.length - 1]; s = [...s, last && (Array.isArray(last) || last.alt) ? structuredClone(last) : [0]]; break; }
                case "rm": if (s.length > 1) s = s.slice(0, -1); break;
                case "x2": s = [...s, ...s.map((x) => (x && typeof x === "object" ? structuredClone(x) : x))]; break;
                case "rev": s = [...s].reverse(); break;
                case "up": s = s.map((x) => mapAlt(x, (n) => n.map((v) => v + 1))); break;
                case "down": s = s.map((x) => mapAlt(x, (n) => n.map((v) => v - 1))); break;
                case "rnd": s = s.map((x) => mapAlt(x, () => [Math.floor(Math.random() * 8)])); break;
            }
            put(s);
            this._renderInspector();
        }));
    }
}

export const dawMode = new DawMode();
