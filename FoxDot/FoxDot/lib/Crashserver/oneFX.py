"""
One in FoxDot: One's units, presets and effects as FoxDot words, so a song exported from One reads as FoxDot, and the
same lines typed from scratch sound the same. Installed by soundDesign/one/foxdot/install.sh (with onePresets.py,
generated from One's own patches).

Sounds: One's presets, called like any synth; your own with sound(...).
    b1 >> sub_acid([0, 0, 7, 0], dur=1/4)            # Sub's "acid bass"
    p1 >> fm_glass([(0, 2, 4)], dur=8)               # Bell's "glass pad"
    snd_bass = sound(sub_acid, cutoff=300, res=0.8)  # a sound of your own (from a preset, or a synth: one_sub)
    b1 >> snd_bass([0, 3], dur=1/2, cutoff=linvar([300, 2000], 16))   # what you pass still wins

Drums: a synth per voice of each One kit (kit, kit_tight, kit_boom, kit_dirty, berlin, iron_floor, roll_call, bunker,
berlin_tight) and voice (kick, snare, clap, chat, ohat, tom, rim, bell; Berlin's: kick, clap, chat, ohat, rim, tom, stab, ride),
played as any FoxDot synth; velo is One's velocity (an accent: louder and brighter), amp FoxDot's own volume:
    d1 >> iron_floor_kick(dur=1, velo=[1, 0.75, 0.75, 0.75], every=1)   # every: the rumble ducks each kick (beats)
    d2 >> iron_floor_clap(dur=2, delay=1, tohall=0.2)
    d3 >> iron_floor_chat(dur=1/4, velo=[1, 0.75, 0.75, 0.75])
Or as One's drum machines show them (a sixteenth a step; X accented):  d1 >> iron_floor.kick.steps("X...x...x...x...")

Effects: running all the time, each on its own bus; sounds reach them by name.
    fx_hall("cathedral", decay=9)          # a One preset, and what you change
    fx_echo(div=7, fb=0.6, into="hall")    # the echo feeding the hall (send= how much; out= how much to the speakers)
    fx_duck("pump (side)")                 # a compressor listening to what is sent to `side`
    fx_drive("valve crunch", into="duck", out=0)
    p1 >> fm_glass(..., tohall=0.5)        # a send;  dry=0: only through the effects
    b1 >> sub_bass(..., toduck=1, dry=0)   # through the ducker
    d1 >> iron_floor_kick(dur=1, side=1)   # what the ducker listens to
    fx_echo(fb=linvar([0.3, 0.85], [14, 2]))   # a setting can be a var: it keeps moving
    fx_stop()                              # one (fx_stop("hall")) or all
A sound sent only to effects (dry=0) plays dry while none of them runs, so nothing goes silent when an effect is
stopped or not started yet; an effect sent only into another (out=0, into=…) plays out while that one is stopped.

Effects run in signal order (drive, echo, aux, duck, hall), whatever order they are started in.
"""
import re
from ..ServerManager import Server
from ..OSC3 import OSCMessage, OSCBundle
from ..SCLang.SynthDef import SynthDefProxy
from .onePresets import SOUNDS, KITS, FX_DEFAULTS, FX_PRESETS


# ---- sounds ----

