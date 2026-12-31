# oneFeel: groove, arpeggio, ratchet / chance, key-tuned drums, bar ramps, rhythm presets, builds and scales for FoxDot.
# Adapted from Singit (singit/grooves.py, native/dsp/groove.h, native/dsp/arp.h, singit/arp_presets.py,
# singit/build_recipes.py, singit/drum_key.py, singit/scales.py, assets/rhythms.json), GPLv3, same owner.
#
# Installed by soundDesign/one/foxdot/install.sh into lib/Crashserver/ and loaded by crashFX.py.
# Plain Player attributes, numbers you know (beats, bars, Hz, 0..1, semitones, scale degrees); every value may be
# a number, a Pattern, a tuple or a var, as any FoxDot attribute:
#
#   d1 >> play("x-o-", dur=1/4, swing=0.62)                        MPC swing: 0.5 straight .. 0.75
#   d2 >> play("-", dur=1/4, stress=[1, .5, .8, .5], nudge=[0, .1], jitter=0.1, ratchet=P[1, 1, 1, 2], chance=0.9)
#   p1 >> pluck([(0, 2, 4), (3, 5, 7)], dur=1/4, arp=9, arp_oct=2)      PArp's table 9 on a chord a bar, 16th steps
#   p2 >> pluck(PCircle(0, 8), dur=1/8, arp=102, arp_notes=4, arp_every=2)   102 up-down on 7th chords
#   p3 >> blip(dur=1/4, arp=105, arp_follow=p1)                              arp_info() lists the numbers
#   k1 >> play("V...", rate=KeyTune(hz=52))         the kick on the key's root, follows Root.default
#   b1 >> dbass(dur=1/4, lpf=rampbars(400, 4000, last=4, every=16))
#   rhythms.dnb_roller.play(kick=d1, snare=d2, hat=d3)
#   build.tapedive(b1, d1, bars=8)
#
# The per-event part runs in Player.get_event through a one-line hook in lib/Players.py (_one_feel): it sees the
# event's own beat (player.event_index), so the groove is locked to the bar line.

from __future__ import absolute_import, division, print_function

import math
import sys

from ..Patterns import Pattern, PGroup, P
from ..Patterns.Main import GeneratorPattern
from ..TimeVar import TimeVar, linvar, var, expvar, sinvar, inf
from ..Scale import Scale, ScalePattern, midi as _midi
from ..Players import Player, rest

__all__ = [
    "Groove", "PArp", "arp_info", "ORDERS", "OCTMODES", "NOTES", "KeyTune", "rampbars", "Rhythm", "rhythms",
    "Sweep", "Hold", "Steps", "Times", "Recipe", "build", "feel_scales",
]


# ---- resolving a value for one event ---------------------------------------------------------------

def _value(v, player=None, index=None):
    """ A number, Pattern, tuple, GeneratorPattern or TimeVar resolved for this event: patterns by the
        player's event number (or `index`), TimeVars at the clock's time, tuples into a PGroup. """
    for _ in range(8):
        if isinstance(v, (int, float)) or v is None:
            return v
        if isinstance(v, TimeVar):
            v = v.now()
            continue
        if isinstance(v, GeneratorPattern):
            v = v.getitem() if index is None else v.getitem(index)
            continue
        if isinstance(v, (PGroup, tuple)):
            return PGroup([_value(x, player, index) for x in v])
        if isinstance(v, (Pattern, list)):
            v = Pattern(v) if isinstance(v, list) else v
            if len(v) == 0:
                return 0
            i = index if index is not None else (player.event_n if player is not None else 0)
            v = v[int(i)]
            continue
        return v
    return v


def _lift(f, *args):
    """ f over scalars; where an argument is a PGroup (a tuple: voices at once), f for each voice. """
    groups = [a for a in args if isinstance(a, PGroup)]
    if not groups:
        return f(*args)
    n = max(len(g) for g in groups)
    return PGroup([_lift(f, *[(a[i % len(a)] if len(a) else 0) if isinstance(a, PGroup) else a for a in args])
                   for i in range(n)])


def _first(v, default=0.0):
    """ A plain number of a resolved value (a PGroup: its first voice). """
    if isinstance(v, PGroup):
        v = v[0] if len(v) else default
    if isinstance(v, rest):
        return default
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def _code(v):
    """ v as code to paste back. """
    if isinstance(v, TimeVar):
        return "{}({}, {})".format(type(v).__name__, _code(list(v.values)), _code(list(v.dur)))
    if isinstance(v, (Pattern,)):
        return repr(v)
    if isinstance(v, PGroup):
        return "(" + ", ".join(_code(x) for x in v) + ("," if len(v) == 1 else "") + ")"
    if isinstance(v, float):
        if v == inf:
            return "inf"
        r = round(v, 6)
        if r != int(r) and abs(v - round(v, 4)) > 1e-12:
            for d in (3, 6, 12, 24):
                if abs(v * d - round(v * d)) < 1e-9:
                    return "{}/{}".format(int(round(v * d)), d)
        return repr(int(r)) if r == int(r) else repr(r)
    if isinstance(v, (list,)):
        return "[" + ", ".join(_code(x) for x in v) + "]"
    if isinstance(v, tuple):
        return "(" + ", ".join(_code(x) for x in v) + ("," if len(v) == 1 else "") + ")"
    if isinstance(v, Player):
        return _pname(v)
    return repr(v)


def _pname(p):
    d = getattr(p, "__dict__", {})
    return d.get("name") or d.get("id") or "player"


def _bar(player=None):
    try:
        m = player.metro if player is not None else _clock()
        return float(m.bar_length())
    except Exception:
        return 4.0


def _clock():
    from .. import Clock
    return Clock


class _Preset(object):
    """ Fields with defaults; obj(**changes) and obj.but(**changes) are changed copies; repr is code. """
    _defaults = ()  # ((name, default), ...)

    def __init__(self, **kwargs):
        names = [k for k, _ in self._defaults]
        for k in kwargs:
            if k not in names:
                raise TypeError("{} takes {} (not {!r})".format(type(self).__name__, ", ".join(names), k))
        for k, d in self._defaults:
            object.__setattr__(self, k, kwargs.get(k, d))
        self._label = None

    def but(self, **changes):
        """ A copy with these fields changed """
        kw = {k: getattr(self, k) for k, _ in self._defaults}
        kw.update(changes)
        new = type(self)(**kw)
        return new

    __call__ = but

    def fields(self):
        return {k: getattr(self, k) for k, _ in self._defaults}

    def _args(self):
        out = []
        for k, d in self._defaults:
            v = getattr(self, k)
            if v is d or (type(v) == type(d) and not isinstance(v, (Pattern, TimeVar, Player)) and v == d):
                continue
            out.append("{}={}".format(k, _code(v)))
        return out

    def __repr__(self):
        return "{}({})".format(type(self).__name__, ", ".join(self._args()))


