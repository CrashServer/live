"""
drill.py: Aphex Twin / drill'n'bass drum programming on synthesized kits, one line, one string.

    dk >> kit(kit_tight, "x.o.[xx]o.x[oooo]{.o}.")
    dk >> kit(riot_punk, "x-o-x:3-o:8>-", edit=0.3, seed=7, laps=4, step=1/4, hall=0.2)
    dk.stop()

The string, one step each (step=1/4 beat by default):
    x kick  o snare  * clap  - closed hat  = open hat  m tom  f floor tom  r rim  b bell  y ride  c crash
    z shaker  s stab                      (a voice the kit lacks falls back to a near one, else it is skipped)
    X O M F R B Y C Z S   accented (velo 1; lowercase is `soft`, 0.7);  !- !* !=  accent a symbol
    . or space            rest
    [ab]                  the step split between a and b (nest freely: [x[oo]])
    (ab)                  a on the first lap, b on the next…   {ab}  one of them at random, a new pick each lap
    x+o                   both at once
    o:4                   ratchet: 4 hits in the step;  o:8>  accelerating (louder, pitched up), o:6<  slowing down
                          (also on groups: [xo]:2)
    o~5  o~-3             this hit tuned in semitones (the kit voice's tune)

Edits (what makes it sound programmed by hand rather than random): `edit` is the share of steps changed, per lap,
from `seed` (the same seed always gives the same edits, so they come back like a written fill):
    a hit -> ratchet x2 / x3 / accelerating x4, x6 / slowing x3, flam, dropped, ghost, retuned, pushed a 32nd late
    a rest -> now and then a ghost hit of the pattern's snare or hats
    choke  (default True) each hit ends the one before on its voice, the closed hat ends the open one, as on a drum
           machine: fast ratchets stay a roll instead of piling up; choke=False lets them ring
    laps   how many laps the loop holds before it repeats (default: what the string needs, at least 4 with
           edit or {}), fill=n edits only every n-th lap (the others play as written), clean=True keeps lap 1 clean
Settings for every voice pass through (level, odrive, tohall…); for one voice, prefix its name: snare_tohall=0.4,
kick_level=-14, c_hat_amp=0.6. Each voice plays on a player of its own, named after this one (dk_kick, dk_snare…),
in step with the others; dk.stop() stops them all, and a voice left out of a new string stops.

PRoll(n, length=1, curve=0.75): a roll's durations, n hits in `length` beats, each gap `curve` times the one before
(below 1 accelerates, above slows down): d2 >> kit_tight_snare(dur=PRoll(8, 2)).
"""

import random
from math import gcd

from ..Players import Player, rest
from ..Patterns import P
from . import oneFX
from .oneFX import OneKit, OneSound

VOICES = {"x": ("kick",), "o": ("snare",), "*": ("clap", "snare"), "-": ("c_hat", "chat", "shaker"),
          "=": ("o_hat", "ohat", "c_hat"), "m": ("tom", "floor"), "f": ("floor", "tom"), "r": ("rim", "snare"),
          "b": ("bell", "ride"), "y": ("ride", "bell", "o_hat"), "c": ("crash", "ride", "o_hat"),
          "z": ("shaker", "c_hat"), "s": ("stab", "bell")}
SYMBOLS = set("*-=")
PITCHED = {"one_hardkick": 2}  # synths that play the note: their default octave in a kit (2: the root at 33-62 Hz)
ROLL_TUNE = 4           # semitones an accelerating ratchet climbs (a slowing one falls)


# ---- parsing: a tree of ("hit", ch, accent, tune) ("rest",) ("sub", [..]) ("alt", [..]) ("rnd", [..])
#      ("lay", [..]) ("rat", node, n, ramp) ("flam", node) ("vel", node, scale) ("tun", node, semis)

