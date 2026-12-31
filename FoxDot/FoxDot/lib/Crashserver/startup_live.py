import itertools
import asyncio
import json
import threading
import websockets
import re

try:
    from rtmidi.midiconstants import CONTROL_CHANGE
    import pickle
    import os
    # import sys
    from time import *
    import re
    from collections import OrderedDict
    from random import choice, choices
    from threading import Thread
    from pathlib import Path
    # import socket
except Exception as e:
    print(e)

# ASCII
asciiEnable = False
try:
    from pyfiglet import figlet_format, FigletFont  # ASCII GENERATOR
    cool_ascii = [1, 6, 8, 11, 13, 15, 17, 18, 19, 21, 22, 24, 26, 30, 31, 32, 33, 34, 35, 37, 38, 43, 44, 45, 46, 47, 48, 50, 59, 62, 64, 65, 68, 69, 77, 79, 81, 82, 83, 84, 85, 88, 89, 96, 98, 103, 104,
                  105, 107, 111, 113, 114, 117, 119, 123, 124, 131, 135, 143, 150, 151, 152, 159, 187, 190, 193, 19, 201, 203, 217, 225, 227, 230, 240, 243, 244, 245, 251, 273, 275, 280, 308, 325, 329, 347, 363, 385, 410]
    fig_font = FigletFont()
    fig_fonts_list = fig_font.getFonts()
    fig_skip = ['fbr12___', 'mshebrew210', 'term', 'runic',
                'pyramid', 'eftifont', 'DANC4', 'dietcola']
    fig_skip += ['emboss', 'emboss2', 'future', 'letter',
                 'pagga', 'smblock', 'smbraille', 'wideterm']
    fig_skip += ['dosrebel', 'konto', 'kontoslant']
    font_list = [x for x in fig_fonts_list if x not in fig_skip]
    asciiEnable = True
except:
    asciiEnable = False
    print("Please install pyfiglet")

#########################
### SERVER CONFIG     ###
#########################


# Defined for real at the bottom of this file. Kept as a sentinel so that a
# failed WebsocketServer init gives a clear message instead of a NameError.
wsServer = None

def sendAttack(msg=""):
    ''' send attack to webTroop '''
    if wsServer is None:
        print("WebSocket server unavailable — attack() cannot reach webTroop")
        return
    message = {
        "type": "attack",
        "content": msg
    }
    wsServer.send(json.dumps(message))

_CATEGORY_RE = re.compile(r"^[\w\s,&/+'-]{1,40}$")

def _is_category_line(line):
    """ True when a codeBank file's 2nd line is a category tag, not a description """
    return line.startswith("#") and bool(_CATEGORY_RE.match(line.replace("#", "").strip()))

# the codeBank folder next to FoxDot/ (was found from the working directory: right only when FoxDot ran from FoxDot/)
CODEBANK_PATH = os.path.realpath(os.path.join(FOXDOT_ROOT, "..", "..", "codeBank"))

class StorageAttack:
    ''' get attack from files and put in a dict, print / clipboardcopy'''
    def __init__(self):
        self.codepath = CODEBANK_PATH
        self.attackDict = {}
        self.compileAttack()

    def compileAttack(self):
        """ Every codeBank .py as an attack. Line 1 "# name", line 2 "# category" when it is a short tag.
            Built one file at a time: a file that can't be read is skipped with a warning (an empty one, or
            one with an odd #@ tag, used to raise here and stop startup_live - no websocket, no crashpanel). """
        attacks = {}
        for filename in sorted(os.listdir(self.codepath)):
            if not filename.endswith('.py'):
                continue
            stem = filename[:-3]
            try:
                with open(os.path.join(self.codepath, filename), encoding="utf-8", errors="replace") as f:
                    content = f.readlines()
                if not "".join(content).strip():
                    continue
                if content[0].startswith("#") and content[0].replace("#", "").strip():
                    attackName = content[0].replace("#", "").replace("\n", "").strip()
                    body = content[1:]
                else:   # no name line: the file's name, and its first line stays in the code (a Clock.bpm...)
                    attackName = stem
                    body = content
                category = ""
                # line 2 is the category only when it is a short tag ("# dark", "# trance, algorave"):
                # a description sentence there would show up as a broken category in attack() hints
                if body is not content and body and _is_category_line(body[0]):
                    category = body[0].replace("#", "").replace("\n", "").strip()
                    body = body[1:]
                if attackName in attacks:   # the same name in two files: both kept, the second one renamed
                    print(f"codeBank: '{attackName}' is also the name in {filename}: kept as '{attackName} ({stem})'")
                    attackName = f"{attackName} ({stem})"
                attackContent = {"attack": "".join(body), "category": category}
                attackContent["sections"] = self._parseSections(attackContent["attack"])
                attacks[attackName] = attackContent
            except Exception as e:
                print(f"codeBank: {filename} skipped ({type(e).__name__}: {e})")
        self.attackDict = attacks

    def _parseSections(self, code):
        """Parse #@name(beats) or #@loop(beats, target:weight, ...) tags."""
        sections = OrderedDict()
        section_re = re.compile(r'^#@(\w+)(?:\(([^)]*)\))?$')
        current = None
        buf = []
        for line in code.split('\n'):
            m = section_re.match(line.strip())
            if m:
                if current is not None:
                    sections[current]['code'] = '\n'.join(buf).strip()
                name = m.group(1)
                raw_args = m.group(2)
                beats = None
                targets = []
                if raw_args:
                    parts = [p.strip() for p in raw_args.split(',')]
                    # First part: beats if numeric
                    first = parts[0]
                    try:
                        beats = float(eval(first, {"__builtins__": {}})) if '/' in first else float(first)
                        parts = parts[1:]
                    except Exception:   # not a number (n/2, 1/0...): no beats, as for a name
                        pass
                    # Remaining parts: targets with optional weight
                    for p in parts:
                        if ':' in p:
                            t, w = p.split(':', 1)
                            try:
                                targets.append((t.strip(), int(w.strip())))
                            except ValueError:
                                targets.append((t.strip(), 1))
                        elif p.strip():
                            targets.append((p.strip(), 1))
                current = name
                buf = []
                sections[name] = {'beats': beats, 'code': '', 'targets': targets}
            elif current is not None:
                buf.append(line)
        if current is not None:
            sections[current]['code'] = '\n'.join(buf).strip()
        return sections

    def getSection(self, attackName, sectionName):
        """Return code for a specific section, or None."""
        if isinstance(attackName, int):
            attackName = list(self.attackDict.keys())[attackName]
        if attackName not in self.attackDict:
            print(f"Attack '{attackName}' not found")
            return None
        entry = self.attackDict[attackName]
        secs = entry.get("sections", {})
        if sectionName not in secs:
            print(f"Section '{sectionName}' not found in '{attackName}'")
            return None
        return secs[sectionName]["code"]

    def getAttack(self, attackName, printOut=0):
        exten = ''.join(choice(string.ascii_lowercase) for x in range(3))
        prompt = f"##### attack@{attackName}.{exten}:~$ #####"
        if isinstance(attackName, int):
            attackName = list(self.attackDict.keys())[attackName]
            print(attackName)
        if printOut != 0:
            print(prompt)
            print(self.attackDict[attackName]["attack"])
            # clip.copy(prompt + '\n' + self.attackDict[attackName])
        sendAttack('\n' + prompt + '\n' + self.attackDict[attackName]["attack"])

    def lost(self, attack=None):
        if attack is not None:
            self.getAttack(attack)
        else:
            attackKeys = list(sorted(self.attackDict.keys()))
            print(attackKeys)
            crashpanel.sendOnce(str(attackKeys), "attack")

    def random(self):
        attackName = choice(list(self.attackDict.keys()))
        self.getAttack(attackName)

storageAttack = StorageAttack()

### sample description ###
sample_description_path = os.path.join(config["sample_path"], str(bank), "description.cs")
if os.path.isfile(sample_description_path):
    with open(sample_description_path, "rb") as file:
        sample_description = pickle.load(file)
else:
    print("No sample description found")


def ascii_gen(text="", font=""):
    ''' Generate ASCII art from text '''
    if asciiEnable:
        if font == "":
            font = randint(0, len(cool_ascii))
        if type(font) is str:
            font = fig_fonts_list[cool_ascii[int(font)]]
        if text is None:
            sendAttack(figlet_format(text, font=font))
    else:
        print("No ascii pyfiglet")

##########################################
###     CRASH SERVER LIVE FUNCTIONS    ###
##########################################

def connect():
    ''' Full reset and set bpm, root, sos & video player '''
    Master().reset()
    # Clock.set_time(0)
    storageAttack.lost()
    Clock.bpm = 48
    Scale.default = "minor"
    Root.default = "E"
    i3 >> sos(dur=8, lpf=linvar([60, 4800], [16*PWhite(1, 4), 16*PWhite(1, 5)]),
              hpf=expvar([0, 500], [16*PWhite(1, 8), 16*PWhite(1, 8)]), amplify=0.5)
    sendAttack(
            "i3 >> sos(dur=8, lpf=linvar([60,4800],[16*PWhite(1,4), 16*PWhite(1,5)]), hpf=expvar([0,500],[16*PWhite(1,8), 16*PWhite(1,8)]), amplify=0.5)")


def attack(attackName=None, section=None, prntOut=0):
    ''' Get the attack code, optionally a specific section '''
    if attackName is not None:
        if section is not None:
            code = storageAttack.getSection(attackName, section)
            if code:
                exten = ''.join(choice(string.ascii_lowercase) for x in range(3))
                prompt = f"##### attack@{attackName}/{section}.{exten}:~$ #####"
                sendAttack('\n' + prompt + '\n' + code)
        else:
            storageAttack.getAttack(attackName, prntOut)
    else:
        storageAttack.random()

def lost(attack=None):
    ''' List of all attacks '''
    storageAttack.lost(attack)


##########################
### F-FAMILY SHORTCUTS ###
##########################

def _parse_fab(args, dn=16, da=0, db=1):
    """Parse f-family args: () → defaults, (n) → steps, (n,a,b) → full.
    All args can be lists/Patterns for per-step variation."""
    if len(args) == 0:
        return dn, da, db
    elif len(args) == 1:
        return args[0], da, db
    elif len(args) == 2:
        return args[0], args[1], db
    elif len(args) == 3:
        return args[0], args[1], args[2]
    raise ValueError("f-shortcut: expected 0-3 arguments")

def _safe_slice(pat, n, has_args):
    """Slice pattern by n only if n is an int. Arrays/lists → infinite pattern."""
    if has_args and isinstance(n, int):
        return pat[:n]
    return pat

def _fab_expand(fn, args, dn=16, da=0, db=1):
    """If any arg is a list, map fn over elements and concatenate.
    If any arg is a tuple/PGroup, generate per-element and zip as PGroups.
    Otherwise call fn directly."""
    n, a, b = _parse_fab(args, dn, da, db)
    has_args = len(args) > 0

    # Tuples/PGroups → generate one pattern per element, zip into PGroups
    # e.g. ft(8, 0, (12, 40)) → zip(PTrir(0,12)[:8], PTrir(0,40)[:8]) as PGroups
    n_tup = isinstance(n, (tuple, PGroup))
    a_tup = isinstance(a, (tuple, PGroup))
    b_tup = isinstance(b, (tuple, PGroup))
    if n_tup or a_tup or b_tup:
        n_vals = tuple(n) if n_tup else (n,)
        a_vals = tuple(a) if a_tup else (a,)
        b_vals = tuple(b) if b_tup else (b,)
        width = max(len(n_vals), len(a_vals), len(b_vals))
        layers = []
        for i in range(width):
            ni = n_vals[i % len(n_vals)]
            ai = a_vals[i % len(a_vals)]
            bi = b_vals[i % len(b_vals)]
            layers.append(fn(ni, ai, bi))
        # Zip layers into PGroups
        max_len = max(len(L) if hasattr(L, '__len__') else 16 for L in layers)
        result = Pattern([])
        for j in range(max_len):
            vals = tuple(L[j] if hasattr(L, '__getitem__') else L for L in layers)
            result = result | Pattern([PGroup(vals)])
        return result

    # Lists/Patterns → expand and concatenate
    n_list = isinstance(n, (list, Pattern))
    a_list = isinstance(a, (list, Pattern))
    b_list = isinstance(b, (list, Pattern))
    if n_list or a_list or b_list:
        n_vals = list(n) if n_list else [n]
        a_vals = list(a) if a_list else [a]
        b_vals = list(b) if b_list else [b]
        length = max(len(n_vals), len(a_vals), len(b_vals))
        result = Pattern([])
        for i in range(length):
            ni = n_vals[i % len(n_vals)]
            ai = a_vals[i % len(a_vals)]
            bi = b_vals[i % len(b_vals)]
            result = result | fn(ni, ai, bi)
        return result

    return fn(n, a, b)

def fi(*args):
    """fade in: linvar a→b, one-shot. fi() fi(8) fi(8, 200, 2000)"""
    n, a, b = _parse_fab(args)
    return linvar([a, b], [n, 0])

def fo(*args):
    """fade out: linvar b→a, one-shot. fo() fo(8) fo(8, 200, 2000)"""
    n, a, b = _parse_fab(args)
    return linvar([b, a], [n, 0])

def fb(*args):
    """fade bounce: linvar a↔b, looping. fb() fb(8) fb(8, 200, 2000)"""
    n, a, b = _parse_fab(args)
    return linvar([a, b], [n, n])

def fe(*args):
    """fade exp: expvar a→b, one-shot. fe() fe(8) fe(8, 200, 2000)"""
    n, a, b = _parse_fab(args)
    return expvar([a, b], [n, 0])

def fs(*args):
    """fade sine: sinvar a↔b, looping. fs() fs(8) fs(8, -1, 1)"""
    n, a, b = _parse_fab(args)
    return sinvar([a, b], [n, n])

def fr(*args):
    """f random: PWhite in range, optional length. fr() fr(8) fr(8, 4, 24). Lists expand."""
    ha = len(args) > 0
    return _fab_expand(lambda n, a, b: _safe_slice(PWhite(a, b), n, ha), args)

def fw(*args):
    """f walk: PWalk bounded random walk, always >= 0. fw() fw(8) fw(8, 1, 7).
    n=length, a=step size, b=max. Uses abs() to fold negatives."""
    ha = len(args) > 0
    return _fab_expand(lambda n, a, b: _safe_slice(PWalk(max=b, step=a), n, ha).transform(abs), args, dn=16, da=1, db=7)

def fg(*args):
    """f gaussian: PGauss distribution. fg() fg(8) fg(8, 0, 2). Lists expand."""
    ha = len(args) > 0
    return _fab_expand(lambda n, a, b: _safe_slice(PGauss(a, b), n, ha), args)

def ft(*args):
    """f triangular: PTrir distribution. ft() ft(8) ft(8, 0, 8). Lists expand."""
    ha = len(args) > 0
    return _fab_expand(lambda n, a, b: _safe_slice(PTrir(a, b), n, ha), args, dn=16, da=0, db=8)

def fc(*args):
    """f coin: PCoin flip between a and b. fc() fc(8) fc(8, 0, 4). Lists expand."""
    ha = len(args) > 0
    return _fab_expand(lambda n, a, b: _safe_slice(PCoin(a, b), n, ha), args)

def fq(*args):
    """f freq/sine wave: PSine mapped to range. fq() fq(16) fq(16, 200, 8000). Lists expand.
    PSine is [-1,1], normalized to [0,1] then mapped to [a,b]."""
    def _fq(n, a, b):
        s = (PSine(n) + 1) * 0.5  # [-1,1] → [0,1]
        if a == 0 and b == 1:
            return s
        return s * (b - a) + a
    return _fab_expand(_fq, args)

def fz(*args):
    """f zag/sawtooth: PSaw mapped to range. fz() fz(16) fz(16, 200, 8000). Lists expand."""
    def _fz(n, a, b):
        if a == 0 and b == 1:
            return PSaw(n)
        return PSaw(n) * (b - a) + a
    return _fab_expand(_fz, args)

def ff(*args):
    """f fractal: PFrac pattern. ff() ff(16) ff(16, 0, 7). Lists expand.
    PFrac(a, b, size, mapl, maph) — positional only (loop_pattern_func)."""
    def _ff(n, a, b):
        return PFrac(0.63, 0.0, int(n), a, b)
    return _fab_expand(_ff, args)

def fd(*args):
    """f drunk: PWalk with small step for brownian drift, always >= 0. fd() fd(16) fd(16, 0.2, 7).
    n=length, a=step size (small=smooth), b=max range. Uses abs() to fold negatives."""
    ha = len(args) > 0
    return _fab_expand(lambda n, a, b: _safe_slice(PWalk(max=b, step=a), n, ha).transform(abs), args, dn=16, da=0.5, db=7)

def fl(*args):
    """f life: PLife cellular automaton. fl() fl(16) fl(16, 0.3, 7).
    n=length, a=chaos (0.0-1.0), b=max value. Lists expand."""
    ha = len(args) > 0
    def _fl(n, a, b):
        pat = _safe_slice(PLife(chaos=a, steps=int(n)), n, ha)
        # PLife outputs 0/1, scale to [0, b]
        return pat * b
    return _fab_expand(_fl, args, dn=16, da=0.5, db=7)

def fh(*args):
    """f hold: var() step changes. fh(4, 0, 1) = var([0,1], 4).
    n=beats per step, a/b=values to alternate. fh(4, 0, 1) fh([4,8], 0, 1)
    For more values use list: fh(4, [0, 0.5, 1, 0.3]) steps through each for 4 beats."""
    n, a, b = _parse_fab(args, dn=4, da=0, db=1)
    # If a is a list, use it as the full value sequence
    if isinstance(a, (list, tuple, Pattern)):
        vals = list(a)
        if isinstance(n, (list, tuple, Pattern)):
            return var(vals, list(n))
        return var(vals, n)
    # Otherwise alternate between a and b
    if isinstance(n, (list, tuple, Pattern)):
        return var([a, b], list(n))
    return var([a, b], n)

def fn(*args):
    """f now: like fi but starts from current beat. fn() fn(8) fn(8, 0, 1).
    Critical for live: eval mid-performance and it fades from NOW."""
    n, a, b = _parse_fab(args)
    return linvar([a, b], [n, 0], start=Clock.now())