class _Library(object):
    """ A namespace of presets: lib.name, tab completion, print(lib) lists them; add your own: lib.mine = ... """

    def __init__(self, title, items=()):
        object.__setattr__(self, "_title", title)
        object.__setattr__(self, "_order", [])
        for k, v in items:
            setattr(self, k, v)

    def __setattr__(self, k, v):
        if k not in self._order:
            self._order.append(k)
        try:
            v._label = k
        except Exception:
            pass
        object.__setattr__(self, k, v)

    def __dir__(self):
        return list(self._order)

    def __iter__(self):
        return iter([getattr(self, k) for k in self._order])

    def names(self):
        return list(self._order)

    def __repr__(self):
        lines = [self._title + ":"]
        for k in self._order:
            v = getattr(self, k)
            about = getattr(v, "about", None) or ""
            lines.append("  {}.{:<22} {}".format(self._title.split()[0], k, about))
        return "\n".join(lines)


# ---- hashes (the same bits as Singit) --------------------------------------------------------------

_M32 = 0xFFFFFFFF
_M64 = 0xFFFFFFFFFFFFFFFF


def _mix32(x):
    x &= _M32
    x ^= x >> 16
    x = (x * 0x7FEB352D) & _M32
    x ^= x >> 15
    x = (x * 0x846CA68B) & _M32
    x ^= x >> 16
    return x


def _unit32(seed, tick):
    """ grooves.unit: a repeatable draw in [-1, 1) """
    return _mix32(_mix32(int(seed)) ^ (int(tick) & _M32)) / 2.0 ** 31 - 1.0


def _mix64(x):
    x = (x + 0x9E3779B97F4A7C15) & _M64
    x = ((x ^ (x >> 30)) * 0xBF58476D1CE4E5B9) & _M64
    x = ((x ^ (x >> 27)) * 0x94D049BB133111EB) & _M64
    return x ^ (x >> 31)


def _hash(seed, index, salt):
    """ arp.h hash(seed, index, salt) """
    return _mix64(_mix64(((int(seed) & _M32) << 32) | salt) ^ (int(index) & _M64))


def _unit64(h):
    return (h >> 11) * (1.0 / 9007199254740992.0)


_SALT_CHANCE, _SALT_ORDER, _SALT_OCTAVE, _SALT_SHUFFLE, _SALT_WALK = 1, 2, 3, 4, 5



def _attr(player, key):
    """ the raw value a player was given for `key` (its whole Pattern), or None """
    a = getattr(player, "__dict__", {}).get("attr") or {}
    return a.get(key)


def _table_at(table, k, player):
    """ entry k of a table (a list, Pattern or var of one), read by grid position, not by event """
    if table is None:
        return None
    if isinstance(table, TimeVar):
        table = table.now()
    if isinstance(table, (list, tuple)):
        table = Pattern(list(table))
    if isinstance(table, Pattern):
        if len(table) == 0:
            return None
        return _first(_value(table[int(k)], player))
    return _first(_value(table, player))


# ==== 1. Groove: swing, nudge, stress, jitter (Player attributes) ===================================

_GROOVE_KEYS = ("swing", "swing_step", "nudge", "stress", "jitter", "jitter_bars", "jitter_seed")


class Groove(_Preset):
    """ One feel to share between players: d1 >> play("x-o-", groove=g); attributes set on a player win.
          swing        0.5 straight .. 0.75 (MPC %, 62 also works): the odd grid steps late
          swing_step   the grid in beats: 1/4 (16ths), 1/2 (8ths)
          nudge        timing per grid step, a share of a step (-0.5..0.5, + late): [0, .1, -.05, .1]
          stress       level per grid step, x amp (1 unchanged): [1, .6, .8, .6]
          jitter       random timing, up to this share of a step either way (0..0.5)
          jitter_bars  the random repeats every N bars (0: never repeats); jitter_seed picks another one
        Groove.all = Groove(swing=0.58) gives it to every player that sets none of these (None: off). """

    _defaults = (("swing", 0.5), ("swing_step", 0.25), ("nudge", None), ("stress", None), ("jitter", 0),
                 ("jitter_bars", 1), ("jitter_seed", 1))
    all = None
    MAX_SHIFT = 0.5

    def __float__(self):
        return 0.0

    def show(self, bars=1):
        """ where each grid step of the bar plays and how loud """
        step = _first(_value(self.swing_step), 0.25) or 0.25
        lines = [repr(self), " step  beat   shift(beats)  amp"]
        for k in range(int(round(bars * 4 / step))):
            d, a = _groove_at(k * step, {f: getattr(self, f) for f in _GROOVE_KEYS}, None)
            lines.append(" {:>4}  {:<5}  {:+.4f}        {:.2f}".format(k, round(k * step, 3), d, a))
        print("\n".join(lines))


def _swing_steps(s):
    s = _first(s, 0.5)
    if s > 1:
        s = s / 100.0
    return 0.0 if s <= 0 else 2 * s - 1


def _groove_at(beat, f, player):
    """ (shift in beats, amp factor) of a note written at `beat` for the groove fields f """
    step = _first(_value(f["swing_step"], player), 0.25) or 0.25
    sw = _swing_steps(_value(f["swing"], player))
    x = beat / step
    k = int(math.floor(x + 1e-9))
    fr = max(0.0, x - k)

    def off(i):
        o = _table_at(f["nudge"], i, player) or 0.0
        return o + (sw if i % 2 else 0.0)

    s = off(k) * (1 - fr) + off(k + 1) * fr
    jit = _first(_value(f["jitter"], player))
    if jit:
        bars = _first(_value(f["jitter_bars"], player), 1)
        key = beat % (bars * _bar(player)) if bars and bars > 0 else beat
        s += jit * _unit32(int(_first(_value(f["jitter_seed"], player), 1)), int(round(key * 960)))
    s = max(-Groove.MAX_SHIFT, min(Groove.MAX_SHIFT, s))
    st = _table_at(f["stress"], int(math.floor(x + 0.5)), player)
    return s * step, (1.0 if st is None else max(0.0, st))


def _apply_groove(player, ev):
    g = ev.pop("groove", None)
    own = {k: ev.pop(k) for k in _GROOVE_KEYS if k in ev}
    if not isinstance(g, Groove):
        g = None
        if not own:
            g = Groove.all
            if not isinstance(g, Groove):
                return
    f = {}
    for k in _GROOVE_KEYS:
        if k in own:
            f[k] = _attr(player, k) if k in ("nudge", "stress") else own[k]
        elif g is not None:
            f[k] = getattr(g, k)
        else:
            f[k] = dict(Groove._defaults)[k]
    beat = float(player.event_index)
    delay = ev.get("delay", 0)

    def shifted(d):
        d = _first(d)
        return d + _groove_at(beat + d, f, player)[0]

    def louder(a, d):
        return a * _groove_at(beat + _first(d), f, player)[1]

    new_delay = _lift(shifted, delay)
    ev["amplify"] = _lift(louder, ev.get("amplify", 1), delay)
    ev["delay"] = new_delay


# ==== 2. The arpeggiator: arp=n, merged with PArp (lib/Extensions/PArp.py) ==========================
#
# arp=n plays arpeggio number n on the player's current chord, one note per dur:
#   0..99   PArp's own tables (BlueARP style; 0..59 today), read from PArp itself: k1..k4 = the chord's notes,
#           lowest first (a chord of fewer notes repeats k1, as PArp does); tables with tuples play chords
#   100..   Singit's orders, below (ORDERS); arp=[0, 2, 1, 3] your own order (chord-note indexes, 0 the lowest)
#   None or -1: off. PArp(seq, n) takes the same numbers.

try:
    from ..Extensions.PArp import PArp as _PArp_tables