class OneSound(object):
    """ A synth with settings: called like one. What the call passes wins over the sound's own settings. """
    def __init__(self, synth, info="", **settings):
        self.synth, self.info, self.settings = synth, info, settings

    def __call__(self, degree=None, **kwargs):
        a = dict(self.settings)
        a.update(kwargs)
        return SynthDefProxy(self.synth, degree, a)

    def steps(self, pattern, swing=0.5, soft=0.75, **kwargs):
        """ A drum line from steps: a sixteenth each, 'X' accented (velo 1), 'x' a hit (velo `soft`), '.' nothing;
            swing moves the odd sixteenths (0.5 straight). Gives dur, delay and velo, as One's drum machines play. """
        hits = [(k / 4.0 + ((swing - 0.5) * 0.5 if k % 2 else 0), 1 if ch == "X" else soft) for k, ch in enumerate(pattern) if ch in "xX"]
        if not hits:
            return self(dur=len(pattern) / 4.0, amp=0, **kwargs)
        L = len(pattern) / 4.0
        dur = [(hits[i + 1][0] if i + 1 < len(hits) else L + hits[0][0]) - t for i, (t, _) in enumerate(hits)]
        a = dict(dur=dur if len(set(dur)) > 1 else dur[0], velo=[v for _, v in hits])
        if hits[0][0] > 0:
            a["delay"] = hits[0][0]
        a.update(kwargs)
        return self(**a)

    def __repr__(self):
        return "<{} {}: {}>".format(self.synth, self.info, ", ".join("{}={}".format(k, v) for k, v in self.settings.items()))


def sound(base, **settings):
    """ A new sound: from a synth (one_sub, kit_kick…) or a sound (sub_acid, iron_floor.kick), with these settings. """
    if isinstance(base, OneSound):
        a = dict(base.settings)
        a.update(settings)
        return OneSound(base.synth, base.info, **a)
    return OneSound(base if isinstance(base, str) else base.name, "", **settings)


class OneKit(object):
    """ A drum kit: a sound per voice (kick, snare, clap, c_hat, o_hat, tom, rim, bell; Berlin: … stab, ride). """
    def __init__(self, info, voices):
        self.info = info
        for name, s in voices.items():
            setattr(self, name, s)
        self.voices = list(voices)

    def __repr__(self):
        return "<kit {}: {}>".format(self.info, ", ".join(self.voices))


for _n, (_s, _a, _w) in SOUNDS.items():
    globals()[_n] = OneSound(_s, _w, **_a)
for _n, (_vs, _w) in KITS.items():
    globals()[_n] = OneKit(_w, dict((_v, OneSound(_s, "{} {}".format(_w, _v), **_a)) for _v, _s, _a in _vs))
    # and each voice as a synth of its own: iron_floor_kick, kit_tight_chat… (the plain kits' are the SynthDefs' names,
    # kit_kick, berlin_kick: the same synths, with One's own settings)
    for _v, _s, _a in _vs:
        globals()["{}_{}".format(_n, _s.split("_", 1)[1])] = OneSound(_s, "{} {}".format(_w, _v), **_a)


# ---- effects, each on its bus (the instruments' sends: todrive 2, toduck 6, tohall 8, toecho 10, toaux 12, side 14) ----

ONE_BUS = {"drive": 2, "duck": 6, "hall": 8, "echo": 10, "aux": 12}
ONE_SIDE = 14
ONE_ORDER = ["drive", "echo", "aux", "duck", "hall", "bus"]   # bus: the EQ on the whole mix, last
ONE_SYNTH = {"drive": "one_fx_drive", "duck": "one_fx_squash", "hall": "one_fx_hall", "echo": "one_fx_echo", "bus": "one_fx_bus"}
_fx = {}          # name: [node, kind, params]
_group = [None]
# One's nodes get fixed IDs, far above FoxDot's (which count up from 1000), so a FoxDot started again with the
# server still up can free what the last one left running (below): with new IDs each time, the old hall, echo,
# bus and inserts kept playing next to the new ones (two EQs, two reverbs), one more one_clock ran per start,
# and FoxDot's own IDs, counting again from 1000, could land on the survivors' and be refused.
ONE_GROUP_ID = 1073741000    # the named effects (hall, echo, bus...), just after the notes' group
ONE_IGROUP_ID = 1073741001   # the inserts, just before it
ONE_CLOCK_ID = 1073741002    # one_clock
ONE_ON = 15360    # control bus ONE_ON + an effect's bus: 1 while it runs (One's synths read it: a sound sent only to an
                  # effect that is not running plays dry instead of not at all; an effect into one not running, to the speakers)