def fon(*args):
    """f out now: like fo but starts from current beat."""
    n, a, b = _parse_fab(args)
    return linvar([b, a], [n, 0], start=Clock.now())

def fbn(*args):
    """f bounce now: like fb but starts from current beat."""
    n, a, b = _parse_fab(args)
    return linvar([a, b], [n, n], start=Clock.now())

def fen(*args):
    """f exp now: like fe but starts from current beat."""
    n, a, b = _parse_fab(args)
    return expvar([a, b], [n, 0], start=Clock.now())

def fsn(*args):
    """f sine now: like fs but starts from current beat."""
    n, a, b = _parse_fab(args)
    return sinvar([a, b], [n, n], start=Clock.now())

def frot(pat, n=4, step=1):
    """f rotate: pattern rotates by `step` positions every `n` beats.
    frot(P[0,2,4,7], 4) → every 4 beats: P[0,2,4,7] → P[2,4,7,0] → P[4,7,0,2] → ...
    frot(P[0,2,4,7], 4, 2) → rotate by 2 each time.
    frot(P[0,2,4,7], [4,8]) → different durations per rotation."""
    pat = Pattern(pat) if not isinstance(pat, Pattern) else pat
    length = len(pat)
    rotations = [pat.rotate(i * step) for i in range(length)]
    return Pvar(rotations, n)

def fxr(*args):
    """f exclusive random: PxRand, never repeats same value twice in a row.
    fxr() fxr(8) fxr(8, 0, 7). Lists/tuples expand."""
    ha = len(args) > 0
    def _fxr(n, a, b):
        return _safe_slice(PxRand(int(a), int(b)), n, ha)
    return _fab_expand(_fxr, args, dn=16, da=0, db=7)

def fperlin(*args):
    """f perlin: Perlin noise pattern. Smooth organic movement.
    fperlin() fperlin(32) fperlin(32, 0, 7) fperlin(32, 200, 8000)
    n=length, a=min, b=max. Optional 4th arg: octaves (1-6, default 3).
    More octaves = more detail/roughness. Lists/tuples expand."""
    # Parse args — support optional 4th arg for octaves
    octaves = 3
    if len(args) == 4:
        octaves = int(args[3])
        args = args[:3]
    ha = len(args) > 0
    def _fperlin(n, a, b):
        n = int(n)
        vals = _perlin_1d(n, octaves)
        # vals are in ~[-1, 1], map to [a, b]
        pat = Pattern([(v * 0.5 + 0.5) * (b - a) + a for v in vals])
        return pat
    return _fab_expand(_fperlin, args)

def _perlin_1d(n, octaves=3, seed=None):
    """Generate 1D Perlin noise values. Returns list of n floats in ~[-1, 1].
    Uses classic Perlin gradient noise with multi-octave fractal layering."""
    import math
    import random as _rng
    state = _rng.getstate()
    _rng.seed(seed if seed is not None else _rng.randint(0, 99999))

    # Generate gradient tables per octave (each needs its own)
    max_grids = n * (2 ** octaves) + 4
    perm = list(range(256))
    _rng.shuffle(perm)
    perm = perm + perm  # double for wrapping
    grads = [_rng.uniform(-1, 1) for _ in range(512)]
    _rng.setstate(state)  # restore RNG state

    def fade(t):
        return t * t * t * (t * (t * 6 - 15) + 10)

    def noise_at(x):
        xi = int(math.floor(x)) & 255
        xf = x - math.floor(x)
        g0 = grads[perm[xi]]
        g1 = grads[perm[xi + 1]]
        d0 = g0 * xf
        d1 = g1 * (xf - 1)
        u = fade(xf)
        return d0 + u * (d1 - d0)

    result = []
    for i in range(n):
        val = 0.0
        amp = 1.0
        max_amp = 0.0
        for o in range(octaves):
            freq = 2 ** o
            # Scale so base octave has ~4 "hills" across the pattern
            x = i / n * 4 * freq + o * 31.7  # offset per octave
            val += noise_at(x) * amp
            max_amp += amp
            amp *= 0.5
        result.append(val / max_amp)
    return result

####### HELPERS TO PRINT SYNTHS, FX, SAMPLES, LOOPS, FONKS, SHORTCUTS ###

def print_synth(synth=""):
    ''' Show the name and the args of a synth '''
    path = os.path.join(FOXDOT_ROOT, "osc", "scsyndef", "")
    if synth == "":
        synth_list = sorted([f for f in SynthDefs])
        print(sorted(synth_list))
        crashpanel.sendOnce(str(sorted(synth_list)), "synthList")
    else:
        path = os.path.join(FOXDOT_ROOT, "osc", "scsyndef", synth + ".scd")
        with open(str(path), "r") as synth:
            synth = synth.readlines()
        synth_txt = [line.strip() for line in synth if line != "\n"]
        txt = str(''.join(synth_txt))

        synthname = re.findall(r"SynthDef(?:\.new)?\(\\(\w+)", txt)
        synthargs = re.findall(r"{\|(.{3,})\|(?:var)", txt)

        if (len(synthname) != 0 and len(synthargs) != 0):
            print(f"{synthname[0]} : {synthargs[0]}")
            crashpanel.sendOnce(f"{synthname[0]} : {synthargs[0]}", "synthArgs")

def print_fx(fx=""):
    ''' Show the name and the args of a fx '''
    if fx == "":
        print(sorted(FxList.keys()))
        crashpanel.sendOnce(str(sorted(FxList.keys())), "fxList")
    else:
        print(FxList[fx].defaults)
        crashpanel.sendOnce(str(FxList[fx]), "fxArgs")

def print_sample(sample=""):
    ''' print description of samples or find the corresponding letter '''
    if sample == "":
        print("")
        for k, v in sorted(sample_description.items(), key=lambda x: x[0].casefold()):
            print(k.ljust(2, " ") + ': ' + v.ljust(40), end="")
        print("")
    else:
        if len(sample) == 1:
            if sample.lower() in alpha or sample.upper() in alpha or sample in nonalpha:
                print(f'{sample}: {sample_description[sample]}')
        else:
            for key, value in sample_description.items():
                if sample.lower() in value.lower():
                    print(f'{key}: {value}')


def print_loops(loopName=""):
    ''' print all available loops samples '''
    if isinstance(loopName, int):
        randomLoops = sample(loops, loopName)
        print(randomLoops)
        crashpanel.sendOnce(str(randomLoops), "loopList")
    elif loopName == "":
        print(loops)
        crashpanel.sendOnce(str(loops), "loopList")
    elif (loopName in loops):
        listloops = []
        for bankNbr in BANK_LEN:
            loopPath = os.path.join(FOXDOT_SND, str(bankNbr), '_loop_', loopName)
            if os.path.exists(loopPath):
                listloops = sorted([fn.rsplit(".", 1)[0] for fn in os.listdir(os.path.join(FOXDOT_SND, str(bankNbr), '_loop_', loopName))])
        print(listloops)
        crashpanel.sendOnce(str(listloops))
    else:
        filteredList = [s for s in loops if loopName in s]
        print(filteredList)
        crashpanel.sendOnce(str(filteredList), "loopList")


def pfonk(fonk=""):
    fonktion = [
        "ascii_gen", "connect", "attack", "lost", "psynth", "ploop", "psample",
        "pfx", "pshort", "PMorse", "unsolo", "soloRnd", "gtr", "chroma", "porta", "morph",
        "trim", "genArp", "masterAll", "voice_count", "random_bpm_var", "random_bpm", "setseed",
        "unison", "human", "fill", "brk", "renv", "PBin", "PSaw", "PTime", "PTimebin", "PFrac",
        "PFr", "lininf", "expinf", "linbpm", "linmod", "PDrum", "darker", "lighter", "PChords", "PGauss",
        "PLog", "PTrir", "PCoin", "PChar", "PMarkov", "PZero", "PBool", "switch", "clone", "drop", "drop_bpm",
        "melody", "chaos", "PRy", "once", "start", "norm", "clamp", "lmap", "drummer",
    ]
    if fonk is None:
        print("!!! Not found: Try with pfonk(Pattern.theFunktion)")
    elif fonk == "":
        print(sorted(fonktion))
    elif isinstance(fonk, str):
        # print a list of function containing the string
        filteredList = [s for s in fonktion if fonk in s]
        print(filteredList)
    else:
        print(str(fonk.__name__) + ": " + str(inspect.signature(fonk)))
        print(fonk.__doc__)

def pshort(short=""):
    ''' helper to shortcut '''
    shorts = {
        "é": "linvar([0,1],[16,0])",
        "é4": "linvar([0,1], [4,0])",
        "é8": "linvar([0,1],[8,0])",
        "é32": "linvar([0,1],[32,0])",
        "è": "linvar([1,0],[16,0])",
        "è4": "linvar([1,0],[4,0])",
        "è8": "linvar([1,0],[8,0])",
        "è32": "linvar([1,0],[32,0])",
        "ê": "linvar([0,1],[16,16])",
        "ê4": "linvar([0,1],[4,4])",
        "ê8": "linvar([0,1],[8,8])",
        "ê32": "linvar([0,1],[32,32])",
        "ù": "PDur(var([4,PRand(8)],[6,2]), 8)",
        "ù3": "PDur(var([3,PRand(8)],[6,2]), 8)",
        "ù5": "PDur(var([5,PRand(8)],[6,2]), 8)",
        "à": "PRand(10)",
        "ç": "PWhite(-1,1)",
        "ç0": "PWhite(0,1)"
    }
    if short == "":
        print(shorts.keys())
        crashpanel.sendOnce(["\n" + k for k in shorts.keys()], "shortList")
    else:
        print(shorts[short])
        crashpanel.sendOnce(shorts[short], "shortDesc")


def print_video():
    '''Helper for video player'''
    txt = "v1 >> video(pos1=0.3, pos2=0.5, vid1=3, vid2=4, blend1=0.7, blend2=0.3, scene=4, blendtype=3) \n pos* = scrub video* \n vid* = index of video* \n blend* = opacity of video* \n scene = index of scene \n blendtype = choose blend type between vid1 et vid2"
    print(txt)
    sendAttack(
        "v1 >> video(pos1=0.0, pos2=0.0, vid1=0, vid2=0, blend1=0.5, blend2=0.5, scene=1, blendtype=0)")
    crashpanel.sendOnce(str(txt))

def pgroup(pgroup=""):
    ''' Helper for PGroup '''
    txt = {
  		"*()": "Stutters the values over the length of and event's dur",
  		"+()": "Stutters the values over the length of and event's sus",
  		"**()": "Stutters a shuffled version the values over the length of and event's dur",
  		"/()": "Stutter every other request",
  		"^()": "The delay of this PGroup is specified by the last value (not included in the data)",
      }
    if pgroup == "":
        for k, v in txt.items():
            print(f"{k} : {v}")
        crashpanel.sendOnce([f"{k}: {v}" for k, v in txt.items()])
    else:
        print(f"{pgroup}: {txt[pgroup]}")
        crashpanel.sendOnce(f"{pgroup}: {txt[pgroup]}")

ploop = print_loops
psample = print_sample
pfx = print_fx
psynth = print_synth
pvideo = print_video

##########################################
###   CHAOS - RANDOM CODE GENERATOR    ###
##########################################

# fxdict groups that only mean anything on a sample-based player
_chaosFxSampleOnly = ("position", "sbrk", "sample_atk")
# CPU-hungry - cheapverb/room cover the same ground for a fraction of the cost
_chaosFxNever = ("mverb",)
# distortion on play() sounds bad - grit on drums stays with shape/crush
_chaosFxNoDrums = ("dist", "dist2", "disto", "octafuz", "krush", "triode",
                   "tanh", "fold", "squiz", "clouds")
# custom fx missing from fxdict - only offered when actually loaded
_chaosFxExtra = {
    "cheapverb": {"cheapverb": [0.1, 1.0], "cvdecay": [0.2, 0.9]},
    "shimmer": {"shimmer": [0.1, 1.0], "shimsize": [0.2, 0.9], "shimmix": [0.1, 0.8]},
    "tape": {"tape": [0.2, 1.0], "tapedrive": [0.2, 0.9]},
}
_chaosAccents = ("backbeat", "fourfloor", "offbeat", "ghost",
                 "synco", "tresillo", "halftime")
_chaosNotes = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")


def _chaosNum(lo, hi):
    ''' One static value inside a range, int or float to match the range '''
    if isinstance(lo, float) or isinstance(hi, float):
        return str(GENERATE_RDM(lo, hi, 2))
    return str(randint(int(lo), int(hi)))


def _chaosMove(lo, hi):
    ''' A continuously moving value - the f-family and TimeVar shortcuts '''
    n = choice([8, 16, 32, 64])
    a, b = _chaosNum(lo, hi), _chaosNum(lo, hi)
    step = GENERATE_RDM(0.1, 0.8, 2)
    hold = choice([4, 8, 16])
    return choice([
        f"fs({n}, {a}, {b})",
        f"fb({n}, {a}, {b})",
        f"fi({n}, {a}, {b})",
        f"fo({n}, {a}, {b})",
        f"fe({n}, {a}, {b})",
        f"fh({hold}, {a}, {b})",
        f"fperlin({n}, {a}, {b})",
        f"fd({n}, {step}, {b})",
        f"linvar([{a}, {b}], {n})",
        f"sinvar([{a}, {b}], {n})",
        f"expvar([{a}, {b}], {n})",
        f"var([{a}, {b}], [{hold}, {choice([2, 4, 8])}])",
    ])


def _chaosSeq(lo, hi):
    ''' A stepped value - pattern generators rather than smooth movement '''
    n = choice([4, 8, 16])
    a, b = _chaosNum(lo, hi), _chaosNum(lo, hi)
    opts = [f"fr({n}, {a}, {b})", f"fg({n}, {a}, {b})", f"ft({n}, {a}, {b})",
            f"fc({n}, {a}, {b})", f"fz({n}, {a}, {b})", f"fq({n}, {a}, {b})",
            f"PLife({GENERATE_RDM(0.2, 0.9, 2)}, {a}, {b})"]
    if isinstance(lo, int) and isinstance(hi, int) and int(hi) - int(lo) >= 2:
        opts += [f"fxr({n}, {int(lo)}, {int(hi)})", f"fw({n}, 1, {int(hi)})"]
    return choice(opts)


def _chaosValue(lo, hi, moveProb=35, seqProb=25):
    ''' Static, stepped or moving - weighted so nothing sits still for long '''
    r = randint(0, 99)
    if r < moveProb:
        return _chaosMove(lo, hi)
    if r < moveProb + seqProb:
        return _chaosSeq(lo, hi)
    return _chaosNum(lo, hi)


def _chaosFxPool(playerType="synth"):
    ''' The fx groups that make sense on this kind of player '''
    pool = {k: v for k, v in fxdict.items() if k not in _chaosFxNever}
    for name, spec in _chaosFxExtra.items():
        try:
            if name in FxList:
                pool[name] = spec
        except Exception:
            pass
    drop = []
    if playerType == "synth":
        drop = list(_chaosFxSampleOnly)
    elif playerType == "drum":
        drop = list(_chaosFxNoDrums) + list(_chaosFxSampleOnly)
    for k in drop:
        pool.pop(k, None)
    return pool


def _chaosFx(playerType="synth", nbr=None):
    ''' `name=value` fragments for a couple of fx groups '''
    pool = _chaosFxPool(playerType)
    if not pool:
        return []
    if nbr is None:
        # Sparse on purpose (after soundDesign's measurements): 1-3 groups on every
        # player stacked 10+ fx over a chaos(6) block and everything came out as the
        # same distorted mush. Mostly one group, sometimes two, sometimes dry.
        r = randint(0, 99)
        nbr = 0 if r < 15 else 1 if r < 79 else 2
    out = []
    for name in sample(list(pool), min(nbr, len(pool))):
        args = list(pool[name].items())
        keep = args[:1]          # the group's main arg, always
        if len(args) > 1:        # then at most two of its companions
            keep += sample(args[1:], randint(0, min(2, len(args) - 1)))
        for arg, rng in keep:
            out.append(f"{arg}={_chaosValue(*_chaosNarrow(rng[0], rng[1]))}")
    return out


def _chaosNarrow(lo, hi, keep=0.75):
    ''' Drop the top quarter of a range: the extremes all sound alike '''
    if isinstance(lo, int) and isinstance(hi, int):
        return lo, max(lo + 1, lo + round((hi - lo) * keep)) if hi > lo else hi
    return lo, lo + (hi - lo) * keep


def _chaosBeatString():
    ''' A pulse string for PBeat - real syncopation, not straight quarters '''
    return "".join(choice(["x", "x", " ", "."]) for _ in range(choice([8, 16])))


def _chaosDur(playerType="synth"):
    ''' A duration pattern drawn from the whole rhythm toolkit '''
    n, k = randint(3, 7), choice([8, 16])
    opts = [
        f"PDur({n}, {k})",
        f"PBal({n}, {k}, style={randint(0, 7)})",
        f"PRy(16, {choice([2, 3, 4])}, {GENERATE_RDM(0, 0.2, 2)})",
        f"PSum({n}, {choice([4, 8])})",
        f'PBeat("{_chaosBeatString()}")',
        f"P{GENERATE_LIST(1, 4, 5)}/{choice([2, 4])}",
        f"var({GENERATE_LIST(1, 4, 4)}, {choice([8, 16])})/{choice([2, 4])}",
        f"SDur({choice([8, 16, 32])})",
        str(choice([1 / 4, 1 / 2, 3 / 4, 1, 2])),
    ]
    if playerType == "drum":
        opts.append(f"PDur({n}, {k}, {randint(0, 4)})")
    return choice(opts)


def _chaosSus():
    ''' sus is phrasing, never a flat constant '''
    return choice([
        GENERATE_FLOAT_LIST(0.2, 2, 4),
        f"PDur({randint(3, 5)}, 8)*{choice([1, 2])}",
        f"PSwing({GENERATE_RDM(0.1, 0.4, 2)})",
        _chaosMove(0.2, 2.0),
        str(GENERATE_RDM(0.2, 2, 2)),
    ])


