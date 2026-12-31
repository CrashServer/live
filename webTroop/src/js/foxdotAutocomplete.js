import { playersList } from "./functionUtils";
import { oneWords } from "./oneWords.js";
import { singitWords, singitHint } from "./singitWords.js";   // Singit's synths, presets and effects (soundDesign/one/foxdot/ugens/singit/install.sh writes it)
import { ONE_FX_TABLE } from "./oneFxPresets.js";   // each One effect's presets with their settings (tools/oneFxPresets.py)   // One's sounds, kit voices and effects (soundDesign/one/foxdot/install.sh writes it)

// ---- One (soundDesign/one): its sounds after '>>', their settings inside the parentheses, its effects (fx_hall("…")) ----
const ONE_FX = ["hall", "echo", "duck", "drive"];
const oneSounds = new Map(oneWords.sounds.map((s) => [s.name, s]));
// a One sound comes with its settings, as FoxDot's synths do (sub_acid(cutoff=350, res=0.8, …)): its routing left out when it is the default
export const oneArgs = (s) => Object.entries(s.args).filter(([k, v]) => !((k === "dry" && v === 1) || (/^(to\w+|side)$/.test(k) && v === 0)))
    .map(([k, v]) => `${k}=${Math.round(v * 10000) / 10000}`).join(", ");
const oneSynths = oneWords.sounds.map((s) => ({ text: `${s.name}(${oneArgs(s)})`, displayText: s.name, tag: s.tag }));
for (const s of [...singitWords.synths, ...singitWords.sounds]) oneSynths.push({ text: `${s.name}()`, displayText: s.name, tag: "singit" });   // singitWords: Singit's synths and presets after '>>'
// PGroove / PClave styles (Patterns/Advanced.py _GROOVES, _CLAVES) as 16 steps: x a hit
const GROOVES = {
    funk: "x..x..x..x.x..x.", afrobeat: "x.x..x.x..x.x..x", breakbeat: "x..x..x...x.x.x.",
    techno: "x...x...x...x...", dnb: "x....x..x..x..x.", trap: "x..x...x..x..x..", house: "x...x.x.x...x.x.",
};
const CLAVES = { son: "x..x..x...x.x...", reverse: "x...x.x..x..x...", rumba: "x..x...x..x.x...", bossa: "x..x..x...x..x.." };

/** FoxDot's synths and One's sounds, each name once: One's .scd synths (berlin_chat…) are in FoxDot's list
 *  and One's sounds both, so they came twice; One's entry is kept (it comes with its preset's settings). */
const synthsAndOne = (synths) => {
    const byName = new Map();
    for (const s of synths || []) byName.set(s.displayText, s);
    for (const s of oneSynths) byName.set(s.displayText, s);
    return [...byName.values()];
};
// what opens the pattern lists (drum codes, melodies): suggested among the keywords instead of the codes themselves
const PATTERN_STARTERS = [
    { text: 'pat("")', displayText: 'pat - a drum pattern (list inside)' },
    { text: 'pbuild("")', displayText: 'pbuild - a drum kit pattern (list inside)' },
];
const oneFxFunctions = [
    ...ONE_FX.map((k) => ({ text: `fx_${k}("")`, displayText: `fx_${k} - One's ${k}: ${(ONE_FX_TABLE.presets[k] ? Object.keys(ONE_FX_TABLE.presets[k]) : []).join(" ")}` })),
    { text: 'fx_aux("hall", "")', displayText: "fx_aux - a second effect on aux" },
    { text: 'fx_bus("")', displayText: "fx_bus - One's EQ, glue and level on the whole mix" },
    { text: 'fx_insert("", "")', displayText: "fx_insert - an effect chain on one sound (ins=insert(\"name\"))" },
    { text: "fx_stop()", displayText: "fx_stop - stop One's effects" },
    { text: "sound(sub_acid, )", displayText: "sound - a One sound of your own" },
];
// what each setting of One's effects does (shown next to it in the list)
const FX_PARAM_INFO = {
    pre: "pre-delay, ms", size: "room size", decay: "tail, seconds", damp: "highs cut in the tail, Hz", width: "stereo width, 0-1",
    sync: "1: time from div, 0: from ms", div: "time: 2=1/4 beat, 5=1/2, 7=3/4, 8=1, 9=2 beats", ms: "time in ms (sync=0)",
    fb: "feedback: how long it repeats", tone: "highs cut, Hz", mode: "1: ping-pong",
    thr: "threshold, dB", ratio: "ratio", att: "attack, ms", rel: "release, ms", knee: "knee, dB", gain: "make-up, dB",
    key: "2: listens to side=, 1: to itself", type: "0 tape, 1 valve, 2 diode, 3 folder, 4 fuzz", drive: "how hard", level: "level, dB",
    mix: "wet/dry (an insert or the duck: on hall/echo use tohall=/toecho= on the players)",
    glue: "1: glue compressor + ceiling", ovol: "output level, dB", limit: "1: the limiter on", top: "ceiling, dB",
    lc: "low cut on (0-1)", lcf: "low cut, Hz", lsf: "low shelf, Hz", lsg: "low shelf, dB", mf: "mid, Hz", mg: "mid, dB", mq: "mid width (Q)",
    hsf: "high shelf, Hz", hsg: "high shelf, dB", hc: "high cut on (0-1)", hcf: "high cut, Hz", out: "to the speakers (0: only into another effect)",
    into: "feeds another effect: into=\"hall\"", send: "how much goes into it", at: "at=\"bar\": on the next bar",
};
const FX_ROUTING = { into: '"hall"', send: 1, out: 1, at: '"bar"' };
const fmtNum = (v) => (typeof v === "number" ? String(Math.round(v * 1000) / 1000) : String(v));
/** Inside a call: the called name and what is typed of the current argument (null when typing a value). */
const oneCall = (before) => {
    let depth = 0;
    for (let i = before.length - 1; i >= 0; i--) {
        const c = before[i];
        if (c === ")" || c === "]") depth++;
        else if (c === "(" || c === "[") {
            if (depth) { depth--; continue; }
            if (c === "[") return null;
            const name = (before.slice(0, i).match(/([A-Za-z_][\w.]*)\s*$/) || [])[1];
            const inside = before.slice(i + 1);
            const arg = inside.split(",").pop();
            if (/=/.test(arg)) return null;   // a value is being typed
            return { name, inside, prefix: arg.trim(), argc: inside.split(",").length - 1 };
        }
    }
    return null;
};