def _clock_start():
    """ one_clock: the seconds on control bus 15390, for the synths that glide on the song's time (one_shepard) """
    try:
        _send("/s_new", ["one_clock", ONE_CLOCK_ID, 0, 0])
    except Exception:
        pass


import threading as _threading
_threading.Timer(2.0, _clock_start).start()   # after the SynthDefs have reached the server

_stamp = [None]   # while set: messages go as a bundle at that time (a bar's notes' time: see _at_bar)


def _send(addr, args):
    m = OSCMessage(addr)
    m.append(args)
    if _stamp[0] is not None:
        b = OSCBundle(time=_stamp[0])
        b.append(m)
        Server.client.send(b)
    else:
        Server.client.send(m)


def _timed(fn, *a, **k):
    """ fn now, its messages timed as the notes FoxDot is sending now (they go `latency` ahead) """
    from .. import Clock
    _stamp[0] = Clock.osc_message_time()
    try:
        return fn(*a, **k)
    finally:
        _stamp[0] = None


def _at_bar(fn, *a, **k):
    """ fn on the next bar, its messages timed with that bar's notes: a section's changes land on its first beat (an
    exported song's section runs a sixteenth before it) """
    from .. import Clock
    Clock.schedule(lambda: _timed(fn, *a, **k), Clock.next_bar())


_cut = {}


def one_cut(*units):
    """ On the next bar, silence what these units (their ocut numbers) are still ringing, as One does when a scene turns
    a unit down: their notes fade out in 5 ms (control bus 15700 + n changes). """
    def go():
        for u in units:
            _cut[u] = _cut.get(u, 0) + 1
            _send("/c_set", [15700 + int(u), _cut[u]])
    _at_bar(go)


def _running(name, on):
    if on:
        try:
            _clear_stops_fx()   # in case Clock did not exist yet when this module loaded
        except Exception:
            pass
    if name in ONE_BUS:
        _send("/c_set", [ONE_ON + ONE_BUS[name], 1 if on else 0])


try:   # none runs yet (a FoxDot restarted with the server still up may have left them set)
    for _id in (ONE_GROUP_ID, ONE_IGROUP_ID, ONE_CLOCK_ID):   # and what it left running: freed (one message each:
        _send("/n_free", [_id])                               # /n_free stops at the first ID it can't find)
    for _b in ONE_BUS.values():
        _send("/c_set", [ONE_ON + _b, 0])
except Exception:
    pass


_moving = {}      # effect name: {param: a FoxDot var}, sent again every eighth of a beat


def _args(kw):
    out = []
    for k, v in kw.items():
        out += [k, float(v.now()) if hasattr(v, "now") else float(v)]
    return out


def _keep_moving():
    """ Every eighth of a beat: the effects' settings given as vars (linvar…), at their value now. """
    from .. import Clock
    for name, ps in list(_moving.items()):
        node = _ins[name[4:]][0] if name.startswith("ins:") and name[4:] in _ins else _fx[name][0] if name in _fx else None
        if node is not None and ps:
            _timed(_send, "/n_set", [node] + _args(ps))
    if any(_moving.values()):
        Clock.schedule(_keep_moving, Clock.now() + 0.125)
    else:
        _moving.clear()


def _track(name, params):
    """ Settings given as vars keep moving; a plain value given later stops that one. """
    m = _moving.setdefault(name, {})
    idle = not any(_moving.values())
    for k, v in params.items():
        if hasattr(v, "now"):
            m[k] = v
        else:
            m.pop(k, None)
    if idle and any(_moving.values()):
        _keep_moving()