def _parse(s):
    pos = [0]

    def peek():
        return s[pos[0]] if pos[0] < len(s) else ""

    def number():
        j = pos[0]
        if peek() == "-":
            pos[0] += 1
        while peek().isdigit():
            pos[0] += 1
        if pos[0] == j or s[j:pos[0]] == "-":
            raise ValueError("kit: a number expected at %d in %r" % (j, s))
        return int(s[j:pos[0]])

    def element():
        ch = peek()
        pos[0] += 1
        if ch in ". ":
            node = ("rest",)
        elif ch in "[({":
            end = {"[": "]", "(": ")", "{": "}"}[ch]
            items = sequence(end)
            node = ({"[": "sub", "(": "alt", "{": "rnd"}[ch], items or [("rest",)])
        elif ch == "!":
            c = peek()
            pos[0] += 1
            if c.lower() not in VOICES:
                raise ValueError("kit: '!' must be followed by a voice, at %d in %r" % (pos[0], s))
            node = ("hit", c.lower(), True, 0)
        elif ch.lower() in VOICES and (ch in SYMBOLS or ch.isalpha()):
            node = ("hit", ch.lower(), ch.isupper(), 0)
        else:
            raise ValueError("kit: unknown character %r at %d in %r" % (ch, pos[0] - 1, s))
        while peek() in ("~", ":"):
            if peek() == "~":
                pos[0] += 1
                node = ("tun", node, number())
            else:
                pos[0] += 1
                n = number()
                ramp = ""
                if peek() in "<>" and peek():
                    ramp = peek()
                    pos[0] += 1
                node = ("rat", node, max(1, n), ramp)
        return node

    def sequence(end):
        out = []
        while True:
            ch = peek()
            if ch == "":
                if end:
                    raise ValueError("kit: missing %r in %r" % (end, s))
                return out
            if ch == end:
                pos[0] += 1
                return out
            if ch in "\t\n" or (ch == " " and end):     # inside brackets, spaces only separate
                pos[0] += 1
                continue
            if ch == "+":
                pos[0] += 1
                if not out:
                    raise ValueError("kit: '+' with nothing before it in %r" % s)
                prev = out.pop()
                nxt = element()
                out.append(("lay", (prev[1] if prev[0] == "lay" else [prev]) + [nxt]))
                continue
            out.append(element())

    return sequence("")


def _laps_needed(node):
    """ how many laps the alternations in a node take to come round (capped) """
    k = node[0]
    if k in ("hit", "rest"):
        return 1
    if k in ("rat", "flam", "vel", "tun"):
        return _laps_needed(node[1])
    items = node[1]
    n = 1
    for it in items:
        m = _laps_needed(it)
        n = n * m // gcd(n, m)
    if k == "alt":
        n *= len(items)
    return min(n, 16)


def _has_rnd(node):
    k = node[0]
    if k == "rnd":
        return True
    if k in ("hit", "rest"):
        return False
    if k in ("rat", "flam", "vel", "tun"):
        return _has_rnd(node[1])
    return any(_has_rnd(it) for it in node[1])


def _ramp(n, ramp, curve=0.75):
    """ the n hits' offsets (0..1) in a ratchet: equal, accelerating (>) or slowing down (<) """
    if not ramp or n == 1:
        return [i / float(n) for i in range(n)]
    r = curve if ramp == ">" else 1.0 / curve
    gaps = [r ** i for i in range(n)]
    tot = sum(gaps)
    out, t = [], 0.0
    for g in gaps:
        out.append(t / tot)
        t += g
    return out