export const foxdotAutocomplete = {
    synths: [
        {text: 'abass()', displayText: 'abass'},
        {text: 'acidbass()', displayText: 'acidbass'},
        {text: 'alva()', displayText: 'alva'},
        {text: 'ambi()', displayText: 'ambi'},
        {text: 'angst()', displayText: 'angst'},
        {text: 'arpy()', displayText: 'arpy'},
        {text: 'arpymod()', displayText: 'arpymod'},
        {text: 'audioin()', displayText: 'audioin'},
        {text: 'bass()', displayText: 'bass'},
        {text: 'bbass()', displayText: 'bbass'},
        {text: 'bell()', displayText: 'bell'},
        {text: 'bellmod()', displayText: 'bellmod'},
        {text: 'blip()', displayText: 'blip'},
        {text: 'bnoise()', displayText: 'bnoise'},
        {text: 'bounce()', displayText: 'bounce'},
        {text: 'braids()', displayText: 'braids'},
        {text: 'breakcore()', displayText: 'breakcore'},
        {text: 'brown()', displayText: 'brown'},
        {text: 'bug()', displayText: 'bug'},
        {text: 'cbass()', displayText: 'cbass'},
        {text: 'charm()', displayText: 'charm'},
        {text: 'click()', displayText: 'click'},
        {text: 'cluster()', displayText: 'cluster'},
        {text: 'combs()', displayText: 'combs'},
        {text: 'crackle()', displayText: 'crackle'},
        {text: 'creep()', displayText: 'creep'},
        {text: 'cringe()', displayText: 'cringe'},
        {text: 'crunch()', displayText: 'crunch'},
        {text: 'cs80()', displayText: 'cs80'},
        {text: 'dab()', displayText: 'dab'},
        {text: 'dafbass()', displayText: 'dafbass'},
        {text: 'dbass()', displayText: 'dbass'},
        {text: 'dblbass()', displayText: 'dblbass'},
        {text: 'dirt()', displayText: 'dirt'},
        {text: 'donk()', displayText: 'donk'},
        {text: 'donorgan()', displayText: 'donorgan'},
        {text: 'dopple()', displayText: 'dopple'},
        {text: 'dub()', displayText: 'dub'},
        {text: 'dustV()', displayText: 'dustV'},
        {text: 'ebass()', displayText: 'ebass'},
        {text: 'eeri()', displayText: 'eeri'},
        {text: 'elmbass()', displayText: 'elmbass'},
        {text: 'ews()', displayText: 'ews'},
        {text: 'faim()', displayText: 'faim'},
        {text: 'fbass()', displayText: 'fbass'},
        {text: 'feel()', displayText: 'feel'},
        {text: 'four()', displayText: 'four'},
        {text: 'fuzz()', displayText: 'fuzz'},
        {text: 'glass()', displayText: 'glass'},
        {text: 'glitchbass()', displayText: 'glitchbass'},
        {text: 'glitcher()', displayText: 'glitcher'},
        {text: 'gong()', displayText: 'gong'},
        {text: 'grat()', displayText: 'grat'},
        {text: 'guit()', displayText: 'guit'},
        {text: 'gray()', displayText: 'gray'},
        {text: 'growl()', displayText: 'growl'},
        {text: 'gsynth()', displayText: 'gsynth'},
        {text: 'hnoise()', displayText: 'hnoise'},
        {text: 'ikea()', displayText: 'ikea'},
        {text: 'jbass()', displayText: 'jbass'},
        {text: 'karp()', displayText: 'karp'},
        {text: 'keys()', displayText: 'keys'},
        {text: 'klank()', displayText: 'klank'},
        {text: 'lapin()', displayText: 'lapin'},
        {text: 'latoo()', displayText: 'latoo'},
        {text: 'lazer()', displayText: 'lazer'},
        {text: 'lbass()', displayText: 'lbass'},
        {text: 'lfnoise()', displayText: 'lfnoise'},
        {text: 'loop()', displayText: 'loop'},
        {text: 'marimba()', displayText: 'marimba'},
        {text: 'mpluck()', displayText: 'mpluck'},
        {text: 'noise()', displayText: 'noise'},
        {text: 'noloop()', displayText: 'noloop'},
        {text: 'nylon()', displayText: 'nylon'},
        {text: 'onset()', displayText: 'onset'},
        {text: 'organ()', displayText: 'organ'},
        {text: 'orient()', displayText: 'orient'},
        {text: 'orientmod()', displayText: 'orientmod'},
        {text: 'pad2()', displayText: 'pad2'},
        {text: 'pads()', displayText: 'pads'},
        {text: 'pasha()', displayText: 'pasha'},
        {text: 'pbass()', displayText: 'pbass'},
        {text: 'piano()', displayText: 'piano'},
        {text: 'pianovel()', displayText: 'pianovel'},
        {text: 'pink()', displayText: 'pink'},
        {text: 'plaits()', displayText: 'plaits'},
        {text: 'plaitsX()', displayText: 'plaitsX'},
        {text: 'play()', displayText: 'play'},
        {text: 'pluck()', displayText: 'pluck'},
        {text: 'pluck2()', displayText: 'pluck2'},
        {text: 'prof()', displayText: 'prof'},
        {text: 'prophet()', displayText: 'prophet'},
        {text: 'pulse()', displayText: 'pulse'},
        {text: 'quin()', displayText: 'quin'},
        {text: 'radio()', displayText: 'radio'},
        {text: 'rave()', displayText: 'rave'},
        {text: 'razz()', displayText: 'razz'},
        {text: 'rhodes()', displayText: 'rhodes'},
        {text: 'ripple()', displayText: 'ripple'},
        {text: 'rsin()', displayText: 'rsin'},
        {text: 'saw()', displayText: 'saw'},
        {text: 'sawbass()', displayText: 'sawbass'},
        {text: 'scatter()', displayText: 'scatter'},
        {text: 'scratch()', displayText: 'scratch'},
        {text: 'sine()', displayText: 'sine'},
        {text: 'sinepad()', displayText: 'sinepad'},
        {text: 'sitar()', displayText: 'sitar'},
        {text: 'snick()', displayText: 'snick'},
        {text: 'soft()', displayText: 'soft'},
        {text: 'soprano()', displayText: 'soprano'},
        {text: 'sos()', displayText: 'sos'},
        {text: 'space()', displayText: 'space'},
        {text: 'spark()', displayText: 'spark'},
        {text: 'splaffer()', displayText: 'splaffer'},
        {text: 'splitter()', displayText: 'splitter'},
        {text: 'squish()', displayText: 'squish'},
        {text: 'ssaw()', displayText: 'ssaw'},
        {text: 'star()', displayText: 'star'},
        {text: 'stretch()', displayText: 'stretch'},
        {text: 'subbass()', displayText: 'subbass'},
        {text: 'superbass()', displayText: 'superbass'},
        {text: 'supersaw()', displayText: 'supersaw'},
        {text: 'swell()', displayText: 'swell'},
        {text: 'swiss()', displayText: 'swiss'},
        {text: 'tb303()', displayText: 'tb303'},
        {text: 'total()', displayText: 'total'},
        {text: 'tritri()', displayText: 'tritri'},
        {text: 'twang()', displayText: 'twang'},
        {text: 'varicelle()', displayText: 'varicelle'},
        {text: 'varsaw()', displayText: 'varsaw'},
        {text: 'vati()', displayText: 'vati'},
        {text: 'video()', displayText: 'video'},
        {text: 'viola()', displayText: 'viola'},
        {text: 'virus()', displayText: 'virus'},
        {text: 'waves()', displayText: 'waves'},
        {text: 'tekno()', displayText: 'tekno'},
        {text: 'wobble()', displayText: 'wobble'},
        {text: 'zap()', displayText: 'zap'}
    ],
    foxKeyword: [
        { text: 'linvar([],[])', displayText: 'linvar' },
        { text: 'var([],[])', displayText: 'var' },
        { text: 'expvar([],[])', displayText: 'expvar' },
        { text: 'sinvar([],[])', displayText: 'sinvar' },
        { text: 'Pvar([],[])', displayText: 'Pvar' },
        { text: 'PSine()', displayText: 'PSine' },
        { text: 'PMorse()', displayText: 'PMorse' },
        { text: 'genArp()', displayText: 'genArp' },
        { text: 'PBin()', displayText: 'PBin' },
        { text: 'PHex("")', displayText: 'PHex' },
        { text: 'PSaw()', displayText: 'PSaw' },
        { text: 'PTime()', displayText: 'PTime' },
        { text: 'PFrac()', displayText: 'PFrac' },
        { text: 'PFr()', displayText: 'PFr' },
        { text: 'lininf()', displayText: 'lininf' },
        { text: 'expinf()', displayText: 'expinf' },
        { text: 'PTimebin()', displayText: 'PTimebin' },
        { text: 'linmod()', displayText: 'linmod' },
        { text: 'PDrum()', displayText: 'PDrum' },
        { text: 'PChords()', displayText: 'PChords' },
        { text: 'PGauss()', displayText: 'PGauss' },
        { text: 'PLog()', displayText: 'PLog' },
        { text: 'PTrir()', displayText: 'PTrir' },
        { text: 'PCoin()', displayText: 'PCoin' },
        { text: 'PChar()', displayText: 'PChar' },
        { text: 'PMarkov()', displayText: 'PMarkov' },
        { text: 'PZero()', displayText: 'PZero' },
        { text: 'PBool()', displayText: 'PBool' },
        { text: 'melody()', displayText: 'melody' },
        { text: 'PRy()', displayText: 'PRy' },
        { text: 'norm()', displayText: 'norm' },
        { text: 'clamp()', displayText: 'clamp' },
        { text: 'lmap()', displayText: 'lmap' },
        { text: 'PRand()', displayText: 'PRand' },
        { text: 'PTuple()', displayText: 'PTuple' },
        { text: 'PWhite(0,1)', displayText: 'PWhite' },
        { text: 'PWhite(-1,1)', displayText: 'PWhite(-1,1)' },
        { text: 'PxRand()', displayText: 'PxRand' },
        { text: 'PwRand()', displayText: 'PwRand' },
        { text: 'PChain()', displayText: 'PChain' },
        { text: 'PZ12()', displayText: 'PZ12' },
        { text: 'PTree()', displayText: 'PTree' },
        { text: 'PWalk()', displayText: 'PWalk' },
        { text: 'PDelta()', displayText: 'PDelta' },
        { text: 'PSquare()', displayText: 'PSquare' },
        { text: 'PIndex()', displayText: 'PIndex' },
        { text: 'PFibMod()', displayText: 'PFibMod' },
        { text: 'PShuf()', displayText: 'PShuf' },
        { text: 'PAlt()', displayText: 'PAlt' },
        { text: 'PStretch()', displayText: 'PStretch' },
        { text: 'PPairs()', displayText: 'PPairs' },
        { text: 'PZip()', displayText: 'PZip' },
        { text: 'PZip2()', displayText: 'PZip2' },
        { text: 'PStutter()', displayText: 'PStutter' },
        { text: 'PSq()', displayText: 'PSq' },
        { text: 'P10()', displayText: 'P10' },
        { text: 'PStep()', displayText: 'PStep' },
        { text: 'PSum()', displayText: 'PSum' },
        { text: 'PRange()', displayText: 'PRange' },
        { text: 'PTri()', displayText: 'PTri' },
        { text: 'PSine()', displayText: 'PSine' },
        { text: 'PEuclid()', displayText: 'PEuclid' },
        { text: 'PEuclid2()', displayText: 'PEuclid2' },
        { text: 'PBern()', displayText: 'PBern' },
        { text: 'PBeat()', displayText: 'PBeat' },
        { text: 'PDur()', displayText: 'PDur' },
        { text: 'PDur(3,8)', displayText: 'PDur(3,8)' },
        { text: 'PDur(5,8)', displayText: 'PDur(5,8)' },
        { text: 'PBal(5,16)', displayText: 'PBal(5,16)' },
        { text: 'PDelay()', displayText: 'PDelay' },
        { text: 'PStrum()', displayText: 'PStrum' },
        { text: 'PQuicken()', displayText: 'PQuicken' },
        { text: 'PRhythm()', displayText: 'PRhythm' },
        { text: 'PJoin()', displayText: 'PJoin' },
        // ---- live2026_riga : Advanced.py ----
        { text: 'PGrowArp(0, max_notes=6, growth_rate=8)', displayText: 'PGrowArp - arpeggio that grows' },
        { text: 'PPoly(3, 4)', displayText: 'PPoly - polyrhythm durations' },
        { text: 'PPolyEuclid(3, 8, 5, 8, mode="merge")', displayText: 'PPolyEuclid - two euclids (dual: d1, d2 = ...)' },
        { text: 'PPolyPhase([0, 2, 4], [1, 1.05])', displayText: 'PPolyPhase - Reich phasing' },
        { text: 'PAdditive(2, 2, 3)', displayText: 'PAdditive - 2+2+3 durations' },
        { text: 'PMelody(I, style=1, length=16)', displayText: 'PMelody - melody on a chord (style 0-5)' },
        { text: 'PCircle(0, steps=8)', displayText: 'PCircle - circle of fifths' },
        // ---- oneFeel (Crashserver/oneFeel.py): attributes; numbers, patterns, tuples, vars. arp_info() / print() for more ----
        { text: 'swing=0.62', displayText: 'swing - off-steps late 0.5..0.75' },
        { text: 'swing_step=1/4', displayText: 'swing_step - grid, beats' },
        { text: 'nudge=[0, .1, -.05, .1]', displayText: 'nudge - timing per step -0.5..0.5' },
        { text: 'stress=[1, .6, .8, .6]', displayText: 'stress - level per step, x amp' },
        { text: 'jitter=0.1', displayText: 'jitter - random timing 0..0.5' },
        { text: 'jitter_bars=1', displayText: 'jitter_bars - repeat every N bars' },
        { text: 'groove=Groove(swing=0.6, stress=[1, .5])', displayText: 'groove - shared feel object' },
        { text: 'Groove.all = Groove(swing=0.58)', displayText: 'Groove.all - feel for all players' },
        { text: 'ratchet=P[1, 1, 2, 1]', displayText: 'ratchet - hits per event 1..16' },
        { text: 'chance=0.8', displayText: 'chance - play probability 0..1' },
        { text: 'arp=9', displayText: 'arp - n on chord: 0-59 PArp, 100+ orders' },
        { text: 'arp=100', displayText: 'arp 100 up' },
        { text: 'arp=101', displayText: 'arp 101 down' },
        { text: 'arp=102', displayText: 'arp 102 updown' },
        { text: 'arp=103', displayText: 'arp 103 updown, ends twice' },
        { text: 'arp=104', displayText: 'arp 104 downup' },
        { text: 'arp=105', displayText: 'arp 105 converge' },
        { text: 'arp=106', displayText: 'arp 106 diverge' },
        { text: 'arp=107', displayText: 'arp 107 pinky' },
        { text: 'arp=108', displayText: 'arp 108 thumb' },
        { text: 'arp=109', displayText: 'arp 109 as written' },
        { text: 'arp=110', displayText: 'arp 110 random' },
        { text: 'arp=111', displayText: 'arp 111 shuffle' },
        { text: 'arp=112', displayText: 'arp 112 walk' },
        { text: 'arp=113', displayText: 'arp 113 repeat lowest' },
        { text: 'arp=114', displayText: 'arp 114 whole chord' },
        { text: 'arp=[0, 2, 1, 3]', displayText: 'arp - own order of chord notes' },
        { text: 'arp_info(9)', displayText: 'arp_info - what arp n plays' },
        { text: 'arp_every=4', displayText: 'arp_every - beats per chord' },
        { text: 'arp_notes=3', displayText: 'arp_notes - 1 one 2 fifth 3 triad 4 7th 5 9th' },
        { text: 'arp_oct=2', displayText: 'arp_oct - octaves 1..8' },
        { text: 'arp_octmode=0', displayText: 'arp_octmode - 0 up 1 dn 2 updn 3 alt 4 rnd' },
        { text: 'arp_inv=1', displayText: 'arp_inv - inversion +/-' },
        { text: 'arp_follow=p1', displayText: 'arp_follow - chord of another player' },
        { text: 'arp_hold=1', displayText: 'arp_hold - keep chord when it rests 0/1' },
        { text: 'arp_seed=1', displayText: 'arp_seed - random seed' },
        { text: 'accent=P[1, 0, 0, 0]', displayText: 'accent - +35% amp on step (arp)' },
        { text: 'tie=P[0, 0, 1, 0]', displayText: 'tie - hold previous note (arp)' },
        { text: 'arp_slide=P[0, 0, 0, 1]', displayText: 'arp_slide - glide into step (arp)' },
        { text: 'PArp([0, 2, 4], 9)', displayText: 'PArp - arp n as a pattern' },
        { text: 'rate=KeyTune(hz=55)', displayText: 'KeyTune - sample tuned to Root' },
        { text: 'rampbars(400, 4000, last=4, every=16)', displayText: 'rampbars - ramp over last N beats' },
        { text: 'rhythms.dnb_roller.play(kick=d1, snare=d2, hat=d3)', displayText: 'rhythms - 39 drum patterns' },
        { text: 'build.tapedive(b1, d1, bars=8)', displayText: 'build - into the drop, players put back' },
        { text: 'build.classic(b1, d1, riser=n1, bars=8)', displayText: 'build roles - low drums hats snare riser' },
        { text: 'build.classic.without(1, 2)', displayText: 'build.without - drop moves n' },
        { text: 'build.stop()', displayText: 'build.stop - cancel all builds' },
        { text: 'Sweep(lpf=(300, 18000))', displayText: 'Sweep - build move from, to' },
        { text: 'Hold(amplify=0, last=4)', displayText: 'Hold - build move, fixed values' },
        { text: 'Steps(dur=[1/2, 1/4, 1/8])', displayText: 'Steps - build move, values in turn' },
        { text: 'Times(dur=2, last=8)', displayText: 'Times - build move, x own values' },
        { text: 'Scale.hirajoshi', displayText: 'Scale - 31 more scales from Singit' },
        { text: 'PGroove("funk")', displayText: 'PGroove - funk afrobeat breakbeat techno dnb trap house' },
        { text: 'PGroove("dnb", density=0.6)', displayText: 'PGroove density' },
        { text: 'PGroove("funk", evolve=8)', displayText: 'PGroove evolve - a hit moved, added or left out every 8 beats, out and home' },
        { text: 'PClave("son")', displayText: 'PClave - son reverse rumba bossa' },
        { text: 'ins="plexi_stack"', displayText: 'ins - One synths: an amp, fuzz, gate… of this player\'s own, "a+b" a chain, 0 none' },
        { text: 'PArticulation("staccato")', displayText: 'PArticulation - legato staccato tenuto marcato accent' },
        { text: 'PSustain(PDur(5, 8), 0.5)', displayText: 'PSustain - sus from durations' },
        // ---- live2026_riga : SynthPatterns (sus/amp envelopes, melodies, arps, chords) ----
        { text: 'env("")', displayText: 'env - named envelope (sus/amp)' },
        { text: 'mel("")', displayText: 'mel - named melody' },
        { text: 'arp("")', displayText: 'arp - named arpeggio' },
        { text: 'arp("", evolve=16)', displayText: 'arp evolve - changes a little every 16 beats, out and home' },
        { text: 'mel("", evolve=16)', displayText: 'mel evolve - changes a little every 16 beats, out and home' },
        { text: 'chord("")', displayText: 'chord - named chord' },
        { text: 'chords("")', displayText: 'chords - named progression' },
        { text: 'mel([1, 5], 8)', displayText: 'mel list+dur - switch every 8 beats' },
        { text: 'mel(var([1, 5], 8))', displayText: 'mel var' },
        // ---- live2026_riga : drum patterns as values ----
        { text: 'p("")', displayText: 'p - named drum pattern (alias of pat)' },
        { text: 'ppat("")', displayText: 'ppat - drum pattern -> dur' },
        { text: 'pamp("")', displayText: 'pamp - drum pattern -> amp' },
        { text: 'phits("")', displayText: 'phits - drum pattern -> hit steps' },
        { text: 'gen_khsor(4)', displayText: 'gen_khsor - random kick/hat/snare/open' },
        // ---- live2026_riga : modulate any fx parameter ----
        { text: "**lfo('lpf', rate=4, mul=0.5)", displayText: 'lfo - sine on any fx param' },
        { text: "**ramp('lpf', 200, 8000, dur=8)", displayText: 'ramp - fx param from a to b' },
        { text: "**mod('lpf', start=200, end=8000, rate=4, mul=0.2)", displayText: 'mod - ramp + lfo' },
    ],
    fFamily: [
        { text: 'fi()', displayText: 'fi - linvarIn' },
        { text: 'fo()', displayText: 'fo - linvarOut' },
        { text: 'fb()', displayText: 'fb - linvar' },
        { text: 'fe()', displayText: 'fe - expvar' },
        { text: 'fs()', displayText: 'fs - sinvar' },
        { text: 'fr()', displayText: 'fr - PWhite' },
        { text: 'fw()', displayText: 'fw - PWalk' },
        { text: 'fg()', displayText: 'fg - PGauss' },
        { text: 'ft()', displayText: 'ft - PTrir' },
        { text: 'fc()', displayText: 'fc - PCoin' },
        { text: 'fq()', displayText: 'fq - PSine' },
        { text: 'fz()', displayText: 'fz - PSaw' },
        { text: 'ff()', displayText: 'ff - PFrac' },
        { text: 'fd()', displayText: 'fd - PWalkDrunk' },
        { text: 'fl()', displayText: 'fl - PLife' },
        { text: 'fh()', displayText: 'fh - var' },
        { text: 'fn()', displayText: 'fn - linvarIn now' },
        { text: 'fon()', displayText: 'fon - linvarOut now' },
        { text: 'fbn()', displayText: 'fbn - linvar now' },
        { text: 'fen()', displayText: 'fen - expvar now' },
        { text: 'fsn()', displayText: 'fsn - Psine now' },
        { text: 'frot()', displayText: 'frot - rotate' },
        { text: 'fxr()', displayText: 'fxr - PxRand' },
        { text: 'fperlin()', displayText: 'fperlin' },
    ],
    coolFunction: [
        ...oneFxFunctions,
        { text: 'ascii_gen("Crash")', displayText: 'ascii_gen' },
        { text: 'connect()', displayText: 'connect' },
        { text: 'attack()', displayText: 'attack' },
        { text: 'lost()', displayText: 'lost' },
        { text: 'psynth()', displayText: 'psynth' },
        { text: 'psample()', displayText: 'psample' },
        { text: 'pfx()', displayText: 'pfx' },
        { text: 'ploop()', displayText: 'ploop' },
        { text: 'pshort()', displayText: 'pshort' },
        { text: 'unsolo()', displayText: 'unsolo' },
        { text: 'soloRnd()', displayText: 'soloRnd' },
        { text: 'masterAll("")', displayText: 'masterAll' },
        { text: 'voice_count()', displayText: 'voice_count' },
        { text: 'random_bpm_var()', displayText: 'random_bpm_var' },
        { text: 'random_bpm()', displayText: 'random_bpm' },
        { text: 'setseed()', displayText: 'setseed' },
        { text: 'linbpm(170, 32)', displayText: 'linbpm' },
        { text: 'darker()', displayText: 'darker' },
        { text: 'lighter()', displayText: 'lighter' },
        { text: 'drop()', displayText: 'drop' },
        { text: 'drop_bpm()', displayText: 'drop_bpm' },
        { text: 'chaos()', displayText: 'chaos' },
        { text: 'solar(14, 2)', displayText: 'solar - 14 on / 2 pause, one player plays through' },
        { text: 'solar(14, 2, keep="d1")', displayText: 'solar keep - this player always plays through' },
        { text: 'solar(30, 2, solo=0)', displayText: 'solar solo=0 - total silence' },
        { text: 'solar(6, 2, mode="rnd")', displayText: 'solar rnd - random subset pauses' },
        { text: 'solar(14, 2, depth=0.25)', displayText: 'solar depth - duck instead of cut' },
        { text: 'solar(var([14, 6], 32), 2)', displayText: 'solar var - params can be var/list/pattern' },
        { text: 'solar(0)', displayText: 'solar stop' },
        { text: 'print(solar)', displayText: 'solar status' },
        { text: 'Energy.shape("build", sections=4, bars=8)', displayText: 'Energy.shape - flat build arch verse-chorus drop strip' },
        { text: 'Energy.set(0.6)', displayText: 'Energy.set - manual energy' },
        { text: 'Energy.off()', displayText: 'Energy.off' },
        { text: 'Clock.bpm=', displayText: 'Clock' },
        { text: 'Scale.default=', displayText: 'Scale' },
        { text: 'Root.default=', displayText: 'Root' },
        { text: 'variation = Variation(16,4)', displayText: 'variation' },
        { text: 'Server.addFx()', displayText: 'Server.addFx' },
        { text: 'Server.removeFx()', displayText: 'Server.removeFx' },
        { text: 'Server.clearFx()', displayText: 'Server.clearFx' },
        { text: 'Server.listFx()', displayText: 'Server.listFx' },
        { text: 'Server.debugFx()', displayText: 'Server.debugFx' },
        // ---- live2026_riga ----
        { text: 'Server.bypassFx("")', displayText: 'Server.bypassFx - master fx on/off, settings kept' },
        { text: 'Server.bypassedFx()', displayText: 'Server.bypassedFx' },
        { text: 'masterFx("")', displayText: 'masterFx - bypass a master fx ("lpf", "one:hall")' },
        { text: 'masterFx("", remove=True)', displayText: 'masterFx remove' },
        { text: 'find_scale([0, 3, 7])', displayText: 'find_scale - scales containing these notes' },
        { text: 'envs()', displayText: 'envs - list named envelopes' },
        { text: 'mels()', displayText: 'mels - list named melodies' },
        { text: 'drum_patterns()', displayText: 'drum_patterns - list named drum patterns' },
        { text: 'drum_genres()', displayText: 'drum_genres' },
        { text: 'fx_stop("echo")', displayText: 'fx_stop one - stop one effect' },
        { text: 'compo.rec_stems(bars=8, session="", variation="")', displayText: 'compo.rec_stems - one wav per player' },
        { text: 'compo.stem_stop()', displayText: 'compo.stem_stop' },
        { text: 'compo.cell_run("", stop_after=16)', displayText: 'compo.cell_run - play a grid cell' },
        { text: 'compo.cell_display("")', displayText: 'compo.cell_display' },
        { text: 'compo.cell_save("", "", label="")', displayText: 'compo.cell_save' },
        { text: 'compo.cell_delete("")', displayText: 'compo.cell_delete' },
        { text: 'compo.cells_list()', displayText: 'compo.cells_list' },
        { text: 'compo.cell_reload()', displayText: 'compo.cell_reload' },
        { text: 'VidCtrl.load("")', displayText: 'VidCtrl.load - YouTube URL or id' },
        { text: 'VidCtrl.play()', displayText: 'VidCtrl.play' },
        { text: 'VidCtrl.pause()', displayText: 'VidCtrl.pause' },
        { text: 'VidCtrl.stop()', displayText: 'VidCtrl.stop' },
        { text: 'VidCtrl.seek(30)', displayText: 'VidCtrl.seek' },
        { text: 'VidCtrl.jump(10)', displayText: 'VidCtrl.jump - relative seconds' },
        { text: 'VidCtrl.scrub(1.5)', displayText: 'VidCtrl.scrub' },
        { text: 'VidCtrl.rate(0.75)', displayText: 'VidCtrl.rate' },
        { text: 'VidCtrl.slow()', displayText: 'VidCtrl.slow' },
        { text: 'VidCtrl.fast()', displayText: 'VidCtrl.fast' },
        { text: 'VidCtrl.normal()', displayText: 'VidCtrl.normal' },
        { text: 'VidCtrl.stutter(0.25)', displayText: 'VidCtrl.stutter' },
        { text: 'VidCtrl.loop(30, 32)', displayText: 'VidCtrl.loop' },
        { text: 'VidCtrl.bloop(2, start=30)', displayText: 'VidCtrl.bloop - loop N bars' },
        { text: 'VidCtrl.unloop()', displayText: 'VidCtrl.unloop' },
        { text: 'VidCtrl.pos([30, 45, 60], dur=2)', displayText: 'VidCtrl.pos - position pattern' },
        { text: 'VidCtrl.stut([0.25, 0.5], dur=1)', displayText: 'VidCtrl.stut - stutter pattern' },
        { text: 'VidCtrl.rates([1, 0.5, 2], dur=4)', displayText: 'VidCtrl.rates - rate pattern' },
        { text: 'VidCtrl.grain([30, 31, 32], size=0.25, dur=0.5)', displayText: 'VidCtrl.grain' },
        { text: 'VidCtrl.freeze(40, dur=0.5)', displayText: 'VidCtrl.freeze' },
        { text: 'VidCtrl.unfreeze()', displayText: 'VidCtrl.unfreeze' },
        { text: 'VidCtrl.stop_patterns()', displayText: 'VidCtrl.stop_patterns' },
        { text: 'VidCtrl(60)', displayText: 'VidCtrl(sec) - go to' },
    ],
    playerFunction: [
        { text: 'gtr()', displayText: 'gtr' },
        { text: 'chroma()', displayText: 'chroma' },
        { text: 'porta()', displayText: 'porta' },
        { text: 'gtr()', displayText: 'gtr' },
        { text: 'morph()', displayText: 'morph' },
        { text: 'trim()', displayText: 'trim' },
        { text: 'unison()', displayText: 'unison' },
        { text: 'human()', displayText: 'human' },
        { text: 'fill()', displayText: 'fill' },
        { text: 'brk()', displayText: 'brk' },
        { text: 'switch()', displayText: 'switch' },
        { text: 'clone()', displayText: 'clone' },
        { text: 'once()', displayText: 'once' },
        { text: 'start(32)', displayText: 'start' },
        { text: 'drummer()', displayText: 'drummer' },
        { text: 'solar(6, 2)', displayText: 'solar - this player breathes: on, pause' },
        { text: 'enter(0.5)', displayText: 'enter - play when Energy >= value' },
        { text: 'sometimes("stutter")', displayText: 'sometimes'},
        { text: 'often()', displayText: 'often'},
        { text: 'rarely()', displayText: 'rarely'},
        { text: 'never()', displayText: 'never'},
        { text: 'solo()', displayText: 'solo'},
        { text: 'stop()', displayText: 'stop'},
        { text: 'only()', displayText: 'only'},
        { text: 'lclip()', displayText: 'lclip'},
    ],
    patternFunction: [
        { text: 'renv()', displayText: 'renv' },
        { text: 'offadd()', displayText: 'offadd' },
        { text: 'offmul()', displayText: 'offmul' },
        { text: 'amen()', displayText: 'amen' },
        { text: 'bubble()', displayText: 'bubble' },
    ],
    drumPatterns: [
        { text: 'pbuild("techno")', displayText: 'pbuild("techno")' },
        { text: 'pbuild("ebm")', displayText: 'pbuild("ebm")' },
        { text: 'pbuild("dnb")', displayText: 'pbuild("dnb")' },
        { text: 'pbuild("house")', displayText: 'pbuild("house")' },
        { text: 'pbuild("breaks")', displayText: 'pbuild("breaks")' },
        { text: 'pbuild("halftime")', displayText: 'pbuild("halftime")' },
        { text: 'pbuild("industrial")', displayText: 'pbuild("industrial")' },
        { text: 'pbuild("reggae")', displayText: 'pbuild("reggae")' },
        { text: 'pbuild("afro")', displayText: 'pbuild("afro")' },
        { text: 'pbuild("techno", 16, fill=4)', displayText: 'pbuild fill' },
        { text: 'pbuild("techno", 8, fill=4, density=0.8)', displayText: 'pbuild full' },
        { text: 'pat("t1")', displayText: 'pat("t1") techno' },
        { text: 'pat("t2")', displayText: 'pat("t2") techno' },
        { text: 'pat("t3")', displayText: 'pat("t3") techno' },
        { text: 'pat("t4")', displayText: 'pat("t4") techno' },
        { text: 'pat("t5")', displayText: 'pat("t5") techno' },
        { text: 'pat("t6")', displayText: 'pat("t6") techno' },
        { text: 'pat("e1")', displayText: 'pat("e1") ebm' },
        { text: 'pat("e2")', displayText: 'pat("e2") ebm' },
        { text: 'pat("e3")', displayText: 'pat("e3") ebm' },
        { text: 'pat("e4")', displayText: 'pat("e4") ebm' },
        { text: 'pat("e5")', displayText: 'pat("e5") ebm' },
        { text: 'pat("d1")', displayText: 'pat("d1") dnb' },
        { text: 'pat("d2")', displayText: 'pat("d2") dnb' },
        { text: 'pat("d3")', displayText: 'pat("d3") dnb' },
        { text: 'pat("d4")', displayText: 'pat("d4") dnb' },
        { text: 'pat("d5")', displayText: 'pat("d5") dnb' },
        { text: 'pat("h1")', displayText: 'pat("h1") house' },
        { text: 'pat("h2")', displayText: 'pat("h2") house' },
        { text: 'pat("h3")', displayText: 'pat("h3") house' },
        { text: 'pat("b1")', displayText: 'pat("b1") breaks' },
        { text: 'pat("b2")', displayText: 'pat("b2") breaks' },
        { text: 'pat("b3")', displayText: 'pat("b3") breaks' },
        { text: 'pat("b4")', displayText: 'pat("b4") breaks' },
        { text: 'pat("hf1")', displayText: 'pat("hf1") halftime' },
        { text: 'pat("hf2")', displayText: 'pat("hf2") halftime' },
        { text: 'pat("hf3")', displayText: 'pat("hf3") halftime' },
        { text: 'pat("i1")', displayText: 'pat("i1") industrial' },
        { text: 'pat("i2")', displayText: 'pat("i2") industrial' },
        { text: 'pat("i3")', displayText: 'pat("i3") industrial' },
        { text: 'pat("i4")', displayText: 'pat("i4") industrial' },
        { text: 'pat("rg1")', displayText: 'pat("rg1") reggae' },
        { text: 'pat("rg2")', displayText: 'pat("rg2") reggae' },
        { text: 'pat("rg3")', displayText: 'pat("rg3") reggae' },
        { text: 'pat("af1")', displayText: 'pat("af1") afro' },
        { text: 'pat("af2")', displayText: 'pat("af2") afro' },
        { text: 'pat("af3")', displayText: 'pat("af3") afro' },
    ],
    scales: [
        { text: '"aeolian"', displayText: 'aeolian' },
        { text: '"altered"', displayText: 'altered' },
        { text: '"bebopDom"', displayText: 'bebopDom' },
        { text: '"bebopDorian"', displayText: 'bebopDorian' },
        { text: '"bebopMaj"', displayText: 'bebopMaj' },
        { text: '"bebopMelMin"', displayText: 'bebopMelMin' },
        { text: '"blues"', displayText: 'blues' },
        { text: '"chinese"', displayText: 'chinese' },
        { text: '"chromatic"', displayText: 'chromatic' },
        { text: '"custom"', displayText: 'custom' },
        { text: '"default"', displayText: 'default' },
        { text: '"diminished"', displayText: 'diminished' },
        { text: '"dorian"', displayText: 'dorian' },
        { text: '"dorian2"', displayText: 'dorian2' },
        { text: '"egyptian"', displayText: 'egyptian' },
        { text: '"freq"', displayText: 'freq' },
        { text: '"halfDim"', displayText: 'halfDim' },
        { text: '"halfWhole"', displayText: 'halfWhole' },
        { text: '"harmonicMajor"', displayText: 'harmonicMajor' },
        { text: '"harmonicMinor"', displayText: 'harmonicMinor' },
        { text: '"hungarianMinor"', displayText: 'hungarianMinor' },
        { text: '"indian"', displayText: 'indian' },
        { text: '"justMajor"', displayText: 'justMajor' },
        { text: '"justMinor"', displayText: 'justMinor' },
        { text: '"locrian"', displayText: 'locrian' },
        { text: '"locrianMajor"', displayText: 'locrianMajor' },
        { text: '"lydian"', displayText: 'lydian' },
        { text: '"lydianAug"', displayText: 'lydianAug' },
        { text: '"lydianDom"', displayText: 'lydianDom' },
        { text: '"lydianMinor"', displayText: 'lydianMinor' },
        { text: '"major"', displayText: 'major' },
        { text: '"majorPentatonic"', displayText: 'majorPentatonic' },
        { text: '"melMin5th"', displayText: 'melMin5th' },
        { text: '"melodicMajor"', displayText: 'melodicMajor' },
        { text: '"melodicMinor"', displayText: 'melodicMinor' },
        { text: '"minMaj"', displayText: 'minMaj' },
        { text: '"minor"', displayText: 'minor' },
        { text: '"minorPentatonic"', displayText: 'minorPentatonic' },
        { text: '"mixolydian"', displayText: 'mixolydian' },
        { text: '"phrygian"', displayText: 'phrygian' },
        { text: '"prometheus"', displayText: 'prometheus' },
        { text: '"romanianMinor"', displayText: 'romanianMinor' },
        { text: '"susb9"', displayText: 'susb9' },
        { text: '"wholeHalf"', displayText: 'wholeHalf' },
        { text: '"wholeTone"', displayText: 'wholeTone' },
        { text: '"yu"', displayText: 'yu' },
        { text: '"zhi"', displayText: 'zhi' }
    ],
    loopList: [
        { text: '"break4", dur=4,', displayText: 'break4' },
    ],
    fxList: [
        { text: 'vib=', displayText: 'vib' },
        { text: 'slide=', displayText: 'slide' },
        { text: 'slidefrom=', displayText: 'slidefrom' },
        { text: 'bend=', displayText: 'bend' },
        { text: 'coarse=', displayText: 'coarse' },
        { text: 'striate=', displayText: 'striate' },
        { text: 'pshift=', displayText: 'pshift' },
        { text: 'hpf=', displayText: 'hpf' },
        { text: 'lpf=', displayText: 'lpf' },
        { text: 'swell=', displayText: 'swell' },
        { text: 'bpf=', displayText: 'bpf' },
        { text: 'crush=', displayText: 'crush' },
        { text: 'dist=', displayText: 'dist' },
        { text: 'spin=', displayText: 'spin' },
        { text: 'cut=', displayText: 'cut' },
        { text: 'room=', displayText: 'room' },
        { text: 'leg=', displayText: 'leg' },
        { text: 'glide=', displayText: 'glide' },
        { text: 'spf=', displayText: 'spf' },
        { text: 'test=', displayText: 'test' },
        { text: 'mpf=', displayText: 'mpf' },
        { text: 'dfm=', displayText: 'dfm' },
        { text: 'valad=', displayText: 'valad' },
        { text: 'vadiod=', displayText: 'vadiod' },
        { text: 'dafilter=', displayText: 'dafilter' },
        { text: 'fm_sin=', displayText: 'fm_sin' },
        { text: 'fm_saw=', displayText: 'fm_saw' },
        { text: 'fm_pulse=', displayText: 'fm_pulse' },
        { text: 'disto=', displayText: 'disto' },
        { text: 'chop=', displayText: 'chop' },
        { text: 'tremolo=', displayText: 'tremolo' },
        { text: 'echo=', displayText: 'echo' },
        { text: 'pong=', displayText: 'pong' },
        { text: 'flanger=', displayText: 'flanger' },
        { text: 'formant=', displayText: 'formant' },
        { text: 'shape=', displayText: 'shape' },
        { text: 'drive=', displayText: 'drive' },
        { text: 'tanh=', displayText: 'tanh' },
        { text: 'dist2=', displayText: 'dist2' },
        { text: 'fdist=', displayText: 'fdist' },
        { text: 'fdistc=', displayText: 'fdistc' },
        { text: 'chorus=', displayText: 'chorus' },
        { text: 'dubd=', displayText: 'dubd' },
        { text: 'octafuz=', displayText: 'octafuz' },
        { text: 'tek=', displayText: 'tek' },
        { text: 'krush=', displayText: 'krush' },
        { text: 'drop=', displayText: 'drop' },
        { text: 'squiz=', displayText: 'squiz' },
        { text: 'triode=', displayText: 'triode' },
        { text: 'octer=', displayText: 'octer' },
        { text: 'feed=', displayText: 'feed' },
        { text: 'a=', displayText: 'a' },
        { text: 'r=', displayText: 'r' },
        { text: 'ehpf=', displayText: 'ehpf' },
        { text: 'elpf=', displayText: 'elpf' },
        { text: 'position=', displayText: 'position' },
        { text: 'ring=', displayText: 'ring' },
        { text: 'shift=', displayText: 'shift' },
        { text: 'comp=', displayText: 'comp' },
        { text: 'compx=', displayText: 'compx - fixed comp (One)' },
        { text: 'mbcompx=', displayText: 'mbcompx - fixed mbcomp (One)' },
        { text: 'spinx=', displayText: 'spinx - fixed spin (One)' },
        { text: 'ebx=', displayText: 'ebx - fixed eb (One)' },
        { text: 'pongx=', displayText: 'pongx - fixed pong (One)' },
        { text: 'chorus2x=', displayText: 'chorus2x - fixed chorus2 (One)' },
        { text: 'mu=', displayText: 'mu' },
        { text: 'sidechain=', displayText: 'sidechain' },
        { text: 'lofi=', displayText: 'lofi' },
        { text: 'fold=', displayText: 'fold' },
        { text: 'low=', displayText: 'low' },
        { text: 'mid=', displayText: 'mid' },
        { text: 'high=', displayText: 'high' },
        { text: 'djf=', displayText: 'djf' },
        { text: 'phaser=', displayText: 'phaser' },
        { text: 'ringz=', displayText: 'ringz' },
        { text: 'resonz=', displayText: 'resonz' },
        { text: 'room2=', displayText: 'room2' },
        { text: 'mverb=', displayText: 'mverb' },
        { text: 'stut=', displayText: 'stut' },
        { text: 'sbrk=', displayText: 'sbrk' },
        { text: 'clouds=', displayText: 'clouds' },
        { text: 'mring=', displayText: 'mring' },
        { text: 'blow=', displayText: 'blow' },
        { text: 'panR=', displayText: 'panR' },
        { text: 'vol=', displayText: 'vol' },
        { text: 'fx1=', displayText: 'fx1' },
        { text: 'fx2=', displayText: 'fx2' },
        { text: 'fx=', displayText: 'fx' },
        { text: 'output=', displayText: 'output' },
        { text: 'mon=', displayText: 'mon' }
    ],
    attackList: [
        { text: 'attackTest', displayText: 'attackTest' },
    ],
    sceneNames: [
        { text: 'boot', displayText: 'boot' },
        { text: 'startup', displayText: 'startup' },
        { text: 'clift', displayText: 'clift' },
        { text: 'stock', displayText: 'stock' },
        { text: 'audio', displayText: 'audio' },
        { text: 'video', displayText: 'video' },
        { text: 'war', displayText: 'war' },
        //{ text: 'game', displayText: 'game' },
        { text: 'server', displayText: 'server' },
        { text: 'end', displayText: 'end' },
    ],
    serverFunction: [

    ],

    // Drum patterns (loaded from server)
    drumPatterns: [],
    drumGroups: [],

    // Synth patterns (loaded from server)
    synthEnvelopes: [],
    synthMelodies: [],
    synthChords: [],

    _currentView: 'categories',
    _currentCategory: null,
    _currentCategoryType: null,
    _completionWidget: null,
    attackCategories: {},
    fxCategories: {},
    synthCategories: {},
    drumCategories: {},
    envCategories: {},
    melCategories: {},

    // Load drum patterns from JSON
    loadDrumPatterns: async function() {
        try {
            const response = await fetch('/drumPatterns.json');
            if (!response.ok) throw new Error('Failed to load drum patterns');

            const data = await response.json();

            // Convert to autocomplete format
            this.drumPatterns = data.patterns.map(p => ({
                text: `"${p.code}"`,
                displayText: p.code,
                preview: p.preview,
                category: p.category,
                fullPattern: p.pattern,
                length: p.length
            }));

            this.drumGroups = data.groups.map(g => ({
                text: `"${g.code}"`,
                displayText: g.code,
                preview: g.preview,
                category: g.category,
                items: g.items,
                isGroup: true
            }));

            // Build categories
            this.drumCategories = {};
            [...this.drumPatterns, ...this.drumGroups].forEach(item => {
                const cat = item.category;
                if (!this.drumCategories[cat]) {
                    this.drumCategories[cat] = [];
                }
                this.drumCategories[cat].push(item);
            });

            console.log(`Loaded ${this.drumPatterns.length} drum patterns, ${this.drumGroups.length} groups`);
        } catch (e) {
            console.warn('Could not load drum patterns:', e.message);
        }
    },

    // Load synth patterns from JSON
    loadSynthPatterns: async function() {
        try {
            const response = await fetch('/synthPatterns.json');
            if (!response.ok) throw new Error('Failed to load synth patterns');

            const data = await response.json();

            // Convert envelopes
            this.synthEnvelopes = data.envelopes.map(p => ({
                text: `"${p.code}"`,
                displayText: p.code,
                preview: p.preview,
                category: p.category,
                length: p.length
            }));

            // Convert melodies
            this.synthMelodies = data.melodies.map(p => ({
                text: `"${p.code}"`,
                displayText: p.code,
                preview: p.preview,
                category: p.category,
                length: p.length
            }));

            // Convert chords
            this.synthChords = data.chords.map(p => ({
                text: `"${p.code}"`,
                displayText: p.code,
                preview: p.preview,
                category: 'Chords'
            }));

            // Build envelope categories
            this.envCategories = {};
            this.synthEnvelopes.forEach(item => {
                const cat = item.category;
                if (!this.envCategories[cat]) {
                    this.envCategories[cat] = [];
                }
                this.envCategories[cat].push(item);
            });

            // Build melody categories
            this.melCategories = {};
            this.synthMelodies.forEach(item => {
                const cat = item.category;
                if (!this.melCategories[cat]) {
                    this.melCategories[cat] = [];
                }
                this.melCategories[cat].push(item);
            });

            console.log(`Loaded ${this.synthEnvelopes.length} envelopes, ${this.synthMelodies.length} melodies, ${this.synthChords.length} chords`);
        } catch (e) {
            console.warn('Could not load synth patterns:', e.message);
        }
    },

    hint: function(cm, CodeMirror) {
        const cursor = cm.getCursor();
        const token = this.getEffectiveToken(cm, cursor);
        const line = cm.getLine(cursor.line);
        const cursorPosition = cursor.ch;
        const beforeCursor = line.slice(0, cursorPosition);
        const afterCursor = line.slice(cursorPosition);

        // Reset view state for new hints
        this._currentView = 'categories';
        this._currentCategory = null;

        // Regex pour détecter un player suivi de '>>'
        const playerPattern = /([a-zA-Z0-9]+\d*)\s*>>\s*(\w*\(?)/;

        const matchPlayer = beforeCursor.match(playerPattern);
        const isInsideParentheses = (beforeCursor.match(/\(/g) || []).length > (beforeCursor.match(/\)/g) || []).length;
        const afterLastClosingParenthesis = /.*\)\s*\./;
        const loopPattern = /(loop|timestretch|gsynth|splaffer|splitter|breakcore)\(([^,)]*)$/;
        const wavetablePattern = /wavetable\(([^,)]*)$/;
        const lostPattern =/(lost|attack|fire|compose|sections)\([^)]*$/
        const pbuildPattern = /pbuild\(([^)]*)$/;
        const patPattern = /pat\(([^)]*)$/;
        const scenePattern = /!/;

        // Random player name suggestion
        if (beforeCursor.trim() === '' && afterCursor.trim() === '') {
            let randomPlayer;
            do {
                randomPlayer = String.fromCharCode(97 + Math.floor(Math.random() * 26)) + Math.floor(Math.random() * 10) + ' >> ';
            } while (playersList.includes(randomPlayer));
            return {
                list: [{ text: randomPlayer, displayText: randomPlayer }],
                from: CodeMirror.Pos(cursor.line, 0),
                to: CodeMirror.Pos(cursor.line, cursor.ch),
            };
        }
        // drum player suggestion
        else if (beforeCursor.trim().toLowerCase() === 'dr' && line.trim().toLowerCase() === 'dr') {
            let randomPlayer;
            do {
                randomPlayer = String.fromCharCode(97 + Math.floor(Math.random() * 26)) + Math.floor(Math.random() * 10) + ' >> ';
            } while (playersList.includes(randomPlayer));
            const drumPattern = `${randomPlayer}play("<x.><.><....>", sample=9, amp=1).sometimes("stutter")`;
            return {
                list: [{ text: drumPattern, displayText: 'Basic drum pattern' }],
                from: CodeMirror.Pos(cursor.line, 0),
                to: CodeMirror.Pos(cursor.line, line.length)
            };
        }
        // One: a sound's settings, an effect's presets and settings
        else if (this.oneHint(beforeCursor, cursor, CodeMirror)) {
            return this.oneHint(beforeCursor, cursor, CodeMirror);
        }
        // loop suggestion
        else if (loopPattern.test(beforeCursor) && /^[^,)]*/.test(afterCursor)) {
            const prefix = token.string.slice(0, cursorPosition - token.start).replace(/[^a-zA-Z]/g, "");
            let filteredLoops = this.loopList.filter(loop => loop.displayText.includes(prefix));
            filteredLoops = filteredLoops.filter(loop => !loop.displayText.startsWith('AKWF'));
            filteredLoops = filteredLoops.filter(loop => !loop.displayText.startsWith('WT'));
            const loopMatch = line.match(/loop|gsynth|splaffer|splitter|breakcore\("([^"]*)"/);
            const durMatch = line.match(/dur=(\d+(\.\d+)?|\d+\/\d+)/);
            const loopStart = loopMatch ? token.start : token.start;
            const loopEnd = durMatch ? durMatch.index + durMatch[0].length : cursorPosition;
            return {
              list: filteredLoops.length > 0 ? filteredLoops.sort((a, b) => a.displayText.localeCompare(b.displayText)) : this.loopList.sort((a, b) => a.displayText.localeCompare(b.displayText)),
              from: CodeMirror.Pos(cursor.line, loopStart + (prefix.length === 0 ? 1 : 0)),
              to: CodeMirror.Pos(cursor.line, loopEnd),
            }
        }
        // wavetable suggestion
        else if (wavetablePattern.test(beforeCursor) && /^[^,)]*/.test(afterCursor)) {
            const prefix = token.string.slice(0, cursorPosition - token.start).replace(/[^a-zA-Z]/g, "");
            let filteredLoops = this.loopList.filter(loop => loop.displayText.includes(prefix));
            filteredLoops = filteredLoops.filter(loop => loop.displayText.startsWith('AKWF') || loop.displayText.startsWith('WT'));
            const loopMatch = line.match(/loop\("([^"]*)"/);
            const loopStart = loopMatch ? token.start : token.start;
            return {
              list: filteredLoops.length > 0 ? filteredLoops.sort((a, b) => a.displayText.localeCompare(b.displayText)) : this.loopList.sort((a, b) => a.displayText.localeCompare(b.displayText)),
              from: CodeMirror.Pos(cursor.line, loopStart + (prefix.length === 0 ? 1 : 0)),
              to: CodeMirror.Pos(cursor.line, cursorPosition),
            }
        }
        // pbuild() — suggest genres and params inside parentheses
        else if (pbuildPattern.test(beforeCursor)) {
            const match = beforeCursor.match(pbuildPattern);
            const content = match[1]; // content inside pbuild(...)
            const functionStart = beforeCursor.lastIndexOf('pbuild(') + 7;
            const closingParen = line.indexOf(')', functionStart);
            const end = closingParen !== -1 ? closingParen : cursorPosition;

            // After first arg (comma present) — show params
            if (content.includes(',')) {
                const params = [
                    { text: 'fill=4', displayText: 'fill=4 — drum fill every N bars' },
                    { text: 'density=0.7', displayText: 'density — 0.0-1.0 hit density' },
                    { text: 'mute="hat"', displayText: 'mute — silence layers' },
                    { text: 'mute="snare"', displayText: 'mute="snare"' },
                    { text: 'mute="kick"', displayText: 'mute="kick"' },
                    { text: 'mute=["perc", "hat"]', displayText: 'mute=["perc", "hat"]' },
                    { text: 'seed=42', displayText: 'seed — reproducible pattern' },
                    { text: 'kick="X   X X X   X   "', displayText: 'kick — override kick' },
                    { text: 'hat="----------------"', displayText: 'hat — override hat' },
                    { text: 'snare="    o       o   "', displayText: 'snare — override snare' },
                ];
                return {
                    list: params,
                    from: CodeMirror.Pos(cursor.line, cursorPosition),
                    to: CodeMirror.Pos(cursor.line, cursorPosition),
                };
            }

            // First arg — show genres
            const genres = [
                { text: '"techno"', displayText: 'techno' },
                { text: '"ebm"', displayText: 'ebm' },
                { text: '"dnb"', displayText: 'dnb' },
                { text: '"house"', displayText: 'house' },
                { text: '"breaks"', displayText: 'breaks' },
                { text: '"halftime"', displayText: 'halftime' },
                { text: '"industrial"', displayText: 'industrial' },
                { text: '"reggae"', displayText: 'reggae' },
                { text: '"afro"', displayText: 'afro' },
            ];
            const prefix = content.replace(/["']/g, '').trim().toLowerCase();
            const filtered = prefix.length > 0
                ? genres.filter(g => g.displayText.startsWith(prefix))
                : genres;
            return {
                list: filtered,
                from: CodeMirror.Pos(cursor.line, functionStart),
                to: CodeMirror.Pos(cursor.line, end),
            };
        }
        // pat() — suggest pattern codes inside parentheses
        else if (patPattern.test(beforeCursor)) {
            const match = beforeCursor.match(patPattern);
            const content = match[1];
            const functionStart = beforeCursor.lastIndexOf('pat(') + 4;
            const closingParen = line.indexOf(')', functionStart);
            const end = closingParen !== -1 ? closingParen : cursorPosition;

            const codes = [
                { text: '"t1"', displayText: 't1 — techno 1' },
                { text: '"t2"', displayText: 't2 — techno 2' },
                { text: '"t3"', displayText: 't3 — techno 3' },
                { text: '"t4"', displayText: 't4 — techno 4' },
                { text: '"t5"', displayText: 't5 — techno 5' },
                { text: '"t6"', displayText: 't6 — techno 6' },
                { text: '"e1"', displayText: 'e1 — ebm 1' },
                { text: '"e2"', displayText: 'e2 — ebm 2' },
                { text: '"e3"', displayText: 'e3 — ebm 3' },
                { text: '"e4"', displayText: 'e4 — ebm 4' },
                { text: '"e5"', displayText: 'e5 — ebm 5' },
                { text: '"d1"', displayText: 'd1 — dnb 1' },
                { text: '"d2"', displayText: 'd2 — dnb 2' },
                { text: '"d3"', displayText: 'd3 — dnb 3' },
                { text: '"d4"', displayText: 'd4 — dnb 4' },
                { text: '"d5"', displayText: 'd5 — dnb 5' },
                { text: '"h1"', displayText: 'h1 — house 1' },
                { text: '"h2"', displayText: 'h2 — house 2' },
                { text: '"h3"', displayText: 'h3 — house 3' },
                { text: '"b1"', displayText: 'b1 — breaks 1' },
                { text: '"b2"', displayText: 'b2 — breaks 2' },
                { text: '"b3"', displayText: 'b3 — breaks 3' },
                { text: '"b4"', displayText: 'b4 — breaks 4' },
                { text: '"hf1"', displayText: 'hf1 — halftime 1' },
                { text: '"hf2"', displayText: 'hf2 — halftime 2' },
                { text: '"hf3"', displayText: 'hf3 — halftime 3' },
                { text: '"i1"', displayText: 'i1 — industrial 1' },
                { text: '"i2"', displayText: 'i2 — industrial 2' },
                { text: '"i3"', displayText: 'i3 — industrial 3' },
                { text: '"i4"', displayText: 'i4 — industrial 4' },
                { text: '"rg1"', displayText: 'rg1 — reggae 1' },
                { text: '"rg2"', displayText: 'rg2 — reggae 2' },
                { text: '"rg3"', displayText: 'rg3 — reggae 3' },
                { text: '"af1"', displayText: 'af1 — afro 1' },
                { text: '"af2"', displayText: 'af2 — afro 2' },
                { text: '"af3"', displayText: 'af3 — afro 3' },
            ];
            const prefix = content.replace(/["']/g, '').trim().toLowerCase();
            const filtered = prefix.length > 0
                ? codes.filter(c => c.displayText.toLowerCase().startsWith(prefix))
                : codes;
            return {
                list: filtered,
                from: CodeMirror.Pos(cursor.line, functionStart),
                to: CodeMirror.Pos(cursor.line, end),
            };
        }
        // Drum pattern suggestion (pat, p, pbuild, ppat, pamp, phits)
        else if (/(?:pat|pbuild|ppat|pamp|phits)\(\s*["']?([^"')]*)$/.test(beforeCursor) ||
                 /\bp\(\s*["']?([^"')]*)$/.test(beforeCursor)) {

            // Extract what user has typed so far
            const patMatch = beforeCursor.match(/(?:pat|pbuild|ppat|pamp|phits|(?<!\w)p)\(\s*["']?([^"')]*)$/);
            const prefix = patMatch ? patMatch[1].toLowerCase() : '';

            // Find function start position
            const funcMatch = beforeCursor.match(/(pat|pbuild|ppat|pamp|phits|(?<!\w)p)\(\s*["']?[^"']*$/);
            const funcStart = funcMatch ? beforeCursor.lastIndexOf('(') + 1 : token.start;

            // Check if quote already exists
            const hasQuote = /["']$/.test(beforeCursor.slice(0, funcStart + 1)) ||
                             beforeCursor.slice(funcStart).match(/^["']/);

            let items = [];

            if (prefix.length > 0) {
                // Filter patterns and groups by prefix
                const allItems = [...this.drumPatterns, ...this.drumGroups];
                items = allItems.filter(item =>
                    item.displayText.toLowerCase().includes(prefix)
                ).map(item => ({
                    ...item,
                    render: (element, self, data) => {
                        element.innerHTML = '';
                        element.className += ' drum-pattern-item';

                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'pattern-name';
                        nameSpan.textContent = data.displayText;

                        const previewSpan = document.createElement('span');
                        previewSpan.className = 'pattern-preview';
                        previewSpan.textContent = data.preview;

                        element.appendChild(nameSpan);
                        element.appendChild(previewSpan);
                    }
                }));
                items.sort((a, b) => a.displayText.localeCompare(b.displayText));
            } else {
                // Show categories
                items.push(this.createCategorySeparator("All", "All", "drum"));

                const sortedCategories = Object.keys(this.drumCategories)
                    .filter(key => key && key.trim() !== "")
                    .sort((a, b) => a.localeCompare(b));

                sortedCategories.forEach(categoryKey => {
                    items.push(this.createCategorySeparator(categoryKey, categoryKey, "drum"));
                });
            }

            return {
                list: items,
                from: CodeMirror.Pos(cursor.line, funcStart),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
            };
        }
        // Envelope pattern suggestion (env, e)
        else if (/(?:env|(?<!\w)e)\(\s*["']?([^"')]*)$/.test(beforeCursor)) {
            const patMatch = beforeCursor.match(/(?:env|(?<!\w)e)\(\s*["']?([^"')]*)$/);
            const prefix = patMatch ? patMatch[1].toLowerCase() : '';
            const funcStart = beforeCursor.lastIndexOf('(') + 1;

            let items = [];

            if (prefix.length > 0) {
                items = this.synthEnvelopes.filter(item =>
                    item.displayText.toLowerCase().includes(prefix)
                ).map(item => ({
                    ...item,
                    render: (element, self, data) => {
                        element.innerHTML = '';
                        element.className += ' synth-pattern-item';
                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'pattern-name';
                        nameSpan.textContent = data.displayText;
                        const previewSpan = document.createElement('span');
                        previewSpan.className = 'pattern-preview';
                        previewSpan.textContent = data.preview;
                        element.appendChild(nameSpan);
                        element.appendChild(previewSpan);
                    }
                }));
                items.sort((a, b) => a.displayText.localeCompare(b.displayText));
            } else {
                items.push(this.createCategorySeparator("All", "All", "env"));
                Object.keys(this.envCategories).sort().forEach(cat => {
                    items.push(this.createCategorySeparator(cat, cat, "env"));
                });
            }

            return {
                list: items,
                from: CodeMirror.Pos(cursor.line, funcStart),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
            };
        }
        // a player's own inserts by preset name: ins="fuzz_face+plexi_stack" (oneFX.player_inserts), each with its kind
        else if (/\bins\s*=\s*["']?[\w+]*$/.test(beforeCursor) && !/\bins\s*=\s*insert/.test(beforeCursor.slice(-40))) {
            const m = beforeCursor.match(/\bins\s*=\s*(["']?)([\w+]*)$/);
            const T = ONE_FX_TABLE, quote = m[1];
            const seg = m[2].split("+").pop();
            const from = cursorPosition - seg.length - (quote ? 0 : m[2].length - seg.length + 0);
            const close = quote && !afterCursor.startsWith(quote) ? quote : "";
            const list = [];
            for (const kind of T.inserts) for (const name of Object.keys(T.presets[kind] || {})) {
                if (!(name.includes(seg.toLowerCase()) || kind.startsWith(seg.toLowerCase()))) continue;
                list.push({ text: quote ? name + close : '"' + name + '"', displayText: name + " \u2014 " + kind, kind });
            }
            list.sort((a, b) => (a.text.startsWith(seg) ? 0 : 1) - (b.text.startsWith(seg) ? 0 : 1) || a.kind.localeCompare(b.kind) || a.text.localeCompare(b.text));
            if (!quote && !m[2]) list.push({ text: "0", displayText: "0 \u2014 no insert" });
            return { list, from: CodeMirror.Pos(cursor.line, quote ? from : cursorPosition - m[2].length), to: CodeMirror.Pos(cursor.line, cursorPosition) };
        }
        // groove / clave names inside PGroove("…") / PClave("…"), each with where its hits fall
        else if (/\bP(?:Groove|Clave)\(\s*["']?\w*$/.test(beforeCursor)) {
            const m = beforeCursor.match(/\bP(Groove|Clave)\(\s*(["']?)(\w*)$/);
            const table = m[1] === "Groove" ? GROOVES : CLAVES;
            const quote = m[2] || '"';
            const from = cursorPosition - m[3].length - m[2].length;
            const prefix = m[3].toLowerCase();
            const list = Object.entries(table)
                .filter(([name]) => name.includes(prefix))
                .map(([name, grid]) => ({
                    text: quote + name + quote,
                    displayText: name,
                    preview: grid,
                    render: (el, self, data) => {
                        el.innerHTML = "";
                        el.className += " synth-pattern-item";
                        const a = document.createElement("span"); a.className = "pattern-name"; a.textContent = data.displayText;
                        const b = document.createElement("span"); b.className = "pattern-preview"; b.textContent = data.preview;
                        el.append(a, b);
                    },
                }));
            return { list, from: CodeMirror.Pos(cursor.line, from), to: CodeMirror.Pos(cursor.line, cursorPosition) };
        }
        // Melody pattern suggestion (mel, m, arp)
        else if (/(?:mel|arp|(?<!\w)m)\(\s*["']?([^"')]*)$/.test(beforeCursor)) {
            const patMatch = beforeCursor.match(/(?:mel|arp|(?<!\w)m)\(\s*["']?([^"')]*)$/);
            const prefix = patMatch ? patMatch[1].toLowerCase() : '';
            const funcStart = beforeCursor.lastIndexOf('(') + 1;

            let items = [];

            if (prefix.length > 0) {
                items = this.synthMelodies.filter(item =>
                    item.displayText.toLowerCase().includes(prefix)
                ).map(item => ({
                    ...item,
                    render: (element, self, data) => {
                        element.innerHTML = '';
                        element.className += ' synth-pattern-item';
                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'pattern-name';
                        nameSpan.textContent = data.displayText;
                        const previewSpan = document.createElement('span');
                        previewSpan.className = 'pattern-preview';
                        previewSpan.textContent = data.preview;
                        element.appendChild(nameSpan);
                        element.appendChild(previewSpan);
                    }
                }));
                items.sort((a, b) => a.displayText.localeCompare(b.displayText));
            } else {
                items.push(this.createCategorySeparator("All", "All", "mel"));
                Object.keys(this.melCategories).sort().forEach(cat => {
                    items.push(this.createCategorySeparator(cat, cat, "mel"));
                });
            }

            return {
                list: items,
                from: CodeMirror.Pos(cursor.line, funcStart),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
            };
        }
        // Chord pattern suggestion
        else if (/(?:chord|chords)\(\s*["']?([^"')]*)$/.test(beforeCursor)) {
            const patMatch = beforeCursor.match(/(?:chord|chords)\(\s*["']?([^"')]*)$/);
            const prefix = patMatch ? patMatch[1].toLowerCase() : '';
            const funcStart = beforeCursor.lastIndexOf('(') + 1;

            let items = this.synthChords.filter(item =>
                item.displayText.toLowerCase().includes(prefix)
            ).map(item => ({
                ...item,
                render: (element, self, data) => {
                    element.innerHTML = '';
                    element.className += ' synth-pattern-item';
                    const nameSpan = document.createElement('span');
                    nameSpan.className = 'pattern-name';
                    nameSpan.textContent = data.displayText;
                    const previewSpan = document.createElement('span');
                    previewSpan.className = 'pattern-preview';
                    previewSpan.textContent = data.preview;
                    element.appendChild(nameSpan);
                    element.appendChild(previewSpan);
                }
            }));
            items.sort((a, b) => a.displayText.localeCompare(b.displayText));

            return {
                list: items,
                from: CodeMirror.Pos(cursor.line, funcStart),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
            };
        }
        // lost and attack suggestion
        // lost, attack, fire, compose, sections suggestion
        else if (lostPattern.test(beforeCursor)) {
            const prefix = token.string.slice(0, cursorPosition - token.start).replace(/[^a-zA-Z]/g, "");
            const match = line.match(/(lost|attack|fire|compose|sections)\(([^)]*)\)?$/);

            if (!match) return null;

            const funcName = match[1];
            const functionStart = match.index + match[0].indexOf('(') + 1;
            const content = match[2]; // Content between parentheses

            // Detect if we're on the second argument (section name)
            // e.g. fire("edge93", "intro") — cursor after the comma
            const secondArgFuncs = ['fire', 'compose', 'attack'];
            const commaMatch = content.match(/^["']([^"']+)["']\s*,\s*(.*)$/);
            const isSecondArg = secondArgFuncs.includes(funcName) && commaMatch;

            if (isSecondArg) {
                // Second argument: show sections for the matched attack
                const attackName = commaMatch[1];
                const secContent = commaMatch[2]; // what's after the comma
                const secPrefix = secContent.replace(/["']/g, '').trim().toLowerCase();

                // Find attack in attackList
                const attackItem = this.attackList.find(a => a.displayText === attackName);
                const sections = (attackItem && attackItem.sections) || [];

                if (sections.length === 0) {
                    return null; // No sections available
                }

                // Build section hints
                let sectionHints = sections.map(s => ({
                    text: `"${s.name}"`,
                    displayText: s.name + (s.beats ? ` (${s.beats}b)` : ''),
                }));

                if (secPrefix.length > 0) {
                    sectionHints = sectionHints.filter(s => s.displayText.toLowerCase().includes(secPrefix));
                }

                // Calculate replacement range for second arg
                const commaPos = content.indexOf(',');
                const secStart = functionStart + commaPos + 1;
                // Find where to end replacement
                const closingParen = line.indexOf(')', secStart);
                const secEnd = closingParen !== -1 ? closingParen : cursorPosition;

                return {
                    list: sectionHints,
                    from: CodeMirror.Pos(cursor.line, secStart),
                    to: CodeMirror.Pos(cursor.line, secEnd),
                };
            }

            // First argument: show attack names (existing behavior)
            let start, end;

            if (content.trim() === '') {
                start = functionStart;
                end = functionStart;
            } else if (content.includes('"') || content.includes("'")) {
                start = functionStart;
                const closingParen = line.indexOf(')', functionStart);
                end = closingParen !== -1 ? closingParen : cursorPosition;
            } else {
                start = functionStart;
                const closingParen = line.indexOf(')', functionStart);
                end = closingParen !== -1 ? closingParen : cursorPosition;
            }

            let filteredLost = [];

            // If there's a prefix, filter attacks
            if (prefix.length > 0) {
                filteredLost = this.attackList.filter(lost => lost.displayText.toLowerCase().includes(prefix.toLowerCase()));
                filteredLost.sort((a, b) => a.displayText.localeCompare(b.displayText));
            } else {
                // No prefix: show categories only
                // Add "All" category first
                filteredLost.push(this.createCategorySeparator("All", "All", "attack"));

                // Add other categories sorted alphabetically
                const sortedCategories = Object.keys(this.attackCategories)
                    .filter(key => key && key.trim() !== "" && key !== "Uncategorized")
                    .sort((a, b) => a.localeCompare(b));

                sortedCategories.forEach(categoryKey => {
                    filteredLost.push(this.createCategorySeparator(categoryKey, categoryKey, "attack"));
                });
            }

            return {
              list: filteredLost,
              from: CodeMirror.Pos(cursor.line, start),
              to: CodeMirror.Pos(cursor.line, end),
            }
        }
        // Scene suggestion
        else if (scenePattern.test(beforeCursor)) {
            const prefix = token.string.slice(0, cursorPosition).replace(/[^a-zA-Z]/g, "");
            const filteredScenes = this.sceneNames.filter(scene => scene.displayText.startsWith(prefix));
            const end = line.match(/\s./)
            return {
                list: filteredScenes.length > 0 ? filteredScenes : this.sceneNames,
                from: CodeMirror.Pos(cursor.line, token.start +1),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
            };
        }
        // Scale suggestion
        // Scale suggestion: Scale.default=, Scale.default = , Scale.default = "min… (any spacing, with or without the quote)
        else if (/Scale\.default\s*=\s*["']?\w*$/.test(beforeCursor)) {
            const m = beforeCursor.match(/Scale\.default\s*=\s*(["']?)(\w*)$/);
            const prefix = m[2];
            const filteredScales = this.scales.filter(scale => scale.displayText.startsWith(prefix));
            return {
            list: filteredScales.length > 0 ? filteredScales.sort((a, b) => a.displayText.localeCompare(b.displayText)) : this.scales.sort((a, b) => a.displayText.localeCompare(b.displayText)),
            from: CodeMirror.Pos(cursor.line, cursor.ch - m[1].length - m[2].length),
            to: CodeMirror.Pos(cursor.line, cursor.ch),
            };
        }
        // Fx, keyword, player function suggestion
        else if (isInsideParentheses) {
            const prefix = token.string.slice(0, cursorPosition - token.start).replace(/[^a-zA-Z0-9_:]/g, "");
            let foxdotKeyword = [];

            // Fx suggestion
            if (prefix.startsWith('x')) {
                const fxPrefix = prefix.slice(1,).toLowerCase();

                // Si on tape juste 'x' sans autre caractère, afficher les catégories
                if (fxPrefix === '') {
                    // Add "All" category first
                    foxdotKeyword.push(this.createCategorySeparator("All", "All", "fx"));

                    // Add other categories sorted alphabetically
                    const sortedFxCategories = Object.keys(this.fxCategories)
                        .filter(key => key && key.trim() !== "" && key !== "Uncategorized")
                        .sort((a, b) => a.localeCompare(b));

                    sortedFxCategories.forEach(categoryKey => {
                        foxdotKeyword.push(this.createCategorySeparator(categoryKey, categoryKey, "fx"));
                    });
                } else {
                    // Si on a tapé plus que 'x', filtrer les FX
                    foxdotKeyword = this.fxList.filter(f => f.displayText.toLowerCase().startsWith(fxPrefix));
                }
            }
            // Keyword and pattern function suggestion
            else {
                // the drum pattern codes (af10, hf3...) are offered inside pat("…"), pbuild("…"), p("…")... and the
                // melodies inside mel("…") / arp("…"): here only those functions, not hundreds of codes in every word
                const combinedKeyword = [...this.foxKeyword, ...this.patternFunction, ...this.fFamily, ...PATTERN_STARTERS];
                foxdotKeyword = combinedKeyword.filter(f => f.displayText.toLowerCase().startsWith(prefix.toLowerCase()));;
            }
            return {
                list: foxdotKeyword.sort((a, b) => a.displayText.localeCompare(b.displayText)),
                from: CodeMirror.Pos(cursor.line, token.start),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
                };
        }
        // player function suggestion
        else if (afterLastClosingParenthesis.test(beforeCursor)) {
            const prefix = token.string;
            const filteredPlayerFunction = this.playerFunction.filter(f => f.displayText.startsWith(prefix));
            return {
                list: filteredPlayerFunction.length > 0 ? filteredPlayerFunction.sort((a, b) => a.displayText.localeCompare(b.displayText)) : this.playerFunction.sort((a, b) => a.displayText.localeCompare(b.displayText)),
                from: CodeMirror.Pos(cursor.line, token.start),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
            };
        }
        // Synth suggestion
        else if (matchPlayer) {
            const prefix = token.string.slice(0, cursorPosition - token.start).replace(/[^a-zA-Z0-9_]/g, "");
            let filteredSynths = [];

            const synthPrefix = prefix.toLowerCase();

            // Détecter si des parenthèses existent déjà après le synth actuel
            const hasParenthesesAfter = afterCursor.trimStart().startsWith('(');

            if (synthPrefix === '') {
                // Add "All" category first
                filteredSynths.push(this.createCategorySeparator("All", "All", "synth"));

                // Add other categories sorted alphabetically
                const sortedSynthCategories = Object.keys(this.synthCategories)
                    .filter(key => key && key.trim() !== "" && key !== "Uncategorized")
                    .sort((a, b) => a.localeCompare(b));

                sortedSynthCategories.forEach(categoryKey => {
                    filteredSynths.push(this.createCategorySeparator(categoryKey, categoryKey, "synth"));
                });
            } else {
                // anywhere in the name ("bass": dbass, sub_bass, bass808...), those that start with it first
                filteredSynths = synthsAndOne(this.synths).filter(synth => synth.displayText.toLowerCase().includes(synthPrefix));

                // Si des parenthèses existent déjà, retirer les parenthèses du text des synths
                if (hasParenthesesAfter) {
                    filteredSynths = filteredSynths.map(synth => ({
                        text: synth.displayText, // Juste le nom, sans ()
                        displayText: synth.displayText,
                        tag: synth.tag
                    }));
                }
            }

            // Calculer le 'to' : si des parenthèses existent, remplacer jusqu'au nom du synth uniquement
            let toPos = cursor;
            if (hasParenthesesAfter && synthPrefix !== '') {
                // Trouver la position de la parenthèse ouvrante
                const openParenPos = line.indexOf('(', cursorPosition);
                if (openParenPos !== -1) {
                    toPos = CodeMirror.Pos(cursor.line, openParenPos);
                }
            }

            return {
                list: filteredSynths.length > 0
                    ? filteredSynths.sort((a, b) => {
                        const sa = !!synthPrefix && a.displayText.toLowerCase().startsWith(synthPrefix);
                        const sb = !!synthPrefix && b.displayText.toLowerCase().startsWith(synthPrefix);
                        return sa !== sb ? (sa ? -1 : 1) : a.displayText.localeCompare(b.displayText);
                    })
                    : this.synths.sort((a, b) => a.displayText.localeCompare(b.displayText)),
                from: CodeMirror.Pos(cursor.line, (token.string.trim() == "") ? token.start +1 : token.start ),
                to: toPos,
            };
        }
        else {
            // the whole dotted name before the cursor: VidCtrl.j, compo.cell, Server.by, fx_h
            const prefix = (beforeCursor.match(/[\w.]+$/) || [""])[0];
            const filteredCoolFunctions = this.coolFunction.filter(f => f.displayText.startsWith(prefix));
            return {
                list: filteredCoolFunctions.length > 0 ? filteredCoolFunctions.sort((a, b) => a.displayText.localeCompare(b.displayText)) : this.coolFunction.sort((a, b) => a.displayText.localeCompare(b.displayText)),
                from: CodeMirror.Pos(cursor.line, cursorPosition - prefix.length),
                to: CodeMirror.Pos(cursor.line, cursorPosition),
            };

        }
    },

    /** One's words: inside sub_acid(…) its settings (with the preset's values), inside fx_hall(…) its presets, then its settings. */
    oneHint: function(beforeCursor, cursor, CodeMirror) {
        const call = oneCall(beforeCursor);
        if (!call || !call.name) return null;
        const at = (n) => ({ from: CodeMirror.Pos(cursor.line, cursor.ch - n), to: CodeMirror.Pos(cursor.line, cursor.ch) });
        const snd = oneSounds.get(call.name.replace(/\.steps$/, ""));
        // the first argument, nothing typed: the notes (patterns, mel(), chords()...) as for any synth;
        // its settings come as soon as a letter is typed, or after a comma
        if (snd && call.argc === 0 && !call.prefix) return null;
        if (snd) {
            const p = call.prefix.toLowerCase();
            // its routing (tohall, toecho... side, dry) left out: rarely typed, it buried the settings
            const list = Object.entries(snd.args).filter(([k]) => k.startsWith(p) && !/^(to\w+|side|dry)$/.test(k) && !new RegExp(`\\b${k}\\s*=`).test(call.inside))
                .map(([k, v]) => ({ text: `${k}=${fmtNum(v)}`, displayText: `${k}=${fmtNum(v)}` }));
            return list.length ? { list, ...at(call.prefix.length) } : null;
        }
        return this.oneFxHint(call, at);
    },

    /** fx_hall("…") fx_echo fx_duck fx_drive fx_aux("kind", "…") fx_bus("…") fx_insert("name", "kind", "…"):
     *  the presets with their settings (picking one writes them all out, to change any), then each setting. */
    oneFxHint: function(call, at) {
        const m = /^fx_(hall|echo|duck|drive|aux|bus|insert)$/.exec(call.name);
        if (!m) return null;
        const fn = m[1], T = ONE_FX_TABLE;
        const strs = [...call.inside.matchAll(/["']([^"']*)["']/g)].map((x) => x[1]);
        // which argument holds the kind and which the preset
        const kindArg = fn === "aux" ? 0 : fn === "insert" ? 1 : -1, presetArg = kindArg + 1;
        const kind = kindArg < 0 ? fn : strs[kindArg];
        const quoted = /^["']([^"']*)$/.exec(call.prefix);
        const typed = (quoted ? quoted[1] : call.prefix).toLowerCase();
        const wrap = (list) => (list.length ? { list, ...at(call.prefix.length) } : null);
        if (fn === "insert" && call.argc === 0) return null;   // its name: yours
        if (call.argc === kindArg) {
            const kinds = fn === "insert" ? T.inserts : ["hall", "echo", "duck", "drive"];
            return wrap(kinds.filter((k) => k.startsWith(typed)).map((k) => ({ text: `"${k}"`, displayText: `${k} (kind)` })));
        }
        const sendFx = ["hall", "echo"].includes(kind) || fn === "aux";
        const shown = (k) => !(sendFx && k === "mix");   // mix on a send effect: the trap (louder, not wetter)
        const settings = (o) => Object.entries(o).filter(([k]) => shown(k) && !(kind === "echo" && ((k === "ms" && o.sync !== 0) || (k === "div" && o.sync === 0))));
        if (call.argc === presetArg && (quoted || call.prefix === "") && T.presets[kind]) {
            const list = Object.entries(T.presets[kind]).filter(([name]) => name.startsWith(typed.replace(/[^a-z0-9]+/g, "_"))).map(([name, vals]) => {
                // the preset's own settings (what makes it that preset): the rest stays at the defaults
                const kv = settings(vals).map(([k, v]) => `${k}=${fmtNum(v)}`);
                return { text: `"${name}", ${kv.join(", ")}`, displayText: `${name} — ${settings(vals).map(([k, v]) => `${k} ${fmtNum(v)}`).join(" · ")}` };
            });
            if (list.length) return wrap(list);
        }
        const args = { ...(T.defaults[kind] || {}), ...(fn === "insert" ? { dry: 1, tohall: 0, toecho: 0, into: '"name"', at: '"bar"' } : fn === "bus" ? { at: '"bar"' } : FX_ROUTING) };
        const p = call.prefix.toLowerCase();
        return wrap(settings(args).filter(([k]) => k.startsWith(p) && !new RegExp(`\\b${k}\\s*=`).test(call.inside))
            .map(([k, v]) => ({ text: `${k}=${fmtNum(v)}`, displayText: `${k}=${fmtNum(v)}${FX_PARAM_INFO[k] ? `  — ${FX_PARAM_INFO[k]}` : ""}` })));
    },

    // create separator for categories
    createCategorySeparator: function(text, categoryKey, categoryType = 'attack') {
        return {
            text: "",
            displayText: text + " →",
            className: "autocomplete-category-separator",
            categoryKey: categoryKey,
            categoryType: categoryType,
            render: function(element, self, data) {
                element.className += " autocomplete-category-separator";
                element.innerHTML = `<span class="category-text">${data.displayText}</span>`;
                element.style.cursor = 'pointer';
                element.setAttribute('data-category', data.categoryKey);
                element.setAttribute('data-category-type', data.categoryType);
            },
            hint: function(cm, self, data) {
                return false;
            }
        };
    },

    // create back button for categories
    createBackButton: function(categoryKey) {
        return {
            text: "",
            displayText: `← ${categoryKey}`,
            className: "autocomplete-back-button",
            render: function(element, self, data) {
                element.className += " autocomplete-back-button";
                element.innerHTML = `<span class="back-text">${data.displayText}</span>`;
                element.style.cursor = 'pointer';
            },
            hint: function(cm, self, data) {
                return false;
            }
        };
    },

    // Create category list
    /**
     * Extract unique categories from a list of items.
     * @param {Array} itemList - The list of items to categorize
     * @param {String} categoryField - The field name containing the category (e.g., 'category', 'tag')
     * @returns {Object} Object with unique categories as keys and their related items in array.
     * Exemple: { "Cover": [...], "Original": [...], "Remix": [...] }
     */
    getCategoriesFromList: function(itemList, categoryField = 'category') {
        if (!itemList || itemList.length === 0) {
            return {};
        }

        const categorizedItems = {};

        itemList.forEach(item => {
            const categoryString = item[categoryField] || '';

            const categories = categoryString.split(',').map(cat => cat.trim()).filter(cat => cat !== '');

            if (categories.length === 0) {
                categories.push('Uncategorized');
            }

            categories.forEach(category => {
                const normalizedCategory = category.charAt(0).toUpperCase() + category.slice(1).toLowerCase();

                if (!categorizedItems[normalizedCategory]) {
                    categorizedItems[normalizedCategory] = [];
                }

                categorizedItems[normalizedCategory].push(item);
            });
        });

        // Sort items within each category alphabetically
        Object.keys(categorizedItems).forEach(category => {
            categorizedItems[category].sort((a, b) =>
                a.displayText.localeCompare(b.displayText)
            );
        });

        return categorizedItems;
    },

    /**
     * Legacy method for backward compatibility
     */
    getAttackCategories: function() {
        return this.getCategoriesFromList(this.attackList, 'category');
    },

    /**
     * Get FX categories from the FX list
     */
    getFxCategories: function() {
        return this.getCategoriesFromList(this.fxList, 'tag');
    },

    /**
     * Get Synth categories from the Synth list
     */
    getSynthCategories: function() {
        return this.getCategoriesFromList(synthsAndOne(this.synths), 'tag');
    },

    // show elements of a category
    /**
     * Show category items with customizable rendering
     * @param {Object} cm - CodeMirror instance
     * @param {String} categoryKey - The category to display
     * @param {String} categoryType - Type of category ('attack' or 'fx')
     * @returns {Object} Hint object with list of items
     */
    showCategoryItems: function(cm, categoryKey, categoryType = 'attack') {
        let categoryItems;
        let categoriesMap;
        let allItemsList;

        // Determine which categories and items to use
        if (categoryType === 'fx') {
            categoriesMap = this.fxCategories;
            allItemsList = this.fxList;
        }
        else if (categoryType === 'synth') {
            categoriesMap = this.synthCategories;
            allItemsList = synthsAndOne(this.synths);
        }
        else if (categoryType === 'drum') {
            categoriesMap = this.drumCategories;
            allItemsList = [...this.drumPatterns, ...this.drumGroups];
        }
        else if (categoryType === 'env') {
            categoriesMap = this.envCategories;
            allItemsList = this.synthEnvelopes;
        }
        else if (categoryType === 'mel') {
            categoriesMap = this.melCategories;
            allItemsList = this.synthMelodies;
        }
        else {
            categoriesMap = this.attackCategories;
            allItemsList = this.attackList;
        }

        // Special case for "All" category
        if (categoryKey === "All") {
            categoryItems = [...allItemsList].sort((a, b) => a.displayText.localeCompare(b.displayText));
        } else {
            categoryItems = categoriesMap[categoryKey];
        }

        if (!categoryItems || categoryItems.length === 0) {
            return null;
        }

        // Calculer les bonnes positions from/to en fonction du type
        const cursor = cm.getCursor();
        const token = cm.getTokenAt(cursor);
        const line = cm.getLine(cursor.line);
        const afterCursor = line.slice(cursor.ch);
        let fromPos, toPos;

        if (categoryType === 'fx') {
            // Pour les FX, on doit remplacer le 'x' qui a été tapé
            // On cherche le début du token qui contient 'x'
            const tokenStr = token.string;

            // Si le token commence par 'x', on remplace depuis le début du token
            if (tokenStr.toLowerCase().startsWith('x')) {
                fromPos = cm.constructor.Pos(cursor.line, token.start);
                toPos = cm.constructor.Pos(cursor.line, cursor.ch);
            } else {
                // Sinon, utiliser la position du curseur
                fromPos = cm.getCursor();
                toPos = cm.getCursor();
            }
        } else if (categoryType === 'synth') {
            // Pour les synths, vérifier si des parenthèses existent déjà
            const hasParenthesesAfter = afterCursor.trimStart().startsWith('(');

            // Trouver la position de début du synth (après >>)
            const playerMatch = line.match(/([a-zA-Z0-9]+\d*)\s*>>\s*/);
            if (playerMatch) {
                const synthStart = playerMatch[0].length;
                // Trouver où se termine le nom du synth actuel
                let synthEnd = cursor.ch;
                if (hasParenthesesAfter) {
                    const openParenPos = line.indexOf('(', synthStart);
                    if (openParenPos !== -1) {
                        synthEnd = openParenPos;
                    }
                }
                fromPos = cm.constructor.Pos(cursor.line, synthStart);
                toPos = cm.constructor.Pos(cursor.line, synthEnd);
            } else {
                fromPos = cm.getCursor();
                toPos = cm.getCursor();
            }
        } else if (categoryType === 'drum') {
            // For drum patterns, find position after pat(, p(, pbuild(, etc.
            const drumFuncMatch = line.match(/(pat|pbuild|ppat|pamp|phits|(?<!\w)p)\(\s*["']?/);
            if (drumFuncMatch) {
                const funcStart = line.indexOf('(', drumFuncMatch.index) + 1;
                const afterParen = line.slice(funcStart);
                const quoteOffset = afterParen.match(/^["']/) ? 1 : 0;
                fromPos = cm.constructor.Pos(cursor.line, funcStart + quoteOffset);
                toPos = cm.constructor.Pos(cursor.line, cursor.ch);
            } else {
                fromPos = cm.getCursor();
                toPos = cm.getCursor();
            }
        } else if (categoryType === 'env') {
            // For envelope patterns
            const envFuncMatch = line.match(/(env|(?<!\w)e)\(\s*["']?/);
            if (envFuncMatch) {
                const funcStart = line.indexOf('(', envFuncMatch.index) + 1;
                const afterParen = line.slice(funcStart);
                const quoteOffset = afterParen.match(/^["']/) ? 1 : 0;
                fromPos = cm.constructor.Pos(cursor.line, funcStart + quoteOffset);
                toPos = cm.constructor.Pos(cursor.line, cursor.ch);
            } else {
                fromPos = cm.getCursor();
                toPos = cm.getCursor();
            }
        } else if (categoryType === 'mel') {
            // For melody patterns
            const melFuncMatch = line.match(/(mel|arp|(?<!\w)m)\(\s*["']?/);
            if (melFuncMatch) {
                const funcStart = line.indexOf('(', melFuncMatch.index) + 1;
                const afterParen = line.slice(funcStart);
                const quoteOffset = afterParen.match(/^["']/) ? 1 : 0;
                fromPos = cm.constructor.Pos(cursor.line, funcStart + quoteOffset);
                toPos = cm.constructor.Pos(cursor.line, cursor.ch);
            } else {
                fromPos = cm.getCursor();
                toPos = cm.getCursor();
            }
        } else {
            // Pour les attacks, on utilise la position du curseur
            fromPos = cm.getCursor();
            toPos = cm.getCursor();
        }

        const formattedItems = categoryItems.map(item => {
            if (categoryType === 'attack') {
                // Extraire le BPM (2 ou 3 chiffres après un espace)
                const bpmMatch = item.displayText.match(/\s(\d{2,4})$/);
                const bpm = bpmMatch ? bpmMatch[1] : null;

                // Nettoyer le displayText en enlevant le BPM
                let cleanName = bpm ? item.displayText.replace(/\s\d{2,4}$/, '').trim() : item.displayText;
                cleanName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);

                return {
                    text: item.text,
                    displayText: cleanName,
                    bpm: bpm,
                    render: function(element, self, data) {
                        element.innerHTML = '';

                        // Créer le nom de l'attack
                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'attack-name';
                        nameSpan.textContent = data.displayText;
                        element.appendChild(nameSpan);

                        // Ajouter le tag BPM si présent
                        if (data.bpm) {
                            const bpmTag = document.createElement('span');
                            bpmTag.className = 'attack-bpm-tag';
                            bpmTag.textContent = data.bpm;
                            element.appendChild(bpmTag);
                        }
                    }
                };
            } else if (categoryType === 'fx') {
                // Pour les FX, afficher simplement le nom (avec ou sans underscore)
                return {
                    text: item.text,
                    displayText: item.displayText,
                    render: function(element, self, data) {
                        element.innerHTML = '';

                        // Créer le nom du FX
                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'fx-name';
                        nameSpan.textContent = data.displayText;
                        element.appendChild(nameSpan);
                    }
                };
            } else if (categoryType === 'synth') {
                // Pour les Synths, vérifier si des parenthèses existent déjà
                const line = cm.getLine(cm.getCursor().line);
                const afterCursor = line.slice(cm.getCursor().ch);
                const hasParenthesesAfter = afterCursor.trimStart().startsWith('(');

                // Si des parenthèses existent, ne pas inclure les () dans le text
                const synthText = hasParenthesesAfter ? item.displayText : item.text;

                return {
                    text: synthText,
                    displayText: item.displayText,
                    render: function(element, self, data) {
                        element.innerHTML = '';

                        // Créer le nom du Synth
                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'synth-name';
                        nameSpan.textContent = data.displayText;
                        element.appendChild(nameSpan);
                    }
                };
            } else if (categoryType === 'drum') {
                // Drum patterns with preview
                return {
                    text: item.text,
                    displayText: item.displayText,
                    preview: item.preview,
                    isGroup: item.isGroup,
                    render: function(element, self, data) {
                        element.innerHTML = '';
                        element.className += ' drum-pattern-item';

                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'pattern-name';
                        nameSpan.textContent = data.displayText;

                        const previewSpan = document.createElement('span');
                        previewSpan.className = 'pattern-preview';
                        previewSpan.textContent = data.preview;

                        if (data.isGroup) {
                            nameSpan.className += ' pattern-group';
                        }

                        element.appendChild(nameSpan);
                        element.appendChild(previewSpan);
                    }
                };
            } else if (categoryType === 'env' || categoryType === 'mel') {
                // Synth patterns (envelopes/melodies) with preview
                return {
                    text: item.text,
                    displayText: item.displayText,
                    preview: item.preview,
                    render: function(element, self, data) {
                        element.innerHTML = '';
                        element.className += ' synth-pattern-item';

                        const nameSpan = document.createElement('span');
                        nameSpan.className = 'pattern-name';
                        nameSpan.textContent = data.displayText;

                        const previewSpan = document.createElement('span');
                        previewSpan.className = 'pattern-preview';
                        previewSpan.textContent = data.preview;

                        element.appendChild(nameSpan);
                        element.appendChild(previewSpan);
                    }
                };
            }
        });

        const items = [
            this.createBackButton(categoryKey),
            ...formattedItems
        ];

        this._currentView = 'items';
        this._currentCategory = categoryKey;
        this._currentCategoryType = categoryType;

        return {
            list: items,
            from: fromPos,
            to: toPos
        };
    },

    getEffectiveToken: function(cm, cursor) {
        const token = cm.getTokenAt(cursor);

        if (token.type === "comment") {
            const line = cm.getLine(cursor.line);
            const cursorCh = cursor.ch;

            let start = cursorCh;
            let end = cursorCh;

            // Caractères valides pour un identifiant
            const validChar = /[a-zA-Z_0-9]/;

            while (start > 0 && validChar.test(line[start - 1])) {
            start--;
            }

            while (end < line.length && validChar.test(line[end])) {
            end++;
            }

            return {
            ...token,
            start: start,
            end: end,
            string: line.slice(start, end),
            type: "comment"
            };
        }

        return token;
    },
}

// ---- Singit (soundDesign/one/foxdot/ugens/singit): inside sggrowl(...) its knobs with units, after preset= / wave= /
// sgconv_ir=... what each number means, after "sg" in any call Singit's effects and their knobs. Before One's hints.
{
    const oneHint = foxdotAutocomplete.oneHint;
    foxdotAutocomplete.oneHint = function (before, cursor, CodeMirror) {
        return singitHint(before, cursor, CodeMirror) || oneHint.call(this, before, cursor, CodeMirror);
    };
}
// ---- end of Singit ----