def _fx_start(name, kind, preset, into, send, out, params):
    """ Start effect `name` (a kind: hall, echo, duck, drive) on its bus; if it runs, change only what is given. """
    if preset:
        preset = re.sub(r"[^a-z0-9]+", "_", preset.lower()).strip("_")     # One's names: "pump (side)" = pump_side
        if preset not in FX_PRESETS[kind]:
            raise ValueError("{} has no preset '{}' (it has: {})".format(kind, preset, ", ".join(FX_PRESETS[kind])))
    route = {}
    if out is not None:
        route["outamt"] = out
    if into is not None:
        # into="hall" (send= how much), or two places at once: into={"hall": 0.35, "duck": 0.7}
        ways = list(into.items()) if isinstance(into, dict) else [(into, 1 if send is None else send)]
        route.update(out2b=ONE_BUS[ways[0][0]], out2amt=ways[0][1])
        route.update(out3b=ONE_BUS[ways[1][0]], out3amt=ways[1][1]) if len(ways) > 1 else route.update(out3b=-1, out3amt=0)
    elif send is not None:
        route["out2amt"] = send
    if name in _fx and _fx[name][1] == kind:
        p = dict(FX_PRESETS[kind][preset]) if preset else {}
        p.update(params)
        p.update(route)
        _fx[name][2].update(p)
        _send("/n_set", [_fx[name][0]] + _args(p))
        _track(name, p)
        return
    if name in _fx:
        fx_stop(name)
    p = dict(FX_DEFAULTS[kind])
    if kind in ("hall", "echo"):
        p["mix"] = 1                                  # an effect on a send: only the effect
    if preset:
        p.update(FX_PRESETS[kind][preset])
    p.update(params)
    if kind == "echo":
        from .. import Clock
        p.setdefault("beat_dur", 60.0 / float(Clock.bpm))
    if kind == "duck":
        p["sideb"] = ONE_SIDE
        p["key"] = params.get("key", 2)     # listens to `side` (key=1: to itself, a glue compressor)
    p.update(inb=ONE_BUS[name], outb=0, outamt=1, out2b=-1, out2amt=0, out3b=-1, out3amt=0)
    p.update(route)
    if _group[0] is None:
        _group[0] = ONE_GROUP_ID
        _send("/g_new", [_group[0], 3, 1])     # just after the notes' group
    node = Server.nextnodeID()
    later = [_fx[n][0] for n in ONE_ORDER[ONE_ORDER.index(name) + 1:] if n in _fx]
    _send("/s_new", [ONE_SYNTH[kind], node] + ([2, later[0]] if later else [1, _group[0]]) + _args(p))
    _fx[name] = [node, kind, p]
    _running(name, True)
    _track(name, p)


# ---- inserts: an effect on one sound (One: a unit cabled into a Drive or a Crush, that into the mix) ----
# Each runs on a pair of buses of its own at the top of the server's (FoxDot is kept below them); a player sends its
# dry sound there with ins=insert("name"); the insert sends on as an instrument does (dry to the speakers or, with
# into=, to the next insert; toduck, tohall, toecho, toaux, todrive, side). Inserts run after the notes, before the
# named effects, in the order they were started (start a chain from its first).
ONE_INS_SYNTH = {"drive": "one_ins_drive", "crush": "one_ins_crush", "amp": "one_ins_amp", "stomp": "one_ins_stomp", "gate": "one_ins_gate",
                 "dephase": "one_ins_dephase", "barber": "one_ins_barber", "tapephase": "one_ins_tapephase", "bassx": "one_ins_bassx"}
ONE_INS_BUSES = 32          # channels kept for inserts (16 of them)
_ins = {}                   # name: [node, kind, bus, params]
_igroup = [None]


def _ins_top():
    """ The first channel kept for inserts; FoxDot's own bus allocation is kept below it. """
    top = int(getattr(Server, "_one_ins_top", 0) or 0)
    if not top:
        mx = int(Server.max_busses)
        if mx < 256:
            mx = 1024      # the server's info not read yet: SuperCollider's default
        top = mx - ONE_INS_BUSES
        Server._one_ins_top = top
    if Server.max_busses > top:
        Server.max_busses = top
        if Server.bus + 1 >= top:
            Server.bus = Server.num_input_busses + Server.num_output_busses
    return top