def _expand(node, t, d, lap, rng, out, vel=1.0, tune=0.0):
    """ appends (time, voice char, velocity scale, accent, tune) for one node spanning [t, t + d) """
    k = node[0]
    if k == "hit":
        out.append((t, node[1], vel, node[2], tune + node[3]))
    elif k == "rest":
        pass
    elif k == "sub":
        n = len(node[1])
        for j, it in enumerate(node[1]):
            _expand(it, t + d * j / n, d / n, lap, rng, out, vel, tune)
    elif k == "alt":
        items = node[1]
        _expand(items[lap % len(items)], t, d, lap // len(items), rng, out, vel, tune)
    elif k == "rnd":
        _expand(rng.choice(node[1]), t, d, lap, rng, out, vel, tune)
    elif k == "lay":
        for it in node[1]:
            _expand(it, t, d, lap, rng, out, vel, tune)
    elif k == "rat":
        _, child, n, ramp = node
        offs = _ramp(n, ramp)
        for j, o in enumerate(offs):
            x = j / float(max(1, n - 1))
            if ramp == ">":
                v, tu = 0.55 + 0.45 * x, ROLL_TUNE * x
            elif ramp == "<":
                v, tu = 1.0 - 0.45 * x, -ROLL_TUNE * x
            else:
                v, tu = (1.0 if j == 0 else 0.85), 0.0
            nxt = offs[j + 1] if j + 1 < n else 1.0
            _expand(child, t + d * o, d * (nxt - o), lap, rng, out, vel * v, tune + tu)
    elif k == "flam":
        grace = []
        _expand(node[1], t, d, lap, rng, grace, vel * 0.4, tune)
        for (gt, c, gv, ga, gu) in grace:
            out.append((gt - d * 0.12, c, gv, False, gu))
        _expand(node[1], t, d, lap, rng, out, vel, tune)
    elif k == "vel":
        _expand(node[1], t, d, lap, rng, out, vel * node[2], tune)
    elif k == "tun":
        _expand(node[1], t, d, lap, rng, out, vel, tune + node[2])


def _voices_of(node, acc):
    k = node[0]
    if k == "hit":
        acc.add(node[1])
    elif k in ("rat", "flam", "vel", "tun"):
        _voices_of(node[1], acc)
    elif k not in ("rest",):
        for it in node[1]:
            _voices_of(it, acc)
    return acc


def _edit(steps, rng, amount, fillers):
    """ one lap's steps, edited: a share `amount` of them changed as a programmer would """
    out = []
    for st in steps:
        if rng.random() >= amount:
            out.append(st)
            continue
        if st[0] == "rest":
            if fillers and rng.random() < 0.5:
                g = ("vel", ("hit", rng.choice(fillers), False, 0), 0.4)
                out.append(g if rng.random() < 0.6 else ("rat", g, 2, ""))
            else:
                out.append(st)
            continue
        op = rng.choice(["r2", "r3", "r4>", "r6>", "r3<", "flam", "drop", "ghost", "tune", "push"])
        if op == "r2":
            st = ("rat", st, 2, "")
        elif op == "r3":
            st = ("rat", st, 3, "")
        elif op == "r4>":
            st = ("rat", st, 4, ">")
        elif op == "r6>":
            st = ("rat", st, 6, ">")
        elif op == "r3<":
            st = ("rat", st, 3, "<")
        elif op == "flam":
            st = ("flam", st)
        elif op == "drop":
            st = ("rest",)
        elif op == "ghost":
            st = ("vel", st, 0.4)
        elif op == "tune":
            st = ("tun", st, rng.choice([-7, -5, -3, 3, 5, 7, 12]))
        elif op == "push":
            st = ("sub", [("rest",), st])
        out.append(st)
    return out


def drill_events(string, step=0.25, laps=None, edit=0.0, seed=0, fill=1, clean=False, soft=0.7):
    """ The pattern as events: ({voice char: [(time, velo, tune)]}, loop length in beats). """
    steps = _parse(string)
    if not steps:
        raise ValueError("kit: an empty pattern")
    tree = ("sub", steps)
    need = _laps_needed(tree)
    if laps is None:
        laps = max(need, 4) if (edit > 0 or _has_rnd(tree)) else need
    laps = max(1, int(laps))
    cyc = len(steps) * step
    L = cyc * laps
    present = _voices_of(tree, set())
    fillers = [c for c in ("o", "-", "r", "*") if c in present] or sorted(present)
    events = {}
    for lap in range(laps):
        rng = random.Random(seed * 7919 + lap)
        lap_steps = steps
        do_edit = edit > 0 and (lap + 1) % max(1, int(fill)) == 0 and not (clean and lap == 0)
        if do_edit:
            lap_steps = _edit(steps, rng, edit, fillers)
        out = []
        for j, st in enumerate(lap_steps):
            _expand(st, lap * cyc + j * step, step, lap, rng, out)
        for (t, c, v, acc, tu) in out:
            velo = max(0.05, min(1.0, (1.0 if acc else soft) * v))
            events.setdefault(c, []).append((round(t % L, 6), round(velo, 3), round(tu, 3)))
    for c in events:
        ev = {}
        for t, v, tu in sorted(events[c]):
            if t not in ev or v > ev[t][0]:
                ev[t] = (v, tu)
        events[c] = [(t, v, tu) for t, (v, tu) in sorted(ev.items())]
    return events, L


def _resolve(kit_, char):
    """ the kit's sound for a voice char, and its voice name """
    if isinstance(kit_, dict):
        s = kit_.get(char)
        return (s, VOICES.get(char, (char,))[0]) if s is not None else (None, None)
    for name in VOICES[char]:
        if name in kit_.voices:
            return getattr(kit_, name), name
    return None, None


def _player_args(evs, L):
    """ a voice's events as a player's degree / dur / velo / tune (a rest first when the loop starts without it) """
    times = [e[0] for e in evs]
    deg, dur, velo, tune = [], [], [], []
    if times[0] > 0:
        deg.append(rest(0)); dur.append(times[0]); velo.append(0); tune.append(0)
    for i, (t, v, tu) in enumerate(evs):
        nxt = times[i + 1] if i + 1 < len(times) else L
        deg.append(0); dur.append(round(nxt - t, 6)); velo.append(v); tune.append(tu)
    one = lambda xs: xs[0] if len(set(map(str, xs))) == 1 else P[xs]
    a = {"dur": one(dur), "velo": one(velo), "sus": 1}
    if any(tune):
        a["tune"] = one(tune)
    return (deg if any(isinstance(x, rest) for x in deg) else 0), a


_KIDS = {}   # id(parent player): {voice name: child player}

# One voice per drum, as a drum machine: each hit ends the one before on the same voice (the synths' `choke`: an id on
# control bus 15400 + choke; kit() takes ids 200-299, above the numbers One's exporter gives its units). The closed hat
# ends the open one. choke=False lets hits ring over each other.
HATS = ("c_hat", "o_hat", "chat", "ohat")
_CHOKES = {}


def _choke_id(player, voice):
    key = (player, voice)
    if key not in _CHOKES:
        _CHOKES[key] = 200 + len(_CHOKES) % 100
    return _CHOKES[key]


def stop_children(player, N=0):
    for child in _KIDS.pop(id(player), {}).values():
        child.stop(N)


class KitPattern(object):
    """ What kit() gives: applied to a player with >>, it plays each voice on a child player. """

    def __init__(self, kit_, string, step=0.25, laps=None, edit=0.0, seed=0, fill=1, clean=False, soft=0.7, choke=True, **kwargs):
        if isinstance(kit_, str):
            kit_ = getattr(oneFX, kit_)
        if not isinstance(kit_, (OneKit, dict)):
            raise TypeError("kit: a One kit (kit_tight, riot_punk…) or a dict {char: sound} expected")
        self.kit, self.string, self.kwargs, self.choke = kit_, string, kwargs, choke
        self.events, self.length = drill_events(string, step, laps, edit, seed, fill, clean, soft)

    def drill_apply(self, parent):
        name = str(getattr(parent, "id", None) or getattr(parent, "name", "kit"))
        kids = _KIDS.setdefault(id(parent), {})
        per_voice = {}      # voice name: [sound, {time: (velo, tune)}]: chars on one voice (* on a kit without a clap) merge
        for char, evs in self.events.items():
            snd, vname = _resolve(self.kit, char)
            if snd is None:
                continue        # a voice the kit lacks
            slot = per_voice.setdefault(vname, [snd, {}])
            for t, v, tu in evs:
                if t not in slot[1] or v > slot[1][t][0]:
                    slot[1][t] = (v, tu)
        names = set(n for c in VOICES for n in VOICES[c])
        for vname, (snd, evmap) in sorted(per_voice.items()):
            evs = [(t, v, tu) for t, (v, tu) in sorted(evmap.items())]
            deg, a = _player_args(evs, self.length)
            for k, v in self.kwargs.items():
                if k != "dur" and not any(k.startswith(n + "_") for n in names):
                    a[k] = v
            prefix = vname + "_"
            for k, v in self.kwargs.items():
                if k.startswith(prefix):
                    a[k[len(prefix):]] = v
            if getattr(snd, "synth", None) in PITCHED:
                a.setdefault("oct", PITCHED[snd.synth])     # a tuned kick plays the root down low, not at oct 5
            if self.choke:
                a.setdefault("choke", _choke_id(name, "hat" if vname in HATS else vname))
            child = kids.get(vname)
            if child is None:
                child = kids[vname] = Player("%s_%s" % (name, vname))
            child >> snd(deg, **a)
        for vname in [v for v in kids if v not in per_voice]:
            kids.pop(vname).stop()
        return parent

    def __repr__(self):
        return "<kit %r: %s, %g beats>" % (self.string, ", ".join(sorted(self.events)), self.length)


def kit(kit_, string, **kwargs):
    """ A drum pattern on a kit, from a string: see drill.py's notes. dk >> kit(kit_tight, "x.o.[xx]o.") """
    return KitPattern(kit_, string, **kwargs)


drill = kit


def PRoll(n, length=1, curve=0.75):
    """ A roll's durations: n hits in `length` beats, each gap `curve` times the one before (<1 speeds up). """
    offs = _ramp(int(n), ">" if curve < 1 else ("<" if curve > 1 else ""), curve if curve < 1 else (1.0 / curve if curve > 1 else 0.75))
    offs = offs + [1.0]
    return P[[round((offs[i + 1] - offs[i]) * length, 6) for i in range(int(n))]]