def _chaosAmp():
    ''' Accent shapes rather than a single level '''
    return choice([
        f'Pacc("{choice(_chaosAccents)}")',
        f'Pacc("{choice(_chaosAccents)}", intensity={GENERATE_RDM(0.4, 1.0, 2)})',
        f"PBern({choice([8, 16])}, {GENERATE_RDM(0.4, 0.9, 2)})",
        str(GENERATE_AMPLIFY()),
        _chaosMove(0.3, 1.0),
        str(GENERATE_RDM(0.5, 1.0, 2)),
    ])


def _chaosDegree(playerType="synth"):
    ''' Degrees / drum chars from the generative pattern classes '''
    if playerType == "drum":
        kick = choice(sorted_sample["kick_sample"])
        return choice([
            f'"{GENERATE_CHAR()}"',
            f'"{gen_khsor(choice([1, 2, 4]))}"',
            f'PEuclid2({randint(3, 7)}, {choice([8, 16])}, ".", "{kick}")',
        ])
    n = choice([4, 8, 16])
    return choice([
        f"melody()[:{n}]",
        str(gen_arp()),
        f"PLife({GENERATE_RDM(0.2, 0.9, 2)}, 0, 7)",
        f"fxr({n}, 0, 7)",
        f"fw({n}, 1, 7)",
        "PChain2(chords)",
        f"PMarkov()[:{choice([4, 8])}]",
        f"P{GENERATE_LIST(0, 7, 5)}",
        f"var({GENERATE_LIST(0, 7, 4)}, {choice([4, 8, 16])})",
        f"PWalk({n})",
        f"P*{GENERATE_LIST(0, 7, 4)}",
        f"P*{GENERATE_TUPLE(0, 7, 3)}",
        f"P^({GENERATE_INTEGER(0, 7)}, {GENERATE_INTEGER(0, 7)}, {choice([0.25, 0.5])})",
    ])


def _chaosMethods(playerType="synth"):
    ''' Trailing player methods - voicing, groove, evolution '''
    out = ""
    if playerType != "loop" and randint(0, 100) < 55:
        out += f".unison({randint(2, 5)}, {GENERATE_RDM(0.05, 0.5, 2)})"
    if randint(0, 100) < 45:
        out += f".human({randint(10, 50)}, {randint(2, 12)}, {randint(0, 15)})"
    if randint(0, 100) < 40:
        out += f".{gen_player_param()}"
    if randint(0, 100) < 20:
        out += f".start({choice([8, 16, 32])})"
    return out


def _chaosSynthLine(withFx=True):
    ''' `xy >> synth(...)` - degree, rhythm, sustain, movement, fx '''
    base = generate_random_synth_player() or {}
    name = base.get("player") or generate_player_name()
    synth = base.get("synth") or choice(synthdefNames)
    degree = base.get("degree") if randint(0, 100) < 35 else None
    dur = base.get("dur") if randint(0, 100) < 30 else None
    parts = [degree or _chaosDegree("synth"),
             f"dur={dur or _chaosDur('synth')}",
             f"oct={choice([4, 4, 5, 5, 6])}",
             f"sus={_chaosSus()}",
             f"amp={_chaosAmp()}"]
    if withFx:
        synthArgs = list((GENERATE_SYNTH_ARGS(synth) or {}).items())
        if synthArgs and randint(0, 100) < 60:
            for arg, val in sample(synthArgs, min(2, len(synthArgs))):
                parts.append(f"{arg}={val}")
        parts += _chaosFx("synth")
    return name, f"{name} >> {synth}({', '.join(parts)}){_chaosMethods('synth')}"


def _chaosDrumLine(withFx=True):
    ''' `xy >> play(...)` - style patterns, euclid gates, groove accents '''
    base = choices([generate_drum_style_player(), generate_random_drum_player()],
                   [probAddStyleDrum, probAddRandomDrum])[0] or {}
    name = base.get("player") or generate_player_name()
    pat = base.get("degree")
    degree = f'"{pat}"' if pat and randint(0, 100) < 55 else _chaosDegree("drum")
    dur = base.get("dur") if randint(0, 100) < 35 else None
    parts = [degree,
             f"dur={dur or _chaosDur('drum')}",
             f"sample={GENERATE_INTEGER(0, 99)}",
             f"amp={_chaosAmp()}"]
    if randint(0, 100) < 30:
        parts.append(f"rate={_chaosValue(-1, 4)}")
    if withFx:
        parts += _chaosFx("drum")
    return name, f"{name} >> play({', '.join(parts)}){_chaosMethods('drum')}"


def _chaosLoopLine(withFx=True):
    ''' `xy >> loop(...)` - sample loops with position and break movement '''
    base = generate_random_loop_player() or {}
    name = base.get("player") or generate_player_name()
    loopName = base.get("degree") or choice(loopNames)
    dur = base.get("dur") or choice([4, 8, 16])
    parts = [f'"{loopName}"',
             f"dur={dur}",
             f"sample={GENERATE_INTEGER(0, 99)}",
             f"amp={GENERATE_RDM(0.6, 1.6, 2)}"]
    if randint(0, 100) < 40:
        parts.append(f"position={_chaosValue(0.0, 1.0)}")
    if withFx:
        parts += _chaosFx("loop")
    return name, f"{name} >> loop({', '.join(parts)}){_chaosMethods('loop')}"


def _chaosModLine(name, playerType="synth"):
    ''' A follow-up line acting on a player the block already started '''
    opts = []
    try:
        filType, filFreq = gen_filter()
        if filFreq != "0":
            opts.append(f"{name}.{filType}={filFreq}")
    except Exception:
        pass
    try:
        opts.append(f"{name}.{gen_player_param()}")
    except Exception:
        pass
    try:
        attr = gen_player_attributes(playerType)
        if attr:
            opts.append(f"{name}.{attr[0]}={attr[1]}")
    except Exception:
        pass
    fx = _chaosFx(playerType, 1)
    if fx:
        opts.append(f"{name}.{fx[0]}")
    opts.append(f"{name}.amplify=PFDur(({randint(3, 5)}, 8), ({randint(3, 7)}, 16))")
    opts.append(f'{name}.every({choice([4, 8, 16])}, "{choice(["stutter", "shuffle", "reverse", "jump", "offbeat"])}")')
    opts.append(f"{name}.sus={_chaosSus()}")
    if playerType != "drum":
        opts.append(f"{name}.degree={_chaosDegree('synth')}")
    return choice(opts)


def _chaosEventLine():
    ''' A master-level move - the add_event() family rendered as text '''
    dropT = randint(dropTimeMin, dropTimeMax)
    lo, hi = freqs["lpf"]
    return choice([
        f"drop({dropT}, {max(1, dropTimeMax - dropT)}, {dropLoop})",
        f"drop_bpm({choice([16, 32, 64])}, {randint(2, 5)}, {choice([2, 4, 8])})",
        f"Master().lpf={GENERATE_FREQLIST(lo, hi, 4)}",
        f"Master().hpf={GENERATE_FREQLIST(lo, int(hi / 3), 4)}",
        f"linbpm({randint(changeBpmMin, changeBpmMax)}, {randint(32, 128)})",
        f'Root.default = "{choice(_chaosNotes)}"',
        f"Root.default += {choice([-2, -1, 1, 2])}",
        "darker()",
        "lighter()",
        f"soloRnd({choice([8, 16])})",
    ])


def _chaosHeader():
    ''' bpm / scale / root, so the block lands somewhere on purpose '''
    scales = [s for s in Scale.names() if s != "freq"]
    return [f"Clock.bpm = {randint(changeBpmMin, changeBpmMax)}",
            f'Scale.default = "{choice(scales)}"',
            f'Root.default = "{choice(_chaosNotes)}"']


def chaos(chaosInt=1, plyrType=None, fx=1, mod=1, evt=0, header=0):
    ''' Generate a block of random live coding code and send it to the editor.
        `chaosInt` : how many players to generate
        `plyrType` : "synth", "drum" or "loop" - None picks per player
        `fx`       : weave synth args and fx into the player lines
        `mod`      : how many follow-up lines acting on those players
        `evt`      : how many master events (drop, filter sweep, root shift)
        `header`   : prepend bpm / scale / root
        e.g. `chaos(4)`
             `chaos(3, "drum")`
             `chaos(6, header=1, evt=2, mod=3)` '''
    lines = []
    try:
        if header:
            lines += _chaosHeader()
        builders = {"synth": _chaosSynthLine,
                    "drum": _chaosDrumLine,
                    "loop": _chaosLoopLine}
        made = []
        for _ in range(int(chaosInt)):
            pType = plyrType or choices(["synth", "drum", "loop"],
                                        [probAddSynth, probAddDrum, probAddLoop])[0]
            try:
                name, line = builders.get(pType, _chaosSynthLine)(bool(fx))
            except Exception as err:
                print(f"chaos {pType} problem : {err}")
                continue
            if line and name not in [m[0] for m in made]:
                made.append((name, pType))
                lines.append(line)
        if mod and made:
            for name, pType in sample(made, min(len(made), max(1, int(mod)))):
                lines.append(_chaosModLine(name, pType))
        for _ in range(int(evt)):
            lines.append(_chaosEventLine())
    except Exception as err:
        print("chaos problem : ", err)
    if not lines:
        print("chaos generated nothing - is the crash generator loaded?")
        return
    sendAttack("\n".join(lines))



def PMorse(text, point=1/4, tiret=3/4):
    """ Convert a string to the value of point & tiret """
    MORSE_DICT = {'A': '.-', 'B': '-...',
                    'C': '-.-.', 'D': '-..', 'E': '.',
                    'F': '..-.', 'G': '--.', 'H': '....',
                    'I': '..', 'J': '.---', 'K': '-.-',
                    'L': '.-..', 'M': '--', 'N': '-.',
                    'O': '---', 'P': '.--.', 'Q': '--.-',
                    'R': '.-.', 'S': '...', 'T': '-',
                    'U': '..-', 'V': '...-', 'W': '.--',
                    'X': '-..-', 'Y': '-.--', 'Z': '--..',
                    '1': '.----', '2': '..---', '3': '...--',
                    '4': '....-', '5': '.....', '6': '-....',
                    '7': '--...', '8': '---..', '9': '----.',
                    '0': '-----', ', ': '--..--', '.': '.-.-.-',
                    '?': '..--..', '/': '-..-.', '-': '-....-',
                    '(': '-.--.', ')': '-.--.-'}
    morse = []
    for l in text.split(" "):
        for w in l:
            for i in MORSE_DICT[w.upper()]:
                if i == ".":
                    morse.append(point)
                elif i == "-":
                    morse.append(tiret)
            morse.append(rest(5*point))
    morse[-1] += rest(2*point)
    return morse

def unsolo():
    ''' Unsolo all solo players'''
    # Reset directly: looping over Clock.playing left the solo stuck (and every
    # new player muted) whenever nothing was playing at that moment.
    Clock.solo.reset()

_soloRnd_token = [0]

def soloRnd(time=8, soloPlayer=None):
    ''' Solo a random audible player at the next multiple of `time` beats,
        for `time` beats, then unsolo.
        e.g. `soloRnd()`, `soloRnd(16)`, `soloRnd(4, b1)` '''
    if not soloPlayer:
        # Paused players (and ones scheduled to stop) stay in Clock.playing:
        # soloing one of them gave `time` beats of silence.
        audible = [p for p in Clock.playing if p.isplaying and not p.stopping]
        if not audible:
            print("soloRnd: no player is playing")
            return
        soloPlayer = choice(audible)
    _soloRnd_token[0] += 1
    start = Clock.mod(time)
    Clock.schedule(soloPlayer.solo, start)
    Clock.schedule(_soloRnd_end, start + time, args=(_soloRnd_token[0],))
    return soloPlayer

def _soloRnd_end(token):
    # Only end our own solo: a newer soloRnd() must not be cut short
    # by the unsolo of an earlier call.
    if _soloRnd_token[0] == token:
        unsolo()

# ── Master FX on/off from the crashpanel: click = bypass/restore, shift-click = remove ──
_one_fx_off = {}   # One's effect name -> the node we paused (stale once fx_stop/fx_hall replace it)

def _one_fx_module():
    import sys
    return sys.modules.get("FoxDot.lib.Crashserver.oneFX")

def _scd_synths(args_to_remove):
    ''' Every registered SynthDef as {name, args [(arg, default)], tag}, read from its .scd (autocomplete and
        sanityCheck). Args end at the closing |, whatever comes after (comments), and may span lines. '''
    out = []
    ns = globals()
    for syn in sorted(f for f in SynthDefs if f):
        path = os.path.join(FOXDOT_ROOT, "osc", "scsyndef", syn + ".scd")
        try:
            with open(str(path), "r") as f:
                txt = " ".join(line.strip() for line in f if line.strip())
        except OSError:
            continue
        synthname = re.findall(r"SynthDef(?:\.new)?\(\\(\w+)", txt)
        synthargs = re.findall(r"\{\s*\|(.*?)\|", txt, re.S)
        if not synthname or not synthargs:
            continue
        name = synthname[0]
        if name.startswith(("one_fx_", "one_ins_")) or name == "one_clock":
            continue  # One's effects, inserts (fx_insert) and clock: they process or time sound, they are not played
        if name not in ns and name.lower() in ns:
            name = name.lower()  # timeStretch is played as timestretch
        category_match = re.search(r"category:\s*\\(\w+)", txt)
        tag = category_match.group(1) if category_match else ""
        if not tag and re.match(r"(berlin|kit|riot)_", name):
            tag = "One drums"
        elif not tag and name.startswith("one_"):
            tag = "One synths"
        elif not tag and name == "timestretch":
            tag = "sample"
        args = []
        for a in re.split(r"\s*,\s*", synthargs[0].strip()):
            k, _, v = a.partition("=")
            k = k.strip()
            if k and k not in args_to_remove:
                args.append((k, v.strip()))
        out.append({"name": name, "args": args, "tag": tag})
    # One's kit voices as synths of their own: iron_floor_kick, riot_punk_snare... (with the kit's settings)
    one = _one_fx_module()
    if one is not None:
        known = set(s["name"] for s in out)
        for kit, (voices, _w) in one.KITS.items():
            for _v, s, a in voices:
                n = "{}_{}".format(kit, s.split("_", 1)[1])
                if n not in known:
                    known.add(n)
                    out.append({"name": n, "args": [(k, str(v)) for k, v in a.items() if k not in args_to_remove], "tag": "One drums"})
    return out

def masterFx(name, remove=False):
    ''' Bypass / restore a master effect, keeping its settings (remove=True deletes it).
        Server.addFx ones by name ("lpf"), One's fx_hall/fx_echo... as "one:hall".
        This is what clicking an effect in the crashpanel does (shift-click removes). '''
    if not name.startswith("one:"):
        return Server.removeFx(name) if remove else Server.bypassFx(name)
    n, one = name[4:], _one_fx_module()
    if one is None or n not in one._fx:
        return
    node = one._fx[n][0]
    if remove:
        _one_fx_off.pop(n, None)
        one.fx_stop(n)
        return
    bypass = _one_fx_off.get(n) != node
    from FoxDot.lib.OSC3 import OSCMessage
    msg = OSCMessage("/n_run")
    msg.append([node, 0 if bypass else 1])
    Server.client.send(msg)
    one._running(n, not bypass)   # One's synths then play dry instead of into a paused effect
    if bypass:
        _one_fx_off[n] = node
    else:
        _one_fx_off.pop(n, None)


def _one_fx_resume_hook():
    ''' fx_hall() / fx_echo()... on an effect bypassed from the crashpanel turns it back on
        (One updates a running effect in place, so otherwise it would stay paused) '''
    one = _one_fx_module()
    start = getattr(one, "_fx_start", None) if one is not None else None
    if start is None or getattr(start, "_resumes_bypass", False):
        return
    original = one._fx_start

    def _fx_start(name, *args, **kwargs):
        if name in _one_fx_off and name in one._fx and one._fx[name][0] == _one_fx_off[name]:
            masterFx("one:" + name)
        return original(name, *args, **kwargs)

    _fx_start._resumes_bypass = True
    one._fx_start = _fx_start

_one_fx_resume_hook()


# ── Gates: several things can mute a player at once (Energy, solar, drop) ─────
# Each sets a named gate; amplify becomes their product, so they combine instead of
# overwriting each other (a var * a var is a time-varying product in FoxDot).
_gates = {}   # player -> {gate name: number or var}

def _gate_product(player):
    v = 1
    for g in _gates.get(player, {}).values():
        v = g * v
    return v

def _apply_gates(player):
    player.amplify = _gate_product(player)

def _set_gate(player, name, value, at=None):
    ''' value None removes the gate. Applied at beat `at` (next bar by default), or now if at == "now" '''
    g = _gates.setdefault(player, {})
    if value is None:
        g.pop(name, None)
    else:
        g[name] = value
    if not g:
        _gates.pop(player, None)
    if at == "now":
        _apply_gates(player)
    else:
        Clock.schedule(_apply_gates, Clock.next_bar() if at is None else at, args=(player,))

def _restore_amplify(player):
    ''' amplify back to whatever the gates say (1 if none) - used by drop() '''
    _apply_gates(player)


# ── Energy: arrangement by one number per section + one threshold per player ──
# (after soundDesign's score.ts) A section has an energy 0..1; a player plays
# only where energy >= its `enter`. Kick enters at 0, lead at 0.7 -> two scalars
# instead of a mute matrix. The gate is a var on `amplify`, so it switches on bar
# lines and the Clock runs the arrangement itself.