def insert(name):
    """ The bus of insert `name`, for a player's ins= (the insert need not run yet: its bus is kept for it). """
    if name in _ins:
        return _ins[name][2]
    used = set(x[2] for x in _ins.values()) | set(_ins_buses.values())
    if name in _ins_buses:
        return _ins_buses[name]
    top = _ins_top()
    for b in range(top, top + ONE_INS_BUSES, 2):
        if b not in used:
            _ins_buses[name] = b
            return b
    raise RuntimeError("no insert bus left ({} inserts)".format(ONE_INS_BUSES // 2))


_ins_buses = {}             # name: bus (kept once given, so a player and its insert agree)


def fx_insert(name, kind, preset=None, into=None, **params):
    """ An insert: fx_insert("kick_drive", "drive", "valve crunch", drive=0.7, toduck=1). Kinds: drive, crush, and the
    guitar rig: amp (amp and cabinet), stomp (seven pedals), gate:
        g1 >> riff_power([0, 0, 3, 5], dur=1/2, ins=insert("gtr_gate"))
        fx_insert("gtr_gate", "gate", "tight chugs", into="gtr_amp")
        fx_insert("gtr_amp", "amp", "metal rhythm", gain=0.8, tohall=0.1)
        b1 >> sub_bass([0], ins=insert("bfuzz"));  fx_insert("bfuzz", "stomp", "bass fuzz")
    Its sound goes to the speakers (dry=1) and to One's sends (tohall=…); into="other" sends dry to another insert.
    Calling it again on a running insert changes only what is given. """
    if params.pop("at", None) == "bar":
        return _at_bar(fx_insert, name, kind, preset, into, **params)
    if kind not in ONE_INS_SYNTH and kind in FX_DEFAULTS:
        ONE_INS_SYNTH[kind] = "one_ins_" + kind     # the newer inserts: one_ins_<kind>.scd
    if kind not in ONE_INS_SYNTH:
        raise ValueError("an insert is one of {}, not '{}'".format(", ".join(ONE_INS_SYNTH), kind))
    if preset:
        preset = re.sub(r"[^a-z0-9]+", "_", preset.lower()).strip("_")
        if preset not in FX_PRESETS[kind]:
            raise ValueError("{} has no preset '{}' (it has: {})".format(kind, preset, ", ".join(FX_PRESETS[kind])))
    p = dict(FX_PRESETS[kind][preset]) if preset else {}
    p.update(params)
    if into is not None:
        p["outb"] = insert(into)
    if name in _ins and _ins[name][1] == kind:
        _ins[name][3].update(p)
        _send("/n_set", [_ins[name][0]] + _args(p))
        _track_ins(name, p)
        return
    if name in _ins:
        fx_stop(name)
    q = dict(FX_DEFAULTS[kind])
    q.update(p)
    q.setdefault("outb", 0)
    q["inb"] = insert(name)
    if _group[0] is None:
        _group[0] = ONE_GROUP_ID
        _send("/g_new", [_group[0], 3, 1])     # just after the notes' group
    if _igroup[0] is None:
        _igroup[0] = ONE_IGROUP_ID
        _send("/g_new", [_igroup[0], 2, _group[0]])   # before the named effects
    node = Server.nextnodeID()
    _send("/s_new", [ONE_INS_SYNTH[kind], node, 1, _igroup[0]] + _args(q))
    _ins[name] = [node, kind, q["inb"], q]
    _track_ins(name, q)


def _track_ins(name, params):
    _track("ins:" + name, params)


# ---- a player's own inserts, by preset name: g1 >> riff_clean(..., ins="plexi_stack"), ins="fuzz_face+plexi_stack" ----
# No names, no fx_insert line, no start order: the chain is the player's, started when the line is evaluated (in the
# order written), changed when the line changes, freed when the player stops or the line no longer has ins=.
# ins_<setting>=… goes to the inserts of the chain that have that setting (ins_gain=0.8); ins_tohall, ins_dry… to
# its last (what it sends on). ins=0: none. Every preset name is unique across the insert kinds.
_auto = {}        # player name: {"spec": (presets...), "names": [...], "player": player}
_warned = set()
_INS_ROUTING = ("dry", "tohall", "toecho", "toduck", "todrive", "toaux", "side")


def _insert_kinds():
    import os
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "osc", "scsyndef")
    return [k for k in FX_DEFAULTS if k in ONE_INS_SYNTH or os.path.exists(os.path.join(here, "one_ins_" + k + ".scd"))]


def _preset_kind(preset):
    for k in _insert_kinds():
        if preset in FX_PRESETS.get(k, {}):
            return k
    return None


def _warn_once(key, text):
    if key not in _warned:
        _warned.add(key)
        print(text)


def _has_ins(synthdef):
    """ True when the synth has an `ins` input (One's synths), None when unsure """
    try:
        from ..SCLang.SynthDef import SynthDefs
        return Server._synth_has_input(SynthDefs[synthdef], "ins")
    except Exception:
        return None


def _auto_release(name):
    a = _auto.pop(name, None)
    if a:
        for n in a["names"]:
            fx_stop(n)


def _pname(player):
    """ typed players have .name, those made in code (kit()'s voices) only .id """
    d = getattr(player, "__dict__", {})
    return d.get("name") or d.get("id") or getattr(player, "name", None)


def _auto_release_later(player):
    """ the player stopped: its chain goes a moment later (its last notes ring through it), unless it plays again """
    import threading
    def go(tries=[0]):
        a = _auto.get(_pname(player))
        if not a or a["player"] is not player:
            return
        if not player.isplaying:
            _auto_release(_pname(player))
        elif getattr(player, "stopping", False) and tries[0] < 400:    # stop(N): it ends in N bars
            tries[0] += 1
            threading.Timer(2.0, go).start()
    threading.Timer(3.0, go).start()


def player_inserts(player, synthdef, kwargs):
    """ From Player.update: ins="preset[+preset…]" -> the player's chain (started or changed) and its bus as ins. """
    spec = kwargs.get("ins", None)
    settings = {k[4:]: kwargs.pop(k) for k in list(kwargs) if k.startswith("ins_")}
    name = _pname(player)
    if spec is None or (not isinstance(spec, str) and spec in (0, -1, False)):
        if spec is not None:
            kwargs["ins"] = -1            # ins=0: no insert (0 would be the speakers' bus)
        if name in _auto:
            _auto_release(name)
        return kwargs
    if not isinstance(spec, str):
        return kwargs                     # ins=insert("x"): the hand-made way, as before
    if _has_ins(synthdef) is False:
        _warn_once(("noins", synthdef), "{} has no ins input (only One's synths have): ins=\"{}\" is not used, it plays dry".format(synthdef, spec))
        del kwargs["ins"]
        return kwargs
    presets = [re.sub(r"[^a-z0-9]+", "_", x.lower()).strip("_") for x in spec.split("+") if x.strip()]
    kinds = [_preset_kind(x) for x in presets]
    if not presets or None in kinds:
        bad = [x for x, k in zip(presets, kinds) if k is None]
        _warn_once(("preset", spec), "ins=\"{}\": no insert preset {} (it plays dry)".format(spec, ", ".join(bad)))
        del kwargs["ins"]
        return kwargs
    a = _auto.get(name)
    names = ["_{}_{}".format(name, i) for i in range(len(presets))]
    if not a or a["spec"] != tuple(presets) or any(n not in _ins for n in a["names"]):
        if a:
            _auto_release(name)
        for i, (preset, kind) in enumerate(zip(presets, kinds)):      # first to last: the order sound flows
            mine = {k: v for k, v in settings.items() if k in FX_DEFAULTS[kind] or (i == len(presets) - 1 and k in _INS_ROUTING)}
            fx_insert(names[i], kind, preset, into=names[i + 1] if i + 1 < len(presets) else None, **mine)
        _auto[name] = {"spec": tuple(presets), "names": names, "player": player, "settings": dict(settings)}
    else:
        a["player"] = player
        changed = {k: v for k, v in settings.items() if a["settings"].get(k, None) is not v}
        for i, kind in enumerate(kinds):
            mine = {k: v for k, v in changed.items() if k in FX_DEFAULTS[kind] or (i == len(presets) - 1 and k in _INS_ROUTING)}
            if mine:
                fx_insert(names[i], kind, **mine)
        a["settings"] = dict(settings)
    kwargs["ins"] = insert(names[0])
    return kwargs


def fx_bus(preset=None, **params):
    """ One's EQ on the whole mix (the songs' Bus: a low cut, lc=1 lcf=28), last after everything else:
    lc lcf, lsf lsg, mf mg mq, hsf hsg, hc hcf, out (dB). Presets: One's EQ's. """
    if params.pop("at", None) == "bar":
        return _at_bar(fx_bus, preset, **params)
    if preset:
        preset = re.sub(r"[^a-z0-9]+", "_", preset.lower()).strip("_")
    p = dict(FX_PRESETS["bus"][preset]) if preset else {}
    p.update(params)
    if "bus" in _fx:
        _fx["bus"][2].update(p)
        _send("/n_set", [_fx["bus"][0]] + _args(p))
        _track("bus", p)
        return
    q = dict(FX_DEFAULTS["bus"])
    q.update(p)
    if _group[0] is None:
        _group[0] = ONE_GROUP_ID
        _send("/g_new", [_group[0], 3, 1])
    node = Server.nextnodeID()
    _send("/s_new", ["one_fx_bus", node, 1, _group[0]] + _args(q))
    _fx["bus"] = [node, "bus", q]
    _track("bus", q)


def fx_order(*names):
    """ The order One's effects run in, as the song's sound flows (an effect sent into one that ran before it this
    block is lost): fx_order("echo", "hall", "aux", "duck", "bus"). Those not named keep their place after them. """
    global ONE_ORDER
    ONE_ORDER = list(names) + [n for n in ONE_ORDER if n not in names]
    nodes = [_fx[n][0] for n in ONE_ORDER if n in _fx]
    if nodes and _group[0] is not None:
        _send("/n_order", [1, _group[0]] + nodes)    # the running ones, moved into that order


def fx_hall(preset=None, into=None, send=None, out=None, **params):
    """ One's Hall: pre, size, decay, damp, width (mix 1: only the reverb; it is fed by tohall). Presets: room, plate, cathedral. """
    if params.pop("at", None) == "bar":
        return _at_bar(fx_hall, preset, into, send, out, **params)
    _fx_start("hall", "hall", preset, into, send, out, params)


def fx_echo(preset=None, into=None, send=None, out=None, **params):
    """ One's Echo: sync (1: div of the beat), div, ms, fb, tone, mode (1 ping-pong). Presets: dub throw, slapback, ping 1/4. """
    if params.pop("at", None) == "bar":
        return _at_bar(fx_echo, preset, into, send, out, **params)
    _fx_start("echo", "echo", preset, into, send, out, params)


def fx_duck(preset=None, into=None, send=None, out=None, **params):
    """ One's Squash, listening to `side`: thr, ratio, att, rel, knee, gain. Presets: glue, pump (side), drum smash, vocal level. """
    if params.pop("at", None) == "bar":
        return _at_bar(fx_duck, preset, into, send, out, **params)
    _fx_start("duck", "duck", preset, into, send, out, params)


def fx_drive(preset=None, into=None, send=None, out=None, **params):
    """ One's Drive, fed by todrive: type (0 tape … 4 fuzz), drive, tone, level, mix. Presets: warm tape, valve crunch, broken speaker, wavefolder. """
    if params.pop("at", None) == "bar":
        return _at_bar(fx_drive, preset, into, send, out, **params)
    _fx_start("drive", "drive", preset, into, send, out, params)


def fx_aux(kind, preset=None, into=None, send=None, out=None, **params):
    """ A second effect of any kind on the aux bus (fed by toaux): fx_aux("hall", "cathedral"). """
    if params.pop("at", None) == "bar":
        return _at_bar(fx_aux, kind, preset, into, send, out, **params)
    _fx_start("aux", kind, preset, into, send, out, params)


def fx_stop(name=None):
    """ Stop one effect, or all of them (a player's own inserts, ins="preset", stay: they go when the player stops). """
    mine = set(n for a in _auto.values() for n in a["names"])
    for n in ([name] if name else [x for x in _ins if x not in mine]):
        if n in _ins:
            _send("/n_free", [_ins.pop(n)[0]])
            _moving.pop("ins:" + n, None)
    if name is None and _igroup[0] is not None and not mine:
        _send("/n_free", [_igroup[0]])
        _igroup[0] = None
    for n in ([name] if name else list(_fx)):
        if n in _fx:
            _send("/n_free", [_fx.pop(n)[0]])
            _running(n, False)
        _moving.pop(n, None)
    if name is None and _group[0] is not None and not mine:
        _send("/n_free", [_group[0]])
        _group[0] = None


# ---- what earlier exports use ----

def one_fx(name, synthdef=None, **params):
    """ An effect on explicit buses (exports before the named effects). """
    kind = {v: k for k, v in ONE_SYNTH.items()}.get(synthdef, name)
    if name in _fx and synthdef in (None, ONE_SYNTH.get(_fx[name][1])):
        _send("/n_set", [_fx[name][0]] + _args(params))
        return
    if _group[0] is None:
        _group[0] = ONE_GROUP_ID
        _send("/g_new", [_group[0], 3, 1])
    node = Server.nextnodeID()
    _send("/s_new", [synthdef, node, 1, _group[0]] + _args(params))
    _fx[name] = [node, kind, params]
    _running(name, True)


def one_fx_stop(name=None):
    fx_stop(name)


def one_chunks(files, size):
    """ A rendered part, for loop(one_chunks([...], size), dur=size): FoxDot picks a looping player's file by its event's
    place on the clock (beat // size), so the list is turned to start with the section's first chunk at the next
    multiple of `size` (the section's start: the song was fired on such a beat). """
    from .. import Clock
    n0 = int(-(-(Clock.now() + 1e-6) // size))
    k = len(files)
    r = n0 % k
    return files[-r:] + files[:-r] if r else list(files)


def one_pos(length, size):
    """ Where each event of a rendered section plays its file from (beats), for loop(file, one_pos(64, 16), dur=16):
    FoxDot picks a player's position by its event's place on the clock (beat // size), so the list is turned to start
    with 0 at the next multiple of `size` (the section's start: the song was fired on such a beat). """
    from .. import Clock
    n0 = int(-(-(Clock.now() + 1e-6) // size))
    ps = [size * k for k in range(max(1, int(round(length / size))))]
    r = n0 % len(ps)
    return ps[-r:] + ps[:-r] if r else ps


# ---- Clock.clear() stops One's effects too -------------------------------------------------------------------------
# fx_hall, fx_echo, fx_drive, fx_duck, fx_aux, fx_bus and fx_insert's inserts run on the server until fx_stop(); a clear
# (webTroop's stop key: Clock.clear() + soff()) stopped the players and left them running and listed in the crashpanel.
# Now a clear frees them as well. FoxDot's own master effects (Server.addFx, masterFx) are left as they were.
def _clear_stops_fx():
    from .. import Clock
    if getattr(Clock.clear, "_one_fx", False):
        return
    clear = Clock.clear

    def clear_and_stop(*a, **k):
        out = clear(*a, **k)
        try:
            fx_stop()
        except Exception as e:
            print("oneFX: Clock.clear could not stop One's effects:", e)
        return out
    clear_and_stop._one_fx = True
    Clock.clear = clear_and_stop


try:
    _clear_stops_fx()
except Exception:
    pass