except Exception:  # pragma: no cover - the fork always has it
    _PArp_tables = None

ORDER_BASE = 100
_ORDER_LIST = [
    ("up", "lowest to highest"), ("down", "highest to lowest"), ("updown", "up and down, the ends once"),
    ("updown_incl", "up and down, the ends twice"), ("downup", "down and up"), ("converge", "outside in"),
    ("diverge", "inside out"), ("pinky", "back to the top note between each"), ("thumb", "back to the bottom note between each"),
    ("as_played", "in the order the chord is written"), ("random", "a seeded random note each step"),
    ("shuffle", "every note once per cycle, seeded order"), ("walk", "a step up or down at random"),
    ("repeat", "the lowest note again and again"), ("chord", "the whole chord each step"),
]
ORDERS = {ORDER_BASE + i: n for i, (n, _) in enumerate(_ORDER_LIST)}       # 100: "up" ... 114: "chord"
_ORDER_ABOUT = {ORDER_BASE + i: a for i, (_, a) in enumerate(_ORDER_LIST)}
_O = {n: k for k, n in ORDERS.items()}
OCTMODES = {0: "up an octave each cycle", 1: "down an octave each cycle", 2: "up then down",
            3: "every step its next octave", 4: "a seeded random octave per step"}
NOTES = {1: (0,), 2: (0, 4), 3: (0, 2, 4), 4: (0, 2, 4, 6), 5: (0, 2, 4, 6, 8)}   # arp_notes: thirds from the Scale

_ARP_ATTRS = ("arp_every", "arp_oct", "arp_octmode", "arp_notes", "arp_inv", "arp_follow", "arp_hold", "arp_seed",
              "arp_slide", "tie")
_ACCENT_AMP = 0.35
_tables = {}


def _table(tones, n):
    """ PArp's table n on these chord notes (lowest first), as a Pattern; None if PArp has no table n """
    if n not in _known_tables():
        return None
    key = (tuple(tones), n, len(Scale.default))
    pat = _tables.get(key)
    if pat is None:
        if len(_tables) > 4096:
            _tables.clear()
        pat = _tables[key] = _PArp_tables(list(tones), n)
    return pat


_known = []


def _known_tables():
    """ the table numbers PArp has, probed once (an unknown number gives the seq back) """
    if not _known and _PArp_tables is not None:
        marker = [1000, 2000, 3000, 4000]
        for n in range(ORDER_BASE):
            try:
                if list(_PArp_tables(marker, n).data) != marker:
                    _known.append(n)
            except Exception:
                pass
    return _known


def _word(v, L):
    """ one table entry as k1..k4 (' an octave up, , down, +n scale steps) """
    if isinstance(v, PGroup):
        return "(" + " ".join(_word(x, L) for x in v) + ")"
    v = float(v)
    whole = int(math.floor(v + 1e-9))
    k = int(round((v - whole) * 1000))
    o, st = divmod(whole, L)
    return "k{}{}{}".format(k, "+{}".format(st) if st else "", "'" * o if o > 0 else "," * -o)


def arp_info(n=None):
    """ arp_info() lists every arp number and what it plays; arp_info(9) only that one """
    L = len(Scale.default)
    for t in _known_tables():
        if n is None or n == t:
            print(" {:>3}  {}".format(t, " ".join(_word(x, L) for x in _PArp_tables([0.001, 0.002, 0.003, 0.004], t))))
    for t, name in ORDERS.items():
        if n is None or n == t:
            print(" {:>3}  {}: {}".format(t, name, _ORDER_ABOUT[t]))
    if n is None:
        print("  k1..k4: the chord's notes, lowest first; ' an octave up, , an octave down. arp=[0, 2, 1, 3]: your own order")


def PArp(seq, index=0):
    """ PArp(seq, n): PArp's tables for n < 100 (the original, unchanged), Singit's orders for 100..114 """
    if _PArp_tables is not None and (not isinstance(index, int) or index < ORDER_BASE):
        return _PArp_tables(seq, index)
    if index not in ORDERS:
        return Pattern(list(seq))
    tones = [_first(x) for x in seq]
    srt = sorted(tones)
    out = []
    n = len(srt)
    length = _cycle(index, n) * (4 if index in (_O["random"], _O["shuffle"], _O["walk"]) else 1)
    for place in range(length):
        picked, _ = _pick(index, None, srt, place, 1, 0, 1, place)
        d = [(tones[p[1] % n] if isinstance(p, tuple) else srt[p]) for p in picked]
        out.append(d[0] if len(d) == 1 else PGroup(d))
    return Pattern(out)


def _custom_order(raw):
    """ arp=[0, 2, 1, 3]: a list of chord-note indexes (0 the lowest), read whole from the player's attribute """
    if isinstance(raw, Pattern) and len(raw) > 1 and all(isinstance(x, int) and not isinstance(x, bool) for x in raw.data):
        return list(raw.data)
    return None


def _ahead(player, key, k):
    """ a lane's value k events ahead """
    return player.now(key, k) if key in player.attr else 0


def _arp_state(player):
    st = player.__dict__.get("_one_arp")
    if st is None:
        st = player.__dict__["_one_arp"] = {"key": None, "count": 0, "last": None, "follow": None}
    return st


def _chord_now(player, ev, scale_len, beat, every, st):
    """ the chord notes (scale degrees) for this event, and the key of the chord (for the order's restart) """
    follow = ev.get("arp_follow")
    if isinstance(follow, Player):
        fe = follow.__dict__.get("event") or {}
        d = fe.get("degree")
        if isinstance(d, (int, float, PGroup)) and not isinstance(d, rest) and follow.__dict__.get("isplaying", False):
            st["follow"] = d
        elif not _first(ev.get("arp_hold", 1)):
            return [], None
        d = st["follow"]
        if d is None:
            return [], None
        idx = ("follow",)
    else:
        raw = _attr(player, "degree")
        idx = int(math.floor(beat / every + 1e-9)) if every > 0 else player.event_n
        d = _value(raw[idx], player) if isinstance(raw, Pattern) and len(raw) else ev.get("degree")
        d = _value(d, player)
    if isinstance(d, PGroup):
        tones = [_first(x) for x in d if not isinstance(x, rest)]
    elif isinstance(d, rest) or d is None:
        return [], None
    else:
        shape = _attr(player, "arp_notes")
        shape = _value(shape[player.event_n], player) if isinstance(shape, Pattern) and len(shape) else ev.get("arp_notes", 3)
        if isinstance(shape, PGroup):
            steps = [_first(x) for x in shape]
        else:
            steps = NOTES.get(int(_first(shape, 3)), NOTES[3])
        tones = [_first(d) + s for s in steps]
    inv = int(_first(ev.get("arp_inv", 0)))
    if tones and inv:
        tones = sorted(tones)
        for _ in range(abs(inv)):
            tones = tones[1:] + [tones[0] + scale_len] if inv > 0 else [tones[-1] - scale_len] + tones[:-1]
    return tones, (idx, tuple(tones))


def _octave(place, length, octaves, mode, seed, s):
    if mode == 3:
        return place % octaves, place // octaves
    cycle = place // length
    turn = cycle % (2 * octaves - 2 if octaves > 1 else 1)
    if mode == 1:
        return -(cycle % octaves), place
    if mode == 2:
        return (turn if turn < octaves else 2 * octaves - 2 - turn), place
    if mode == 4:
        return _hash(seed, s, _SALT_OCTAVE) % octaves, place
    return cycle % octaves, place