_ENERGY_SHAPES = {
    "flat":         lambda i, n, f: 1,
    "build":        lambda i, n, f: f,
    "arch":         lambda i, n, f: 1 - abs(f * 2 - 1),
    "verse-chorus": lambda i, n, f: 0.35 if i % 2 == 0 else 1,
    "drop":         lambda i, n, f: 0.15 if (n > 2 and i == n // 2) else f * 0.5 + 0.5,
    "strip":        lambda i, n, f: 1 - f,
}


class _Energy:
    ''' Section energy for the whole set. Players opt in with `p1.enter(0.7)`.
        e.g. `Energy.shape("build", sections=4, bars=8)`  4 sections of 8 bars, looping
             `Energy.shape("drop", 5, 8)`                   breakdown in the middle
             `Energy.set(0.6)`                             manual macro, overrides the shape
             `Energy.off()`                                every gated player plays
        Shapes: flat, build, arch, verse-chorus, drop, strip '''

    def __init__(self):
        self.name, self.sections, self.bars = "flat", 1, 8
        self.manual = None
        self.players = {}

    def levels(self):
        ''' Energy per section, normalised so the busiest section is 1 '''
        n = max(1, int(self.sections))
        f = lambda i: 1 if n <= 1 else i / (n - 1)
        raw = [_ENERGY_SHAPES[self.name](i, n, f(i)) for i in range(n)]
        top = max(raw) or 1
        return [round(v / top, 3) for v in raw]

    def shape(self, name="build", sections=4, bars=8):
        ''' Energy curve over `sections` sections of `bars` bars, looping, from the next bar.
            Shapes: flat, build, arch, verse-chorus, drop, strip '''
        if name not in _ENERGY_SHAPES:
            print(f"Energy: unknown shape '{name}'. Shapes: {', '.join(_ENERGY_SHAPES)}")
            return self
        self.name, self.sections, self.bars, self.manual = name, int(sections), int(bars), None
        self._apply()
        return self

    def set(self, value):
        ''' Manual energy 0..1 for everything, from the next bar '''
        self.manual = max(0.0, min(1.0, float(value)))
        self._apply()
        return self

    def off(self):
        ''' Back to flat: every gated player plays '''
        return self.shape("flat", 1, self.bars)

    def gate(self, player, threshold):
        if threshold is None or threshold <= 0:
            self.players.pop(player, None)
            _set_gate(player, "energy", None)
        else:
            self.players[player] = float(threshold)
            self._apply([player])

    def _apply(self, players=None):
        start = Clock.next_bar()
        section_beats = self.bars * Clock.bar_length()
        levels = self.levels()
        for p in (players or list(self.players)):
            thr = self.players.get(p)
            if thr is None:
                continue
            if self.manual is not None:
                value = 1 if self.manual >= thr else 0
            elif len(levels) == 1:
                value = 1 if levels[0] >= thr else 0
            else:
                value = var([1 if e >= thr else 0 for e in levels], section_beats, start=start)
            _set_gate(p, "energy", value, start)

    def __repr__(self):
        if self.manual is not None:
            return f"Energy manual {self.manual}  players: {self._who()}"
        return f"Energy {self.name} x{self.sections} sections of {self.bars} bars {self.levels()}  players: {self._who()}"

    def _who(self):
        return ", ".join(f"{p.name}>={t}" for p, t in self.players.items()) or "none"


Energy = _Energy()


@player_method
def enter(self, threshold=0.5):
    ''' Play only when the section Energy is >= threshold (0 = always).
        Combines with solar() and drop() (gates multiply); a hand-set amplify is replaced.
        e.g. `d1.enter(0)`, `p1.enter(0.7)`, `p1.enter()` -> 0.5 '''
    Energy.gate(self, threshold)
    return self


# ── solar: the breath - every `on` beats, `off` beats of (almost) silence ─────
# solar(14, 2): play 14 beats, pause 2, on a 16-beat grid so the gap always lands
# just before the downbeat. By default ONE random player keeps going through the
# pause (a lone hat or bassline across the hole); solo=0 for total silence.

def _solar_players(spec):
    ''' "d1 b1" / ["d1", b1] / b1 -> list of Player objects '''
    if spec is None:
        return []
    if isinstance(spec, str):
        spec = spec.replace(",", " ").split()
    if not isinstance(spec, (list, tuple)):
        spec = [spec]
    out = []
    for x in spec:
        x = globals().get(x) if isinstance(x, str) else x
        if x is not None:
            out.append(x)
    return out


def _solar_value(x, i):
    ''' A solar parameter for cycle i: a var's current value, a list/pattern's
        i-th item (cycles through it), or the number itself '''
    if hasattr(x, "now"):
        return x.now()
    if isinstance(x, (list, tuple, Pattern)):
        return x[i % len(x)] if len(x) else 0
    if hasattr(x, "__getitem__") and not isinstance(x, str):   # generator patterns: PRand, PWhite...
        return x[i]
    return x

_solar_own = {}   # player -> its own conductor (p1.solar())


@player_method
def solar(self, on=14, off=2, depth=0):
    ''' This player alone breathes: `on` beats on, `off` beats at `depth`
        (0 silent, 0.3 ducked) on a grid of on+off beats. `p1.solar(0)` stops.
        Every parameter can be a var, a list (one item per cycle) or a pattern.
        e.g. `p1 >> pluck([0, 2, 4]).solar(6, 2)`, `p1.solar(var([14, 6], 32), 2)` '''
    conductor = _solar_own.setdefault(self, _Solar(gate="solar_own"))
    conductor(on, off, solo=0, who=[self], depth=depth)
    return self


class _Solar:
    ''' solar(on=14, off=2, solo=1, keep=None, who=None, mode="all", depth=0)
        Every on+off beats, the last `off` beats go (almost) silent.
        solo  : how many random players keep playing through the pause (0 = total silence)
        keep  : players that always play through it, e.g. keep="d1" (counts toward solo)
        who   : only these players breathe, e.g. who="p1 b1" (default: everything playing)
        mode  : "all" = everyone in the gap, "rnd" = a random subset each cycle
        depth : level in the gap, 0 silent .. 0.3 ducked
        on/off/solo/depth can be a var (read each cycle), a list (one item per cycle)
        or a pattern: solar(var([14, 6], 32), 2), solar([14, 30], 2), solar(14, PRand([1, 2, 4]))
        e.g. `solar()`, `solar(30, 2, solo=0)`, `solar(14, 2, keep="d1")`,
             `solar(6, 2, mode="rnd")`, `solar(14, 2, depth=0.25)`, `solar(0)` stops '''

    def __init__(self, gate="solar"):
        self.gate, self.cfg, self.token, self.last, self.cycle = gate, None, 0, ([], []), 0
        self.owned = set()   # players this conductor has gated: the only ones it may un-gate

    def __call__(self, on=14, off=2, solo=1, keep=None, who=None, mode="all", depth=0):
        if isinstance(on, (int, float)) and isinstance(off, (int, float)) and (not on or not off):
            return self.stop()
        self.token += 1
        self.cycle = 0
        self.cfg = dict(on=on, off=off, solo=solo, keep=_solar_players(keep),
                        who=_solar_players(who), mode=mode, depth=depth)
        first = max(0.25, _solar_value(on, 0) + _solar_value(off, 0))
        Clock.schedule(_Solar._tick, Clock.mod(first), args=(self, self.token))
        return self

    def stop(self):
        ''' Stop the breathing: every player back to full level (same as solar(0)) '''
        self.token += 1
        self.cfg = None
        for p in list(self.owned):
            _set_gate(p, self.gate, None)
        self.owned.clear()
        return self

    def _tick(self, token):
        if token != self.token or self.cfg is None:
            return
        c = self.cfg
        now = Clock.now()
        i, self.cycle = self.cycle, self.cycle + 1
        on, off = float(_solar_value(c["on"], i)), float(_solar_value(c["off"], i))
        solo = max(0, int(_solar_value(c["solo"], i)))
        depth = float(_solar_value(c["depth"], i))
        if on <= 0 or off <= 0:     # a var can switch the breathing off for a while
            for p in list(self.owned):
                _set_gate(p, self.gate, None, "now")
            self.owned.clear()
            self.last = ([], [])
            Clock.schedule(_Solar._tick, now + ((max(on, 0) + max(off, 0)) or 4), args=(self, token))
            return
        playing = [p for p in Clock.playing if p.isplaying and not p.stopping]
        pool = [p for p in (c["who"] or playing) if p in playing]
        # survivors: the kept ones first, then random picks up to `solo`
        survivors = [p for p in c["keep"] if p in pool]
        rest = [p for p in pool if p not in survivors]
        extra = max(0, solo - len(survivors))
        survivors += sample(rest, min(extra, len(rest)))
        candidates = [p for p in pool if p not in survivors]
        if c["mode"] == "rnd" and candidates:
            breathe = sample(candidates, randint(1, len(candidates)))
        else:
            breathe = candidates
        gap = var([1, depth], [on, off], start=now)
        for p in set(pool) | self.owned:
            _set_gate(p, self.gate, gap if p in breathe else None, "now")
        self.owned = set(breathe)
        self.last = (breathe, survivors)
        self.now_cfg = (on, off, solo, depth)
        Clock.schedule(_Solar._tick, now + on + off, args=(self, token))

    def __repr__(self):
        if self.cfg is None:
            return "solar: off"
        c = self.cfg
        names = lambda ps: ", ".join(p.name for p in ps) or "-"
        on, off, solo, depth = getattr(self, "now_cfg", (c["on"], c["off"], c["solo"], c["depth"]))
        return (f"solar {on:g}/{off:g} mode={c['mode']} solo={solo} depth={depth:g}"
                f"  | last cycle: pause={names(self.last[0])}  through it={names(self.last[1])}")


solar = _Solar()   # after the player method: the global name is the conductor, p1.solar() stays a method


@player_method
def gtr(self, strings=1):
    ''' set player to match guitar string'''
    self.root = Pattern(strings).submap(
        {0: -10, 1: -8, 2: -3, 3: 2, 4: 7, 5: 11, 6: 16})
    self.scale = Scale.chromatic
    return self

@player_method
def chroma(self):
    ''' Set player to chromatic scale '''
    self.scale = Scale.chromatic

@player_method
def porta(self, portDelay=0.5):
    if portDelay != 0:
        actualDegree = self.attr["degree"][self.event_n]
        nextDegree = self.attr["degree"][self.event_n+1]
        self.slide = (nextDegree - actualDegree)/12
        self.slidedelay = portDelay
    else:
        self.slide = 0

@player_method
def morph(self, other, prob=50):
    ''' morph randomly some attrinute between 2 players, prob = amount of probability (100: full target player)'''
    for k in self.attr.keys():
        try:
            if k in other.attr.keys():
                try:  # pattern comparaison is buggy, need this hack
                    if other[k] != P[0]:
                        test = True
                    else:
                        test = False
                except:
                    test = True
                if test:
                    sattr = self.__getitem__(k)
                    oattr = other.__getitem__(k)
                    item = [p if randint(0, 100) > prob else oattr[i]
                            for i, p in enumerate(sattr)]
                    setattr(self, k, item)
        except Exception as e:
            print(e)
    return self

@player_method
def trim(self, length):
    '''Trim to length evey pattern of player'''
    if length != 0:
        if length >= 1:
            for attr in self.attr:
                try:
                    self.attr[attr] = self.attr[attr].trim(length)
                except AttributeError:
                    pass
        else:
            for attr in self.attr:
                try:
                    self.attr[attr] = self.attr[attr].trim(1)
                except AttributeError:
                    pass
            self.attr["dur"] = self.attr["dur"] * length
        return self

@player_method
def end(self, duration=2, length=8):
    ''' amplify at the end of length, for duration'''
    self.amplify=var([0,1], [length-duration, duration])

@player_method
def begin(self, duration=2, length=8):
    ''' amplify at the beginin of length, for duration'''
    self.amplify=var([1,0], [duration, length-duration])

def genArp(nbrseq=4, lengthseq=8):
    ''' Generate arpeggiato based on markov Chords progression '''
    seq = PMarkov()[:nbrseq]
    arp = PRand(P[0:18] | P[20:24] | P[30] | P[40:45] | P[50:55])[:nbrseq]
    genseq = [PArp(seq[i], arp[i]) for i in range(nbrseq)]
    return Pvar(genseq, lengthseq)

valueDict = {}
def masterAll(args=0, value=1, *argsall):
    ''' set temporary a master FX, reset with 0 '''
    global valueDict
    if args == "reset" or args == 0:
        for k, v in valueDict.items():
            for l, w in v.items():
                try:
                    k.__setattr__(l, w)
                except:
                    pass
        valueDict = {}
    elif isinstance(args, str):
        for p in Clock.playing:
            if p in valueDict:
                if args in valueDict[p]:
                    pass
                else:
                    try:
                        valueDict[p][args] = p.__getitem__(args)
                    except:
                        valueDict[p][args] = 0
            else:
                valueDict[p] = {}
                try:
                    valueDict[p][args] = p.__getitem__(args)
                except:
                    valueDict[p][args] = 0
            p.__setattr__(args, value)
    else:
        pass

# TODO fix and add a reset to masterPlayer
def masterPlayer(method_name, *args, **kwargs):
    """ Applique une méthode spécifique à tous les joueurs actifs ou réinitialise les attributs spécifiques """
    for player in Clock.playing:
        method = getattr(player, method_name, None)
        if callable(method):
            method(*args, **kwargs)

# CrashPanel
try:
    class PlatduJour():
        def __init__(self):
            self.choicePlat = [self.pat_du_jour, self.synth_du_jour, self.loop_du_jour, self.nombre_du_jour,
                                self.fx_du_jour, self.para_du_jour, self.pattern_du_jour, self.gen_dict_words,
                                self.scale_du_jour, self.fonction_du_jour]

        def pat_du_jour(self):
            return ("Pattern", [name for name, obj in vars(Sequences).items() if (type(obj) == FunctionType and name.startswith("P"))])

        def synth_du_jour(self):
            return ("Synth", [i for i in SynthDefs])

        def loop_du_jour(self):
            return ("Loop", loopNames)

        def nombre_du_jour(self):
            return ("Nombre", [GENERATE_AMPLIFY(), GENERATE_LIST(), GENERATE_FLOAT_LIST(), GENERATE_TUPLE(),
                                GENERATE_NUMBER(), GENERATE_RDM(), GENERATE_VARLIST(), GENERATE_FREQLIST()])

        def fx_du_jour(self):
            randfx = GENERATE_FX()
            txt = []
            for k, v in randfx.items():
                txt.append(f"{k}={v}")
            return ("FX", [txt])

        def para_du_jour(self):
            para = GENERATE_PARA()
            return ("Parametre", [f"{para}"])

        def pattern_du_jour(self):
            pat = GENERATE_PATTERN()
            return ("Pattern", [f"{pat}"])

        def gen_dict_words(self):
            try:
                aa33listimpp = '''
                                    datetime sys pprint os time
                                    codecs random glob warnings
                                    token pipes re'''.split()
                pass
                vg33modules = map(__import__, aa33listimpp)
                sg33doctext = " ".join(
                    [vxx.__doc__ for vxx in vg33modules])
                pass
                # regex to find words of 4chars or more
                rgx33word4min = r'[a-zA-Z0-9]{4,}'
                aa33listword = [str(vxx).lower()
                                for vxx in re.findall(rgx33word4min, sg33doctext)]
                aa33listword = set(aa33listword)
                aa33listword = sorted(aa33listword)
                pass
                return ("Mot", aa33listword)
            except:
                return ("Mot", ["composite", "occidental", "demembrer", "chimique", "fissure", "serpent", "perturbation",
                                "berserker", "plaid", "donut", "jaillissement", "citron vert", "rouille", "barbouillage", "hiver",
                                "assurance", "nerveux", "aversion", "mixeur", "innocent", "canard", "objet", "rage", "anonyme", "perturber", "meurtre", "sagesse",
                                "encore", "secteur", "horrible", "puissant"])

        def scale_du_jour(self):
            return ("Scale", Scale.names())

        def fonction_du_jour(self):
            fct = ["PMorse(text, point=1/4, tiret=3/4)", ".gtr(string=1)", "random_bpm_var()", ".unison(unison=2, detune=0.125, analog=0)",
                    ".human(velocity=20, humanize=5, swing=0)", ".fill(mute_player=0, on=1)", "brk(multi=1, code='')",
                    ".renv(nbr=1)", "PBin(number)", "PTime()", "PTimebin()", "lininf(start=0, finish=1, time=32)", "expinf(start=0, finish=1, time=32)",
                    "PDrum(style=None, pat='', listen=False, khsor='', duree=1/2, spl = 0, charPlayer='d')", "darker()", "lighter()", "PChords(chords)",
                    "PGauss(mean, deviation)", "PLog(mean, deviation)", "PTrir(low,high,mode)", "PCoin(low, high, proba)", "PChar(case=2, alpha=2)",
                    "PMarkov(init_value='')", "switch(other, key, bypass=1)", "clone(player)", "add(value)", "mul(value)", "drop(playTime=6, dropTime=2, nbloop=1)",
                    "drop_bpm(duree=32, nbr=0, end=4)", "melody()", "PArp(seq, index=0)", "SDur(target)"]
            return ("Fonction", fct)

        def choix(self):
            choix = choice(self.choicePlat)
            mot, chx = choix()
            return (mot, choice(chx))

    def chrono():
        crashpanel.timeInit = time()

    class CrashPanelWs():
        MAX_PATTERN_VALUES = 32
        MAX_FLATTEN_DEPTH = 5
        VISUAL_MODE_ATTRS = ('degree', 'dur', 'amp', 'oct', 'pan', 'rate', 'sample', 'sus')

        def __init__(self):
            self.bpmTime = 0.2  # time cycle send bpm
            self.beatTime = 0.1  # time cycle send beat
            self.plyTime = 1.0  # time cycle send player
            # self.pdjTime = 60  # time cycle send PlatduJour
            self.chronoTime = 1.0  # time cycle send chrono
            self.params = {} # params dict to send to websocket

            self.playerCounter = {}

            # self.pdj = PlatduJour()
            self.timeInit = time()

            self.threadScale = Thread(target=self.sendScale, daemon=True)
            self.threadRoot = Thread(target=self.sendRoot, daemon=True)
            self.threadBeat = Thread(target=self.sendBeat, daemon=True)
            self.threadPlayer = Thread(target=self.sendPlayer, daemon=True)
            self.threadMasterFx = Thread(target=self.sendMasterFx, daemon=True)
            self.threadParams = Thread(target=self.sendParams, daemon=True)
            # self.threadPdj = Thread(target=self.sendPdj, daemon=True)
            self.threadChrono = Thread(target=self.sendChrono, daemon=True)
            # self.threadVideoIndex = Thread(target=self.sendVideoIndex, daemon=True)

        def sendScale(self):
            ''' send Scale to OSC server '''
            while self.isrunning:
                try:
                    msg = json.dumps({"type": "scale", "scale": str(Scale.default.name)})
                    wsServer.send(msg)
                except Exception:
                    pass
                sleep(self.bpmTime*10)

        def sendRoot(self):
            ''' send Root to OSC server '''
            while self.isrunning:
                try:
                    msg = json.dumps({"type": "root", "root": str(Root.default)})
                    wsServer.send(msg)
                except Exception:
                    pass
                sleep(self.bpmTime*10)

        def sendBeat(self):
            ''' send Clock.beat to OSC server '''
            while self.isrunning:
                try:
                    playerSteps = {}
                    playerNext = {}   # visual mode: the step each player plays next and the beat it falls on
                    try:
                        for player in Clock.playing:
                            playerSteps[player.name] = getattr(player, 'event_n', 0)
                            try:
                                playerNext[player.name] = [int(player.event_n), float(player.event_index)]
                            except (AttributeError, TypeError, ValueError):
                                pass
                    except (AttributeError, RuntimeError):
                        pass
                    msg = json.dumps({"type": "beat", "beat": float(Clock.beat), "playerSteps": playerSteps,
                                      "playerNext": playerNext, "lat": float(Clock.get_latency())})
                    wsServer.send(msg)
                except Exception:
                    pass
                sleep(self.beatTime)

        def sendPlayer(self):
            ''' send active player to OSC server '''
            while self.isrunning:
                try:
                    self.addPlayerTurn()
                    playerListCount = []
                    soloPlayers = [p.name for p in Clock.solo.data]
                    for k,v in self.playerCounter.items():
                        duration = f'{divmod(v, 60)[0]:02d}:{divmod(v, 60)[1]:02d}'
                        player = k.name
                        if (k.synthdef in ["loop", "noloop", "stretch", "gsynth", "splaffer", "splitter"]):
                            name = k.filename
                        else:
                            name = k.synthdef
                        playerData = {
                            "player": player, "name": name,
                            "duration": duration, "solo": player in soloPlayers,
                            "step": getattr(k, 'event_n', 0),
                        }

                        # Enrich with pattern data for visual mode
                        current = {}
                        patterns = {}
                        generators = {}
                        for attr in self.VISUAL_MODE_ATTRS:
                            try:
                                # the raw pattern, not getattr(): that hands back a PlayerKey and adds
                                # `attr` to k.accessed_keys, after which every event of k updates it
                                raw = k.attr.get(attr, None)
                                if raw is None:
                                    continue
                                try:
                                    cur_val = k.event.get(attr, None)
                                    if cur_val is not None:
                                        current[attr] = self.flattenPattern(cur_val)
                                except (AttributeError, TypeError, KeyError):
                                    pass
                                gen_meta = self.getGeneratorMeta(raw)
                                if gen_meta:
                                    generators[attr] = gen_meta
                                else:
                                    flat = self.flattenPattern(raw)
                                    if isinstance(flat, list):
                                        patterns[attr] = flat[:self.MAX_PATTERN_VALUES]
                                    else:
                                        patterns[attr] = [flat]
                            except (AttributeError, TypeError, ValueError):
                                pass

                        playerData["current"] = current
                        playerData["patterns"] = patterns
                        playerData["generators"] = generators
                        try:
                            playerData["playstring"] = str(getattr(k, 'playstring', ''))
                        except (AttributeError, TypeError):
                            pass

                        playerListCount.append(json.dumps(playerData))
                    msg = json.dumps({"type": "players", "players": playerListCount})
                    wsServer.send(msg)
                except Exception:
                    pass
                sleep(self.plyTime)

        def getGeneratorMeta(self, pat):
            ''' Introspect generator patterns and return metadata dict or None '''
            type_name = type(pat).__name__
            generators = ('PWhite', 'PRand', 'PwRand', 'PWalk', 'linvar', 'var', 'Pvar')
            if type_name not in generators:
                return None
            meta = {"type": type_name}
            try:
                if hasattr(pat, 'start') and hasattr(pat, 'stop'):
                    meta["start"] = float(pat.start)
                    meta["stop"] = float(pat.stop)
                if hasattr(pat, 'data') and hasattr(pat.data, '__len__'):
                    meta["values"] = [float(v) for v in list(pat.data)[:self.MAX_PATTERN_VALUES]]
                if hasattr(pat, 'dur'):
                    meta["dur"] = [float(d) for d in list(pat.dur)[:self.MAX_PATTERN_VALUES]]
            except (TypeError, ValueError, AttributeError):
                pass
            return meta

        def flattenPattern(self, data, depth=0):
            ''' Recursively flatten PGroups/nested structures into JSON-serializable lists '''
            if depth > self.MAX_FLATTEN_DEPTH:
                return data
            if isinstance(data, (int, float, str)):
                return data
            try:
                # A generator (PRand + 2, PWalk, melody()...) is never read here: reading it computes and
                # caches values (and a stateful one, a walk, would move on): show its name only
                if hasattr(data, "getitem") and hasattr(data, "cache"):
                    return getattr(data, "name", type(data).__name__)
                # islice, not list(): a pattern can be long
                items = list(itertools.islice(iter(data), self.MAX_PATTERN_VALUES))
                return [self.flattenPattern(item, depth + 1) for item in items]
            except (TypeError, ValueError):
                try:
                    return float(data)
                except (TypeError, ValueError):
                    return str(data)

        def sendMasterFx(self):
            ''' send Master FX to OSC server '''
            while self.isrunning:
                try:
                    masterFx = dict(Server.listFx())
                    off = list(getattr(Server, "global_fx_bypassed", ()))
                    one = _one_fx_module()
                    if one is not None:   # One's fx_hall / fx_echo... run on the server too: show them
                        for n, entry in list(one._fx.items()):
                            masterFx["one:" + n] = entry[0]
                        off += ["one:" + n for n, node in _one_fx_off.items()
                                if n in one._fx and one._fx[n][0] == node]
                    msg = json.dumps({"type": "masterFx", "masterFx": masterFx, "masterFxOff": off})
                    wsServer.send(msg)
                except Exception:
                    pass
                sleep(self.bpmTime*8)

        def sendPdj(self):
            ''' send platdujour to OSC server '''
            while self.isrunning:
                try:
                    intitule, plat = self.pdj.choix()
                    msg = json.dumps({"type": "pdj", "intitule": intitule, "plat": plat})
                    wsServer.send(msg)
                except Exception:
                    pass
                sleep(self.pdjTime)

        def sendParams(self):
            ''' send params to OSC server '''
            # the try is inside the loop: around it, the first error (a NaN value, wsServer not up yet,
            # setParam() changing the dict mid-dump) ended the thread and params stopped for the whole gig
            last_error = None
            while self.isrunning:
                try:
                    msg = json.dumps({"type": "params", "params": dict(self.params)},
                                     default=self.to_json_safe,
                                     allow_nan=False)
                    wsServer.send(msg)
                    last_error = None
                except Exception as e:
                    if str(e) != last_error:   # once, not every few beats
                        print("sendParams problem : ", e)
                        last_error = str(e)
                sleep(self.bpmTime*4)

        def to_json_safe(self, obj):
            # Pattern : on le transforme en liste de valeurs
            if isinstance(obj, Pattern):
                return [self.to_json_safe(v) for v in obj]
            # TimeVar : on prend sa valeur courante
            if isinstance(obj, TimeVar):
                return self.to_json_safe(obj.now())
            if isinstance(obj, (int, float, str, bool)) or obj is None:
                return obj
            return str(obj)

        def sendChrono(self):
            ''' send ChronoTime to OSC server '''
            while self.isrunning:
                try:
                    elapsedTime = time() - self.timeInit
                    msg = json.dumps({"type": "chrono", "chrono": elapsedTime})
                    wsServer.send(msg)
                except Exception:
                    pass
                sleep(self.chronoTime)

        def addPlayerTurn(self):
            ''' add one to player dictionnary turn '''
            try:
                playerList = Clock.playing
                for p in playerList:
                    if p in self.playerCounter.keys():
                        self.playerCounter[p] += 1
                    else:
                        self.playerCounter[p] = 1
                # Clean non playing player
                delplayer = [
                    k for k in self.playerCounter.keys() if k not in playerList]
                for d in delplayer:
                    self.playerCounter.pop(d, None)
            except Exception as err:
                print("addPlayerTurn problem : ", err)

        def sendOnce(self, txt, helpType=""):
            ''' send on txt msg to OSC '''
            msg = json.dumps({"type": "help", "helpType": helpType, "help": txt})
            wsServer.send(msg)

        def setParam(self, param, index="param1"):
            ''' add param to send to websocket '''
            self.params[index] = param

        def stop(self):
            self.isrunning = False

        def start(self):
            self.isrunning = True
            self.threadScale.start()
            self.threadRoot.start()
            self.threadBeat.start()
            self.threadPlayer.start()
            self.threadMasterFx.start()
            self.threadParams.start()
            # self.threadPdj.start()
            self.threadChrono.start()
            # self.threadVideoIndex.start()

except Exception as e:
    print(e)

## Websocket server for crashpanel & CableGl

class WebsocketServer():
    def __init__(self, ip="localhost", port=20000):
        self.ip = ip
        self.port = port
        # OSC Server
        self.oscServer = ThreadingOSCServer((self.ip, config["SC_CPU_PORT"]))
        self.oscServer.addDefaultHandlers()
        self.oscServer.addMsgHandler(
            "/CPU", self.receiveCpu)
        self.oscThread = Thread(target=self.oscServer.serve_forever)
        self.oscThread.daemon = True
        self.oscThread.start()
        # websocker server
        self.wsClients = set()
        self.websocket_started_event = threading.Event()
        self.websocket_thread = threading.Thread(target=self.start_websocket_server, daemon=True)
        self.websocket_thread.start()
        # Timeout so a bind failure in the server thread can't hang FoxDot boot
        if not self.websocket_started_event.wait(timeout=5):
            print(f"!! WebSocket server did not start on {self.ip}:{self.port} "
                  "(port already in use?) — continuing without it")
        # bpm send
        self.sendBpm_thread = threading.Thread(target=self.send_bpm_periodically, daemon=True)
        self.sendBpm_thread.start()
        self.sendServerState_thread = threading.Thread(target=self.sendServerState, daemon=True)
        self.sendServerState_thread.start()

    def receiveCpu(self, address, tags, contents, source):
        ''' reveive CPU usage from SC by OSC and send it to websocket '''
        cpu = round(float(contents[0]), 2)
        if cpu:
            self.send(json.dumps({"type": "cpu", "cpu": cpu}))

    async def sendWsServer(self, websocket):
        self.wsClients.add(websocket)
        try:
            async for message in websocket:
                await self._broadcast(message)
                data = json.loads(message)
                if data["type"] == "serverToggle":
                    if not serverActive:
                        print("Activate server")
                        activateServer()
                    else:
                        print("Deactivate server")
                        soff()
                elif data["type"] == "activateServer":
                    print("Activate server")
                    activateServer()
                elif data["type"] == "deactivateServer":
                    print("Deactivate server")
                    soff()
                elif data["type"] == "get_autocomplete":
                    await self.sendFoxdotAutocomplete()
                elif data["type"] == "sceneName":
                    print("! Wandering into the territory of " + data["sceneName"])
                    # already sent on to every client above (_broadcast(message)); a second copy here, with
                    # the key misspelt "scenName", blanked the name on the crashpanel right after it showed
                # elif data["type"] == "get_loops":
                #     await self.sendLoopList()
                # elif data["type"] == "get_fx":
                #     await self.sendFxDict()

        except websockets.ConnectionClosed:
            pass
        except Exception as e:
            print(f"WebSocket handler error: {e}")
        finally:
            # discard, not remove — _broadcast may have already pruned it
            self.wsClients.discard(websocket)

    async def mainWebsocket(self):
        ''' The websocket server '''
        # Publish this thread's loop so other threads can schedule broadcasts on it
        self.loop = asyncio.get_running_loop()
        async with websockets.serve(self.sendWsServer, self.ip, self.port):
            self.websocket_started_event.set()
            await asyncio.Future()  # run forever

    def start_websocket_server(self):
        ''' For using threading '''
        print(f"Start FoxDot WebSocket server at ws://{self.ip}:{self.port}")
        try:
            asyncio.run(self.mainWebsocket())
        except Exception as e:
            print(f"!! WebSocket server on {self.ip}:{self.port} stopped: {e}")
        finally:
            # Unblock __init__ even on failure so boot never hangs
            self.websocket_started_event.set()

    async def _broadcast(self, msg=""):
        ''' Fan a message out to every connected client, pruning dead ones.
            Runs on the server's own loop — never opens a new connection. '''
        clients = list(self.wsClients)
        if not clients:
            return
        results = await asyncio.gather(
            *[c.send(msg) for c in clients], return_exceptions=True
        )
        for c, r in zip(clients, results):
            if isinstance(r, Exception):
                self.wsClients.discard(c)

    def send(self, msg=""):
        ''' Sync broadcast, safe to call from any non-loop thread (OSC handler,
            bpm/serverState threads). Fire-and-forget: never blocks the caller. '''
        loop = getattr(self, "loop", None)
        if loop is None or loop.is_closed():
            return
        try:
            asyncio.run_coroutine_threadsafe(self._broadcast(msg), loop)
        except Exception as e:
            print(f"Error sending websocket message: {e}")

    async def sendWebsocket(self, msg=""):
        ''' Send a msg to all connected clients.

            Previously this dialled the server's OWN port for every message,
            so each CPU/bpm/attack event cost a full TCP+WS handshake. Under
            load (SC sends /CPU continuously) that saturated the accept queue
            and every new connection died with "timed out during opening
            handshake". Now we hand the message straight to the server loop. '''
        loop = getattr(self, "loop", None)
        if loop is None or loop.is_closed():
            return
        try:
            # Already running on the server loop (e.g. called from a handler)?
            # Await directly — scheduling onto our own loop and blocking on the
            # result would deadlock.
            if asyncio.get_running_loop() is loop:
                await self._broadcast(msg)
                return
        except RuntimeError:
            pass  # no running loop in this thread — fall through to threadsafe path
        try:
            fut = asyncio.run_coroutine_threadsafe(self._broadcast(msg), loop)
            fut.result(timeout=2)
        except Exception as e:
            print(f"Error sending websocket message: {e}")

    def send_bpm_periodically(self):
        ''' Send bpm to websocket server every second '''
        while True:
            try:
                bpm = int(Clock.get_bpm())
                if bpm <= 0:
                    bpm = 120
                self.send(json.dumps({"type": "bpm", "bpm": bpm}))
                sleep(60 / bpm)
            except Exception as e:
                print(f"send_bpm error: {e}")
                sleep(1)

    def collectFuncDocs(self, max_len=1500):
        ''' Signature + docstring of every documented public function/class in the
            FoxDot namespace, plus methods of VidCtrl/compo/crashpanel/Samples as
            "VidCtrl.jump". Feeds Alt+I in webTroop, so new functions document themselves. '''
        import inspect
        ns = globals()

        def entry(obj):
            doc = inspect.getdoc(obj)
            if not doc:
                return None
            try:
                sig = str(inspect.signature(obj))
            except (TypeError, ValueError):
                sig = "(...)"
            text = f"{sig}\r\n {doc}"
            return text if len(text) <= max_len else text[:max_len] + " …"

        docs = {}
        for name, obj in list(ns.items()):
            if name.startswith("_") or not (inspect.isfunction(obj) or inspect.isclass(obj)):
                continue
            try:
                e = entry(obj)
            except Exception:
                continue
            if e:
                docs[name] = e
        for owner in ("VidCtrl", "compo", "crashpanel", "Samples", "solar", "Energy"):
            obj = ns.get(owner)
            if obj is None:
                continue
            if owner not in docs and inspect.getdoc(type(obj)):
                # a callable object (solar(14, 2)): its call signature + the class doc
                try:
                    sig = str(inspect.signature(obj)) if callable(obj) else ""
                except (TypeError, ValueError):
                    sig = ""
                docs[owner] = f"{sig}\r\n {inspect.getdoc(type(obj))}"[:max_len]
            for m in dir(type(obj)):
                if m.startswith("_"):
                    continue
                if not callable(getattr(type(obj), m, None)):
                    continue
                meth = getattr(obj, m, None)  # bound: no 'self' in the signature
                try:
                    e = entry(meth)
                except Exception:
                    continue
                if e:
                    docs[f"{owner}.{m}"] = e
        return docs

    async def sendFoxdotAutocomplete(self):
        ''' Send FoxDot autocomplete data to websocket server '''
        fxList = await self.sendFxDict()
        synthList = await self.sendSynthList()
        attackList = await self.sendAttackList()
        funcDocs = self.collectFuncDocs()
        combined_message = json.dumps({"type": "autocomplete", "autocomplete": {"loopList": loops, "fxList": fxList, "synthList": synthList, "attackList": attackList, "funcDocs": funcDocs}})
        await self.sendWebsocket(combined_message)

    async def sendLoopList(self):
        ''' Send loop list to websocket server '''
        message = json.dumps({"type": "loopsList", "loops": loops})
        await self.sendWebsocket(message)

    async def sendAttackList(self):
        ''' Send attack list to websocket server '''
        attackList = [ k for k in storageAttack.attackDict.keys()]
        attackJsonList = []
        for attack in attackList:
            secs = storageAttack.attackDict[attack].get('sections', {})
            secList = [{"name": s, "beats": secs[s].get('beats')} for s in secs]
            attackJsonList.append({"text": f"\"{attack}\"", "displayText": attack, "category": storageAttack.attackDict[attack]['category'], "sections": secList})
        return attackJsonList

    async def sendFxDict(self):
        ''' Send fx list to websocket server '''
        fx_json_list = []
        for fx_name in FxList.keys():
            fxDefault = FxList[fx_name].defaults
            fxTag = FxList[fx_name].tag
            filtered_fx = {k: v for k,v in fxDefault.items() if not (k.endswith('_') or k.endswith('_d') or k.endswith('lfo') or k.endswith('lfomul') or k.endswith('lfoadd') or k.endswith('lfophase') or k == 'sus')}
            fx_text = ', '.join([f"{k}={v}" for k, v in filtered_fx.items()])
            fx_json_list.append({'text': fx_text, 'displayText': fx_name + '_', 'tag': fxTag})
        # The sends (tohall, toecho...) are FxList effects now (crashFX.py, tag "one sends"),
        # so they are listed above; dry only exists on One's own synths
        if _one_fx_module() is not None:
            fx_json_list.append({'text': "dry=1", 'displayText': 'dry_', 'tag': 'one sends'})
        fxDict = json.dumps({"type": "fxList", "fx": fx_json_list})
        return fx_json_list
        # await self.sendWebsocket(fxDict)

    async def sendSynthList(self):
        args_to_remove = ['amp', 'sus', 'gate', 'pan', 'freq', 'vib', 'fmod', 'mul', 'bus', 'atk', 'decay', 'rel', 'level', 'peak', 'blur', 'beat_dur', 'wide', 'buf', 'ratelfo', 'ratelfoadd', 'ratelfomul', 'room', 'beat_stretch', 'clip', 'looping' ]
        return [{'text': ', '.join(k + ('=' + v if v else '') for k, v in d['args']), 'displayText': d['name'], 'tag': d['tag']}
                for d in _scd_synths(args_to_remove)]

    def sendServerState(self):
        ''' Send server state to websocket server '''
        while True:
            try:
                self.send(json.dumps({"type": "serverState", "serverState": 1 if serverActive else 0}))
            except Exception:
                pass
            sleep(1.1)

try:
    wsServer = WebsocketServer(config["HOST_IP"], config["FOXDOT_WS_PORT"])
except Exception as e:
    wsServer = None
    print(f"!! WebsocketServer failed to start on port {config['FOXDOT_WS_PORT']}: {e}")
    print("!! attack()/autocomplete/crashpanel will not reach webTroop")

try:
    crashpanel = CrashPanelWs()
    crashpanel.start()
except Exception as e:
    print(f"CrashPanelWs init failed: {e}")

# French cut
try:
    if os.name != "nt":
        é = linvar([0, 1], [16, 0])
        é4 = linvar([0, 1], [4, 0])
        é8 = linvar([0, 1], [8, 0])
        é32 = linvar([0, 1], [32, 0])
        è = linvar([1, 0], [16, 0])
        è4 = linvar([1, 0], [4, 0])
        è8 = linvar([1, 0], [8, 0])
        è32 = linvar([1, 0], [32, 0])
        ê = linvar([0, 1], [16, 16])
        ê4 = linvar([0, 1], [4, 4])
        ê8 = linvar([0, 1], [8, 8])
        ê32 = linvar([0, 1], [32, 32])
        ù = PDur(var([4, PRand(8)], [6, 2]), 8)
        ù3 = PDur(var([3, PRand(8)], [6, 2]), 8)
        ù5 = PDur(var([5, PRand(8)], [6, 2]), 8)
        à = PRand(10)
        ç = PWhite(-1, 1)
        ç0 = PWhite(0, 1)
        # ô = PGauss(0, 1)

    # scene OF
    scene0 = 0
    scene1 = 0
    scene2 = 0
    scene3 = 0
    scene4 = 0
    scene5 = 0
    scene6 = 0
    scene7 = 0
    scene8 = 0
    scene9 = 0
    scene10 = 0
    scene11 = 0
    scene12 = 0
    scene13 = 0
    scene14 = 0
    scene99 = 0

    # define chords and circle of fifth
    circ5 = (P[0:12]*7) % 12
    circ5m = circ5.rotate(3)
    Maj = P(0, 4, 7)
    Min = P(0, 3, 7)
    Sus2 = P(0, 2, 7)
    Sus4 = P(0, 5, 7)
    Dim = P(0, 3, 6)
    Maj7 = P(0, 4, 7, 11)
    Aug = P(0, 4, 8)
    Six = P(0, 4, 7, 9)

except Exception as e:
    print(e)

class MidiDwarf:
    """Control the dawrf recording with:
    dwarf.record(dur, channel),
    dwarf.start(),
    dwarf.stop(dur, channel),
    dwarf.undo(),
    dwarf.clear(),
    dwarf.track(channel)
    """

    def __init__(self, ch=12):
        midiout = rtmidi.MidiOut()
        available_ports = midiout.get_ports()
        midiout.open_port(0)
        print(f"Dwarf connected to {available_ports[0]}")
        self.channel = ch
        self._midi = midiout
        self.length = 16
        self.channelTrack = 1
        self.recordStatus = ""

    def send_channel_message(self, status, data1=None, data2=None, ch=None):
        """Send a MIDI channel mode message."""
        msg = [(status & 0xF0) | ((ch if ch else self.channel) - 1 & 0xF)]
        if data1 is not None:
            msg.append(data1 & 0x7F)
            if data2 is not None:
                msg.append(data2 & 0x7F)
        self._midi.send_message(msg)

    def send_control_change(self, cc=0, value=0, ch=None):
        """Send a 'Control Change' message."""
        self.send_channel_message(CONTROL_CHANGE, cc, value, ch=ch)

    def send_record(self):
        print(f"{self.recordStatus} Recording: {
              str(self.length)} bars at channel {self.channelTrack}")
        self.send_control_change(1, 0)
        if (self.recordStatus == "Start"):
            self.recordStatus = "Stop"
        else:
            self.recordStatus = "Start"

    def record(self, length=16, track=None):
        self.length = length
        if track is not None:
            self.track(track)
        self.recordStatus = "Start"
        Clock.schedule(self.send_record, Clock.mod(self.length))
        Clock.schedule(self.send_record, Clock.mod(self.length) + self.length)

    def send_start(self):
        self.send_control_change(2, 0)

    def undo(self):
        self.send_control_change(4, 0)

    def start(self):
        Clock.schedule(self.send_start, Clock.mod(self.length))

    def stop(self, duration=0, track=None):
        if (duration != 0):
            Clock.schedule(self.send_start, Clock.mod(duration))
            print(f"Stop {self.channelTrack} channel")
        else:
            if track is not None:
                self.track(track)
                print(f"Stop {track} channel")
                self.send_start()

    def clear(self):
        self.send_control_change(3, 0)

    def track(self, channelTrack=1):
        self.channelTrack = channelTrack
        if (channelTrack > 1):
            channelTrack = 127
        self.send_control_change(5, channelTrack)

dwarf = MidiDwarf()

class voice_count():
    """ random count recursively every 8 bars.
            voicecount.start(lang="fr", voice=2, dur=8, amp=1.0, pitch=0.0)
            voicecount.help() to show all available voices """

    def __init__(self):
        self.loop = True

    def stop(self):
        if self.loop:
            self.loop = False
        else:
            self.loop = True

    def start(self, lang="fr", voice=2, dur=8, amp=1.0, pitch=0):
        self.lang = lang
        self.voice = voice
        self.dur = dur
        self.amp = amp
        self.pitch = pitch
        Voice(str(randint(0, 1000)), voice=self.voice,
              lang=self.lang, amp=self.amp, pitch=self.pitch)
        if self.loop:
            nextBar(Clock.future(self.dur, lambda: self.start(
                lang=self.lang, voice=self.voice, dur=self.dur, amp=self.amp, pitch=self.pitch)))

    def help(self):
        print(Voice().get_voices())

voicecount = voice_count()

try:
    if (config["freesoundApiKey"]):
        import os
        from .Custom.freesound import *

        class FreesoundDownloader:
            def __init__(self):
                self.client = FreesoundClient()
                self.client.set_token(config["freesoundApiKey"])
                self.sampleBank = '2'
                self.save_directory = None

            def help(self):
                print(''' Download samples from Freesound
                      - freesound.dl("atmo", "c") : download 'atmo' sounds in the "c" directory
                      - freesound.dl("drum break hard", "drmbrk") : download 'drum break hard' sounds in the "drmbrk" directory
                      - freesound.setBank(3) : set the default sample bank directory to 3
                      ''')

            def dl(self, query, target=None, fields="id,name,previews"):
                if not target:
                    print(
                        "Please provide a target directory, ex: freesound.dl('atmo', 'c')")
                    return
                if len(target) > 1:
                    filters = "tag:loop"
                else:
                    filters = "duration:[0.0 TO 4.0]"
                self.setOrCreateDirectory(target)
                results = self.client.text_search(
                    query=query, filter=filters, sort="rating_desc", fields=fields)

                # index the sound name

                for i, sound in enumerate(results):
                    if len(target) == 1:
                        target = query
                    sound.retrieve_preview(
                        self.save_directory, name=f"{i}-{target}.ogg", quality='hq', file_format='ogg')
                    print(f"Downloaded: {sound.name}")
                    # convert to wav
                    os.system(
                        f"ffmpeg -i {self.save_directory}/{i}-{target}.ogg {self.save_directory}/{i}-{target}.wav")
                    # remove ogg
                    os.remove(f"{self.save_directory}/{i}-{target}.ogg")
                    crashpanel.sendOnce(f"Downloaded: {sound.name}", "freesound")

            def printDirectory(self):
                print(self.save_directory)

            def setBank(self, bank):
                self.sampleBank = str(bank)

            def search(self, query):
                return self.client.text_search(query=query)

            def setOrCreateDirectory(self, target=""):
                ''' set or create the directory with the first letter of the char + upper/lower or loop'''
                if len(target) == 1:
                    if target.islower():
                        subdir = 'lower'
                    else:
                        subdir = 'upper'
                    target = target.lower()
                else:
                    subdir = target
                    target = '_loop_'
                self.save_directory = os.path.join(
                    FOXDOT_SND, str(self.sampleBank), target, subdir)
                if not os.path.exists(self.save_directory):
                    os.makedirs(self.save_directory)

        freesound = FreesoundDownloader()

except Exception as e:
    print(f"Error Freesound: {e}")


class Variation():
    ''' Create Master variation continuously, durTotal is total duration of the part durBreak is the duration of the variation, ex: variation= Variation(16, 4) the last 4 bars of a 16 bars will be different '''
    _instance = None

    def __new__(cls, *args, **kwargs):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        else:
            print("Une instance de Variation existe déjà")
            cls._instance.info()
        return cls._instance

    def __init__(self, durTotal, durBreak):
        if not hasattr(self, 'initialized'):
            self.durTotal = durTotal
            self.durBreak = durBreak
            self.event = [self.eventFilter,
                        self.eventSoloRnd,
                        self.eventMasterAll]
            self.randomFx = {
                "bend": PWhite(-1, 4),
                "chop": PRand([2, 4, 8]),
                "crush": PRand([2,4,8,16]),
                # "dur": self.durBreak/2,
                "cut": PWhite(0, 1),
                "rate": PWhite(-1, 6),
                "dafilter": linvar([20,PRand(200,4000)],[self.durBreak,0]),
                "djf": PWhite(0.1,0.99),
                "flanger": PWhite(0.2,4),
                "slide": PWhite(0.2,2),
                "formant": PRand([1,2,3]),
                "tremolo": PWhite(0.5,6),
                "leg": PRand(0,12),
                "lofi": PWhite(0.1,0.9),
                "a": PWhite(0.1,0.9),
                "coarse": PWhite(0.2,8),
                "flanger": PWhite(0.2,4),
                "glide": PWhite(0.1,2.5),
                "position": PWhite(0,1),
                "r": PWhite(0.2,0.9),
                "swell": PWhite(0.1,0.9),
                "vib": PRand(0,12),
                "amp": PBin(),
            }
            self.isPlaying = False
            self.initialized = True
            self.start()

    def stop(self):
        masterAll(0)
        self.isPlaying=False

    def start(self):
        self.isPlaying = True
        Clock.schedule(lambda: self.chooseEvent(), Clock.mod(self.durTotal) + self.durTotal-self.durBreak)

    def help(self):
        print('''Variation class
        - variation = Variation(16, 4) : create a variation every 16 bars for 4 bars
        - variation.stop() : stop the variation
        - variation.start() : start the variation
        - variation.help() : show this help
        - variation.set(total, break) : set the duration of the variation
              ''')

    def info(self):
        estActive = "active" if self.isPlaying else "inactive"
        print(f"Variation est {estActive} sur {self.durTotal} bars avec une variation sur les {self.durBreak} dernieres bars")
        print("pour modifier les durées faire variation.set(total, break)")

    def set(self, durTotal, durBreak):
        ''' set the duration of the variation '''
        self.durTotal = durTotal
        self.durBreak = durBreak

    def chooseEvent(self):
        ''' choose a random event to be planned '''
        # randomSolo is disable for now
        rnd_event = choices(self.event, [1, 0, len(list(self.randomFx.keys()))])[0] # adjust the probability to number of masterAll events
        rnd_event()
        if self.isPlaying:
            Clock.schedule(lambda: self.chooseEvent(), Clock.mod(self.durTotal) + self.durTotal-self.durBreak)

    def eventFilter(self):
        ''' set a random filter on master '''
        filtr = choice(["lpf", "hpf"])
        self.setMasterFilter(filtr, self.durBreak)
        # reset filter after durTotal
        Clock.schedule(lambda: self.setMasterFilter(filtr, 0), Clock.mod(self.durTotal))

    def setMasterFilter(self, filtr="hpf", durBreak=4):
        ''' function to be called by setFilter '''
        if durBreak == 0:
            Master().__setattr__(filtr, 0)
        else:
            if filtr == "lpf":
                lowFilter=PRand(500, 8000)
                highFilter=PRand(40, 400)
            elif filtr == "hpf":
                lowFilter=PRand(0, 200)
                highFilter=PRand(400, 8000)
            Master().__setattr__(filtr, linvar([lowFilter,highFilter], [durBreak,0]))

    def eventSoloRnd(self):
        ''' solo a random player '''
        soloPlayer = sample(Clock.playing, 1)[0]
        soloPlayer.solo()
        Clock.schedule(unsolo, Clock.mod(self.durTotal))

    def eventMasterAll(self):
        ''' set a random masterAll Fx '''
        fx = choice(list(self.randomFx.keys()))
        print(f"variation: {fx}")
        masterAll(fx, self.randomFx[fx])
        Clock.schedule(lambda: masterAll(0), Clock.mod(self.durTotal))


# SANITY CHECK

def checkFxTag():
    ''' Check if all fx have a tag for the autocomplete '''
    missingTag = []
    for fx_name in FxList.keys():
        if (FxList[fx_name].tag == ""):
            missingTag.append(fx_name)
    lines = []
    if len(missingTag) > 0:
        lines.append(f"  ❌ {len(missingTag)} fx missing tag: {missingTag}")
    else:
        lines.append("  ✅ All fx have a tag")
    return lines

def checkPlayerNameType():
    ''' Check if all playerName are instance of player class '''
    RESERVED_NAMES = {"os", "in", "fx", "if", "at", "or", "is", "as", "id", "it", "re", "on"}

    alphabet = 'abcdefghijklmnopqrstuvwxyz'
    wrong_type = []
    reserved_name = []

    for char1 in alphabet:
        for char2 in alphabet:
            name = char1 + char2
            if name in RESERVED_NAMES:
                reserved_name.append((name, "RESERVED"))
                continue
            obj = FoxDotCode.namespace.get(name)
            if not isinstance(obj, (Player, EmptyPlayer)):
                wrong_type.append((name, type(obj).__name__))

    lines = []
    if wrong_type:
        lines.append(f"  ❌ {len(wrong_type)} name(s) are not Player/EmptyPlayer:")
        for name, type_name in wrong_type:
            lines.append(f"     {name} -> {type_name}")
    else:
        lines.append("  ✅ All aa-zz names are Player or EmptyPlayer instances.")
    if reserved_name:
        lines.append(f"  ⚠️  {len(reserved_name)} reserved name(s): {', '.join(name for name, _ in reserved_name)}")
    return lines

def checkIfSynthArgsAreInFxArgs(synthDictArgs):
    ''' Check if a synth args is also declare as a fx arg '''
    fxKeyWords = []
    wrongSynthArgs = []
    for fx_name in FxList.keys():
        for fxKeys in FxList[fx_name].defaults.keys():
            fxKeyWords.append(fx_name)
            fxKeyWords.append(fxKeys)
    for synth in synthDictArgs:
        for arg in synth['args']:
            if arg in fxKeyWords:
                wrongSynthArgs.append((synth['name'], arg))
    lines = []
    if len(wrongSynthArgs) > 0:
        lines.append(f"  ❌ {len(wrongSynthArgs)} synth arg(s) colliding with fx args:")
        for synth, arg in wrongSynthArgs:
            lines.append(f"     {synth} -> {arg}")
    else:
        lines.append("  ✅ No synth args collide with fx args")
    return lines


def getSynthList():
    args_to_remove = ['amp', 'sus', 'gate', 'pan', 'freq', 'vib', 'fmod', 'mul', 'bus', 'atk', 'decay', 'rel', 'level', 'peak', 'blur', 'beat_dur', 'wide', 'buf', 'ratelfo', 'ratelfoadd', 'ratelfomul', 'room', 'beat_stretch', 'clip', 'looping', 'rate' ]
    return [{'name': d['name'], 'args': [k for k, _ in d['args']], 'tag': d['tag']} for d in _scd_synths(args_to_remove)]

def checkSynthTag(synthDictArgs):
    ''' Check if all synth have a tag for the autocomplete '''
    missingTag = []
    for synth in synthDictArgs:
        if (synth['tag'] == ""):
            missingTag.append(synth['name'])
    lines = []
    if len(missingTag) > 0:
        lines.append(f"  ❌ {len(missingTag)} synth(s) missing tag: {missingTag}")
    else:
        lines.append("  ✅ All synths have a tag")
    return lines

def checkCodeBank():
    ''' Check the code bank for any issues '''
    wrongTitle = []
    wrongCategory =  []
    lines = []
    codeBankPath = CODEBANK_PATH
    for filename in os.listdir(codeBankPath):
      if filename.endswith('.py'):
        with open(os.path.join(codeBankPath, filename), encoding="utf-8", errors="replace") as f:
          content = f.readlines()
          if not content or not content[0].startswith('#') or not content[0].replace('#', '').strip():
              wrongTitle.append(filename)
          if len(content) < 2 or not _is_category_line(content[1]):
            wrongCategory.append(filename)
    if len(wrongTitle) > 0:
        lines.append(f"  ❌ {len(wrongTitle)} code snippet(s) with wrong title: {wrongTitle}")
    else:
        lines.append("  ✅ All code snippets have a title")
    if len(wrongCategory) > 0:
        lines.append(f"  ❌ {len(wrongCategory)} code snippet(s) with wrong category: {wrongCategory}")
    else:
        lines.append("  ✅ All code snippets have a category")
    return lines

def sanityCheck():
    ''' Run some tests to check if everything is working fine '''
    SEP = "─" * 40

    synthDictArgs = getSynthList()

    checks = [
        ("🔧 CHECK FX TAGS",           checkFxTag()),
        ("🎹 CHECK PLAYER NAME TYPES",  checkPlayerNameType()),
        ("⚡ CHECK SYNTH ARGS vs FX ARGS", checkIfSynthArgsAreInFxArgs(synthDictArgs)),
        ("🏷️  CHECK SYNTH TAGS",        checkSynthTag(synthDictArgs)),
        ("📂 CHECK CODE BANK",         checkCodeBank())
    ]

    output = ["\n"]
    for title, lines in checks:
        output.append(SEP)
        output.append(f"  {title}")
        output.append(SEP)
        output.extend(lines)
        output.append("")
    output.append(SEP)

    print("\n".join(output))

##########################
### SECTION SEQUENCING ###
##########################

_seq_id = 0

def _seq_schedule(beats, seq_id):
    """Schedule next section trigger after N beats"""
    global _seq_id
    _seq_id = seq_id
    Clock.future(beats, _seq_trigger, args=(seq_id,))

def _seq_trigger(seq_id):
    """Callback: print marker for server.js to route back to client"""
    if seq_id == _seq_id:
        print("__SEQ_NEXT__:" + str(seq_id))

def _seq_cancel():
    """Cancel pending sequence by invalidating the ID"""
    global _seq_id
    _seq_id = 0

def _seq_end(beats):
    """Stop all players after N beats"""
    Clock.future(beats, Clock.clear)

def _seq_endfade(beats):
    """Fade all players to 0 over N beats, then stop"""
    for player in Clock.playing:
        player.amplify = linvar([player.amplify, 0], beats)
    Clock.future(beats, Clock.clear)


##############################
### COMPOSITION ENGINE     ###
##############################

class Compo():
    """Composition engine to execute codeBank snippets with timing control and sequencing. """
    def __init__(self):
        self._play_id = 0
        self._fire_players = set()
        self._setlist_data = []
        self._setlist_index = 0
        self._stem_session = None

    def _extract_players(self, code):
        """Extract player names (e.g. p1, d1, j12) from code."""
        names = set()
        for m in re.finditer(r'\b([a-z]\d+)\s*>>', code):
            names.add(m.group(1))
        for m in re.finditer(r'\b([a-z]\d+)\.', code):
            names.add(m.group(1))
        return names

    def _play_stop(self, players, play_id):
        """Stop specific players if play_id is still current."""
        if play_id != self._play_id:
            return
        for name in players:
            try:
                p = globals().get(name)
                if p is not None and hasattr(p, 'stop'):
                    p.stop()
            except:
                pass

    def fire(self, name, section=None, dur=None, seq=False):
        """Execute codeBank attack code by section with timing control.

        fire("edge93")                            # exec entire file
        fire("edge93", "intro")                   # exec intro, plays forever
        fire("edge93", "intro", dur=32)           # exec intro, stop players after 32b
        fire("edge93", "intro", seq=True)         # auto-advance using file beats
        fire("edge93", "intro", seq=True, dur=64) # override timing
        """
        # global _play_id, _fire_players
        self._play_id += 1
        current_id = self._play_id
        self._fire_players = set()

        if name not in storageAttack.attackDict:
            print(f"'{name}' not found")
            return

        entry = storageAttack.attackDict[name]

        if section is None:
            code = entry["attack"]
            exec(code, globals())
            if dur is not None:
                players = self._extract_players(code)
                self._fire_players.update(players)
                Clock.future(dur, self._play_stop, args=(players, current_id))
            return

        secs = entry.get("sections", {})
        if not secs:
            print(f"No sections in '{name}'")
            return
        if section not in secs:
            print(f"Section '{section}' not in '{name}'")
            return

        sec_data = secs[section]
        code = sec_data["code"]
        exec(code, globals())

        players = self._extract_players(code)
        self._fire_players.update(players)
        effective_dur = dur if dur is not None else sec_data.get("beats")

        if dur is not None and not seq:
            Clock.future(dur, self._play_stop, args=(players, current_id))

        if seq and effective_dur is not None:
            sec_names = list(secs.keys())
            idx = sec_names.index(section)
            if idx + 1 < len(sec_names):
                next_sec = sec_names[idx + 1]
                Clock.future(effective_dur, self._fire_advance,
                            args=(name, next_sec, dur, current_id))
            else:
                # Last section in seq: stop all accumulated players
                Clock.future(effective_dur, self._play_stop, args=(set(self._fire_players), current_id))

    def _fire_advance(self, name, section, dur_override, play_id):
        """Auto-advance to next section (internal, does NOT increment _play_id)."""
        # global _play_id, _fire_players
        if play_id != self._play_id:
            return

        entry = storageAttack.attackDict.get(name)
        if not entry:
            return
        secs = entry.get("sections", {})
        if section not in secs:
            print(f"[fire] section '{section}' not found in sections: {list(secs.keys())}")
            return

        sec_data = secs[section]
        code = sec_data["code"]
        print(f"[fire] >> {section}" + (f" ({sec_data.get('beats')}b)" if sec_data.get('beats') else ""))

        # Handle special terminator sections
        if section == "loop":
            # Execute code if any, then loop back
            if code.strip():
                exec(code, globals())
                self._fire_players.update(self._extract_players(code))
            beats = dur_override if dur_override is not None else (sec_data.get("beats") or 0)
            delay = max(beats, 0.125)
            # Pick target: weighted random from targets, or first section
            targets = sec_data.get("targets", [])
            if targets:
                names, weights = zip(*targets)
                target_sec = choices(names, weights)[0]
            else:
                target_sec = list(secs.keys())[0]
            print(f"[fire] loop -> '{target_sec}' in {delay}b")
            Clock.future(delay, self._fire_advance,
                        args=(name, target_sec, dur_override, play_id))
            return
        if section == "clear":
            # Stop all players accumulated during this fire sequence
            self._play_stop(set(self._fire_players), play_id)
            return
        if section == "end":
            beats = sec_data.get("beats")
            if beats:
                Clock.future(beats, Clock.clear)
            else:
                Clock.clear()
            return
        if section == "endfade":
            beats = sec_data.get("beats") or 8
            for player in Clock.playing:
                player.amplify = linvar([player.amplify, 0], beats)
            Clock.future(beats, Clock.clear)
            return

        exec(code, globals())
        players = self._extract_players(code)
        self._fire_players.update(players)

        effective_dur = dur_override if dur_override is not None else sec_data.get("beats")
        sec_names = list(secs.keys())
        idx = sec_names.index(section)

        if effective_dur is not None and idx + 1 < len(sec_names):
            next_sec = sec_names[idx + 1]
            Clock.future(effective_dur, self._fire_advance,
                        args=(name, next_sec, dur_override, play_id))
        elif effective_dur is not None:
            # Last section: stop all accumulated players
            Clock.future(effective_dur, self._play_stop, args=(set(self._fire_players), play_id))

    def compose(self, name, section=None):
        """Paste full attack in editor, optionally auto-play from a section.

        compose("edge93", "intro")
        """
        attack(name)
        if section is not None:
            print(f"__COMPOSE_START__:{section}")

    def sections(self, name):
        """List sections of a composition.

        sections("edge93")  # prints: intro(32) -> build -> peak(16) -> end(8)
        """
        if name not in storageAttack.attackDict:
            print(f"'{name}' not found")
            return
        secs = storageAttack.attackDict[name].get("sections", {})
        if not secs:
            print(f"No sections in '{name}'")
            return
        parts = []
        for sec_name, sec_data in secs.items():
            beats = sec_data.get("beats")
            targets = sec_data.get("targets", [])
            label = sec_name
            if beats is not None:
                label += f"({beats:g})"
            if targets:
                tstr = ",".join(f"{t[0]}:{t[1]}" if t[1] != 1 else t[0] for t in targets)
                label += f" [{tstr}]"
            parts.append(label)
        print(" -> ".join(parts))

    def reload(self):
        """Reload all codeBank attacks."""
        storageAttack.compileAttack()
        print(f"Reloaded {len(storageAttack.attackDict)} attacks")

    def setlist(self, entries):
        """Queue a setlist of (name, section, dur) tuples for sequential playback.

        setlist([
            ("edge93", "intro", 32),
            ("hearme", "part3", 64),
            ("antenna", "peak", 16),
        ])
        """
        # global _play_id, _setlist_data, _setlist_index
        self._play_id += 1
        self._setlist_data = entries
        self._setlist_index = 0
        self._run_setlist_entry(0, self._play_id)

    def _run_setlist_entry(self, index, play_id):
        """Execute a setlist entry and schedule the next."""
        global _play_id, _setlist_index
        if play_id != self._play_id:
            return
        if index >= len(self._setlist_data):
            print("Setlist finished")
            return

        _setlist_index = index
        name, section, dur = self._setlist_data[index]
        total = len(self._setlist_data)
        print(f">> [{index+1}/{total}] {name} -> {section} ({dur}b)")

        sec_code = storageAttack.getSection(name, section)
        if sec_code:
            exec(sec_code, globals())

        if index + 1 < len(self._setlist_data):
            Clock.future(dur, self._run_setlist_entry, args=(index + 1, play_id))
        else:
            if sec_code:
                players = self._extract_players(sec_code)
                Clock.future(dur, self._play_stop, args=(players, play_id))

    def skip(self):
        """Jump to the next setlist entry now."""
        # global _play_id, _setlist_index
        if not self._setlist_data:
            print("No active setlist")
            return
        self._play_id += 1
        next_idx = _setlist_index + 1
        if next_idx >= len(self._setlist_data):
            print("Already at last entry")
            return
        self._run_setlist_entry(next_idx, self._play_id)

    def back(self):
        """Go back to the previous setlist entry."""
        # global _play_id, _setlist_index
        if not self._setlist_data:
            print("No active setlist")
            return
        self._play_id += 1
        prev_idx = max(0, _setlist_index - 1)
        self._run_setlist_entry(prev_idx, self._play_id)

    def current(self):
        """Show current setlist position."""
        if not self._setlist_data:
            print("No active setlist")
            return
        for i, (name, section, dur) in enumerate(self._setlist_data):
            marker = ">> " if i == _setlist_index else "   "
            print(f"{marker}[{i+1}/{len(self._setlist_data)}] {name} -> {section} ({dur}b)")

    def rec(self, gap=4):
        """Start recording code evaluations for composition capture.
        gap: beats of silence before starting a new section (1, 2, 4, 8). Default 4.
        e.g. rec()    — standard, new section after 4 beats pause
            rec(1)   — precise, new section after 1 beat pause
            rec(8)   — loose, new section after 8 beats pause
        """
        bpm = int(Clock.bpm)
        print(f"__REC_START__:{bpm}:{int(gap)}")
        print(f"Recording started at {bpm} BPM, section gap: {int(gap)} beats...")

    def rec_stop(self, name=None):
        """Stop recording and generate a composed script.

        rec_stop()               # auto-name: recorded_HHMMSS.py
        rec_stop("my_session")   # named: my_session.py
        """
        name_str = name if name else ""
        print(f"__REC_STOP__:{name_str}")

    # ============================================================
    # STEM RECORDING (video_game branch)
    # Captures each FoxDot player to its own .wav stem for adaptive
    # game audio (vertical-remix layering). Player gets routed to a
    # private SC bus via player.output=N; \stemDiskOut writes the bus
    # to disk; \stemTap mirrors the bus to master so user still hears.
    # All stems are synced to the next bar boundary and run for the
    # same wallclock duration regardless of internal cycle lengths.
    # ============================================================

    def rec_stems(self, bars=16, session="scene", variation="v1",
                  players=None, output_dir=None, tail_bars=0, bus_start=32):
        """Record each active player to its own .wav file, synced + same length.

        bars: int  -- loop length in bars (4 beats per bar)
        session: str -- scene name (e.g. 'forest', 'cave')
        variation: str -- intensity tag (e.g. 'calm', 'tense', 'combat')
        players: None | list -- player names ['p1','b1'] or refs [p1,b1].
                                None = autodiscover all 2-char Player instances.
        output_dir: str -- defaults to './stems'
        tail_bars: int -- extra bars past loop for tail-fold post-process (0=hard cut)
        bus_start: int -- first private audio bus to route to (default 32). Must be
                          >= numOutputBusChannels + numInputBusChannels. With the
                          default FoxDot.sc (16 out + 2 in), private busses start
                          at 18; we use 32 for comfortable headroom.

        Files land as: {output_dir}/{session}__{playername}__{variation}.wav

        Starts on the next bar boundary so loops align cleanly. Stops after
        (bars + tail_bars) * 4 beats and restores each player.output to its
        original value.
        """
        import os, re

        if self._stem_session is not None:
            print("[rec_stems] Already running. Call compo.stem_stop() first.")
            return

        output_dir = output_dir or "./stems"
        os.makedirs(output_dir, exist_ok=True)

        # Discover players
        discovered = self._discover_stem_players(players)
        if not discovered:
            print("[rec_stems] No active players. Pass players=['p1','b1',...]")
            return

        # Assign a private bus per player (stereo pairs from bus_start upward).
        # ROUTING: we set p.output=N, which FoxDot recognizes as the 'output'
        # FX (registered in crashFX.py via FxList.new('output','output', ...)).
        # That spawns a \output synth in the player's effect chain doing
        # `Out.ar(output, In.ar(bus, 2))` — it reads the player's internal
        # bus and copies the signal to bus N, leaving the synth's own freq
        # controls untouched. \stemDiskOut and \stemTap then operate on bus N.
        bus_map = {name: bus_start + 2*i for i, (name, _) in enumerate(discovered)}
        needs_routing = list(discovered)

        # Build file paths
        paths = {
            name: os.path.abspath(
                os.path.join(output_dir, f"{session}__{name}__{variation}.wav"))
            for name, _ in discovered
        }

        # Save each player's pre-existing output value (if any), so we can
        # restore. If 'output' wasn't in attr before, we'll delete it on stop.
        original_outputs = {}
        for name, p in discovered:
            try:
                if 'output' in p.attr:
                    original_outputs[name] = p.attr['output']
                else:
                    original_outputs[name] = None
            except Exception:
                original_outputs[name] = None

        self._stem_session = {
            'discovered': discovered,
            'bus_map': bus_map,
            'paths': paths,
            'original_outputs': original_outputs,
            'needs_routing': needs_routing,
            'session': session,
            'variation': variation,
            'bars': bars,
            'tail_bars': tail_bars,
        }

        # Defer to next bar boundary for clean phase alignment
        beats_to_bar = self._beats_to_next_bar()
        print(f"__STEMS_START__:{session}:{variation}:{bars}b:{len(discovered)}p")
        print(f"  scheduling start in {beats_to_bar:.2f} beats (next bar)")
        for name, p in discovered:
            print(f"  {name} -> bus {bus_map[name]} -> {paths[name]}")
        Clock.future(beats_to_bar, self._stem_start_actual)

    def _user_namespaces(self):
        """Return list of namespaces where user-coded players might live.
        Order: caller's globals (2 frames up) > __main__ > this module's globals.
        webTroop pipes user code into an exec that runs in __main__; the caller
        of compo.rec_stems() is usually that exec's frame."""
        import inspect, sys
        out = []
        try:
            frame = inspect.currentframe()
            # Walk up a few frames to find user-coded namespace
            for _ in range(6):
                if frame is None:
                    break
                frame = frame.f_back
                if frame is None:
                    break
                g = frame.f_globals
                if g not in out:
                    out.append(g)
        except Exception:
            pass
        try:
            mg = sys.modules['__main__'].__dict__
            if mg not in out:
                out.append(mg)
        except Exception:
            pass
        gl = globals()
        if gl not in out:
            out.append(gl)
        return out

    def _discover_stem_players(self, players):
        """Returns list of (name, player_ref) tuples for ACTIVE players.

        Strategy: trust Clock.playing as the source of truth (only actually
        playing players). Reverse-look-up the variable name via identity
        check across namespaces. Avoids touching EmptyPlayer placeholders
        FoxDot pre-creates in __main__ for all 2-char names — those have
        a callable-like __getattr__ that triggers TypeError when probed.
        """
        import re

        namespaces = self._user_namespaces()

        def find_name(ref):
            for ns in namespaces:
                try:
                    keys = list(ns.keys())
                except Exception:
                    continue
                for var_name in keys:
                    if not re.match(r'^[a-z]\d+$', var_name):
                        continue
                    try:
                        if ns[var_name] is ref:
                            return var_name
                    except Exception:
                        continue
            return None

        # --- autodiscover from Clock.playing ---
        if players is None:
            try:
                active = list(Clock.playing)
            except Exception as e:
                print(f"  [rec_stems] couldn't read Clock.playing: {e}")
                return []
            if not active:
                print("  [rec_stems] Clock.playing is empty — no players running")
                return []
            discovered = []
            for p in active:
                name = find_name(p)
                discovered.append((name or f"x{len(discovered)}", p))
            return discovered

        if not players:
            return []

        # --- explicit list of names ---
        if isinstance(players[0], str):
            out = []
            for n in players:
                p = None
                for ns in namespaces:
                    try:
                        if n in ns:
                            p = ns[n]
                            break
                    except Exception:
                        continue
                if p is None:
                    print(f"  [rec_stems] skip '{n}' (not found)")
                    continue
                if type(p).__name__ == 'EmptyPlayer':
                    print(f"  [rec_stems] skip '{n}' (EmptyPlayer placeholder — not yet played)")
                    continue
                out.append((n, p))
            return out

        # --- explicit list of Player refs ---
        out = []
        for i, p in enumerate(players):
            out.append((find_name(p) or f'p{i}', p))
        return out

    def _beats_to_next_bar(self):
        """Beats until next bar boundary (assumes 4/4)."""
        try:
            bar_len = Clock.bar_length()
            now = Clock.now()
            rem = bar_len - (now % bar_len)
            if rem < 0.1:
                rem = bar_len
            return rem
        except Exception:
            return 4.0

    def _stem_start_actual(self):
        """Fire actual stem recording (deferred to bar boundary)."""
        if self._stem_session is None:
            return
        s = self._stem_session

        # Build OSC payload: bus, path, bus, path, ...
        payload = []
        for name, _ in s['discovered']:
            payload.append(s['bus_map'][name])
            payload.append(s['paths'][name])

        # Send /foxdot_stems_start to SC
        try:
            from FoxDot.lib.OSC3 import OSCMessage
            msg = OSCMessage("/foxdot_stems_start")
            for item in payload:
                msg.append(item)
            Server.sclang.send(msg)
        except Exception as e:
            print(f"[stems] OSC send failed: {e}")
            self._stem_session = None
            return

        # Re-route via the 'output' FX. `p.output = N` runs through Player's
        # normal __setattr__ — since 'output' isn't in __vars, it lands in
        # self.attr and gets sent to SC on each /s_new. FoxDot recognizes
        # 'output' as a registered FX (FxList.new('output','output',...) in
        # crashFX.py:660) and spawns the \output SynthDef in the player's
        # FX chain, which does `Out.ar(N, In.ar(bus, 2))` — copies the
        # post-FX signal to bus N. The player's own bus and control signals
        # (freq via In.kr, ReplaceOut.ar(bus, osc)) stay intact.
        for name, p in s['needs_routing']:
            try:
                p.output = s['bus_map'][name]
            except Exception as e:
                print(f"  [stems] failed to route {name}: {e}")

        total_beats = (s['bars'] + s['tail_bars']) * 4
        print(f"[stems] recording for {total_beats} beats ({s['bars']}b + {s['tail_bars']}b tail)")
        Clock.future(total_beats, self._stem_stop_actual)

    def _stem_stop_actual(self):
        """Stop stem recording session and restore player.output values."""
        if self._stem_session is None:
            return
        s = self._stem_session

        try:
            from FoxDot.lib.OSC3 import OSCMessage
            msg = OSCMessage("/foxdot_stems_stop")
            Server.sclang.send(msg)
        except Exception as e:
            print(f"[stems] OSC stop send failed: {e}")

        # Restore each player's output: if they had one before, set back to
        # that; otherwise delete the attr so the default (bus 0 / no \output
        # FX synth) returns. This mutation runs through __setattr__ which is
        # fine — 'output' is in attr, not __vars.
        for name, p in s['needs_routing']:
            orig = s['original_outputs'].get(name)
            try:
                if orig is None:
                    if 'output' in p.attr:
                        del p.attr['output']
                else:
                    p.output = orig
            except Exception:
                pass

        print(f"__STEMS_STOP__:{s['session']}:{s['variation']}:{s['bars']}b")
        self._stem_session = None

    def stem_stop(self):
        """Force-stop the active stem recording session immediately."""
        self._stem_stop_actual()

    # ============================================================
    # GRID REGISTRY (grid_registry branch)
    # 2D grid of short, role-focused snippets addressable by
    # COL+ROW coordinate (A0..Z99). Stored externally in
    # ~/live/grid/cells.json so an editor tool can manage them
    # without touching code.
    #
    # Conventions:
    #   columns A..Z = role (A=pad, B=bass, C=kick, D=snare, ...)
    #   rows 0..99   = tempo bands (0-9: 60-80 BPM, 10-19: 80-100,
    #                  20-29: 100-120, 30-39: 120-140, ...)
    #   each cell's code should use the column-canonical player
    #   name so cross-column stacking is automatic.
    #
    # Three actions per cell, exposed via compo.cell_*:
    #   compo.cell_display(coord)     -> print code (for inspection)
    #   compo.cell_run(coord)         -> run code, players forever
    #   compo.cell_run(coord, 8)      -> run code, auto-stop after 8 beats
    #
    # The webTroop UI sends these as method calls; the user can
    # also call them directly in a session.
    # ============================================================

    GRID_CELLS_PATH = "/home/svdk/live/grid/cells.json"

    def _cells_load_if_needed(self):
        """Lazy-load the cells JSON. Re-reads from disk if file mtime changed."""
        import os, json
        try:
            path = self.GRID_CELLS_PATH
            mtime = os.path.getmtime(path)
        except OSError:
            print(f"[grid] cells file not found at {self.GRID_CELLS_PATH}")
            self._cells = {}
            self._cells_mtime = 0
            return
        if not hasattr(self, '_cells') or getattr(self, '_cells_mtime', 0) != mtime:
            try:
                with open(path) as f:
                    raw = json.load(f)
                # strip _meta from the working dict
                self._cells = {k: v for k, v in raw.items() if not k.startswith('_')}
                self._cells_mtime = mtime
                print(f"[grid] loaded {len(self._cells)} cells")
            except Exception as e:
                print(f"[grid] load failed: {e}")
                self._cells = {}
                self._cells_mtime = 0

    def cell_reload(self):
        """Force reload cells.json from disk."""
        self._cells_mtime = 0
        self._cells_load_if_needed()

    def cell(self, coord):
        """Return the cell dict at coord (e.g. 'B32'), or None."""
        self._cells_load_if_needed()
        return self._cells.get(coord)

    def cells_list(self, prefix=None):
        """Print all populated cells, optionally filtered by coord prefix.

        compo.cells_list()      -> all cells
        compo.cells_list('B')   -> all column-B cells
        compo.cells_list('B3')  -> B30..B39
        """
        self._cells_load_if_needed()
        keys = sorted(self._cells.keys(),
                      key=lambda k: (k[0], int(k[1:]) if k[1:].isdigit() else 0))
        if prefix:
            keys = [k for k in keys if k.startswith(prefix)]
        for k in keys:
            cell = self._cells[k]
            label = cell.get('label', '<no label>')
            print(f"  {k:>4}  {label}")
        print(f"  ({len(keys)} cells)")

    def cell_display(self, coord):
        """Print a cell's code (for inspection)."""
        cell = self.cell(coord)
        if cell is None:
            print(f"[grid] {coord} empty")
            return
        print(f"# {coord}: {cell.get('label', '')}")
        print(cell.get('code', ''))

    def cell_run(self, coord, stop_after=None):
        """Run a grid cell, optionally auto-stopping its created players after N beats.

        coord: 'B32' style address
        stop_after: None | 2 | 4 | 8 | 16 | 64 — beats after which created
                    players auto-stop. None = run forever.
        """
        import sys, inspect, re
        cell = self.cell(coord)
        if cell is None:
            print(f"[grid] {coord} empty")
            return
        code = cell.get('code', '')
        if not code:
            print(f"[grid] {coord} has no code")
            return

        # Snapshot active players before exec
        try:
            before = set(id(p) for p in Clock.playing)
        except Exception:
            before = set()

        # Find FoxDot's interactive shell namespace.
        # Aggregate candidates: walk up to 20 caller frames + __main__ + the
        # FoxDot package's module globals. Score each by presence of known
        # FoxDot symbols (Clock, Server, Scale) and EmptyPlayer placeholders
        # for common 2-char names (p0, p1, b1, k1, d1, h1, a1). Pick highest
        # score.
        own = globals()
        candidates = []
        try:
            frame = inspect.currentframe()
            for _ in range(20):
                if frame is None:
                    break
                frame = frame.f_back
                if frame is None:
                    break
                g = frame.f_globals
                if g is own:
                    continue
                if g not in candidates:
                    candidates.append(g)
        except Exception:
            pass
        try:
            mg = sys.modules['__main__'].__dict__
            if mg is not own and mg not in candidates:
                candidates.append(mg)
        except Exception:
            pass
        try:
            import FoxDot as _fd
            if hasattr(_fd, '__dict__') and _fd.__dict__ is not own:
                if _fd.__dict__ not in candidates:
                    candidates.append(_fd.__dict__)
        except Exception:
            pass

        ns = None
        best_score = -1
        for cand in candidates:
            if not isinstance(cand, dict):
                continue
            score = 0
            for sym in ('Clock', 'Server', 'Scale', 'Root', 'Player'):
                if sym in cand:
                    score += 5
            # presence of EmptyPlayer placeholders
            for k in ('p0', 'p1', 'b1', 'k1', 'd1', 'd2', 'h1', 'a1', 's1'):
                if k in cand:
                    score += 1
            if score > best_score:
                best_score = score
                ns = cand

        if ns is None:
            ns = own

        # PASS 1: inject everything public from FoxDot's module
        try:
            import FoxDot as _fd
            for attr_name in dir(_fd):
                if attr_name.startswith('_'):
                    continue
                if attr_name not in ns:
                    try:
                        ns[attr_name] = getattr(_fd, attr_name)
                    except Exception:
                        pass
        except Exception:
            pass

        # PASS 2: collect ALL identifier tokens in the code (not just
        # synths/players/line-start calls — also nested calls like
        # amp=Pacc(6,4)*PBin(8), patterns like PRand/PWhite/var/melody,
        # FX constants, anything). Then resolve each missing one by
        # walking sys.modules.
        all_tokens = set(re.findall(r'\b([A-Za-z_]\w*)\b', code))

        # Skip Python keywords + builtins (always available to exec)
        import keyword, builtins
        skip_names = set(keyword.kwlist) | set(dir(builtins))
        skip_names |= {'True', 'False', 'None', 'self'}

        missing_after_fd = [t for t in all_tokens
                            if t not in skip_names and t not in ns]

        if missing_after_fd:
            # Priority modules to check first
            priority_mods = [
                'FoxDot.lib.Crashserver.crashSynthDefs',
                'FoxDot.lib.Crashserver.crashFX',
                'FoxDot.lib.Crashserver.startup_live',
                'FoxDot.lib.Custom.startup',
                'FoxDot.lib.Patterns',
                'FoxDot.lib.Patterns.Main',
                'FoxDot.lib.Patterns.Generators',
                'FoxDot.lib.TimeVar',
                'FoxDot.lib.Scale',
                'FoxDot.lib.Buffers',
                '__main__',
            ]
            for mod_name in priority_mods:
                if not missing_after_fd:
                    break
                mod = sys.modules.get(mod_name)
                if mod is None or not hasattr(mod, '__dict__'):
                    continue
                for name in list(missing_after_fd):
                    if name in mod.__dict__:
                        try:
                            ns[name] = mod.__dict__[name]
                            missing_after_fd.remove(name)
                        except Exception:
                            pass
            # Fallback: walk ALL loaded modules in a single pass
            if missing_after_fd:
                for mod_name, mod in list(sys.modules.items()):
                    if not missing_after_fd:
                        break
                    try:
                        if mod is None or not hasattr(mod, '__dict__'):
                            continue
                        md = mod.__dict__
                        for name in list(missing_after_fd):
                            if name in md:
                                obj = md[name]
                                if obj is not None:
                                    ns[name] = obj
                                    missing_after_fd.remove(name)
                    except Exception:
                        continue

        # Final diagnostic — only print things that look like real refs
        # (capital-starting Pattern names, snake_case funcs, etc.) — skip
        # noise like locals/single-char tokens.
        likely_unresolved = [
            t for t in missing_after_fd
            if len(t) > 1 and not t[0].isdigit()
        ]
        if likely_unresolved:
            print(f"[grid] {coord} warning: unresolved refs: {likely_unresolved}")
            print(f"[grid]   (picked ns score={best_score}, "
                  f"size={len(ns) if ns else 0} keys)")

        try:
            exec(code, ns)
            label = cell.get('label', '')
            tag = f" -> stop in {stop_after}b" if stop_after else ""
            print(f"[grid] {coord} fired ({label}){tag}")
        except Exception as e:
            print(f"[grid] {coord} exec error: {e}")
            return

        if stop_after is None:
            return

        # Find newly-active players
        try:
            new_players = [p for p in Clock.playing if id(p) not in before]
        except Exception:
            new_players = []

        if not new_players:
            return

        # Schedule auto-stop
        def _stop_them():
            for p in new_players:
                try:
                    p.stop()
                except Exception:
                    pass
            print(f"[grid] {coord} auto-stopped {len(new_players)} player(s)")

        try:
            Clock.future(stop_after, _stop_them)
        except Exception as e:
            print(f"[grid] schedule stop failed: {e}")

    def cell_save(self, coord, code, label=""):
        """Save a cell back to disk (atomic write). Used by the editor.

        compo.cell_save("B32", "b1 >> dbass(...)", label="rolling sub")
        """
        import json, os, tempfile
        path = self.GRID_CELLS_PATH
        # load fresh (don't trample concurrent edits)
        try:
            with open(path) as f:
                raw = json.load(f)
        except Exception:
            raw = {}
        raw[coord] = {"code": code, "label": label}
        # atomic write
        try:
            d = os.path.dirname(path)
            with tempfile.NamedTemporaryFile('w', dir=d, delete=False, suffix='.json') as tf:
                json.dump(raw, tf, indent=2, ensure_ascii=False)
                tmp = tf.name
            os.replace(tmp, path)
            self.cell_reload()
            print(f"[grid] saved {coord}")
        except Exception as e:
            print(f"[grid] save failed: {e}")

    def cell_delete(self, coord):
        """Remove a cell."""
        import json, os, tempfile
        path = self.GRID_CELLS_PATH
        try:
            with open(path) as f:
                raw = json.load(f)
        except Exception:
            print(f"[grid] load failed")
            return
        if coord not in raw:
            print(f"[grid] {coord} not found")
            return
        del raw[coord]
        try:
            d = os.path.dirname(path)
            with tempfile.NamedTemporaryFile('w', dir=d, delete=False, suffix='.json') as tf:
                json.dump(raw, tf, indent=2, ensure_ascii=False)
                tmp = tf.name
            os.replace(tmp, path)
            self.cell_reload()
            print(f"[grid] deleted {coord}")
        except Exception as e:
            print(f"[grid] delete failed: {e}")

compo = Compo()

Clock.link()

# Archive of old function

# Mixer
# try:
# 	class Mixer():
# 		def __init__(self):
# 			self.client = OSCClient()
# 			self.client.connect((ipZbdm, 7788))
# 			self.strip = ["foxdot", "fx1", "fx2", "voice", "reverb", "master"]
# 			self.audio = ["foxdot", "fx1", "fx2", "voice"]
#
# 		def gain(self, strip, gain):
# 			if strip in self.strip:
# 				msg = OSCMessage(f"/strip/{strip}/Gain/Gain%20(dB)/unscaled", float(gain))
# 				self.client.send(msg)
#
# 		def mute(self, strip):
# 			if strip in self.strip:
# 				msg = OSCMessage(f"/strip/{strip}/Gain/Gain%20(dB)/unscaled", float(-70.0))
# 				self.client.send(msg)
#
# 		def solo(self, strip):
# 			for s in [st for st in self.audio if st != strip]:
# 				msg = OSCMessage(f"/strip/{s}/Gain/Gain%20(dB)/unscaled", float(-70.0))
# 				self.client.send(msg)
#
# 		def unsolo(self):
# 			for s in self.audio:
# 				msg = OSCMessage(f"/strip/{s}/Gain/Gain%20(dB)/unscaled", float(0.0))
# 				self.client.send(msg)
#
# 		def reverb(self, strip, gain):
# 			if strip in self.audio:
# 				msg = OSCMessage(f"/strip/{strip}/Aux%20(A)/Gain%20(dB)/unscaled", float(gain))
# 				self.client.send(msg)
#
# 		def feed(self, strip, gain):
# 			if strip in ["fx1", "fx2"]:
# 				msg = OSCMessage(f"/strip/{strip}/Aux%20/Gain%20(dB)/unscaled", float(gain))
# 				self.client.send(msg)
#
# 	mixer = Mixer()
# except Exception as e:
# 	print(e)

# try:
#     class FilterOSCClient(OSCClient):
#         def send(self, message, *args):
#             if "video" in str(message.message):
#                 OSCClient.send(self, message, *args)

#     def OSCVideo(video_adress, port=20001):
#         my_client = FilterOSCClient()
#         my_client.connect((video_adress, port))
#         Server.forward = my_client
#     # OSCVideo(crashOSIp)
#     # print("Video Connected")
# except Exception as e:
#     print(e)

# dwarfDict = {
#     "chorus": {
#         "phase": 10,
#         "depth": 11,
#         "delay": 12,
#         "contour": 13,
#         "wet": 14,
#         "freq": 15},
#     "whammy": {
#         "first": 16,
#         "last": 17,
#         "gain": 18,
#         "clean": 19
#         },
#     "drive": {
#         "attack": 20,
#         "bright": 21,
#         "gate": 22,
#         "level": 23
#         },
#     "master": {
#         "bass": 24,
#         "treble": 25,
#         },
#     "shimmer": {
#         "predelay": 27,
#         "early": 28,
#         "shimmer": 29
#         }
#     }
#
# def dwarf(fx="", param="", value="", duree=1):
#     def findName():
#         playerList = [f'm{p}' for p in list(string.ascii_lowercase)]
#         playerFiltred = [ply for ply in playerList if ply not in [p.name for p in Clock.playing]]
#         if len(playerFiltred) >= 1:
#             return playerFiltred[0]
#         else:
#             return None
#     if fx == "":
#         print(dwarfDict.keys())
#     else:
#         if param == "":
#             print(dwarfDict[fx].keys())
#         else:
#             if value != "" and fx in dwarfDict.keys() and param in dwarfDict[fx].keys():
#                 para = dwarfDict[fx][param]
#                 playerName = findName()
#                 if playerName is not None:
#                     clip.copy(f"{playerName} >> MidiOut(channel=8, cc={para}, value={value}, dur={duree}) # {fx}/{param}")
#                     eval(f"{playerName} >> MidiOut(channel=8, cc={para}, value={value}, dur={duree})")
#                 else:
#                     print("No more player left...")
#             else:
#                 print("Wrong name or give me a value")