def _pick(order, custom, tones, place, octaves, mode, seed, s):
    """ arp.h pick(): which notes (indexes into the sorted chord, or ("played", i)) and the octave """
    n = len(tones)
    length = len(custom) if custom else _cycle(order, n)
    octave, place = _octave(place, length, octaves, mode, seed, s)
    cycle = place // length
    i = place % length
    if custom:
        return [custom[i] % n], octave
    if order == _O["chord"]:
        return list(range(n)), octave
    if order == _O["repeat"]:
        return [0], octave
    if order == _O["as_played"]:
        return [("played", i)], octave
    if order == _O["random"]:
        return [_hash(seed, s, _SALT_ORDER) % n], octave
    if order == _O["shuffle"]:
        deck = list(range(n))
        for t in range(n - 1, 0, -1):
            other = _hash(seed, cycle * 12 + t, _SALT_SHUFFLE) % (t + 1)
            deck[t], deck[other] = deck[other], deck[t]
        return [deck[i]], octave
    if order == _O["walk"]:
        tone = 0
        for at in range((place // 64) * 64 + 1, place + 1):
            tone += 1 if (_hash(seed, at, _SALT_WALK) & 1) else -1
            tone = (1 if n > 1 else 0) if tone < 0 else ((n - 2 if n > 1 else 0) if tone >= n else tone)
        return [tone], octave
    return [_order_tone(order, n, i)], octave


def _apply_arp(player, ev, order, custom):
    """ the arpeggio: this event's degree from the chord; the player's dur is the step """
    st = _arp_state(player)
    if isinstance(ev.get("dur"), rest):
        return
    beat = float(player.event_index)
    scale = _scale_of(player, ev)
    try:
        L = len(scale)
    except Exception:
        L = 7
    every = _first(ev.get("arp_every", 4), 4)
    if _first(ev.get("tie", 0)):
        ev["degree"] = rest(_first(ev.get("dur", 1), 1))
        return
    tones, key = _chord_now(player, ev, L, beat, every, st)
    if not tones:
        ev["degree"] = rest(_first(ev.get("dur", 1), 1))
        return
    key = (key, order, tuple(custom or ()))
    if key != st["key"]:
        st["key"], st["count"] = key, 0
    place = st["count"]
    st["count"] += 1
    seed = int(_first(ev.get("arp_seed", 1), 1))
    octaves = max(1, min(8, int(_first(ev.get("arp_oct", 1), 1))))
    mode = int(_first(ev.get("arp_octmode", 0), 0))
    srt = sorted(tones)
    if custom is None and order < ORDER_BASE:
        pat = _table(srt, order)
        if pat is None or not len(pat):
            return  # PArp has no such table: the chord plays as written
        octave, at = _octave(place, len(pat), octaves, mode, seed, int(round(beat * 48)))
        d = pat[at]
        d = _lift(lambda x: _first(x) + octave * L, d) if octave else d
        degs = list(d) if isinstance(d, PGroup) else [d]
        ev["degree"] = d
    else:
        picked, octave = _pick(order, custom, srt, place, octaves, mode, seed, int(round(beat * 48)))
        degs = [(tones[p[1] % len(tones)] if isinstance(p, tuple) else srt[p]) + octave * L for p in picked]
        ev["degree"] = degs[0] if len(degs) == 1 else PGroup(degs)
    # ties after this event hold it; a slide on the next played one makes it legato
    dur = _first(ev.get("dur", 0.25), 0.25)
    sus = _first(ev.get("sus", dur), dur)
    held, k = 0.0, 1
    while k < 32 and _first(_ahead(player, "tie", k)):
        held += _first(player.now("dur", k - 1), dur)
        k += 1
    if held:
        sus = held + _first(player.now("sus", k - 1), dur)
    if _first(_ahead(player, "arp_slide", k)):
        sus = held + _first(player.now("dur", k - 1), dur) * 1.02
    ev["sus"] = sus
    acc = _first(ev.get("accent", 0)) if "accent" in player.attr else 0
    if acc:
        ev["amplify"] = _lift(lambda a: a * (1 + _ACCENT_AMP * acc), ev.get("amplify", 1))
    first = _first(degs[0])
    if _first(ev.get("arp_slide", 0)) and st["last"] is not None:
        try:
            ev["glide"] = 2.0 ** ((_semis(st["last"], scale) - _semis(first, scale)) / 12.0)
            ev["glidedur"] = player.metro.beat_dur(dur * 0.4)
        except Exception:
            pass
    st["last"] = first


def _apply_ratchet_chance(player, ev, seed):
    """ chance= (0..1: the event plays) and ratchet= (n hits in the event's dur), on any player """
    deg = ev.get("degree")
    if isinstance(deg, rest) or isinstance(ev.get("dur"), rest):
        return
    if "chance" in ev:
        c = _first(ev.pop("chance"), 1.0)
        if c < 1 and _unit64(_hash(seed, int(round(float(player.event_index) * 48)), _SALT_CHANCE)) >= c:
            ev["degree"] = rest(_first(ev.get("dur", 1), 1))
            return
    if "ratchet" in ev:
        r = max(1, min(16, int(_first(ev.pop("ratchet"), 1))))
        if r > 1:
            dur = _first(ev.get("dur", 0.25), 0.25)
            hit = dur / r
            voices = list(deg) if isinstance(deg, PGroup) else [deg]
            ev["degree"] = PGroup([v for _ in range(r) for v in voices])
            ev["delay"] = _lift(lambda a, b: a + b, ev.get("delay", 0),
                                PGroup([i * hit for i in range(r) for _ in voices]))
            ev["sus"] = min(_first(ev.get("sus", dur), dur), hit)


def _scale_of(player, ev):
    """ the player's scale (kept outside its event: Player.scale), else Scale.default """
    sc = ev.get("scale") if ev is not None else None
    if sc is None and player is not None:
        sc = getattr(player, "__dict__", {}).get("scale")
    return sc if sc is not None else Scale.default


def _root_of(player, ev):
    r = ev.get("root") if ev is not None else None
    if r is None and player is not None:
        r = getattr(player, "__dict__", {}).get("root")
    if r is None:
        from ..Root import Root
        r = Root.default
    try:
        return float(r)
    except Exception:
        return 0.0


def _semis(degree, scale):
    sc = list(scale)
    d = int(math.floor(degree))
    return 12 * (d // len(sc)) + sc[d % len(sc)]


def _cycle(order, tones):
    if order in (_O["updown"], _O["downup"], _O["pinky"], _O["thumb"]):
        return 2 * tones - 2 if tones > 1 else 1
    if order == _O["updown_incl"]:
        return 2 * tones
    if order in (_O["repeat"], _O["chord"]):
        return 1
    return max(1, tones)


def _order_tone(order, tones, i):
    top = tones - 1
    name = ORDERS.get(order, "up")
    if name == "down":
        return top - i
    if name == "updown":
        return i if i < tones else 2 * top - i
    if name == "updown_incl":
        return i if i < tones else 2 * tones - 1 - i
    if name == "downup":
        return top - i if i < tones else i - top
    if name == "converge":
        return i // 2 if i % 2 == 0 else top - i // 2
    if name == "diverge":
        return (top - i) // 2 if (top - i) % 2 == 0 else top - (top - i) // 2
    if name == "pinky":
        return i // 2 if i % 2 == 0 else top
    if name == "thumb":
        return 0 if i % 2 == 0 else i // 2 + 1
    return i % tones

# ==== 4a. Key-tuned drums ============================================================================

class KeyTune(_Preset):
    """ A drum tuned to the key (Singit's drum_key): follows the player's root and scale (Root.default,
        Scale.default) as they change.
          rate=KeyTune(hz=52)      a sample whose own pitch is 52 Hz plays on the scale degree `degree`
                                   (0 root, 2 third, 3 fourth, 4 fifth), the nearest octave (rate 0.71..1.41)
          pshift=KeyTune(hz=52)    the same as a semitone shift
          oct=KeyTune(hz=55)       a synth kick / tom that plays its note: the octave that puts it nearest `hz`
          tune=KeyTune(hz=54)      a drum with its own pitch and a `tune` knob in semitones (the sg* drum
                                   pieces, which do not follow the note): the shift, as pshift
        hz: the drum's own pitch in Hz; degree: the scale degree it lands on; octave: a fixed FoxDot octave
        k1 >> play("V...", rate=KeyTune(hz=50))   t1 >> play("m", rate=KeyTune(hz=110, degree=P[0, 2, 4])) """

    _defaults = (("hz", 55), ("degree", 0), ("octave", None), ("about", ""))
    one_feel = True

    def _target(self, player, ev, deg):
        root = _first(_root_of(player, ev))
        scale = list(_scale_of(player, ev))
        hz = _first(_value(self.hz, player), 55.0)
        want = 12 * math.log(hz / 440.0, 2) + 69
        best = None
        octs = [int(_first(_value(self.octave, player)))] if self.octave is not None else range(0, 10)
        for o in octs:
            m = _midi(scale, o, deg, root)
            if best is None or abs(m - want) < abs(best[0] - want) - 1e-9:
                best = (m, o)
        return best[0], best[1], want

    def _resolve(self, player, ev, key):
        if key == "oct":
            return _lift(lambda d: self._target(player, ev, _first(d))[1], ev.get("degree", 0))
        deg = _value(self.degree, player)

        def semis(d):
            m, o, want = self._target(player, ev, _first(d))
            return m - want
        s = _lift(semis, deg)
        if key in ("pshift", "tune"):   # semitones (the sg* synths' tune); any other key gets a rate
            return s
        return _lift(lambda x: 2.0 ** (x / 12.0), s)


# ==== 4b. Ramps over the last bars of a cycle ========================================================

def rampbars(frm, to, last=4, every=16, start=0, curve=linvar):
    """ A value at `frm` that moves to `to` over the last `last` bars of every `every` bars, then jumps back.
        Bar locked (counted from beat `start`, e.g. a section's first beat). curve: linvar, expvar or sinvar.
          b1 >> dbass(lpf=rampbars(400, 4000, last=4, every=16))
          d3 >> play("-", amplify=rampbars(0, 1, last=2, every=8, curve=expvar)) """
    bar = _bar()
    hold = (every - last) * bar
    if hold < 0:
        raise ValueError("rampbars: last ({}) is longer than every ({})".format(last, every))
    values, durs = ([frm, frm, to, frm], [hold, last * bar, 0, 0]) if hold else ([frm, to, frm], [last * bar, 0, 0])
    return curve(values, durs, start=start)


# ==== 4c. Rhythm presets =============================================================================

class _Lane(object):
    """ One drum of a rhythm: hits as [(beat, level)] over `length` beats """
    def __init__(self, hits, length):
        self.hits, self.length = [(float(b), float(l)) for b, l in hits], float(length)

    def _events(self):
        if not self.hits:
            return []
        ev = []
        first = self.hits[0][0]
        if first > 1e-9:
            ev.append((None, first, 0))
        for i, (b, l) in enumerate(self.hits):
            nb = self.hits[i + 1][0] if i + 1 < len(self.hits) else self.length
            ev.append((b, nb - b, l))
        return ev

    @property
    def dur(self):
        return Pattern([d for _, d, _ in self._events()] or [rest(self.length)])

    @property
    def amp(self):
        return Pattern([l for _, _, l in self._events()] or [0])

    def string(self, char="x"):
        """ The play string: char on each hit, a space for the opening rest """
        return "".join(" " if b is None else char for b, _, _ in self._events()) or " "

    def onsets(self):
        return [b for b, _ in self.hits]

    def __len__(self):
        return len(self.hits)

    def __repr__(self):
        return "[" + ", ".join("({}, {})".format(_code(b), l) for b, l in self.hits) + "]"


class Rhythm(_Preset):
    """ A genre drum pattern (Singit's rhythm presets): lanes kick, snare, hat, open, cymbal as
        [(beat, level), ...] over bars x 4 beats. rhythms.techno_four.show() draws it;
        rhythms.dnb_roller.play(kick=d1, snare=d2, hat=d3) plays it on those players;
        rhythms.dnb_roller.kick.string("V"), .kick.dur, .kick.amp are the pieces for your own line. """

    _defaults = (("kick", ()), ("snare", ()), ("hat", ()), ("open", ()), ("cymbal", ()), ("bars", 1), ("bpm", 120),
                 ("genre", ""), ("about", ""))
    chars = {"kick": "x", "snare": "o", "hat": "-", "open": "=", "cymbal": "#"}
    LANES = ("kick", "snare", "hat", "open", "cymbal")

    def __init__(self, **kw):
        for k in self.LANES:
            if isinstance(kw.get(k), _Lane):
                kw[k] = tuple(kw[k].hits)
        _Preset.__init__(self, **kw)

    def __getattribute__(self, k):
        v = object.__getattribute__(self, k)
        if k in Rhythm.LANES:
            return _Lane(v, object.__getattribute__(self, "bars") * 4)
        return v

    def but(self, **changes):
        kw = {k: object.__getattribute__(self, k) for k, _ in self._defaults}
        kw.update(changes)
        return Rhythm(**kw)

    __call__ = but

    def _args(self):
        out = []
        for k, d in self._defaults:
            v = object.__getattribute__(self, k)
            if (k in self.LANES and not v) or (k not in self.LANES and v == d):
                continue
            out.append("{}={}".format(k, repr(_Lane(v, 1)) if k in self.LANES else _code(v)))
        return out

    def show(self, step=0.25):
        print(repr(self))
        n = int(round(self.bars * 4 / step))
        for k in self.LANES:
            hits = object.__getattribute__(self, k)
            if not hits:
                continue
            row = ["."] * n
            for b, l in hits:
                i = int(round(b / step))
                if abs(i * step - b) > 1e-6:
                    row[min(n - 1, i)] = "t"
                    continue
                row[i % n] = "X" if l >= 1 else "x" if l >= 0.8 else "o" if l >= 0.55 else "g"
            txt = " ".join("".join(row[i:i + int(1 / step)]) for i in range(0, n, int(1 / step)))
            print("  {:<7}{}".format(k, txt))
        print("  (X accent, x hit, o soft, g ghost, t off this grid: a triplet)")

    def play(self, kick=None, snare=None, hat=None, open=None, cymbal=None, tempo=False, **kwargs):
        """ Plays each given lane on its player: rhythms.house_classic.play(kick=d1, hat=d2, sample=2).
            Each player keeps its own sample letter (the first letter it plays now; a new player: x o - = #).
            tempo=True also sets Clock.bpm to the rhythm's bpm. Other keywords go to every player. """
        from ..Code import FoxDotCode
        synth = FoxDotCode.namespace.get("play")
        for k, who in (("kick", kick), ("snare", snare), ("hat", hat), ("open", open), ("cymbal", cymbal)):
            if who is None:
                continue
            ps = who.__dict__.get("playstring") if isinstance(who, Player) else None
            own = [c for c in str(ps or "") if c.strip() and c not in "[](){}<>|.:_"]
            char = own[0] if own else self.chars[k]
            lane = getattr(self, k)
            if not len(lane):
                who.stop()
                continue
            who >> synth(lane.string(char), dur=lane.dur, amplify=lane.amp, **kwargs)
        if tempo:
            _clock().bpm = self.bpm
        return self


def _load_rhythms():
    lib = _Library("rhythms (Rhythm)")
    try:
        from .oneRhythms import RHYTHMS
    except Exception as err:
        print("oneFeel: no rhythm presets ({})".format(err))
        return lib
    for r in RHYTHMS:
        setattr(lib, r["id"], Rhythm(kick=tuple(r["kick"]), snare=tuple(r["snare"]), hat=tuple(r["hat"]),
                                     open=tuple(r["open"]), cymbal=tuple(r["cymbal"]), bars=r["bars"], bpm=r["bpm"],
                                     genre=r["genre"], about="{} · {} · {} bpm · {}".format(r["genre"], r["name"], r["bpm"], r["note"])))
    return lib


rhythms = _load_rhythms()


# ==== 4d. Scales Singit has and FoxDot's Scale has not ===============================================

_SINGIT_SCALES = [
    ("ionian", [0, 2, 4, 5, 7, 9, 11]), ("locrianNat6", [0, 1, 3, 5, 6, 9, 10]), ("ionianSharp5", [0, 2, 4, 5, 8, 9, 11]),
    ("dorianSharp4", [0, 2, 3, 6, 7, 9, 10]), ("phrygianDominant", [0, 1, 4, 5, 7, 8, 10]), ("lydianSharp2", [0, 3, 4, 6, 7, 9, 11]),
    ("superLocrianBb7", [0, 1, 3, 4, 6, 8, 9]), ("dorianB2", [0, 1, 3, 5, 7, 9, 10]), ("lydianAugmented", [0, 2, 4, 6, 8, 9, 11]),
    ("lydianDominant", [0, 2, 4, 6, 7, 9, 10]), ("mixolydianB6", [0, 2, 4, 5, 7, 8, 10]), ("locrianNat2", [0, 2, 3, 5, 6, 8, 10]),
    ("majorBlues", [0, 2, 3, 4, 7, 9]), ("doubleHarmonic", [0, 1, 4, 5, 7, 8, 11]), ("hungarianMajor", [0, 3, 4, 6, 7, 9, 10]),
    ("neapolitanMinor", [0, 1, 3, 5, 7, 8, 11]), ("neapolitanMajor", [0, 1, 3, 5, 7, 9, 11]), ("persian", [0, 1, 4, 5, 6, 8, 11]),
    ("arabian", [0, 2, 4, 5, 6, 8, 10]), ("hirajoshi", [0, 2, 3, 7, 8]), ("inSen", [0, 1, 5, 7, 10]), ("iwato", [0, 1, 5, 6, 10]),
    ("kumoi", [0, 2, 3, 7, 9]), ("pelog", [0, 1, 3, 7, 8]), ("prometheusHex", [0, 2, 4, 6, 9, 10]),
    ("enigmatic", [0, 1, 4, 6, 8, 10, 11]), ("augmented", [0, 3, 4, 7, 8, 11]), ("diminishedHW", [0, 1, 3, 4, 6, 7, 9, 10]),
    ("diminishedWH", [0, 2, 3, 5, 6, 8, 9, 11]), ("bebopDominant", [0, 2, 4, 5, 7, 9, 10, 11]), ("bebopMajor", [0, 2, 4, 5, 7, 8, 9, 11]),
]


def _add_scales():
    """ Adds each under its name when Scale has no scale of that name (Scale's own setattr: library(),
        names(), Scale.default.set("hirajoshi") and Scale.choose() see them). Returns what was added. """
    added = []
    have = Scale.library()
    for name, steps in _SINGIT_SCALES:
        if name in have:
            continue
        setattr(Scale, name, ScalePattern(steps, name=name))
        added.append(name)
    return added


feel_scales = _add_scales()


# ==== 3. Builds ======================================================================================

class _Role(object):
    def __init__(self, name, about):
        self.name, self.about = name, about

    def __repr__(self):
        return "Recipe.{}".format(self.name)


_ROLES = [("players", "the players given first (all of them)"), ("low", "kick and bass: the dips"),
          ("drums", "the drums"), ("hats", "the hats"), ("snare", "a snare or clap: the rolls"),
          ("kick", "the kick: kick rolls"), ("toms", "toms: fills"), ("riser", "a noise or pad that rises"),
          ("tonal", "a chord that bends up"), ("arpline", "an arpeggio line")]
_MOVE_OPTS = ("at", "until", "last", "role", "curve", "every", "shares", "seconds")


class _Move(object):
    """ Changes of Player attributes over part of a build, written as FoxDot keywords:
          when: at=0..1 / until=0..1 (shares of the build), or last=4 (the last 4 beats); role=Recipe.low """
    _opts = {"at": 0, "until": 1, "last": None, "role": None}

    def __init__(self, **kw):
        self.changes = {}
        for k, v in kw.items():
            if k in _MOVE_OPTS:
                if k not in self._opts:
                    raise TypeError("{} takes no {}=".format(type(self).__name__, k))
                continue
            self.changes[k] = v
        for k, d in self._opts.items():
            setattr(self, k, kw.get(k, d))
        if not self.changes:
            raise TypeError("{}: say what changes, e.g. lpf=...".format(type(self).__name__))

    def window(self, b0, length):
        if self.last is not None:
            return b0 + length - float(self.last), b0 + length
        return b0 + float(self.at) * length, b0 + float(self.until) * length

    def __repr__(self):
        out = ["{}={}".format(k, _code(v)) for k, v in self.changes.items()]
        for k, d in self._opts.items():
            v = getattr(self, k)
            if v is not d and v != d:
                out.append("{}={}".format(k, v.__name__ if callable(v) and not isinstance(v, _Role) else _code(v)))
        return "{}({})".format(type(self).__name__, ", ".join(out))


class Sweep(_Move):
    """ Sweep(lpf=(300, 18000), curve=expvar): each attribute from the first number to the second over the window
        (one number: from its value now to it); every=4: again every 4 beats (an endless climb) """
    _opts = dict(_Move._opts, curve=linvar, every=None)

    def value(self, k, now, a, b):
        v = self.changes[k]
        frm, to = (v[0], v[1]) if isinstance(v, (tuple, list)) and len(v) == 2 else (now, v)
        if self.every:
            return self.curve([frm, to], [float(self.every), 0], start=a)
        return self.curve([frm, to, to], [b - a, inf, 0], start=a)


class Hold(_Move):
    """ Hold(amplify=0, last=4): these values for the window """

    def value(self, k, now, a, b):
        return self.changes[k]


class Steps(_Move):
    """ Steps(dur=[1/2, 1/4, 1/8]): one value after the other, equal parts of the window (shares=[.5, .25, .25]
        for others); seconds=True: the values are beats, sent as seconds (stutlen) """
    _opts = dict(_Move._opts, shares=None, seconds=False)

    def value(self, k, now, a, b):
        vals = list(self.changes[k])
        if self.seconds:
            c = _clock()
            vals = [c.beat_dur(v) for v in vals]
        shares = list(self.shares or [1.0 / len(vals)] * len(vals))
        durs = [s * (b - a) for s in shares]
        durs[-1] = inf
        return var(vals, durs, start=a)


class Times(_Move):
    """ Times(dur=2, sus=2, last=8): the player's own values times these (half-time) """

    def value(self, k, now, a, b, base=None):
        return (base if base is not None else P[1]) * self.changes[k]


for _n, _a in _ROLES:
    setattr(_Move, _n, _Role(_n, _a))


class Recipe(_Preset):
    """ A build into a drop: moves over `bars` bars. Start it in one line: build.tapedive(b1, d1, bars=8)
          the players first (all of them); roles by keyword: low= (kick, bass) drums= hats= snare= kick= toms=
          riser= tonal= arpline=; a move for a role nobody was given is left out (the printout says so)
          start= the beat it starts (default the next bar) or drop= the beat of the drop
        b.cancel() / build.stop(): stop now and put the players back. Copies: build.classic.but(bars=16),
        .without(3, 5) (the move numbers in the printout), .add(Hold(crush=4, last=2)) """

    _defaults = (("moves", ()), ("bars", 8), ("about", ""))

    def add(self, *moves):
        return self.but(moves=tuple(self.moves) + tuple(moves))

    def without(self, *numbers):
        """ without moves number n (1 the first, as printed) """
        return self.but(moves=tuple(m for i, m in enumerate(self.moves) if i + 1 not in numbers))

    def __repr__(self):
        head = "Recipe(bars={}, about={!r}, moves=[".format(self.bars, self.about)
        return head + "".join("\n    {},  # {}".format(repr(m), i + 1) for i, m in enumerate(self.moves)) + "\n])"

    def __call__(self, *players, **kw):
        bars = kw.pop("bars", None)
        start, drop = kw.pop("start", None), kw.pop("drop", None)
        players = [p for x in players for p in _players(x)] + _players(kw.pop("players", None))
        if not players and not kw:
            return self.but(bars=bars) if bars is not None else self
        return Build(self, players=players, bars=bars or self.bars, start=start, drop=drop, **kw)


for _n, _a in _ROLES:
    setattr(Recipe, _n, getattr(_Move, _n))


class Build(object):
    """ A running build: printed it shows what happens when; .cancel() puts the players back now """
    running = []

    def __init__(self, recipe, players=(), bars=8, start=None, drop=None, **roles):
        for k in roles:
            if k not in dict(_ROLES):
                raise TypeError("build roles: {} (not {}=)".format(", ".join(n for n, _ in _ROLES), k))
        c = _clock()
        self.recipe = recipe
        self.length = float(bars) * c.bar_length()
        if drop is not None:
            self.start = float(drop) - self.length
        else:
            self.start = float(start) if start is not None else float(c.next_bar())
        self.end = self.start + self.length
        self.roles = {"players": _players(players)}
        for k, v in roles.items():
            self.roles[k] = _players(v)
        self.saved = {}     # (player, attr) -> (had, pattern)
        self.ours = {}      # (player, attr) -> the pattern we set
        self.active = True
        self.plan = []
        for m in recipe.moves:
            who = self.roles.get((m.role or Recipe.players).name, [])
            a, b = m.window(self.start, self.length)
            self.plan.append((m, who, a, b))
            if who:
                c.schedule(lambda m=m, who=who, a=a, b=b: self._apply(m, who, a, b), a)
        c.schedule(self._finish, self.end)
        Build.running.append(self)
        print(self)

    def _apply(self, m, who, a, b):
        if not self.active:
            return
        for p in who:
            for attr in m.changes:
                key = (p, attr)
                if key not in self.saved:
                    self.saved[key] = (attr in p.attr, p.attr.get(attr))
                try:
                    now = _first(p.now(attr)) if attr in p.attr else 0
                except Exception:
                    now = 0
                if isinstance(m, Times):
                    val = m.value(attr, now, a, b, self.saved[key][1])
                else:
                    val = m.value(attr, now, a, b)
                setattr(p, attr, val)
                self.ours[key] = p.attr.get(attr)
        if b < self.end:
            _clock().schedule(lambda: self._undo(m, who), b)

    def _undo(self, m, who):
        if not self.active:
            return
        for p in who:
            for attr in m.changes:
                self._restore(p, attr)

    def _restore(self, p, attr):
        key = (p, attr)
        if key not in self.saved:
            return
        had, pat = self.saved.pop(key)
        mine = self.ours.pop(key, None)
        if p.attr.get(attr) is not mine:
            return  # changed by hand since: leave it
        if had:
            setattr(p, attr, pat)
        else:
            p.attr.pop(attr, None)

    def _finish(self):
        if not self.active:
            return
        self.active = False
        for p, attr in list(self.saved):
            self._restore(p, attr)
        if self in Build.running:
            Build.running.remove(self)

    def cancel(self):
        """ Stop now and put the players back as they were """
        if self.active:
            self.active = False
            for p, attr in list(self.saved):
                self._restore(p, attr)
        if self in Build.running:
            Build.running.remove(self)
        return self

    stop = cancel

    def __repr__(self):
        lines = ["Build of {:g} bars, beats {:g} to {:g} ({}): {}".format(
            self.length / _bar(), self.start, self.end, "running" if self.active else "done", self.recipe.about)]
        for i, (m, who, a, b) in enumerate(self.plan):
            whom = ", ".join(_pname(p) for p in who) if who else "nobody ({}=): left out".format((m.role or Recipe.players).name)
            lines.append(" {:>2} {:<46} beats {:g}-{:g}  on {}".format(i + 1, repr(m), a - self.start, b - self.start, whom))
        return "\n".join(lines)


def _players(v):
    if v is None:
        return []
    if isinstance(v, Player):
        return [v]
    if isinstance(getattr(v, "players", None), (list, tuple)):
        return list(v.players)  # a Group
    try:
        return [p for p in v]
    except TypeError:
        return [v]


_R = Recipe
_FILTER = lambda frm=300: Sweep(lpf=(frm, 18000), curve=expvar)
_WASH = lambda amount: Sweep(room=(0, 0.8), mix=(0, amount))
_DIP = lambda beats, level=0: Hold(amplify=level, last=beats, role=_R.low)
_ROLL = lambda durs=(1/2, 1/4, 1/8), shares=(0.5, 0.25, 0.25): (
    Steps(dur=list(durs), shares=list(shares), role=_R.snare), Sweep(amplify=(0.35, 1), pshift=(0, 7), role=_R.snare))
_RISER = Sweep(amplify=(0, 1), lpf=(400, 12000), pshift=(0, 12), curve=expvar, role=_R.riser)

build = _Library("build (Recipe)")
build.classic = Recipe(about="accelerating snare roll, riser, opening filter, kick and bass out in the last bar",
                       moves=_ROLL() + (_RISER, _FILTER(), _WASH(0.45), _DIP(4)))
build.strip = Recipe(about="hats, drums, then kick and bass drop out; a swell into the drop",
                     moves=(Hold(amplify=0, at=0.25, role=_R.hats), Hold(amplify=0, at=0.5, role=_R.drums),
                            Hold(amplify=0, at=0.75, role=_R.low), Sweep(amplify=(0, 1), last=4, role=_R.riser), _WASH(0.3)))
build.silence = Recipe(about="tonal lift, opening filter, one silent beat before the drop",
                       moves=(Sweep(pshift=(0, 12), role=_R.tonal), _FILTER(400), _WASH(0.3), Hold(amplify=0, last=1)))
build.tapedive = Recipe(about="high-pass on the mix, tape stop over the last 2 beats",
                        moves=(Sweep(hpf=(20, 300), curve=expvar), Hold(tstop=1, tstoptime=1, last=2)))
build.shepard = Recipe(about="an endless climb on the tonal part, resonant filter opening, kick and bass out for 2 beats",
                       moves=(Sweep(pshift=(0, 12), every=4, role=_R.tonal), _FILTER(400), Sweep(lpr=(1, 0.2)), _WASH(0.4), _DIP(2)))
build.halftime = Recipe(about="half-time for the last 2 bars, kick and bass out for the last 2 beats",
                        moves=(Times(dur=2, sus=2, last=8), _WASH(0.3), _DIP(2)))
build.delaythrow = Recipe(about="a delay throw in the last bar, kick and bass out, no riser, no roll",
                          moves=(Hold(echo=0.75, echotime=8, echomix=0.6, last=4), _FILTER(800), _DIP(4)))
build.stutter = Recipe(about="the last bar stutters from 1/2 to 1/16 beat, opening filter",
                       moves=(_FILTER(), Hold(stut=1, last=4), Steps(stutlen=[1/2, 1/4, 1/8, 1/16], last=4, seconds=True)))
build.kickroll = Recipe(about="kick in 16ths through the last bar, long resonant riser",
                        moves=(Hold(dur=1/4, last=4, role=_R.kick), _RISER, _FILTER(500), _DIP(4)))
build.toms = Recipe(about="a falling tom fill in the last bar, filter half open",
                    moves=(Hold(dur=1/4, last=4, role=_R.toms), Sweep(pshift=(0, -7), last=4, role=_R.toms), _FILTER(1500), _DIP(4, 0.5)))
build.tonallift = Recipe(about="a chord bending up an octave, soft clap roll, wide reverb",
                         moves=(Sweep(pshift=(0, 12), amplify=(0.3, 1), role=_R.tonal),) + _ROLL((1, 1/2, 1/4)) + (_WASH(0.5), _FILTER(600)))
build.arp = Recipe(about="an arpeggio speeding up from 1/2 to 1/8 beat, opening filter, last beat silent",
                   moves=(Steps(dur=[1/2, 1/4, 1/8], shares=[0.5, 0.25, 0.25], role=_R.arpline), Sweep(pshift=(0, 12), role=_R.arpline),
                          _FILTER(), _WASH(0.25), _DIP(1)))
build.filterwash = Recipe(about="long low-pass and high-pass sweeps, reverb wash, kick and bass at half level",
                          moves=(_FILTER(200), Sweep(hpf=(20, 250), curve=expvar), _WASH(0.6), Sweep(amplify=(0, 0.55), role=_R.riser), _DIP(4, 0.5)))
build.gatechop = Recipe(about="a gate chops the mix for the last 2 bars, faster in the last, rising high-pass",
                        moves=(Hold(rgate=1, last=8), Steps(rgaterate=[4, 8], last=8), Sweep(hpf=(20, 500), curve=expvar)))
build.freeze = Recipe(about="the last bar frozen, the final beat backwards (samples)",
                      moves=(Hold(freeze=1, freezemix=1, last=4), Hold(rate=-1, last=1, role=_R.drums), _WASH(0.5)))
build.narrow = Recipe(about="the mix narrows to mono with a rising high-pass, full width at the drop",
                      moves=(Hold(stereowidth=1), Sweep(swwide=(1.5, 0.1)), Sweep(hpf=(20, 200), curve=expvar), _FILTER(1500)))
build.breakdown = Recipe(about="drums and bass out for the whole build, reverb swell under a climbing tonal part",
                         moves=(Hold(amplify=0, role=_R.drums), Hold(amplify=0, role=_R.low),
                                Sweep(pshift=(0, 12), every=8, role=_R.tonal), _WASH(0.7)))
build.drive = Recipe(about="rising drive and resonance, a 16th snare roll from half way, last half beat silent",
                     moves=(Sweep(drive=(0, 0.45), lpr=(1, 0.17)), _FILTER(500),
                            Steps(dur=[1/2, 1/4], role=_R.snare), Hold(amplify=0, last=0.5)))


def _stop_builds():
    for b in list(Build.running):
        b.cancel()


_stop_builds.about = "build.stop(): cancel every running build, the players put back"
build.stop = _stop_builds


# ==== the per-event hook (lib/Players.py get_event: _one_feel) =======================================

_warned = set()
_OURS = set(_GROOVE_KEYS) | set(_ARP_ATTRS) | {"groove", "ratchet", "chance", "arp"}


def player_event(player, ev):
    """ Called by Player.get_event for every event: arp=, ratchet= / chance=, KeyTune values, the groove """
    try:
        if "arp" in ev:
            a = ev.pop("arp")
            custom = _custom_order(_attr(player, "arp"))
            if custom is not None:
                _apply_arp(player, ev, ORDER_BASE, custom)
            elif isinstance(a, (int, float)) and not isinstance(a, bool) and a >= 0:
                _apply_arp(player, ev, int(a), None)
        seed = int(_first(ev.get("arp_seed", 1), 1))
        for k in _ARP_ATTRS:
            ev.pop(k, None)
        if "ratchet" in ev or "chance" in ev:
            _apply_ratchet_chance(player, ev, seed)
        for k in list(ev):
            if isinstance(ev[k], KeyTune):
                ev[k] = ev[k]._resolve(player, ev, k)
        if "groove" in ev or Groove.all is not None or any(k in ev for k in _GROOVE_KEYS):
            _apply_groove(player, ev)
    except Exception as err:
        msg = "oneFeel ({}): {}".format(_pname(player), err)
        if msg not in _warned:
            _warned.add(msg)
            print(msg)
        for k in list(ev):
            v = ev[k]
            if k in _OURS or isinstance(v, (KeyTune, Groove, Player)):
                if k == "rate":
                    ev[k] = 1
                elif k != "degree":
                    ev.pop(k, None)


def _install_hook():
    mod = sys.modules.get(Player.__module__)
    if mod is not None and hasattr(mod, "_one_feel"):
        mod._one_feel = player_event
        return True
    print("oneFeel: lib/Players.py has no _one_feel hook: swing=, arp=, ratchet=, KeyTune need it")
    return False


_hooked = _install_hook()
